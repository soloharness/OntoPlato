// Ontology for triaging motor claims. The fictional records are in sample.mjs.
import { records } from './sample.mjs';

const text = (name, label, desc) => ({ name, label, desc, type: 'varchar' });
const num = (name, label, desc) => ({ name, label, desc, type: 'double' });
const int = (name, label, desc) => ({ name, label, desc, type: 'int' });
const day = (name, label, desc) => ({ name, label, desc, type: 'date' });
const claim = text('claim_id', 'Claim ID');
const currency = text('currency', 'Currency', 'ISO 4217 code');
const added = 'pending, effective, not_applied. Only effective records count.';

const tables = {
  // Business objects
  party: ['Party', 'Person or company. Exists once, whatever its role in a policy or claim.', [text('name', 'Name'), text('kind', 'Kind', 'person, company')]],
  insurance_policy: ['Insurance Policy', 'Contract with one policyholder.', [
    text('policyholder_id', 'Policyholder'), text('product', 'Product'), day('start_on', 'First day of cover'), day('end_on', 'Last day of cover')]],
  claim: ['Claim', 'One reported loss. Payment stays in the claims system; this object carries the route and the state.', [
    text('policy_id', 'Insurance policy ID'), text('provider_id', 'Service provider ID'), text('handler', 'Claims handler'),
    text('loss_type', 'Type of loss', 'collision, glass, theft'), day('loss_on', 'Day of the loss'), day('reported_on', 'Reported on'),
    num('amount', 'Claimed amount'), currency, text('injury', 'Somebody injured', 'yes, no'),
    text('route', 'Route', 'undecided, fast_track, manual_review, investigation. Set by actions only.'), text('status', 'Status', 'open, paid, declined'),
    text('investigation_id', 'Latest investigation'), text('investigation_outcome', 'Outcome for this claim', 'confirmed, unfounded, inconclusive. Empty while the investigation runs.'),
    text('last_decision_id', 'Last triage decision'), text('last_decline_id', 'Last decline proposal')]],
  service_provider: ['Service Provider', 'Garage, glass repairer or assessor.', [text('name', 'Name'), text('kind', 'Kind', 'garage, glass, assessor')]],
  contact_point: ['Contact Point', 'A phone or payee account that claims have in common. An object of its own, so that claims of different customers can meet here.', [
    text('kind', 'Kind', 'phone, payee account'), text('label', 'Label', 'Masked, for people to read'),
    text('match_key', 'Match key', 'Keyed hash of the normalized value. Never store the number itself.'), text('last_review_id', 'Last contact review')]],
  claim_contact: ['Contact of a Claim', 'States in which role a claim uses a contact point.', [
    claim, text('contact_point_id', 'Contact point ID'), text('role', 'Role', 'reported_from, payee'), day('recorded_on', 'Recorded on')]],
  claim_document: ['Claim Document', 'Photo, estimate or report, with the result of comparing it with the claim.', [
    claim, text('kind', 'Kind', 'photo, repair_estimate, police_report'), text('result', 'Result', 'consistent, inconsistent. Empty if nobody has read it.'),
    text('finding', 'Finding', 'What was seen, with page or picture'), text('read_by', 'Read by', 'Person or assistant'), text('checked_by', 'Checked by', 'Person. Counts only once this is filled.')]],
  policy_clause: ['Policy Clause', 'Numbered clause of the terms of a product. A decline has to name one.', [
    text('product', 'Product'), text('number', 'Number'), text('title', 'Title'), text('wording', 'Wording')]],
  investigation: ['Investigation', 'One question about one claim or a group of linked claims.', [
    text('question', 'Question'), text('investigator', 'Investigator'), text('reason_codes', 'Reasons when it was opened'), text('opened_by', 'Opened by'), day('opened_on', 'Opened on'),
    text('status', 'Status', 'pending, open, closed, not_applied'), text('outcome', 'Outcome', 'confirmed, unfounded, inconclusive'), text('findings', 'Findings'),
    text('closed_by', 'Closed by'), day('closed_on', 'Closed on'), text('closing_id', 'Closing mark', 'Set by the call that closed it')]],
  employee: ['Employee', 'Person who works on claims.', [text('name', 'Name'), text('role', 'Role', 'handler, investigator, claims_manager'), day('left_on', 'Left on')]],
  // Records that are only added
  triage_decision: ['Triage Decision', 'One decision about one claim: route, investigate, close_investigation, decline or keep. Never edited.', [
    claim, text('kind', 'Kind'), text('from_route', 'Route before'), text('to_route', 'Route after'), text('investigation_id', 'Investigation ID'), text('reason', 'Reason'),
    text('reason_codes', 'Reasons the rules gave'), text('decided_by', 'Decided by'), day('decided_on', 'Decided on'), text('rule_version', 'Rule version'), text('status', 'Status', added)]],
  contact_review: ['Contact Review', 'What a person found out about a shared contact, such as "office phone of a broker".', [
    text('contact_point_id', 'Contact point ID'), text('conclusion', 'Conclusion', 'ordinary: no link between claims. watch: always a link.'), text('reason', 'Reason'),
    day('valid_until', 'Valid until'), text('reviewed_by', 'Reviewed by'), day('reviewed_on', 'Reviewed on'), text('status', 'Status', added)]],
  decline_proposal: ['Decline Proposal', 'Clause, facts and explanation for the customer. A second person has to confirm it.', [
    claim, text('clause_id', 'Policy clause ID'), text('facts', 'Facts that meet the clause'), text('customer_note', 'Explanation for the customer'), text('proposed_by', 'Proposed by'), day('proposed_on', 'Proposed on'),
    text('decided_by', 'Decided by'), day('decided_on', 'Decided on'), text('decision_note', 'Reason of the decision'), text('status', 'Status', 'pending, proposed, confirmed, rejected, not_applied')]],
  // Reference data
  triage_policy: ['Triage Policy', 'One record per version of the rules. The values are examples, not recommendations.', [
    text('status', 'Status', 'active, retired'), day('sample_today', 'Fixed date of the sample', 'Leave empty for real claims'), currency, num('fast_track_limit', 'Highest amount for the fast track'),
    text('required_documents', 'Required documents', 'loss type: kind, kind; loss type: kind'), int('early_loss_days', 'Early loss: days after the start'), int('late_report_days', 'Late report: days after the loss'),
    int('repeat_claims', 'Repeated claims: number'), int('repeat_days', 'Repeated claims: period in days'), int('link_days', 'Links: period in days'), int('group_claims', 'Group: claims'),
    int('group_holders', 'Group: different policyholders'), int('busy_contact_claims', 'Busy contact: claims'), int('contact_review_days', 'Longest validity of a contact review in days'), int('decision_days', 'Days until a decision is due')]],
};

const links = [
  ['insurance_policy', 'is_held_by', 'party', 'policyholder_id'], ['claim', 'is_made_under', 'insurance_policy', 'policy_id'], ['claim', 'is_repaired_by', 'service_provider', 'provider_id'],
  ['claim', 'is_handled_by', 'employee', 'handler'], ['claim', 'is_examined_in', 'investigation', 'investigation_id'],
  ['claim_contact', 'belongs_to', 'claim', 'claim_id'], ['claim_contact', 'uses', 'contact_point', 'contact_point_id'], ['claim_document', 'supports', 'claim', 'claim_id'],
  ['investigation', 'is_led_by', 'employee', 'investigator'], ['triage_decision', 'decides', 'claim', 'claim_id'], ['triage_decision', 'refers_to', 'investigation', 'investigation_id'],
  ['contact_review', 'describes', 'contact_point', 'contact_point_id'], ['decline_proposal', 'concerns', 'claim', 'claim_id'], ['decline_proposal', 'relies_on', 'policy_clause', 'clause_id'],
];

const columns = fields => [text('id', 'Unique ID', 'Unique object identifier'), ...fields];
// The sample leaves out empty attributes. Fill them in, so that every row has all of them.
export const data = Object.fromEntries(Object.entries(tables).map(([name, [, , fields]]) => [name,
  (records[name] ?? []).map(row => ({ ...Object.fromEntries(columns(fields).map(c => [c.name, null])), ...row }))]));
export const ontomap = {
  datasetDesc: 'Triage of motor claims. All records are fictional. The sample date is fixed at 2026-12-15 in triage_policy.sample_today.',
  classList: Object.keys(tables),
  classDefs: Object.entries(tables).map(([name, [showName, desc, fields]]) => ({ name, showName, desc, attrs: columns(fields).map(c => ({
    name: c.name, showName: c.label, desc: c.desc ?? c.label, type: c.type, enable: true, primaryKey: c.name === 'id',
    bizzKey: ['id', 'name'].includes(c.name) })) })),
  relationshipDefs: Object.fromEntries(links.map(([from, verb, to, field]) => [`${from}_${verb}_${to}`,
    { fromClass: from, toClass: to, type: 'fk', fromField: field, toField: 'id', desc: verb.replaceAll('_', ' ') }])),
};

const sqlTypes = { varchar: 'varchar', double: 'numeric(18,4)', date: 'date', int: 'integer' };
const literal = value => value === null ? 'NULL' : typeof value === 'number' ? String(value) : `'${String(value).replaceAll("'", "''")}'`;
export function datasetSql() {
  const sql = ['BEGIN;'];
  for (const [name, [, , fields]] of Object.entries(tables)) {
    const names = columns(fields).map(c => c.name);
    sql.push(`CREATE TABLE ${name} (${columns(fields).map(c => `${c.name} ${sqlTypes[c.type]}${c.name === 'id' ? ' PRIMARY KEY' : ''}`).join(', ')});`);
    if (data[name].length) sql.push(`INSERT INTO ${name} (${names.join(', ')}) VALUES\n${data[name].map(row => `(${names.map(n => literal(row[n])).join(', ')})`).join(',\n')};`);
  }
  for (const [from, verb, to, field] of links) sql.push(`ALTER TABLE ${from} ADD CONSTRAINT ${from}_${verb}_fk FOREIGN KEY (${field}) REFERENCES ${to} (id);`);
  return [...sql, 'COMMIT;', ''].join('\n');
}
