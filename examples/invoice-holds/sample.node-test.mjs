import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { actions, metrics, trials } from './capabilities.mjs';
import { data as sample, expectedReasons, ontomap } from './model.mjs';

const runtime = fileURLToPath(new URL('testing/query_runtime.py', import.meta.url));

/** Run one packaged function against a copy of the sample, optionally changed first. */
function run(key, parameters = {}, { change, user = 'ap.manager', env = {} } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'invoice-holds-'));
  try {
    const data = structuredClone(sample);
    change?.(data);
    fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify(data));
    fs.copyFileSync(runtime, path.join(dir, 'query_runtime.py'));
    for (const file of (metrics[key] ?? actions[key]).function.files) fs.writeFileSync(path.join(dir, file.path), file.content);
    const result = spawnSync('python3', ['main.py'], { cwd: dir, encoding: 'utf8', env: { ...process.env, PYTHONUTF8: '1',
      SAMPLE_DATA: path.join(dir, 'data.json'), SAMPLE_PARAMETERS: JSON.stringify(parameters),
      SAMPLE_IDENTITY: JSON.stringify(user ? { loginCode: user } : {}), ...env } });
    // A crash must not pass for a refusal.
    if (result.status !== 0) assert.match(result.stderr, /^(ValueError|RuntimeError): .+$/m);
    return { ok: result.status === 0, error: result.stderr, data: JSON.parse(fs.readFileSync(path.join(dir, 'data.json'), 'utf8')),
      output: result.status === 0 ? JSON.parse(result.stdout) : null };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
const find = (rows, id) => rows.find(row => row.id === id);
const explain = (id, change) => {
  const result = run('explain_hold', { invoice_id: id }, { change });
  assert.ok(result.ok, result.error);
  return Object.fromEntries(result.output.answer.map(row => [row.reason_code, row]));
};
const quantities = (id, change) => Object.fromEntries(Object.entries(explain(id, change)).map(([code, row]) => [code, row.quantity]));
const refused = (result, id) => {
  assert.equal(result.ok, false);
  assert.equal(find(result.data.supplier_invoice, id).status, find(sample.supplier_invoice, id).status);
  assert.equal(result.data.hold_decision.filter(d => d.status === 'effective').length, 0);
};

test('sample records fit the ontology, join, and reconcile with their lines', () => {
  for (const { name, attrs } of ontomap.classDefs) for (const row of sample[name]) assert.deepEqual(Object.keys(row).sort(), attrs.map(a => a.name).sort(), row.id);
  for (const link of Object.values(ontomap.relationshipDefs)) {
    const keys = new Set(sample[link.toClass].map(row => row.id));
    for (const row of sample[link.fromClass]) assert.ok(row[link.fromField] === null || keys.has(row[link.fromField]));
  }
  for (const invoice of sample.supplier_invoice) {
    const total = sample.invoice_line.filter(l => l.invoice_id === invoice.id).reduce((sum, l) => sum + l.quantity * l.unit_price, 0);
    assert.equal(invoice.total_amount, total);
  }
});

test('every held invoice shows the reasons worked out by hand', () => {
  const { output } = run('hold_worklist');
  assert.deepEqual(Object.fromEntries(output.answer.map(row => [row.invoice_id, row.reason_codes]).sort()), expectedReasons);
});

test('a price exactly at the limit passes and anything above it does not', () => {
  const price = value => data => { find(data.invoice_line, 'INV-03-L1').unit_price = value; };
  assert.deepEqual(Object.keys(explain('INV-03', price(10.2))), ['NONE']);
  assert.deepEqual(Object.keys(explain('INV-03', price(10.21))), ['PRICE_OVER']);
  // Within the percentage, but the excess on this order line is above the amount limit.
  const large = data => { price(10.2)(data); for (const [table, id, field] of [['po_line', 'PL-01', 'quantity'], ['goods_receipt', 'GR-01', 'accepted_qty'], ['invoice_line', 'INV-03-L1', 'quantity']]) find(data[table], id)[field] = 251; };
  assert.deepEqual(Object.keys(explain('INV-03', large)), ['PRICE_OVER']);
});

test('partial receipts and partial invoices are compared as running totals', () => {
  // 150 already paid + 100 billed = 250 against 200 received in two deliveries.
  assert.deepEqual(quantities('INV-16'), { RECEIPT_MISSING: 50 });
});

test('each quantity reason reports only the units it explains', () => {
  const receipt = values => data => Object.assign(find(data.goods_receipt, 'GR-03'), values);
  assert.deepEqual(quantities('INV-05'), { INSPECTION_PENDING: 20, QUALITY_REJECTED: 20 });
  assert.deepEqual(quantities('INV-05', receipt({ rejected_qty: 0 })), { INSPECTION_PENDING: 20, RECEIPT_MISSING: 20 });
  // Fully received: the buyer has to act, the warehouse has nothing to do.
  assert.deepEqual(quantities('INV-07'), { QTY_OVER_ORDERED: 20 });
  assert.deepEqual(quantities('INV-07', data => { find(data.invoice_line, 'INV-07-L1').quantity = 101; }), { NONE: null });
});

test('two pending invoices for the same goods cannot both be released', () => {
  assert.equal(explain('INV-08').NONE.invoices_behind, 1);
  assert.equal(explain('INV-09').QTY_OVER_ORDERED.can_override, false);
  assert.deepEqual(Object.keys(explain('INV-09', data => { find(data.supplier_invoice, 'INV-08').status = 'void'; })), ['NONE']);
});

test('lines of one invoice that bill the same order line count together', () => {
  assert.deepEqual(quantities('INV-15'), { QTY_OVER_ORDERED: 20 });
});

test('release re-checks the facts and records one effective decision', () => {
  refused(run('release_hold', { invoice_id: 'INV-04' }), 'INV-04');
  const late = data => data.goods_receipt.push({ id: 'GR-99', po_line_id: 'PL-02', received_on: '2026-12-01', accepted_qty: 80, inspecting_qty: 0, rejected_qty: 0 });
  const { ok, error, data } = run('release_hold', { invoice_id: 'INV-04' }, { change: late });
  assert.ok(ok, error);
  const invoice = find(data.supplier_invoice, 'INV-04');
  assert.equal(invoice.status, 'approved');
  assert.deepEqual(data.hold_decision.map(d => [d.id, d.status, d.decided_by]), [[invoice.last_decision_id, 'effective', 'ap.manager']]);
});

test('holds the rules cannot explain are never released', () => {
  refused(run('release_hold', { invoice_id: 'INV-14' }), 'INV-14');
  refused(run('release_hold', { invoice_id: 'INV-08' }, { change: data => { find(data.supplier_invoice, 'INV-08').erp_hold_reason = null; } }), 'INV-08');
});

test('the person who entered the invoice, or an unknown user, cannot release it', () => {
  refused(run('release_hold', { invoice_id: 'INV-08' }, { user: 'AP.Clerk' }), 'INV-08');
  refused(run('release_hold', { invoice_id: 'INV-08' }, { user: null }), 'INV-08');
});

test('an exception needs the exact current reasons, a justification and overridable reasons', () => {
  const accept = { invoice_id: 'INV-03', reason_codes: 'price_over', justification: 'Agreed increase' };
  assert.equal(find(run('release_with_exception', accept).data.supplier_invoice, 'INV-03').status, 'approved');
  refused(run('release_with_exception', { ...accept, reason_codes: 'PRICE_OVER, RECEIPT_MISSING' }), 'INV-03');
  refused(run('release_with_exception', { ...accept, justification: ' ' }), 'INV-03');
  refused(run('release_with_exception', { invoice_id: 'INV-05', reason_codes: 'INSPECTION_PENDING', justification: 'x' }), 'INV-05');
  refused(run('release_with_exception', { invoice_id: 'INV-05', reason_codes: 'INSPECTION_PENDING,QUALITY_REJECTED', justification: 'x' }), 'INV-05');
});

test('losing a race leaves the other decision in place and reports failure', () => {
  const rival = { class: 'supplier_invoice', id: 'INV-08', values: { status: 'approved', last_decision_id: 'decision-other' } };
  const { ok, data } = run('release_hold', { invoice_id: 'INV-08' }, { env: { SAMPLE_RIVAL: JSON.stringify(rival) } });
  assert.equal(ok, false);
  assert.equal(find(data.supplier_invoice, 'INV-08').last_decision_id, 'decision-other');
  assert.deepEqual(data.hold_decision.map(d => d.status), ['not_applied']);
});

test('held value lists every cause but counts each invoice once in the total', () => {
  const { output } = run('held_value_by_cause');
  for (const currency of ['USD', 'EUR']) {
    const held = sample.supplier_invoice.filter(i => i.status === 'held' && i.currency === currency).reduce((sum, i) => sum + i.total_amount, 0);
    const rows = output.answer.filter(row => row.currency === currency);
    assert.equal(rows.find(row => row.reason_code === 'TOTAL_WITHOUT_DOUBLE_COUNTING').held_amount, held);
    const causes = rows.filter(row => row.reason_code !== 'TOTAL_WITHOUT_DOUBLE_COUNTING').reduce((sum, row) => sum + row.held_amount, 0);
    assert.equal(causes > held, currency === 'USD');
  }
});

test('incomplete query results stop the calculation', () => {
  assert.match(run('held_value_by_cause', {}, { env: { SAMPLE_ROW_LIMIT: '5' } }).error, /Too many/);
});

test('an empty invoice ID never selects another invoice', () => {
  for (const invoice_id of [null, '']) for (const key of ['explain_hold', 'release_hold']) {
    const { ok, data } = run(key, { invoice_id });
    assert.equal(ok, false);
    assert.deepEqual(data.supplier_invoice, sample.supplier_invoice);
  }
});

test('a reason gets one open task at a time', () => {
  const first = run('open_resolution_task', trials.open_resolution_task.accept);
  assert.equal(first.data.resolution_task.length, 1, first.error);
  assert.equal(run('open_resolution_task', trials.open_resolution_task.accept, { change: data => { data.resolution_task = first.data.resolution_task; } }).ok, false);
});

test('publication trials accept and refuse as declared', () => {
  for (const [key, { accept, refuse }] of Object.entries(trials)) {
    const accepted = run(key, accept);
    assert.ok(accepted.ok, `${key}: ${accepted.error}`);
    assert.equal(run(key, refuse).ok, false, key);
  }
});
