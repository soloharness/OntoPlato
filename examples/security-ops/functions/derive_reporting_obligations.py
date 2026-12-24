# ontomato-python:2
import json

from query_runtime import parameters
from facts import NO, listed
from incidents import Incidents
from records import Rules, read_in, stamp

rules, wanted = Rules(), str(parameters.get("incident_id") or "").strip()
incidents = Incidents(rules, ("id", "=", wanted) if wanted else ("status", "=", "open"))
if wanted and not incidents.rows:
    raise ValueError("This incident does not exist or is not readable")
decided = {(o["incident_id"], o["requirement_id"]): o for o in read_in("reporting_obligation", ["incident_id", "requirement_id", "status", "sent_at"], "incident_id", incidents.rows) if o["status"] != "superseded"}
rows = []
for incident in incidents.rows.values():
    for duty in incidents.duties(incident):
        rule, obligation = duty["rule"], decided.get((incident["id"], duty["rule"]["id"])) or {}
        minutes = int((duty["due"] - rules.now).total_seconds() // 60) if duty["due"] else None
        relevant = duty["applies"] != NO
        rows.append({"incident_id": incident["id"], "rule_id": rule["id"], "rule": rule["name"], "applies": duty["applies"], "receiver": rule["receiver"], "due_at": stamp(duty["due"]) if relevant else None,
                     "minutes_left": minutes if relevant and not obligation.get("sent_at") else None, "missing_facts": listed(duty["missing"]), "decision": obligation.get("status"), "sent_at": obligation.get("sent_at"), "source": rule["source"]})
rows.sort(key=lambda row: (["yes", "unconfirmed", "no"].index(row["applies"]), row["sent_at"] is not None, row["minutes_left"] if row["minutes_left"] is not None else 0, row["incident_id"], row["rule_id"]))
print(json.dumps({"answer": rows}, ensure_ascii=False))
