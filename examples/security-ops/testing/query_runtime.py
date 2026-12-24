"""In-memory stand-in for the platform's query_runtime. Tests only; it covers just what this sample uses."""
import json
import os
from pathlib import Path

_state = Path(os.environ["SAMPLE_DATA"])
parameters = json.loads(os.environ.get("SAMPLE_PARAMETERS", "{}"))
identity = json.loads(os.environ.get("SAMPLE_IDENTITY", "{}"))


def _load():
    return json.loads(_state.read_text(encoding="utf-8"))


def _matches(row, condition):
    if condition["operator"] == "logic":
        return all(_matches(row, part) for part in condition["and"])
    value, expected = row.get(condition["field"]), condition.get("value")
    return {"=": lambda: value is not None and value == expected, "in": lambda: value in expected,
            ">": lambda: value is not None and value > expected, ">=": lambda: value is not None and value >= expected, "is": lambda: value is expected}[condition["operator"]]()


def query(dsl):
    step = dsl["answer"]["steps"][0]
    node = step["graph"]["patterns"][0]["objects"][0]
    rows = _load()[node["class"]]
    if "conditions" in node:
        rows = [row for row in rows if _matches(row, node["conditions"]["properties"])]
    # The platform caps a query without a limit and only marks the result, so the sample must always page.
    output = step["output"]
    assert output["sort"]["fields"] == [{"variable": "r", "field": "id", "order": "asc"}] and output["limit"]["offset"] == 0
    rows = sorted(rows, key=lambda row: row["id"])[:output["limit"]["count"]]
    return [{field["as"]: row[field["field"]] for field in step["output"]["fields"]} for row in rows]


def insert(class_name, objs):
    data = _load()
    if {row["id"] for row in data[class_name]} & {row["id"] for row in objs}:
        raise RuntimeError("Duplicate key")
    data[class_name] += objs
    _state.write_text(json.dumps(data), encoding="utf-8")


def update(class_name, values, where):
    data = _load()
    # Optional change by "another user" just before this program updates the same class.
    rival = json.loads(os.environ.get("SAMPLE_RIVAL", "{}"))
    for row in data[class_name]:
        if rival.get("class") == class_name and row["id"] == rival["id"]:
            row.update(rival["values"])
        if _matches(row, where):
            row.update(values)
    _state.write_text(json.dumps(data), encoding="utf-8")
