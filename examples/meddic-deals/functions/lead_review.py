# ontomato-python:2
import json
from query_runtime import parameters
from attribution import Facts, the_year
from records import as_date, policy

rules = policy()
year, facts, rows = the_year(parameters["year"], rules["today"]), Facts(rules), []
for seller in sorted(set(facts.leads_of) - {None}):
    leads = [lead for lead in facts.leads_of[seller] if as_date(lead["inquiry_on"]).year == year]
    results = [facts.lead_result(lead, seller) for lead in leads]
    if leads:
        rows.append({"seller": seller, "leads": len(leads), "matched": sum(bool(r) for r in results),
                     "with_visit": sum(any(m["visits"] for m in r) for r in results), "with_deal": sum(any(m["deals"] for m in r) for r in results),
                     # One contract can follow several inquiries. Count it once.
                     "contracts": len({c for r in results for m in r for c in m["contracts"]})})
total, won = sum(r["leads"] for r in rows), sum(r["with_deal"] for r in rows)
average, band = 100 * won / total if total else 0, float(rules["lead_band"])
for row in rows:
    rate = 100 * row["with_deal"] / row["leads"]
    row.update(deal_rate=round(rate, 1), average_rate=round(average, 1), rule_version=rules["id"], level="too few leads" if row["leads"] < int(rules["prompt_min_leads"])
               else "above average" if rate > average + band else "below average" if rate < average - band else "average")
print(json.dumps({"answer": rows}, ensure_ascii=False))
