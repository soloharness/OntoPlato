# ontomato-python:2
import json
import uuid
from datetime import date
from query_runtime import insert, parameters, update
from checks import releasable
from hold_rules import codes
from records import read

KIND = "release"
invoice, user = releasable(parameters["invoice_id"])
if codes(invoice):
    raise ValueError("Still blocked by: " + ", ".join(codes(invoice)))
justification = "All rules pass"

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
