# ontomato-python:2
import json
from query_runtime import insert, update
from changes import amount, event, finish, text, took_effect, unchanged
from gates import OPPORTUNITY, in_pipeline
from records import as_date, number, policy, read_one

rules = policy()
deal = read_one("opportunity", OPPORTUNITY, text("opportunity_id"))
if not in_pipeline(deal):
    raise ValueError("Only an active, qualified opportunity has a forecast")
category, value, close_on = text("forecast_category"), amount("amount"), as_date(text("close_on"))
if category not in ("commit", "upside", "downside") or value == 0:
    raise ValueError("The forecast needs commit, upside or downside and a positive amount")
if not close_on or close_on < rules["today"]:
    raise ValueError("The expected close date cannot be in the past")
new = {"forecast_category": category, "amount": float(value), "close_on": close_on.isoformat()}
old = {"forecast_category": deal["forecast_category"], "amount": float(number(deal["amount"])), "close_on": str(deal["close_on"] or "")[:10]}
if new == old:
    raise ValueError("Nothing changed")
change = event("forecast", {"opportunity_id": deal["id"]}, json.dumps(old), json.dumps(new), text("reason"), rules)
insert("change_event", [change])
update("opportunity", {**new, "last_event_id": change["id"]}, unchanged(deal))
effective = took_effect("opportunity", deal, change["id"])
update("change_event", {"status": "effective" if effective else "not_applied"}, {"field": "id", "operator": "=", "value": change["id"]})
finish(effective, {"opportunity_id": deal["id"], **new, "event_id": change["id"]})
