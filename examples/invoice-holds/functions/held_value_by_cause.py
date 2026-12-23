# ontomato-python:2
import json
from collections import defaultdict
from hold_rules import OWNERS, analyse_held, codes, number

groups = defaultdict(list)
for invoice in analyse_held():
    # An invoice with several reasons appears under each of them, but only once in the total.
    for code in codes(invoice) or ["READY_TO_RELEASE"]:
        groups[invoice["currency"], 0, code].append(number(invoice["total_amount"]))
    groups[invoice["currency"], 1, "TOTAL_WITHOUT_DOUBLE_COUNTING"].append(number(invoice["total_amount"]))
print(json.dumps({"answer": [
    {"currency": currency, "reason_code": code, "owner_role": OWNERS.get(code), "invoice_count": len(amounts),
     "held_amount": float(sum(amounts))}
    for (currency, _, code), amounts in sorted(groups.items())
]}, ensure_ascii=False))
