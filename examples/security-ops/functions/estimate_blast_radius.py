# ontomato-python:2
import json

from query_runtime import parameters
from facts import CII, Landscape
from records import read, read_one

asset_id, account_id = (str(parameters.get(name) or "").strip() for name in ("asset_id", "account_id"))
if bool(asset_id) == bool(account_id):
    raise ValueError("Give either an asset or an account")
landscape = Landscape([asset_id])
if asset_id:
    target = read_one("asset", ["name", "system_id", "kind"], asset_id)
    twins = [a["id"] for a in read("asset", ["kind"], ("system_id", "=", target["system_id"])) if a["kind"] == target["kind"] and a["id"] != asset_id] if target["system_id"] else []
    note = "Same kind of asset in this system: %s. Whether it can take over is not recorded." % ", ".join(twins) if twins else "No second asset of this kind is recorded in this system."
    reached = landscape.affected_systems(target["system_id"]) if target["system_id"] else {}
else:
    target = read_one("account", ["name", "system_id", "kind"], account_id)
    note = "Programs that use this account stop. Which ones is not recorded." if target["kind"] == "service" else "One person can no longer sign in."
    reached = {target["system_id"]: (0, None)} if target["system_id"] else {}
if not reached:
    raise ValueError("The system is not recorded, so the effect is unconfirmed")
rows = []
for system_id, (steps, through) in reached.items():
    facts = landscape.system_facts(system_id)
    rows.append({"system_id": system_id, "system": facts["system"], "unit": facts["unit"], "steps_away": steps, "because_it_needs": landscape.systems[through]["name"] if through else None,
                 "criticality": facts["criticality"] or "unconfirmed", "critical_infrastructure": facts[CII] or "unconfirmed", "note": note if not steps else None})
rows.sort(key=lambda row: (row["steps_away"], row["system_id"]))
print(json.dumps({"answer": rows}, ensure_ascii=False))
