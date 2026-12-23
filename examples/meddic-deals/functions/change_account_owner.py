# ontomato-python:2
from query_runtime import insert, update
from changes import event, finish, salesperson, text, took_effect, unchanged
from records import policy, read_one

rules = policy()
customer = read_one("organization", ["account_owner", "last_event_id"], text("organization_id"))
owner = salesperson(text("owner"), rules["today"])
if owner == customer["account_owner"]:
    raise ValueError("This person already owns the account")
change = event("account_owner", {"organization_id": customer["id"]}, customer["account_owner"], owner, text("reason"), rules)
insert("change_event", [change])
update("organization", {"account_owner": owner, "last_event_id": change["id"]}, unchanged(customer))
effective = took_effect("organization", customer, change["id"])
update("change_event", {"status": "effective" if effective else "not_applied"}, {"field": "id", "operator": "=", "value": change["id"]})
finish(effective, {"organization_id": customer["id"], "account_owner": owner, "event_id": change["id"]})
