"""Read whole records and refuse partial results."""
import json
from pathlib import Path

from query_runtime import query


def read(class_name, fields, *conditions):
    node = {"idx": 0, "variable": "r", "class": class_name}
    if conditions:
        node["conditions"] = {"properties": {"operator": "logic", "and": [
            {"field": field, "operator": operator, "value": value} for field, operator, value in conditions]}}
    rows = query({"problem": "Read " + class_name, "answer": {"steps": [{
        "graph": {"patterns": [{"objects": [node]}], "pattern_logic": "and"},
        "output": {"to_user": True, "fields": [{"variable": "r", "field": f, "as": f} for f in fields]},
    }]}})
    # A capped query is only marked, not rejected. Money must never be computed from part of the rows.
    if json.loads(Path("query-status.json").read_text(encoding="utf-8")).get("truncated"):
        raise RuntimeError("Too many " + class_name + " rows to evaluate safely; narrow the data scope")
    return rows


def read_in(class_name, fields, field, values, size=200):
    wanted = sorted({value for value in values if value})
    rows = []
    for start in range(0, len(wanted), size):
        rows += read(class_name, fields, (field, "in", wanted[start:start + size]))
    return rows
