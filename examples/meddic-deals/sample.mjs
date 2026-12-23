// Fictional customers, people, deals and leads. The date of the sample is 2026-12-06. Nothing here describes a real company.
const list = (names, rows) => rows.map(row => Object.fromEntries(names.split(' ').map((name, i) => [name, row[i] ?? null])));
const numbered = (prefix, names, rows) => list(`id ${names}`, rows.map((row, i) => [`${prefix}-${String(i + 1).padStart(2, '0')}`, ...row]));

const employee = list('id name kind role joined_on left_on', [
  ['rep.ana', 'Ana', 'person', 'sales', '2022-03-01'], ['rep.ben', 'Ben', 'person', 'sales', '2024-06-01'], ['rep.dee', 'Dee', 'person', 'sales', '2025-02-01'],
  ['rep.cho', 'Cho', 'person', 'sales', '2019-01-07', '2025-09-30'], ['mgr.eli', 'Eli', 'person', 'sales_manager', '2018-04-02'],
  ['ops.fay', 'Fay', 'person', 'operations', '2020-05-11'], ['sys.workflow', 'Lead workflow', 'system', null, null]]);

const organization = list('id name level parent_id account_owner imported_first_signed_on imported_from', [
  ['ORG-10', 'Alder Group', 'group'], ['ORG-1', 'Alder Foods Ltd', 'company', 'ORG-10', 'rep.ana'], ['ORG-9', 'Alder Foods Northern Branch', 'company', 'ORG-10', 'rep.ana'],
  ['ORG-11', 'Alder Foods Cold Store', 'department', 'ORG-1'], ['ORG-2', 'Birch Logistics', 'company', null, 'rep.ben'], ['ORG-3', 'Cobalt Pumps', 'company', null, 'rep.ana'],
  ['ORG-4', 'Dune Energy', 'company', null, 'rep.ben'], ['ORG-5', 'Elm Clinics', 'company', null, 'rep.ana', '2018-06-01', 'Contract archive, import 1'],
  ['ORG-6', 'Fern Textiles', 'company', null, 'rep.ben'], ['ORG-7', 'Grove Paper', 'company', null, 'rep.dee'], ['ORG-8', 'Haven Hotels', 'company', null, 'rep.dee'],
  ['ORG-12', 'Iris Marine', 'company', null, 'rep.dee'], ['ORG-13', 'Juniper Labs', 'company', null, 'rep.dee']]);

const contact_person = list('id organization_id name title', [
  ['CON-1', 'ORG-1', 'A. Reed', 'Chief Operating Officer'], ['CON-2', 'ORG-1', 'B. Lane', 'Plant Manager'], ['CON-3', 'ORG-2', 'C. Voss', 'Chief Financial Officer'],
  ['CON-4', 'ORG-2', 'D. Hale', 'Warehouse Director'], ['CON-5', 'ORG-3', 'E. Moor', 'Managing Director'], ['CON-6', 'ORG-3', 'F. Dunn', 'Service Manager'],
  ['CON-7', 'ORG-4', 'G. Pike', 'Grid Director'], ['CON-8', 'ORG-4', 'H. Cole', 'Maintenance Lead'], ['CON-9', 'ORG-6', 'I. Nash', 'Managing Director'],
  ['CON-10', 'ORG-6', 'J. Webb', 'Weaving Manager'], ['CON-11', 'ORG-7', 'K. Snow', 'Mill Engineer'], ['CON-12', 'ORG-8', 'L. Hart', 'Head of Operations'],
  ['CON-13', 'ORG-1', 'M. York', 'Purchasing Manager'], ['CON-14', 'ORG-1', 'N. Todd', 'Legal Counsel']]);

const active = list('id organization_id name source_type stage owner qualified_on forecast_category amount currency close_on created_by created_on last_decision_id', [
  ['OPP-1', 'ORG-1', 'Packing line retrofit', 'own_lead', 'business_case', 'rep.ana', '2026-07-01', 'commit', 240000, 'USD', '2026-12-20', 'rep.ana', '2026-06-01', 'DEC-1'],
  ['OPP-2', 'ORG-2', 'Sorting hub upgrade', 'company_lead', 'go_no_go', 'rep.ben', '2026-09-10', 'upside', 180000, 'USD', '2027-01-29', 'sys.workflow', '2026-07-02'],
  ['OPP-3', 'ORG-3', 'Remote pump monitoring', 'direct', 'scope', 'rep.ana', '2026-10-20', 'commit', 320000, 'USD', '2026-12-23', 'rep.ana', '2026-09-15'],
  ['OPP-4', 'ORG-4', 'Transformer inspection', 'own_lead', 'discovery', 'rep.ben', null, null, 90000, 'EUR', '2027-03-31', 'rep.ben', '2026-09-20'],
  ['OPP-5', 'ORG-6', 'Loom fault analysis', 'direct', 'validate', 'rep.ben', '2026-07-15', 'upside', 150000, 'EUR', '2026-11-28', 'rep.ben', '2026-06-20', 'DEC-2'],
  ['OPP-6', 'ORG-7', 'Pulp quality checks', 'own_lead', 'discovery', 'rep.dee', null, null, 60000, 'USD', '2027-04-30', 'rep.dee', '2026-02-20'],
  ['OPP-9', 'ORG-8', 'Room energy control', 'company_lead', 'negotiate', 'rep.dee', '2026-05-04', 'commit', 45000, 'USD', '2026-12-18', 'sys.workflow', '2026-03-03']]).map(o => ({ ...o, status: 'active' }));
const closed = list('id organization_id name source_type status owner amount currency created_by created_on closed_on close_reason lost_to', [
  ['OPP-7', 'ORG-1', 'Label printers', 'own_lead', 'won', 'rep.ana', 50000, 'USD', 'rep.ana', '2026-03-02', '2026-08-14', 'Signed'],
  ['OPP-8', 'ORG-5', 'Ward monitoring', 'direct', 'won', 'rep.ana', 30000, 'USD', 'rep.ana', '2026-01-12', '2026-03-10', 'Signed'],
  ['OPP-10', 'ORG-3', 'Pump sensors', 'own_lead', 'won', 'rep.cho', 80000, 'USD', 'rep.cho', '2023-01-20', '2023-05-05', 'Signed'],
  ['OPP-11', 'ORG-4', 'Meter readout', 'own_lead', 'lost', 'rep.cho', 40000, 'EUR', 'rep.cho', '2021-04-01', '2021-09-01', 'No budget', 'Doing nothing'],
  ['OPP-12', 'ORG-6', 'Loom sensors', 'own_lead', 'won', 'rep.ben', 40000, 'EUR', 'rep.ben', '2025-06-16', '2025-11-20', 'Signed'],
  ['OPP-13', 'ORG-6', 'Loom sensors for hall 2', 'direct', 'won', 'rep.ben', 20000, 'EUR', 'rep.ben', '2026-04-14', '2026-06-30', 'Signed'],
  ['OPP-14', 'ORG-12', 'Dock lighting', 'direct', 'won', 'rep.dee', 25000, 'USD', 'rep.dee', '2026-05-18', '2026-09-09', 'Signed'],
  ['OPP-15', 'ORG-9', 'Branch label printers', 'own_lead', 'won', 'rep.ana', 15000, 'USD', 'rep.ana', '2026-08-24', '2026-10-15', 'Signed'],
  ['OPP-16', 'ORG-11', 'Cold store labels', 'direct', 'won', 'rep.ana', 10000, 'USD', 'rep.ana', '2026-09-28', '2026-11-10', 'Signed'],
  ['OPP-17', 'ORG-3', 'More pump sensors', 'direct', 'won', 'rep.ana', 70000, 'USD', 'rep.ana', '2026-01-26', '2026-05-20', 'Signed']]).map(o => ({ ...o, stage: 'negotiate' }));
const leads = list('id inquiry_unit inquiry_on first_assignee status name merged_into_id organization_id candidate_status closed_on close_reason', [
  ['OPP-21', 'ALDER FOODS (Dairy Division)', '2026-06-10', 'rep.ana', 'active', 'Asks for a price list', null, null, 'candidate'],
  ['OPP-22', 'Juniper Labs GmbH', '2026-04-22', 'rep.dee', 'active', 'Asks for a demo', null, null, 'candidate'],
  ['OPP-23', 'Kelp Systems', '2026-12-01', null, 'active', 'Asks for a call'],
  ['OPP-24', 'confidential', '2026-05-30', 'rep.dee', 'invalid', 'Asks about jobs', null, null, null, '2026-06-01', 'Not a business inquiry'],
  ['OPP-25', 'Birch Logistics Inc.', '2026-07-20', 'rep.ben', 'merged', 'Asks for a sorting demo', 'OPP-2', 'ORG-2', 'confirmed', '2026-07-21', 'Same need as OPP-2'],
  ['OPP-26', 'Grove Paper', '2026-03-15', 'rep.dee', 'active', 'Asks who the contact is', null, null, 'candidate']])
  .map(o => ({ ...o, source_type: 'company_lead', stage: 'lead', owner: o.first_assignee, created_by: 'sys.workflow', created_on: o.inquiry_on }));
const opportunity = [...active, ...closed, ...leads].map(o => ({ ...o, inquiry_channel: o.source_type === 'company_lead' ? 'website' : null,
  created_via: o.created_by === 'sys.workflow' ? 'import' : 'manual', outreach_kind: o.source_type === 'own_lead' ? 'cold_visit' : null,
  ...{ 'OPP-2': { inquiry_on: '2026-07-02', inquiry_unit: 'Birch Logistics', first_assignee: 'rep.ben', accepted_by: 'rep.ben', accepted_on: '2026-07-06', candidate_status: 'confirmed' },
    'OPP-9': { inquiry_on: '2026-03-03', inquiry_unit: 'Haven Hotels', first_assignee: 'rep.dee', accepted_by: 'rep.dee', accepted_on: '2026-03-05', candidate_status: 'confirmed' } }[o.id] }));

const stakeholder = numbered('STK', 'opportunity_id contact_id purchase_function judgment influence decision_power personal_win valid_from valid_to end_reason', [
  ['OPP-1', 'CON-1', 'economic_buyer', null, 5, 5, 'Output target', '2026-06-01'], ['OPP-1', 'CON-2', 'business_user', 'champion', 4, 2, 'Fewer night calls', '2026-06-01'],
  ['OPP-1', 'CON-13', 'procurement', null, 2, 3, null, '2026-10-01'], ['OPP-1', 'CON-14', 'legal', null, 2, 2, null, '2026-10-01'],
  ['OPP-2', 'CON-3', 'economic_buyer', null, 5, 5, null, '2026-07-10'], ['OPP-2', 'CON-4', 'business_user', 'champion', 4, 2, 'Runs the new hub', '2026-07-10'],
  ['OPP-3', 'CON-5', 'economic_buyer', null, 5, 5, null, '2026-09-15'], ['OPP-3', 'CON-6', 'technical_evaluator', 'champion', 2, 1, null, '2026-09-15'],
  ['OPP-4', 'CON-7', 'economic_buyer', null, 4, 5, null, '2026-09-20'], ['OPP-4', 'CON-8', 'business_user', 'champion_candidate', 3, 1, null, '2026-09-20'],
  ['OPP-5', 'CON-9', 'economic_buyer', null, 5, 5, null, '2026-06-20'], ['OPP-5', 'CON-10', 'technical_evaluator', 'champion', 4, 2, 'Stable shifts', '2026-06-20'],
  ['OPP-6', 'CON-11', 'technical_evaluator', 'coach', 2, 1, null, '2026-02-20'], ['OPP-9', 'CON-12', 'economic_buyer', 'champion', 4, 4, null, '2026-03-05']]);

const interaction = numbered('INT', 'organization_id opportunity_id seller contact_id kind status day counterpart', [
  ['ORG-1', null, 'rep.ana', 'CON-2', 'visit', 'done', '2026-02-10'], ['ORG-1', 'OPP-1', 'rep.ana', 'CON-2', 'workshop', 'done', '2026-06-15'], ['ORG-1', 'OPP-1', 'rep.ana', 'CON-1', 'visit', 'done', '2026-08-18'],
  ['ORG-1', 'OPP-1', 'rep.ana', 'CON-1', 'validation_review', 'done', '2026-11-24'], ['ORG-1', 'OPP-1', 'rep.ana', 'CON-1', 'visit', 'agreed', '2026-12-10'],
  ['ORG-2', 'OPP-2', 'rep.ben', 'CON-4', 'visit', 'done', '2026-07-10'], ['ORG-2', 'OPP-2', 'rep.ben', 'CON-3', 'visit', 'done', '2026-11-30'], ['ORG-2', 'OPP-2', 'rep.ben', 'CON-3', 'validation_review', 'agreed', '2027-01-15'],
  ['ORG-3', 'OPP-10', 'rep.cho', 'CON-6', 'visit', 'done', '2023-01-16'], ['ORG-3', null, 'rep.ana', 'CON-6', 'visit', 'done', '2025-10-08'], ['ORG-3', 'OPP-3', 'rep.ana', 'CON-6', 'visit', 'done', '2026-12-02'],
  ['ORG-4', 'OPP-11', 'rep.cho', 'CON-8', 'visit', 'done', '2021-08-15'], ['ORG-4', null, 'rep.ben', 'CON-8', 'visit', 'done', '2026-09-14'], ['ORG-4', 'OPP-4', 'rep.ben', 'CON-7', 'visit', 'agreed', '2026-12-15'],
  ['ORG-5', null, 'rep.ana', null, 'visit', 'done', '2022-05-03'],
  ['ORG-6', null, 'rep.ana', 'CON-10', 'visit', 'done', '2025-05-12'], ['ORG-6', null, 'rep.ben', 'CON-10', 'visit', 'done', '2025-05-12'], ['ORG-6', 'OPP-5', 'rep.ben', 'CON-9', 'visit', 'done', '2026-08-20'],
  ['ORG-6', 'OPP-5', 'rep.ben', 'CON-9', 'validation_review', 'agreed', '2026-12-17'],
  ['ORG-7', null, 'rep.dee', 'CON-11', 'visit', 'done', '2026-02-02'], ['ORG-7', 'OPP-6', 'rep.dee', 'CON-11', 'call', 'done', '2026-03-20'], ['ORG-8', 'OPP-9', 'rep.dee', 'CON-12', 'visit', 'done', '2026-03-10'],
  ['ORG-12', null, 'rep.ana', null, 'visit', 'done', '2024-02-01'], ['ORG-12', null, 'rep.dee', null, 'visit', 'done', '2026-04-08'], ['ORG-13', null, 'rep.dee', null, 'visit', 'done', '2026-05-04'],
  ['ORG-9', null, 'rep.ana', null, 'visit', 'done', '2026-08-20'], ['ORG-7', null, 'rep.dee', null, 'visit', 'done', '2026-06-09', 'channel'], ['ORG-12', null, 'rep.ana', null, 'visit', 'done', '2025-06-11']])
  .map(({ day, ...i }) => ({ ...i, counterpart: i.counterpart ?? 'customer', planned_on: day, held_on: i.status === 'done' ? day : null }));

// Deal, contact, date, topics, statement, exceptions. Without exceptions: first-hand, oral, in favour.
const says = (opportunity_id, source_contact_id, said_on, topics, statement, more = {}) => topics.split(' ').map(topic =>
  ({ opportunity_id, source_contact_id, said_on, topic, statement, origin: 'first_hand', form: 'oral', stance: 'supports', ...more }));
const written = { form: 'written' };
const buyerTopics = 'problem priority benefit validation_plan decision_steps budget criteria';
const dimensions = { problem: 'identified_pain', consequence: 'identified_pain', status_quo: 'identified_pain', priority: 'economic_buyer', investment: 'economic_buyer',
  benefit: 'metrics', target: 'metrics', criteria: 'decision_criteria', validation_plan: 'decision_criteria', decision_steps: 'decision_process', budget: 'decision_process', timing: 'decision_process',
  co_created_case: 'champion', introduced_buyer: 'champion', procurement: 'paper_process', legal: 'paper_process', approval: 'paper_process', alternatives: 'competition' };
const evidence = [
  says('OPP-1', 'CON-2', '2026-06-15', 'status_quo', 'Crews restart the line by hand'),
  says('OPP-1', 'CON-2', '2026-10-05', 'problem', 'Fourteen unplanned stops a month', { value: 14, unit: 'stops per month' }), says('OPP-1', 'CON-2', '2026-10-05', 'consequence', 'Whole shifts are lost'),
  says('OPP-1', 'CON-2', '2026-07-20', 'co_created_case introduced_buyer', 'Wrote the first case with us and brought in the COO'), says('OPP-1', 'CON-2', '2026-07-22', 'benefit timing budget', 'Mail with benefit, date and budget', written),
  says('OPP-1', 'CON-1', '2026-11-24', buyerTopics, 'Went through the case point by point in the review'), says('OPP-1', 'CON-1', '2026-12-01', 'investment priority', 'Approves the investment for this quarter'),
  says('OPP-1', 'CON-13', '2026-11-12', 'procurement approval', 'Explained order steps and signatures'), says('OPP-1', 'CON-14', '2026-11-13', 'legal', 'Accepts our standard terms with one change'),
  says('OPP-2', 'CON-4', '2026-10-12', 'problem', 'Late parcels trigger penalties', { value: 60000, unit: 'USD per quarter' }), says('OPP-2', 'CON-4', '2026-10-12', 'consequence status_quo criteria', 'Sorts by hand after 6 pm; needs the current conveyor to stay'),
  says('OPP-2', 'CON-4', '2026-10-19', 'co_created_case', 'Drafted the case with us'), says('OPP-2', 'CON-4', '2026-10-20', 'benefit timing budget', 'Mail with benefit, date and budget', written),
  says('OPP-2', 'CON-3', '2026-11-30', buyerTopics, 'Confirmed each point in the meeting'),
  says('OPP-3', 'CON-6', '2026-10-14', 'problem', 'Pumps fail without warning', { value: 5, unit: 'failures per quarter' }), says('OPP-3', 'CON-6', '2026-10-14', 'consequence status_quo', 'Drives out after each failure'),
  says('OPP-3', 'CON-6', '2026-12-02', 'priority budget', 'Says the managing director has already agreed', { origin: 'relayed' }), says('OPP-3', null, '2026-12-02', 'timing', 'We expect a decision before the holidays', { origin: 'own_estimate' }),
  says('OPP-4', 'CON-8', '2026-11-18', 'problem', 'Three outages a year', { value: 3, unit: 'outages per year' }), says('OPP-4', 'CON-8', '2026-11-18', 'consequence status_quo', 'Walks the route once a month'),
  says('OPP-5', 'CON-10', '2026-07-08', 'problem', 'Looms stop without a cause', { value: 9, unit: 'stops per week' }), says('OPP-5', 'CON-10', '2026-07-08', 'consequence status_quo criteria', 'Operators guess the reason'),
  says('OPP-5', 'CON-10', '2026-07-28', 'co_created_case', 'Drafted the case with us'), says('OPP-5', 'CON-10', '2026-07-29', 'benefit timing budget', 'Mail with benefit, date and budget', written),
  says('OPP-5', 'CON-9', '2026-08-20', buyerTopics, 'Confirmed each point in the meeting'), says('OPP-5', 'CON-9', '2026-11-25', 'priority', 'Other projects come first until spring', { stance: 'opposes' }),
  says('OPP-6', 'CON-11', '2026-02-20', 'problem', 'Quality varies, extent unknown'),
  says('OPP-9', 'CON-12', '2026-11-20', 'priority approval introduced_buyer', 'Signs alone'),
].flat().map((e, i) => ({ id: `EVI-${String(i + 1).padStart(2, '0')}`, dimension: dimensions[e.topic], recorded_on: e.said_on, checked_on: e.said_on, checked_by: opportunity.find(o => o.id === e.opportunity_id).owner,
  organization_id: opportunity.find(o => o.id === e.opportunity_id).organization_id, ...e }));

const sales_document = list('id opportunity_id kind version status co_author_contact_id confirmed_by_contact_id confirmed_on', [
  ['DOC-1', 'OPP-1', 'initial_business_case', 1, 'sent', 'CON-2'], ['DOC-2', 'OPP-1', 'validation_plan', 1, 'approved'], ['DOC-3', 'OPP-1', 'validation_confirmation', 1, 'signed', null, 'CON-2', '2026-11-24'],
  ['DOC-4', 'OPP-1', 'final_business_case', 1, 'sent', 'CON-2', 'CON-1', '2026-11-28'], ['DOC-5', 'OPP-1', 'negotiation_plan', 1, 'approved'], ['DOC-6', 'OPP-2', 'initial_business_case', 1, 'sent', 'CON-4'],
  ['DOC-7', 'OPP-3', 'initial_business_case', 1, 'draft', 'CON-6'], ['DOC-8', 'OPP-5', 'initial_business_case', 1, 'sent', 'CON-10'], ['DOC-9', 'OPP-5', 'validation_plan', 1, 'void'], ['DOC-10', 'OPP-5', 'validation_plan', 2, 'approved'],
  ['DOC-11', 'OPP-9', 'statement_of_work', 1, 'approved']]);
const document_item = numbered('ITEM', 'opportunity_id document_id item_no kind description baseline target method judge_contact_id result judged_on', [
  ['OPP-1', 'DOC-2', 1, 'success_criterion', 'Unplanned stops', '14 per month', '4 per month', 'Line log', 'CON-2', 'met', '2026-11-20'], ['OPP-1', 'DOC-2', 2, 'our_commitment', 'Two engineers on site'], ['OPP-1', 'DOC-2', 3, 'customer_commitment', 'Line free on two weekends'],
  ['OPP-5', 'DOC-10', 1, 'success_criterion', 'Stops explained', '0 %', '80 %', 'Sample of 50 stops', 'CON-10', 'met', '2026-11-18'], ['OPP-5', 'DOC-10', 2, 'success_criterion', 'Time to the cause', '3 h', '20 min', 'Shift log', 'CON-10', 'undecided'],
  ['OPP-5', 'DOC-10', 3, 'our_commitment', 'Fault model for 12 looms'], ['OPP-5', 'DOC-10', 4, 'customer_commitment', 'Export of the shift log']]);

const quote = list('id opportunity_id version kind status amount currency sent_on valid_until', [
  ['QUO-1', 'OPP-9', 1, 'formal', 'expired', 48000, 'USD', '2026-10-01', '2026-10-31'], ['QUO-2', 'OPP-9', 2, 'formal', 'accepted', 45000, 'USD', '2026-11-16', '2026-12-31'], ['QUO-3', 'OPP-1', 1, 'budget', 'sent', 250000, 'USD', '2026-08-18', '2026-12-31']]);
const contract = list('id organization_id opportunity_id seller name nature signed_on amount currency quote_id', [
  ['CTR-1', 'ORG-1', 'OPP-7', 'rep.ana', 'Label printers', 'new_project', '2026-08-14', 50000, 'USD'], ['CTR-2', 'ORG-5', 'OPP-8', 'rep.ana', 'Ward monitoring maintenance', null, '2026-03-10', 30000, 'USD'],
  ['CTR-3', 'ORG-8', 'OPP-9', 'rep.dee', 'Room energy control', 'new_project', '2026-12-04', 45000, 'USD', 'QUO-2'], ['CTR-4', 'ORG-3', 'OPP-10', 'rep.cho', 'Pump sensors', 'new_project', '2023-05-05', 80000, 'USD'],
  ['CTR-5', 'ORG-3', 'OPP-17', 'rep.ana', 'Pump sensor operations service', null, '2026-05-20', 70000, 'USD'], ['CTR-6', 'ORG-6', 'OPP-12', 'rep.ben', 'Loom sensors', 'new_project', '2025-11-20', 40000, 'EUR'],
  ['CTR-7', 'ORG-6', 'OPP-13', 'rep.ben', 'Loom sensors for hall 2', 'maintenance_expansion', '2026-06-30', 20000, 'EUR'], ['CTR-8', 'ORG-12', 'OPP-14', 'rep.dee', 'Dock lighting', 'new_project', '2026-09-09', 25000, 'USD'],
  ['CTR-9', 'ORG-9', 'OPP-15', 'rep.ana', 'Branch label printers', 'new_project', '2026-10-15', 15000, 'USD'], ['CTR-10', 'ORG-11', 'OPP-16', 'rep.ana', 'Cold store labels', 'new_project', '2026-11-10', 10000, 'USD']])
  .map(c => ({ ...c, form: 'main', review_status: 'approved', status: 'signed' }));

const go_decision = list('id opportunity_id conclusion reason decided_by decided_on validation_goal scope days_cap cost_cap currency review_on last_task_id', [
  ['DEC-1', 'OPP-1', 'go', 'The COO confirmed all seven points', 'mgr.eli', '2026-08-21', 'Four stops a month or fewer', 'One packing line', 12, 5000, 'USD', '2026-12-31', 'TASK-1'],
  ['DEC-2', 'OPP-5', 'go', 'The managing director confirmed all seven points', 'mgr.eli', '2026-08-24', 'Explain 80 % of the stops', 'Twelve looms', 10, 3000, 'EUR', '2026-12-20', 'TASK-2']])
  .map(d => ({ ...d, rule_version: 'policy-1', status: 'effective' }));
const sales_task = list('id opportunity_id decision_id kind check_key title requested_by assignee due_on planned_days planned_cost actual_days actual_cost result status', [
  ['TASK-1', 'OPP-1', 'DEC-1', 'poc', 'results_known', 'Trial on line 3', 'rep.ana', 'Presales 1', '2026-11-20', 10, 4000, 11, 4200, 'Four stops in four weeks', 'done'],
  ['TASK-2', 'OPP-5', 'DEC-2', 'poc', 'plan_ready', 'Connect the shift log', 'rep.ben', 'Presales 2', '2026-11-10', 5, 1000, 6, 1200, 'Connected', 'done']]);

const forecast = (forecast_category, amount, close_on) => JSON.stringify({ forecast_category, amount, close_on });
const change_event = numbered('EVT', 'kind opportunity_id organization_id occurred_on before_value after_value operator reason origin', [
  ['account_owner', null, 'ORG-3', '2025-09-15', 'rep.cho', 'rep.ana', 'mgr.eli', 'Cho leaves the company', 'backfilled'], ['account_owner', null, 'ORG-12', '2026-04-01', 'rep.ana', 'rep.dee', 'mgr.eli', 'New territories'],
  ['stage', 'OPP-1', null, '2026-11-26', 'validate', 'business_case', 'rep.ana', 'Trial confirmed'], ['stage', 'OPP-2', null, '2026-11-16', 'scope', 'go_no_go', 'rep.ben', 'Meeting with the CFO agreed'],
  ['stage', 'OPP-3', null, '2026-10-20', 'discovery', 'scope', 'rep.ana', 'Problem and next step clear'], ['stage', 'OPP-5', null, '2026-08-24', 'go_no_go', 'validate', 'rep.ben', 'Go decided'],
  ['forecast', 'OPP-3', null, '2026-10-30', forecast('upside', 320000, '2026-11-13'), forecast('commit', 320000, '2026-11-30'), 'rep.ana', 'Contact is confident'],
  ['forecast', 'OPP-3', null, '2026-11-27', forecast('commit', 320000, '2026-11-30'), forecast('commit', 320000, '2026-12-23'), 'rep.ana', 'Contact asked for more time'],
  ['lead_assignment', 'OPP-22', null, '2026-04-22', null, 'rep.dee', 'ops.fay', 'Territory'], ['close', 'OPP-25', null, '2026-07-21', 'active', 'merged', 'rep.ben', 'Same need as OPP-2']])
  .map(e => ({ ...e, origin: e.origin ?? 'live', recorded_on: e.occurred_on, rule_version: 'policy-1', status: 'effective' }));

export const records = {
  organization, contact_person, opportunity, stakeholder, interaction, sales_document, document_item, quote, contract, sales_task, evidence, go_decision, change_event, employee,
  source_record: numbered('SRC', 'opportunity_id source_system source_kind source_key', [['OPP-2', 'crm', 'lead', 'L-1001'], ['OPP-2', 'crm', 'opportunity', 'O-2001'], ['OPP-25', 'crm', 'lead', 'L-1002'], ['OPP-9', 'crm', 'lead', 'L-1003']]),
  sales_policy: [{ id: 'policy-1', status: 'active', sample_today: '2026-12-06', evidence_valid_days: 90, dormant_years: 2, name_min_length: 6, name_min_coverage: 75,
    name_suffixes: 'ltd, limited, inc, corp, corporation, co, company, gmbh, group, 有限责任公司, 股份有限公司, 有限公司, 集团, 分公司', invalid_names: 'none, n/a, na, individual, private, confidential, unknown, 无, 个人, 保密',
    maintenance_words: 'maintenance, expansion, renewal, 维保, 扩容, 续保', valid_visits: 2, trend_years: 3, lead_band: 10, prompt_currency: 'USD', prompt_min_signed: 100000, prompt_min_new_customers: 2, prompt_min_deal_share: 25,
    prompt_taken_over_share: 80, prompt_lead_share: 40, prompt_min_leads: 3, prompt_max_lead_deals: 1, prompt_min_deals: 3, prompt_channel_share: 60 }],
};

// Worked out by hand from the records above, so that tests and installation do not trust the code under test.
// M met, L lapsed, O open. One letter per check, in the order of functions/gates.py, one group per step reached.
export const expectedGates = {
  'OPP-1': 'MMMMM MMMMMM MMMMMMMMM MMMMM MMMMM',
  'OPP-2': 'MMMMM MMMMMM MMMMMMMMO',
  'OPP-3': 'MMMMO OOOOOO',
  'OPP-4': 'MMMMM',
  'OPP-5': 'MLLMM MMMMLM LLLLLLLMM MMOOO',
  'OPP-6': 'OOOOO',
  'OPP-9': 'OOOOO OOOOOM OMOOOOOOO OOOOM OOOOO MMMMMO',
};
export const expectedPipeline = {
  'EUR not qualified': 'OPP-4', 'EUR pipeline: upside': 'OPP-5', 'USD not qualified': 'OPP-6', 'USD pipeline: commit': 'OPP-1, OPP-3, OPP-9', 'USD pipeline: upside': 'OPP-2',
  'no amount lead': 'OPP-21, OPP-22, OPP-23, OPP-26',
};
export const expectedSignings = {
  'CTR-1': 'new_business yes', 'CTR-2': 'taken_over no', 'CTR-3': 'lead_conversion yes', 'CTR-5': 'taken_over no', 'CTR-7': 'own_customer no',
  'CTR-8': 'taken_over yes', 'CTR-9': 'new_business yes', 'CTR-10': 'own_customer no',
};
export const expectedSources = {
  'ORG-1': 'rep.ana outbound 2026', 'ORG-2': 'rep.ben company_lead 2026', 'ORG-3': 'rep.cho outbound 2023, rep.ana taken_over_from_leaver', 'ORG-4': 'rep.cho outbound 2021, rep.ben outbound 2026',
  'ORG-5': 'rep.ana existing_customer', 'ORG-6': 'rep.ana existing_customer, rep.ben outbound 2025', 'ORG-7': 'rep.dee outbound 2026', 'ORG-8': 'rep.dee company_lead 2026',
  'ORG-9': 'rep.ana outbound 2026', 'ORG-11': 'rep.ana outbound 2026', 'ORG-12': 'rep.ana outbound 2024, rep.dee taken_over_from_colleague', 'ORG-13': 'rep.dee company_lead 2026',
};
