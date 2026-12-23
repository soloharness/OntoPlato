# ontomato-python:2
import json
import uuid
from datetime import date
from query_runtime import insert, parameters, update
from checks import releasable
from hold_rules import codes
from records import read

KIND = "exception"
justification = str(parameters.get("justification") or "").strip()
if not justification:
    raise ValueError("Write down why this exception is acceptable")
invoice, user = releasable(parameters["invoice_id"])
accepted = sorted({c.strip().upper() for c in str(parameters.get("reason_codes") or "").split(",") if c.strip()})
if not codes(invoice):
    raise ValueError("Nothing blocks this invoice; use the normal release")
if accepted != codes(invoice):
    raise ValueError("The accepted reasons must match the current ones exactly: " + ", ".join(codes(invoice)))
fixed = sorted({f["reason_code"] for f in invoice["findings"] if not f["can_override"]})
if fixed:
    raise ValueError("These reasons cannot be overridden: " + ", ".join(fixed))

# The decision is written first: if a later step fails, the invoice stays on hold.
# supplier_invoice.last_decision_id shows which decision took effect.
decision_id = "decision-" + uuid.uuid4().hex
insert("hold_decision", [{"id": decision_id, "invoice_id": invoice["id"], "kind": KIND,
                          "reason_codes": ", ".join(codes(invoice)), "justification": justification,
                          "decided_by": user, "decided_on": date.today().isoformat(), "status": "pending"}])
update("supplier_invoice", {"status": "approved", "last_decision_id": decision_id},
       {"operator": "logic", "and": [{"field": "id", "operator": "=", "value": invoice["id"]},
                                     {"field": "status", "operator": "=", "value": "held"}]})
applied = read("supplier_invoice", ["id", "last_decision_id"], ("id", "=", invoice["id"]))
effective = len(applied) == 1 and applied[0]["last_decision_id"] == decision_id
update("hold_decision", {"status": "effective" if effective else "not_applied"},
       {"field": "id", "operator": "=", "value": decision_id})
if not effective:
    raise RuntimeError("Someone else changed this invoice first; nothing was released")
print(json.dumps({"invoice_id": invoice["id"], "status": "approved", "decision_id": decision_id}))
