// Ontology for B2B deals, from the first inquiry to the signed contract. The fictional records are in sample.mjs.
import { records } from './sample.mjs';

const text = (name, label, desc) => ({ name, label, desc, type: 'varchar' });
const num = (name, label, desc) => ({ name, label, desc, type: 'double' });
const int = (name, label, desc) => ({ name, label, desc, type: 'int' });
const day = (name, label, desc) => ({ name, label, desc, type: 'date' });
const organization = text('organization_id', 'Organization ID');
const deal = text('opportunity_id', 'Opportunity ID');
const currency = text('currency', 'Currency', 'ISO 4217 code');
const status = desc => text('status', 'Status', desc);
const applied = 'pending, effective, not_applied. Only effective records count.';

const tables = {
  // Business objects
  organization: ['Organization', 'Customer, group, branch or department. Each branch or subsidiary is a customer of its own; a department is not.', [
    text('name', 'Name'), text('level', 'Level', 'group, company, department'), text('parent_id', 'Parent organization ID'),
    text('source_key', 'ID in the source system', 'Join on this, never on the name'), text('account_owner', 'Account owner', 'Current owner. Earlier owners are in the change events.'),
    day('imported_first_signed_on', 'Imported first signing date', 'For contracts that are older than the connected system'),
    text('imported_from', 'Source of the imported date'), text('last_event_id', 'Last change event')]],
  contact_person: ['Contact', 'Person at a customer.', [organization, text('name', 'Name'), text('title', 'Job title')]],
  opportunity: ['Opportunity', 'One pursuit of one customer need. A lead is its first stage, not a separate object, so the ID stays the same from the inquiry to the contract.', [
    organization, text('name', 'Name'), text('candidate_status', 'Customer link of the lead', 'candidate, confirmed, rejected'),
    text('source_type', 'Source', 'company_lead, own_lead, event_lead, direct'), text('outreach_kind', 'Kind of outreach', 'cold_visit, referral, channel; for own leads'),
    day('inquiry_on', 'Date of the inquiry', 'Original lead data. Never changed.'), text('inquiry_unit', 'Company as written in the inquiry', 'Original lead data. Never changed.'),
    text('inquiry_channel', 'Channel of the inquiry', 'Original lead data. Never changed.'), text('first_assignee', 'First salesperson assigned', 'Original lead data. Set once.'),
    text('accepted_by', 'Lead accepted by'), day('accepted_on', 'Lead accepted on'), text('created_by', 'Created by', 'Person or system account'),
    day('created_on', 'Created on'), text('created_via', 'Created through', 'manual, lead_conversion, import'), int('not_self_sourced', 'Marked as not self-sourced', '1 yes'),
    text('stage', 'Stage', 'lead, discovery, scope, go_no_go, validate, business_case, negotiate'),
    status('active, nurturing, won, lost, abandoned; leads also invalid, merged'), text('owner', 'Sales owner'),
    day('qualified_on', 'Qualified on', 'Set when Discovery is passed. The pipeline counts only qualified, active deals.'),
    text('forecast_category', 'Forecast by sales', 'commit, upside, downside'), num('amount', 'Forecast amount'), currency, day('close_on', 'Expected close date'),
    day('closed_on', 'Closed on'), text('close_reason', 'Reason for closing'), text('lost_to', 'Lost to', 'Competitor or alternative, such as doing nothing'),
    text('merged_into_id', 'Merged into'), text('last_event_id', 'Last change event'), text('last_decision_id', 'Go or no-go decision in force')]],
  stakeholder: ['Stakeholder', 'Role of one contact in one opportunity.', [deal, text('contact_id', 'Contact ID'),
    text('purchase_function', 'Function in the purchase', 'economic_buyer, technical_evaluator, business_user, procurement, legal, finance'),
    text('judgment', 'How this person acts', 'champion_candidate, champion, coach, opponent'), int('influence', 'Influence', '1 to 5'),
    int('decision_power', 'Decision power', '1 to 5'), text('personal_win', 'Personal win'), day('valid_from', 'Valid from'), day('valid_to', 'Valid to', 'Empty while the role is current'),
    text('end_reason', 'Reason for the end', 'role_changed, or misidentified when the role was never true')]],
  interaction: ['Interaction', 'Agreed or completed contact with a customer or channel partner.', [organization, deal, text('seller', 'Salesperson'), text('contact_id', 'Main contact ID'),
    text('kind', 'Kind', 'visit, call, demo, workshop, validation_review, handover'), text('counterpart', 'Met with', 'customer, channel'), status('agreed, done, cancelled'),
    day('planned_on', 'Planned for'), day('held_on', 'Held on'), text('our_commitment', 'We promised'), text('customer_commitment', 'The customer promised'),
    int('not_self_sourced', 'Marked as not self-sourced', '1 yes'), text('follows_id', 'Follows interaction')]],
  sales_document: ['Sales Document', 'Material with a version and, where needed, a customer confirmation.', [deal,
    text('kind', 'Kind', 'initial_business_case, scope_letter, validation_plan, validation_summary, validation_confirmation, contract_process, final_business_case, negotiation_plan, statement_of_work, handover_record'),
    int('version', 'Version'), status('draft, in_review, approved, sent, signed, void'), text('co_author_contact_id', 'Prepared together with', 'Contact ID'),
    text('confirmed_by_contact_id', 'Confirmed by', 'Contact ID'), day('confirmed_on', 'Confirmed on'), text('contract_id', 'Belongs to contract')]],
  document_item: ['Document Item', 'Numbered success criterion or commitment, so that a result or change can point at it.', [deal, text('document_id', 'Document ID'), int('item_no', 'Number'),
    text('kind', 'Kind', 'success_criterion, our_commitment, customer_commitment'), text('description', 'Description'), text('baseline', 'Value today'), text('target', 'Target'),
    text('method', 'How it is measured'), text('judge_contact_id', 'Judged by', 'Contact ID'), text('result', 'Result', 'met, not_met, undecided'), day('judged_on', 'Judged on')]],
  quote: ['Quote', 'One version of a price. A sent version is never edited.', [deal, int('version', 'Version'), text('kind', 'Kind', 'budget, formal'),
    status('draft, approved, sent, accepted, expired, void'), num('amount', 'Amount'), currency, day('sent_on', 'Sent on'), day('valid_until', 'Valid until')]],
  contract: ['Contract', 'Agreement with the signing organization. Signing it wins the deal.', [organization, deal, text('quote_id', 'Based on quote'), text('name', 'Name'),
    text('form', 'Legal form', 'main, framework, order, supplement'), text('nature', 'Nature of the business', 'new_project, upsell, renewal, maintenance_expansion, operations_service; empty in old records'),
    text('seller', 'Salesperson'), text('review_status', 'Review', 'open, approved, rejected'), status('draft, signed, void'), day('signed_on', 'Signed on'), num('amount', 'Amount'), currency]],
  sales_task: ['Sales Task', 'Internal work that closes one open check.', [deal, text('decision_id', 'Go decision that allows it'), text('kind', 'Kind', 'meeting, demo, poc, proposal, follow_up'),
    text('check_key', 'Check to close'), text('title', 'Title'), text('requested_by', 'Requested by'), text('assignee', 'Assignee'), day('due_on', 'Due date'),
    num('planned_days', 'Planned person-days'), num('planned_cost', 'Planned cost'), num('actual_days', 'Actual person-days'), num('actual_cost', 'Actual cost'),
    text('result', 'Result'), status('pending, open, done, cancelled, not_applied')]],
  // Records that are added and never edited
  evidence: ['Evidence', 'One statement about one topic. A correction is a new record that replaces the old one.', [organization, deal,
    text('dimension', 'MEDDIC dimension', 'metrics, economic_buyer, decision_criteria, decision_process, identified_pain, champion, paper_process, competition'), text('topic', 'Topic'),
    text('source_contact_id', 'Who told us', 'Contact ID; empty for our own estimate'), text('origin', 'Origin', 'first_hand, relayed, own_estimate'), text('form', 'Form', 'oral, written'),
    text('stance', 'Stance', 'supports, opposes'), text('statement', 'Statement'), num('value', 'Value'), text('unit', 'Unit'), day('said_on', 'Said on'), day('recorded_on', 'Recorded on'),
    day('checked_on', 'Checked on', 'When one of us checked the wording. This does not turn hearsay into a confirmation.'), text('checked_by', 'Checked by'),
    text('interaction_id', 'From interaction'), text('document_id', 'From document'), text('supersedes_id', 'Replaces evidence')]],
  go_decision: ['Go or No-Go Decision', 'What we decided to invest, on what basis and up to which limit.', [deal, text('conclusion', 'Conclusion', 'go, no_go'), text('reason', 'Reason'),
    text('decided_by', 'Decided by'), day('decided_on', 'Decided on'), text('customer_basis', 'Customer confirmations at that time', 'JSON object'), text('validation_goal', 'Validation goal'),
    text('scope', 'Scope'), num('days_cap', 'Limit of person-days'), num('cost_cap', 'Limit of cost'), currency, day('review_on', 'Review on'), text('previous_id', 'Replaces decision'),
    text('rule_version', 'Rule version'), text('last_task_id', 'Last task charged to it'), status(applied)]],
  change_event: ['Change Event', 'Who changed what, when and why.', [organization, deal, text('kind', 'Kind', 'account_owner, deal_owner, stage, forecast, lead_assignment, close'),
    day('occurred_on', 'Occurred on'), day('recorded_on', 'Recorded on'), text('before_value', 'Before'), text('after_value', 'After'), text('operator', 'Changed by'), text('reason', 'Reason'),
    text('basis', 'Records it relied on', 'JSON object'), text('rule_version', 'Rule version'), text('origin', 'Origin', 'live, backfilled'), status(applied)]],
  attribution_correction: ['Attribution Correction', 'Reviewed exception to a calculated customer source. The visits, deals and contracts stay unchanged.', [organization, text('seller', 'Salesperson'),
    text('rule_source', 'Result of the rule'), text('rule_version', 'Rule version'), text('corrected_source', 'Corrected source'), int('corrected_year', 'Corrected year'), text('reason', 'Reason'),
    text('proposed_by', 'Proposed by'), day('proposed_on', 'Proposed on'), text('reviewed_by', 'Reviewed by'), day('reviewed_on', 'Reviewed on'), text('review_note', 'Review note'),
    status('proposed, confirmed, rejected')]],
  // Reference data
  employee: ['Employee or System Account', 'Read from your HR system. System accounts never count as customer contact.', [text('name', 'Name'), text('kind', 'Kind', 'person, system'),
    text('role', 'Role', 'sales, sales_manager, operations'), day('joined_on', 'Joined on'), day('left_on', 'Left on')]],
  source_record: ['Source Record', 'Record in a connected system that describes this opportunity. One opportunity can have several.', [deal, text('source_system', 'System'),
    text('source_kind', 'Kind', 'lead, opportunity'), text('source_key', 'ID in that system')]],
  sales_policy: ['Sales Policy', 'One version of all thresholds. Add a version instead of editing one. The values are examples, not recommendations.', [
    status('active, retired'), day('sample_today', 'Fixed date for the sample', 'Leave empty to use the current date'), int('evidence_valid_days', 'Evidence validity in days'),
    int('dormant_years', 'Years without contact until a customer counts as dormant'), int('name_min_length', 'Shortest name that may match in part'), num('name_min_coverage', 'Share of the longer name that must match', 'Percent'),
    text('name_suffixes', 'Words ignored in company names', 'Comma-separated'), text('invalid_names', 'Entries that are not company names', 'Comma-separated'),
    text('maintenance_words', 'Words that mark maintenance or expansion', 'Comma-separated; used when a contract has no nature'), int('valid_visits', 'Visits that make a new customer valid'),
    int('trend_years', 'Years to compare'), num('lead_band', 'Distance from the average deal rate', 'Percentage points'), text('prompt_currency', 'Currency of the signing threshold'),
    num('prompt_min_signed', 'Prompt below this signed amount'), int('prompt_min_new_customers', 'Prompt below this many valid new customers'), num('prompt_min_deal_share', 'Prompt below this share of new customers with a deal', 'Percent'),
    num('prompt_taken_over_share', 'Prompt from this share of taken-over signings', 'Percent'), num('prompt_lead_share', 'Prompt from this share of new customers from leads', 'Percent'),
    int('prompt_min_leads', 'Leads needed before judging the result'), int('prompt_max_lead_deals', 'Prompt up to this many deals from leads'), int('prompt_min_deals', 'New deals needed before asking for a win'),
    num('prompt_channel_share', 'Prompt from this share of channel visits', 'Percent')]],
};

const links = [
  ['organization', 'is_part_of', 'organization', 'parent_id'], ['organization', 'is_owned_by', 'employee', 'account_owner'], ['contact_person', 'works_for', 'organization', 'organization_id'],
  ['opportunity', 'is_with', 'organization', 'organization_id'], ['opportunity', 'is_pursued_by', 'employee', 'owner'], ['opportunity', 'is_merged_into', 'opportunity', 'merged_into_id'],
  ['stakeholder', 'takes_part_in', 'opportunity', 'opportunity_id'], ['stakeholder', 'is_played_by', 'contact_person', 'contact_id'],
  ['interaction', 'is_with', 'organization', 'organization_id'], ['interaction', 'is_about', 'opportunity', 'opportunity_id'], ['interaction', 'is_held_by', 'employee', 'seller'],
  ['interaction', 'is_attended_by', 'contact_person', 'contact_id'], ['interaction', 'follows', 'interaction', 'follows_id'],
  ['sales_document', 'belongs_to', 'opportunity', 'opportunity_id'], ['sales_document', 'is_confirmed_by', 'contact_person', 'confirmed_by_contact_id'], ['sales_document', 'is_attached_to', 'contract', 'contract_id'],
  ['document_item', 'is_listed_in', 'sales_document', 'document_id'], ['document_item', 'is_judged_by', 'contact_person', 'judge_contact_id'],
  ['quote', 'belongs_to', 'opportunity', 'opportunity_id'], ['contract', 'belongs_to', 'opportunity', 'opportunity_id'], ['contract', 'is_signed_with', 'organization', 'organization_id'],
  ['contract', 'is_based_on', 'quote', 'quote_id'], ['contract', 'is_won_by', 'employee', 'seller'], ['sales_task', 'serves', 'opportunity', 'opportunity_id'], ['sales_task', 'is_allowed_by', 'go_decision', 'decision_id'],
  ['evidence', 'is_about', 'opportunity', 'opportunity_id'], ['evidence', 'comes_from', 'contact_person', 'source_contact_id'], ['evidence', 'was_said_in', 'interaction', 'interaction_id'],
  ['evidence', 'is_documented_in', 'sales_document', 'document_id'], ['evidence', 'replaces', 'evidence', 'supersedes_id'], ['go_decision', 'decides', 'opportunity', 'opportunity_id'],
  ['go_decision', 'replaces', 'go_decision', 'previous_id'], ['change_event', 'changes_deal', 'opportunity', 'opportunity_id'], ['change_event', 'changes_customer', 'organization', 'organization_id'],
  ['attribution_correction', 'is_about', 'organization', 'organization_id'], ['attribution_correction', 'concerns', 'employee', 'seller'], ['source_record', 'describes', 'opportunity', 'opportunity_id'],
];

const columns = fields => [text('id', 'Unique ID', 'Unique object identifier'), ...fields];
// The sample leaves out empty attributes. Fill them in, so that every row has all of them.
export const data = Object.fromEntries(Object.entries(tables).map(([name, [, , fields]]) => [name,
  (records[name] ?? []).map(row => ({ ...Object.fromEntries(columns(fields).map(c => [c.name, null])), ...row }))]));
export const ontomap = {
  datasetDesc: 'Six-step B2B sales sample with MEDDIC evidence. All records are fictional. The sample date is fixed at 2026-12-06 in sales_policy.sample_today.',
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
