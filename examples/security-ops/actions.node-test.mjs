import test from 'node:test';
import assert from 'node:assert/strict';
import { actions, trialPerson, trials } from './capabilities.mjs';
import { data as sample } from './model.mjs';
import { accept, add, does, find, refuses } from './testing/run.mjs';

test('all trials behave as stated, for the person who installs', () => {
  const change = add('person', trialPerson('installer'));
  const before = structuredClone(sample);
  change(before);
  for (const key of Object.keys(actions)) {
    const { data, output } = does(key, accept(key), { change, user: 'installer' });
    const decision = find(data.decision_record, output.decision_id);
    assert.deepEqual([decision.status, decision.decided_by, decision.decided_at], ['effective', 'installer', '2026-12-15T10:00+08:00'], key);
    assert.deepEqual(refuses(key, trials[key].refuse, /ValueError/, { change, user: 'installer' }), before, `${key} left something behind`);
    refuses(key, accept(key), /person does not exist/, { user: 'stranger' });
    refuses(key, accept(key), /tom has left/, { user: 'tom' });
    refuses(key, accept(key), /user is unknown/, { user: null });
  }
});

test('if somebody else was faster, nothing changes and the attempt stays visible', () => {
  const targets = { set_remediation_due: ['finding', 'FND-03'], select_treatment: ['finding', 'FND-02'], grant_exception: ['finding', 'FND-10'], close_finding: ['finding', 'FND-07'], close_alert: ['alert', 'ALT-04'],
    escalate_to_incident: ['alert', 'ALT-02'], set_incident_severity: ['incident', 'INC-1'], isolate_asset: ['incident', 'INC-4'], suspend_account: ['incident', 'INC-1'],
    resolve_containment_measure: ['incident', 'INC-4'], decide_reporting_obligation: ['incident', 'INC-2'], close_incident: ['incident', 'INC-3'] };
  assert.deepEqual(Object.keys(targets), Object.keys(actions));
  for (const [key, [cls, id]] of Object.entries(targets)) {
    const data = refuses(key, accept(key), /Someone else changed this first/, { env: { SAMPLE_RIVAL: JSON.stringify({ class: cls, id, values: { last_decision_id: 'DEC-X' } }) } });
    assert.equal(data.decision_record.at(-1).status, 'not_applied', key);
    const expected = structuredClone(sample);
    find(expected[cls], id).last_decision_id = 'DEC-X';
    if (key === 'escalate_to_incident') { assert.equal(data.incident.at(-1).status, 'not_applied'); data.incident.pop(); }
    assert.deepEqual({ ...data, decision_record: data.decision_record.slice(0, -1) }, expected, key);
  }
});
