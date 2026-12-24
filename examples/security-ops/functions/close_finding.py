# ontomato-python:2
from query_runtime import insert, update
from changes import actor, by_id, decision, finish, needed, text, took_effect, unchanged
from closure import evidence_for, readiness, require
from findings import FINDING
from records import Rules, read_one

rules = Rules()
actor(rules, "vulnerability_manager", "security_manager")
finding = read_one("finding", FINDING, text("finding_id"))
if finding["status"] != "in_treatment":
    raise ValueError("Only a finding in treatment can be closed")
require(readiness(rules, "finding", finding["id"]))
reason, proof = needed("reason", "a reason"), evidence_for("finding_id", finding["id"])

change = decision(rules, "close_finding", finding["status"], "closed", reason, finding=finding["id"], evidence=proof[-1]["id"])
insert("decision_record", [change])
update("finding", {"status": "closed", "last_decision_id": change["id"]}, unchanged(finding))
effective = took_effect("finding", finding, change)
update("decision_record", {"status": "effective" if effective else "not_applied"}, by_id(change["id"]))
finish(effective, {"finding_id": finding["id"], "status": "closed", "decision_id": change["id"]})
