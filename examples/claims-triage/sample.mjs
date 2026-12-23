// Fictional customers, claims and contacts. The date of the sample is 2026-12-15. Nothing here describes a real person, company or insurer.
const list = (names, rows) => rows.map(row => Object.fromEntries(names.split(' ').map((name, i) => [name, row[i] ?? null])));

const employee = list('id name role left_on', [
  ['han.ida', 'Ida', 'handler'], ['han.jon', 'Jon', 'handler'], ['inv.kim', 'Kim', 'investigator'], ['inv.lou', 'Lou', 'investigator', '2026-08-31'], ['mgr.mia', 'Mia', 'claims_manager']]);
const service_provider = list('id name kind', [
  ['PRV-1', 'Quickfix Body Shop', 'garage'], ['PRV-2', 'Harbor Garage', 'garage'], ['PRV-3', 'Northside Motors', 'garage'], ['PRV-4', 'Clearview Glass', 'glass']]);

// One policyholder per row: party, policy, and the first and last day of cover if they differ from the usual year.
const holders = [
  ['01', 'A. Alder'], ['02', 'B. Birch'], ['03', 'C. Cedar'], ['04', 'D. Dogwood'], ['05', 'E. Elm'], ['06', 'F. Fir'], ['07', 'G. Ginkgo'], ['08', 'H. Hazel'], ['09', 'I. Ivy'],
  ['10', 'J. Juniper'], ['11', 'K. Juniper'], ['12', 'Tideway Couriers', 'company'], ['13', 'L. Larch', 'person', '2026-12-01', '2027-11-30'], ['14', 'M. Maple'], ['15', 'N. Nutmeg', 'person', '2025-11-01', '2026-10-31'],
  ['16', 'O. Oak'], ['17', 'P. Pine'], ['18', 'Q. Quince'], ['19', 'R. Rowan'], ['20', 'S. Spruce'], ['21', 'T. Teak'], ['22', 'U. Umber'], ['23', 'V. Vine', 'person', '2026-11-20', '2027-11-19'], ['24', 'W. Willow']];
const party = holders.map(([n, name, kind = 'person']) => ({ id: `PTY-${n}`, name, kind }));
const insurance_policy = holders.map(([n, , , start_on = '2026-01-01', end_on = '2026-12-31']) => ({ id: `POL-${n}`, policyholder_id: `PTY-${n}`, product: 'motor', start_on, end_on }));

const contact_point = list('id kind label last_review_id', [
  ['CPT-1', 'phone', '…417'], ['CPT-2', 'phone', '…902'], ['CPT-3', 'phone', '…355'], ['CPT-4', 'payee account', '…7731'],
  ['CPT-5', 'phone', '…100 (broker)', 'REV-1'], ['CPT-6', 'phone', '…268'], ['CPT-7', 'phone', '…640 (fleet)'], ['CPT-8', 'phone', '…888'], ['CPT-9', 'phone', '…513']])
  .map(point => ({ ...point, match_key: `hash-of-${point.id}` }));
const contact_review = list('id contact_point_id conclusion reason valid_until reviewed_by reviewed_on status', [
  ['REV-1', 'CPT-5', 'ordinary', 'Office phone of a broker who reports for customers', '2027-03-31', 'mgr.mia', '2026-10-02', 'effective']]);

// Each claim: number, holder, provider, loss, reported, amount, contacts; then whatever differs from an open, undecided collision with checked documents.
const checked = ['photo', 'repair_estimate'];
const claims = [
  // Six small claims of six customers. Each one looks fine alone; three phones and one account connect them.
  ['01', '01', 1, '2026-09-02', '2026-09-03', 880, [1], { route: 'fast_track', status: 'paid', last_decision_id: 'DEC-01' }],
  ['02', '02', 1, '2026-10-11', '2026-10-12', 760, [1]], ['03', '03', 1, '2026-11-05', '2026-11-06', 820, [1, 2]], ['04', '04', 1, '2026-11-19', '2026-11-20', 960, [2, 4]],
  ['05', '05', 1, '2026-11-28', '2026-11-30', 790, [3, 4]], ['06', '06', 1, '2026-12-08', '2026-12-09', 910, [3], { handler: 'han.jon' }],
  // Reported by one broker, whose phone has been reviewed.
  ['07', '07', 2, '2026-12-01', '2026-12-02', 1450, [5]], ['08', '08', 3, '2026-12-03', '2026-12-04', 5200, [5]], ['09', '09', 4, '2026-12-07', '2026-12-08', 420, [5], { loss_type: 'glass', documents: ['photo'] }],
  // A couple who share a phone. On one photo the damage does not fit the description.
  ['10', '10', 2, '2026-11-24', '2026-11-25', 640, [6]], ['11', '11', 3, '2026-12-02', '2026-12-03', 1980, [6], { contradicts: 'Damage at the rear, although the claim describes a frontal collision (picture 2)' }],
  // One company with many vehicles.
  ['12', '12', 3, '2026-11-30', '2026-12-01', 1100, [7]], ['13', '12', 3, '2026-12-05', '2026-12-06', 1300, [7], { documents: ['photo'] }], ['14', '12', 2, '2026-12-09', '2026-12-10', 900, [7], { unchecked: true }],
  // One signal or none each, apart from the last one, which has two.
  ['16', '14', 2, '2026-12-04', '2026-12-05', 1700, [8]], ['17', '14', 2, '2026-05-10', '2026-05-11', 1500, [], { route: 'fast_track', status: 'paid' }], ['18', '14', 3, '2026-02-14', '2026-02-15', 2100, [], { route: 'manual_review', status: 'paid' }],
  ['19', '15', 3, '2026-11-14', '2026-11-16', 2400, [8], { route: 'manual_review', last_decline_id: 'DCL-1' }], ['20', '16', 2, '2026-12-01', '2026-12-01', 2900, [8], { injury: 'yes' }],
  ['21', '17', 2, '2026-12-06', '2026-12-07', 1200, [8], { currency: 'USD' }], ['22', '18', 3, '2026-10-20', '2026-12-10', 1350, [8]], ['23', '19', 2, '2026-12-10', '2026-12-11', 500, [8]],
  ['15', '13', 3, '2026-12-06', '2026-12-07', 2700, [], { contradicts: 'Estimate lists a part that this model does not have (line 4)' }],
  // Neighbours who used one phone. The investigation found nothing.
  ['24', '20', 2, '2026-11-02', '2026-11-03', 1250, [9], { route: 'manual_review', investigation_id: 'INV-1', investigation_outcome: 'unfounded', last_decision_id: 'DEC-02' }],
  ['25', '21', 3, '2026-11-02', '2026-11-04', 1400, [9], { route: 'fast_track', status: 'paid', investigation_id: 'INV-1', investigation_outcome: 'unfounded' }],
  ['26', '22', 3, '2026-11-02', '2026-11-04', 3600, [9], { route: 'manual_review', status: 'paid', investigation_id: 'INV-1', investigation_outcome: 'unfounded' }],
  // One investigation is running, one confirmed the suspicion.
  ['27', '23', 3, '2026-11-27', '2026-11-29', 2850, [], { route: 'investigation', investigation_id: 'INV-2', last_decision_id: 'DEC-03', contradicts: 'Photo was taken before the policy started (metadata of picture 1)' }],
  ['28', '24', 2, '2026-08-10', '2026-08-12', 2950, [], { route: 'manual_review', status: 'declined', investigation_id: 'INV-3', investigation_outcome: 'confirmed', last_decision_id: 'DEC-04' }],
];
const describes = ['documents', 'contradicts', 'unchecked'];
const claim = claims.map(([n, holder, provider, loss_on, reported_on, amount, , other = {}]) => ({
  id: `CLM-${n}`, policy_id: `POL-${holder}`, provider_id: `PRV-${provider}`, handler: 'han.ida', loss_type: 'collision', loss_on, reported_on, amount, currency: 'EUR', injury: 'no', route: 'undecided', status: 'open',
  ...Object.fromEntries(Object.entries(other).filter(([name]) => !describes.includes(name))) }));
const claim_contact = claims.flatMap(([n, , , , recorded_on, , points]) => points.map(p => ({
  id: `CCT-${n}-${p}`, claim_id: `CLM-${n}`, contact_point_id: `CPT-${p}`, role: p === 4 ? 'payee' : 'reported_from', recorded_on })));
const claim_document = claims.flatMap(([n, , , , , , , { documents = checked, contradicts, unchecked } = {}]) => documents.map(kind => {
  const wrong = contradicts && kind === (contradicts.startsWith('Estimate') ? 'repair_estimate' : 'photo');
  return { id: `DOC-${n}-${kind}`, claim_id: `CLM-${n}`, kind, result: wrong ? 'inconsistent' : 'consistent', finding: wrong ? contradicts : null, read_by: 'assistant', checked_by: unchecked ? null : 'han.ida' };
}));

const investigation = list('id question investigator reason_codes opened_by opened_on status outcome findings closed_by closed_on closing_id', [
  ['INV-1', 'Why do three customers report from the same phone?', 'inv.kim', 'LINKED_GROUP', 'han.ida', '2026-11-06', 'closed', 'unfounded', 'Neighbours after one hailstorm; one of them called for all three', 'inv.kim', '2026-11-18', 'closing-1'],
  ['INV-2', 'Was the damage there before the policy started?', 'inv.kim', 'DOCUMENT_CONTRADICTS, EARLY_LOSS', 'han.jon', '2026-12-02', 'open'],
  ['INV-3', 'Does the repair invoice match the vehicle?', 'inv.kim', 'DOCUMENT_CONTRADICTS', 'han.ida', '2026-08-20', 'closed', 'confirmed', 'The garage never had the vehicle', 'inv.kim', '2026-09-15', 'closing-3']]);
const triage_decision = list('id claim_id kind from_route to_route investigation_id reason reason_codes decided_by decided_on', [
  ['DEC-01', 'CLM-01', 'route', 'undecided', 'fast_track', null, 'Small and documented', null, 'han.ida', '2026-09-04'],
  ['DEC-02', 'CLM-24', 'close_investigation', 'investigation', 'manual_review', 'INV-1', 'Neighbours after one hailstorm', 'LINKED_GROUP', 'inv.kim', '2026-11-18'],
  ['DEC-03', 'CLM-27', 'investigate', 'undecided', 'investigation', 'INV-2', 'Was the damage there before the policy started?', 'DOCUMENT_CONTRADICTS, EARLY_LOSS', 'han.jon', '2026-12-02'],
  ['DEC-04', 'CLM-28', 'decline', 'manual_review', 'manual_review', 'INV-3', 'The garage never had the vehicle', null, 'mgr.mia', '2026-09-20']])
  .map(d => ({ ...d, rule_version: 'policy-1', status: 'effective' }));

const policy_clause = list('id product number title wording', [
  ['CLS-1', 'motor', '2.1', 'Period of cover', 'We cover losses that happen during the period of cover.'],
  ['CLS-2', 'motor', '7.3', 'Incorrect information', 'We do not have to pay if you intentionally give us incorrect information about the loss.'],
  ['CLS-3', 'home', '4.2', 'Storm', 'We cover damage by storm from wind force 8.']]);
const decline_proposal = list('id claim_id clause_id facts customer_note proposed_by proposed_on status', [
  ['DCL-1', 'CLM-19', 'CLS-1', 'Cover ended on 2026-10-31, the loss happened on 2026-11-14', 'Your policy ended on 31 October 2026. The loss happened on 14 November 2026, so it is not covered.', 'han.jon', '2026-12-12', 'proposed']]);

export const records = { party, insurance_policy, claim, service_provider, contact_point, claim_contact, claim_document, policy_clause, investigation, employee, triage_decision, contact_review, decline_proposal,
  triage_policy: [{ id: 'policy-1', status: 'active', sample_today: '2026-12-15', currency: 'EUR', fast_track_limit: 3000,
    required_documents: 'collision: photo, repair_estimate; glass: photo; theft: photo, police_report', early_loss_days: 14, late_report_days: 14, repeat_claims: 3, repeat_days: 365,
    link_days: 180, group_claims: 3, group_holders: 3, busy_contact_claims: 6, contact_review_days: 365, decision_days: 30 }] };

// Worked out by hand from the records above, so that tests and installation do not trust the code under test.
export const expectedTriage = {
  'CLM-02': 'investigation LINKED_GROUP', 'CLM-03': 'investigation LINKED_GROUP', 'CLM-04': 'investigation LINKED_GROUP', 'CLM-05': 'investigation LINKED_GROUP', 'CLM-06': 'investigation LINKED_GROUP',
  'CLM-07': 'fast_track', 'CLM-08': 'manual_review ABOVE_FAST_TRACK_LIMIT', 'CLM-09': 'fast_track', 'CLM-10': 'fast_track', 'CLM-11': 'manual_review DOCUMENT_CONTRADICTS',
  'CLM-12': 'fast_track', 'CLM-13': 'manual_review DOCUMENT_MISSING', 'CLM-14': 'manual_review DOCUMENT_NOT_CHECKED', 'CLM-15': 'investigation DOCUMENT_CONTRADICTS, EARLY_LOSS',
  'CLM-16': 'manual_review REPEATED_CLAIMS, BUSY_CONTACT', 'CLM-19': 'manual_review POLICY_NOT_IN_FORCE, BUSY_CONTACT', 'CLM-20': 'manual_review INJURY, BUSY_CONTACT', 'CLM-21': 'manual_review OTHER_CURRENCY, BUSY_CONTACT',
  'CLM-22': 'manual_review LATE_REPORT, BUSY_CONTACT', 'CLM-23': 'manual_review BUSY_CONTACT', 'CLM-24': 'fast_track', 'CLM-27': 'investigation DOCUMENT_CONTRADICTS, EARLY_LOSS',
};
export const expectedGroups = { 'CLM-01': 'CLM-01, CLM-02, CLM-03, CLM-04, CLM-05, CLM-06', 'CLM-24': 'CLM-24, CLM-25, CLM-26' };
