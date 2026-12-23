# ontomato-python:2
import json
from gates import LAPSED, MET, in_pipeline, load_active, review
from records import as_date, read_in

deals, rules = load_active()
today = rules["today"]
events = [e for e in read_in("change_event", ["opportunity_id", "kind", "occurred_on", "before_value", "after_value", "status"], "opportunity_id",
                             [d.row["id"] for d in deals]) if e["status"] == "effective"]


def due(close_on):
    if not close_on:
        return "no_date"
    months = (close_on.year - today.year) * 12 + close_on.month - today.month
    return "overdue" if close_on < today else {0: "this_month", 1: "next_month"}.get(months, "later")


rows = []
for deal in deals:
    row, close_on = deal.row, as_date(deal.row["close_on"])
    own = [e for e in events if e["opportunity_id"] == row["id"]]
    checks, buyer = review(deal), review(deal, "go_no_go", "validate")
    lapsed = [key for key, c in checks.items() if c[2] == LAPSED]
    current = [c[2] for c in checks.values() if c[0] == row["stage"]]
    moved = sum(json.loads(e["after_value"])["close_on"] > json.loads(e["before_value"])["close_on"] for e in own if e["kind"] == "forecast")
    entered = max((as_date(e["occurred_on"]) for e in own if e["kind"] == "stage"), default=None)
    concerns = []
    if row["forecast_category"] and not in_pipeline(row):
        concerns.append("forecast without qualification")
    if row["forecast_category"] == "commit":
        concerns += ["commit without the economic buyer's own confirmation"] if buyer["buyer_priority"][2] != MET else []
        concerns += ["commit without a confirmed contract process"] if buyer["contract_process_known"][2] != MET else []
    concerns += ["past its expected close date"] if due(close_on) == "overdue" else []
    concerns += ["conditions no longer hold: " + ", ".join(lapsed)] if lapsed else []
    concerns += ["signed, but still open"] if deal.signed() else []
    rows.append({"opportunity_id": row["id"], "opportunity": row["name"], "owner": row["owner"], "stage": row["stage"],
                 "days_in_stage": (today - entered).days if entered else None, "forecast_category": row["forecast_category"],
                 "currency": row["currency"], "amount": row["amount"], "close_on": close_on and close_on.isoformat(), "due": due(close_on),
                 "times_postponed": moved, "checks_met": "%d of %d" % (current.count(MET), len(current)), "concerns": "; ".join(concerns) or None})
order = {"commit": 0, "upside": 1, "downside": 2}
rows.sort(key=lambda r: (order.get(r["forecast_category"], 3), not r["concerns"], r["close_on"] or "9999", r["opportunity_id"]))
print(json.dumps({"answer": rows}, ensure_ascii=False))
