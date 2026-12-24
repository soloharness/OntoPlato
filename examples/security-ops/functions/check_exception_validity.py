# ontomato-python:2
import json

from findings import UNRESOLVED, Findings
from records import Rules, as_date, read

EXPLAINED = {"waiting": "Waits for a decision by a second person", "expired": "The permission has ended, but the finding is still open", "basis_changed": "Attackers have started to use the vulnerability since the permission",
             "self_approved": "Nobody other than the requester approved it", "too_long": "It lasts longer than the rules allow", "ending_soon": "Ends within two weeks", "valid": "Still holds"}
ORDER = list(EXPLAINED)
rules = Rules()
findings = Findings(rules, ("status", "in", list(UNRESOLVED)))
used = {}
for case in read("incident", ["entry_finding_id"]):
    used.setdefault(case["entry_finding_id"], []).append(case["id"])
rows = []
for exception in (row for group in findings.exceptions.values() for row in group):
    state, problems = findings.exception_state(exception)
    if state not in EXPLAINED:
        continue
    until = as_date(exception["valid_until"])
    rows.append({"exception_id": exception["id"], "finding_id": exception["finding_id"], "state": state, "problems": ", ".join(problems) or None, "explanation": "; ".join(EXPLAINED[p] for p in problems or [state]),
                 "valid_until": until.isoformat() if until else None, "days_left": (until - rules.today).days if until else None, "reason": exception["reason"], "compensation": exception["compensation"],
                 "requested_by": exception["requested_by"], "decided_by": exception["decided_by"], "decided_on": str(exception["decided_on"])[:10] if exception["decided_on"] else None,
                 "way_into_incidents": ", ".join(used.get(exception["finding_id"], [])) or None})
rows.sort(key=lambda row: (not row["way_into_incidents"], not row["problems"], ORDER.index(row["state"]), row["exception_id"]))
print(json.dumps({"answer": rows}, ensure_ascii=False))
