# ontomato-python:2
from query_runtime import insert, update
from changes import by_id, decision, employee, finish, needed, new_id, text, took_effect, unchanged, user
from records import triage_rules
from triage import Triage

MOST_CLAIMS = 40
rules = triage_rules()
triage = Triage(rules)
claims = triage.network.claims
start = claims.get(text("claim_id"))
if not start or start["status"] != "open" or triage.under_investigation(start):
    raise ValueError("Choose an open, readable claim that is not under investigation yet")
scope = text("scope")
if scope not in ("group", "claim"):
    raise ValueError("The scope must be group or claim")
question, investigator = needed("question", "the question the investigation has to answer"), employee(text("investigator"), "investigator", rules["today"])
codes = triage.reasons(start)
members = [start]
if scope == "group":
    if "LINKED_GROUP" not in codes:
        raise ValueError("This claim is not part of a linked group; investigate the claim alone")
    # Claims that were cleared earlier, or are being investigated already, stay where they are.
    members += [claims[c] for c in triage.group_of[start["id"]] if c != start["id"] and claims[c]["status"] == "open"
                and not triage.under_investigation(claims[c]) and "LINKED_GROUP" in triage.reasons(claims[c])]
if len(members) > MOST_CLAIMS:
    raise ValueError("This group has %d open claims. Say what its shared contacts are first, or investigate single claims." % len(members))

case = {"id": new_id("investigation"), "question": question, "investigator": investigator, "opened_by": user(), "opened_on": rules["today"].isoformat(),
        "reason_codes": ", ".join(codes) or None, "status": "pending", "outcome": None, "findings": None, "closed_by": None, "closed_on": None, "closing_id": None}
changes = [(claim, decision(claim, "investigate", "investigation", question, rules, triage.reasons(claim), case["id"])) for claim in members]
insert("investigation", [case])
insert("triage_decision", [change for _, change in changes])
moved = []
for claim, change in changes:
    update("claim", {"route": "investigation", "investigation_id": case["id"], "investigation_outcome": None, "last_decision_id": change["id"]}, unchanged(claim))
    effective = took_effect("claim", claim, change["id"])
    update("triage_decision", {"status": "effective" if effective else "not_applied"}, by_id(change["id"]))
    if effective:
        moved.append(claim["id"])
update("investigation", {"status": "open" if moved else "not_applied"}, by_id(case["id"]))
finish(bool(moved), {"investigation_id": case["id"], "claims": moved, "changed_meanwhile": [c["id"] for c in members if c["id"] not in moved],
                     "already_paid": [c for c in triage.group_of.get(start["id"], []) if scope == "group" and claims[c]["status"] == "paid"]})
