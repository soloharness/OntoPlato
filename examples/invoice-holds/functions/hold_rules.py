"""Explain why a purchase invoice is on hold. Every function and action evaluates the same rules."""
from collections import defaultdict
from decimal import Decimal

from records import read, read_in

# ERP hold reasons that the rules below can re-check. Any other reason needs a person.
COVERED_HOLDS = {"price", "quantity", "receipt", "quality", "duplicate", "order_reference"}
OWNERS = {
    "NO_PO_LINE": "Purchasing", "SUPPLIER_MISMATCH": "Accounts Payable", "CURRENCY_MISMATCH": "Accounts Payable",
    "DUPLICATE_SUSPECT": "Accounts Payable", "PRICE_OVER": "Purchasing", "QTY_OVER_ORDERED": "Purchasing",
    "RECEIPT_MISSING": "Warehouse", "INSPECTION_PENDING": "Quality", "QUALITY_REJECTED": "Quality",
    "UNEXPLAINED_HOLD": "Accounts Payable",
}
INVOICE = ["id", "invoice_number", "supplier_id", "currency", "invoice_date", "due_on", "total_amount", "status",
           "erp_hold_reason", "entered_by", "entered_at", "last_decision_id"]
LINE = ["id", "invoice_id", "po_line_id", "quantity", "unit_price"]


def number(value):
    # Stored numbers arrive as floats; go through text so that limits compare exactly.
    return Decimal(str(value if value is not None else 0))


def show(value):
    return format(value.normalize(), "f")


def queue_key(invoice):
    """Approved and paid invoices consume an order line first, then pending ones by entry time."""
    return (0 if invoice["status"] in ("approved", "paid") else 1, str(invoice["entered_at"]), invoice["id"])


def finding(code, detail, quantity=None, po_line_id=None, can_override=False):
    return {"reason_code": code, "owner_role": OWNERS[code], "can_override": can_override,
            "po_line_id": po_line_id, "quantity": None if quantity is None else float(quantity), "detail": detail}


def tolerance_for(tolerances, invoice):
    """Supplier-specific limits win over the default. Without a policy, nothing is tolerated."""
    usable = [t for t in tolerances if t["currency"] == invoice["currency"]
              and t["supplier_id"] in (None, "", invoice["supplier_id"])]
    chosen = max(usable, key=lambda t: bool(t["supplier_id"]), default={})
    return {name: number(chosen.get(name)) for name in ("price_pct", "price_amount_cap", "qty_pct")}


def same_number(invoice):
    return "".join(c for c in str(invoice["invoice_number"]).upper() if c.isalnum())


def duplicate_of(invoice, invoices):
    for other in sorted(invoices, key=queue_key):
        if (other["id"] != invoice["id"] and queue_key(other) < queue_key(invoice)
                and other["supplier_id"] == invoice["supplier_id"] and same_number(other) == same_number(invoice)
                and (str(other["invoice_date"])[:4] == str(invoice["invoice_date"])[:4]
                     or number(other["total_amount"]) == number(invoice["total_amount"]))):
            return other
    return None


def quantity_findings(po_line, received, before, billed, limits):
    """Place this invoice behind earlier ones, then see which received goods its quantity falls on."""
    found = []
    ordered, total = number(po_line["quantity"]), before + billed
    accepted, inspecting, rejected = received
    if po_line["match_type"] == "three_way":
        accepted, inspecting = accepted + inspecting, Decimal(0)
    needs_receipt = po_line["match_type"] != "two_way"
    over = total - ordered
    if over > ordered * limits["qty_pct"] / 100:
        # Goods that were never accepted cannot be paid for by exception.
        in_hand = not needs_receipt or accepted >= total
        found.append(finding("QTY_OVER_ORDERED", "Billed %s in total against %s ordered" % (show(total), show(ordered)),
                             min(over, billed), po_line["id"], in_hand))
    if needs_receipt:
        first, last = min(before, ordered), min(total, ordered)
        edges = [accepted, accepted + inspecting, accepted + inspecting + rejected]
        for code, low, high, text, override in (
            ("INSPECTION_PENDING", edges[0], edges[1], "%s billed units are still in inspection", True),
            ("QUALITY_REJECTED", edges[1], edges[2], "%s billed units were rejected by quality", False),
            ("RECEIPT_MISSING", edges[2], max(last, edges[2]), "%s billed units have no goods receipt", False),
        ):
            units = min(last, high) - max(first, low)
            if units > 0:
                found.append(finding(code, text % show(units), units, po_line["id"], override))
    return found


def price_findings(po_line, own, earlier, limits):
    agreed = number(po_line["unit_price"])

    def excess(line):
        return max(Decimal(0), number(line["unit_price"]) - agreed) * number(line["quantity"])

    highest = max(number(line["unit_price"]) for line in own)
    if highest <= agreed or not sum(map(excess, own)):
        return []
    amount = sum(map(excess, own)) + sum(map(excess, earlier))
    over_pct = highest - agreed > agreed * limits["price_pct"] / 100
    if not over_pct and amount <= limits["price_amount_cap"]:
        return []
    return [finding("PRICE_OVER", "Billed at %s against %s agreed; total excess on this order line is %s"
                    % (show(highest), show(agreed), show(amount)), po_line_id=po_line["id"], can_override=True)]


def analyse_one(invoice_id):
    """An empty ID must never fall back to some other invoice."""
    targets = read("supplier_invoice", INVOICE, ("id", "=", invoice_id)) if invoice_id else []
    if len(targets) != 1:
        raise ValueError("Invoice does not exist or is not readable")
    return add_findings(targets)[0]


def analyse_held():
    return add_findings(read("supplier_invoice", INVOICE, ("status", "=", "held")))


def add_findings(targets):
    lines = read_in("invoice_line", LINE, "invoice_id", [i["id"] for i in targets])
    line_ids = [line["po_line_id"] for line in lines]
    po_lines = {p["id"]: p for p in read_in(
        "po_line", ["id", "po_id", "quantity", "unit_price", "match_type"], "id", line_ids)}
    orders = {o["id"]: o for o in read_in(
        "purchase_order", ["id", "supplier_id", "currency"], "id", [p["po_id"] for p in po_lines.values()])}
    received = defaultdict(lambda: [Decimal(0)] * 3)
    for receipt in read_in("goods_receipt", ["id", "po_line_id", "accepted_qty", "inspecting_qty", "rejected_qty"],
                           "po_line_id", po_lines):
        parts = [number(receipt[name]) for name in ("accepted_qty", "inspecting_qty", "rejected_qty")]
        received[receipt["po_line_id"]] = [a + b for a, b in zip(received[receipt["po_line_id"]], parts)]
    competing = read_in("invoice_line", LINE, "po_line_id", po_lines)
    invoices = {i["id"]: i for i in read_in("supplier_invoice", INVOICE, "supplier_id",
                                             [t["supplier_id"] for t in targets], 10)}
    others = {line["invoice_id"] for line in competing} - set(invoices)
    invoices.update((i["id"], i) for i in read_in("supplier_invoice", INVOICE, "id", others))
    if {line["invoice_id"] for line in competing} - set(invoices):
        raise RuntimeError("Some invoices on the same order lines are not readable; quantities would be understated")
    active = {key: i for key, i in invoices.items() if i["status"] != "void"}
    tolerances = read("match_tolerance", ["id", "supplier_id", "currency", "price_pct", "price_amount_cap", "qty_pct"])

    for invoice in targets:
        limits, found, behind = tolerance_for(tolerances, invoice), [], set()
        own = [line for line in lines if line["invoice_id"] == invoice["id"]]
        if not own:
            found.append(finding("NO_PO_LINE", "The invoice has no lines"))
        for line in own:
            if line["po_line_id"] not in po_lines or po_lines[line["po_line_id"]]["po_id"] not in orders:
                found.append(finding("NO_PO_LINE", "Invoice line %s has no readable purchase order line" % line["id"]))
        for po_line_id in sorted({line["po_line_id"] for line in own if line["po_line_id"] in po_lines}):
            po_line = po_lines[po_line_id]
            order = orders.get(po_line["po_id"])
            if order is None:
                continue
            # Several lines of one invoice may bill the same order line; they count together.
            mine = [line for line in own if line["po_line_id"] == po_line_id]
            rest = [line for line in competing if line["po_line_id"] == po_line_id
                    and line["invoice_id"] != invoice["id"] and line["invoice_id"] in active]
            earlier = [line for line in rest if queue_key(active[line["invoice_id"]]) < queue_key(invoice)]
            behind |= {line["invoice_id"] for line in rest} - {line["invoice_id"] for line in earlier}
            if order["supplier_id"] != invoice["supplier_id"]:
                found.append(finding("SUPPLIER_MISMATCH", "The purchase order belongs to another supplier", None, po_line_id))
            if order["currency"] != invoice["currency"]:
                found.append(finding("CURRENCY_MISMATCH", "Billed in %s, ordered in %s"
                                     % (invoice["currency"], order["currency"]), None, po_line_id))
            else:
                same_currency = [line for line in earlier
                                 if active[line["invoice_id"]]["currency"] == invoice["currency"]]
                found += price_findings(po_line, mine, same_currency, limits)
            found += quantity_findings(po_line, received[po_line_id], sum((number(l["quantity"]) for l in earlier), Decimal(0)),
                                       sum(number(l["quantity"]) for l in mine), limits)
        copy = duplicate_of(invoice, active.values())
        if copy:
            found.append(finding("DUPLICATE_SUSPECT", "Same supplier and number as invoice %s (%s)" % (copy["id"], copy["status"])))
        if invoice["status"] == "held" and invoice["erp_hold_reason"] not in COVERED_HOLDS:
            found.append(finding("UNEXPLAINED_HOLD", "The ERP hold reason '%s' is outside these rules"
                                 % (invoice["erp_hold_reason"] or "not stated")))
        invoice["findings"], invoice["invoices_behind"] = found, len(behind)
    return targets


def codes(invoice):
    return sorted({f["reason_code"] for f in invoice["findings"]})
