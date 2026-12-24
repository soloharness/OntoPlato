# ontomato-python:2
import json

from query_runtime import parameters
from closure import readiness
from facts import both
from records import Rules, moment, read

rules = Rules()
kind, object_id = (str(parameters.get(name) or "").strip() for name in ("kind", "object_id"))
if kind == "containment_measure" and not object_id:
    # Which measures ran out without anybody noticing?
    found = [m for m in read("containment_measure", ["valid_until"], ("status", "=", "ordered")) if not m["valid_until"] or moment(m["valid_until"]) < rules.now]
else:
    found = [{"id": object_id}]
rows = []
for item in found:
    checks = readiness(rules, kind, item["id"])
    rows += [{"object_id": item["id"], "ready": both(c["answer"] for c in checks), **c, "ended_at": item.get("valid_until")} for c in checks]
print(json.dumps({"answer": rows}, ensure_ascii=False))
