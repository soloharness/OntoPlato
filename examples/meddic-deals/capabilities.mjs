// Assembles the Python sources into the definitions that the metric and action APIs accept.
import fs from 'node:fs';

const source = name => fs.readFileSync(new URL(`functions/${name}.py`, import.meta.url), 'utf8');
const files = (main, modules) => [{ path: 'main.py', content: source(main) }, ...['records', ...modules.split(' ')].filter(Boolean).map(name => ({ path: `${name}.py`, content: source(name) }))];
const text = (name, description) => ({ name, type: 'TYPE_STRING', description });
const opportunityId = text('opportunity_id', 'Opportunity ID');
const organizationId = text('organization_id', 'Organization ID');
const reason = text('reason', 'Why');
const year = text('year', 'Year, YYYY');
const version = { rule_version: 'Rule version' };

const metric = (key, modules, title, description, matchQuestions, parameters, columnLabels) => ({
  name: `DEMO | ${title}`, description, origin: 'USER', status: 'PENDING_REVIEW', matchQuestions,
  function: { name: `DEMO | ${title}`, description, operation: 'OPERATION_READ', parameters, files: files(key, modules), returnDef: { columnLabels } },
  publicationAccess: { kind: 'domain' },
});
// approvalMode asks for confirmation in conversations. The server does not enforce it, so every rule is also in the code.
const action = (key, modules, title, description, parameters, target) => ({
  name: `DEMO | ${title}`, description, origin: 'USER', status: 'PENDING_REVIEW', approvalMode: 'human', ...(target && { target }),
  function: { name: `DEMO | ${title}`, description, operation: 'OPERATION_WRITE', parameters, files: files(key, `${modules} changes`.trim()) },
});
const onDeal = { className: 'opportunity', keyParameter: 'opportunity_id' };

export const metrics = {
  gate_review: metric('gate_review', 'gates', 'Gate Review',
    'Shows every check of the six sales steps that one deal has reached: met, lapsed (it was true, but no longer holds) or open, with the basis and the next step.',
    ['What is missing in this deal?', 'What should we do next on this opportunity?', 'Can this deal move to the next stage?'], [opportunityId],
    { step: 'Step', check: 'Check', state: 'State', basis: 'Basis', record_id: 'Record', lasting: 'Stays done once reached', next_step: 'Next step' }),
  forecast_review: metric('forecast_review', 'gates', 'Forecast Review',
    'Puts the forecast by sales next to what the customer has confirmed, for all active deals. Shows overdue and postponed deals and conditions that no longer hold. Not a win probability.',
    ['Which deals are rated too optimistically?', 'Which commits close this month?', 'Which deals need a manager this week?'], [],
    { opportunity_id: 'Opportunity ID', opportunity: 'Opportunity', owner: 'Sales owner', stage: 'Stage', days_in_stage: 'Days in stage', forecast_category: 'Forecast by sales', currency: 'Currency', amount: 'Amount',
      close_on: 'Expected close', due: 'Due', times_postponed: 'Times postponed', checks_met: 'Checks met in this stage', concerns: 'Concerns' }),
  pipeline_summary: metric('pipeline_summary', 'gates', 'Pipeline Summary',
    'Adds up qualified, active deals per currency and forecast category. Leads, unqualified and nurturing deals are listed apart. Never add currencies together.',
    ['How big is the pipeline?', 'How much of the commit has the buyer confirmed?'], [],
    { currency: 'Currency', group: 'Group', deal_count: 'Deals', amount: 'Amount', buyer_confirmed_amount: 'Amount with a buyer-confirmed priority', opportunities: 'Opportunity IDs' }),
  customer_attribution: metric('customer_attribution', 'attribution', 'Customer Attribution',
    'Says for one customer who opened it, in which year, and whether it came from own outreach, a company lead or a handover, with the reason.',
    ['Who opened this customer?', 'Did this customer come from a company lead?'], [organizationId],
    { customer: 'Customer', seller: 'Salesperson', first_contact_on: 'First contact', source: 'Source', opened_year: 'Opened in', reason: 'Reason', lead_trace: 'Trace of a company lead', source_by_rule: 'Source by the rule', correction: 'Confirmed correction', first_signed_on: 'First signing', ...version }),
  signing_review: metric('signing_review', 'attribution', 'Signing Review',
    'Sorts the contracts signed in one year into new business, lead conversion, own customers and taken-over customers.',
    ['How much of this year is new business?', 'Which contracts are first deals?'], [year],
    { contract_id: 'Contract ID', contract: 'Contract', customer: 'Customer', seller: 'Salesperson', signed_on: 'Signed on', currency: 'Currency', amount: 'Amount', signing_group: 'Group', first_deal: 'First deal', contract_kind: 'Kind', kind_basis: 'Kind comes from', customer_source: 'Customer source', opened_year: 'Customer opened in', ...version }),
  expansion_review: metric('expansion_review', 'attribution', 'New Customer Review',
    'Counts new customers per salesperson over several years, up to the same day of each year. Own outreach and company leads are separate.',
    ['Who opened new customers this year?', 'Is new business growing?'], [year],
    { seller: 'Salesperson', year: 'Year', source: 'Source', opened: 'Opened', valid: 'Valid', with_deal: 'With a deal', single_visit: 'Visited only once', open_amount_today: 'Open amount today', ...version }),
  lead_review: metric('lead_review', 'attribution', 'Lead Review',
    'Shows what became of the company leads of one year: visits, deals and contracts after the inquiry, even if nobody linked them.',
    ['What happened to our leads?', 'Who works leads well?'], [year],
    { seller: 'Salesperson', leads: 'Leads', matched: 'With a known customer', with_visit: 'With a visit', with_deal: 'With a deal', contracts: 'Contracts', deal_rate: 'Deal rate (%)', average_rate: 'Average rate (%)', level: 'Compared with the average', ...version }),
  unlinked_leads: metric('unlinked_leads', 'attribution', 'Unlinked Leads',
    'Lists open leads whose company name matches a customer that the same person has worked with since the inquiry. A person has to confirm each match.',
    ['Which leads belong to existing customers?'], [],
    { lead_id: 'Lead', inquiry_unit: 'Company in the inquiry', inquiry_on: 'Inquiry', seller: 'Salesperson', organization_id: 'Organization ID', organization: 'Possible customer', match: 'Match', contact_after: 'First contact after it', counted_as: 'Customer counted as', ...version }),
  sales_prompts: metric('sales_prompts', 'attribution', 'Review Prompts',
    'Lists points worth asking about in a sales review, each with its figures. Prompts for a conversation, not a rating of a person.',
    ['What should I ask in the sales review?'], [year],
    { seller: 'Salesperson', prompt: 'Prompt', figures: 'Figures', ...version }),
};

export const actions = {
  record_evidence: action('record_evidence', 'gates', 'Record Evidence', 'Adds one statement about one topic. Checks follow from the evidence and cannot be set directly. A correction replaces the old record without changing it.',
    [opportunityId, text('topic', 'One topic, such as problem, priority, budget or approval'), text('statement', 'What was said, close to the original wording'), text('source_contact_id', 'Contact who told us; empty for our own estimate'),
      text('origin', 'first_hand, relayed or own_estimate'), text('form', 'oral or written'), text('stance', 'supports or opposes'), text('said_on', 'Date, YYYY-MM-DD'), text('value', 'Number, if one was given; otherwise empty'),
      text('unit', 'Unit of the number'), text('interaction_id', 'Interaction it comes from; optional'), text('document_id', 'Document it comes from; optional'), text('supersedes_id', 'Evidence this corrects; optional')]),
  confirm_customer: action('confirm_customer', '', 'Confirm Customer of a Lead', 'Confirms or rejects that a lead belongs to a customer.',
    [opportunityId, organizationId, text('answer', 'confirmed or rejected'), reason], onDeal),
  assign_deal: action('assign_deal', '', 'Assign Lead or Deal', 'Gives a lead or deal to another salesperson and records the change.', [opportunityId, text('owner', 'Employee ID of the new owner'), reason], onDeal),
  change_account_owner: action('change_account_owner', '', 'Change Account Owner', 'Gives a customer to another salesperson and records the change.',
    [organizationId, text('owner', 'Employee ID of the new owner'), reason], { className: 'organization', keyParameter: 'organization_id' }),
  move_stage: action('move_stage', 'gates', 'Move Stage', 'Accepts a lead, moves a deal one step forward once all checks are met, or moves it back. Leaving Discovery qualifies the deal.',
    [opportunityId, text('to_stage', 'discovery, scope, go_no_go, validate, business_case or negotiate'), reason], onDeal),
  decide_go_no_go: action('decide_go_no_go', 'gates', 'Decide Go or No-Go', 'Records whether we invest, with goal, limits and review date. Go needs the economic buyer to have confirmed all points. Later changes are new decisions.',
    [opportunityId, text('conclusion', 'go or no_go'), reason, text('validation_goal', 'What the validation has to show; for go'), text('scope', 'What is included; for go'), text('days_cap', 'Limit of person-days; for go'),
      text('cost_cap', 'Limit of cost in the currency of the deal; for go'), text('review_on', 'Review date, YYYY-MM-DD; for go')], onDeal),
  request_task: action('request_task', 'gates', 'Request Task', 'Creates internal work that closes one open check. A proof of concept needs a go decision in force, a finished plan and enough remaining budget.',
    [opportunityId, text('kind', 'meeting, demo, poc, proposal or follow_up'), text('check', 'Check to close, as named in the gate review'), text('title', 'What to do'), text('assignee', 'Who does it'),
      text('due_on', 'Due date, YYYY-MM-DD'), text('planned_days', 'Person-days'), text('planned_cost', 'Cost in the currency of the deal')]),
  update_forecast: action('update_forecast', 'gates', 'Update Forecast', 'Changes category, amount and expected close date of a qualified deal and keeps the earlier values.',
    [opportunityId, text('forecast_category', 'commit, upside or downside'), text('amount', 'Amount in the currency of the deal'), text('close_on', 'Expected close date, YYYY-MM-DD'), reason], onDeal),
  close_deal: action('close_deal', 'gates', 'Close Lead or Deal', 'Closes a lead as invalid or merged, or a deal as won, lost or abandoned. Won needs a reviewed and signed contract that matches its quote.',
    [opportunityId, text('outcome', 'invalid or merged for leads; won, lost or abandoned for deals'), reason, text('lost_to', 'Competitor or alternative; optional'), text('merged_into_id', 'Opportunity to merge into; for merged')], onDeal),
  propose_correction: action('propose_correction', 'attribution', 'Propose Attribution Correction', 'Proposes another customer source than the rule found. It has no effect until somebody else confirms it.',
    [organizationId, text('seller', 'Employee ID'), text('corrected_source', 'outbound, company_lead, taken_over_from_leaver, taken_over_from_colleague or existing_customer'), text('corrected_year', 'Year the customer was opened; for outbound and company_lead'), reason]),
  review_correction: action('review_correction', '', 'Review Attribution Correction', 'Confirms or rejects a proposed correction. The person who proposed it and the salesperson concerned cannot review it.',
    [text('correction_id', 'Correction ID'), text('answer', 'confirmed or rejected'), text('note', 'Reason for the answer')]),
};

// Sandbox trials that must pass before publication: one accepted call and one that has to be refused.
// The platform runs them as the signed-in administrator, on a copy of the sample that "sample" may extend.
const evidence = { opportunity_id: 'OPP-3', topic: 'priority', statement: 'Must be solved before summer', source_contact_id: 'CON-5', origin: 'first_hand', form: 'oral', stance: 'supports', said_on: '2026-12-04',
  value: '', unit: '', interaction_id: '', document_id: '', supersedes_id: '' };
const go = { opportunity_id: 'OPP-2', conclusion: 'go', reason: 'The CFO confirmed all points', validation_goal: '8000 parcels per hour', scope: 'One sorting line', days_cap: '8', cost_cap: '2500', review_on: '2027-01-22' };
const poc = { opportunity_id: 'OPP-5', kind: 'poc', check: 'results_known', title: 'Measure the time to the cause', assignee: 'Presales 2', due_on: '2026-12-16', planned_days: '4', planned_cost: '500' };
const correction = { organization_id: 'ORG-13', seller: 'rep.dee', corrected_source: 'outbound', corrected_year: '2026', reason: 'The inquiry only asked for the contact person' };
const proposed = { id: 'correction-trial', organization_id: 'ORG-13', seller: 'rep.dee', rule_source: 'company_lead', rule_version: 'policy-1', corrected_source: 'outbound', corrected_year: 2026, reason: 'Trial', proposed_by: 'rep.dee', proposed_on: '2026-12-05', status: 'proposed' };
export const trials = {
  record_evidence: { accept: evidence, refuse: { ...evidence, source_contact_id: 'CON-1' } },
  confirm_customer: { accept: { opportunity_id: 'OPP-26', organization_id: 'ORG-7', answer: 'confirmed', reason: 'Same company' }, refuse: { opportunity_id: 'OPP-24', organization_id: 'ORG-7', answer: 'confirmed', reason: 'Lead is closed' } },
  assign_deal: { accept: { opportunity_id: 'OPP-23', owner: 'rep.dee', reason: 'Territory' }, refuse: { opportunity_id: 'OPP-23', owner: 'rep.cho', reason: 'No longer works here' } },
  change_account_owner: { accept: { organization_id: 'ORG-7', owner: 'rep.ben', reason: 'New territories' }, refuse: { organization_id: 'ORG-7', owner: 'sys.workflow', reason: 'Not a person' } },
  move_stage: { accept: { opportunity_id: 'OPP-4', to_stage: 'scope', reason: 'All five checks met' }, refuse: { opportunity_id: 'OPP-3', to_stage: 'go_no_go', reason: 'Sales is confident' } },
  decide_go_no_go: { accept: go, refuse: { ...go, opportunity_id: 'OPP-5' } },
  request_task: { accept: poc, refuse: { ...poc, planned_days: '5' } },
  update_forecast: { accept: { opportunity_id: 'OPP-3', forecast_category: 'downside', amount: '320000', close_on: '2027-02-26', reason: 'Buyer not met yet' }, refuse: { opportunity_id: 'OPP-4', forecast_category: 'commit', amount: '90000', close_on: '2027-02-26', reason: 'Not qualified' } },
  close_deal: { accept: { opportunity_id: 'OPP-9', outcome: 'won', reason: 'Contract signed', lost_to: '', merged_into_id: '' }, refuse: { opportunity_id: 'OPP-1', outcome: 'won', reason: 'Nearly signed', lost_to: '', merged_into_id: '' } },
  propose_correction: { accept: correction, refuse: { ...correction, corrected_source: 'company_lead' } },
  review_correction: { accept: { correction_id: 'correction-trial', answer: 'confirmed', note: 'Checked the inquiry' }, refuse: { correction_id: 'correction-unknown', answer: 'confirmed', note: 'Does not exist' }, sample: { attribution_correction: [proposed] } },
};

export const agent = {
  name: 'B2B Sales Assistant', skill: 'meddic-deal-review',
  description: 'Reviews deals along the six sales steps, compares the forecast with what customers confirmed, and explains where customers and signings came from.',
  systemPrompt: 'You are the B2B Sales Assistant. All sample data is fictional, as of 2026-12-06. Use the published functions for every state, count, amount and attribution; never judge a check or a customer source yourself and never state a win probability of your own. Never add amounts in different currencies. You may draft evidence from notes, but record it only after the user confirms source, origin and date. Managers decide go or no-go and review corrections, not you. Review prompts are questions for a conversation; never rate or rank a person. Do not run a write action unless the user asks for it.',
};
