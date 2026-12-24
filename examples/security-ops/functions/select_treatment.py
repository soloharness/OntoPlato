# ontomato-python:2
from query_runtime import insert, update
from changes import actor, by_id, chosen, day, decision, finish, needed, new_id, owner, task, text, took_effect, unchanged, user
from closure import evidence_for
from facts import NO
from findings import UNRESOLVED, Findings, exploited, longest_exception
from records import Rules, read

rules = Rules()
actor(rules, "vulnerability_manager", "security_manager")
findings = Findings(rules, ("id", "=", text("finding_id")))
finding = findings.rows.get(text("finding_id"))
if not finding or finding["status"] not in UNRESOLVED:
    raise ValueError("Choose a readable finding that is not closed")
earlier = findings.exceptions.get(finding["id"], [])
if any(row["status"] == "requested" for row in earlier):
    raise ValueError("An exception is waiting for a decision. Decide it first.")
treatment = chosen("treatment", "fix", "mitigate", "retire", "accept", "not_applicable")
reason, due = needed("reason", "a reason"), findings.due(finding)
assignee = request = proof = None
status, used = finding["status"], [due["rule"]] if due["rule"] else []
if treatment == "accept":
    until, compensation = day("valid_until", "the last day of the exception"), needed("compensation", "what protects the asset meanwhile")
    longest, rule_id = longest_exception(rules, exploited(findings.vulnerability(finding), rules.today))
    if not 0 <= (until - rules.today).days <= longest:
        raise ValueError("An exception may last %d days at most" % longest)
    status, used = "open", [rule_id]
    request = {"id": new_id("exception"), "finding_id": finding["id"], "reason": reason, "compensation": compensation, "requested_by": user(), "requested_on": rules.today.isoformat(),
               "valid_until": until.isoformat(), "status": "requested", "decided_by": None, "decided_on": None}
elif treatment == "not_applicable":
    proof = next((e["id"] for e in reversed(evidence_for("finding_id", finding["id"])) if e["result"] == "not_affected"), None)
    answer, why = findings.affected(finding)
    if answer != NO and not proof:
        raise ValueError("Nothing shows that the asset is not affected. " + why)
    status = "not_applicable"
else:
    assignee, instruction, status = owner(rules), needed("instruction", "what has to be done"), "in_treatment"

change = decision(rules, "select_treatment", finding["status"], "accept requested" if request else "%s: %s" % (status, treatment), reason, finding=finding["id"], evidence=proof, used=used)
insert("decision_record", [change])
update("finding", {"status": status, "treatment": treatment, "last_decision_id": change["id"]}, unchanged(finding))
effective = took_effect("finding", finding, change)
result = {"finding_id": finding["id"], "status": status, "treatment": treatment, "decision_id": change["id"]}
if effective:
    # The new treatment replaces the old one, so old tasks and permissions end here.
    for row in read("remediation_task", ["status"], ("finding_id", "=", finding["id"]), ("status", "=", "to_do")):
        update("remediation_task", {"status": "cancelled"}, by_id(row["id"]))
    for row in earlier:
        if row["status"] == "granted":
            update("exception", {"status": "ended"}, by_id(row["id"]))
    if request:
        insert("exception", [request])
        result["exception_id"] = request["id"]
    if assignee:
        last_day = max(findings.deadline(finding) or rules.today, rules.today).isoformat()
        work = task(treatment, change, assignee, instruction, last_day)
        insert("remediation_task", [work])
        result.update(task_id=work["id"], due_at=last_day)
update("decision_record", {"status": "effective" if effective else "not_applied"}, by_id(change["id"]))
finish(effective, result)
