// Ontology and fictional data for the invoice hold sample. All names, amounts and people are invented.
const text = (name, label, desc) => ({ name, label, desc, type: 'varchar' });
const num = (name, label, desc) => ({ name, label, desc, type: 'double' });
const day = (name, label, desc) => ({ name, label, desc, type: 'date' });

const tables = {
  supplier: ['Supplier', 'Company that sells to us.', [text('name', 'Supplier name')]],
  purchase_order: ['Purchase Order', 'Agreement with one supplier in one currency.', [
    text('supplier_id', 'Supplier ID'), text('currency', 'Currency', 'ISO 4217 code'), day('ordered_on', 'Order date')]],
  po_line: ['Purchase Order Line', 'Agreed item, quantity and unit price.', [
    text('po_id', 'Purchase order ID'), text('item', 'Item'), num('quantity', 'Ordered quantity'),
    num('unit_price', 'Agreed unit price', 'In the purchase order currency'),
    text('match_type', 'Match type', 'two_way ignores receipts (services); three_way needs goods received; four_way needs goods accepted by quality')]],
  goods_receipt: ['Goods Receipt', 'Goods that arrived, split by inspection result.', [
    text('po_line_id', 'Purchase order line ID'), day('received_on', 'Receipt date'), num('accepted_qty', 'Accepted quantity'),
    num('inspecting_qty', 'Quantity in inspection'), num('rejected_qty', 'Rejected quantity')]],
  supplier_invoice: ['Supplier Invoice', 'Invoice received from a supplier. Approved here means released from hold; it does not post or pay anything.', [
    text('invoice_number', 'Invoice number', 'Number printed by the supplier'), text('supplier_id', 'Supplier ID'),
    text('currency', 'Currency', 'ISO 4217 code'), day('invoice_date', 'Invoice date'), day('due_on', 'Due date'),
    num('total_amount', 'Total amount', 'In the invoice currency'), text('status', 'Status', 'held, approved, paid, void'),
    text('erp_hold_reason', 'ERP hold reason', 'price, quantity, receipt, quality, duplicate and order_reference can be re-checked; any other value needs a person'),
    text('entered_by', 'Entered by', 'Login name of the person who entered the invoice'),
    { ...text('entered_at', 'Entered at', 'Earlier invoices use up ordered quantities first'), type: 'timestamp' },
    text('last_decision_id', 'Decision in effect', 'Hold decision that released this invoice')]],
  invoice_line: ['Invoice Line', 'Billed quantity and unit price, normally for one purchase order line.', [
    text('invoice_id', 'Invoice ID'), text('po_line_id', 'Purchase order line ID', 'Empty when the supplier gave no order reference'),
    num('quantity', 'Billed quantity'), num('unit_price', 'Billed unit price', 'In the invoice currency')]],
  match_tolerance: ['Match Tolerance', 'Differences the company accepts, per currency. Supplier rows win over default rows.', [
    text('supplier_id', 'Supplier ID', 'Empty for the default'), text('currency', 'Currency'),
    num('price_pct', 'Price tolerance percent'), num('price_amount_cap', 'Excess amount limit', 'Largest accepted excess per order line'),
    num('qty_pct', 'Quantity tolerance percent')]],
  resolution_task: ['Resolution Task', 'Work needed to clear one hold reason.', [
    text('invoice_id', 'Invoice ID'), text('reason_code', 'Reason code'), text('owner_role', 'Responsible role'),
    text('assignee', 'Assignee'), text('note', 'Note'), day('due_on', 'Due date'), text('status', 'Status', 'open, done'),
    text('created_by', 'Created by')]],
  hold_decision: ['Hold Decision', 'Who released an invoice, when and why. Only a decision referenced by the invoice took effect.', [
    text('invoice_id', 'Invoice ID'), text('kind', 'Kind', 'release, exception'), text('reason_codes', 'Accepted reasons'),
    text('justification', 'Justification'), text('decided_by', 'Decided by'), day('decided_on', 'Decision date'),
    text('status', 'Status', 'pending, effective, not_applied')]],
};

const links = [
  ['purchase_order', 'placed_with', 'supplier', 'supplier_id'], ['po_line', 'belongs_to', 'purchase_order', 'po_id'],
  ['goods_receipt', 'receives', 'po_line', 'po_line_id'], ['supplier_invoice', 'issued_by', 'supplier', 'supplier_id'],
  ['invoice_line', 'belongs_to', 'supplier_invoice', 'invoice_id'], ['invoice_line', 'bills', 'po_line', 'po_line_id'],
  ['match_tolerance', 'applies_to', 'supplier', 'supplier_id'], ['resolution_task', 'resolves', 'supplier_invoice', 'invoice_id'],
  ['hold_decision', 'decides', 'supplier_invoice', 'invoice_id'],
];

const records = (names, rows) => rows.map(row => Object.fromEntries(names.split(' ').map((name, i) => [name, row[i] ?? null])));

// Invoice lines are [order line, quantity, unit price].
const invoices = [
  ['INV-01', 'JP-2201', 'SUP-1', 'USD', 'approved', null, [['PL-08', 100, 5]]],
  ['INV-02', 'HF-880', 'SUP-2', 'USD', 'paid', null, [['PL-09', 150, 2]]],
  ['INV-03', 'JP-2210', 'SUP-1', 'USD', 'held', 'price', [['PL-01', 100, 10.5]]],
  ['INV-04', 'HF-901', 'SUP-2', 'USD', 'held', 'quantity', [['PL-02', 200, 4]]],
  ['INV-05', 'SA-310', 'SUP-3', 'USD', 'held', 'quality', [['PL-03', 100, 25]]],
  ['INV-06', 'SA-311', 'SUP-3', 'USD', 'held', 'quality', [['PL-04', 50, 40]]],
  ['INV-07', 'HF-905', 'SUP-2', 'USD', 'held', 'quantity', [['PL-05', 120, 3]]],
  ['INV-08', 'JP-2215', 'SUP-1', 'USD', 'held', 'quantity', [['PL-06', 100, 8]]],
  ['INV-09', 'JP-2216', 'SUP-1', 'USD', 'held', 'quantity', [['PL-06', 100, 8]]],
  ['INV-10', 'jp 2201', 'SUP-1', 'USD', 'held', 'duplicate', [['PL-08', 100, 5]]],
  ['INV-11', 'SA-320', 'SUP-3', 'USD', 'held', 'order_reference', [[null, 1, 450]]],
  ['INV-12', 'HF-910', 'SUP-2', 'USD', 'held', 'order_reference', [['PL-07', 40, 12]]],
  ['INV-13', 'EB-77', 'SUP-4', 'EUR', 'held', 'price', [['PL-10', 60, 15]]],
  ['INV-14', 'SA-325', 'SUP-3', 'USD', 'held', 'manual', [['PL-11', 30, 9]]],
  ['INV-15', 'HF-915', 'SUP-2', 'USD', 'held', 'quantity', [['PL-12', 60, 6], ['PL-12', 60, 6]]],
  ['INV-16', 'HF-916', 'SUP-2', 'USD', 'held', 'receipt', [['PL-09', 100, 2]]],
  ['INV-17', 'EB-80', 'SUP-4', 'EUR', 'held', 'price', [['PL-13', 10, 101]]],
];

export const data = {
  supplier: records('id name', [['SUP-1', 'Juniper Packaging (fictional)'], ['SUP-2', 'Harbor Fasteners (fictional)'],
    ['SUP-3', 'Slate Automation (fictional)'], ['SUP-4', 'Elm Bridge Services (fictional)']]),
  purchase_order: records('id supplier_id currency ordered_on', [['PO-1', 'SUP-1', 'USD', '2026-10-05'], ['PO-2', 'SUP-2', 'USD', '2026-10-06'],
    ['PO-3', 'SUP-3', 'USD', '2026-10-12'], ['PO-4', 'SUP-4', 'USD', '2026-10-15'], ['PO-5', 'SUP-4', 'EUR', '2026-10-15']]),
  po_line: records('id po_id item quantity unit_price match_type', [
    ['PL-01', 'PO-1', 'Carton, large', 100, 10, 'three_way'], ['PL-02', 'PO-2', 'Bolt M8 box', 200, 4, 'three_way'],
    ['PL-03', 'PO-3', 'Proximity sensor', 100, 25, 'four_way'], ['PL-04', 'PO-3', 'Servo cable', 50, 40, 'four_way'],
    ['PL-05', 'PO-2', 'Washer M8 box', 100, 3, 'three_way'], ['PL-06', 'PO-1', 'Pallet wrap', 100, 8, 'three_way'],
    ['PL-07', 'PO-1', 'Edge protector', 40, 12, 'three_way'], ['PL-08', 'PO-1', 'Label roll', 100, 5, 'three_way'],
    ['PL-09', 'PO-2', 'Rivet box', 300, 2, 'three_way'], ['PL-10', 'PO-4', 'Calibration visit', 60, 15, 'two_way'],
    ['PL-11', 'PO-3', 'Cable duct', 30, 9, 'three_way'], ['PL-12', 'PO-2', 'Anchor box', 100, 6, 'three_way'],
    ['PL-13', 'PO-5', 'Training day', 10, 100, 'two_way']]),
  goods_receipt: records('id po_line_id received_on accepted_qty inspecting_qty rejected_qty', [
    ['GR-01', 'PL-01', '2026-11-03', 100, 0, 0], ['GR-02', 'PL-02', '2026-11-04', 120, 0, 0], ['GR-03', 'PL-03', '2026-11-10', 60, 20, 20],
    ['GR-04', 'PL-04', '2026-11-11', 30, 20, 0], ['GR-05', 'PL-05', '2026-11-05', 120, 0, 0], ['GR-06', 'PL-06', '2026-11-06', 100, 0, 0],
    ['GR-07', 'PL-07', '2026-11-06', 40, 0, 0], ['GR-08', 'PL-08', '2026-10-20', 100, 0, 0], ['GR-09', 'PL-09', '2026-10-22', 120, 0, 0],
    ['GR-10', 'PL-09', '2026-11-12', 80, 0, 0], ['GR-11', 'PL-11', '2026-11-13', 30, 0, 0], ['GR-12', 'PL-12', '2026-11-14', 100, 0, 0]]),
  supplier_invoice: invoices.map(([id, invoice_number, supplier_id, currency, status, erp_hold_reason, lines], i) => {
    const date = `2026-11-${String(i + 1).padStart(2, '0')}`;
    return { id, invoice_number, supplier_id, currency, invoice_date: date, due_on: `2026-12-${String(i + 8).padStart(2, '0')}`,
      total_amount: lines.reduce((sum, [, quantity, price]) => sum + quantity * price, 0), status, erp_hold_reason,
      entered_by: 'ap.clerk', entered_at: `${date} 09:00:00`, last_decision_id: null };
  }),
  invoice_line: invoices.flatMap(([invoice_id, , , , , , lines]) => lines.map(([po_line_id, quantity, unit_price], i) => (
    { id: `${invoice_id}-L${i + 1}`, invoice_id, po_line_id, quantity, unit_price }))),
  match_tolerance: records('id supplier_id currency price_pct price_amount_cap qty_pct', [
    ['TOL-1', null, 'USD', 2, 50, 2], ['TOL-2', null, 'EUR', 2, 50, 2], ['TOL-3', 'SUP-3', 'USD', 1, 25, 0]]),
  resolution_task: [],
  hold_decision: [],
};

// Worked out by hand from the records above, so tests and installation do not trust the code under test.
export const expectedReasons = {
  'INV-03': 'PRICE_OVER', 'INV-04': 'RECEIPT_MISSING', 'INV-05': 'INSPECTION_PENDING, QUALITY_REJECTED', 'INV-06': 'INSPECTION_PENDING',
  'INV-07': 'QTY_OVER_ORDERED', 'INV-08': 'READY_TO_RELEASE', 'INV-09': 'QTY_OVER_ORDERED', 'INV-10': 'DUPLICATE_SUSPECT, QTY_OVER_ORDERED',
  'INV-11': 'NO_PO_LINE', 'INV-12': 'SUPPLIER_MISMATCH', 'INV-13': 'CURRENCY_MISMATCH', 'INV-14': 'UNEXPLAINED_HOLD',
  'INV-15': 'QTY_OVER_ORDERED', 'INV-16': 'RECEIPT_MISSING', 'INV-17': 'READY_TO_RELEASE',
};

const columns = fields => [text('id', 'Unique ID', 'Unique object identifier'), ...fields];
export const ontomap = {
  datasetDesc: 'Invoice hold sample. All records are fictional. Released invoices are only marked approved; nothing is posted or paid.',
  classList: Object.keys(tables),
  classDefs: Object.entries(tables).map(([name, [showName, desc, fields]]) => ({ name, showName, desc, attrs: columns(fields).map(c => ({
    name: c.name, showName: c.label, desc: c.desc ?? c.label, type: c.type, enable: true, primaryKey: c.name === 'id',
    bizzKey: ['id', 'name', 'invoice_number'].includes(c.name) })) })),
  relationshipDefs: Object.fromEntries(links.map(([from, verb, to, field]) => [`${from}_${verb}_${to}`,
    { fromClass: from, toClass: to, type: 'fk', fromField: field, toField: 'id', desc: verb.replaceAll('_', ' ') }])),
};

const sqlTypes = { varchar: 'varchar', double: 'numeric(18,4)', date: 'date', timestamp: 'timestamp' };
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
