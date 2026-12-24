# ontomato-python:2
import re

from query_runtime import insert, update
from changes import actor, by_id, chosen, decision, finish, needed, open_incident, text, took_effect, unchanged
from facts import listed
from incidents import Incidents
from records import Rules, number, read_one

rules = Rules()
actor(rules, "incident_lead", "security_manager")
incidents = Incidents(rules, ("id", "=", open_incident(text("incident_id"))["id"]))
incident = incidents.rows[text("incident_id")]
wanted, reason, facts = int(chosen("severity", "1", "2", "3", "4")), needed("reason", "a reason"), {}
for name in ("outage_minutes", "people_leaked", "direct_loss"):
    if text(name):
        if not re.fullmatch(r"\d{1,14}(\.\d{1,4})?" if name == "direct_loss" else r"\d{1,9}", text(name)):
            raise ValueError("%s must be a plain number, or empty if it is not confirmed" % name)
        facts[name] = float(text(name)) if name == "direct_loss" else int(text(name))
if text("direct_loss"):
    if not re.fullmatch("[A-Z]{3}", text("loss_currency")):
        raise ValueError("Give the currency of the loss, such as CNY")
    facts["loss_currency"] = text("loss_currency")
if text("entry_finding_id"):
    facts["entry_finding_id"] = read_one("finding", [], text("entry_finding_id"))["id"]
known = {**incident, **facts}
level, used, missing = incidents.level(known, incidents.facts(known))
if wanted > level:
    raise ValueError("By %s this is at least level %d" % (", ".join(used), level))
if incident["severity"] and wanted > int(incident["severity"]):
    actor(rules, "security_manager")  # somebody saw more in it than the rules do

change = decision(rules, "set_incident_severity", "level %s" % (incident["severity"] or "undecided"), "level %d" % wanted, reason, incident=incident["id"], used=used)
insert("decision_record", [change])
update("incident", {**facts, "severity": wanted, "last_decision_id": change["id"]}, unchanged(incident))
effective = took_effect("incident", incident, change)
update("decision_record", {"status": "effective" if effective else "not_applied"}, by_id(change["id"]))
finish(effective, {"incident_id": incident["id"], "severity": wanted, "level_at_least": level, "missing_facts": listed(missing), "duties": {d["rule"]["id"]: d["applies"] for d in incidents.duties({**known, "severity": wanted})}, "decision_id": change["id"]})
