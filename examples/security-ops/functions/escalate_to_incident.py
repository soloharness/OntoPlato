# ontomato-python:2
from query_runtime import insert, update
from alerts import ALERT
from changes import active_person, actor, by_id, decision, finish, needed, new_id, open_incident, text, took_effect, unchanged
from findings import UNRESOLVED, Findings
from records import Rules, moment, read_one, stamp

rules = Rules()
actor(rules, "analyst", "incident_lead", "security_manager")
alert = read_one("alert", ALERT, text("alert_id"))
if alert["status"] != "open":
    raise ValueError("Only an open alert can become part of an incident")
reason, created = needed("reason", "a reason"), None
if text("incident_id"):
    incident_id = open_incident(text("incident_id"))["id"]
else:
    lead = needed("lead", "the person who leads the incident")
    if active_person(rules, lead)["role"] not in ("incident_lead", "security_manager"):
        raise ValueError("This person cannot lead an incident")
    noticed, raised = moment(text("noticed_at"), "Noticed at") or rules.now, moment(alert["raised_at"], "Raised at")
    if noticed > rules.now or raised and noticed < raised:
        raise ValueError("The incident was noticed between the alert and now")
    incident_id = new_id("incident")
    # Facts stay empty until somebody confirms them. Empty means unconfirmed, not zero.
    created = {"id": incident_id, "title": needed("title", "a title"), "status": "open", "severity": None, "lead": lead, "main_asset_id": alert["asset_id"], "entry_finding_id": None,
               "noticed_at": stamp(noticed), "outage_minutes": None, "people_leaked": None, "direct_loss": None, "loss_currency": None, "root_cause": None, "lessons": None, "closed_on": None, "last_decision_id": None}

change = decision(rules, "escalate_alert", "open", "escalated", reason, alert=alert["id"], incident=incident_id)
if created:
    # Until the alert is won, the incident is marked as not applied, so nobody works on it by mistake.
    insert("incident", [{**created, "status": "not_applied"}])
insert("decision_record", [change])
update("alert", {"status": "escalated", "incident_id": incident_id, "last_decision_id": change["id"]}, unchanged(alert))
effective = took_effect("alert", alert, change)
if effective and created:
    update("incident", {"status": "open", "last_decision_id": change["id"]}, by_id(incident_id))
update("decision_record", {"status": "effective" if effective else "not_applied"}, by_id(change["id"]))
findings = Findings(rules, ("asset_id", "=", alert["asset_id"]), ("status", "in", list(UNRESOLVED))) if alert["asset_id"] else None
finish(effective, {"incident_id": incident_id, "alert_id": alert["id"], "new_incident": bool(created), "decision_id": change["id"],
                   "possible_ways_in": [f["id"] for f in findings.rows.values() if findings.dangerous(f)] if findings else []})
