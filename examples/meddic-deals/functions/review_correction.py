# ontomato-python:2
from query_runtime import update
from changes import finish, text, user
from records import policy, read_one

correction = read_one("attribution_correction", ["proposed_by", "seller", "status"], text("correction_id"))
answer, reviewer = text("answer"), user()
if answer not in ("confirmed", "rejected") or not text("note"):
    raise ValueError("The review needs confirmed or rejected and a note")
if correction["status"] != "proposed":
    raise ValueError("This correction has already been reviewed")
if reviewer in (correction["proposed_by"], correction["seller"]):
    raise ValueError("Somebody else has to review this correction")
# The visits, deals and contracts stay as they are. Only the result of the rule is overruled.
update("attribution_correction", {"status": answer, "reviewed_by": reviewer, "reviewed_on": policy()["today"].isoformat(), "review_note": text("note")},
       {"operator": "logic", "and": [{"field": "id", "operator": "=", "value": correction["id"]}, {"field": "status", "operator": "=", "value": "proposed"}]})
after = read_one("attribution_correction", ["status", "reviewed_by"], correction["id"])
finish((after["status"], after["reviewed_by"]) == (answer, reviewer), {"correction_id": correction["id"], "status": answer})
