import test from 'node:test';
import assert from 'node:assert/strict';
import { actions, metrics, trials } from './capabilities.mjs';
import { data as sample, ontomap } from './model.mjs';
import { expectedDue, expectedReporting } from './sample.mjs';
import { all, answer, attributes, refuses, set } from './testing/run.mjs';

const due = (id, change) => answer('compute_remediation_due', { finding_id: id }, { change })[0];
const ranked = change => Object.fromEntries(answer('rank_findings', {}, { change }).map(r => [r.finding_id, r]));
const exceptions = change => Object.fromEntries(answer('check_exception_validity', {}, { change }).map(r => [r.exception_id, r]));
const alertsNow = change => Object.fromEntries(answer('alert_priority', {}, { change }).map(r => [r.alert_id, r]));
const level = (id, change) => { const r = answer('compute_incident_severity', { incident_id: id }, { change })[0]; return [r.level_at_least, r.missing_facts]; };
const duties = (id, change, options = {}) => Object.fromEntries(answer('derive_reporting_obligations', { incident_id: id }, { change, ...options }).filter(r => r.applies !== 'no').map(r => [r.rule_id, r.applies]));
const duty = (id, rule, change) => answer('derive_reporting_obligations', { incident_id: id }, { change }).find(r => r.rule_id === rule);

test('sample records fit the ontology and join', () => {
  const ids = Object.values(sample).flat().map(row => row.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const { name } of ontomap.classDefs) for (const row of sample[name]) assert.deepEqual(Object.keys(row).sort(), attributes[name], row.id);
  for (const link of Object.values(ontomap.relationshipDefs)) {
    const keys = new Set(sample[link.toClass].map(row => row.id));
    for (const row of sample[link.fromClass]) assert.ok(row[link.fromField] === null || keys.has(row[link.fromField]), `${link.fromClass} ${row.id} ${link.fromField}`);
  }
});

test('which findings are urgent, and why', () => {
  const rows = answer('rank_findings');
  assert.deepEqual(rows.map(r => `${r.group} ${r.finding_id}`), ['now FND-01', 'now FND-06', 'now FND-02', 'now FND-04', 'this_week FND-03', 'later FND-10', 'later FND-09', 'verify FND-05', 'verify FND-07', 'verify FND-08']);
  assert.equal(rows[0].reason_codes, 'WAY_INTO_INCIDENT, EXPLOITED, INTERNET, OVERDUE, PERMISSION_ENDED');
  // While the permission holds, nobody has to act on it.
  assert.equal(ranked(set('exception', 'EXC-2', { valid_until: '2026-12-15' }))['FND-04'], undefined);
  assert.equal(ranked(set('exception', 'EXC-2', { valid_until: '2026-12-14' }))['FND-04'].group, 'now');
  // A missing exposure is not "not reachable".
  assert.equal(ranked(set('asset', 'AST-06', { exposure: null }))['FND-10'].missing_facts, null); // no rule for medium depends on it
  assert.equal(ranked(all(set('asset', 'AST-10', { exposure: null })))['FND-02'].missing_facts, 'exposure');
});

test('the strictest rule that fits gives the last day', () => {
  assert.deepEqual(Object.fromEntries(answer('compute_remediation_due').map(r => [r.finding_id, r.due_by_rule])), expectedDue);
  // The days for attacks count from the first attack: 15 days from December 2 come later than 7 days from December 5.
  assert.deepEqual([due('FND-03').rule_id, due('FND-03', set('vulnerability', 'VUL-3', { exploited_since: '2026-12-05' })).due_by_rule], ['RULE-R3', '2026-12-12']);
  // Exploitation known for tomorrow does not count today.
  assert.equal(due('FND-03', set('vulnerability', 'VUL-3', { exploited_since: '2026-12-16' })).due_by_rule, '2026-12-17');
  // Medium severity: 90 days, but 45 in a system of protection level 3. Without a level, the stricter day stays possible.
  assert.equal(due('FND-10', set('business_system', 'SYS-5', { protection_level: 3 })).due_by_rule, '2027-01-04');
  assert.deepEqual([due('FND-10', set('business_system', 'SYS-5', { protection_level: null })).due_by_rule, due('FND-10', set('business_system', 'SYS-5', { protection_level: null })).missing_facts], ['2027-02-18', 'protection level']);
  assert.equal(due('FND-10', set('vulnerability', 'VUL-4', { severity: null })).due_by_rule, 'unconfirmed');
  assert.equal(due('FND-10', set('finding', 'FND-10', { first_seen: null })).missing_facts, 'first seen');
  assert.equal(due('FND-03', set('finding', 'FND-03', { due_on: '2026-12-18' })).recorded_too_late, 'yes');
});

test('an asset counts as not affected only if its version shows it', () => {
  const rows = (id, change) => Object.fromEntries(answer('evaluate_applicability', { vulnerability_id: id }, { change }).map(r => [r.asset_id, r.applicable]));
  assert.deepEqual(rows('VUL-1'), { 'AST-10': 'affected', 'AST-09': 'unconfirmed', 'AST-05': 'not_affected' });
  assert.deepEqual(rows('VUL-2'), { 'AST-03': 'affected', 'AST-08': 'unconfirmed', 'AST-09': 'unconfirmed', 'AST-07': 'not_affected', 'AST-11': 'not_affected' });
  // A scanner saw a library that the asset list does not know. That is no reason to call it a false report.
  assert.equal(rows('VUL-5')['AST-06'], 'unconfirmed');
  const at = version => rows('VUL-1', set('asset', 'AST-10', { software_version: version }))['AST-10'];
  assert.deepEqual(['9.1.10', '9.1.3', '9.1.4.0', '9.2', '10', '9.1.4-beta', 'latest'].map(at), ['not_affected', 'affected', 'not_affected', 'not_affected', 'not_affected', 'unconfirmed', 'unconfirmed']);
  assert.equal(rows('VUL-1', set('vulnerability', 'VUL-1', { fixed_version: null }))['AST-05'], 'affected');
  refuses('evaluate_applicability', { vulnerability_id: '' }, /does not exist/);
});

test('exceptions that no longer hold, and the one the attackers used', () => {
  const rows = answer('check_exception_validity');
  assert.deepEqual(rows.map(r => [r.exception_id, r.state]), [['EXC-1', 'basis_changed'], ['EXC-2', 'expired'], ['EXC-3', 'waiting']]);
  // The answer to: did somebody allow this, who, when and why?
  assert.deepEqual([rows[0].way_into_incidents, rows[0].decided_by, rows[0].decided_on, rows[0].reason], ['INC-1', 'rita', '2026-10-20', 'The portal is replaced in January']);
  assert.equal(exceptions(set('vulnerability', 'VUL-2', { exploited_since: null }))['EXC-1'].state, 'valid');
  assert.equal(exceptions(all(set('vulnerability', 'VUL-2', { exploited_since: null }), set('exception', 'EXC-1', { valid_until: '2026-12-29' })))['EXC-1'].state, 'ending_soon');
  // Attackers used it before the decision already: that is no change, but then 14 days are the limit.
  assert.equal(exceptions(set('vulnerability', 'VUL-2', { exploited_since: '2026-10-20' }))['EXC-1'].problems, 'too_long');
  assert.equal(exceptions(set('exception', 'EXC-1', { decided_by: 'vik' }))['EXC-1'].problems, 'basis_changed, self_approved');
  assert.equal(exceptions(all(set('vulnerability', 'VUL-2', { exploited_since: null }), set('exception', 'EXC-1', { valid_until: '2027-01-19' })))['EXC-1'].state, 'too_long'); // 91 days
});

test('alerts come with reasons instead of a score', () => {
  const rows = answer('alert_priority');
  assert.deepEqual(rows.map(r => `${r.priority} ${r.alert_id}`), ['now ALT-08', 'now ALT-02', 'now ALT-06', 'routine ALT-05', 'routine ALT-03', 'explained ALT-04']);
  assert.equal(alertsNow(set('change_request', 'CHG-2', { window_end: '2026-12-13T01:39+08:00' }))['ALT-04'].priority, 'today');
  assert.equal(alertsNow(set('change_request', 'CHG-2', { window_start: '2026-12-13T01:40+08:00' }))['ALT-04'].priority, 'explained');
  assert.equal(alertsNow(set('change_request', 'CHG-2', { status: 'planned' }))['ALT-04'].priority, 'today');
  // The same moment in another time zone.
  assert.equal(alertsNow(set('alert', 'ALT-04', { raised_at: '2026-12-12T17:40+00:00' }))['ALT-04'].priority, 'explained');
  // An approved change explains nothing while attackers may be on the asset.
  assert.equal(alertsNow(set('vulnerability', 'VUL-3', { exploited_since: '2026-12-10' }))['ALT-04'].priority, 'explained'); // version is fixed
  assert.equal(alertsNow(all(set('vulnerability', 'VUL-3', { exploited_since: '2026-12-10' }), set('asset', 'AST-01', { software_version: null })))['ALT-04'].priority, 'now');
  assert.match(alertsNow(set('alert', 'ALT-05', { asset_id: null }))['ALT-05'].reason_codes, /ASSET_UNKNOWN/);
  refuses('alert_priority', {}, /needs date, time and time zone/, { change: set('alert', 'ALT-05', { raised_at: '2026-12-15T06:00' }) });
});

test('the level is what the facts prove, and says what is missing', () => {
  assert.deepEqual([level('INC-1'), level('INC-2'), level('INC-3'), level('INC-4')], [[4, 'direct loss, people leaked'], [3, null], [3, null], [4, 'critical infrastructure status']]);
  const outage = minutes => level('INC-2', set('incident', 'INC-2', { outage_minutes: minutes }))[0];
  assert.deepEqual([9, 10, 59, 60, 359, 360].map(outage), [4, 3, 3, 2, 2, 1]);
  const leak = people => level('INC-1', set('incident', 'INC-1', { people_leaked: people }))[0];
  assert.deepEqual([999999, 1000000, 10000000, 100000000].map(leak), [4, 3, 2, 1]);
  assert.deepEqual(level('INC-2', set('incident', 'INC-2', { direct_loss: 5000000 })), [3, null]);
  assert.deepEqual(level('INC-2', set('incident', 'INC-2', { direct_loss: 9000000, loss_currency: 'USD' })), [3, 'direct loss']); // not compared with a limit in CNY
});

test('who has to be told, by when, and which fact is missing', () => {
  for (const [id, expected] of Object.entries(expectedReporting)) assert.deepEqual(duties(id), expected, id);
  const urgent = duty('INC-2', 'RULE-CN1');
  assert.deepEqual([urgent.due_at, urgent.minutes_left], ['2026-12-15T10:10+08:00', 10]);
  assert.match(urgent.source, /Article 4/);
  assert.equal(duty('INC-1', 'RULE-CN3').missing_facts, 'direct loss, people leaked');
  assert.equal(duty('INC-4', 'RULE-CN1').missing_facts, 'critical infrastructure status');
  // Once the facts are known, the open answers close in either direction.
  assert.deepEqual(duties('INC-1', set('incident', 'INC-1', { people_leaked: 0, direct_loss: 0 })), { 'RULE-X1': 'yes' });
  assert.deepEqual(duties('INC-1', set('incident', 'INC-1', { people_leaked: 1000000 })), { 'RULE-CN3': 'yes', 'RULE-X1': 'yes' });
  assert.deepEqual(duties('INC-4', set('business_system', 'SYS-7', { cii_status: 'designated' })), { 'RULE-CN1': 'yes', 'RULE-X1': 'yes' });
  assert.deepEqual(duties('INC-4', set('business_system', 'SYS-7', { cii_status: 'none_received' })), { 'RULE-X1': 'yes' });
  // A reported change does not end the designation.
  assert.deepEqual(duties('INC-2', set('business_system', 'SYS-4', { cii_status: 'change_reported' })), { 'RULE-CN1': 'yes' });
  // The owner does not decide whether a system is critical infrastructure. A private company has one hour, too.
  assert.deepEqual(duties('INC-2', set('org_unit', 'ORG-2', { ownership_type: 'central_soe' })), { 'RULE-CN1': 'yes' });
  assert.deepEqual(duties('INC-2', set('org_unit', 'ORG-2', { country: null })), { 'RULE-CN1': 'unconfirmed' });
  assert.deepEqual(duties('INC-3', set('incident', 'INC-3', { people_leaked: null })), { 'RULE-EU1': 'unconfirmed' });
  // A level that a person set higher than the facts prove counts.
  assert.equal(duties('INC-1', set('incident', 'INC-1', { severity: 3 }))['RULE-CN3'], 'yes');
  // A state organ on ordinary systems has two hours.
  assert.deepEqual(duties('INC-1', all(set('org_unit', 'ORG-1', { ownership_type: 'central_state_organ', industry: 'government' }), set('incident', 'INC-1', { severity: 3 }))), { 'RULE-CN2': 'yes' });
});

test('isolation reaches everything that depends on the system', () => {
  const rows = answer('estimate_blast_radius', { asset_id: 'AST-02', account_id: '' });
  assert.deepEqual(rows.map(r => [r.system_id, r.steps_away, r.because_it_needs]), [['SYS-2', 0, null], ['SYS-1', 1, 'Group Directory'], ['SYS-3', 1, 'Group Directory'], ['SYS-7', 1, 'Group Directory']]);
  assert.equal(rows[1].unit, 'Bluewater Power Group');
  // Two systems that need each other must not run in circles.
  assert.equal(answer('estimate_blast_radius', { asset_id: 'AST-02' }, { change: set('business_system', 'SYS-2', { depends_on_id: 'SYS-1' }) }).length, 4);
  assert.match(answer('estimate_blast_radius', { asset_id: 'AST-03' })[0].note, /AST-11/);
  assert.equal(answer('estimate_blast_radius', { account_id: 'ACC-1' }).length, 1);
  refuses('estimate_blast_radius', { asset_id: '', account_id: '' }, /either an asset or an account/);
  refuses('estimate_blast_radius', { asset_id: 'AST-03' }, /unconfirmed/, { change: set('asset', 'AST-03', { system_id: null }) });
});

test('containment that ran out is listed without knowing its ID', () => {
  const ended = change => [...new Set(answer('check_closure_readiness', { kind: 'containment_measure', object_id: '' }, { change }).map(r => r.object_id))];
  assert.deepEqual(ended(), ['MSR-2']);
  assert.deepEqual(ended(set('containment_measure', 'MSR-1', { valid_until: null })), ['MSR-1', 'MSR-2']);
  refuses('check_closure_readiness', { kind: 'incident', object_id: '' }, /does not exist/);
  refuses('check_closure_readiness', { kind: 'server', object_id: 'AST-01' }, /kind must be one of/);
});

test('the result does not depend on the page size', () => {
  for (const key of ['rank_findings', 'alert_priority', 'derive_reporting_obligations', 'check_exception_validity']) assert.deepEqual(answer(key, {}, { pageSize: 3 }), answer(key), key);
});

test('rules must be there and in force', () => {
  refuses('rank_findings', {}, /kind clock/, { change: set('requirement', 'RULE-CLOCK', { status: 'retired' }) });
  refuses('compute_remediation_due', {}, /No rule of kind remediation_days/, { change: data => { data.requirement = data.requirement.filter(r => r.kind !== 'remediation_days'); } });
  assert.equal(due('FND-02', set('requirement', 'RULE-R1', { valid_to: '2026-12-14' })).rule_id, 'RULE-R2');
  assert.equal(due('FND-02', set('requirement', 'RULE-R1', { valid_from: '2026-12-16' })).rule_id, 'RULE-R2');
  // With an offset only, the clock is the current time.
  assert.ok(duty('INC-2', 'RULE-CN1', set('requirement', 'RULE-CLOCK', { text_value: '+08:00' })).minutes_left !== 10);
});

test('packages contain what the platform checks', () => {
  for (const [key, { function: fn, approvalMode }] of Object.entries({ ...metrics, ...actions })) {
    assert.match(fn.files[0].content, /^# ontomato-python:2\n/, key);
    assert.equal(approvalMode, key in actions ? 'human' : undefined);
    // Every shared module that a program imports is in its package, and nothing else.
    const imported = new Set(fn.files.flatMap(f => [...f.content.matchAll(/^from (\w+) import/gm)].map(m => m[1])));
    for (const { path: file } of fn.files.slice(1)) assert.ok(imported.has(file.replace('.py', '')), `${key} ${file}`);
  }
  for (const [key, trial] of Object.entries(trials)) for (const call of [trial.accept, trial.refuse])
    assert.deepEqual(Object.keys(call).sort(), actions[key].function.parameters.map(p => p.name).sort(), key);
});
