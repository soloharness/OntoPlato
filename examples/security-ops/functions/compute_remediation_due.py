# ontomato-python:2
import json

from query_runtime import parameters
from facts import listed
from findings import UNRESOLVED, Findings
from records import Rules, as_date

rules, wanted = Rules(), str(parameters.get("finding_id") or "").strip()
findings = Findings(rules, ("id", "=", wanted) if wanted else ("status", "in", list(UNRESOLVED)))
if wanted and not findings.rows:
    raise ValueError("This finding does not exist or is not readable")
names, rows = {rule["id"]: rule["name"] for rule in rules.rows}, []
for finding in findings.rows.values():
    due, recorded = findings.due(finding), as_date(finding["due_on"])
    rows.append({"finding_id": finding["id"], "due_by_rule": due["on"].isoformat() if due["on"] else "unconfirmed", "days_left": (due["on"] - rules.today).days if due["on"] else None,
                 "rule_id": due["rule"], "rule": names.get(due["rule"]), "recorded_due": recorded.isoformat() if recorded else None,
                 "recorded_too_late": "yes" if recorded and due["on"] and recorded > due["on"] else "no", "missing_facts": listed(due["missing"])})
print(json.dumps({"answer": rows}, ensure_ascii=False))
