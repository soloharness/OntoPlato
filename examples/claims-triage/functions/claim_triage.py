# ontomato-python:2
import json
from datetime import timedelta

from query_runtime import parameters
from records import as_date, read_in, triage_rules
from triage import REASONS, Triage

rules = triage_rules()
triage = Triage(rules)
wanted = str(parameters.get("claim_id") or "").strip()
if wanted and wanted not in triage.network.claims:
    raise ValueError("This claim does not exist, is not readable, or is older than the link period")
providers = {row["id"]: row["name"] for row in read_in("service_provider", ["name"], "id", (c["provider_id"] for c in triage.network.claims.values()))}
rows = []
for claim in triage.network.claims.values():
    if claim["status"] != "open" or wanted and claim["id"] != wanted:
        continue
    reasons = triage.reasons(claim)
    group = triage.group_of.get(claim["id"], []) if "LINKED_GROUP" in reasons else []
    due_on = as_date(claim["reported_on"]) + timedelta(days=int(rules["decision_days"]))
    rows.append({
        "claim_id": claim["id"], "amount": claim["amount"], "currency": claim["currency"], "provider": providers.get(claim["provider_id"]),
        "suggested_route": triage.suggest(reasons), "reason_codes": ", ".join(reasons) or None,
        "explanation": "; ".join(REASONS[code] for code in reasons) or "Small, documented, no unusual links",
        "linked_claims": ", ".join(c for c in group if c != claim["id"]) or None,
        "current_route": "under investigation" if triage.under_investigation(claim) else claim["route"],
        "decide_by": due_on.isoformat(), "days_left": (due_on - rules["today"]).days, "handler": claim["handler"], "rule_version": rules["id"]})
if wanted and not rows:
    raise ValueError("This claim is closed")
rows.sort(key=lambda row: (row["days_left"], row["claim_id"]))
print(json.dumps({"answer": rows}, ensure_ascii=False))
