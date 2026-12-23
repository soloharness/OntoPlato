# ontomato-python:2
"""Did we investigate the right claims, and what did the fast track let through?"""
import json

from records import read_in, triage_rules
from triage import Triage

rules = triage_rules()
triage = Triage(rules)
claims = triage.network.claims.values()
investigated = [c for c in claims if c["investigation_id"]]
reasons_of = {row["id"]: row["reason_codes"] for row in read_in("investigation", ["reason_codes"], "id", (c["investigation_id"] for c in investigated))}
rows = []


def add(topic, group, counted):
    outcomes = [c["investigation_outcome"] for c in counted]
    settled = sum(o in ("confirmed", "unfounded") for o in outcomes)
    rows.append({"topic": topic, "group": group, "claims": len(counted), "confirmed": outcomes.count("confirmed"), "unfounded": outcomes.count("unfounded"),
                 "still_open": sum(not o for o in outcomes), "confirmed_rate": round(100 * outcomes.count("confirmed") / settled, 1) if settled else None,
                 "claim_ids": ", ".join(sorted(c["id"] for c in counted)[:50]), "rule_version": rules["id"]})


add("investigated", "all", investigated)
# A claim counts for each reason that was known when its investigation was opened.
codes = {code.strip() for value in reasons_of.values() for code in (value or "NO_RULE").split(",")}
for code in sorted(codes):
    add("investigated because of", code, [c for c in investigated if code in (reasons_of.get(c["investigation_id"]) or "NO_RULE").split(", ")])
passed = [c for c in claims if c["route"] == "fast_track"]
for label, members in (("in total", passed), ("now part of a linked group", [c for c in passed if c["id"] in triage.group_of])):
    rows.append({"topic": "fast track", "group": label, "claims": len(members), "confirmed": None, "unfounded": None, "still_open": None, "confirmed_rate": None,
                 "claim_ids": ", ".join(sorted(c["id"] for c in members)[:50]), "rule_version": rules["id"]})
print(json.dumps({"answer": rows}, ensure_ascii=False))
