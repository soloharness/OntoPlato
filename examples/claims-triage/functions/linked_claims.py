# ontomato-python:2
import json

from query_runtime import parameters
from network import Network
from records import read_in, triage_rules

rules = triage_rules()
network = Network(rules)
start = str(parameters.get("claim_id") or "").strip()
if start not in network.claims:
    raise ValueError("This claim does not exist, is not readable, or is older than the link period")
steps = network.walk(start)
claims = [network.claims[c] for c in steps]
holders = {row["id"]: row["name"] for row in read_in("party", ["name"], "id", (c["holder"] for c in claims))}
providers = {row["id"]: row["name"] for row in read_in("service_provider", ["name"], "id", (c["provider_id"] for c in claims))}
is_group = network.is_group(steps)
rows = []
for claim_id, step in steps.items():
    claim = network.claims[claim_id]
    distance, cursor = 0, step
    while cursor:
        distance, cursor = distance + 1, steps[cursor[0]]
    rows.append({
        "claim_id": claim_id, "steps_away": distance, "reached_from": step[0] if step else None, "shared_contact": network.label(step[1]) if step else None,
        "policyholder": holders.get(claim["holder"]), "provider": providers.get(claim["provider_id"]), "loss_on": str(claim["loss_on"])[:10],
        "amount": claim["amount"], "currency": claim["currency"], "status": claim["status"], "route": claim["route"],
        "suspicious_group": "yes" if is_group else "no", "rule_version": rules["id"]})
print(json.dumps({"answer": rows}, ensure_ascii=False))
