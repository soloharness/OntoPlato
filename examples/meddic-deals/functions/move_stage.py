# ontomato-python:2
from query_runtime import insert, update
from changes import event, finish, text, took_effect, unchanged, user
from gates import MET, STEPS, load_one, review

deal = load_one(text("opportunity_id"))
row, target, today = deal.row, text("to_stage"), deal.today.isoformat()
stages = ["lead"] + STEPS
if row["status"] != "active" or target not in STEPS:
    raise ValueError("The opportunity must be active and the stage one of: " + ", ".join(STEPS))
steps = stages.index(target) - stages.index(row["stage"])
if steps == 0 or steps > 1:
    raise ValueError("Move forward one stage at a time")
values, basis = {"stage": target}, None
if row["stage"] == "lead":
    # Accepting a lead keeps the same record, so the original inquiry stays with the deal until it is signed or lost.
    if row["candidate_status"] != "confirmed" or not row["organization_id"] or row["owner"] != user():
        raise ValueError("The owner accepts the lead, after the customer has been confirmed")
    values.update(accepted_by=user(), accepted_on=today)
elif steps == 1:
    checks = review(deal, row["stage"])
    missing = [key for key, check in checks.items() if check[2] != MET]
    if missing:
        raise ValueError("Not met yet: " + ", ".join(missing))
    basis = {key: check[4] or check[3] for key, check in checks.items()}
    if row["stage"] == "discovery" and not row["qualified_on"]:
        values["qualified_on"] = today
change = event("stage", {"opportunity_id": row["id"]}, row["stage"], target, text("reason"), deal.rules, basis)
insert("change_event", [change])
update("opportunity", {**values, "last_event_id": change["id"]}, unchanged(row))
effective = took_effect("opportunity", row, change["id"])
update("change_event", {"status": "effective" if effective else "not_applied"}, {"field": "id", "operator": "=", "value": change["id"]})
finish(effective, {"opportunity_id": row["id"], "from": row["stage"], "to": target, "event_id": change["id"]})
