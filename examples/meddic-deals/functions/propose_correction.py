# ontomato-python:2
from query_runtime import insert
from attribution import OPENED, SOURCES, Facts, the_year
from changes import finish, text, user
from records import policy, read

rules = policy()
facts = Facts(rules, text("organization_id") or "-")
customer, seller, source = facts.customer[text("organization_id")], text("seller"), text("corrected_source")
if not facts.is_person(seller) or source not in SOURCES or not text("reason"):
    raise ValueError("Name a known salesperson, a reason and one source: " + ", ".join(SOURCES))
year = the_year(text("corrected_year"), rules["today"]) if source in OPENED else None
current = facts.source(customer, seller)
if (current["source"], current["year"]) == (source, year):
    raise ValueError("This is already the result")
existing = read("attribution_correction", ["seller", "status"], ("organization_id", "=", customer), ("seller", "=", seller))
if any(c["status"] == "proposed" for c in existing):
    raise ValueError("A correction for this customer and person is already waiting for review")
correction_id = "correction-%s-%s-%d" % (customer, seller, len(existing) + 1)
insert("attribution_correction", [{
    "id": correction_id, "organization_id": customer, "seller": seller, "rule_source": current["rule_source"], "rule_version": rules["id"],
    "corrected_source": source, "corrected_year": year, "reason": text("reason"), "proposed_by": user(), "proposed_on": rules["today"].isoformat(),
    "reviewed_by": None, "reviewed_on": None, "review_note": None, "status": "proposed"}])
finish(True, {"correction_id": correction_id, "rule_source": current["rule_source"], "corrected_source": source, "status": "proposed"})
