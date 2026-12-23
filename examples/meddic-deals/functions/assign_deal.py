# ontomato-python:2
from query_runtime import insert, update
from changes import event, finish, salesperson, text, took_effect, unchanged
from records import policy, read_one

rules = policy()
deal = read_one("opportunity", ["owner", "first_assignee", "stage", "status", "last_event_id"], text("opportunity_id"))
if deal["status"] != "active":
    raise ValueError("The opportunity is closed")
owner = salesperson(text("owner"), rules["today"])
if owner == deal["owner"]:
    raise ValueError("This person already owns the opportunity")
kind = "lead_assignment" if deal["stage"] == "lead" else "deal_owner"
change = event(kind, {"opportunity_id": deal["id"]}, deal["owner"], owner, text("reason"), rules)
insert("change_event", [change])
# The first assignee is part of the original lead and never changes again.
values = {"owner": owner, "last_event_id": change["id"]}
if kind == "lead_assignment" and not deal["first_assignee"]:
    values["first_assignee"] = owner
update("opportunity", values, unchanged(deal))
effective = took_effect("opportunity", deal, change["id"])
update("change_event", {"status": "effective" if effective else "not_applied"}, {"field": "id", "operator": "=", "value": change["id"]})
finish(effective, {"opportunity_id": deal["id"], "owner": owner, "event_id": change["id"]})
