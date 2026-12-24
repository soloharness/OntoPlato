import test from 'node:test';
import assert from 'node:assert/strict';
import { data as sample } from './model.mjs';
import { accept, add, all, answer, does, find, refuses, set } from './testing/run.mjs';

const ready = (kind, object_id, options) => { const rows = answer('check_closure_readiness', { kind, object_id }, options); return [rows[0].ready, rows.filter(r => r.answer !== 'yes').map(r => r.check)]; };

test('an alert on an asset in an open incident needs evidence', () => {
  does('close_alert', { alert_id: 'ALT-03', conclusion: 'false_positive', reason: 'Forgotten password' }, { user: 'ana' });
  const change = set('incident', 'INC-1', { main_asset_id: 'AST-01' });
  refuses('close_alert', accept('close_alert'), /Evidence, because/, { change });
  does('close_alert', accept('close_alert'), { change: all(change, add('evidence', { id: 'EVD-new', alert_id: 'ALT-04', kind: 'log', result: 'harmless', collected_by: 'ana', collected_on: '2026-12-15' })) });
  refuses('close_alert', { alert_id: 'ALT-05', conclusion: 'false_positive', reason: 'Only a scan' }, /Nobody has recorded why/);
});

test('a new incident keeps unconfirmed facts empty', () => {
  const { data, output } = does('escalate_to_incident', accept('escalate_to_incident'), { user: 'ana' });
  const incident = find(data.incident, output.incident_id);
  assert.deepEqual([incident.status, incident.noticed_at, incident.people_leaked, incident.outage_minutes, incident.severity, incident.main_asset_id], ['open', '2026-12-15T10:00+08:00', null, null, null, 'AST-02']);
  assert.deepEqual([find(data.alert, 'ALT-02').status, find(data.alert, 'ALT-02').incident_id], ['escalated', output.incident_id]);
  const joined = does('escalate_to_incident', { ...accept('escalate_to_incident'), alert_id: 'ALT-06', incident_id: 'INC-1' }, { user: 'ana' });
  assert.deepEqual([joined.output.new_incident, joined.data.incident.length, joined.output.possible_ways_in], [false, sample.incident.length, ['FND-01']]);
  const at = noticed_at => ({ ...accept('escalate_to_incident'), noticed_at });
  assert.equal(does('escalate_to_incident', at('2026-12-15T01:30+00:00')).data.incident.at(-1).noticed_at, '2026-12-15T01:30+00:00');
  refuses('escalate_to_incident', at('2026-12-15T10:01+08:00'), /between the alert and now/);
  refuses('escalate_to_incident', at('2026-12-15T08:39+08:00'), /between the alert and now/);
  refuses('escalate_to_incident', at('2026-12-15 09:00'), /time zone/);
  refuses('escalate_to_incident', { ...accept('escalate_to_incident'), lead: 'ana' }, /cannot lead/);
});

test('facts and level are recorded together, and new facts change the duties', () => {
  const facts = { ...accept('set_incident_severity'), severity: '4', people_leaked: '0', direct_loss: '0', loss_currency: 'CNY' };
  const { data, output } = does('set_incident_severity', facts, { user: 'leo' });
  assert.deepEqual([output.missing_facts, output.duties['RULE-CN3'], find(data.incident, 'INC-1').people_leaked], [null, 'no', 0]);
  refuses('set_incident_severity', { ...facts, people_leaked: '2000000' }, /at least level 3/);
  refuses('set_incident_severity', { ...facts, people_leaked: 'unknown' }, /plain number, or empty/);
  refuses('set_incident_severity', { ...facts, people_leaked: '-1' }, /plain number/);
  refuses('set_incident_severity', { ...facts, loss_currency: '' }, /currency/);
  // Lowering what somebody decided before takes the security manager.
  const lower = { ...facts, incident_id: 'INC-1', reason: 'Checked' };
  refuses('set_incident_severity', lower, /security_manager/, { user: 'leo', change: set('incident', 'INC-1', { severity: 3 }) });
  does('set_incident_severity', lower, { change: set('incident', 'INC-1', { severity: 3 }) });
  assert.equal(find(does('set_incident_severity', accept('set_incident_severity')).data.incident, 'INC-1').people_leaked, null); // empty stays empty
});

test('containment has an end, a way back and the right person, and touches nothing itself', () => {
  const order = accept('isolate_asset');
  const { data, output } = does('isolate_asset', order, { user: 'leo' });
  assert.deepEqual([find(data.containment_measure, output.measure_id).status, find(data.asset, 'AST-08')], ['ordered', find(sample.asset, 'AST-08')]);
  const task = data.remediation_task.at(-1);
  assert.deepEqual([task.kind, task.owner, task.status, task.decision_id], ['isolate', 'ada', 'to_do', output.decision_id]);
  refuses('isolate_asset', order, /already a measure in force/, { from: data });
  does('isolate_asset', { ...order, valid_until: '2026-12-18T10:00+08:00' });
  refuses('isolate_asset', { ...order, valid_until: '2026-12-18T10:01+08:00' }, /next 72 hours/);
  refuses('isolate_asset', { ...order, valid_until: '2026-12-15T09:00+08:00' }, /next 72 hours/);
  // Grid Dispatch needs the directory, so the incident lead alone may not stop it.
  refuses('isolate_asset', { ...order, asset_id: 'AST-02' }, /role security_manager/, { user: 'leo' });
  assert.deepEqual(does('isolate_asset', { ...order, asset_id: 'AST-02' }).output.critical_systems, ['Group Directory', 'Grid Dispatch']);
  refuses('isolate_asset', order, /role security_manager/, { user: 'leo', change: set('business_system', 'SYS-7', { criticality: null }) }); // unknown is not harmless
  refuses('isolate_asset', order, /needs the role/, { user: 'ana' });
  const suspended = does('suspend_account', accept('suspend_account')).data;
  assert.equal(find(suspended.account, 'ACC-1').status, 'active'); // your directory reports the real state
  refuses('suspend_account', { ...accept('suspend_account'), account_id: 'ACC-4' }, /not active/);
});

test('containment is lifted once it is safe', () => {
  const lift = accept('resolve_containment_measure');
  const { data } = does('resolve_containment_measure', lift, { user: 'leo' });
  assert.deepEqual([find(data.containment_measure, 'MSR-2').status, data.remediation_task.at(-1).kind, data.remediation_task.at(-1).instruction], ['lifted', 'undo', 'Set a new password with the owner present, then enable']);
  refuses('resolve_containment_measure', lift, /Credentials were changed/, { change: set('evidence', 'EVD-3', { collected_on: '2026-12-13' }) }); // before the suspension
  const extended = { ...lift, answer: 'extended', valid_until: '2026-12-16T10:00+08:00' };
  assert.equal(find(does('resolve_containment_measure', extended, { user: 'leo' }).data.containment_measure, 'MSR-2').valid_until, '2026-12-16T10:00+08:00');
  refuses('resolve_containment_measure', { ...extended, valid_until: '' }, /end of the measure/);
  refuses('resolve_containment_measure', { ...lift, answer: 'permanent', instruction: 'Delete the account' }, /security_manager/, { user: 'leo' });
  does('resolve_containment_measure', { ...lift, answer: 'permanent', instruction: 'Delete the account' });
  refuses('resolve_containment_measure', { ...lift, measure_id: 'MSR-3' }, /no longer in force/);
});

test('a missing fact is no reason not to report', () => {
  const base = { ...accept('decide_reporting_obligation'), incident_id: 'INC-1', requirement_id: 'RULE-CN3' };
  refuses('decide_reporting_obligation', { ...base, answer: 'not_required' }, /Unconfirmed: direct loss, people leaked/);
  const clarify = does('decide_reporting_obligation', { ...base, answer: 'clarify', instruction: 'Read the export log' }, { user: 'leo' });
  assert.deepEqual([clarify.output.status, clarify.output.due_at], ['to_clarify', '2026-12-15T12:30+08:00']); // the clock keeps running
  const report = does('decide_reporting_obligation', base, { from: clarify.data });
  assert.deepEqual(report.data.reporting_obligation.filter(o => o.incident_id === 'INC-1').map(o => [o.status, o.sent_at]), [['superseded', null], ['to_report', null]]);
  refuses('decide_reporting_obligation', base, /already decided/, { from: report.data });
  refuses('decide_reporting_obligation', base, /security_manager/, { user: 'leo' });
  does('decide_reporting_obligation', { ...base, requirement_id: 'RULE-CN1', answer: 'not_required', owner: '', instruction: '' });
  refuses('decide_reporting_obligation', { ...base, requirement_id: 'RULE-R1' }, /not a reporting rule/);
});

test('an incident closes when everything around it is settled', () => {
  const close = accept('close_incident');
  assert.deepEqual(ready('incident', 'INC-3'), ['yes', []]);
  assert.equal(find(does('close_incident', close, { user: 'leo' }).data.alert, 'ALT-09').conclusion, 'handled');
  const blocked = (change, reason) => refuses('close_incident', close, reason, { change });
  blocked(set('reporting_obligation', 'OBL-1', { sent_at: null }), /Every report that is due was sent \(no: RULE-EU1/);
  blocked(set('containment_measure', 'MSR-3', { status: 'ordered' }), /No containment is left over/);
  blocked(set('incident', 'INC-3', { people_leaked: null }), /Every report that is due was sent|its facts are known/);
  blocked(set('incident', 'INC-3', { severity: 4 }), /Level is decided/);
  blocked(set('alert', 'ALT-05', { asset_id: 'AST-07' }), /No open alert/);
  blocked(set('incident', 'INC-3', { entry_finding_id: 'FND-04' }), /way in is closed/); // its exception has ended
  does('close_incident', close, { change: set('incident', 'INC-3', { entry_finding_id: 'FND-11' }) });
  refuses('close_incident', close, /security_manager/, { user: 'leo', change: set('incident', 'INC-3', { severity: 2 }) });
  refuses('close_incident', { ...close, lessons: '' }, /what changes/);
});
