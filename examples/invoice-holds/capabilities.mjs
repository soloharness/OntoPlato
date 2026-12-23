// Assembles the Python sources into the definitions that the metric and action APIs accept.
import fs from 'node:fs';

const source = name => ({ path: name, content: fs.readFileSync(new URL(`functions/${name}`, import.meta.url), 'utf8') });
const files = (name, ...shared) => [{ path: 'main.py', content: source(`${name}.py`).content }, ...['hold_rules.py', 'records.py', ...shared].map(source)];
const text = (name, description) => ({ name, type: 'TYPE_STRING', description });
const invoiceId = text('invoice_id', 'Invoice ID');

const metric = (key, title, description, matchQuestions, parameters, columnLabels) => ({
  name: `DEMO | ${title}`, description, origin: 'USER', status: 'PENDING_REVIEW', matchQuestions,
  function: { name: `DEMO | ${title}`, description, operation: 'OPERATION_READ', parameters, files: files(key), returnDef: { columnLabels } },
  publicationAccess: { kind: 'domain' },
});
// approvalMode asks for confirmation in conversations. The server does not enforce it, so every rule is also in the code.
const action = (key, title, description, parameters, target, ...shared) => ({
  name: `DEMO | ${title}`, description, origin: 'USER', status: 'PENDING_REVIEW', approvalMode: 'human', ...(target && { target }),
  function: { name: `DEMO | ${title}`, description, operation: 'OPERATION_WRITE', parameters, files: files(key, ...shared) },
});

export const metrics = {
  explain_hold: metric('explain_hold', 'Explain Invoice Hold',
    'Lists every reason that currently holds one invoice, with the responsible role, the affected quantity and whether an exception is possible.',
    ['Why is this invoice on hold?', 'Who can clear this invoice?'], [invoiceId],
    { invoice_id: 'Invoice ID', invoice_number: 'Invoice number', status: 'Status', invoices_behind: 'Later invoices on the same order lines',
      reason_code: 'Reason', owner_role: 'Responsible role', can_override: 'Exception possible', po_line_id: 'Purchase order line',
      quantity: 'Affected quantity', detail: 'Explanation' }),
  hold_worklist: metric('hold_worklist', 'Invoice Hold Worklist',
    'Lists all invoices on hold by due date, with current reasons, responsible roles and open tasks.',
    ['Which invoices are on hold?', 'Which held invoices can be released now?'], [],
    { invoice_id: 'Invoice ID', invoice_number: 'Invoice number', supplier: 'Supplier', currency: 'Currency', total_amount: 'Total amount',
      due_on: 'Due date', reason_codes: 'Reasons', owner_roles: 'Responsible roles', open_tasks: 'Open tasks' }),
  held_value_by_cause: metric('held_value_by_cause', 'Held Value by Cause',
    'Held invoice value per currency and reason. An invoice with several reasons counts under each; use the TOTAL_WITHOUT_DOUBLE_COUNTING row for the total. Never add currencies together.',
    ['How much is on hold and why?'], [],
    { currency: 'Currency', reason_code: 'Reason', owner_role: 'Responsible role', invoice_count: 'Invoices', held_amount: 'Held amount' }),
};

const invoiceTarget = { className: 'supplier_invoice', keyParameter: 'invoice_id' };
export const actions = {
  open_resolution_task: action('open_resolution_task', 'Open Hold Resolution Task',
    'Creates one task for a reason that currently holds the invoice. Refuses reasons that do not apply and duplicates of open tasks.',
    [invoiceId, text('reason_code', 'One current reason code'), text('assignee', 'Person who will resolve it'),
      text('due_on', 'Due date, YYYY-MM-DD'), text('note', 'What needs to be done')]),
  release_hold: action('release_hold', 'Release Invoice Hold',
    'Re-checks the invoice and releases it only when no reason remains. The person who entered the invoice cannot release it.',
    [invoiceId], invoiceTarget, 'checks.py'),
  release_with_exception: action('release_with_exception', 'Release Invoice with Exception',
    'Releases an invoice despite reasons that allow an exception. The accepted reasons must match the current ones exactly, with a written justification. Grant this only to people who may accept the risk.',
    [invoiceId, text('reason_codes', 'All current reason codes, separated by commas'), text('justification', 'Why the exception is acceptable')],
    invoiceTarget, 'checks.py'),
};

// Sandbox trials that must pass before publication: one accepted call and one that has to be refused.
export const trials = {
  open_resolution_task: {
    accept: { invoice_id: 'INV-04', reason_code: 'RECEIPT_MISSING', assignee: 'Warehouse lead', due_on: '2026-12-15', note: 'Confirm the open delivery' },
    refuse: { invoice_id: 'INV-04', reason_code: 'PRICE_OVER', assignee: 'Buyer', due_on: '2026-12-15', note: '' } },
  release_hold: { accept: { invoice_id: 'INV-08' }, refuse: { invoice_id: 'INV-04' } },
  release_with_exception: {
    accept: { invoice_id: 'INV-03', reason_codes: 'PRICE_OVER', justification: 'Price increase agreed in writing' },
    refuse: { invoice_id: 'INV-12', reason_codes: 'SUPPLIER_MISMATCH', justification: 'Please pay' } },
};

export const agent = {
  name: 'Invoice Hold Assistant', skill: 'invoice-hold-resolution',
  description: 'Explains why purchase invoices are on hold, who can clear them, and whether they can be released.',
  systemPrompt: 'You are the Invoice Hold Assistant. All sample data is fictional. Use the published invoice hold functions for every reason, quantity and amount; never work them out yourself. Never add amounts in different currencies. Do not run a write action unless the user asks for it, and restate the invoice, reasons and effect first. Never suggest an exception to get around a reason that cannot be overridden.',
};
