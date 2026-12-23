# ontomato-python:2
import json
from attribution import Facts
from records import policy

facts, rows = Facts(policy()), []
for lead in facts.leads:
    seller = lead["first_assignee"] or lead["owner"]
    if seller and lead["stage"] == "lead" and lead["status"] == "active" and lead["candidate_status"] not in ("confirmed", "rejected"):
        for match in facts.lead_result(lead, seller):
            activity = match["visits"] + match["deals"]
            if activity:
                rows.append({"lead_id": lead["id"], "inquiry_unit": lead["inquiry_unit"], "inquiry_on": str(lead["inquiry_on"])[:10], "seller": seller,
                             "organization_id": match["customer"], "organization": facts.organizations[match["customer"]]["name"],
                             "match": match["basis"].replace("unconfirmed, ", ""), "contact_after": min(e[0] for e in activity).isoformat(),
                             "counted_as": facts.source(match["customer"], seller)["source"], "rule_version": facts.rules["id"]})
print(json.dumps({"answer": sorted(rows, key=lambda r: (r["seller"], r["inquiry_on"], r["organization_id"]))}, ensure_ascii=False))
