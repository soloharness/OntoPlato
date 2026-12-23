// Assembles the Python sources into the definitions that the metric and action APIs accept.
import fs from 'node:fs';

const source = name => fs.readFileSync(new URL(`functions/${name}.py`, import.meta.url), 'utf8');
const files = (main, modules) => [{ path: 'main.py', content: source(main) }, ...['records', ...modules.split(' ')].filter(Boolean).map(name => ({ path: `${name}.py`, content: source(name) }))];
const text = (name, description) => ({ name, type: 'TYPE_STRING', description });
const claimId = text('claim_id', 'Claim ID');
const reason = text('reason', 'Why');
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

export const metrics = {
  claim_triage: metric('claim_triage', 'network triage', 'Claim Triage',
    'Suggests a route for each open claim, with every reason and the last day for a decision. It never decides and never declines.',
    ['Which claims can we pay right away?', 'Why does this claim need a closer look?', 'Which decisions are due?'], [text('claim_id', 'Claim ID; empty for all open claims')],
    { claim_id: 'Claim', amount: 'Amount', currency: 'Currency', provider: 'Provider', suggested_route: 'Suggested route', reason_codes: 'Reason codes', explanation: 'Explanation', linked_claims: 'Linked claims',
      current_route: 'Current route', decide_by: 'Decide by', days_left: 'Days left', handler: 'Handler', ...version }),
  linked_claims: metric('linked_claims', 'network', 'Linked Claims',
    'Starts at one claim and lists every claim it is connected to, with the phone or payee account that forms each step.',
    ['What is this claim connected to?', 'How are these claims linked?'], [claimId],
    { claim_id: 'Claim', steps_away: 'Steps away', reached_from: 'Reached from', shared_contact: 'Shared contact', policyholder: 'Policyholder', provider: 'Provider', loss_on: 'Day of the loss', amount: 'Amount', currency: 'Currency',
      status: 'Status', route: 'Route', suspicious_group: 'Large enough to look into', ...version }),
  linked_groups: metric('linked_groups', 'network triage', 'Linked Groups',
    'Lists groups of claims from several policyholders that share contacts, with amounts, providers and the claims nobody has investigated yet.',
    ['Are there groups of claims that belong together?', 'Which small claims should we look at together?'], [],
    { group: 'Group', claims: 'Claims', claim_ids: 'Claim IDs', policyholders: 'Policyholders', shared_contacts: 'Shared contacts', providers: 'Providers', claimed: 'Claimed', already_paid: 'Already paid',
      waiting_for_investigation: 'Not investigated yet', ...version }),
  triage_review: metric('triage_review', 'network triage', 'Triage Review',
    'Shows how many investigations confirmed the suspicion, for each reason, and which fast-track claims now belong to a linked group.',
    ['Do we investigate the right claims?', 'Which rule sends us in the wrong direction?'], [],
    { topic: 'Topic', group: 'Group', claims: 'Claims', confirmed: 'Confirmed', unfounded: 'Unfounded', still_open: 'Still open', confirmed_rate: 'Confirmed (%)', claim_ids: 'Claim IDs', ...version }),
};

const onClaim = { className: 'claim', keyParameter: 'claim_id' };
export const actions = {
  route_claim: action('route_claim', 'network triage', 'Route Claim', 'Puts an open claim on the fast track or into manual review. The fast track is refused as long as the rules give any reason against it.',
    [claimId, text('route', 'fast_track or manual_review'), reason], onClaim),
  open_investigation: action('open_investigation', 'network triage', 'Open Investigation', 'Puts one claim, or its whole linked group, under investigation, with a question and an investigator.',
    [claimId, text('scope', 'claim or group'), text('question', 'Question the investigation has to answer'), text('investigator', 'Employee ID of the investigator')], onClaim),
  close_investigation: action('close_investigation', '', 'Close Investigation', 'Records outcome and findings. All claims go back to manual review; nothing is paid or declined.',
    [text('investigation_id', 'Investigation ID'), text('outcome', 'confirmed, unfounded or inconclusive'), text('findings', 'What was found'),
      text('cleared_claim_ids', 'Claims that turned out to be fine although the suspicion was confirmed for the others, separated by commas; optional')]),
  review_contact: action('review_contact', '', 'Review Shared Contact', 'Records what a shared phone or account is. An ordinary one, such as the office of a broker, no longer links claims until the date given.',
    [text('contact_point_id', 'Contact point ID'), text('conclusion', 'ordinary or watch'), reason, text('valid_until', 'Last day, YYYY-MM-DD; for ordinary')], { className: 'contact_point', keyParameter: 'contact_point_id' }),
  propose_decline: action('propose_decline', '', 'Propose Decline', 'Proposes to decline a claim, with the clause, the facts and the explanation for the customer. It has no effect until a second person confirms it.',
    [claimId, text('clause_id', 'Policy clause ID'), text('facts', 'Facts that meet the clause'), text('customer_note', 'Explanation for the customer')], onClaim),
  decide_decline: action('decide_decline', '', 'Decide Decline', 'Confirms or rejects a proposed decline. Neither the handler nor the person who proposed it can confirm. It does not contact the customer.',
    [text('proposal_id', 'Decline proposal ID'), text('answer', 'confirmed or rejected'), text('note', 'Reason for the decision')]),
};

// Sandbox trials that must pass before publication: one accepted call and one that has to be refused.
const group = { claim_id: 'CLM-04', scope: 'group', question: 'Do these customers know each other?', investigator: 'inv.kim' };
const ordinary = { contact_point_id: 'CPT-8', conclusion: 'ordinary', reason: 'Hotline of a towing service', valid_until: '2027-06-30' };
const decline = { claim_id: 'CLM-22', clause_id: 'CLS-2', facts: 'Reported seven weeks after the loss with another date', customer_note: 'The date you gave us does not match the repair.' };
export const trials = {
  route_claim: { accept: { claim_id: 'CLM-07', route: 'fast_track', reason: 'Small and documented' }, refuse: { claim_id: 'CLM-06', route: 'fast_track', reason: 'Only 910 euros' } },
  open_investigation: { accept: group, refuse: { ...group, investigator: 'inv.lou' } },
  close_investigation: { accept: { investigation_id: 'INV-2', outcome: 'inconclusive', findings: 'The metadata may come from another device', cleared_claim_ids: '' }, refuse: { investigation_id: 'INV-1', outcome: 'confirmed', findings: 'Already closed', cleared_claim_ids: '' } },
  review_contact: { accept: ordinary, refuse: { ...ordinary, valid_until: '2030-01-01' } },
  propose_decline: { accept: decline, refuse: { ...decline, clause_id: 'CLS-3' } },
  decide_decline: { accept: { proposal_id: 'DCL-1', answer: 'confirmed', note: 'Dates checked against the policy' }, refuse: { proposal_id: 'DCL-9', answer: 'confirmed', note: 'Does not exist' } },
};

export const agent = {
  name: 'Claims Triage Assistant', skill: 'claims-triage',
  description: 'Explains the suggested route of motor claims, shows how claims are connected, and prepares investigations and decline proposals for people to decide.',
  systemPrompt: 'You are the Claims Triage Assistant. All sample data is fictional, as of 2026-12-15. Use the published functions for every route, reason, link and amount; never estimate a fraud probability. A link between claims is a reason to look, not proof. Never tell a customer or a colleague that somebody committed fraud. You may draft questions, facts and explanations, but only a person routes, investigates or declines a claim, and only after confirming the action.',
};
