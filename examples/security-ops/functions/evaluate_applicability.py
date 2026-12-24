# ontomato-python:2
import json

from query_runtime import parameters
from facts import NO, YES, Landscape
from findings import AFFECTED, VULNERABILITY, affected
from records import read, read_one


def next_step(answer, finding):
    if answer == YES:
        return "Record a finding" if not finding else "Check again: the finding was closed" if finding["status"] in ("closed", "not_applicable") else None
    if answer == NO:
        return "Mark as not applicable" if finding and finding["status"] == "open" else None
    return "Find out software and version"


vulnerability = read_one("vulnerability", VULNERABILITY, str(parameters.get("vulnerability_id") or "").strip())
found = {row["asset_id"]: row for row in read("finding", ["asset_id", "status"], ("vulnerability_id", "=", vulnerability["id"]))}
landscape = Landscape(row["id"] for row in read("asset", []))
wanted, rows = str(vulnerability["software_name"] or "").lower(), []
for asset in landscape.assets.values():
    # Leave out assets with other software, unless a scanner reported this vulnerability there.
    if asset["software_name"] and asset["software_name"].lower() != wanted and asset["id"] not in found:
        continue
    answer, why = affected(vulnerability, asset)
    finding, facts = found.get(asset["id"]), landscape.facts(asset["id"])
    rows.append({"asset_id": asset["id"], "asset": asset["name"], "system": facts["system"], "exposure": asset["exposure"] or "unconfirmed", "applicable": AFFECTED[answer], "why": why,
                 "finding_id": finding["id"] if finding else None, "finding_status": finding["status"] if finding else None,
                 "next_step": next_step(answer, finding)})
rows.sort(key=lambda row: (["affected", "unconfirmed", "not_affected"].index(row["applicable"]), row["asset_id"]))
print(json.dumps({"answer": rows}, ensure_ascii=False))
