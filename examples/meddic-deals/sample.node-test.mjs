import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { actions, metrics, trials } from './capabilities.mjs';
import { data as sample, ontomap } from './model.mjs';
import { expectedGates, expectedPipeline, expectedSignings, expectedSources } from './sample.mjs';

const runtime = fileURLToPath(new URL('testing/query_runtime.py', import.meta.url));
const attributes = Object.fromEntries(ontomap.classDefs.map(c => [c.name, c.attrs.map(a => a.name).sort()]));

/** Run one packaged function against a copy of the sample, optionally changed first. */
function run(key, parameters = {}, { from = sample, change, user = 'mgr.eli', env = {}, pageSize } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'meddic-deals-'));
  try {
    const data = structuredClone(from);
    change?.(data);
    fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify(data));
    fs.copyFileSync(runtime, path.join(dir, 'query_runtime.py'));
    for (const file of (metrics[key] ?? actions[key]).function.files)
      fs.writeFileSync(path.join(dir, file.path), pageSize ? file.content.replace('PAGE_SIZE = 5000', `PAGE_SIZE = ${pageSize}`) : file.content);
    const result = spawnSync('python3', ['main.py'], { cwd: dir, encoding: 'utf8', env: { ...process.env, PYTHONUTF8: '1',
      SAMPLE_DATA: path.join(dir, 'data.json'), SAMPLE_PARAMETERS: JSON.stringify(parameters),
      SAMPLE_IDENTITY: JSON.stringify(user ? { loginCode: user } : {}), ...env } });
    // A crash must not pass for a refusal.
    if (result.status !== 0) assert.match(result.stderr, /^(ValueError|RuntimeError): .+$/m, result.stderr);
    const after = JSON.parse(fs.readFileSync(path.join(dir, 'data.json'), 'utf8'));
    for (const [name, rows] of Object.entries(after)) for (const row of rows) assert.deepEqual(Object.keys(row).sort(), attributes[name], `${name} ${row.id}`);
    return { ok: result.status === 0, error: result.stderr, data: after, output: result.status === 0 ? JSON.parse(result.stdout) : null };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
const answer = (key, parameters, options) => {
  const { ok, error, output } = run(key, parameters, options);
  assert.ok(ok, error);
  return output.answer;
};
const does = (key, parameters, options) => {
  const result = run(key, parameters, options);
  assert.ok(result.ok, result.error);
  return result.data;
};
const refuses = (key, parameters, reason, options) => {
  const result = run(key, parameters, options);
  assert.equal(result.ok, false, `${key} accepted ${JSON.stringify(parameters)}`);
  assert.match(result.error, reason);
  return result.data;
};
const find = (rows, id) => rows.find(row => row.id === id);
const set = (table, id, values) => data => { assert.ok(find(data[table], id), id); Object.assign(find(data[table], id), values); };
const add = (table, ...rows) => data => data[table].push(...rows.map(row => ({ ...Object.fromEntries(attributes[table].map(a => [a, null])), ...row })));
const all = (...changes) => data => changes.forEach(change => change(data));
const evidenceOf = (data, deal, topic, contact) => data.evidence.filter(e => e.opportunity_id === deal && e.topic === topic && (!contact || e.source_contact_id === contact));
const setEvidence = (deal, topic, contact, values) => data => { const rows = evidenceOf(data, deal, topic, contact); assert.ok(rows.length); rows.forEach(e => Object.assign(e, values)); };
const gates = (id, change) => Object.fromEntries(answer('gate_review', { opportunity_id: id }, { change }).map(r => [r.check, r.state]));
const source = (organization_id, seller, change) => answer('customer_attribution', { organization_id }, { change }).find(r => r.seller === seller);

test('sample records fit the ontology and join', () => {
  const ids = Object.values(sample).flat().map(row => row.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const { name } of ontomap.classDefs) for (const row of sample[name]) assert.deepEqual(Object.keys(row).sort(), attributes[name], row.id);
  for (const link of Object.values(ontomap.relationshipDefs)) {
    const keys = new Set(sample[link.toClass].map(row => row.id));
    for (const row of sample[link.fromClass]) assert.ok(row[link.fromField] === null || keys.has(row[link.fromField]), `${link.fromClass} ${row.id} ${link.fromField}`);
  }
});

test('every deal shows the check states worked out by hand', () => {
  for (const [id, expected] of Object.entries(expectedGates)) {
    const steps = {};
    for (const row of answer('gate_review', { opportunity_id: id })) steps[row.step] = (steps[row.step] ?? '') + row.state[0].toUpperCase();
    assert.equal(Object.values(steps).join(' '), expected, id);
  }
});

test('only the economic buyer speaks for the economic buyer', () => {
  assert.equal(gates('OPP-2').buyer_budget, 'met');
  assert.equal(gates('OPP-2', setEvidence('OPP-2', 'budget', 'CON-3', { origin: 'relayed' })).buyer_budget, 'open');
  assert.equal(gates('OPP-2', setEvidence('OPP-2', 'budget', 'CON-3', { source_contact_id: 'CON-4' })).buyer_budget, 'open');
  // Checking the wording is required, but it is not what makes a statement first-hand.
  assert.equal(gates('OPP-2', setEvidence('OPP-2', 'budget', 'CON-3', { checked_on: null })).buyer_budget, 'open');
});

test('conditions can lapse, milestones stay done', () => {
  // The policy allows 90 days before 2026-12-06, which is 2026-09-07.
  assert.equal(gates('OPP-2', setEvidence('OPP-2', 'budget', 'CON-3', { said_on: '2026-09-07' })).buyer_budget, 'met');
  assert.equal(gates('OPP-2', setEvidence('OPP-2', 'budget', 'CON-3', { said_on: '2026-09-06' })).buyer_budget, 'lapsed');
  assert.equal(gates('OPP-2', setEvidence('OPP-2', 'timing', 'CON-4', { said_on: '2026-07-20' })).timing_in_writing, 'met');
  const objection = date => add('evidence', { ...evidenceOf(sample, 'OPP-2', 'budget', 'CON-3')[0], id: 'EVI-99', stance: 'opposes', said_on: date });
  assert.equal(gates('OPP-2', objection('2026-12-01')).buyer_budget, 'lapsed');
  assert.equal(gates('OPP-2', objection('2026-11-01')).buyer_budget, 'met');
  assert.equal(gates('OPP-1', set('go_decision', 'DEC-1', { review_on: '2026-12-05' })).our_decision, 'lapsed');
});

test('a new economic buyer has to confirm again; a wrongly identified one never counted', () => {
  const buyer = sample.stakeholder.find(s => s.opportunity_id === 'OPP-2' && s.purchase_function === 'economic_buyer').id;
  const successor = add('stakeholder', { id: 'STK-99', opportunity_id: 'OPP-2', contact_id: 'CON-4', purchase_function: 'economic_buyer', valid_from: '2026-12-02' });
  const left = end_reason => all(set('stakeholder', buyer, { valid_to: '2026-12-01', end_reason }), successor);
  assert.equal(gates('OPP-2', left('role_changed')).buyer_priority, 'lapsed');
  assert.equal(gates('OPP-2', left('misidentified')).buyer_priority, 'open');
});

test('a champion is somebody who has acted for us, and confirms in writing', () => {
  assert.equal(gates('OPP-2').benefit_in_writing, 'met');
  assert.equal(gates('OPP-2', data => { data.evidence = data.evidence.filter(e => !(e.opportunity_id === 'OPP-2' && e.dimension === 'champion')); }).benefit_in_writing, 'open');
  assert.equal(gates('OPP-2', data => { data.stakeholder.find(s => s.contact_id === 'CON-4').judgment = 'coach'; }).benefit_in_writing, 'open');
  assert.equal(gates('OPP-2', setEvidence('OPP-2', 'benefit', 'CON-4', { form: 'oral' })).benefit_in_writing, 'open');
});

test('validation, business case and contract checks follow the records', () => {
  assert.equal(gates('OPP-4', setEvidence('OPP-4', 'problem', null, { value: null })).pain_quantified, 'open');
  assert.equal(gates('OPP-5', set('document_item', 'ITEM-05', { result: 'not_met' })).results_known, 'met');
  assert.equal(gates('OPP-5', set('document_item', 'ITEM-05', { target: null })).plan_ready, 'open');
  assert.equal(gates('OPP-1', set('sales_document', 'DOC-4', { confirmed_on: '2026-12-02' })).buyer_reconfirmed, 'open');
  assert.equal(gates('OPP-9', set('contract', 'CTR-3', { amount: 45500 })).order_check, 'open');
  assert.equal(gates('OPP-9', set('quote', 'QUO-2', { status: 'sent', valid_until: '2026-12-01' })).formal_quote, 'lapsed');
});

test('the forecast review puts the opinion of sales next to the facts', () => {
  const rows = Object.fromEntries(answer('forecast_review').map(r => [r.opportunity_id, r]));
  assert.deepEqual(Object.keys(rows).sort(), Object.keys(expectedGates).sort());
  assert.equal(rows['OPP-1'].concerns, null);
  assert.deepEqual([rows['OPP-1'].days_in_stage, rows['OPP-1'].due, rows['OPP-1'].checks_met], [10, 'this_month', '5 of 5']);
  assert.match(rows['OPP-3'].concerns, /commit without the economic buyer's own confirmation; commit without a confirmed contract process/);
  assert.equal(rows['OPP-3'].times_postponed, 2);
  assert.match(rows['OPP-5'].concerns, /past its expected close date; conditions no longer hold: .*buyer_priority/);
  assert.deepEqual([rows['OPP-5'].due, rows['OPP-2'].due, rows['OPP-4'].due], ['overdue', 'next_month', 'later']);
  assert.match(rows['OPP-9'].concerns, /signed, but still open/);
});

test('the pipeline holds qualified, active deals only, and no amount gets lost', () => {
  const rows = answer('pipeline_summary');
  assert.deepEqual(Object.fromEntries(rows.map(r => [`${r.currency} ${r.group}`, r.opportunities])), expectedPipeline);
  for (const currency of ['USD', 'EUR']) assert.equal(rows.filter(r => r.currency === currency).reduce((sum, r) => sum + r.amount, 0),
    sample.opportunity.filter(o => o.status === 'active' && o.currency === currency).reduce((sum, o) => sum + o.amount, 0));
  assert.deepEqual(rows.filter(r => r.group === 'pipeline: commit').map(r => [r.amount, r.buyer_confirmed_amount]), [[605000, 285000]]);
});

test('customer sources match the ones worked out by hand', () => {
  for (const [id, expected] of Object.entries(expectedSources))
    assert.equal(answer('customer_attribution', { organization_id: id }).map(r => [r.seller, r.source, r.opened_year].filter(Boolean).join(' ')).join(', '), expected, id);
});

test('a dormant customer can be opened again, but only after the full period and without a signing', () => {
  // The first contact is on 2026-09-14, so the period starts on 2024-09-14.
  const lastContact = held_on => set('interaction', 'INT-12', { held_on });
  assert.equal(source('ORG-4', 'rep.ben', lastContact('2024-09-13')).source, 'outbound');
  assert.equal(source('ORG-4', 'rep.ben', lastContact('2024-09-14')).source, 'existing_customer');
  assert.equal(source('ORG-4', 'rep.ben', set('organization', 'ORG-4', { imported_first_signed_on: '2015-01-01' })).source, 'existing_customer');
});

test('who opened a customer depends on contacts, not on accounts or automation', () => {
  // Signed before the first contact, or before the salesperson joined
  assert.equal(source('ORG-9', 'rep.ana', set('organization', 'ORG-9', { imported_first_signed_on: '2026-08-19' })).source, 'existing_customer');
  assert.equal(source('ORG-1', 'rep.ana', set('employee', 'rep.ana', { joined_on: '2026-09-01' })).source, 'existing_customer');
  // Joint first contact: the later account owner, or everybody if none of them became the owner
  assert.equal(source('ORG-6', 'rep.ana', set('organization', 'ORG-6', { account_owner: 'rep.dee' })).source, 'outbound');
  // Channel meetings, cancelled visits and system accounts are not contacts
  for (const values of [{ counterpart: 'channel' }, { status: 'cancelled' }, { seller: 'sys.workflow' }])
    assert.equal(source('ORG-7', 'rep.dee', set('interaction', 'INT-20', values)).first_contact_on, '2026-02-20', JSON.stringify(values));
  // The first contact of a colleague in the same month
  assert.equal(source('ORG-7', 'rep.dee', add('interaction', { ...find(sample.interaction, 'INT-20'), id: 'INT-99', seller: 'rep.ben', held_on: '2026-02-01' })).source, 'existing_customer');
});

test('a lead before the first contact makes a lead customer; a later one does not', () => {
  assert.match(source('ORG-13', 'rep.dee').lead_trace, /OPP-22.*unconfirmed, same name/);
  assert.equal(source('ORG-13', 'rep.dee', set('opportunity', 'OPP-22', { inquiry_on: '2026-05-04' })).source, 'company_lead');
  assert.equal(source('ORG-13', 'rep.dee', set('opportunity', 'OPP-22', { inquiry_on: '2026-05-05' })).source, 'outbound');
  assert.equal(source('ORG-13', 'rep.dee', set('opportunity', 'OPP-22', { candidate_status: 'rejected' })).source, 'outbound');
  assert.equal(source('ORG-7', 'rep.dee', set('interaction', 'INT-20', { not_self_sourced: 1 })).source, 'company_lead');
  assert.equal(source('ORG-7', 'rep.dee', set('opportunity', 'OPP-26', { inquiry_on: '2026-01-15' })).source, 'company_lead');
});

test('company names match only when most of the name is the same', () => {
  const traced = (unit, name) => source('ORG-13', 'rep.dee', all(set('opportunity', 'OPP-22', { inquiry_unit: unit }), set('organization', 'ORG-13', { name }))).source === 'company_lead';
  for (const [unit, name] of [['JUNIPER LABS, Inc.', 'Juniper Labs'], ['Juniper Labs (Berlin)', 'Juniper Labs GmbH'], ['Juniper Instruments', 'Juniper Instruments Lab'], ['青松示例设备有限公司', '青松示例设备集团'], ['青松示例设备（北区）', '青松示例设备'], ['青松示例设备科', '青松示例设备科技']])
    assert.ok(traced(unit, name), `${unit} / ${name}`);
  // Too little in common, too short, or not a name at all
  for (const [unit, name] of [['Juniper Labs', 'Juniper Labs Northern Region'], ['Jun La', 'Jun Lab'], ['青松示例', '青松示例设'], ['confidential', 'Confidential'], ['', 'Juniper Labs'], ['xxx company', 'xxx company'], ['Ltd', 'Ltd']])
    assert.ok(!traced(unit, name), `${unit} / ${name}`);
});

test('signings are sorted as worked out by hand', () => {
  const rows = answer('signing_review', { year: '2026' });
  assert.deepEqual(Object.fromEntries(rows.map(r => [r.contract_id, `${r.signing_group} ${r.first_deal}`])), expectedSignings);
  const kind = id => { const row = rows.find(r => r.contract_id === id); return [row.contract_kind, row.kind_basis]; };
  assert.deepEqual(kind('CTR-2'), ['maintenance_expansion', 'derived from the name']);
  assert.deepEqual(kind('CTR-5'), ['new_project', 'derived from the name'], '"Operations service" does not prove maintenance');
  assert.deepEqual(kind('CTR-7'), ['maintenance_expansion', 'recorded']);
  refuses('signing_review', { year: '2026' }, /Contract CTR-1 has no readable signing organization/, { change: set('contract', 'CTR-1', { organization_id: null }) });
  assert.deepEqual(answer('signing_review', { year: '2025' }).map(r => `${r.contract_id} ${r.signing_group} ${r.opened_year}`), ['CTR-6 new_business 2025']);
});

test('new customers are counted per year up to the same day', () => {
  const rows = change => answer('expansion_review', { year: '2026' }, { change }).map(r => [r.seller, r.year, r.source, r.opened, r.valid, r.with_deal, r.single_visit].join(' '));
  assert.deepEqual(rows(), ['rep.ana 2026 outbound 2 2 2 0', 'rep.ana 2024 outbound 1 0 0 1', 'rep.ben 2026 outbound 1 1 1 0', 'rep.ben 2026 company_lead 1 1 1 0', 'rep.ben 2025 outbound 1 1 1 0',
    'rep.dee 2026 outbound 1 1 1 0', 'rep.dee 2026 company_lead 2 1 1 1']);
  // Opened on 2024-12-07, one day after the same day of that year
  assert.equal(rows(set('interaction', 'INT-23', { held_on: '2024-12-07' })).some(r => r.startsWith('rep.ana 2024')), false);
  assert.ok(rows(set('interaction', 'INT-23', { held_on: '2024-12-06' })).includes('rep.ana 2024 outbound 1 0 0 1'));
});

test('lead results do not depend on manual links, and a contract counts once', () => {
  const rows = Object.fromEntries(answer('lead_review', { year: '2026' }).map(r => [r.seller, r]));
  const figures = seller => { const r = rows[seller]; return [r.leads, r.matched, r.with_visit, r.with_deal, r.contracts, r.level]; };
  assert.deepEqual(figures('rep.ana'), [1, 1, 1, 1, 2, 'too few leads']);
  assert.deepEqual(figures('rep.ben'), [2, 2, 2, 1, 0, 'too few leads']);
  assert.deepEqual(figures('rep.dee'), [4, 3, 3, 1, 1, 'below average']);
  assert.equal(rows['rep.dee'].average_rate, 42.9);
  assert.deepEqual(answer('unlinked_leads').map(r => `${r.lead_id} ${r.organization_id} ${r.counted_as}`), ['OPP-21 ORG-1 outbound', 'OPP-26 ORG-7 outbound', 'OPP-22 ORG-13 company_lead']);
});

test('review prompts apply the thresholds of the policy', () => {
  const prompts = change => answer('sales_prompts', { year: '2026' }, { change }).map(r => `${r.seller} ${r.prompt}`);
  assert.deepEqual(prompts(), ['rep.ben low_signings', 'rep.ben few_new_customers', 'rep.ben depends_on_leads', 'rep.dee low_signings', 'rep.dee few_new_customers', 'rep.dee depends_on_leads', 'rep.dee leads_without_deals']);
  assert.match(answer('sales_prompts', { year: '2026' }).find(r => r.seller === 'rep.dee').figures, /Signed USD 70000\.00.*USD 45000\.00/);
  const policy = values => set('sales_policy', 'policy-1', values);
  assert.ok(prompts(policy({ prompt_min_signed: 200000 })).includes('rep.ana low_signings'));
  assert.ok(prompts(policy({ prompt_min_deals: 2 })).every(p => !p.endsWith('no_new_deal_won')));
  assert.ok(prompts(all(policy({ prompt_min_deals: 2 }), set('opportunity', 'OPP-13', { status: 'lost' }))).includes('rep.ben no_new_deal_won'));
  assert.ok(prompts(data => data.interaction.filter(i => i.seller === 'rep.ana').forEach(i => { i.counterpart = 'channel'; })).includes('rep.ana mostly_channel_visits'));
  assert.ok(prompts(data => { data.contract = data.contract.filter(c => ['CTR-2', 'CTR-4', 'CTR-5'].includes(c.id)); data.opportunity.forEach(o => { if (['ORG-1', 'ORG-9', 'ORG-11'].includes(o.organization_id)) o.created_by = o.accepted_by = 'sys.workflow'; }); })
    .includes('rep.ana mostly_taken_over'));
  assert.ok(prompts(data => { data.opportunity.forEach(o => { if (['ORG-1', 'ORG-9', 'ORG-11'].includes(o.organization_id)) o.created_by = 'sys.workflow'; }); }).includes('rep.ana new_customers_without_deals'));
});

test('a deal moves one step at a time and is qualified when it leaves discovery', () => {
  const after = does('move_stage', trials.move_stage.accept);
  const deal = find(after.opportunity, 'OPP-4'), change = after.change_event.at(-1);
  assert.deepEqual([deal.stage, deal.qualified_on, deal.last_event_id], ['scope', '2026-12-06', change.id]);
  assert.deepEqual([change.kind, change.before_value, change.after_value, change.operator, change.status], ['stage', 'discovery', 'scope', 'mgr.eli', 'effective']);
  assert.deepEqual(Object.keys(JSON.parse(change.basis)), ['key_roles', 'pain_quantified', 'impact_clear', 'status_quo_clear', 'next_step_agreed']);
  refuses('move_stage', { opportunity_id: 'OPP-4', to_stage: 'validate', reason: 'Skip' }, /one stage at a time/);
  refuses('move_stage', { opportunity_id: 'OPP-2', to_stage: 'validate', reason: 'x' }, /Not met yet: our_decision/);
  refuses('move_stage', { opportunity_id: 'OPP-1', to_stage: 'scope', reason: ' ' }, /Give a reason/);
  const back = does('move_stage', { opportunity_id: 'OPP-1', to_stage: 'scope', reason: 'New scope' });
  assert.deepEqual([find(back.opportunity, 'OPP-1').stage, find(back.opportunity, 'OPP-1').qualified_on], ['scope', '2026-07-01']);
});

test('a lead becomes a deal under the same ID and keeps the original inquiry', () => {
  const original = find(sample.opportunity, 'OPP-26');
  refuses('move_stage', { opportunity_id: 'OPP-26', to_stage: 'discovery', reason: 'Start' }, /after the customer has been confirmed/, { user: 'rep.dee' });
  const linked = does('confirm_customer', trials.confirm_customer.accept);
  refuses('move_stage', { opportunity_id: 'OPP-26', to_stage: 'discovery', reason: 'Start' }, /The owner accepts/, { from: linked, user: 'rep.ben' });
  const deal = find(does('move_stage', { opportunity_id: 'OPP-26', to_stage: 'discovery', reason: 'Start' }, { from: linked, user: 'rep.dee' }).opportunity, 'OPP-26');
  assert.deepEqual([deal.stage, deal.accepted_by, deal.accepted_on, deal.qualified_on], ['discovery', 'rep.dee', '2026-12-06', null]);
  for (const field of ['inquiry_on', 'inquiry_unit', 'inquiry_channel', 'first_assignee', 'source_type']) assert.equal(deal[field], original[field]);
  const rejected = does('confirm_customer', { ...trials.confirm_customer.accept, answer: 'rejected' });
  refuses('confirm_customer', trials.confirm_customer.accept, /already been recorded/, { from: linked });
  assert.equal(answer('unlinked_leads', {}, { from: rejected }).some(r => r.lead_id === 'OPP-26'), false);
});

test('assignments and handovers feed the attribution', () => {
  const assigned = does('assign_deal', trials.assign_deal.accept);
  assert.deepEqual([find(assigned.opportunity, 'OPP-23').first_assignee, assigned.change_event.at(-1).kind], ['rep.dee', 'lead_assignment']);
  const again = does('assign_deal', { opportunity_id: 'OPP-23', owner: 'rep.ben', reason: 'Vacation' }, { from: assigned });
  assert.deepEqual([find(again.opportunity, 'OPP-23').owner, find(again.opportunity, 'OPP-23').first_assignee], ['rep.ben', 'rep.dee']);
  const handedOver = does('change_account_owner', trials.change_account_owner.accept);
  assert.equal(answer('customer_attribution', { organization_id: 'ORG-7' }, { from: handedOver }).find(r => r.seller === 'rep.ben').source, 'taken_over_from_colleague');
  refuses('assign_deal', { opportunity_id: 'OPP-23', owner: 'ops.fay', reason: 'x' }, /salesperson/);
});

test('go needs every confirmation by the buyer, a limit and a review date', () => {
  const { accept } = trials.decide_go_no_go;
  const after = does('decide_go_no_go', accept);
  const decision = after.go_decision.at(-1);
  assert.deepEqual([decision.status, decision.days_cap, decision.decided_by, decision.rule_version], ['effective', 8, 'mgr.eli', 'policy-1']);
  assert.equal(JSON.parse(decision.customer_basis).buyer_pain.state, 'met');
  assert.equal(gates('OPP-2', data => Object.assign(data, after)).our_decision, 'met');
  for (const [wrong, why] of [[{ days_cap: '' }, /limit/], [{ days_cap: '-1' }, /not negative/], [{ cost_cap: 'a lot' }, /must be a number/], [{ days_cap: 'NaN' }, /must be a number/], [{ review_on: '2026-12-06' }, /review date/], [{ scope: '' }, /scope/], [{ reason: ' ' }, /reason/], [{ conclusion: 'maybe' }, /go or no_go/]])
    assert.deepEqual(refuses('decide_go_no_go', { ...accept, ...wrong }, why).opportunity, sample.opportunity);
  for (const topic of ['problem', 'priority', 'benefit', 'validation_plan', 'decision_steps', 'budget', 'criteria'])
    refuses('decide_go_no_go', accept, /not met yet/, { change: setEvidence('OPP-2', topic, 'CON-3', { origin: 'relayed' }) });
  refuses('decide_go_no_go', accept, /user is unknown/, { user: null });
  const stopped = does('decide_go_no_go', { opportunity_id: 'OPP-5', conclusion: 'no_go', reason: 'No budget' });
  assert.equal(stopped.go_decision.at(-1).previous_id, 'DEC-2');
  refuses('request_task', trials.request_task.accept, /needs a go decision/, { from: stopped });
});

test('a proof of concept stays within the decision, also after it has been adjusted', () => {
  const { accept } = trials.request_task;
  const after = does('request_task', accept);
  const task = after.sales_task.at(-1);
  assert.deepEqual([task.status, task.decision_id, find(after.go_decision, 'DEC-2').last_task_id], ['open', 'DEC-2', task.id]);
  refuses('request_task', accept, /already covers/, { from: after });
  refuses('request_task', { ...accept, check: 'customer_confirmed', planned_days: '1' }, /10 days; 10 are already used/, { from: after });
  refuses('request_task', { ...accept, planned_cost: '1801' }, /cost/);
  refuses('request_task', { ...accept, check: 'plan_ready' }, /not met yet/);
  refuses('request_task', accept, /due for review/, { change: set('go_decision', 'DEC-2', { review_on: '2026-12-05' }) });
  refuses('request_task', accept, /finished validation plan/, { change: set('sales_document', 'DOC-10', { status: 'draft' }) });
  // A new decision raises the limit but does not forget the six days already used.
  const raised = all(add('go_decision', { ...find(sample.go_decision, 'DEC-2'), id: 'DEC-9', previous_id: 'DEC-2', days_cap: 12, last_task_id: null }), set('opportunity', 'OPP-5', { last_decision_id: 'DEC-9' }));
  does('request_task', { ...accept, planned_days: '6' }, { change: raised });
  refuses('request_task', { ...accept, planned_days: '7' }, /12 days; 6 are already used/, { change: raised });
  // Other tasks need no decision.
  assert.equal(does('request_task', { ...accept, opportunity_id: 'OPP-3', kind: 'meeting', check: 'buyer_priority', planned_days: '' }).sales_task.at(-1).status, 'open');
});

test('forecast changes keep the earlier values', () => {
  const after = does('update_forecast', trials.update_forecast.accept);
  const change = after.change_event.at(-1);
  assert.deepEqual([JSON.parse(change.before_value).close_on, JSON.parse(change.after_value).forecast_category], ['2026-12-23', 'downside']);
  assert.equal(answer('forecast_review', {}, { from: after }).find(r => r.opportunity_id === 'OPP-3').times_postponed, 3);
  refuses('update_forecast', { ...trials.update_forecast.accept, close_on: '2026-12-05' }, /past/);
  refuses('update_forecast', { ...trials.update_forecast.accept, amount: 'soon' }, /must be a number/);
});

test('a deal is won by a signed, reviewed and matching contract', () => {
  const { accept } = trials.close_deal;
  const deal = find(does('close_deal', accept).opportunity, 'OPP-9');
  assert.deepEqual([deal.status, deal.closed_on], ['won', '2026-12-06']);
  for (const values of [{ status: 'draft' }, { review_status: 'open' }, { amount: 44000 }]) refuses('close_deal', accept, /Not met yet/, { change: set('contract', 'CTR-3', values) });
  assert.equal(find(does('close_deal', { ...accept, opportunity_id: 'OPP-6', outcome: 'lost', lost_to: 'Doing nothing' }).opportunity, 'OPP-6').lost_to, 'Doing nothing');
  const merge = { opportunity_id: 'OPP-26', outcome: 'merged', reason: 'Same need', merged_into_id: 'OPP-6', lost_to: '' };
  const merged = find(does('close_deal', merge).opportunity, 'OPP-26');
  assert.deepEqual([merged.status, merged.organization_id, merged.inquiry_on], ['merged', 'ORG-7', '2026-03-15']);
  for (const merged_into_id of ['', 'OPP-26', 'OPP-7']) refuses('close_deal', { ...merge, merged_into_id }, /does not exist|another open opportunity/);
  refuses('close_deal', { ...merge, opportunity_id: 'OPP-6' }, /open deal as won/);
});

test('evidence needs a plausible source, topic and date, and corrections keep the original', () => {
  const { accept } = trials.record_evidence;
  const after = does('record_evidence', accept);
  assert.equal(after.evidence.at(-1).dimension, 'economic_buyer');
  assert.doesNotMatch(answer('forecast_review', {}, { from: after }).find(r => r.opportunity_id === 'OPP-3').concerns, /economic buyer/);
  for (const [wrong, why] of [[{ source_contact_id: 'CON-1' }, /must work for this customer/], [{ source_contact_id: '' }, /Name the contact/], [{ origin: 'own_estimate' }, /Name the contact/], [{ said_on: '2026-12-07' }, /future/], [{ said_on: '' }, /date/],
    [{ topic: 'mood' }, /topic/], [{ statement: ' ' }, /what was said/], [{ stance: 'maybe' }, /stance/], [{ value: '3' }, /unit/], [{ value: 'three', unit: 'x' }, /must be a number/], [{ opportunity_id: 'OPP-7' }, /closed/], [{ supersedes_id: 'EVI-01' }, /another opportunity/]])
    refuses('record_evidence', { ...accept, ...wrong }, why);
  const wrongBudget = evidenceOf(sample, 'OPP-2', 'budget', 'CON-3')[0];
  const corrected = does('record_evidence', { ...accept, opportunity_id: 'OPP-2', source_contact_id: 'CON-3', topic: 'budget', stance: 'opposes', statement: 'Budget is not released', supersedes_id: wrongBudget.id });
  assert.deepEqual(find(corrected.evidence, wrongBudget.id), wrongBudget);
  assert.equal(gates('OPP-2', data => Object.assign(data, corrected)).buyer_budget, 'open');
});

test('a correction needs a second person and leaves the facts and the rule result visible', () => {
  const { accept } = trials.propose_correction;
  const proposed = does('propose_correction', accept, { user: 'rep.dee' });
  const { id } = proposed.attribution_correction[0];
  const row = from => answer('customer_attribution', { organization_id: 'ORG-13' }, { from })[0];
  assert.equal(row(proposed).source, 'company_lead');
  refuses('propose_correction', accept, /already waiting/, { from: proposed });
  refuses('review_correction', { correction_id: id, answer: 'confirmed', note: 'Mine' }, /Somebody else/, { from: proposed, user: 'rep.dee' });
  const confirmed = does('review_correction', { correction_id: id, answer: 'confirmed', note: 'Checked' }, { from: proposed });
  assert.deepEqual([row(confirmed).source, row(confirmed).source_by_rule, row(confirmed).correction], ['outbound', 'company_lead', accept.reason]);
  for (const table of ['opportunity', 'interaction', 'contract']) assert.deepEqual(confirmed[table], sample[table]);
  refuses('review_correction', { correction_id: id, answer: 'rejected', note: 'Too late' }, /already been reviewed/, { from: confirmed });
  assert.equal(row(does('review_correction', { correction_id: id, answer: 'rejected', note: 'No' }, { from: proposed })).source, 'company_lead');
  // A customer moved to another year is counted there instead of disappearing.
  const moved = data => Object.assign(data.attribution_correction[0], { corrected_year: 2025 });
  assert.ok(answer('expansion_review', { year: '2026' }, { from: confirmed, change: moved }).some(r => r.seller === 'rep.dee' && r.year === 2025 && r.opened === 1));
});

test('losing a race changes nothing and reports failure', () => {
  const rival = (table, id, values) => ({ env: { SAMPLE_RIVAL: JSON.stringify({ class: table, id, values }) } });
  const cases = [['move_stage', 'opportunity', 'OPP-4', { last_event_id: 'event-other' }, 'change_event'], ['assign_deal', 'opportunity', 'OPP-23', { last_event_id: 'event-other' }, 'change_event'],
    ['confirm_customer', 'opportunity', 'OPP-26', { last_event_id: 'event-other' }, 'change_event'], ['update_forecast', 'opportunity', 'OPP-3', { last_event_id: 'event-other' }, 'change_event'], ['close_deal', 'opportunity', 'OPP-9', { last_event_id: 'event-other' }, 'change_event'],
    ['change_account_owner', 'organization', 'ORG-7', { last_event_id: 'event-other' }, 'change_event'], ['decide_go_no_go', 'opportunity', 'OPP-2', { last_decision_id: 'decision-other' }, 'go_decision'], ['request_task', 'go_decision', 'DEC-2', { last_task_id: 'task-other' }, 'sales_task']];
  for (const [key, table, id, values, log] of cases) {
    const after = refuses(key, trials[key].accept, /Someone else changed this first/, rival(table, id, values));
    assert.deepEqual(find(after[table], id), { ...find(sample[table], id), ...values }, key);
    assert.equal(after[log].at(-1).status, 'not_applied', key);
  }
});

test('an empty or unknown ID never selects another record', () => {
  for (const id of [null, '', 'OPP-99']) {
    refuses('gate_review', { opportunity_id: id }, /does not exist/);
    refuses('customer_attribution', { organization_id: id }, /does not exist/);
    for (const key of Object.keys(actions)) {
      const name = Object.keys(trials[key].accept).find(p => p.endsWith('_id'));
      assert.deepEqual(refuses(key, { ...trials[key].accept, [name]: id }, /does not exist/).opportunity, sample.opportunity);
    }
  }
  for (const year of ['', '26', '2027', 'this']) refuses('signing_review', { year }, /Give a year/);
});

test('results do not change when the data is read in small pages', () => {
  for (const [key, parameters] of [['gate_review', { opportunity_id: 'OPP-1' }], ['forecast_review', {}], ['signing_review', { year: '2026' }], ['lead_review', { year: '2026' }]])
    assert.deepEqual(answer(key, parameters, { pageSize: 3 }), answer(key, parameters), key);
});

test('publication trials accept and refuse as declared', () => {
  assert.deepEqual(Object.keys(trials), Object.keys(actions));
  for (const [key, { accept, refuse, sample: extra = {} }] of Object.entries(trials)) {
    const change = data => Object.entries(extra).forEach(([table, rows]) => add(table, ...rows)(data));
    does(key, accept, { change, user: 'sample_admin' });
    refuses(key, refuse, /./, { change, user: 'sample_admin' });
  }
});
