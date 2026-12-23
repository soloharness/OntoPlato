# ontomato-python:2
from query_runtime import insert, update
from changes import by_id, decision, finish, needed, text, took_effect, unchanged
from records import triage_rules
from triage import REASONS, Triage

rules = triage_rules()
triage = Triage(rules)
claim = triage.network.claims.get(text("claim_id"))
if not claim or claim["status"] != "open":
    raise ValueError("Only an open, readable claim within the link period can be routed")
route = text("route")
if route not in ("fast_track", "manual_review"):
    raise ValueError("The route must be fast_track or manual_review. Use Open Investigation to investigate a claim.")
if triage.under_investigation(claim):
    raise ValueError("Close the investigation first")
if route == claim["route"]:
    raise ValueError("The claim is already on this route")
reasons = triage.reasons(claim)
if route == "fast_track" and reasons:
    raise ValueError("Not eligible for the fast track: " + "; ".join(REASONS[code] for code in reasons))
change = decision(claim, "route", route, needed("reason", "a reason"), rules, reasons)
insert("triage_decision", [change])
update("claim", {"route": route, "last_decision_id": change["id"]}, unchanged(claim))
effective = took_effect("claim", claim, change["id"])
update("triage_decision", {"status": "effective" if effective else "not_applied"}, by_id(change["id"]))
finish(effective, {"claim_id": claim["id"], "route": route, "decision_id": change["id"]})
