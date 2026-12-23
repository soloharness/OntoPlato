# ontomato-python:2
from datetime import timedelta

from query_runtime import insert, update
from changes import by_id, finish, needed, new_id, text, took_effect, unchanged, user
from records import as_date, read_one, triage_rules

rules = triage_rules()
point = read_one("contact_point", ["kind", "label", "last_review_id"], text("contact_point_id"))
conclusion, reason = text("conclusion"), needed("reason", "a reason")
if conclusion not in ("ordinary", "watch"):
    raise ValueError("The conclusion must be ordinary or watch")
valid_until = None
if conclusion == "ordinary":
    try:
        valid_until = as_date(needed("valid_until", "the last day on which this is valid"))
    except ValueError:
        raise ValueError("Give the last day on which this is valid, as YYYY-MM-DD") from None
    latest = rules["today"] + timedelta(days=int(rules["contact_review_days"]))
    if not rules["today"] <= valid_until <= latest:
        raise ValueError("Ordinary use has to be reviewed again; the last possible day is %s" % latest)
review = {"id": new_id("review"), "contact_point_id": point["id"], "conclusion": conclusion, "reason": reason,
          "valid_until": valid_until.isoformat() if valid_until else None, "reviewed_by": user(), "reviewed_on": rules["today"].isoformat(), "status": "pending"}
insert("contact_review", [review])
# The review counts once the contact points at it and it is effective.
update("contact_point", {"last_review_id": review["id"]}, unchanged(point, "last_review_id"))
effective = took_effect("contact_point", point, review["id"], "last_review_id")
update("contact_review", {"status": "effective" if effective else "not_applied"}, by_id(review["id"]))
finish(effective, {"contact_point_id": point["id"], "conclusion": conclusion, "valid_until": review["valid_until"], "review_id": review["id"]})
