# ontomato-python:2
import json
from query_runtime import parameters
from attribution import OPENED, Facts, the_year
from records import policy, sum_by_currency

rules = policy()
year, facts, rows = the_year(parameters["year"], rules["today"]), Facts(rules), []
for seller in sorted({s for sellers in facts.contacts.values() for s in sellers}):
    for each in range(year, year - int(rules["trend_years"]), -1):
        opened = list(facts.opened_customers(seller, each))
        for source in OPENED:
            group = [c for c in opened if c["source"] == source]
            if group:
                customers = {c["customer"] for c in group}
                deals = [d for d in facts.deals if d["owner"] == seller and d["status"] == "active" and d["stage"] != "lead"
                         and facts.customer.get(d["organization_id"]) in customers]
                rows.append({"seller": seller, "year": each, "source": source, "opened": len(group), "valid": sum(c["valid"] for c in group),
                             "with_deal": sum(c["deals"] > 0 for c in group), "single_visit": sum(not c["valid"] and c["visits"] == 1 for c in group),
                             "open_amount_today": sum_by_currency(deals), "rule_version": rules["id"]})
print(json.dumps({"answer": rows}, ensure_ascii=False))
