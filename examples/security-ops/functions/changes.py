"""Shared parts of all actions. The writes themselves stay in main.py, where reviewers and the platform can see them."""
import json
import uuid
from datetime import date

from query_runtime import identity, parameters
from records import as_date, moment, read, read_one, stamp


def text(name):
    value = parameters.get(name)
    return str(value).strip() if value is not None else ""


def needed(name, meaning):
    if not text(name):
        raise ValueError("Give " + meaning)
    return text(name)


def chosen(name, *allowed):
    if text(name) not in allowed:
        raise ValueError("%s must be one of: %s" % (name, ", ".join(allowed)))
    return text(name)


def day(name, meaning):
    try:
        return date.fromisoformat(needed(name, meaning))
    except ValueError:
        raise ValueError("Give %s as YYYY-MM-DD" % meaning) from None


def user():
    if not identity.get("loginCode"):
        raise ValueError("The current user is unknown")
    return identity["loginCode"]


def new_id(prefix):
    return prefix + "-" + uuid.uuid4().hex


def active_person(rules, person_id):
    person = read_one("person", ["role", "left_on"], person_id)
    if person["left_on"] and as_date(person["left_on"]) <= rules.today:
        raise ValueError("%s has left" % person_id)
    return person


def actor(rules, *roles):
    """The platform decides who may start an action. This decides who may take the decision."""
    person = active_person(rules, user())
    if person["role"] not in roles:
        raise ValueError("This decision needs the role " + " or ".join(roles))
    return person["id"]


def owner(rules):
    return active_person(rules, needed("owner", "the person who carries it out"))["id"]


def decision(rules, kind, before, after, reason, finding=None, alert=None, incident=None, evidence=None, used=()):
    """A decision is added, never edited. It is pending until the change itself has been read back."""
    return {"id": new_id("decision"), "kind": kind, "finding_id": finding, "alert_id": alert, "incident_id": incident, "from_state": before, "to_state": after, "reason": reason,
            "evidence_id": evidence, "decided_by": user(), "decided_at": stamp(rules.now), "rule_ids": ", ".join(used) or None, "status": "pending"}


def task(kind, change, assignee, instruction, due_at):
    """Something for a person or another system. Nothing is carried out from here."""
    return {"id": new_id("task"), "kind": kind, "decision_id": change["id"], "finding_id": change["finding_id"], "incident_id": change["incident_id"], "owner": assignee,
            "instruction": instruction, "due_at": due_at, "status": "to_do", "done_on": None}


def by_id(object_id):
    return {"field": "id", "operator": "=", "value": object_id}


def unchanged(target):
    """Matches the object only if nobody has changed it since we read it."""
    seen = target["last_decision_id"]
    return {"operator": "logic", "and": [by_id(target["id"]), {"field": "last_decision_id", "operator": "=" if seen else "is", "value": seen or None}]}


def took_effect(class_name, target, change):
    rows = read(class_name, ["last_decision_id"], ("id", "=", target["id"]))
    return len(rows) == 1 and rows[0]["last_decision_id"] == change["id"]


def finish(effective, result):
    if not effective:
        raise RuntimeError("Someone else changed this first; nothing was changed")
    print(json.dumps(result, ensure_ascii=False))


def open_incident(incident_id):
    incident = read_one("incident", ["title", "status", "severity", "lead", "main_asset_id", "noticed_at", "last_decision_id"], incident_id)
    if incident["status"] != "open":
        raise ValueError("This incident is closed")
    return incident


def containment_end(rules):
    """Containment without an end is forgotten, so every measure has one."""
    until = moment(needed("valid_until", "the end of the measure"), "The end")
    limits = [(float(rule["limit_value"]), rule["id"]) for rule in rules.of("containment_hours")]
    hours, rule_id = min(limits)
    if not 0 < (until - rules.now).total_seconds() <= hours * 3600:
        raise ValueError("The end must be within the next %d hours" % hours)
    return stamp(until), rule_id
