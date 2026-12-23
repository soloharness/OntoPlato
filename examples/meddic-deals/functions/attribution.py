"""Who opened a customer, where the customer came from, and what kind of signing a contract is."""
import math
import re
import unicodedata
from datetime import date
from functools import lru_cache

from records import as_date, read, read_in, read_one

OPENED = ("outbound", "company_lead")
SOURCES = OPENED + ("taken_over_from_leaver", "taken_over_from_colleague", "existing_customer")


class Names:
    """Compare company names. A match is only a candidate; a person confirms the relation."""

    def __init__(self, rules, customers):
        words = {key: {w.strip().casefold() for w in str(rules[key] or "").split(",") if w.strip()} for key in ("name_suffixes", "invalid_names")}
        self.suffixes, self.invalid = words["name_suffixes"], words["invalid_names"]
        self.min_length, self.min_coverage = int(rules["name_min_length"]), float(rules["name_min_coverage"])
        self.customers, self.full, self.partial = customers, {}, {}
        for key, name in customers.items():
            core = self.core(name)
            self.full.setdefault(core, set()).add(key)
            for part in self._parts(core):
                self.partial.setdefault(part, set()).add(key)

    def _parts(self, core):
        """Every piece of a name that is long enough to match it. This saves comparing each lead with each customer."""
        shortest = max(self.min_length, math.ceil(len(core) * self.min_coverage / 100))
        return {core[start:start + size] for size in range(shortest, len(core) + 1) for start in range(len(core) - size + 1)}

    def find(self, name):
        """Return {customer: why it matches}."""
        core = self.core(name)
        found = set(self.partial.get(core, ())).union(*(self.full.get(part, ()) for part in self._parts(core) | {core}))
        matches = {key: self.match(name, self.customers[key]) for key in found}
        return {key: why for key, why in matches.items() if why}

    @lru_cache(maxsize=None)
    def core(self, name):
        plain = unicodedata.normalize("NFKC", name or "").casefold()
        plain = re.sub(r"\([^)]*\)|\[[^\]]*\]|【[^】]*】", " ", plain)
        core = "".join(w for w in re.split(r"[\W_]+", plain) if w not in self.suffixes)
        for suffix in sorted((s for s in self.suffixes if not s.isascii()), key=len, reverse=True):
            core = core.replace(suffix, "")
        return "" if core in self.invalid or "xxx" in core else core

    def match(self, left, right):
        short, long = sorted((self.core(left), self.core(right)), key=len)
        if not short:
            return None
        if short == long:
            return "same name"
        coverage = 100 * len(short) / len(long)
        return "%d%% of the longer name" % coverage if short in long and len(short) >= self.min_length and coverage >= self.min_coverage else None


class Facts:
    """Visits, deals, leads, contracts and handovers, for all customers or for the one that owns organization_id."""

    def __init__(self, rules, organization_id=None):
        self.rules, self.today = rules, rules["today"]
        if organization_id:
            read_one("organization", ["id"], organization_id)
        self.organizations = {o["id"]: o for o in read("organization", ["name", "level", "parent_id", "account_owner", "imported_first_signed_on"])}
        self.employees = {e["id"]: e for e in read("employee", ["kind", "role", "joined_on", "left_on"])}
        self.customer = {key: self._entity(key) for key in self.organizations}
        wanted = organization_id and [key for key, entity in self.customer.items() if entity == self.customer[organization_id]]

        def rows(name, fields):
            fields = ["organization_id"] + fields
            return read_in(name, fields, "organization_id", wanted) if wanted else read(name, fields)

        deal = ["source_type", "inquiry_on", "inquiry_unit", "first_assignee", "accepted_by", "accepted_on", "created_by", "created_on", "created_via",
                "stage", "status", "owner", "amount", "currency", "candidate_status", "not_self_sourced", "forecast_category", "close_on"]
        self.deals = rows("opportunity", deal)
        if wanted:  # Leads that nobody has linked to a customer yet
            known = {d["id"] for d in self.deals}
            self.deals += [d for d in read("opportunity", ["organization_id"] + deal, ("source_type", "=", "company_lead"), ("organization_id", "is", None))
                           if d["id"] not in known]
        self.visits = [v for v in rows("interaction", ["opportunity_id", "seller", "counterpart", "held_on", "status", "not_self_sourced"])
                       if v["status"] == "done" and as_date(v["held_on"]) <= self.today]
        self.contracts = [c for c in rows("contract", ["name", "nature", "seller", "status", "signed_on", "amount", "currency"])
                          if c["status"] == "signed" and as_date(c["signed_on"]) <= self.today]
        self.corrections = [c for c in rows("attribution_correction", ["seller", "corrected_source", "corrected_year", "reason", "status", "reviewed_on"])
                            if c["status"] == "confirmed"]
        self.leads = [d for d in self.deals if d["source_type"] == "company_lead" and d["inquiry_on"]]
        self.names = Names(rules, {key: self.organizations[key]["name"] for key in set(self.customer.values())})
        self.lead_customers = {lead["id"]: self._lead_customers(lead) for lead in self.leads}
        self.leads_of = group(self.leads, lambda d: d["first_assignee"] or d["owner"])
        self.seller_leads = {}
        for lead in self.leads:
            for customer in self.lead_customers[lead["id"]]:
                self.seller_leads.setdefault((lead["first_assignee"] or lead["owner"], customer), []).append(lead)
        self.contracts_of = group(self.contracts, lambda c: self.customer.get(c["organization_id"]))
        self.members = group(self.organizations.values(), lambda o: self.customer[o["id"]])
        self._contacts()
        self._handovers()

    def _entity(self, key):
        """A department belongs to the company above it. Branches and subsidiaries are customers of their own."""
        seen = set()
        while key in self.organizations and self.organizations[key]["level"] == "department" and self.organizations[key]["parent_id"] in self.organizations:
            if key in seen:
                raise ValueError("Organization %s is its own parent" % key)
            seen.add(key)
            key = self.organizations[key]["parent_id"]
        return key

    def is_person(self, employee):
        return self.employees.get(employee, {}).get("kind") == "person"

    def _contacts(self):
        """{customer: {seller: [(date, visit or deal, record)]}}. Automation and channel meetings are not customer contacts."""
        self.contacts, by_id = {}, {d["id"]: d for d in self.deals}
        found = [(v["seller"], v["held_on"], "visit", v) for v in self.visits if v["counterpart"] == "customer"]
        found += [(d["accepted_by"] or d["created_by"], d["accepted_on"] or d["created_on"], "deal", d) for d in self.deals if d["stage"] != "lead"]
        for seller, day, kind, record in found:
            customer = self.customer.get(record["organization_id"])
            if customer and day and as_date(day) <= self.today and self.is_person(seller):
                lead = by_id.get(record["opportunity_id"]) if kind == "visit" else record
                self.contacts.setdefault(customer, {}).setdefault(seller, []).append((as_date(day), kind, {**record, "lead": lead}))
        for sellers in self.contacts.values():
            for events in sellers.values():
                events.sort(key=lambda e: (e[0], e[1], e[2]["id"]))

    def _handovers(self):
        deal_customer = {d["id"]: self.customer.get(d["organization_id"]) for d in self.deals}
        self.handovers = {}
        events = read("change_event", ["organization_id", "opportunity_id", "kind", "occurred_on", "before_value", "after_value", "status"],
                      ("kind", "in", ["account_owner", "deal_owner"]), ("status", "=", "effective"))
        for e in events:
            customer = self.customer.get(e["organization_id"]) or deal_customer.get(e["opportunity_id"])
            if customer and self.is_person(e["before_value"]):
                self.handovers.setdefault((customer, e["after_value"]), []).append((as_date(e["occurred_on"]), e["id"], e["kind"], e["before_value"]))

    def first_signed(self, customer):
        """The earliest of the imported date and every signed contract, for the company and its departments."""
        dates = [o["imported_first_signed_on"] for o in self.members[customer]] + [c["signed_on"] for c in self.contracts_of.get(customer, [])]
        return min((as_date(d) for d in dates if d), default=None)

    def opener(self, customer, seller):
        """Return (first contact, opened by this seller, why)."""
        everyone = self.contacts.get(customer, {})
        if seller not in everyone:
            return None, False, "No contact recorded"
        first, signed = everyone[seller][0][0], self.first_signed(customer)
        joined = as_date(self.employees[seller]["joined_on"])
        if signed and (signed < first or joined and signed < joined):
            return first, False, "Already a customer since %s" % signed
        earlier = [day for other, events in everyone.items() if other != seller for day, _, _ in events if day < first]
        if earlier:
            if years_before(first, int(self.rules["dormant_years"])) > max(earlier):
                return first, True, "Reopened: no contact since %s and never signed" % max(earlier)
            return first, False, "Someone else had contact on %s" % min(earlier)
        together = {other for other, events in everyone.items() if events[0][0] == first}
        owners = {self.organizations[customer]["account_owner"]} | {key[1] for key in self.handovers if key[0] == customer}
        if len(together) > 1 and together & owners and seller not in owners:
            return first, False, "Joint first contact; a colleague became the account owner"
        return first, True, "First contact" if len(together) == 1 else "Joint first contact"

    def _lead_customers(self, lead):
        """The confirmed customer of a lead, or else every customer whose name matches."""
        if lead["candidate_status"] == "confirmed" or lead["stage"] != "lead":
            customer = self.customer.get(lead["organization_id"])
            return {customer: "confirmed"} if customer else {}
        return {} if lead["candidate_status"] == "rejected" else {
            key: "unconfirmed, " + why for key, why in self.names.find(lead["inquiry_unit"]).items()}

    def lead_trace(self, customer, seller, first):
        """Why this counts as a company lead, or None. A lead that arrives after the first contact changes nothing."""
        for _, kind, record in [e for e in self.contacts[customer][seller] if e[0] == first]:
            lead = record["lead"]
            if lead and lead["source_type"] == "company_lead" and lead["inquiry_on"] and as_date(lead["inquiry_on"]) <= first:
                return "The first %s belongs to company lead %s" % (kind, lead["id"])
            if kind == "deal" and record["created_via"] == "lead_conversion":
                return "The first deal was converted from a lead"
            if record["not_self_sourced"]:
                return "The first %s is marked as not self-sourced" % kind
        for lead in self.seller_leads.get((seller, customer), []):
            if as_date(lead["inquiry_on"]) <= first:
                return "Lead %s of %s (%s)" % (lead["id"], as_date(lead["inquiry_on"]), self.lead_customers[lead["id"]][customer])
        return None

    @lru_cache(maxsize=None)
    def source(self, customer, seller):
        first, opened, reason = self.opener(customer, seller)
        trace = self.lead_trace(customer, seller, first) if opened else None
        if opened:
            source = "company_lead" if trace else "outbound"
        else:
            handover = max(self.handovers.get((customer, seller), []), default=None)
            left = handover and as_date(self.employees[handover[3]]["left_on"])
            source = "existing_customer" if not handover else \
                "taken_over_from_leaver" if left and left <= self.today else "taken_over_from_colleague"
            if handover:
                reason += "; taken over from %s on %s" % (handover[3], handover[0])
        year = first.year if opened else None
        # The rule result stays visible next to a confirmed correction; statistics use the corrected value.
        mine = [c for c in self.corrections if c["seller"] == seller and self.customer.get(c["organization_id"]) == customer]
        fix = max(mine, key=lambda c: (str(c["reviewed_on"]), c["id"]), default=None)
        return {"first_contact": first, "reason": reason, "lead_trace": trace, "rule_source": source,
                "source": fix["corrected_source"] if fix else source,
                "year": (fix["corrected_year"] or year) if fix and fix["corrected_source"] in OPENED else None if fix else year,
                "correction": fix and fix["reason"]}

    def opened_customers(self, seller, year):
        """Customers this seller opened in the year, up to the same day of the year as today, so that years compare."""
        until = same_day(self.today, year)
        for customer, sellers in self.contacts.items():
            if seller in sellers:
                result = self.source(customer, seller)
                if result["source"] in OPENED and result["year"] == year and (result["first_contact"].year != year or result["first_contact"] <= until):
                    events = [e for e in sellers[seller] if result["first_contact"] <= e[0] <= until and e[0].year == year]
                    visits, deals = ([e for e in events if e[1] == kind] for kind in ("visit", "deal"))
                    yield {"customer": customer, "source": result["source"], "visits": len(visits), "deals": len(deals),
                           "valid": len(visits) >= int(self.rules["valid_visits"]) or bool(deals)}

    def contract_kind(self, contract):
        if contract["nature"]:
            return contract["nature"], "recorded"
        # "Operations" or "service" in a name proves nothing: many buyers can only purchase under such a title.
        words = [w.strip().casefold() for w in str(self.rules["maintenance_words"] or "").split(",") if w.strip()]
        found = any(w in (contract["name"] or "").casefold() for w in words)
        return ("maintenance_expansion" if found else "new_project"), "derived from the name"

    def signing(self, contract):
        customer = self.customer.get(contract["organization_id"])
        if not customer or not contract["seller"]:
            raise ValueError("Contract %s has no readable signing organization or no salesperson" % contract["id"])
        first_deal = as_date(contract["signed_on"]) == self.first_signed(customer)
        source, (kind, kind_basis) = self.source(customer, contract["seller"]), self.contract_kind(contract)
        signing_group = {"company_lead": "lead_conversion", "outbound": "new_business" if first_deal else "own_customer"}.get(source["source"], "taken_over")
        return {"customer": customer, "first_deal": first_deal, "kind": kind, "kind_basis": kind_basis, "group": signing_group, "source": source}

    def lead_result(self, lead, seller):
        """What this seller did with the customer after the inquiry, whether or not anyone linked the records."""
        after, matches = as_date(lead["inquiry_on"]), []
        for customer, basis in sorted(self.lead_customers[lead["id"]].items()):
            if seller in self.contacts.get(customer, {}):
                later = [e for e in self.contacts[customer][seller] if e[0] >= after]
                matches.append({"customer": customer, "basis": basis, "visits": [e for e in later if e[1] == "visit"], "deals": [e for e in later if e[1] == "deal"],
                                "contracts": [c["id"] for c in self.contracts_of.get(customer, []) if c["seller"] == seller and as_date(c["signed_on"]) >= after]})
        return matches


def group(rows, key):
    groups = {}
    for row in rows:
        groups.setdefault(key(row), []).append(row)
    return groups


def same_day(day, year):
    return date(year, day.month, 28 if (day.month, day.day) == (2, 29) else day.day)


def years_before(day, years):
    return same_day(day, day.year - years)


def the_year(value, today):
    year = int(value) if str(value or "").strip().isdigit() else 0
    if not 2000 <= year <= today.year:
        raise ValueError("Give a year up to %d" % today.year)
    return year
