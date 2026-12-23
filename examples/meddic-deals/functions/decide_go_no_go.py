# ontomato-python:2
import json
from query_runtime import insert, update
from changes import amount, finish, new_id, text, took_effect, unchanged, user
from gates import MET, load_one, review
from records import as_date

deal = load_one(text("opportunity_id"))
row, conclusion = deal.row, text("conclusion")
if conclusion not in ("go", "no_go") or not text("reason"):
    raise ValueError("A decision needs go or no_go and a written reason")
if row["status"] != "active" or row["stage"] == "lead":
    raise ValueError("Only an active opportunity can be decided")
checks = {key: check for key, check in review(deal, "go_no_go").items() if key != "our_decision"}
days, cost, review_on = amount("days_cap"), amount("cost_cap"), as_date(text("review_on"))
if conclusion == "go":
    if row["stage"] not in ("go_no_go", "validate"):
        raise ValueError("Go is decided at the go or no-go step, or adjusted during validation")
    missing = [key for key, check in checks.items() if check[2] != MET]
    if missing:
        raise ValueError("The customer side is not met yet: " + ", ".join(missing))
    if days == 0:
        raise ValueError("Go needs a limit for person-days")
    if not text("validation_goal") or not text("scope") or not review_on or review_on <= deal.today:
        raise ValueError("Go needs a validation goal, a scope and a review date in the future")
# Every decision and every adjustment is a new record. The opportunity points at the one in force.
decision_id = new_id("decision")
insert("go_decision", [{
    "id": decision_id, "opportunity_id": row["id"], "conclusion": conclusion, "reason": text("reason"), "decided_by": user(),
    "decided_on": deal.today.isoformat(), "customer_basis": json.dumps({key: {"state": c[2], "record": c[4]} for key, c in checks.items()}),
    "validation_goal": text("validation_goal") or None, "scope": text("scope") or None, "days_cap": float(days), "cost_cap": float(cost), "currency": row["currency"],
    "review_on": review_on.isoformat() if review_on else None, "previous_id": row["last_decision_id"], "rule_version": deal.rules["id"],
    "last_task_id": None, "status": "pending"}])
update("opportunity", {"last_decision_id": decision_id}, unchanged(row, "last_decision_id"))
effective = took_effect("opportunity", row, decision_id, "last_decision_id")
update("go_decision", {"status": "effective" if effective else "not_applied"}, {"field": "id", "operator": "=", "value": decision_id})
finish(effective, {"opportunity_id": row["id"], "conclusion": conclusion, "decision_id": decision_id})
