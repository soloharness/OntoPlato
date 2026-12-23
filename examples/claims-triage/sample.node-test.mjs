import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { actions, metrics, trials } from './capabilities.mjs';
import { data as sample, ontomap } from './model.mjs';
import { expectedGroups, expectedTriage } from './sample.mjs';

const runtime = fileURLToPath(new URL('testing/query_runtime.py', import.meta.url));
const attributes = Object.fromEntries(ontomap.classDefs.map(c => [c.name, c.attrs.map(a => a.name).sort()]));

/** Run one packaged function against a copy of the sample, optionally changed first. */
function run(key, parameters = {}, { from = sample, change, user = 'mgr.mia', env = {}, pageSize } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'claims-triage-'));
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
  return result;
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
const brief = rows => Object.fromEntries(rows.map(r => [r.claim_id, [r.suggested_route, r.reason_codes].filter(Boolean).join(' ')]));
const triage = (change, id) => { const rows = brief(answer('claim_triage', id ? { claim_id: id } : {}, { change })); return id ? rows[id] : rows; };
const use = (claim, point, recorded_on = '2026-12-01') => add('claim_contact', { id: `CCT-new-${claim}-${point}`, claim_id: claim, contact_point_id: point, role: 'reported_from', recorded_on });

test('sample records fit the ontology and join', () => {
  const ids = Object.values(sample).flat().map(row => row.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const { name } of ontomap.classDefs) for (const row of sample[name]) assert.deepEqual(Object.keys(row).sort(), attributes[name], row.id);
  for (const link of Object.values(ontomap.relationshipDefs)) {
    const keys = new Set(sample[link.toClass].map(row => row.id));
    for (const row of sample[link.fromClass]) assert.ok(row[link.fromField] === null || keys.has(row[link.fromField]), `${link.fromClass} ${row.id} ${link.fromField}`);
  }
});

test('every open claim gets the route and reasons worked out by hand', () => {
  const rows = answer('claim_triage');
  assert.deepEqual(brief(rows), expectedTriage);
  const row = rows.find(r => r.claim_id === 'CLM-22');
  assert.deepEqual([row.decide_by, row.days_left], ['2027-01-09', 25]);
  assert.equal(rows[0].claim_id, 'CLM-02'); // the oldest decision comes first
  assert.equal(rows.find(r => r.claim_id === 'CLM-27').current_route, 'under investigation');
  assert.equal(rows.find(r => r.claim_id === 'CLM-04').linked_claims, 'CLM-01, CLM-02, CLM-03, CLM-05, CLM-06');
});

test('a group shows up only through its links', () => {
  // Without the shared contacts, all five open claims would be paid at once.
  const apart = triage(data => { data.claim_contact = data.claim_contact.filter(c => !['CPT-1', 'CPT-2', 'CPT-3', 'CPT-4'].includes(c.contact_point_id)); });
  for (const id of ['CLM-02', 'CLM-03', 'CLM-04', 'CLM-05', 'CLM-06']) assert.equal(apart[id], 'fast_track', id);
  // The payee account is the only bridge between the two halves.
  const halves = answer('linked_groups', {}, { change: data => { data.claim_contact = data.claim_contact.filter(c => c.contact_point_id !== 'CPT-4'); } });
  assert.deepEqual(halves.map(r => r.claim_ids), ['CLM-01, CLM-02, CLM-03, CLM-04', 'CLM-24, CLM-25, CLM-26']);
});

test('families, fleets and one garage do not make a group', () => {
  const now = triage();
  assert.equal(now['CLM-10'], 'fast_track');
  assert.equal(now['CLM-12'], 'fast_track');
  // Three claims, but only two policyholders.
  assert.equal(triage(use('CLM-07', 'CPT-7'), 'CLM-07'), 'fast_track');
  // A third policyholder on the phone of the fleet does.
  assert.match(triage(all(use('CLM-07', 'CPT-7'), use('CLM-09', 'CPT-7')), 'CLM-07'), /LINKED_GROUP/);
  // Everybody uses Harbor Garage. That is no link.
  assert.deepEqual(triage(data => data.claim.forEach(c => { c.provider_id = 'PRV-2'; })), expectedTriage);
});

test('a contact review stops links until it runs out', () => {
  assert.equal(triage(null, 'CLM-07'), 'fast_track');
  assert.equal(triage(set('contact_review', 'REV-1', { valid_until: '2026-12-15' }), 'CLM-07'), 'fast_track');
  assert.equal(triage(set('contact_review', 'REV-1', { valid_until: '2026-12-14' }), 'CLM-07'), 'investigation LINKED_GROUP');
  assert.equal(triage(set('contact_review', 'REV-1', { status: 'pending' }), 'CLM-07'), 'investigation LINKED_GROUP');
  assert.equal(triage(set('contact_review', 'REV-1', { conclusion: 'watch', valid_until: null }), 'CLM-07'), 'investigation LINKED_GROUP');
});

test('a hotline does not put everybody under investigation, but somebody has to say what it is', () => {
  assert.equal(triage(null, 'CLM-23'), 'manual_review BUSY_CONTACT');
  // With one claim fewer it is an ordinary shared contact, and then six people minus one form a group.
  assert.equal(triage(data => { data.claim_contact = data.claim_contact.filter(c => c.claim_id !== 'CLM-22'); }, 'CLM-23'), 'investigation LINKED_GROUP');
  const ordinary = does('review_contact', trials.review_contact.accept).data;
  assert.equal(brief(answer('claim_triage', { claim_id: 'CLM-23' }, { from: ordinary }))['CLM-23'], 'fast_track');
  const watch = does('review_contact', { contact_point_id: 'CPT-8', conclusion: 'watch', reason: 'Nobody knows this hotline', valid_until: '' }).data;
  assert.match(brief(answer('claim_triage', {}, { from: watch }))['CLM-23'], /investigation LINKED_GROUP/);
});

test('cleared claims stay cleared until the group grows', () => {
  assert.equal(triage(null, 'CLM-24'), 'fast_track');
  const joined = all(set('claim', 'CLM-10', { reported_on: '2026-11-19' }), use('CLM-10', 'CPT-9'));
  assert.equal(triage(joined, 'CLM-24'), 'investigation LINKED_GROUP');
  assert.match(triage(set('claim', 'CLM-24', { investigation_outcome: 'confirmed' }), 'CLM-24'), /INVESTIGATION_CONFIRMED/);
});

test('one weak signal is not enough for an investigation', () => {
  assert.equal(triage(null, 'CLM-11'), 'manual_review DOCUMENT_CONTRADICTS');
  assert.equal(triage(set('insurance_policy', 'POL-13', { start_on: '2026-11-22' }), 'CLM-15'), 'manual_review DOCUMENT_CONTRADICTS'); // 14 days are over
  assert.equal(triage(set('insurance_policy', 'POL-13', { start_on: '2026-11-23' }), 'CLM-15'), 'investigation DOCUMENT_CONTRADICTS, EARLY_LOSS');
});

test('limits count as the policy states them', () => {
  assert.equal(triage(set('claim', 'CLM-08', { amount: 3000 }), 'CLM-08'), 'fast_track');
  assert.equal(triage(set('claim', 'CLM-08', { amount: 3000.01 }), 'CLM-08'), 'manual_review ABOVE_FAST_TRACK_LIMIT');
  assert.equal(triage(set('claim', 'CLM-08', { amount: null }), 'CLM-08'), 'manual_review AMOUNT_MISSING');
  assert.equal(triage(set('claim', 'CLM-07', { loss_on: '2026-11-18' }), 'CLM-07'), 'fast_track');
  assert.equal(triage(set('claim', 'CLM-07', { loss_on: '2026-11-17' }), 'CLM-07'), 'manual_review LATE_REPORT');
  assert.equal(triage(set('insurance_policy', 'POL-07', { end_on: '2026-12-01' }), 'CLM-07'), 'fast_track');
  assert.equal(triage(set('insurance_policy', 'POL-07', { end_on: '2026-11-30' }), 'CLM-07'), 'manual_review POLICY_NOT_IN_FORCE');
  assert.doesNotMatch(triage(set('claim', 'CLM-18', { reported_on: '2025-12-05' }), 'CLM-16'), /REPEATED/);
  assert.equal(triage(set('claim', 'CLM-07', { loss_type: 'hail' }), 'CLM-07'), 'manual_review DOCUMENT_MISSING'); // no rule yet, so a person looks
});

test('a document counts once a person has checked it', () => {
  assert.equal(triage(null, 'CLM-14'), 'manual_review DOCUMENT_NOT_CHECKED');
  assert.equal(triage(set('claim_document', 'DOC-11-photo', { checked_by: null }), 'CLM-11'), 'manual_review DOCUMENT_NOT_CHECKED');
});

test('linked claims name the contact behind each step', () => {
  const rows = answer('linked_claims', { claim_id: 'CLM-06' });
  assert.deepEqual(rows.map(r => [r.claim_id, r.steps_away, r.shared_contact]), [
    ['CLM-06', 0, null], ['CLM-05', 1, 'phone …355'], ['CLM-04', 2, 'payee account …7731'], ['CLM-03', 3, 'phone …902'], ['CLM-01', 4, 'phone …417'], ['CLM-02', 4, 'phone …417']]);
  assert.ok(rows.every(r => r.suspicious_group === 'yes'));
  assert.equal(answer('linked_claims', { claim_id: 'CLM-10' })[1].suspicious_group, 'no');
  refuses('linked_claims', { claim_id: '' }, /does not exist/);
  refuses('linked_claims', { claim_id: 'CLM-18' }, /older than the link period/);
});

test('groups show amounts, what is already paid and what nobody has looked at', () => {
  const rows = answer('linked_groups');
  assert.deepEqual(Object.fromEntries(rows.map(r => [r.group, r.claim_ids])), expectedGroups);
  const [ring, neighbours] = rows;
  assert.deepEqual([ring.policyholders, ring.claimed, ring.already_paid, ring.providers], [6, 'EUR 5120.00', 'EUR 880.00', 'Quickfix Body Shop: 6']);
  assert.equal(ring.shared_contacts, 'phone …417: 3 claims; phone …902: 2 claims; phone …355: 2 claims; payee account …7731: 2 claims');
  assert.equal(ring.waiting_for_investigation, 'CLM-02, CLM-03, CLM-04, CLM-05, CLM-06');
  assert.equal(neighbours.waiting_for_investigation, null);
});

test('the review shows which reasons were right and what the fast track let through', () => {
  const rows = Object.fromEntries(answer('triage_review').map(r => [`${r.topic}: ${r.group}`, r]));
  const figures = key => [rows[key].claims, rows[key].confirmed, rows[key].unfounded, rows[key].still_open, rows[key].confirmed_rate];
  assert.deepEqual(figures('investigated: all'), [5, 1, 3, 1, 25]);
  assert.deepEqual(figures('investigated because of: LINKED_GROUP'), [3, 0, 3, 0, 0]);
  assert.deepEqual(figures('investigated because of: DOCUMENT_CONTRADICTS'), [2, 1, 0, 1, 100]);
  assert.deepEqual(figures('investigated because of: EARLY_LOSS'), [1, 0, 0, 1, null]);
  assert.equal(rows['fast track: now part of a linked group'].claim_ids, 'CLM-01, CLM-25');
});

test('the result does not depend on the page size', () => {
  for (const key of ['claim_triage', 'linked_groups', 'triage_review']) assert.deepEqual(answer(key, {}, { pageSize: 3 }), answer(key), key);
});

test('exactly one rule version must be active', () => {
  refuses('claim_triage', {}, /Exactly one version/, { change: set('triage_policy', 'policy-1', { status: 'retired' }) });
  refuses('claim_triage', {}, /policy of claim CLM-07 is missing/, { change: data => { data.insurance_policy = data.insurance_policy.filter(p => p.id !== 'POL-07'); } });
});

test('all trials behave as stated', () => {
  for (const key of Object.keys(actions)) {
    does(key, trials[key].accept);
    const before = JSON.stringify(sample);
    assert.equal(JSON.stringify(refuses(key, trials[key].refuse, /ValueError/)), before, `${key} left something behind`);
  }
});

test('the fast track is closed while there is any reason against it', () => {
  for (const [id, expected] of Object.entries(expectedTriage)) {
    const result = run('route_claim', { claim_id: id, route: 'fast_track', reason: 'Try' });
    assert.equal(result.ok, expected === 'fast_track', id);
  }
  const { data, output } = does('route_claim', trials.route_claim.accept);
  const decision = find(data.triage_decision, output.decision_id);
  assert.deepEqual([decision.status, decision.from_route, decision.to_route, decision.decided_by], ['effective', 'undecided', 'fast_track', 'mgr.mia']);
  assert.equal(find(data.claim, 'CLM-07').last_decision_id, decision.id);
  assert.equal(find(data.claim, 'CLM-07').status, 'open'); // paying stays in the claims system
  refuses('route_claim', trials.route_claim.accept, /already on this route/, { from: data });
  refuses('route_claim', { claim_id: 'CLM-06', route: 'investigation', reason: 'x' }, /Use Open Investigation/);
  refuses('route_claim', { claim_id: 'CLM-06', route: 'manual_review', reason: ' ' }, /Give a reason/);
  refuses('route_claim', { claim_id: 'CLM-27', route: 'manual_review', reason: 'Hurry' }, /Close the investigation first/);
  refuses('route_claim', { claim_id: '', route: 'manual_review', reason: 'x' }, /Only an open/);
});

test('one investigation takes the whole group, but not claims that are cleared, paid or taken', () => {
  const { data, output } = does('open_investigation', trials.open_investigation.accept);
  assert.deepEqual([output.claims.sort(), output.already_paid], [['CLM-02', 'CLM-03', 'CLM-04', 'CLM-05', 'CLM-06'], ['CLM-01']]);
  const investigation = find(data.investigation, output.investigation_id);
  assert.deepEqual([investigation.status, investigation.reason_codes], ['open', 'LINKED_GROUP']);
  assert.equal(data.triage_decision.filter(d => d.investigation_id === investigation.id && d.status === 'effective').length, 5);
  refuses('open_investigation', { ...trials.open_investigation.accept, claim_id: 'CLM-05' }, /not under investigation yet/, { from: data });
  assert.ok(answer('claim_triage', {}, { from: data }).filter(r => r.current_route === 'under investigation').length === 6);
  assert.deepEqual(does('open_investigation', { ...trials.open_investigation.accept, scope: 'claim' }).output.claims, ['CLM-04']);
  // A person may look into a claim although no rule asks for it.
  assert.deepEqual(does('open_investigation', { ...trials.open_investigation.accept, claim_id: 'CLM-12', scope: 'claim' }).output.claims, ['CLM-12']);
  refuses('open_investigation', { ...trials.open_investigation.accept, claim_id: 'CLM-12' }, /not part of a linked group/);
  refuses('open_investigation', { ...trials.open_investigation.accept, investigator: 'han.ida' }, /not an active investigator/);
  refuses('open_investigation', { ...trials.open_investigation.accept, investigator: '' }, /does not exist/);
});

test('closing an investigation pays and declines nothing', () => {
  const opened = does('open_investigation', trials.open_investigation.accept);
  const id = opened.output.investigation_id;
  const close = { investigation_id: id, outcome: 'confirmed', findings: 'Same people, same car', cleared_claim_ids: 'CLM-02' };
  const { data } = does('close_investigation', close, { from: opened.data });
  assert.ok(data.claim.filter(c => c.investigation_id === id).every(c => c.status === 'open' && c.route === 'manual_review'));
  const after = brief(answer('claim_triage', {}, { from: data }));
  assert.equal(after['CLM-02'], 'fast_track');
  assert.equal(after['CLM-03'], 'investigation LINKED_GROUP, INVESTIGATION_CONFIRMED');
  refuses('close_investigation', close, /Only an open investigation/, { from: data });
  refuses('close_investigation', { ...close, cleared_claim_ids: 'CLM-07' }, /Not part of this investigation: CLM-07/, { from: opened.data });
  refuses('close_investigation', { ...close, outcome: 'unfounded' }, /only if the suspicion was confirmed/, { from: opened.data });
  refuses('close_investigation', { ...close, cleared_claim_ids: 'CLM-02,CLM-03,CLM-04,CLM-05,CLM-06' }, /the outcome is unfounded/, { from: opened.data });
});

test('declining takes a clause of this product and two people', () => {
  const { data, output } = does('propose_decline', trials.propose_decline.accept, { user: 'han.jon' });
  assert.equal(find(data.claim, 'CLM-22').status, 'open');
  const decide = { proposal_id: output.proposal_id, answer: 'confirmed', note: 'Checked' };
  refuses('decide_decline', decide, /Somebody other than/, { from: data, user: 'han.jon' });
  refuses('decide_decline', decide, /Somebody other than/, { from: data, user: 'han.ida' }); // the handler
  refuses('decide_decline', decide, /user is unknown/, { from: data, user: null });
  const declined = does('decide_decline', decide, { from: data });
  assert.equal(find(declined.data.claim, 'CLM-22').status, 'declined');
  assert.equal(declined.output.customer_note, trials.propose_decline.accept.customer_note);
  const kept = does('decide_decline', { ...decide, answer: 'rejected' }, { from: data }).data;
  assert.equal(find(kept.claim, 'CLM-22').status, 'open');
  does('propose_decline', trials.propose_decline.accept, { from: kept });
  refuses('propose_decline', trials.propose_decline.accept, /waiting for a decision/, { from: data });
  refuses('propose_decline', { ...trials.propose_decline.accept, claim_id: 'CLM-27' }, /Close the investigation first/);
  refuses('propose_decline', { ...trials.propose_decline.accept, customer_note: '' }, /explanation for the customer/);
  refuses('propose_decline', { ...trials.propose_decline.accept, clause_id: '' }, /policy clause does not exist/);
});

test('a contact cannot be called ordinary forever', () => {
  const ordinary = trials.review_contact.accept;
  does('review_contact', { ...ordinary, valid_until: '2027-12-15' });
  refuses('review_contact', { ...ordinary, valid_until: '2027-12-16' }, /last possible day is 2027-12-15/);
  refuses('review_contact', { ...ordinary, valid_until: '2026-12-14' }, /last possible day/);
  refuses('review_contact', { ...ordinary, valid_until: 'next year' }, /as YYYY-MM-DD/);
  refuses('review_contact', { ...ordinary, valid_until: '' }, /as YYYY-MM-DD/);
});

test('if somebody else was faster, nothing changes and the attempt stays visible', () => {
  const rival = (cls, id, values) => ({ env: { SAMPLE_RIVAL: JSON.stringify({ class: cls, id, values }) } });
  let data = refuses('route_claim', trials.route_claim.accept, /Someone else changed this first/, rival('claim', 'CLM-07', { last_decision_id: 'DEC-X' }));
  assert.deepEqual([find(data.claim, 'CLM-07').route, data.triage_decision.at(-1).status], ['undecided', 'not_applied']);
  data = refuses('review_contact', trials.review_contact.accept, /Someone else/, rival('contact_point', 'CPT-8', { last_review_id: 'REV-X' }));
  assert.equal(data.contact_review.at(-1).status, 'not_applied');
  data = refuses('decide_decline', trials.decide_decline.accept, /Someone else/, rival('claim', 'CLM-19', { last_decision_id: 'DEC-X' }));
  assert.deepEqual([find(data.claim, 'CLM-19').status, find(data.decline_proposal, 'DCL-1').status], ['open', 'proposed']);
  data = refuses('close_investigation', trials.close_investigation.accept, /Someone else/, rival('investigation', 'INV-2', { status: 'closed', closing_id: 'other' }));
  assert.equal(find(data.claim, 'CLM-27').route, 'investigation');
  // One claim of the group was routed meanwhile: the others move, and the result says so.
  const { output, data: partly } = does('open_investigation', trials.open_investigation.accept, rival('claim', 'CLM-03', { route: 'manual_review', last_decision_id: 'DEC-X' }));
  assert.deepEqual(output.changed_meanwhile, ['CLM-03']);
  assert.equal(find(partly.claim, 'CLM-03').route, 'manual_review');
});

test('packages contain what the platform checks', () => {
  for (const [key, { function: fn, approvalMode }] of Object.entries({ ...metrics, ...actions })) {
    assert.match(fn.files[0].content, /^# ontomato-python:2\n/, key);
    assert.equal(approvalMode, key in actions ? 'human' : undefined);
  }
  for (const [key, trial] of Object.entries(trials)) for (const call of [trial.accept, trial.refuse])
    assert.deepEqual(Object.keys(call).sort(), actions[key].function.parameters.map(p => p.name).sort(), key);
});
