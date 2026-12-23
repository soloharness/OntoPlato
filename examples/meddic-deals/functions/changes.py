"""Shared parts of all actions. The writes themselves stay in main.py, where reviewers and the platform can see them."""
import json
import uuid
from decimal import Decimal, InvalidOperation

from query_runtime import identity, parameters
from records import read, read_one


def text(name):
    value = parameters.get(name)
    return str(value).strip() if value is not None else ""


def amount(name):
    """An empty parameter counts as zero."""
    try:
        value = Decimal(text(name) or "0")
    except InvalidOperation:
        value = Decimal("NaN")
    if not value.is_finite() or value < 0:
        raise ValueError("%s must be a number that is not negative" % name)
    return value


def user():
    if not identity.get("loginCode"):
        raise ValueError("The current user is unknown")
    return identity["loginCode"]


def new_id(prefix):
    return prefix + "-" + uuid.uuid4().hex


def event(kind, target, before, after, reason, rules, basis=None):
    """A change event is added, never edited. It is pending until the change itself has been read back."""
    if not reason:
        raise ValueError("Give a reason for the change")
    return {"id": new_id("event"), "organization_id": None, "opportunity_id": None, **target, "kind": kind,
            "occurred_on": rules["today"].isoformat(), "recorded_on": rules["today"].isoformat(),
            "before_value": before, "after_value": after, "operator": user(), "reason": reason,
            "basis": json.dumps(basis) if basis else None, "rule_version": rules["id"], "origin": "live", "status": "pending"}


def unchanged(target, pointer="last_event_id"):
    """Matches the object only if nobody has changed it since we read it."""
    seen = target[pointer]
    return {"operator": "logic", "and": [
        {"field": "id", "operator": "=", "value": target["id"]},
        {"field": pointer, "operator": "=" if seen else "is", "value": seen or None}]}


def took_effect(class_name, target, record_id, pointer="last_event_id"):
    rows = read(class_name, [pointer], ("id", "=", target["id"]))
    return len(rows) == 1 and rows[0][pointer] == record_id


def finish(effective, result):
    if not effective:
        raise RuntimeError("Someone else changed this first; nothing was changed")
    print(json.dumps(result, ensure_ascii=False))


def salesperson(employee_id, today):
    person = read_one("employee", ["kind", "role", "joined_on", "left_on"], employee_id)
    if person["kind"] != "person" or person["role"] not in ("sales", "sales_manager") or (person["left_on"] and str(person["left_on"])[:10] <= today.isoformat()):
        raise ValueError("The new owner must be a salesperson who still works here")
    return person["id"]
