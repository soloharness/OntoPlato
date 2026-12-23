# ontomato-python:2
from query_runtime import insert
from changes import amount, finish, new_id, text, user
from gates import TOPICS
from records import as_date, policy, read, read_one

today = policy()["today"]
deal = read_one("opportunity", ["organization_id", "status"], text("opportunity_id"))
topic, origin, form, stance, source = (text(name) for name in ("topic", "origin", "form", "stance", "source_contact_id"))
if deal["status"] != "active":
    raise ValueError("The opportunity is closed")
if topic not in TOPICS:
    raise ValueError("The topic must be one of: " + ", ".join(TOPICS))
if origin not in ("first_hand", "relayed", "own_estimate") or form not in ("oral", "written") or stance not in ("supports", "opposes"):
    raise ValueError("Origin must be first_hand, relayed or own_estimate; form oral or written; stance supports or opposes")
if not text("statement"):
    raise ValueError("Write down what was said")
said_on = as_date(text("said_on"))
if not said_on or said_on > today:
    raise ValueError("Give the date of the statement; it cannot be in the future")
if bool(source) == (origin == "own_estimate"):
    raise ValueError("Name the contact who told us; only our own estimate has no source")
if source:
    contact = read_one("contact_person", ["organization_id"], source)
    if contact["organization_id"] != deal["organization_id"] and not read(
            "stakeholder", ["contact_id"], ("opportunity_id", "=", deal["id"]), ("contact_id", "=", source)):
        raise ValueError("The source must work for this customer or take part in this opportunity")
value = float(amount("value")) if text("value") else None
if value is not None and not text("unit"):
    raise ValueError("The value needs a unit")
for name, class_name in (("interaction_id", "interaction"), ("document_id", "sales_document"), ("supersedes_id", "evidence")):
    if text(name) and read_one(class_name, ["opportunity_id"], text(name))["opportunity_id"] != deal["id"]:
        raise ValueError("The %s belongs to another opportunity" % class_name.replace("_", " "))
evidence_id = new_id("evidence")
# A correction is a new record that points at the old one. The old record stays as it was.
insert("evidence", [{
    "id": evidence_id, "organization_id": deal["organization_id"], "opportunity_id": deal["id"], "dimension": TOPICS[topic], "topic": topic,
    "source_contact_id": source or None, "origin": origin, "form": form, "stance": stance, "statement": text("statement"),
    "value": value, "unit": text("unit") or None, "said_on": said_on.isoformat(),
    "recorded_on": today.isoformat(), "checked_on": today.isoformat(), "checked_by": user(),
    "interaction_id": text("interaction_id") or None, "document_id": text("document_id") or None, "supersedes_id": text("supersedes_id") or None}])
finish(True, {"evidence_id": evidence_id, "dimension": TOPICS[topic], "topic": topic, "origin": origin})
