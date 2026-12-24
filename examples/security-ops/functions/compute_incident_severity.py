# ontomato-python:2
import json

from query_runtime import parameters
from facts import listed
from incidents import Incidents
from records import Rules

NAMES = {1: "particularly serious", 2: "serious", 3: "relatively serious", 4: "general"}
rules, wanted = Rules(), str(parameters.get("incident_id") or "").strip()
incidents = Incidents(rules, ("id", "=", wanted) if wanted else ("status", "=", "open"))
if wanted and not incidents.rows:
    raise ValueError("This incident does not exist or is not readable")
rows = []
for incident in incidents.rows.values():
    level, used, missing = incidents.level(incident, incidents.facts(incident))
    decided = int(incident["severity"]) if incident["severity"] else None
    rows.append({"incident_id": incident["id"], "title": incident["title"], "level_at_least": level, "name": NAMES[level], "certain": "unconfirmed" if missing else "yes", "missing_facts": listed(missing),
                 "rule_ids": ", ".join(used) or None, "decided_level": decided, "decided_too_low": "yes" if decided and decided > level else "no",
                 "note": "Damage to national security, public order or important data needs a person's judgment and may raise the level."})
print(json.dumps({"answer": rows}, ensure_ascii=False))
