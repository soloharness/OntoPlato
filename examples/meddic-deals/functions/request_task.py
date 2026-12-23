# ontomato-python:2
from query_runtime import insert, update
from changes import amount, finish, text, took_effect, unchanged, user
from gates import MET, STEPS, load_one, our_decision, review
from records import as_date, number, read

deal = load_one(text("opportunity_id"))
row, kind, check, today = deal.row, text("kind"), text("check"), deal.today
days, cost, due_on = amount("planned_days"), amount("planned_cost"), as_date(text("due_on"))
if row["status"] != "active" or row["stage"] == "lead":
    raise ValueError("Tasks belong to an active opportunity")
if kind not in ("meeting", "demo", "poc", "proposal", "follow_up") or not text("assignee") or not text("title"):
    raise ValueError("The kind must be meeting, demo, poc, proposal or follow_up; title and assignee are required")
if not due_on or due_on < today:
    raise ValueError("Give a due date from today on")
gates = review(deal, *STEPS)
if check not in gates or gates[check][2] == MET:
    raise ValueError("The task must close a check that is not met yet")
tasks = read("sales_task", ["kind", "check_key", "status", "planned_days", "planned_cost", "actual_days", "actual_cost"], ("opportunity_id", "=", row["id"]))
same = [t for t in tasks if t["check_key"] == check and t["kind"] == kind and t["status"] != "not_applied"]
if any(t["status"] in ("pending", "open") for t in same):
    raise ValueError("An open task already covers this check")
decision = None
if kind == "poc":
    state, basis, _ = our_decision(deal, False)
    if state != MET:
        raise ValueError("A proof of concept needs a go decision in force. " + basis)
    if gates["plan_ready"][2] != MET:
        raise ValueError("A proof of concept needs a finished validation plan. " + gates["plan_ready"][3])
    if days == 0:
        raise ValueError("Estimate the person-days")
    decision = deal.decision()
    # Finished work counts with its real effort, open work with its estimate. A new decision does not reset what was used.
    poc = [t for t in tasks if t["kind"] == "poc" and t["status"] in ("pending", "open", "done")]
    for unit, wanted in (("days", days), ("cost", cost)):
        used = sum(number(t[("actual_" if t["status"] == "done" else "planned_") + unit]) for t in poc)
        if used + wanted > number(decision[unit + "_cap"]):
            raise ValueError("The go decision allows %s %s; %s are already used or reserved" % (number(decision[unit + "_cap"]), unit, used))
# A predictable key lets the database reject two identical requests made at the same moment.
task_id = "task-%s-%s-%s-%d" % (row["id"], kind, check, len([t for t in tasks if t["check_key"] == check and t["kind"] == kind]) + 1)
insert("sales_task", [{
    "id": task_id, "opportunity_id": row["id"], "decision_id": decision and decision["id"], "kind": kind, "check_key": check, "title": text("title"),
    "requested_by": user(), "assignee": text("assignee"), "due_on": due_on.isoformat(), "planned_days": float(days), "planned_cost": float(cost),
    "actual_days": None, "actual_cost": None, "result": None, "status": "pending" if decision else "open"}])
effective = True
if decision:  # Two requests at the same moment must not use the same remaining budget twice.
    update("go_decision", {"last_task_id": task_id}, unchanged(decision, "last_task_id"))
    effective = took_effect("go_decision", decision, task_id, "last_task_id")
    update("sales_task", {"status": "open" if effective else "not_applied"}, {"field": "id", "operator": "=", "value": task_id})
finish(effective, {"task_id": task_id, "check": check, "decision_id": decision and decision["id"]})
