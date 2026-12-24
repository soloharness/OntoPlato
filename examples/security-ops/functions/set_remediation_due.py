# ontomato-python:2
from query_runtime import insert, update
from changes import actor, by_id, day, decision, finish, needed, text, took_effect, unchanged
from findings import Findings
from records import Rules

rules = Rules()
actor(rules, "vulnerability_manager", "security_manager")
findings = Findings(rules, ("id", "=", text("finding_id")))
finding = findings.rows.get(text("finding_id"))
if not finding or finding["status"] not in ("open", "in_treatment"):
    raise ValueError("Choose a readable finding that is open or in treatment")
due = findings.due(finding)
if not due["on"]:
    raise ValueError("No rule gives a last day. Unconfirmed: " + ", ".join(sorted(due["missing"])))
wanted = day("due_on", "the last day") if text("due_on") else due["on"]
if wanted > due["on"]:
    raise ValueError("The last day by %s is %s. A later day needs an exception." % (due["rule"], due["on"]))
if text("due_on") and wanted < rules.today:
    raise ValueError("This day is over")
reason = needed("reason", "a reason")

change = decision(rules, "set_remediation_due", str(finding["due_on"] or "not set")[:10], wanted.isoformat(), reason, finding=finding["id"], used=[due["rule"]])
insert("decision_record", [change])
update("finding", {"due_on": wanted.isoformat(), "last_decision_id": change["id"]}, unchanged(finding))
effective = took_effect("finding", finding, change)
update("decision_record", {"status": "effective" if effective else "not_applied"}, by_id(change["id"]))
finish(effective, {"finding_id": finding["id"], "due_on": wanted.isoformat(), "decision_id": change["id"]})
