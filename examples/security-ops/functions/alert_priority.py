# ontomato-python:2
import json

from alerts import REASONS, Alerts
from records import Rules, moment

ORDER = ["now", "today", "routine", "explained"]
rules = Rules()
alerts, rows = Alerts(rules, ("status", "=", "open")), []
for alert in alerts.rows:
    reasons, raised, facts = alerts.reasons(alert), moment(alert["raised_at"], "Raised at"), alerts.landscape.facts(alert["asset_id"])
    rows.append({"alert_id": alert["id"], "priority": alerts.priority(reasons), "title": alert["title"], "asset": facts["asset"], "system": facts["system"],
                 "account": (alerts.accounts.get(alert["account_id"]) or {}).get("name"), "waiting_hours": round((rules.now - raised).total_seconds() / 3600, 1) if raised else None,
                 "reason_codes": ", ".join(reasons) or None, "explanation": "; ".join(REASONS[code] for code in reasons) or "Nothing points to a special risk",
                 "open_incidents": ", ".join(sorted(alerts.incidents.get(alert["asset_id"], []))) or None})
rows.sort(key=lambda row: (ORDER.index(row["priority"]), -(row["waiting_hours"] or 0), row["alert_id"]))
print(json.dumps({"answer": rows}, ensure_ascii=False))
