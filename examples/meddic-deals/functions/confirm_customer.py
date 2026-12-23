# ontomato-python:2
from query_runtime import insert, update
from changes import event, finish, text, took_effect, unchanged
from records import policy, read_one

rules = policy()
lead = read_one("opportunity", ["organization_id", "candidate_status", "inquiry_unit", "stage", "status", "last_event_id"], text("opportunity_id"))
if lead["stage"] != "lead" or lead["status"] != "active":
    raise ValueError("Only an open lead can be linked to a customer")
answer = text("answer")
if answer not in ("confirmed", "rejected"):
    raise ValueError("The answer must be confirmed or rejected")
organization = read_one("organization", ["name"], text("organization_id"))
if answer == lead["candidate_status"] and (answer == "rejected" or organization["id"] == lead["organization_id"]):
    raise ValueError("This answer has already been recorded")
change = event("lead_assignment", {"opportunity_id": lead["id"]}, lead["inquiry_unit"], "%s: %s" % (answer, organization["id"]), text("reason"), rules)
insert("change_event", [change])
update("opportunity", {"candidate_status": answer, "organization_id": organization["id"] if answer == "confirmed" else None,
                       "last_event_id": change["id"]}, unchanged(lead))
effective = took_effect("opportunity", lead, change["id"])
update("change_event", {"status": "effective" if effective else "not_applied"}, {"field": "id", "operator": "=", "value": change["id"]})
finish(effective, {"opportunity_id": lead["id"], "customer": organization["name"], "answer": answer, "event_id": change["id"]})
