# ontomato-python:2
import json
from gates import MET, OPPORTUNITY, in_pipeline, load, review
from records import number, policy, read

rules, groups = policy(), {}
rows = [r for status in ("active", "nurturing") for r in read("opportunity", OPPORTUNITY, ("status", "=", status))]
for deal in load([r for r in rows if in_pipeline(r)], rules):
    deal.row["confirmed"] = review(deal, "go_no_go")["buyer_priority"][2] == MET
for row in rows:
    group = ("pipeline: " + (row["forecast_category"] or "no forecast")) if in_pipeline(row) else \
        "nurturing" if row["status"] == "nurturing" else "lead" if row["stage"] == "lead" else "not qualified"
    groups.setdefault((row["currency"] or "no amount", group), []).append(row)
print(json.dumps({"answer": [
    {"currency": currency, "group": group, "deal_count": len(members), "amount": float(sum(number(r["amount"]) for r in members)),
     "buyer_confirmed_amount": float(sum(number(r["amount"]) for r in members if r.get("confirmed"))),
     "opportunities": ", ".join(sorted(r["id"] for r in members))}
    for (currency, group), members in sorted(groups.items())
]}, ensure_ascii=False))
