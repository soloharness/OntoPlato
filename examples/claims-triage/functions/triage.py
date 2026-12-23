"""Suggest a route for each claim, with every reason. Only people route, investigate or decline a claim."""
from collections import defaultdict
from datetime import timedelta

from network import Network
from records import as_date, number, read, read_in

REASONS = {
    "LINKED_GROUP": "Shares contacts with claims of other policyholders",
    "DOCUMENT_CONTRADICTS": "A checked document contradicts the claim",
    "EARLY_LOSS": "The loss happened soon after the policy started",
    "REPEATED_CLAIMS": "Several claims by the same person in one year",
    "LATE_REPORT": "Reported long after the loss",
    "POLICY_NOT_IN_FORCE": "The policy was not in force on the day of the loss",
    "INVESTIGATION_CONFIRMED": "An investigation confirmed the suspicion",
    "INVESTIGATION_INCONCLUSIVE": "An investigation could not settle the suspicion",
    "INJURY": "Somebody was injured",
    "ABOVE_FAST_TRACK_LIMIT": "The amount is above the fast-track limit",
    "OTHER_CURRENCY": "The fast-track limit is in another currency",
    "AMOUNT_MISSING": "No amount has been recorded",
    "DOCUMENT_MISSING": "A required document is missing",
    "DOCUMENT_NOT_CHECKED": "Nobody has checked a required document yet",
    "BUSY_CONTACT": "A contact is used by unusually many claims and nobody has said what it is",
}


def required_documents(rules):
    """'collision: photo, repair_estimate; theft: police_report' becomes a set for each type of loss."""
    pairs = (part.split(":") for part in rules["required_documents"].split(";") if part.strip())
    return {loss_type.strip(): {kind.strip() for kind in kinds.split(",")} for loss_type, kinds in pairs}


class Triage:
    def __init__(self, rules, network=None):
        self.rules, self.network = rules, network or Network(rules)
        self.groups, self.group_of = self.network.groups()
        claims = self.network.claims.values()
        open_ids = [c["id"] for c in claims if c["status"] == "open"]
        self.documents = defaultdict(list)
        for row in read_in("claim_document", ["claim_id", "kind", "result", "checked_by"], "claim_id", open_ids):
            self.documents[row["claim_id"]].append(row)
        self.closed_on = {row["id"]: as_date(row["closed_on"]) for row in read_in(
            "investigation", ["closed_on"], "id", (c["investigation_id"] for c in claims))}
        self.persons = {row["id"] for row in read_in("party", ["kind"], "id", (c["holder"] for c in claims)) if row["kind"] == "person"}
        self.required = required_documents(rules)
        self.history = self._history({c["holder"] for c in claims if c["status"] == "open"} & self.persons)

    def _history(self, holders):
        """Reporting dates per person. The period can be longer than the one used for links."""
        owner = {row["id"]: row["policyholder_id"] for row in read_in("insurance_policy", ["policyholder_id"], "policyholder_id", holders)}
        dates = defaultdict(list)
        for row in read_in("claim", ["policy_id", "reported_on"], "policy_id", owner):
            dates[owner[row["policy_id"]]].append(as_date(row["reported_on"]))
        return dates

    def _new_since(self, group, closed_on):
        return any(as_date(self.network.claims[c]["reported_on"]) > closed_on for c in group)

    def reasons(self, claim):
        rules, policy, found = self.rules, claim["policy"], []
        loss_on, reported_on = as_date(claim["loss_on"]), as_date(claim["reported_on"])
        outcome, closed_on = claim["investigation_outcome"], self.closed_on.get(claim["investigation_id"])
        group = self.group_of.get(claim["id"])
        # A claim that was cleared stays cleared until the group grows again.
        if group and not (outcome == "unfounded" and closed_on and not self._new_since(group, closed_on)):
            found.append("LINKED_GROUP")
        if outcome in ("confirmed", "inconclusive"):
            found.append("INVESTIGATION_" + outcome.upper())

        documents = self.documents[claim["id"]]
        checked = {d["kind"] for d in documents if d["checked_by"] and d["result"] == "consistent"}
        required = self.required.get(claim["loss_type"])
        if any(d["checked_by"] and d["result"] == "inconsistent" for d in documents):
            found.append("DOCUMENT_CONTRADICTS")
        if required is None or required - {d["kind"] for d in documents}:
            found.append("DOCUMENT_MISSING")
        elif any(d["kind"] in required - checked and not d["checked_by"] for d in documents):
            found.append("DOCUMENT_NOT_CHECKED")

        in_force = as_date(policy["start_on"]) <= loss_on <= as_date(policy["end_on"])
        if not in_force:
            found.append("POLICY_NOT_IN_FORCE")
        elif loss_on < as_date(policy["start_on"]) + timedelta(days=int(rules["early_loss_days"])):
            found.append("EARLY_LOSS")
        if (reported_on - loss_on).days > int(rules["late_report_days"]):
            found.append("LATE_REPORT")
        since = reported_on - timedelta(days=int(rules["repeat_days"]))
        if sum(since < day <= reported_on for day in self.history.get(claim["holder"], [])) >= int(rules["repeat_claims"]):
            found.append("REPEATED_CLAIMS")
        if claim["injury"] == "yes":
            found.append("INJURY")
        if claim["amount"] is None:
            found.append("AMOUNT_MISSING")
        elif claim["currency"] != rules["currency"]:
            found.append("OTHER_CURRENCY")
        elif number(claim["amount"]) > number(rules["fast_track_limit"]):
            found.append("ABOVE_FAST_TRACK_LIMIT")
        if self.network.points_of[claim["id"]] & self.network.busy:
            found.append("BUSY_CONTACT")
        return found

    @staticmethod
    def suggest(reasons):
        """One weak signal is not enough to put a customer under investigation."""
        if "LINKED_GROUP" in reasons or "DOCUMENT_CONTRADICTS" in reasons and {"EARLY_LOSS", "REPEATED_CLAIMS"} & set(reasons):
            return "investigation"
        return "manual_review" if reasons else "fast_track"

    def under_investigation(self, claim):
        return claim["route"] == "investigation" and not claim["investigation_outcome"]
