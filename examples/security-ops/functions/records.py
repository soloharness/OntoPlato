"""Read complete records, the clock and the rules in force."""
from datetime import date, datetime
from decimal import Decimal

from query_runtime import query

PAGE_SIZE = 5000
RULE = ["name", "kind", "valid_from", "valid_to", "source", "ownership_types", "cii", "min_protection_level", "industries", "countries", "severities",
        "exposure", "exploited", "up_to_level", "personal_data", "metric", "limit_value", "limit_unit", "level", "receiver", "text_value"]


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


def by_key(rows):
    return {row["id"]: row for row in rows}


def number(value):
    return Decimal(str(value))


def as_date(value):
    return date.fromisoformat(str(value)[:10]) if value else None


def moment(value, name="The time"):
    """A time without a time zone could be hours off, so it is refused."""
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(str(value).strip().replace("Z", "+00:00"))
    except ValueError:
        parsed = None
    if not parsed or not parsed.tzinfo:
        raise ValueError(name + " needs date, time and time zone, such as 2026-12-15T10:00+08:00")
    return parsed


def stamp(value):
    return value.isoformat(timespec="minutes") if value else None


class Rules:
    """Rules are data. Change one by adding a version, so that every decision can name the rules it used."""

    def __init__(self):
        rows = read("requirement", RULE, ("status", "=", "active"))
        clocks = [row["text_value"] for row in rows if row["kind"] == "clock" and row["text_value"]]
        if len(clocks) != 1:
            raise ValueError("Exactly one requirement of kind clock must be active and readable")
        # A full time keeps the sample stable. For real work the clock holds the offset only.
        self.now = moment(clocks[0]) if "T" in clocks[0] else datetime.now(moment("2000-01-01T00:00" + clocks[0], "The clock").tzinfo)
        self.today = self.now.date()
        self.rows = [row for row in rows if (as_date(row["valid_from"]) or date.min) <= self.today <= (as_date(row["valid_to"]) or date.max)]

    def of(self, kind):
        rows = [row for row in self.rows if row["kind"] == kind]
        if not rows:
            raise ValueError("No rule of kind %s is active and readable" % kind)
        return rows
