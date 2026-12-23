"""The six sales steps and what must be true at the end of each. States follow from records; nobody can enter one."""
from datetime import timedelta

from records import as_date, number, policy, read, read_in, read_one

STEPS = ["discovery", "scope", "go_no_go", "validate", "business_case", "negotiate"]
# A piece of evidence has exactly one topic, and the topic decides the MEDDIC dimension.
DIMENSIONS = {
    "metrics": ["baseline", "target", "benefit", "assumptions"],
    "economic_buyer": ["authority", "priority", "investment"],
    "decision_criteria": ["criteria", "weights", "success_criteria", "validation_plan"],
    "decision_process": ["budget", "project_approval", "decision_steps", "timing", "driving_event"],
    "identified_pain": ["problem", "consequence", "status_quo", "past_attempts"],
    "champion": ["introduced_buyer", "co_created_case", "confirmed_in_writing", "drove_validation"],
    "paper_process": ["procurement", "legal", "approval", "sealing", "payment"],
    "competition": ["alternatives", "rival_supporters", "customer_view", "proven_difference"],
}
TOPICS = {topic: dimension for dimension, topics in DIMENSIONS.items() for topic in topics}
MET, LAPSED, OPEN = "met", "lapsed", "open"

OPPORTUNITY = ["name", "organization_id", "candidate_status", "source_type", "stage", "status", "owner", "qualified_on", "forecast_category",
               "amount", "currency", "close_on", "last_event_id", "last_decision_id"]
DECISION = ["opportunity_id", "conclusion", "status", "days_cap", "cost_cap", "currency", "review_on", "last_task_id"]
RELATED = {
    "stakeholder": ["contact_id", "purchase_function", "judgment", "valid_from", "valid_to", "end_reason"],
    "evidence": ["topic", "source_contact_id", "origin", "form", "stance", "value", "said_on", "checked_on", "supersedes_id"],
    "interaction": ["contact_id", "kind", "status", "planned_on", "held_on"],
    "sales_document": ["kind", "version", "status", "co_author_contact_id", "confirmed_by_contact_id", "confirmed_on"],
    "document_item": ["document_id", "kind", "baseline", "target", "judge_contact_id", "result"],
    "quote": ["kind", "version", "status", "valid_until", "amount", "currency"],
    "contract": ["quote_id", "status", "review_status", "signed_on", "amount", "currency"],
    "go_decision": DECISION,
}


class Deal:
    """One opportunity with everything recorded about it."""

    def __init__(self, row, related, rules):
        self.row, self.rules, self.today = row, rules, rules["today"]
        self.records = {name: [r for r in rows if r["opportunity_id"] == row["id"]] for name, rows in related.items()}
        replaced = {e["supersedes_id"] for e in self.records["evidence"]}
        # Unchecked drafts and corrected statements do not count.
        self.evidence = [e for e in self.records["evidence"]
                         if e["id"] not in replaced and e["checked_on"] and as_date(e["said_on"]) <= self.today]

    def people(self, role, former=False):
        """Contacts who hold a role now, or held it until somebody else took over. Wrongly identified people never count."""
        found = set()
        for s in self.records["stakeholder"]:
            ended = s["valid_to"] and as_date(s["valid_to"]) < self.today
            if role in (s["purchase_function"], s["judgment"]) and s["end_reason"] != "misidentified" and bool(ended) == former:
                found.add(s["contact_id"])
        if role == "champion":  # A title or a friendly attitude is not enough: a champion has acted for us.
            found &= {e["source_contact_id"] for e in self.evidence
                      if TOPICS[e["topic"]] == "champion" and e["origin"] == "first_hand" and e["stance"] == "supports"}
        return found

    def said(self, topic, lasting, by=None, written=False, quantified=False, since=None):
        """Has the customer said this first-hand, does the right person say it, and does it still hold?"""
        about = [e for e in self.evidence if e["topic"] == topic]
        direct = [e for e in about if e["origin"] == "first_hand" and e["source_contact_id"]]
        current = [e for e in direct if not by or e["source_contact_id"] in self.people(by)]
        firm = [e for e in current if e["stance"] == "supports" and (not written or e["form"] == "written")
                and (not quantified or e["value"] is not None) and (not since or as_date(e["said_on"]) >= since)]
        proof = max(firm, key=lambda e: (str(e["said_on"]), e["id"]), default=None)
        against = max((as_date(e["said_on"]) for e in current if e["stance"] == "opposes"), default=None)
        who = by.replace("_", " ") if by else "customer"
        if proof:
            said_on = as_date(proof["said_on"])
            if against and against >= said_on:
                return LAPSED, "The %s objected on %s" % (who, against), proof["id"]
            if not lasting and said_on < self.today - timedelta(days=int(self.rules["evidence_valid_days"])):
                return LAPSED, "Last confirmed on %s, too long ago" % said_on, proof["id"]
            return MET, "Confirmed by the %s on %s (%s)" % (who, said_on, proof["form"]), proof["id"]
        if by and any(e["source_contact_id"] in self.people(by, former=True) for e in direct if e["stance"] == "supports"):
            return LAPSED, "The %s who confirmed this has changed" % who, None
        if against:
            return OPEN, "The %s objects" % who, None
        if current:
            return OPEN, "Mentioned, but not %s" % ("in writing" if written else "with a number" if quantified else "recently enough"), None
        if about:
            return OPEN, "Only relayed, estimated or said by someone else", None
        return OPEN, "Nothing recorded", None

    def latest(self, name, *kinds):
        found = [r for r in self.records[name] if r["status"] != "void" and (not kinds or r["kind"] in kinds)]
        return max(found, key=lambda r: r["version"], default=None)

    def document(self, kind, *statuses, co_author=None, confirmed=False):
        found = self.latest("sales_document", kind)
        if not found:
            return OPEN, "No such document", None
        if found["status"] not in statuses:
            return OPEN, "Version %s is still %s" % (found["version"], found["status"]), found["id"]
        if co_author and found["co_author_contact_id"] not in self.people(co_author) | self.people(co_author, former=True):
            return OPEN, "Not prepared together with a %s" % co_author, found["id"]
        if confirmed and not (found["confirmed_by_contact_id"] and found["confirmed_on"]):
            return OPEN, "The customer has not confirmed version %s" % found["version"], found["id"]
        return MET, "Version %s is %s" % (found["version"], found["status"]), found["id"]

    def items(self, *kinds):
        plan = self.latest("sales_document", "validation_plan")
        return [i for i in self.records["document_item"] if plan and i["document_id"] == plan["id"] and i["kind"] in kinds]

    def meeting(self, allow_done, kind=None, role=None):
        found = [i for i in self.records["interaction"] if (not kind or i["kind"] == kind)
                 and (not role or i["contact_id"] in self.people(role))
                 and (i["status"] == "agreed" and as_date(i["planned_on"]) >= self.today or allow_done and i["status"] == "done")]
        first = max(found, key=lambda i: str(i["held_on"] or i["planned_on"]), default=None)
        return (MET, "%s on %s" % (first["status"].capitalize(), as_date(first["held_on"] or first["planned_on"])), first["id"]) \
            if first else (OPEN, "No date agreed with the customer", None)

    def signed(self):
        return next((c for c in self.records["contract"] if c["status"] == "signed"), None)

    def decision(self):
        return next((d for d in self.records["go_decision"] if d["id"] == self.row["last_decision_id"]), None)


def key_roles(deal, _):
    buyers = deal.people("economic_buyer")
    others = set().union(*(deal.people(role) for role in ("technical_evaluator", "business_user", "procurement", "legal", "finance")))
    if buyers and others - buyers:
        return MET, "Economic buyer and at least one other role are known", None
    return OPEN, "Only the economic buyer is known" if buyers else "The economic buyer is not known", None


def our_decision(deal, _):
    decision = deal.decision()
    if not decision or decision["conclusion"] != "go":
        return OPEN, "We have not decided to invest" if not decision else "The decision in force is no-go", decision and decision["id"]
    if as_date(decision["review_on"]) < deal.today:
        return LAPSED, "The decision was due for review on %s" % as_date(decision["review_on"]), decision["id"]
    return MET, "Go, up to %s person-days" % number(decision["days_cap"]).normalize(), decision["id"]


def validation_plan(deal, _):
    result = deal.document("validation_plan", "approved", "sent", "signed")
    criteria = deal.items("success_criterion")
    if result[0] == MET and not (criteria and all(i["target"] and i["judge_contact_id"] for i in criteria)):
        return OPEN, "Every success criterion needs a target and a person who judges it", result[2]
    return result


def both_contribute(deal, _):
    missing = [kind for kind in ("our_commitment", "customer_commitment") if not deal.items(kind)]
    return (OPEN, "Missing: " + ", ".join(missing), None) if missing else (MET, "Both sides have named their part", None)


def results_known(deal, _):
    criteria = deal.items("success_criterion")
    judged = [i for i in criteria if i["result"] in ("met", "not_met")]
    return (MET if criteria and len(judged) == len(criteria) else OPEN), "%d of %d criteria judged" % (len(judged), len(criteria)), None


def procurement_and_legal(deal, lasting):
    results = [deal.said(topic, lasting) for topic in ("procurement", "legal")]
    return next((r for r in results if r[0] != MET), results[0])


def reconfirmed(deal, lasting):
    case = deal.latest("sales_document", "final_business_case")
    if not case or not case["confirmed_on"]:
        return OPEN, "There is no confirmed final business case yet", None
    return deal.said("priority", lasting, by="economic_buyer", since=as_date(case["confirmed_on"]))


def formal_quote(deal, _):
    quote = deal.latest("quote", "formal")
    if not quote or quote["status"] not in ("sent", "accepted"):
        return OPEN, "No formal quote has been sent", quote and quote["id"]
    if as_date(quote["valid_until"]) < deal.today and quote["status"] != "accepted":
        return LAPSED, "The quote expired on %s" % as_date(quote["valid_until"]), quote["id"]
    return MET, "Version %s is %s" % (quote["version"], quote["status"]), quote["id"]


def contract_reviewed(deal, _):
    contract = next((c for c in deal.records["contract"] if c["status"] != "void" and c["review_status"] == "approved"), None)
    return (MET, "Review approved", contract["id"]) if contract else (OPEN, "No contract has passed the review", None)


def order_check(deal, _):
    quotes = {q["id"]: q for q in deal.records["quote"]}
    contracts = [c for c in deal.records["contract"] if c["status"] != "void"]
    if not contracts:
        return OPEN, "No contract yet", None
    for contract in contracts:
        quote = quotes.get(contract["quote_id"])
        if not quote or (number(quote["amount"]), quote["currency"]) != (number(contract["amount"]), contract["currency"]):
            return OPEN, "The contract does not match a quote", contract["id"]
    return MET, "Contract and quote show the same amount", contracts[0]["id"]


def contract_signed(deal, _):
    contract = deal.signed()
    return (MET, "Signed on %s" % as_date(contract["signed_on"]), contract["id"]) if contract else (OPEN, "Not signed", None)


def said(topic, **options):
    return lambda deal, lasting: deal.said(topic, lasting, **options)


def buyer(topic):
    return said(topic, by="economic_buyer")


def written_by_champion(topic):
    return said(topic, by="champion", written=True)


def document(kind, *statuses, **options):
    return lambda deal, _: deal.document(kind, *statuses, **options)


# Step, check, whether it stays done once reached, next step, rule.
# A condition that does not last is checked again on every review, also after the deal has moved on.
CHECKS = [
    ("discovery", "key_roles", False, "Find out who releases the money and who else is involved", key_roles),
    ("discovery", "pain_quantified", False, "Have the customer put a number on the problem", said("problem", quantified=True)),
    ("discovery", "impact_clear", False, "Ask what happens if nothing changes", said("consequence")),
    ("discovery", "status_quo_clear", True, "Ask how the customer handles this today", said("status_quo")),
    ("discovery", "next_step_agreed", False, "Agree a date for the next meeting", lambda d, _: d.meeting(False)),
    ("scope", "case_drafted_together", True, "Draft the business case together with the champion",
     document("initial_business_case", "approved", "sent", "signed", co_author="champion")),
    ("scope", "benefit_in_writing", True, "Ask the champion to confirm the benefit in writing", written_by_champion("benefit")),
    ("scope", "timing_in_writing", True, "Ask the champion to confirm the timing in writing", written_by_champion("timing")),
    ("scope", "budget_in_writing", True, "Ask the champion to confirm the budget in writing", written_by_champion("budget")),
    ("scope", "criteria_known", False, "Ask how the customer will compare the options", said("criteria")),
    ("scope", "buyer_meeting", True, "Fix the date and people for the meeting with the economic buyer",
     lambda d, _: d.meeting(True, role="economic_buyer")),
    ("go_no_go", "buyer_pain", False, "Hear the problem from the economic buyer", buyer("problem")),
    ("go_no_go", "buyer_priority", False, "Ask the economic buyer how important this is now", buyer("priority")),
    ("go_no_go", "buyer_benefit", False, "Confirm the benefit with the economic buyer", buyer("benefit")),
    ("go_no_go", "buyer_validation", False, "Agree the validation activities with the economic buyer", buyer("validation_plan")),
    ("go_no_go", "buyer_process", False, "Confirm the decision steps with the economic buyer", buyer("decision_steps")),
    ("go_no_go", "buyer_budget", False, "Confirm the budget with the economic buyer", buyer("budget")),
    ("go_no_go", "buyer_criteria", False, "Confirm the criteria with the economic buyer", buyer("criteria")),
    ("go_no_go", "review_meeting", True, "Fix the review meeting that follows the validation", lambda d, _: d.meeting(True, kind="validation_review")),
    ("go_no_go", "our_decision", False, "Decide go or no-go, with a limit and a review date", our_decision),
    ("validate", "plan_ready", True, "Finish the validation plan with measurable criteria", validation_plan),
    ("validate", "both_contribute", True, "Write down what each side contributes", both_contribute),
    ("validate", "results_known", True, "Have every success criterion judged", results_known),
    ("validate", "customer_confirmed", True, "Get the validation result confirmed in writing", document("validation_confirmation", "signed", confirmed=True)),
    ("validate", "contract_process_known", False, "Ask who approves and signs the contract, and in which order", said("approval")),
    ("business_case", "final_case", True, "Have the customer confirm the final business case", document("final_business_case", "approved", "sent", "signed", confirmed=True)),
    ("business_case", "buyer_investment", False, "Ask the economic buyer to approve the investment", buyer("investment")),
    ("business_case", "procurement_and_legal", True, "Talk to procurement and legal", procurement_and_legal),
    ("business_case", "negotiation_plan", True, "Approve the negotiation plan", document("negotiation_plan", "approved")),
    ("business_case", "buyer_reconfirmed", False, "Reconfirm the priority with the economic buyer", reconfirmed),
    ("negotiate", "formal_quote", False, "Send a formal quote that is still valid", formal_quote),
    ("negotiate", "contract_reviewed", True, "Finish the contract review", contract_reviewed),
    ("negotiate", "statement_of_work", True, "Approve the statement of work", document("statement_of_work", "approved", "sent", "signed")),
    ("negotiate", "order_check", False, "Clear the difference between contract and quote", order_check),
    ("negotiate", "contract_signed", True, "Get the contract signed", contract_signed),
    ("negotiate", "handover", True, "Hand over to delivery", document("handover_record", "approved", "signed")),
]


def load(rows, rules):
    ids = [row["id"] for row in rows]
    related = {name: read_in(name, ["opportunity_id"] + fields, "opportunity_id", ids) for name, fields in RELATED.items()}
    by_deal = {name: {} for name in related}
    for name, records in related.items():
        for record in records:
            by_deal[name].setdefault(record["opportunity_id"], []).append(record)
    return [Deal(row, {name: groups.get(row["id"], []) for name, groups in by_deal.items()}, rules) for row in rows]


def load_one(opportunity_id):
    rules = policy()
    return load([read_one("opportunity", OPPORTUNITY, opportunity_id)], rules)[0]


def load_active():
    rules = policy()
    return load([r for r in read("opportunity", OPPORTUNITY, ("status", "=", "active")) if r["stage"] != "lead"], rules), rules


def review(deal, *steps):
    """Return {check: (step, lasting, state, basis, record, next step)}, by default for every step reached so far."""
    steps = steps or STEPS[:STEPS.index(deal.row["stage"]) + 1]
    return {key: (step, lasting) + check(deal, lasting) + (next_step,)
            for step, key, lasting, next_step, check in CHECKS if step in steps}


def unmet(deal, *steps):
    return [key for key, result in review(deal, *steps).items() if result[2] != MET]


def in_pipeline(row):
    """Only active and qualified deals form the pipeline. Leads and unqualified deals are reported separately."""
    return row["status"] == "active" and row["stage"] != "lead" and bool(row["qualified_on"])
