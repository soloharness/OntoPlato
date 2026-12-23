# ontomato-python:2
import json
from query_runtime import parameters
from gates import MET, load_one, review

deal = load_one(parameters["opportunity_id"])
if deal.row["stage"] == "lead":
    raise ValueError("This is still a lead; confirm the customer first")
print(json.dumps({"answer": [
    {"step": step, "check": key, "state": state, "basis": basis, "record_id": record, "lasting": "yes" if lasting else "no",
     "next_step": None if state == MET else next_step}
    for key, (step, lasting, state, basis, record, next_step) in review(deal).items()
]}, ensure_ascii=False))
