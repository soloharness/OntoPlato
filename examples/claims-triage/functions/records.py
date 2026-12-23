"""Read complete records and the rule version in force."""
from datetime import date
from decimal import Decimal

from query_runtime import query

PAGE_SIZE = 5000


def read(class_name, fields, *conditions):
    """Read page by page in ID order. Without a limit, the platform silently returns only the first rows."""
    fields, rows, last_id = ["id"] + [f for f in fields if f != "id"], [], None
    while True:
        tests = list(conditions) + ([("id", ">", last_id)] if last_id else [])
        node = {"idx": 0, "variable": "r", "class": class_name}
        if tests:
            node["conditions"] = {"properties": {"operator": "logic", "and": [
                {"field": field, "operator": operator, "value": value} for field, operator, value in tests]}}
        page = query({"problem": "Read " + class_name, "answer": {"steps": [{
            "graph": {"patterns": [{"objects": [node]}], "pattern_logic": "and"},
            "output": {"to_user": True, "fields": [{"variable": "r", "field": f, "as": f} for f in fields],
                       "sort": {"fields": [{"variable": "r", "field": "id", "order": "asc"}]},
                       "limit": {"count": PAGE_SIZE, "offset": 0}},
        }]}})
        rows += page
        if len(page) < PAGE_SIZE:
            return rows
        last_id = page[-1]["id"]


def read_in(class_name, fields, field, values, size=1000):
    wanted = sorted({value for value in values if value})
    return [row for start in range(0, len(wanted), size)
            for row in read(class_name, fields, (field, "in", wanted[start:start + size]))]


def read_one(class_name, fields, object_id):
    """An empty ID must never fall back to some other object."""
    rows = read(class_name, fields, ("id", "=", object_id)) if object_id else []
    if len(rows) != 1:
        raise ValueError("This %s does not exist or is not readable" % class_name.replace("_", " "))
    return rows[0]


def number(value):
    return Decimal(str(value if value is not None else 0))


def as_date(value):
    return date.fromisoformat(str(value)[:10]) if value else None


def money(rows):
    totals = {}
    for row in rows:
        totals[row["currency"]] = totals.get(row["currency"], 0) + number(row["amount"])
    return "; ".join("%s %s" % (currency, format(total, ".2f")) for currency, total in sorted(totals.items()))


def triage_rules():
    """Rules change by adding a version, never by editing one, so every decision can name the version it used."""
    rows = read("triage_policy", [
        "status", "sample_today", "currency", "fast_track_limit", "required_documents", "early_loss_days", "late_report_days",
        "repeat_claims", "repeat_days", "link_days", "group_claims", "group_holders", "busy_contact_claims",
        "contact_review_days", "decision_days"], ("status", "=", "active"))
    if len(rows) != 1:
        raise ValueError("Exactly one version of the triage policy must be active and readable")
    # The fixed date keeps the sample stable. Leave it empty for real claims.
    return {**rows[0], "today": as_date(rows[0]["sample_today"]) or date.today()}
