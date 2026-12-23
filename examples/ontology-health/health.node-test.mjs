import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { Client } from '../manufacturing/lib/client.mjs';
import { run } from './check.mjs';
import { collect, referenceSide } from './collect.mjs';
import { page } from './page.mjs';
import { compare, examine, instant, levels, report } from './rules.mjs';
import { definitions, schema, serve, tables, takenAt } from './testing/server.mjs';
import { describe, wording } from './text.mjs';

const fresh = [{ className: 'sales_order', field: 'ordered_on', days: 7 }];
async function check(server = {}, collecting = {}, options = { fresh }) {
  const platform = await serve(server);
  try {
    const snapshot = await collect(new Client(platform.url), { now: () => takenAt, ...collecting });
    return { snapshot, calls: platform.calls, result: report(snapshot, examine(snapshot, options), { name: 'Shop', options }) };
  } finally { await platform.close(); }
}
const brief = (result, ...wanted) => result.findings.filter(item => wanted.includes(item.level)).map(item => `${item.code} ${item.subject}`).sort();
const find = (result, code, subject) => result.findings.find(item => item.code === code && (!subject || item.subject === subject));
const sound = () => {
  const model = schema();
  model.classDefs = model.classDefs.slice(0, 2);
  model.classDefs[1].attrs = model.classDefs[1].attrs.filter(item => !['coupon', 'old_code'].includes(item.name));
  model.relationshipDefs = { order_of_customer: model.relationshipDefs.order_of_customer };
  const data = tables();
  data.sales_order = data.sales_order.filter(row => row.id !== 'O2');
  return { model, data, defs: { metrics: [], actions: [], triggers: [] } };
};

test('every planted defect is found, and nothing else', async () => {
  const { result } = await check({}, { runMetrics: true });
  assert.deepEqual(brief(result, 'problem'), [
    'ACTION_TARGET_MISSING Tag Campaign', 'DATA_STALE sales_order', 'KEY_DUPLICATE order_line', 'LINK_BROKEN order_in_campaign', 'LINK_BROKEN order_uses_old_code', 'METRIC_FAILED Metric broken',
    'REFERENCE_BROKEN order_has_line', 'REFERENCE_BROKEN order_of_customer', 'TRIGGER_FAILED Weekly report', 'TRIGGER_OVERDUE Daily check', 'TRIGGER_PAUSED Hourly sync',
  ]);
  assert.deepEqual(brief(result, 'warning'), [
    'CAPABILITY_UNDESCRIBED Metric m2', 'CLASS_EMPTY delivery', 'CLASS_UNDESCRIBED delivery', 'EXPLANATION_FAILED Tag Campaign', 'KEY_MISSING audit_note', 'NAME_SHARED delivery, sales_order', 'REVIEW_WAITING Metric m3',
  ]);
  assert.deepEqual(brief(result, 'unchecked'), ['CLASS_NOT_COUNTED audit_note', 'LINK_NOT_COUNTED customer_likes_order', 'LINK_NOT_COUNTED order_same_as_customer']);
  assert.deepEqual(brief(result, 'note'), ['ATTRIBUTES_EMPTY sales_order', 'ATTRIBUTES_UNDESCRIBED order_line', 'CLASS_ISOLATED audit_note']);
});

test('a sound domain has no finding', async () => {
  const { result } = await check(sound(), {}, {});
  assert.deepEqual(result.findings, []);
  assert.equal(result.classes[0].state, 'ok');
});

test('the numbers are right on both directions of a reference', async () => {
  const { result } = await check();
  const numbers = name => { const { className, attribute, count, total } = find(result, 'REFERENCE_BROKEN', name); return [className, attribute, count, total]; };
  assert.deepEqual(numbers('order_of_customer'), ['sales_order', 'customer_id', 1, 3], 'an empty text is not a reference');
  assert.deepEqual(numbers('order_has_line'), ['order_line', 'order_id', 1, 3], 'a repeated record counts once');
  assert.equal(result.links.find(item => item.name === 'customer_has_child').holder, 'customer.parent_id');
  assert.equal(find(result, 'REFERENCE_BROKEN', 'customer_has_child'), undefined);
  const duplicate = find(result, 'KEY_DUPLICATE');
  assert.deepEqual([duplicate.count, duplicate.total], [1, 4]);
  assert.deepEqual(find(result, 'ATTRIBUTES_EMPTY').items, ['coupon']);
  assert.equal(find(result, 'DATA_STALE').days, 10);
});

test('the end that holds the reference is only named when the keys say so', () => {
  const classes = new Map(schema().classDefs.map(item => [item.name, item]));
  const side = name => referenceSide(schema().relationshipDefs[name], classes);
  assert.equal(side('order_of_customer').index, 0);
  assert.equal(side('order_has_line').index, 1);
  assert.equal(side('order_same_as_customer').skipped, 'KEY_TO_KEY');
  assert.equal(side('customer_likes_order').skipped, 'NOT_A_KEY_REFERENCE');
  assert.equal(side('order_in_campaign').skipped, 'BROKEN_DEFINITION');
  assert.equal(referenceSide({ fromClass: 'customer', fromField: 'name', toClass: 'sales_order', toField: 'coupon' }, classes).skipped, 'NO_KEY_END');
});

test('only read requests are sent, and metrics run only on request', async () => {
  const reads = ['GET /admin/getSchema', 'GET /platform/triggers', 'POST /action/queryList', 'POST /metricView/queryList', 'POST /ontology/query/execute-dsl'];
  const sent = calls => [...new Set(calls.map(call => `${call.method} ${call.path}`))].sort();
  assert.deepEqual(sent((await check()).calls), reads);
  const { calls } = await check({}, { runMetrics: true });
  assert.deepEqual(calls.filter(call => call.path === '/metricView/execute').map(call => call.body.id), ['m1', 'm2', 'broken']);
  const { calls: modelOnly, result } = await check({}, { data: false }, {});
  assert.deepEqual(sent(modelOnly), reads.slice(0, 4));
  assert.equal(result.findings.some(item => item.area === 'data'), false);
});

test('what cannot be read is reported as not checked, never as sound', async () => {
  const { result } = await check({ ...sound(), refuse: (path, body) => path === '/action/queryList' || path === '/platform/triggers' || JSON.stringify(body)?.includes('Count sales_order') }, {}, { fresh });
  assert.deepEqual(result.findings.map(item => `${item.code} ${item.subject}`), ['NOT_READ action', 'NOT_READ trigger', 'CLASS_NOT_COUNTED sales_order']);
  assert.equal(result.classes.find(item => item.name === 'sales_order').rows, null);
  assert.equal(result.classes.find(item => item.name === 'sales_order').state, 'unchecked');
  // The platform can answer HTTP 200 with an error and no rows.
  const silent = await check({ ...sound(), run: () => ({ data: [{ mqls: [] }], error: 'Query execution failed' }) }, {}, {});
  assert.deepEqual([...new Set(silent.result.findings.map(item => item.code))].sort(), ['CLASS_NOT_COUNTED', 'LINK_NOT_COUNTED']);
  const odd = await check({ ...sound(), run: dsl => ({ data: [{ answer: [Object.fromEntries(dsl.answer.steps.at(-1).output.fields.map(field => [field.as, null]))] }] }) }, {}, {});
  assert.deepEqual([...new Set(odd.result.findings.map(item => item.code))].sort(), ['CLASS_NOT_COUNTED', 'LINK_NOT_COUNTED']);
  const unknownDate = await check(sound(), {}, { fresh: [{ className: 'customer', field: 'born_on', days: 1 }] });
  assert.deepEqual(unknownDate.result.findings.map(item => item.code), ['NOT_READ']);
  await assert.rejects(check({ refuse: path => path === '/admin/getSchema' }), /403/);
});

test('wide classes are counted in several queries', async () => {
  const wide = sound();
  const extra = Array.from({ length: 95 }, (_, index) => ({ ...wide.model.classDefs[0].attrs[1], name: `extra_${index}` }));
  wide.model.classDefs[0].attrs.push(...extra);
  for (const row of wide.data.customer) for (const item of extra) row[item.name] = item.name === 'extra_90' ? null : 'x';
  const { result, calls } = await check(wide, {}, {});
  assert.equal(calls.filter(call => call.body?.dsl?.problem === 'Count customer').length, 3);
  assert.deepEqual(find(result, 'ATTRIBUTES_EMPTY').items, ['extra_90']);
});

test('dates are read the same everywhere', () => {
  assert.equal(instant('2026-02-01'), Date.parse('2026-02-01T00:00:00Z'));
  assert.equal(instant('2026-02-01 08:30:00'), Date.parse('2026-02-01T08:30:00Z'));
  assert.equal(instant('2026-02-01T08:30:00+08:00'), Date.parse('2026-02-01T00:30:00Z'));
  assert.equal(instant(5), 5);
  for (const value of [null, undefined, '', 'soon']) assert.ok(Number.isNaN(instant(value)));
});

test('a comparison tells new, solved and unknown apart', async () => {
  const before = (await check({}, { runMetrics: true })).result;
  const data = tables();
  data.order_line = data.order_line.slice(0, 2);
  data.customer.push({ id: 'C1', name: 'Twin', parent_id: null });
  const after = compare((await check({ data, refuse: path => path === '/action/queryList' })).result, before);
  assert.deepEqual(after.findings.filter(item => item.isNew).map(item => `${item.code} ${item.subject}`), ['KEY_DUPLICATE customer', 'NOT_READ action']);
  assert.deepEqual(after.comparedWith.solved.map(item => item.code).sort(), ['KEY_DUPLICATE', 'REFERENCE_BROKEN']);
  assert.deepEqual(after.comparedWith.unknown.map(item => item.code).sort(), ['ACTION_TARGET_MISSING', 'EXPLANATION_FAILED', 'METRIC_FAILED']);
  const modelOnly = compare((await check({}, { data: false }, {})).result, before);
  assert.deepEqual(modelOnly.comparedWith.solved, []);
  assert.throws(() => compare(structuredClone(before), { ...before, name: 'Other' }), /Other/);
  assert.throws(() => compare(structuredClone(before), { some: 'file' }), /not a report/);
});

test('findings of capabilities with the same name keep different ids', async () => {
  const defs = definitions();
  defs.metrics = ['x1', 'x2'].map(id => ({ ...defs.metrics[1], id, name: 'Twin' }));
  const { result } = await check({ defs });
  const ids = result.findings.map(item => item.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('every finding has a level and wording in both languages', async () => {
  const codes = Object.keys(levels).sort();
  assert.deepEqual(Object.keys(wording.en).sort(), codes);
  assert.deepEqual(Object.keys(wording.zh).sort(), codes);
  const { result } = await check({}, { runMetrics: true });
  for (const lang of ['en', 'zh']) for (const finding of result.findings) {
    const { title, detail, advice } = describe(finding, lang);
    for (const part of [title, detail, advice]) assert.ok(part && !/undefined|null|NaN|\[object/.test(part), `${finding.code}: ${part}`);
  }
});

test('the page shows names as text and loads nothing', async () => {
  const model = schema();
  model.classDefs[0].showName = '</script><img src=x onerror=alert(1)>';
  model.classDefs[0].desc = '';
  const defs = definitions();
  defs.triggers[1].lastRun.error.message = '"><script>alert(2)</script>';
  const { result } = await check({ model, defs });
  for (const lang of ['en', 'zh']) {
    const html = page(result, lang);
    assert.equal(html.match(/<script/g).length, 1);
    assert.equal(html.includes('<img'), false);
    assert.equal(/https?:\/\//.test(html), false);
    assert.equal(/undefined|NaN|\[object/.test(html), false);
    assert.ok(html.includes("default-src 'none'"));
  }
});

test('the report holds no record content', async () => {
  const { result } = await check();
  const text = JSON.stringify(result);
  for (const value of ['Ada', 'Ben', 'C9', 'O8']) assert.equal(text.includes(`"${value}"`), false, value);
});

test('the command writes both files and reports by exit code', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'health-'));
  const platform = await serve();
  const lines = [];
  const call = (...extra) => run(['--url', platform.url, '--out', directory, '--name', 'Shop', ...extra], { ONTOMATO_API_KEY: 'change-me' }, line => lines.push(line));
  try {
    assert.equal(await call('--fresh', 'sales_order.ordered_on=7'), 1);
    assert.ok(platform.calls.every(item => item.key === 'change-me'));
    const saved = readFileSync(join(directory, 'health.json'), 'utf8');
    assert.equal(saved.includes('change-me') || saved.includes(platform.url), false);
    assert.ok(readFileSync(join(directory, 'health.html'), 'utf8').includes('Ontology health · Shop'));
    // Known problems do not fail the check again.
    assert.equal(await call('--fresh', 'sales_order.ordered_on=7', '--previous', join(directory, 'health.json'), '--language', 'zh'), 0);
    assert.ok(readFileSync(join(directory, 'health.html'), 'utf8').includes('本体健康检查 · Shop'));
    writeFileSync(join(directory, 'bad.json'), '{}');
    await assert.rejects(call('--previous', join(directory, 'bad.json')), /not a report/);
    await assert.rejects(call('--fresh', 'sales_order'), /CLASS.ATTRIBUTE=DAYS/);
    await assert.rejects(call('--fresh', 'a.b=1', '--model-only'), /--model-only/);
    await assert.rejects(call('--parallel', '0'), /1 to 8/);
    await assert.rejects(run(['--url', platform.url, '--out', directory], {}), /No credentials/);
    assert.equal(lines.some(line => /change-me/.test(line)), false);
  } finally { await platform.close(); rmSync(directory, { recursive: true, force: true }); }
});
