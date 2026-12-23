# ontomato-python:2
import json
from query_runtime import parameters
from attribution import Facts, the_year
from records import as_date, policy

rules = policy()
year, facts, rows = the_year(parameters["year"], rules["today"]), Facts(rules), []
for contract in facts.contracts:
    if as_date(contract["signed_on"]).year == year:
        result = facts.signing(contract)
        rows.append({"contract_id": contract["id"], "contract": contract["name"], "customer": facts.organizations[result["customer"]]["name"],
                     "seller": contract["seller"], "signed_on": str(contract["signed_on"])[:10], "currency": contract["currency"],
                     "amount": contract["amount"], "signing_group": result["group"], "first_deal": "yes" if result["first_deal"] else "no",
                     "contract_kind": result["kind"], "kind_basis": result["kind_basis"], "customer_source": result["source"]["source"],
                     "opened_year": result["source"]["year"], "rule_version": rules["id"]})
print(json.dumps({"answer": sorted(rows, key=lambda r: (r["signed_on"], r["contract_id"]))}, ensure_ascii=False))
