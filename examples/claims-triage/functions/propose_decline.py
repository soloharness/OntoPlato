# ontomato-python:2
from query_runtime import insert, update
from changes import by_id, finish, needed, new_id, text, took_effect, unchanged, user
from records import read_one, triage_rules

rules = triage_rules()
claim = read_one("claim", ["policy_id", "status", "route", "investigation_outcome", "last_decline_id"], text("claim_id"))
if claim["status"] != "open":
    raise ValueError("Only an open claim can be declined")
if claim["route"] == "investigation" and not claim["investigation_outcome"]:
    raise ValueError("Close the investigation first")
if claim["last_decline_id"] and read_one("decline_proposal", ["status"], claim["last_decline_id"])["status"] == "proposed":
    raise ValueError("A proposal for this claim is waiting for a decision")
clause = read_one("policy_clause", ["product", "number", "title"], text("clause_id"))
if clause["product"] != read_one("insurance_policy", ["product"], claim["policy_id"])["product"]:
    raise ValueError("This clause belongs to another product")
proposal = {"id": new_id("decline"), "claim_id": claim["id"], "clause_id": clause["id"], "facts": needed("facts", "the facts that meet the clause"),
            "customer_note": needed("customer_note", "the explanation for the customer"), "proposed_by": user(), "proposed_on": rules["today"].isoformat(),
            "decided_by": None, "decided_on": None, "decision_note": None, "status": "pending"}
insert("decline_proposal", [proposal])
update("claim", {"last_decline_id": proposal["id"]}, unchanged(claim, "last_decline_id"))
effective = took_effect("claim", claim, proposal["id"], "last_decline_id")
update("decline_proposal", {"status": "proposed" if effective else "not_applied"}, by_id(proposal["id"]))
finish(effective, {"proposal_id": proposal["id"], "claim_id": claim["id"], "clause": "%s %s" % (clause["number"], clause["title"]), "status": "waiting for a second person"})
