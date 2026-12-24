# ontomato-python:2
from query_runtime import insert, update
from changes import actor, by_id, chosen, decision, finish, needed, new_id, open_incident, owner, task, text, took_effect, unchanged, user
from facts import NO, UNCONFIRMED
from incidents import Incidents
from records import Rules, read, stamp

rules = Rules()
answer, reason = chosen("answer", "report", "clarify", "not_required"), needed("reason", "a reason")
actor(rules, *(("incident_lead", "security_manager") if answer == "clarify" else ("security_manager",)))
incidents = Incidents(rules, ("id", "=", open_incident(text("incident_id"))["id"]))
incident = incidents.rows[text("incident_id")]
duty = next((d for d in incidents.duties(incident) if d["rule"]["id"] == text("requirement_id")), None)
if not duty:
    raise ValueError("This is not a reporting rule in force")
if answer == "not_required" and duty["applies"] != NO:
    raise ValueError("Unconfirmed: %s. Clarify or report." % ", ".join(sorted(duty["missing"])) if duty["applies"] == UNCONFIRMED else "The rule applies, so the report is required")
rule = duty["rule"]
earlier = [o for o in read("reporting_obligation", ["status"], ("incident_id", "=", incident["id"]), ("requirement_id", "=", rule["id"])) if o["status"] != "superseded"]
if any(o["status"] == "to_report" for o in earlier):
    raise ValueError("The report was already decided")
work = None if answer == "not_required" else (owner(rules), needed("instruction", "what has to be reported or clarified"))
status = {"report": "to_report", "clarify": "to_clarify", "not_required": "not_required"}[answer]
obligation = {"id": new_id("obligation"), "incident_id": incident["id"], "requirement_id": rule["id"], "receiver": rule["receiver"], "due_at": stamp(duty["due"]), "status": status, "reason": reason, "decided_by": user(), "sent_at": None}

change = decision(rules, "decide_reporting", earlier[-1]["status"] if earlier else "undecided", answer, reason, incident=incident["id"], used=[rule["id"]])
insert("decision_record", [change])
update("incident", {"last_decision_id": change["id"]}, unchanged(incident))
effective = took_effect("incident", incident, change)
if effective:
    for old in earlier:
        update("reporting_obligation", {"status": "superseded"}, by_id(old["id"]))
    insert("reporting_obligation", [obligation])
    if work:
        # Nothing is sent from here. The clock keeps running while facts are being clarified.
        insert("remediation_task", [task("report" if answer == "report" else "clarify", change, work[0], work[1], obligation["due_at"])])
update("decision_record", {"status": "effective" if effective else "not_applied"}, by_id(change["id"]))
finish(effective, {"incident_id": incident["id"], "requirement_id": rule["id"], "status": status, "receiver": rule["receiver"], "due_at": obligation["due_at"], "sent": "no" if work else None, "decision_id": change["id"]})
