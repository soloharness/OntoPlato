# ontomato-python:2
from query_runtime import insert, update
from changes import by_id, decision, finish, needed, task, text, took_effect, unchanged
from containment import plan
from facts import Landscape
from records import Rules, read_one

rules = Rules()
target = read_one("account", ["name", "system_id", "status"], text("account_id"))
if target["status"] != "active":
    raise ValueError("This account is not active")
landscape = Landscape()
systems = [target["system_id"]]
incident, measure, rule_id, assignee, critical = plan(rules, landscape, "suspend", "account_id", target, systems)
reason = needed("reason", "a reason")

change = decision(rules, "suspend_account", "not contained", "suspend " + target["id"], reason, incident=incident["id"], used=[rule_id])
insert("decision_record", [change])
update("incident", {"last_decision_id": change["id"]}, unchanged(incident))
effective = took_effect("incident", incident, change)
if effective:
    insert("containment_measure", [measure])
    # OntoPlato switches nothing off. A person or your own system carries out the task.
    insert("remediation_task", [task("suspend", change, assignee, "Suspend %s. Way back: %s" % (target["name"], measure["undo"]), measure["starts_at"])])
update("decision_record", {"status": "effective" if effective else "not_applied"}, by_id(change["id"]))
finish(effective, {"incident_id": incident["id"], "measure_id": measure["id"], "valid_until": measure["valid_until"], "critical_systems": critical, "carried_out": "no, a task was recorded", "decision_id": change["id"]})
