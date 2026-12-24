"""Shared checks for isolating an asset and suspending an account."""
from changes import actor, containment_end, needed, new_id, open_incident, owner, text, user
from records import read, stamp


def plan(rules, landscape, kind, target_field, target, system_ids):
    """Critical or unknown systems need the security manager, because the measure stops them too."""
    critical = [landscape.systems[s]["name"] if s in landscape.systems else "unknown system" for s in system_ids if (landscape.systems.get(s) or {}).get("criticality") not in ("medium", "low")]
    actor(rules, *(("security_manager",) if critical else ("incident_lead", "security_manager")))
    incident = open_incident(text("incident_id"))
    if read("containment_measure", ["status"], (target_field, "=", target["id"]), ("status", "in", ["ordered", "permanent"])):
        raise ValueError("There is already a measure in force for this target")
    until, rule_id = containment_end(rules)
    measure = {"id": new_id("measure"), "incident_id": incident["id"], "kind": kind, "asset_id": None, "account_id": None, "starts_at": stamp(rules.now), "valid_until": until,
               "undo": needed("undo", "the way to undo it"), "status": "ordered", "ordered_by": user(), target_field: target["id"]}
    return incident, measure, rule_id, owner(rules), critical
