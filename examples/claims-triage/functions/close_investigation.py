# ontomato-python:2
from query_runtime import insert, update
from changes import by_id, decision, finish, needed, new_id, text, took_effect, unchanged, user
from records import read, read_one, triage_rules

rules = triage_rules()
case = read_one("investigation", ["status", "reason_codes", "closing_id"], text("investigation_id"))
if case["status"] != "open":
    raise ValueError("Only an open investigation can be closed")
outcome, findings = text("outcome"), needed("findings", "the findings")
if outcome not in ("confirmed", "unfounded", "inconclusive"):
    raise ValueError("The outcome must be confirmed, unfounded or inconclusive")
claims = read("claim", ["route", "status", "last_decision_id"], ("investigation_id", "=", case["id"]))
cleared = {c.strip() for c in text("cleared_claim_ids").split(",") if c.strip()}
if cleared - {c["id"] for c in claims}:
    raise ValueError("Not part of this investigation: " + ", ".join(sorted(cleared - {c["id"] for c in claims})))
if cleared and outcome != "confirmed":
    raise ValueError("Name cleared claims only if the suspicion was confirmed for the others")
if claims and cleared == {c["id"] for c in claims}:
    raise ValueError("If every claim was cleared, the outcome is unfounded")

closing_id = new_id("closing")
update("investigation", {"status": "closed", "outcome": outcome, "findings": findings, "closed_by": user(), "closed_on": rules["today"].isoformat(), "closing_id": closing_id},
       {"operator": "logic", "and": [by_id(case["id"]), {"field": "status", "operator": "=", "value": "open"}]})
if not took_effect("investigation", case, closing_id, "closing_id"):
    finish(False, {})
codes = [code for code in (case["reason_codes"] or "").split(", ") if code]
results, skipped = {}, []
for claim in claims:
    result = "unfounded" if claim["id"] in cleared else outcome
    change = decision(claim, "close_investigation", "manual_review", findings, rules, codes, case["id"])
    insert("triage_decision", [change])
    # Closing never pays or declines a claim. It goes back to a person.
    update("claim", {"route": "manual_review", "investigation_outcome": result, "last_decision_id": change["id"]}, unchanged(claim))
    effective = took_effect("claim", claim, change["id"])
    update("triage_decision", {"status": "effective" if effective else "not_applied"}, by_id(change["id"]))
    if effective:
        results[claim["id"]] = result
    else:
        skipped.append(claim["id"])
finish(True, {"investigation_id": case["id"], "outcome": outcome, "claims": results, "changed_meanwhile": skipped})
