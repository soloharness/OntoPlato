// Turns what was read into findings. Pure functions: no requests, no clock.
import { enabled, primaryKeys, referenceSide } from './collect.mjs';

const DAY = 86400000;
const blank = value => !String(value ?? '').trim();
const failed = value => value && typeof value === 'object' && !Array.isArray(value) && typeof value.error === 'string';

/** Level of every code. `unchecked` means: this could not be looked at, so nothing is known about it. */
export const levels = {
  LINK_BROKEN: 'problem', KEY_DUPLICATE: 'problem', REFERENCE_BROKEN: 'problem', DATA_STALE: 'problem', ACTION_TARGET_MISSING: 'problem',
  METRIC_FAILED: 'problem', TRIGGER_FAILED: 'problem', TRIGGER_PAUSED: 'problem', TRIGGER_OVERDUE: 'problem',
  KEY_MISSING: 'warning', CLASS_UNDESCRIBED: 'warning', NAME_SHARED: 'warning', CLASS_EMPTY: 'warning', LINK_UNUSED: 'warning',
  CAPABILITY_UNDESCRIBED: 'warning', EXPLANATION_FAILED: 'warning', REVIEW_WAITING: 'warning', METRIC_SLOW: 'warning',
  ATTRIBUTES_UNDESCRIBED: 'note', ATTRIBUTES_EMPTY: 'note', CLASS_ISOLATED: 'note',
  NOT_READ: 'unchecked', CLASS_NOT_COUNTED: 'unchecked', LINK_NOT_COUNTED: 'unchecked',
};
export const defaults = { reviewDays: 7, slowMs: 10000, overdueMinutes: 60, fresh: [] };

/** Accepts ISO text or milliseconds. Times without a zone are read as UTC. */
export function instant(value) {
  if (typeof value === 'number') return value;
  const text = String(value ?? '').trim().replace(' ', 'T');
  if (!/^\d{4}-\d{2}-\d{2}/.test(text)) return NaN;
  return Date.parse(/T/.test(text) && !/(Z|[+-]\d{2}:?\d{2})$/i.test(text) ? `${text}Z` : text);
}

export function examine(snapshot, options = {}) {
  const settings = { ...defaults, ...options };
  const { schema, takenAt } = snapshot;
  const findings = [];
  const add = (code, area, subject, facts = {}) => findings.push({ id: `${code}|${area}|${subject}${facts.field ? `.${facts.field}` : ''}`, code, level: levels[code], area, subject, ...facts });
  const classes = new Map(schema.classDefs.map(definition => [definition.name, definition]));
  const relationships = Object.entries(schema.relationshipDefs ?? {});

  // Model
  const linked = new Set(relationships.flatMap(([, item]) => [item.fromClass, item.toClass]));
  const names = byLabel(schema.classDefs);
  for (const [label, members] of names) if (label && members.length > 1) add('NAME_SHARED', 'model', members.map(item => item.name).sort().join(', '), { label: members[0].showName });
  for (const definition of schema.classDefs) {
    if (primaryKeys(definition).length !== 1) add('KEY_MISSING', 'model', definition.name, { count: primaryKeys(definition).length });
    if (blank(definition.desc)) add('CLASS_UNDESCRIBED', 'model', definition.name);
    if (!linked.has(definition.name) && classes.size > 1) add('CLASS_ISOLATED', 'model', definition.name);
    const undescribed = enabled(definition).filter(attribute => blank(attribute.desc)).map(attribute => attribute.name);
    if (undescribed.length) add('ATTRIBUTES_UNDESCRIBED', 'model', definition.name, { items: undescribed });
  }
  for (const [name, relationship] of relationships) {
    const missing = [];
    for (const [className, field] of [[relationship.fromClass, relationship.fromField], [relationship.toClass, relationship.toField]]) {
      if (!classes.has(className)) missing.push(String(className));
      else if (field && !enabled(classes.get(className)).some(attribute => attribute.name === field)) missing.push(`${className}.${field}`);
    }
    if (missing.length) add('LINK_BROKEN', 'model', name, { items: missing });
  }

  // Data
  if (snapshot.counts) {
    for (const [name, count] of Object.entries(snapshot.counts)) {
      if (count.error) { add('CLASS_NOT_COUNTED', 'data', name, { reason: count.error }); continue; }
      if (count.skipped) { add('CLASS_NOT_COUNTED', 'data', name, { reasonCode: count.skipped }); continue; }
      if (count.rows > count.distinctKeys) add('KEY_DUPLICATE', 'data', name, { count: count.rows - count.distinctKeys, total: count.rows });
      if (!count.rows) add('CLASS_EMPTY', 'data', name);
      else {
        const empty = Object.keys(count.filled).filter(attribute => !count.filled[attribute]);
        if (empty.length) add('ATTRIBUTES_EMPTY', 'data', name, { items: empty });
      }
    }
    for (const [name, link] of Object.entries(snapshot.links ?? {})) {
      if (link.error) add('LINK_NOT_COUNTED', 'data', name, { reason: link.error });
      else if (link.skipped === 'BROKEN_DEFINITION') continue; // Already reported as LINK_BROKEN.
      else if (link.skipped) add('LINK_NOT_COUNTED', 'data', name, { reasonCode: link.skipped });
      else if (link.references > link.matched) add('REFERENCE_BROKEN', 'data', name, { className: link.className, attribute: link.field, count: link.references - link.matched, total: link.references });
      else if (!link.references && snapshot.counts[link.className]?.rows) add('LINK_UNUSED', 'data', name, { className: link.className, attribute: link.field });
    }
    for (const rule of settings.fresh) {
      const count = snapshot.counts[rule.className];
      if (count?.error || count?.skipped) continue; // Already reported as CLASS_NOT_COUNTED.
      if (!count || !(rule.field in count.latest)) { add('NOT_READ', 'data', rule.className, { field: rule.field, reasonCode: 'NO_SUCH_DATE' }); continue; }
      const latest = instant(count.latest[rule.field]);
      const age = Number.isNaN(latest) ? null : Math.floor((takenAt - latest) / DAY);
      if (age === null || age > rule.days) add('DATA_STALE', 'data', rule.className, { field: rule.field, latest: count.latest[rule.field], days: age, limit: rule.days });
    }
  }

  // Capabilities
  for (const [area, items] of [['metric', snapshot.metrics], ['action', snapshot.actions]]) {
    if (failed(items)) { add('NOT_READ', area, area, { reason: items.error }); continue; }
    for (const item of items) {
      const facts = { ref: item.id };
      if (item.status === 'PUBLISHED' && blank(item.description)) add('CAPABILITY_UNDESCRIBED', area, item.name, facts);
      if (item.explanationStatus === 'failed' || item.explanationError || item.function?.explanationError) add('EXPLANATION_FAILED', area, item.name, facts);
      const since = instant(item.modifyTimestamp ?? item.createTimestamp);
      const waiting = Math.floor((takenAt - since) / DAY);
      if (item.status === 'PENDING_REVIEW' && waiting >= settings.reviewDays) add('REVIEW_WAITING', area, item.name, { ...facts, days: waiting });
      if (area === 'action' && item.target?.className && !classes.has(item.target.className)) add('ACTION_TARGET_MISSING', area, item.name, { ...facts, className: item.target.className });
      const run = area === 'metric' ? snapshot.runs?.[item.id] : null;
      if (run?.error) add('METRIC_FAILED', area, item.name, { ...facts, reason: run.error });
      else if (run && run.ms > settings.slowMs) add('METRIC_SLOW', area, item.name, { ...facts, ms: run.ms });
    }
  }

  // Triggers
  if (failed(snapshot.triggers)) add('NOT_READ', 'trigger', 'trigger', { reason: snapshot.triggers.error });
  else for (const trigger of snapshot.triggers) {
    const facts = { ref: trigger.id };
    if (trigger.pause) add('TRIGGER_PAUSED', 'trigger', trigger.title, { ...facts, reason: trigger.pause.message ?? trigger.pause.code });
    else if (trigger.enabled && trigger.lastRun?.status === 'failed') add('TRIGGER_FAILED', 'trigger', trigger.title, { ...facts, reason: trigger.lastRun.error?.message ?? trigger.lastRun.error?.code, at: trigger.lastRun.finishedAt ?? trigger.lastRun.startedAt });
    const late = Math.floor((takenAt - instant(trigger.nextRunAt)) / 60000);
    if (trigger.enabled && !trigger.pause && !trigger.activeRunId && late >= settings.overdueMinutes) add('TRIGGER_OVERDUE', 'trigger', trigger.title, { ...facts, minutes: late });
  }

  // Two capabilities or triggers may share a name; keep their ids apart.
  const seen = new Map();
  for (const finding of findings) seen.set(finding.id, (seen.get(finding.id) ?? 0) + 1);
  for (const finding of findings) if (seen.get(finding.id) > 1 && finding.ref) finding.id += `#${finding.ref}`;
  const order = ['problem', 'warning', 'unchecked', 'note'];
  findings.sort((a, b) => order.indexOf(a.level) - order.indexOf(b.level) || Object.keys(levels).indexOf(a.code) - Object.keys(levels).indexOf(b.code) || (b.count ?? 0) - (a.count ?? 0) || String(a.subject).localeCompare(String(b.subject), 'en'));
  return findings;
}

function byLabel(definitions) {
  const groups = new Map();
  for (const definition of definitions) {
    const label = String(definition.showName ?? '').trim().toLowerCase();
    groups.set(label, [...(groups.get(label) ?? []), definition]);
  }
  return groups;
}

/** The report holds names and numbers only: no record, no attribute value except the newest date of a checked field. */
export function report(snapshot, findings, { name, options = {} } = {}) {
  const { schema } = snapshot;
  const map = new Map(schema.classDefs.map(definition => [definition.name, definition]));
  const about = name => findings.filter(item => ['model', 'data'].includes(item.area) && (item.className ?? item.subject) === name);
  // Findings are sorted by level, so the first one is the worst.
  const state = name => about(name)[0]?.level ?? 'ok';
  const classes = schema.classDefs.map(definition => {
    const count = snapshot.counts?.[definition.name];
    const filled = count?.filled && count.rows ? Object.values(count.filled) : [];
    return {
      name: definition.name, label: definition.showName ?? '', attributes: enabled(definition).length,
      described: enabled(definition).filter(attribute => !blank(attribute.desc)).length,
      rows: count?.rows ?? null, filled: filled.length ? filled.reduce((sum, value) => sum + value, 0) / (filled.length * count.rows) : null,
      state: state(definition.name),
    };
  });
  const links = Object.entries(schema.relationshipDefs ?? {}).map(([link, relationship]) => {
    const count = snapshot.links?.[link];
    const side = referenceSide(relationship, map);
    return { name: link, from: relationship.fromClass, to: relationship.toClass, holder: side.className ? `${side.className}.${side.field}` : null, references: count?.references ?? null, matched: count?.matched ?? null };
  });
  const size = value => (Array.isArray(value) ? value.length : null);
  const summary = { problem: 0, warning: 0, unchecked: 0, note: 0 };
  for (const finding of findings) summary[finding.level] += 1;
  return {
    reportVersion: 1, name, takenAt: new Date(snapshot.takenAt).toISOString(),
    scope: { data: Boolean(snapshot.counts), metricRuns: snapshot.runs ? Object.keys(snapshot.runs).length : null, settings: { ...defaults, ...options } },
    totals: { classes: classes.length, relationships: links.length, metrics: size(snapshot.metrics), actions: size(snapshot.actions), triggers: size(snapshot.triggers) },
    summary, findings, classes, links,
  };
}

/** Compares with an earlier report. Something that could not be checked this time does not count as solved. */
export function compare(current, previous) {
  if (previous?.reportVersion !== 1 || !Array.isArray(previous.findings)) throw Error('The previous report is not a report of this tool');
  if (previous.name !== current.name) throw Error(`The previous report is about "${previous.name}", not "${current.name}"`);
  const before = new Set(previous.findings.map(finding => finding.id));
  const now = new Set(current.findings.map(finding => finding.id));
  for (const finding of current.findings) finding.isNew = !before.has(finding.id);
  const covered = finding => !(finding.area === 'data' && !current.scope.data)
    && !(['METRIC_FAILED', 'METRIC_SLOW'].includes(finding.code) && current.scope.metricRuns === null)
    && !current.findings.some(item => item.level === 'unchecked' && item.area === finding.area && (item.subject === finding.subject || item.subject === item.area));
  const gone = previous.findings.filter(finding => finding.level !== 'unchecked' && !now.has(finding.id));
  current.comparedWith = { takenAt: previous.takenAt, solved: gone.filter(covered), unknown: gone.filter(finding => !covered(finding)) };
  return current;
}
