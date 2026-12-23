// A small stand-in for the platform: a fictional shop with known defects, and only the query shapes this tool sends.
import http from 'node:http';

export const takenAt = Date.parse('2026-03-01T12:00:00Z');
const day = 86400000;
const attribute = (name, type = 'varchar', extra = {}) => ({ name, showName: name, desc: `About ${name}`, type, enable: true, primaryKey: false, ...extra });
const id = attribute('id', 'varchar', { primaryKey: true });
const define = (name, showName, attrs, desc = `One ${name}`) => ({ name, showName, desc, attrs });
const link = (fromClass, fromField, toClass, toField, extra = {}) => ({ fromClass, fromField, toClass, toField, type: 'fk', desc: '', ...extra });

export const schema = () => ({
  datasetDesc: 'Fictional shop',
  classDefs: [
    define('customer', 'Customer', [id, attribute('name'), attribute('parent_id')]),
    define('sales_order', 'Order', [id, attribute('customer_id'), attribute('ordered_on', 'date'), attribute('coupon'), attribute('old_code', 'varchar', { enable: false })]),
    define('order_line', 'Order Line', [id, attribute('order_id'), attribute('quantity', 'int', { desc: '' }), attribute('photo', 'vector')]),
    define('delivery', 'Order', [id, attribute('order_id')], ''),
    define('audit_note', 'Audit Note', [attribute('text')]),
  ],
  relationshipDefs: {
    order_of_customer: link('sales_order', 'customer_id', 'customer', 'id'),
    order_has_line: link('sales_order', 'id', 'order_line', 'order_id'),
    customer_has_child: link('customer', 'id', 'customer', 'parent_id'),
    delivery_of_order: link('delivery', 'order_id', 'sales_order', 'id'),
    order_uses_old_code: link('sales_order', 'old_code', 'customer', 'id'),
    order_in_campaign: link('sales_order', 'id', 'campaign', 'id'),
    order_same_as_customer: link('sales_order', 'id', 'customer', 'id'),
    customer_likes_order: link('customer', 'id', 'sales_order', 'id', { type: 'n:n', linkTable: 'likes' }),
  },
});

export const tables = () => ({
  customer: [['C1', 'Ada', null], ['C2', 'Ben', 'C1'], ['C3', 'Cem', '']].map(([key, name, parent]) => ({ id: key, name, parent_id: parent })),
  // O2 names a customer who does not exist, O3 none at all.
  sales_order: [['O1', 'C1', '2026-02-01'], ['O2', 'C9', '2026-02-19'], ['O3', '', null], ['O4', 'C2', '2026-01-05']].map(([key, customer, on]) => ({ id: key, customer_id: customer, ordered_on: on, coupon: null, old_code: null })),
  // L2 is there twice, L3 belongs to a deleted order.
  order_line: [['L1', 'O1', 1], ['L2', 'O2', 2], ['L2', 'O2', 2], ['L3', 'O8', 5]].map(([key, order, quantity]) => ({ id: key, order_id: order, quantity, photo: null })),
  delivery: [],
  audit_note: [{ text: 'x' }],
});

const metric = (key, extra = {}) => ({ id: key, name: `Metric ${key}`, description: 'When to use it', status: 'PUBLISHED', modifyTimestamp: takenAt - 30 * day, function: { parameters: [] }, ...extra });
export const definitions = () => ({
  metrics: [metric('m1'), metric('m2', { description: ' ' }), metric('m3', { status: 'PENDING_REVIEW' }), metric('m4', { status: 'PENDING_REVIEW', modifyTimestamp: takenAt - day }), metric('broken'), metric('m6', { function: { parameters: [{ name: 'p' }] } })],
  actions: [metric('a1', { name: 'Close Order', target: { className: 'sales_order', keyParameter: 'id' } }), metric('a2', { name: 'Tag Campaign', target: { className: 'campaign', keyParameter: 'id' }, explanationStatus: 'failed' })],
  triggers: [
    { id: 't1', title: 'Nightly import', enabled: true, pause: null, nextRunAt: '2026-03-02T00:00:00Z', lastRun: { status: 'completed' } },
    { id: 't2', title: 'Weekly report', enabled: true, pause: null, nextRunAt: '2026-03-02T00:00:00Z', lastRun: { status: 'failed', finishedAt: '2026-02-28T00:00:00Z', error: { code: 'X', message: 'Mail server refused' } } },
    { id: 't3', title: 'Hourly sync', enabled: true, pause: { code: 'P', message: 'Too many failures' }, nextRunAt: null, lastRun: { status: 'failed' } },
    { id: 't4', title: 'Daily check', enabled: true, pause: null, nextRunAt: '2026-03-01T06:00:00Z', lastRun: null },
    { id: 't5', title: 'Old job', enabled: false, pause: null, nextRunAt: '2026-01-01T00:00:00Z', lastRun: { status: 'failed' } },
  ],
});

/** Answers the query shapes the tool uses: filters, one key reference, a temporary table, count and max. */
export function execute(dsl, data, relationships) {
  const saved = {};
  let answer;
  for (const { graph, output } of dsl.answer.steps) {
    const [pattern] = graph.patterns;
    const keep = object => row => (object.conditions?.properties.and ?? []).every(({ field, operator, value }) => {
      if (operator === 'is not') return row[field] !== value;
      if (operator === '!=') return row[field] !== null && row[field] !== value;
      throw Error(`Unsupported operator ${operator}`);
    });
    const read = object => {
      const rows = saved[object.class] ?? data[object.class];
      if (!rows) throw Error(`Unknown class ${object.class}`);
      return rows.filter(keep(object));
    };
    let joined = read(pattern.objects[0]).map(row => ({ [pattern.objects[0].variable]: row }));
    if (pattern.relationship) {
      const [edge] = pattern.relationship;
      const { fromField, toField } = relationships[edge.type[0]];
      const [first, second] = pattern.objects;
      joined = joined.flatMap(row => read(second).filter(other => row[first.variable][fromField] !== null && row[first.variable][fromField] === other[toField]).map(other => ({ ...row, [second.variable]: other })));
    }
    if (output.save_table) { saved[output.save_table] = joined.map(row => Object.fromEntries(output.fields.map(field => [field.as, row[field.variable][field.field]]))); continue; }
    answer = [Object.fromEntries(output.fields.map(field => {
      const values = joined.map(row => row[field.variable][field.field]).filter(value => value !== null);
      if (field.function === 'count') return [field.as, field.distinct ? new Set(values).size : values.length];
      return [field.as, values.sort().at(-1) ?? null];
    }))];
  }
  return { data: [{ answer }] };
}

export async function serve({ model = schema(), data = tables(), defs = definitions(), run = dsl => execute(dsl, data, model.relationshipDefs), refuse = () => false } = {}) {
  const calls = [];
  const server = http.createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks)) : null;
    const path = request.url.replace('/api/data-query', '');
    calls.push({ method: request.method, path, body, key: request.headers['x-api-key'] });
    const answers = {
      'GET /admin/getSchema': () => ({ success: true, data: model }),
      'POST /ontology/query/execute-dsl': () => run(body.dsl),
      'POST /metricView/queryList': () => ({ success: true, data: defs.metrics }),
      'POST /action/queryList': () => ({ success: true, data: defs.actions }),
      'GET /platform/triggers': () => ({ tasks: defs.triggers, timeZone: 'UTC' }),
      'POST /metricView/execute': () => (body.id === 'broken' ? { success: false, message: 'secret detail' } : { success: true, data: [] }),
    };
    let status = 200;
    let value;
    try {
      const answer = answers[`${request.method} ${path}`];
      if (!answer || refuse(path, body)) { status = answer ? 403 : 404; value = { success: false, code: 'REFUSED' }; } else value = await answer();
    } catch (error) { status = 400; value = { success: false, message: error.message }; }
    response.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(value));
  });
  await new Promise(done => { server.listen(0, '127.0.0.1', done); });
  return { url: `http://127.0.0.1:${server.address().port}`, calls, close: () => new Promise(done => { server.close(done); server.closeAllConnections(); }) };
}
