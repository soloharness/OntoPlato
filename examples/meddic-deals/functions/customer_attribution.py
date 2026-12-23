# ontomato-python:2
import json
from query_runtime import parameters
from attribution import Facts
from records import policy

facts = Facts(policy(), parameters["organization_id"] or "-")
customer = facts.customer[parameters["organization_id"]]
sellers = set(facts.contacts.get(customer, {})) | {c["seller"] for c in facts.contracts_of.get(customer, [])}
sellers |= {facts.organizations[customer]["account_owner"]} - {None}
signed = facts.first_signed(customer)
rows = []
for seller in sellers:
    result = facts.source(customer, seller)
    rows.append({"customer": facts.organizations[customer]["name"], "seller": seller,
                 "first_contact_on": result["first_contact"] and result["first_contact"].isoformat(), "source": result["source"],
                 "opened_year": result["year"], "reason": result["reason"], "lead_trace": result["lead_trace"],
                 "source_by_rule": result["rule_source"], "correction": result["correction"],
                 "first_signed_on": signed and signed.isoformat(), "rule_version": facts.rules["id"]})
print(json.dumps({"answer": sorted(rows, key=lambda r: (r["first_contact_on"] or "9999", r["seller"]))}, ensure_ascii=False))
