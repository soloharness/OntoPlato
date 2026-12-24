// Fictional organizations, systems and incidents. The time of the sample is 2026-12-15 10:00 in UTC+8.
// Vulnerabilities are invented as well: they have no CVE number and describe no real product.
const list = (names, rows) => rows.map(row => Object.fromEntries(names.split(' ').map((name, i) => [name, row[i] ?? null])));

// Four units that differ in exactly the conditions that decide which rules apply, and one subsidiary.
const org_unit = list('id name parent_id ownership_type industry country', [
  ['ORG-1', 'Bluewater Power Group', null, 'central_soe', 'power', 'CN'], ['ORG-2', 'Pinecone Payments', null, 'private', 'finance', 'CN'],
  ['ORG-3', 'Riverside Property Services', null, 'local_soe', 'property', 'CN'], ['ORG-4', 'Falkenhof Machine Works', null, 'foreign', 'manufacturing', 'DE'], ['ORG-5', 'Bluewater Shared Services', 'ORG-1', 'central_soe', 'power', 'CN']]);
const business_system = list('id name org_unit_id depends_on_id criticality protection_level cii_status cii_since', [
  ['SYS-1', 'Grid Dispatch', 'ORG-1', 'SYS-2', 'high', 3, 'designated', '2024-03-01'], ['SYS-2', 'Group Directory', 'ORG-5', null, 'high', 3, 'none_received', '2026-01-10'],
  ['SYS-3', 'Supplier Portal', 'ORG-1', 'SYS-2', 'medium', 2, 'none_received', '2026-01-10'], ['SYS-4', 'Payment Clearing', 'ORG-2', null, 'high', 3, 'designated', '2025-06-01'],
  ['SYS-5', 'Rent Billing', 'ORG-3', null, 'low', 2, 'none_received', '2026-01-10'], ['SYS-6', 'Order Desk', 'ORG-4', null, 'medium', null, 'none_received', '2026-01-10'],
  // Nobody has confirmed the status of this one. The rules must say so instead of assuming "no".
  ['SYS-7', 'Staff Self-Service', 'ORG-5', 'SYS-2', 'low']]);
const asset = list('id name system_id kind exposure software_name software_version', [
  ['AST-01', 'dispatch-app-1', 'SYS-1', 'server', 'internal', 'DirectoryCore', '12.0.8'], ['AST-02', 'directory-1', 'SYS-2', 'server', 'internal', 'DirectoryCore', '12.0.3'],
  ['AST-03', 'portal-web-1', 'SYS-3', 'server', 'internet', 'PortalServer', '4.2.0'], ['AST-04', 'portal-db-1', 'SYS-3', 'server', 'internal', 'QueryBase', '15.1'],
  ['AST-05', 'clearing-gate-1', 'SYS-4', 'network_device', 'internet', 'EdgeGate', '9.1.4'], ['AST-06', 'billing-1', 'SYS-5', 'server', 'internal', 'QueryBase', '14.9'],
  ['AST-07', 'orders-web-1', 'SYS-6', 'server', 'internet', 'PortalServer', '4.2.3'], ['AST-08', 'staff-web-1', 'SYS-7', 'server', 'internet', 'PortalServer'],
  ['AST-09', 'analyst-pc-7', 'SYS-5', 'workstation', 'internal'], ['AST-10', 'group-vpn-1', 'SYS-2', 'network_device', 'internet', 'EdgeGate', '9.1.2'], ['AST-11', 'portal-web-2', 'SYS-3', 'server', 'internet', 'PortalServer', '4.2.3']]);
const person = list('id name org_unit_id role left_on', [
  ['ana', 'Ana', 'ORG-5', 'analyst'], ['leo', 'Leo', 'ORG-5', 'incident_lead'], ['vik', 'Vik', 'ORG-5', 'vulnerability_manager'], ['rita', 'Rita', 'ORG-1', 'risk_owner'],
  ['sam', 'Sam', 'ORG-1', 'security_manager'], ['ada', 'Ada', 'ORG-5', 'administrator'], ['tom', 'Tom', 'ORG-5', 'security_manager', '2026-11-30']]);
const account = list('id name person_id system_id kind privileged status', [
  ['ACC-1', 'svc-portal-sync', 'ada', 'SYS-2', 'service', 'yes', 'active'], ['ACC-2', 'ada-admin', 'ada', 'SYS-2', 'person', 'yes', 'active'], ['ACC-3', 'supplier-0815', null, 'SYS-3', 'person', 'no', 'active'],
  ['ACC-4', 'staff-3307', null, 'SYS-7', 'person', 'no', 'suspended'], ['ACC-5', 'orders-import', 'ada', 'SYS-6', 'service', 'no', 'active']]);

const vulnerability = list('id title software_name fixed_version severity exploited_since', [
  ['VUL-1', 'EdgeGate: sign-in can be skipped', 'EdgeGate', '9.1.4', 'critical', '2026-12-01'], ['VUL-2', 'PortalServer: upload runs as a program', 'PortalServer', '4.2.3', 'high', '2026-12-08'],
  ['VUL-3', 'DirectoryCore: ordinary user becomes administrator', 'DirectoryCore', '12.0.8', 'critical'], ['VUL-4', 'QueryBase: error messages reveal data', 'QueryBase', '15.2', 'medium'], ['VUL-5', 'LogKit: file grows without limit', 'LogKit', '2.9', 'low']]);
const finding = list('id asset_id vulnerability_id first_seen last_seen status treatment due_on last_decision_id', [
  // Allowed to stay open in October. In December attackers began to use it, and this is how they came in.
  ['FND-01', 'AST-03', 'VUL-2', '2026-10-05', '2026-12-14', 'accepted', 'accept', '2026-11-04', 'DEC-02'],
  ['FND-02', 'AST-10', 'VUL-1', '2026-12-12', '2026-12-14', 'open'], ['FND-03', 'AST-02', 'VUL-3', '2026-12-02', '2026-12-14', 'open', null, '2026-12-17'],
  // The permission ran out, but nobody noticed.
  ['FND-04', 'AST-04', 'VUL-4', '2026-08-01', '2026-12-14', 'accepted', 'accept', '2026-10-30', 'DEC-04'],
  ['FND-05', 'AST-07', 'VUL-2', '2026-12-09', '2026-12-14', 'open'], ['FND-06', 'AST-08', 'VUL-2', '2026-12-09', '2026-12-14', 'open'],
  ['FND-07', 'AST-05', 'VUL-1', '2026-12-10', '2026-12-12', 'in_treatment', 'fix', '2026-12-13', 'DEC-05'], ['FND-08', 'AST-01', 'VUL-3', '2026-12-02', '2026-12-12', 'in_treatment', 'fix', '2026-12-17', 'DEC-06'],
  ['FND-09', 'AST-06', 'VUL-5', '2026-11-20', '2026-12-14', 'open'], ['FND-10', 'AST-06', 'VUL-4', '2026-11-20', '2026-12-14', 'open', 'accept', null, 'DEC-07'], ['FND-11', 'AST-11', 'VUL-2', '2026-10-05', '2026-12-13', 'closed', 'fix', '2026-11-04']]);
const exception = list('id finding_id reason compensation requested_by requested_on valid_until status decided_by decided_on', [
  ['EXC-1', 'FND-01', 'The portal is replaced in January', 'Uploads are scanned', 'vik', '2026-10-18', '2027-01-15', 'granted', 'rita', '2026-10-20'],
  ['EXC-2', 'FND-04', 'Update needs a test with the supplier', 'Database is reachable from the portal only', 'vik', '2026-10-28', '2026-12-01', 'granted', 'rita', '2026-10-29'],
  ['EXC-3', 'FND-10', 'Billing runs its yearly closing until January', 'Error messages are switched off', 'vik', '2026-12-14', '2027-01-31', 'requested']]);

const alert = list('id title severity asset_id account_id raised_at status conclusion incident_id last_decision_id', [
  ['ALT-01', 'New program in the upload folder', 'high', 'AST-03', null, '2026-12-15T08:10+08:00', 'escalated', null, 'INC-1', 'DEC-08'],
  ['ALT-02', 'Service account signs in from a new place', 'medium', 'AST-02', 'ACC-1', '2026-12-15T08:40+08:00', 'open'], ['ALT-03', 'Many failed sign-ins', 'low', 'AST-09', null, '2026-12-15T07:30+08:00', 'open'],
  ['ALT-04', 'New program file on a server', 'high', 'AST-01', null, '2026-12-13T01:40+08:00', 'open'], ['ALT-05', 'Port scan', 'low', 'AST-06', null, '2026-12-15T06:00+08:00', 'open'],
  ['ALT-06', 'Large transfer to an unknown address', 'medium', 'AST-03', null, '2026-12-15T09:05+08:00', 'open'], ['ALT-07', 'Macro in a document', 'medium', 'AST-09', null, '2026-12-11T14:00+08:00', 'closed', 'false_positive'],
  ['ALT-08', 'Unusual request to the upload page', 'medium', 'AST-08', null, '2026-12-14T21:15+08:00', 'open'], ['ALT-09', 'Order data read in bulk', 'high', 'AST-07', 'ACC-5', '2026-12-13T15:20+01:00', 'escalated', null, 'INC-3']]);
const incident = list('id title status severity lead main_asset_id entry_finding_id noticed_at outage_minutes people_leaked direct_loss loss_currency root_cause lessons closed_on last_decision_id', [
  // Not critical infrastructure. Whether data left is still open, so whether to report is open too.
  ['INC-1', 'Intrusion through the supplier portal', 'open', null, 'leo', 'AST-03', 'FND-01', '2026-12-15T08:30+08:00', 0, null, null, null, null, null, null, 'DEC-09'],
  // Critical infrastructure of a private company: one hour.
  ['INC-2', 'Payment clearing stopped', 'open', 3, 'leo', 'AST-05', null, '2026-12-15T09:10+08:00', 45, 0, 0, 'CNY'],
  // Under control and reported. Can be closed.
  ['INC-3', 'Order data copied with a service account', 'open', 3, 'leo', 'AST-07', null, '2026-12-13T16:00+01:00', 0, 1200, 0, 'EUR', null, null, null, 'DEC-10'],
  ['INC-4', 'Staff account taken over', 'open', 4, 'leo', 'AST-08', null, '2026-12-14T15:00+08:00', 20, 0, 0, 'CNY', null, null, null, 'DEC-11']]);
const containment_measure = list('id incident_id kind asset_id account_id starts_at valid_until undo status ordered_by', [
  ['MSR-1', 'INC-1', 'isolate', 'AST-03', null, '2026-12-15T08:45+08:00', '2026-12-16T08:45+08:00', 'Move the port back to network 30', 'ordered', 'leo'],
  ['MSR-2', 'INC-4', 'suspend', null, 'ACC-4', '2026-12-14T15:20+08:00', '2026-12-15T09:00+08:00', 'Set a new password with the owner present, then enable', 'ordered', 'leo'],
  ['MSR-3', 'INC-3', 'suspend', null, 'ACC-5', '2026-12-13T16:30+01:00', '2026-12-14T16:30+01:00', 'Enable after the new key is in place', 'lifted', 'leo']]);

const remediation_task = list('id kind decision_id finding_id incident_id owner instruction due_at status done_on', [
  ['TSK-1', 'fix', 'DEC-05', 'FND-07', null, 'ada', 'Update EdgeGate to 9.1.4', '2026-12-13', 'done', '2026-12-13'], ['TSK-2', 'fix', 'DEC-06', 'FND-08', null, 'ada', 'Update DirectoryCore to 12.0.8', '2026-12-17', 'done', '2026-12-13'],
  ['TSK-3', 'isolate', 'DEC-09', null, 'INC-1', 'ada', 'Isolate portal-web-1', '2026-12-15T09:00+08:00', 'done', '2026-12-15'], ['TSK-4', 'suspend', 'DEC-11', null, 'INC-4', 'ada', 'Suspend staff-3307', '2026-12-14T15:30+08:00', 'done', '2026-12-14'],
  ['TSK-5', 'report', 'DEC-10', null, 'INC-3', 'sam', 'Notify the data protection authority', '2026-12-16T16:00+01:00', 'done', '2026-12-14']]);
const change_request = list('id title task_id asset_id window_start window_end status', [
  ['CHG-1', 'EdgeGate update', 'TSK-1', 'AST-05', '2026-12-12T22:00+08:00', '2026-12-13T02:00+08:00', 'done'], ['CHG-2', 'DirectoryCore update', 'TSK-2', 'AST-01', '2026-12-13T01:00+08:00', '2026-12-13T03:00+08:00', 'done']]);
const evidence = list('id finding_id alert_id incident_id kind result summary collected_by collected_on', [
  ['EVD-1', 'FND-07', null, null, 'retest', 'gone', 'Sign-in can no longer be skipped', 'vik', '2026-12-14'], ['EVD-2', null, 'ALT-03', null, 'statement', 'harmless', 'The user had forgotten a new password; call back on the known number', 'ana', '2026-12-15'],
  ['EVD-3', null, null, 'INC-4', 'statement', 'credentials_changed', 'New password set in person', 'ada', '2026-12-15'], ['EVD-4', 'FND-11', null, null, 'retest', 'gone', 'Upload is refused', 'vik', '2026-12-13']]);
const decision_record = list('id kind finding_id alert_id incident_id from_state to_state reason evidence_id decided_by decided_at rule_ids', [
  ['DEC-01', 'select_treatment', 'FND-01', null, null, 'open', 'accept requested', 'The portal is replaced in January', null, 'vik', '2026-10-18T10:00+08:00', 'RULE-R4'],
  ['DEC-02', 'grant_exception', 'FND-01', null, null, 'open', 'accepted', 'Not used by attackers so far, uploads are scanned', null, 'rita', '2026-10-20T15:00+08:00', 'RULE-E1'],
  ['DEC-04', 'grant_exception', 'FND-04', null, null, 'open', 'accepted', 'Low risk', null, 'rita', '2026-10-29T11:00+08:00', 'RULE-E1'],
  ['DEC-05', 'select_treatment', 'FND-07', null, null, 'open', 'in_treatment: fix', 'Attackers use it', null, 'vik', '2026-12-11T09:00+08:00', 'RULE-R1'],
  ['DEC-06', 'select_treatment', 'FND-08', null, null, 'open', 'in_treatment: fix', 'Together with the gateway', null, 'vik', '2026-12-11T09:05+08:00', 'RULE-R3'],
  ['DEC-07', 'select_treatment', 'FND-10', null, null, 'open', 'accept requested', 'Billing runs its yearly closing until January', null, 'vik', '2026-12-14T16:00+08:00', 'RULE-R5'],
  ['DEC-08', 'escalate_alert', null, 'ALT-01', 'INC-1', 'open', 'escalated', 'Nobody uploaded this file', null, 'ana', '2026-12-15T08:30+08:00'],
  ['DEC-09', 'isolate_asset', null, null, 'INC-1', 'not contained', 'isolate AST-03', 'Program is still running', null, 'leo', '2026-12-15T08:45+08:00', 'RULE-C1'],
  ['DEC-10', 'decide_reporting', null, null, 'INC-3', 'undecided', 'report', 'Names and addresses of 1200 customers', null, 'sam', '2026-12-13T18:00+01:00', 'RULE-EU1'],
  ['DEC-11', 'suspend_account', null, null, 'INC-4', 'not contained', 'suspend ACC-4', 'Owner did not sign in', null, 'leo', '2026-12-14T15:20+08:00', 'RULE-C1']])
  .map(d => ({ ...d, status: 'effective' }));

// Rules. The first group is public law, shortened to what can be computed. The second group is invented.
const guide = 'CAC, Measures for Reporting National Cybersecurity Incidents, annex, https://www.cac.gov.cn/2025-09/15/c_1759583017717009.htm';
const article4 = guide.replace('annex', 'Article 4');
const eu = 'AT, BE, BG, HR, CY, CZ, DK, EE, FI, FR, DE, GR, HU, IE, IT, LV, LT, LU, MT, NL, PL, PT, RO, SK, SI, ES, SE, IS, LI, NO';
const example = 'example value';
const levels = [['outage_minutes', 'minutes', [360, 60, 10], { cii: 'yes' }], ['people_leaked', 'people', [100000000, 10000000, 1000000], {}], ['direct_loss', 'CNY', [100000000, 20000000, 5000000], {}]]
  .flatMap(([metric, limit_unit, limits, when], n) => limits.map((limit_value, i) => ({ id: `RULE-CN-L${i + 1}-${n + 1}`, name: `Level ${i + 1} by ${metric}`, kind: 'severity_level', source: guide, countries: 'CN', metric, limit_value, limit_unit, level: i + 1, ...when })));
const report = (id, name, source, limit_value, receiver, when) => ({ id, name, kind: 'report_hours', source, limit_value, limit_unit: 'hours', receiver, ...when });
const days = (id, name, limit_value, when) => ({ id, name, kind: 'remediation_days', source: example, limit_value, limit_unit: 'days', ...when });
const requirement = [
  { id: 'RULE-CLOCK', name: 'Fixed time of the sample. For real work, keep only the offset, such as +08:00.', kind: 'clock', source: 'sample', text_value: '2026-12-15T10:00+08:00' },
  ...levels,
  report('RULE-CN1', 'Critical infrastructure', article4, 1, 'Sector protection department and public security organ', { countries: 'CN', cii: 'yes', up_to_level: 3 }),
  report('RULE-CN2', 'Central state organs', article4, 2, 'Cyberspace office of the own ministry', { countries: 'CN', ownership_types: 'central_state_organ', up_to_level: 3 }),
  report('RULE-CN3', 'Other network operators', article4, 4, 'Cyberspace administration of the province', { countries: 'CN', cii: 'no', ownership_types: 'central_soe, local_soe, private, foreign, other', up_to_level: 3 }),
  report('RULE-EU1', 'Personal data breach', 'GDPR Article 33, https://eur-lex.europa.eu/eli/reg/2016/679/oj', 72, 'Data protection authority', { countries: eu, personal_data: 'yes' }),
  report('RULE-X1', 'Duty desk of the power group', example, 2, 'Group duty desk', { industries: 'power', up_to_level: 4 }),
  { id: 'RULE-X2', name: 'Level 3 by people_leaked outside China', kind: 'severity_level', source: example, countries: eu, metric: 'people_leaked', limit_value: 1000, limit_unit: 'people', level: 3 },
  days('RULE-R1', 'Used by attackers, reachable from the internet', 3, { exploited: 'yes', exposure: 'internet' }), days('RULE-R2', 'Used by attackers', 7, { exploited: 'yes' }), days('RULE-R3', 'Critical', 15, { severities: 'critical' }),
  days('RULE-R4', 'High', 30, { severities: 'high' }), days('RULE-R5', 'Medium', 90, { severities: 'medium' }), days('RULE-R6', 'Low', 180, { severities: 'low' }), days('RULE-R7', 'Medium in systems of protection level 3 or higher', 45, { severities: 'medium', min_protection_level: 3 }),
  { id: 'RULE-E1', name: 'Longest exception', kind: 'exception_days', source: example, limit_value: 90, limit_unit: 'days' }, { id: 'RULE-E2', name: 'Longest exception while attackers use it', kind: 'exception_days', source: example, limit_value: 14, limit_unit: 'days', exploited: 'yes' },
  { id: 'RULE-C1', name: 'Longest containment without a new decision', kind: 'containment_hours', source: example, limit_value: 72, limit_unit: 'hours' },
].map(rule => ({ status: 'active', valid_from: rule.source === guide || rule.source === article4 ? '2025-11-01' : '2026-01-01', ...rule }));

export const records = { org_unit, business_system, asset, person, account, vulnerability, finding, exception, remediation_task, change_request, alert, incident, containment_measure, reporting_obligation: [
  { id: 'OBL-1', incident_id: 'INC-3', requirement_id: 'RULE-EU1', receiver: 'Data protection authority', due_at: '2026-12-16T16:00+01:00', status: 'to_report', reason: 'Names and addresses of 1200 customers', decided_by: 'sam', sent_at: '2026-12-14T11:00+01:00' }], requirement, evidence, decision_record };

// Worked out by hand from the rules above.
export const expectedDue = { 'FND-01': '2026-11-04', 'FND-02': '2026-12-15', 'FND-03': '2026-12-17', 'FND-04': '2026-10-30', 'FND-05': '2026-12-12', 'FND-06': '2026-12-12', 'FND-07': '2026-12-13', 'FND-08': '2026-12-17', 'FND-09': '2027-05-19', 'FND-10': '2027-02-18' };
// Every rule that is not listed for an incident does not apply to it.
export const expectedReporting = {
  'INC-1': { 'RULE-CN3': 'unconfirmed', 'RULE-X1': 'yes' }, 'INC-2': { 'RULE-CN1': 'yes' }, 'INC-3': { 'RULE-EU1': 'yes' },
  // Critical infrastructure would make this level 3 and reportable. Otherwise it is level 4, so RULE-CN3 is out either way.
  'INC-4': { 'RULE-CN1': 'unconfirmed', 'RULE-X1': 'yes' } };
