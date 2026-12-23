# ontomato-python:2
import json
from query_runtime import parameters
from hold_rules import analyse_one

invoice = analyse_one(parameters["invoice_id"])
common = {"invoice_id": invoice["id"], "invoice_number": invoice["invoice_number"], "status": invoice["status"],
          "invoices_behind": invoice["invoices_behind"]}
nothing = {"reason_code": "NONE", "owner_role": None, "can_override": None, "po_line_id": None, "quantity": None,
           "detail": "No open reason found"}
print(json.dumps({"answer": [{**common, **row} for row in invoice["findings"] or [nothing]]}, ensure_ascii=False))
