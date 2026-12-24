# ontomato-python:2
from query_runtime import insert, update
from changes import actor, by_id, chosen, decision, finish, needed, text, took_effect, unchanged, user
from findings import EXCEPTION, UNRESOLVED, Findings, exploited, longest_exception
from records import Rules, as_date, read_one

rules = Rules()
actor(rules, "risk_owner", "security_manager")
exception = read_one("exception", EXCEPTION, text("exception_id"))
answer, reason, used = chosen("answer", "granted", "rejected", "ended"), needed("reason", "a reason"), []
if exception["status"] != ("granted" if answer == "ended" else "requested"):
    raise ValueError("This exception is %s" % exception["status"])
findings = Findings(rules, ("id", "=", exception["finding_id"]))
finding = findings.rows.get(exception["finding_id"])
if not finding or finding["status"] not in UNRESOLVED:
    raise ValueError("The finding is closed or not readable")
if answer == "granted":
    if user() == exception["requested_by"]:
        raise ValueError("Somebody other than the requester has to decide")
    # Attackers may have started to use the vulnerability since the request.
    longest, rule_id = longest_exception(rules, exploited(findings.vulnerability(finding), rules.today))
    until, used = as_date(exception["valid_until"]), [rule_id]
    if not until or not 0 <= (until - rules.today).days <= longest:
        raise ValueError("This exception may last %d days from today at most" % longest)

status = "accepted" if answer == "granted" else "open"
change = decision(rules, "grant_exception", finding["status"], status, reason, finding=finding["id"], used=used)
insert("decision_record", [change])
update("finding", {"status": status, "treatment": "accept" if answer == "granted" else None, "last_decision_id": change["id"]}, unchanged(finding))
effective = took_effect("finding", finding, change)
if effective:
    # An ended exception keeps the names of those who granted it. The new decision has its own record.
    update("exception", {"status": answer} if answer == "ended" else {"status": answer, "decided_by": user(), "decided_on": rules.today.isoformat()}, by_id(exception["id"]))
update("decision_record", {"status": "effective" if effective else "not_applied"}, by_id(change["id"]))
finish(effective, {"exception_id": exception["id"], "finding_id": finding["id"], "answer": answer, "finding_status": status, "decision_id": change["id"]})
