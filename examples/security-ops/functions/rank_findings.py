# ontomato-python:2
import json
from datetime import date

from facts import NO, UNCONFIRMED, YES, listed
from findings import AFFECTED, UNRESOLVED, Findings
from records import Rules, read

REASONS = {"WAY_INTO_INCIDENT": "An open incident came in through it", "EXPLOITED": "Attackers use it", "INTERNET": "Reachable from the internet", "OVERDUE": "The last day is over",
           "CRITICAL_SYSTEM": "The system is critical", "PERMISSION_ENDED": "It was allowed to stay open, but the permission no longer holds", "WAITING_FOR_PERMISSION": "Somebody asked for an exception",
           "VERSION_UNCONFIRMED": "Nobody has confirmed the installed version", "ALREADY_FIXED": "The installed version is no longer affected"}
GROUPS = ["now", "this_week", "later", "verify"]
rules = Rules()
findings = Findings(rules, ("status", "in", list(UNRESOLVED)))
entries = {case["entry_finding_id"] for case in read("incident", ["entry_finding_id"], ("status", "=", "open"))}
rows = []
for finding in findings.rows.values():
    if findings.allowed_open(finding) and finding["id"] not in entries:
        continue
    facts, answer, due, last_day = findings.facts(finding), findings.affected(finding)[0], findings.due(finding), findings.deadline(finding)
    left = (last_day - rules.today).days if last_day else None
    tests = {"WAY_INTO_INCIDENT": finding["id"] in entries, "EXPLOITED": facts["exploited"] == YES, "INTERNET": facts["exposure"] == "internet", "OVERDUE": left is not None and left < 0,
             "CRITICAL_SYSTEM": facts["criticality"] == "high", "PERMISSION_ENDED": finding["status"] == "accepted" and not findings.allowed_open(finding),
             "WAITING_FOR_PERMISSION": any(e["status"] == "requested" for e in findings.exceptions.get(finding["id"], [])), "VERSION_UNCONFIRMED": answer == UNCONFIRMED, "ALREADY_FIXED": answer == NO}
    codes = [code for code, found in tests.items() if found]
    group = "verify" if answer == NO else "now" if finding["id"] in entries or left is None or left <= 0 else "this_week" if left <= 7 else "later"
    rows.append({"finding_id": finding["id"], "group": group, "asset": facts["asset"], "system": facts["system"], "vulnerability": findings.vulnerability(finding)["title"], "status": finding["status"],
                 "last_day": last_day.isoformat() if last_day else "unconfirmed", "days_left": left, "reason_codes": ", ".join(codes) or None, "explanation": "; ".join(REASONS[code] for code in codes) or "Nothing special; the usual period applies",
                 "affected": AFFECTED[answer], "missing_facts": listed(due["missing"])})
# No score: first the group, then the ways into incidents, then what attackers use, then the last day.
rows.sort(key=lambda row: (GROUPS.index(row["group"]), row["finding_id"] not in entries,
                           "EXPLOITED" not in (row["reason_codes"] or ""), row["days_left"] if row["days_left"] is not None else (date.min - rules.today).days, row["finding_id"]))
print(json.dumps({"answer": [{"rank": rank, **row} for rank, row in enumerate(rows, 1)]}, ensure_ascii=False))
