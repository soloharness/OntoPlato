"""Shared parts of all actions. The writes themselves stay in main.py, where reviewers and the platform can see them."""
import json
import uuid

from query_runtime import identity, parameters
from records import read, read_one


def text(name):
    value = parameters.get(name)
    return str(value).strip() if value is not None else ""


def needed(name, meaning):
    if not text(name):
        raise ValueError("Give " + meaning)
    return text(name)


def user():
    if not identity.get("loginCode"):
        raise ValueError("The current user is unknown")
    return identity["loginCode"]


def new_id(prefix):
    return prefix + "-" + uuid.uuid4().hex


def decision(claim, kind, to_route, reason, rules, codes, investigation_id=None):
    """A decision is added, never edited. It is pending until the change itself has been read back."""
    return {"id": new_id("decision"), "claim_id": claim["id"], "kind": kind, "from_route": claim["route"], "to_route": to_route,
            "investigation_id": investigation_id, "reason": reason, "reason_codes": ", ".join(codes) or None, "decided_by": user(),
            "decided_on": rules["today"].isoformat(), "rule_version": rules["id"], "status": "pending"}


def by_id(object_id):
    return {"field": "id", "operator": "=", "value": object_id}


def unchanged(target, pointer="last_decision_id"):
    """Matches the object only if nobody has changed it since we read it."""
    seen = target[pointer]
    return {"operator": "logic", "and": [
        by_id(target["id"]), {"field": pointer, "operator": "=" if seen else "is", "value": seen or None}]}


def took_effect(class_name, target, record_id, pointer="last_decision_id"):
    rows = read(class_name, [pointer], ("id", "=", target["id"]))
    return len(rows) == 1 and rows[0][pointer] == record_id


def finish(effective, result):
    if not effective:
        raise RuntimeError("Someone else changed this first; nothing was changed")
    print(json.dumps(result, ensure_ascii=False))


def employee(employee_id, role, today):
    person = read_one("employee", ["role", "left_on"], employee_id)
    if person["role"] != role or (person["left_on"] and str(person["left_on"])[:10] <= today.isoformat()):
        raise ValueError("This person is not an active " + role.replace("_", " "))
    return person["id"]
