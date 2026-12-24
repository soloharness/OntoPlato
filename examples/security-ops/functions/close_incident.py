# ontomato-python:2
from query_runtime import insert, update
from changes import actor, by_id, decision, finish, needed, open_incident, text, took_effect, unchanged
from closure import readiness, require
from records import Rules, read

rules = Rules()
incident = open_incident(text("incident_id"))
actor(rules, *(("security_manager",) if int(incident["severity"] or 1) <= 2 else ("incident_lead", "security_manager")))
require(readiness(rules, "incident", incident["id"]))
cause, lessons = needed("root_cause", "the root cause"), needed("lessons", "what changes because of it")

change = decision(rules, "close_incident", "open", "closed", cause, incident=incident["id"])
insert("decision_record", [change])
update("incident", {"status": "closed", "root_cause": cause, "lessons": lessons, "closed_on": rules.today.isoformat(), "last_decision_id": change["id"]}, unchanged(incident))
effective = took_effect("incident", incident, change)
alerts = [a["id"] for a in read("alert", ["status"], ("incident_id", "=", incident["id"])) if a["status"] == "escalated"] if effective else []
for alert_id in alerts:
    update("alert", {"status": "closed", "conclusion": "handled", "last_decision_id": change["id"]}, by_id(alert_id))
update("decision_record", {"status": "effective" if effective else "not_applied"}, by_id(change["id"]))
finish(effective, {"incident_id": incident["id"], "status": "closed", "alerts": alerts, "decision_id": change["id"]})
