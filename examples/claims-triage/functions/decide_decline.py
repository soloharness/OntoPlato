# ontomato-python:2
from query_runtime import insert, update
from changes import by_id, decision, finish, needed, text, took_effect, unchanged, user
from records import read_one, triage_rules

rules = triage_rules()
proposal = read_one("decline_proposal", ["claim_id", "clause_id", "customer_note", "proposed_by", "status"], text("proposal_id"))
if proposal["status"] != "proposed":
    raise ValueError("This proposal is not waiting for a decision")
claim = read_one("claim", ["status", "route", "handler", "investigation_outcome", "last_decision_id", "last_decline_id"], proposal["claim_id"])
if claim["status"] != "open" or claim["last_decline_id"] != proposal["id"]:
    raise ValueError("The claim has changed since the proposal")
if claim["route"] == "investigation" and not claim["investigation_outcome"]:
    raise ValueError("Close the investigation first")
answer, note = text("answer"), needed("note", "a reason for the decision")
if answer not in ("confirmed", "rejected"):
    raise ValueError("The answer must be confirmed or rejected")
if answer == "confirmed" and user() in (proposal["proposed_by"], claim["handler"]):
    raise ValueError("Somebody other than the handler and the person who proposed it has to confirm")
change = decision(claim, "decline" if answer == "confirmed" else "keep", claim["route"], note, rules, [])
insert("triage_decision", [change])
update("claim", {"status": "declined" if answer == "confirmed" else "open", "last_decision_id": change["id"]}, unchanged(claim))
effective = took_effect("claim", claim, change["id"])
update("triage_decision", {"status": "effective" if effective else "not_applied"}, by_id(change["id"]))
if effective:
    update("decline_proposal", {"status": answer, "decided_by": user(), "decided_on": rules["today"].isoformat(), "decision_note": note}, by_id(proposal["id"]))
finish(effective, {"claim_id": claim["id"], "answer": answer, "decision_id": change["id"], "customer_note": proposal["customer_note"] if answer == "confirmed" else None})
