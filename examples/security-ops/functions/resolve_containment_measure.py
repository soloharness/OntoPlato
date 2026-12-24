# ontomato-python:2
from query_runtime import insert, update
from changes import actor, by_id, chosen, containment_end, decision, finish, needed, open_incident, owner, task, text, took_effect, unchanged
from closure import MEASURE, readiness, require
from records import Rules, read_one, stamp

rules = Rules()
measure = read_one("containment_measure", MEASURE, text("measure_id"))
answer, reason, used = chosen("answer", "lifted", "extended", "permanent"), needed("reason", "a reason"), []
actor(rules, *(("security_manager",) if answer == "permanent" else ("incident_lead", "security_manager")))
if measure["status"] != "ordered":
    raise ValueError("This measure is no longer in force")
incident, work, changed = open_incident(measure["incident_id"]), None, {"status": answer}
if answer == "extended":
    until, rule_id = containment_end(rules)
    changed, used = {"valid_until": until}, [rule_id]
else:
    if answer == "lifted":
        require(readiness(rules, "containment_measure", measure["id"]))
    work = ("undo", owner(rules), measure["undo"]) if answer == "lifted" else ("make_permanent", owner(rules), needed("instruction", "what replaces the temporary measure"))

change = decision(rules, "resolve_containment", "%s %s" % (measure["kind"], measure["asset_id"] or measure["account_id"]), answer, reason, incident=incident["id"], used=used)
insert("decision_record", [change])
update("incident", {"last_decision_id": change["id"]}, unchanged(incident))
effective = took_effect("incident", incident, change)
if effective:
    update("containment_measure", changed, by_id(measure["id"]))
    if work:
        insert("remediation_task", [task(work[0], change, work[1], work[2], stamp(rules.now))])
update("decision_record", {"status": "effective" if effective else "not_applied"}, by_id(change["id"]))
finish(effective, {"measure_id": measure["id"], "answer": answer, "valid_until": changed.get("valid_until"), "carried_out": "no, a task was recorded" if work else None, "decision_id": change["id"]})
