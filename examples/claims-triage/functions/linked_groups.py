# ontomato-python:2
import json

from records import money, read_in, triage_rules
from triage import Triage

rules = triage_rules()
triage = Triage(rules)
network = triage.network
providers = {row["id"]: row["name"] for row in read_in("service_provider", ["name"], "id", (c["provider_id"] for c in network.claims.values()))}
rows = []
for group in triage.groups:
    claims = [network.claims[c] for c in group]
    waiting = [c for c in claims if c["status"] == "open" and "LINKED_GROUP" in triage.reasons(c) and not triage.under_investigation(c)]
    at = {}
    for claim in claims:
        at[providers.get(claim["provider_id"], "unknown")] = at.get(providers.get(claim["provider_id"], "unknown"), 0) + 1
    rows.append({
        "group": group[0], "claims": len(group), "claim_ids": ", ".join(group), "policyholders": len({c["holder"] for c in claims}),
        "shared_contacts": "; ".join("%s: %d claims" % (network.label(p), len(network.claims_at[p] & set(group))) for p in network.shared_points(group)),
        "providers": "; ".join("%s: %d" % item for item in sorted(at.items(), key=lambda item: (-item[1], item[0]))),
        "claimed": money([c for c in claims if c["amount"] is not None]), "already_paid": money([c for c in claims if c["status"] == "paid"]) or None,
        "waiting_for_investigation": ", ".join(c["id"] for c in waiting) or None, "rule_version": rules["id"]})
rows.sort(key=lambda row: (row["waiting_for_investigation"] is None, -row["claims"], row["group"]))
print(json.dumps({"answer": rows}, ensure_ascii=False))
