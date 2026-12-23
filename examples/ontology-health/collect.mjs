// Reads everything the health check needs. Every call here is a read; nothing is changed.

const COUNTABLE = new Set(['varchar', 'text', 'int', 'long', 'double', 'date', 'timestamp']);
const TEXT = new Set(['varchar', 'text']);
const DATES = new Set(['date', 'timestamp']);
const FIELDS_PER_QUERY = 40;

export const enabled = definition => (definition.attrs ?? []).filter(attribute => attribute.enable !== false);
export const primaryKeys = definition => enabled(definition).filter(attribute => attribute.primaryKey === true);
const typeOf = attribute => String(attribute.type ?? '').toLowerCase();

const object = (idx, variable, name, properties) => ({ idx, variable, class: name, ...(properties ? { conditions: { properties } } : {}) });
const step = (pattern, output) => ({ graph: { patterns: [pattern], pattern_logic: 'and' }, output });
const count = (variable, field, as, distinct) => ({ variable, field, function: 'count', ...(distinct ? { distinct: true } : {}), as });

/** Runs one query that returns one row of numbers. A missing row is a failure, never a zero. */
async function numbers(client, problem, steps) {
  const value = await client.api('/ontology/query/execute-dsl', { dsl: { problem, answer: { steps } } });
  const row = Array.isArray(value) ? value[0]?.answer?.[0] : null;
  if (!row) throw Error('The query returned no result');
  return row;
}

const integer = value => {
  const parsed = Number(value);
  if (value === null || value === undefined || value === '' || !Number.isInteger(parsed)) throw Error('The query did not return a count');
  return parsed;
};

async function countClass(client, definition) {
  const keys = primaryKeys(definition);
  if (keys.length !== 1) return { skipped: 'NO_SINGLE_KEY' };
  const key = keys[0].name;
  const attributes = enabled(definition).filter(attribute => COUNTABLE.has(typeOf(attribute)) && attribute.name !== key);
  const result = { rows: 0, distinctKeys: 0, filled: {}, latest: {} };
  for (let start = 0; start === 0 || start < attributes.length; start += FIELDS_PER_QUERY) {
    const part = attributes.slice(start, start + FIELDS_PER_QUERY);
    const fields = start === 0 ? [count('t', key, 'n'), count('t', key, 'k', true)] : [];
    part.forEach((attribute, index) => {
      fields.push(count('t', attribute.name, `f${index}`));
      if (DATES.has(typeOf(attribute))) fields.push({ variable: 't', field: attribute.name, function: 'max', as: `m${index}` });
    });
    const row = await numbers(client, `Count ${definition.name}`, [step({ objects: [object(0, 't', definition.name)] }, { to_user: true, fields })]);
    if (start === 0) { result.rows = integer(row.n); result.distinctKeys = integer(row.k); }
    part.forEach((attribute, index) => {
      result.filled[attribute.name] = integer(row[`f${index}`]);
      if (DATES.has(typeOf(attribute))) result.latest[attribute.name] = row[`m${index}`] ?? null;
    });
  }
  return result;
}

/**
 * Tells which end of a relationship holds the reference. The other end is the primary key it points to.
 * Returns a reason instead when the ends do not say it.
 */
export function referenceSide(relationship, classes) {
  if (relationship.type && relationship.type !== 'fk') return { skipped: 'NOT_A_KEY_REFERENCE' };
  const ends = [[relationship.fromClass, relationship.fromField], [relationship.toClass, relationship.toField]].map(([name, field]) => {
    const definition = classes.get(name);
    const attribute = definition && enabled(definition).find(item => item.name === field);
    return { name, field, attribute, keys: definition ? primaryKeys(definition) : [] };
  });
  if (ends.some(end => !end.attribute)) return { skipped: 'BROKEN_DEFINITION' };
  const [fromIsKey, toIsKey] = ends.map(end => end.keys.length === 1 && end.keys[0].name === end.field);
  if (fromIsKey === toIsKey) return { skipped: fromIsKey ? 'KEY_TO_KEY' : 'NO_KEY_END' };
  const source = ends[toIsKey ? 0 : 1];
  if (source.keys.length !== 1) return { skipped: 'NO_SINGLE_KEY' };
  return { index: toIsKey ? 0 : 1, className: source.name, field: source.field, key: source.keys[0].name, text: TEXT.has(typeOf(source.attribute)) };
}

async function countLink(client, name, relationship, classes) {
  const source = referenceSide(relationship, classes);
  if (source.skipped) return source;
  const used = [{ field: source.field, operator: 'is not', value: null }];
  if (source.text) used.push({ field: source.field, operator: '!=', value: '' });
  const condition = { operator: 'logic', and: used };
  const ends = [relationship.fromClass, relationship.toClass].map((className, index) => object(index, `t${index}`, className, index === source.index ? condition : undefined));
  // References are counted first: a record added in between can hide a broken reference for one run, but not invent one.
  const references = integer((await numbers(client, `Count references of ${name}`, [
    step({ objects: [object(0, 't', source.className, condition)] }, { to_user: true, fields: [count('t', source.key, 'n', true)] }),
  ])).n);
  const matched = integer((await numbers(client, `Count matches of ${name}`, [
    step({ objects: ends, relationship: [{ from: 0, to: 1, type: [name], min_hops: 1, max_hops: 1 }] },
      { to_user: false, save_table: 'temp01', fields: [{ variable: `t${source.index}`, field: source.key, as: 'k' }] }),
    step({ objects: [object(0, 't', 'temp01')] }, { to_user: true, fields: [count('t', 'k', 'n', true)] }),
  ])).n);
  return { className: source.className, field: source.field, references, matched };
}

/** Runs the jobs with a few in parallel. A failed job becomes { error } so that the rest still counts. */
async function pool(entries, size, work) {
  const results = {};
  const queue = [...entries];
  await Promise.all(Array.from({ length: size }, async () => {
    while (queue.length) {
      const [name, value] = queue.shift();
      try { results[name] = await work(name, value); } catch (error) { results[name] = { error: error.message }; }
    }
  }));
  return results;
}

const attempt = async read => { try { return await read(); } catch (error) { return { error: error.message }; } };
const list = async read => attempt(async () => {
  const value = await read();
  if (!Array.isArray(value)) throw Error('Unexpected response');
  return value;
});

export async function collect(client, { data = true, runMetrics = false, parallel = 3, now = () => Date.now() } = {}) {
  const schema = await client.api('/admin/getSchema');
  if (!Array.isArray(schema?.classDefs)) throw Error('The model could not be read');
  const classes = new Map(schema.classDefs.map(definition => [definition.name, definition]));
  const relationships = schema.relationshipDefs ?? {};
  const [metrics, actions, triggers] = await Promise.all([
    list(() => client.api('/metricView/queryList', {})),
    list(() => client.api('/action/queryList', {})),
    list(async () => (await client.api('/platform/triggers')).tasks),
  ]);
  const snapshot = { takenAt: now(), schema, metrics, actions, triggers, counts: null, links: null, runs: null };
  if (data) {
    snapshot.counts = await pool(classes, parallel, (name, definition) => countClass(client, definition));
    snapshot.links = await pool(Object.entries(relationships), parallel, (name, relationship) => countLink(client, name, relationship, classes));
  }
  if (runMetrics && Array.isArray(metrics)) {
    const runnable = metrics.filter(metric => metric.status === 'PUBLISHED' && !(metric.function?.parameters ?? []).length);
    // One at a time: these run Python and must not slow down the people who are working.
    snapshot.runs = await pool(runnable.map(metric => [metric.id, metric]), 1, async id => {
      const start = now();
      await client.api('/metricView/execute', { id, param: {} });
      return { ms: now() - start };
    });
  }
  return snapshot;
}
