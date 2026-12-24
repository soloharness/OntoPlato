# ontomato-python:2
from query_runtime import insert, update
from alerts import ALERT
from changes import actor, by_id, chosen, decision, finish, needed, text, took_effect, unchanged
from closure import evidence_for, readiness, require
from records import Rules, read_one

rules = Rules()
actor(rules, "analyst", "incident_lead", "security_manager")
alert = read_one("alert", ALERT, text("alert_id"))
if alert["status"] != "open":
    raise ValueError("Only an open alert can be closed")
conclusion, reason = chosen("conclusion", "false_positive", "expected_activity"), needed("reason", "a reason")
require(readiness(rules, "alert", alert["id"]))
proof = next((e["id"] for e in reversed(evidence_for("alert_id", alert["id"])) if e["result"] in ("harmless", "clean")), None)

change = decision(rules, "close_alert", "open", "closed: " + conclusion, reason, alert=alert["id"], evidence=proof)
insert("decision_record", [change])
update("alert", {"status": "closed", "conclusion": conclusion, "last_decision_id": change["id"]}, unchanged(alert))
effective = took_effect("alert", alert, change)
update("decision_record", {"status": "effective" if effective else "not_applied"}, by_id(change["id"]))
finish(effective, {"alert_id": alert["id"], "status": "closed", "conclusion": conclusion, "decision_id": change["id"]})
