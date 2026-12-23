# ontomato-python:2
import json
from datetime import date
from query_runtime import identity, insert, parameters
from hold_rules import OWNERS, analyse_one, codes
from records import read

invoice = analyse_one(parameters["invoice_id"])
code = str(parameters["reason_code"]).strip().upper()
assignee = str(parameters["assignee"] or "").strip()
due_on = date.fromisoformat(parameters["due_on"]).isoformat()
if not assignee:
    raise ValueError("Name the person who will resolve this")
if invoice["status"] != "held" or code not in codes(invoice):
    raise ValueError("This reason does not currently hold the invoice")
existing = read("resolution_task", ["id", "reason_code", "status"], ("invoice_id", "=", invoice["id"]))
if any(t["reason_code"] == code and t["status"] == "open" for t in existing):
    raise ValueError("An open task already covers this reason")
# A predictable key lets the database reject two identical tasks created at the same moment.
task_id = "task-%s-%s-%d" % (invoice["id"], code, sum(t["reason_code"] == code for t in existing) + 1)
insert("resolution_task", [{"id": task_id, "invoice_id": invoice["id"], "reason_code": code, "owner_role": OWNERS[code],
                            "assignee": assignee, "note": str(parameters.get("note") or ""), "due_on": due_on,
                            "status": "open", "created_by": identity.get("loginCode")}])
print(json.dumps({"task_id": task_id, "owner_role": OWNERS[code]}))
