"""Find claims that hang together because different policyholders use the same phone or the same payee account."""
from collections import defaultdict, deque
from datetime import timedelta

from records import as_date, read, read_in

CLAIM = ["policy_id", "provider_id", "handler", "loss_type", "loss_on", "reported_on", "amount", "currency", "injury", "route", "status",
         "investigation_id", "investigation_outcome", "last_decision_id", "last_decline_id"]


class Network:
    """All claims reported within the link period, joined by the contacts they share."""

    def __init__(self, rules):
        self.rules = rules
        since = (rules["today"] - timedelta(days=int(rules["link_days"]))).isoformat()
        self.claims = {row["id"]: row for row in read("claim", CLAIM, ("reported_on", ">=", since))}
        policies = {row["id"]: row for row in read_in(
            "insurance_policy", ["policyholder_id", "product", "start_on", "end_on"], "id", (c["policy_id"] for c in self.claims.values()))}
        for claim in self.claims.values():
            if claim["policy_id"] not in policies:
                raise ValueError("The policy of claim %s is missing or not readable" % claim["id"])
            claim["policy"] = policies[claim["policy_id"]]
            claim["holder"] = claim["policy"]["policyholder_id"]
        self.points_of, self.claims_at = defaultdict(set), defaultdict(set)
        for row in read("claim_contact", ["claim_id", "contact_point_id"], ("recorded_on", ">=", since)):
            if row["claim_id"] in self.claims and row["contact_point_id"]:
                self.points_of[row["claim_id"]].add(row["contact_point_id"])
                self.claims_at[row["contact_point_id"]].add(row["claim_id"])
        shared = [point_id for point_id, claims in self.claims_at.items() if len(claims) > 1]
        self.points = {row["id"]: row for row in read_in("contact_point", ["kind", "label", "last_review_id"], "id", shared)}
        reviews = {row["id"]: row for row in read_in(
            "contact_review", ["conclusion", "valid_until", "status"], "id", (p["last_review_id"] for p in self.points.values()))}
        self.ordinary, self.busy = set(), set()
        for point_id, claims in self.claims_at.items():
            review = reviews.get((self.points.get(point_id) or {}).get("last_review_id"))
            if review and review["status"] == "effective" and review["conclusion"] == "ordinary" and as_date(review["valid_until"]) >= rules["today"]:
                self.ordinary.add(point_id)
            elif len(claims) >= int(rules["busy_contact_claims"]) and not (review and review["conclusion"] == "watch"):
                # A hotline or a broker would join everything into one group. A person has to say what it is.
                self.busy.add(point_id)

    def label(self, point_id):
        point = self.points.get(point_id)
        return "%s %s" % (point["kind"], point["label"]) if point else point_id

    def walk(self, claim_id):
        """Claims reachable over shared contacts, each with the step that led to it."""
        steps, queue = {claim_id: None}, deque([claim_id])
        while queue:
            current = queue.popleft()
            for point_id in sorted(self.points_of[current] - self.ordinary - self.busy):
                for other in sorted(self.claims_at[point_id] - set(steps)):
                    steps[other] = (current, point_id)
                    queue.append(other)
        return steps

    def is_group(self, claim_ids):
        """A family that shares a phone, or one customer with many vehicles, is not a group."""
        holders = {self.claims[c]["holder"] for c in claim_ids}
        return len(claim_ids) >= int(self.rules["group_claims"]) and len(holders) >= int(self.rules["group_holders"])

    def groups(self):
        """Every group once, and the group of each claim."""
        found, group_of, seen = [], {}, set()
        for claim_id in sorted(self.claims):
            if claim_id not in seen:
                members = sorted(self.walk(claim_id))
                seen.update(members)
                if self.is_group(members):
                    found.append(members)
                    group_of.update(dict.fromkeys(members, members))
        return found, group_of

    def shared_points(self, claim_ids):
        members = set(claim_ids)
        points = {p for c in claim_ids for p in self.points_of[c]} - self.ordinary - self.busy
        return sorted(p for p in points if len(self.claims_at[p] & members) > 1)
