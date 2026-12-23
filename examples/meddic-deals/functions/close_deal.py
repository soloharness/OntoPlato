# ontomato-python:2
from query_runtime import insert, update
from changes import event, finish, text, took_effect, unchanged
from gates import MET, load_one, review
from records import read_one

deal = load_one(text("opportunity_id"))
row, outcome, basis = deal.row, text("outcome"), None
allowed = ("invalid", "merged") if row["stage"] == "lead" else ("won", "lost", "abandoned")
if row["status"] != "active" or outcome not in allowed:
    raise ValueError("An open lead closes as invalid or merged, an open deal as won, lost or abandoned")
values = {"status": outcome, "closed_on": deal.today.isoformat(), "close_reason": text("reason"), "lost_to": text("lost_to") or None}
if outcome == "won":
    checks = {key: check for key, check in review(deal, "negotiate").items() if key in ("contract_reviewed", "order_check", "contract_signed")}
    missing = [key for key, check in checks.items() if check[2] != MET]
    if missing:
        raise ValueError("A deal is won when the reviewed contract is signed. Not met yet: " + ", ".join(missing))
    basis = {key: check[4] for key, check in checks.items()}
if outcome == "merged":
    # The merged lead keeps its own inquiry date, source and assignee.
    into = read_one("opportunity", ["organization_id", "status"], text("merged_into_id"))
    if into["id"] == row["id"] or into["status"] != "active" or not into["organization_id"]:
        raise ValueError("Merge into another open opportunity with a confirmed customer")
    if row["organization_id"] and row["organization_id"] != into["organization_id"]:
        raise ValueError("The two records belong to different customers")
    values.update(merged_into_id=into["id"], organization_id=into["organization_id"], candidate_status="confirmed")
change = event("close", {"opportunity_id": row["id"]}, "active", outcome, text("reason"), deal.rules, basis)
insert("change_event", [change])
update("opportunity", {**values, "last_event_id": change["id"]}, unchanged(row))
effective = took_effect("opportunity", row, change["id"])
update("change_event", {"status": "effective" if effective else "not_applied"}, {"field": "id", "operator": "=", "value": change["id"]})
finish(effective, {"opportunity_id": row["id"], "outcome": outcome, "event_id": change["id"]})
