"""Findings: is the asset affected, by when must it be fixed, and does a permission still hold?"""
import re
from datetime import timedelta

from facts import NO, UNCONFIRMED, YES, Landscape, both, conditions, open_facts
from records import as_date, by_key, read, read_in

FINDING = ["asset_id", "vulnerability_id", "first_seen", "last_seen", "status", "treatment", "due_on", "last_decision_id"]
VULNERABILITY = ["title", "software_name", "fixed_version", "severity", "exploited_since"]
EXCEPTION = ["finding_id", "reason", "compensation", "requested_by", "requested_on", "valid_until", "status", "decided_by", "decided_on"]
AFFECTED = {YES: "affected", NO: "not_affected", UNCONFIRMED: "unconfirmed"}
UNRESOLVED = ("open", "in_treatment", "accepted")
ENDING_SOON_DAYS = 14


def version(value):
    """Compares plain numbers such as 4.2.10 only. Anything else needs a person."""
    if not re.fullmatch(r"\d+(\.\d+)*", str(value or "").strip()):
        return None
    parts = [int(part) for part in str(value).strip().split(".")]
    while parts and parts[-1] == 0:
        parts.pop()
    return parts


def affected(vulnerability, asset):
    software, wanted = asset.get("software_name"), vulnerability["software_name"]
    if not software or not wanted:
        return UNCONFIRMED, "The software is not recorded"
    if software.lower() != wanted.lower():
        return UNCONFIRMED, "%s is not recorded on this asset, only %s" % (wanted, software)
    if not vulnerability["fixed_version"]:
        return YES, "There is no fixed version yet"
    installed, fixed = version(asset["software_version"]), version(vulnerability["fixed_version"])
    if installed is None or fixed is None:
        return UNCONFIRMED, "The installed version is missing or cannot be compared"
    return (YES if installed < fixed else NO), "Installed %s, fixed in %s" % (asset["software_version"], vulnerability["fixed_version"])


def exploited(vulnerability, day):
    return bool(vulnerability["exploited_since"]) and as_date(vulnerability["exploited_since"]) <= day


def longest_exception(rules, is_exploited):
    """The shortest limit that fits."""
    facts = {"exploited": YES if is_exploited else NO}
    fitting = [(int(rule["limit_value"]), rule["id"]) for rule in rules.of("exception_days") if both(conditions(rule, facts).values()) == YES]
    if not fitting:
        raise ValueError("No rule says how long an exception may last")
    return min(fitting)


class Findings:
    def __init__(self, rules, *tests):
        self.rules = rules
        self.rows = by_key(read("finding", FINDING, *tests))
        self.vulnerabilities = by_key(read_in("vulnerability", VULNERABILITY, "id", (f["vulnerability_id"] for f in self.rows.values())))
        self.landscape = Landscape(f["asset_id"] for f in self.rows.values())
        self.exceptions = {}
        for row in read_in("exception", EXCEPTION, "finding_id", self.rows):
            self.exceptions.setdefault(row["finding_id"], []).append(row)

    def vulnerability(self, finding):
        found = self.vulnerabilities.get(finding["vulnerability_id"])
        if not found:
            raise ValueError("The vulnerability of finding %s is missing or not readable" % finding["id"])
        return found

    def facts(self, finding):
        known = self.vulnerability(finding)
        return {**self.landscape.facts(finding["asset_id"]), "severity": known["severity"], "exploited": YES if exploited(known, self.rules.today) else NO}

    def affected(self, finding):
        return affected(self.vulnerability(finding), self.landscape.assets.get(finding["asset_id"]) or {})

    def due(self, finding):
        """Last day by the strictest rule that fits, and the facts that could still make it earlier."""
        facts, seen, known = self.facts(finding), as_date(finding["first_seen"]), self.vulnerability(finding)
        if not seen:
            return {"on": None, "rule": None, "missing": {"first seen"}}
        sure, possible = [], []
        for rule in self.rules.of("remediation_days"):
            answers = conditions(rule, facts)
            # The clock for attacks starts when the attacks start, not when we first saw the finding.
            start = max(seen, as_date(known["exploited_since"])) if rule["exploited"] and facts["exploited"] == YES else seen
            last_day = start + timedelta(days=int(rule["limit_value"]))
            fits = both(answers.values())
            if fits == YES:
                sure.append((last_day, rule["id"]))
            elif fits == UNCONFIRMED:
                possible.append((last_day, open_facts(answers)))
        last_day, rule_id = min(sure) if sure else (None, None)
        missing = {fact for day, facts_open in possible if not last_day or day < last_day for fact in facts_open}
        return {"on": last_day, "rule": rule_id, "missing": missing}

    def deadline(self, finding):
        """A person may set an earlier day than the rule, never a later one."""
        days = [day for day in (self.due(finding)["on"], as_date(finding["due_on"])) if day]
        return min(days) if days else None

    def exception_state(self, exception):
        """First the state that matters most, then every problem."""
        if exception["status"] != "granted":
            return {"requested": "waiting"}.get(exception["status"], exception["status"]), []
        known, problems = self.vulnerability(self.rows[exception["finding_id"]]), []
        until, decided = as_date(exception["valid_until"]), as_date(exception["decided_on"])
        if not until or not decided or until < self.rules.today:
            problems.append("expired")
        # What was accepted then was a vulnerability that nobody used.
        if decided and exploited(known, self.rules.today) and not exploited(known, decided):
            problems.append("basis_changed")
        if not exception["decided_by"] or exception["decided_by"] == exception["requested_by"]:
            problems.append("self_approved")
        if until and decided and (until - decided).days > longest_exception(self.rules, exploited(known, decided))[0]:
            problems.append("too_long")
        if problems:
            return problems[0], problems
        return ("ending_soon" if (until - self.rules.today).days <= ENDING_SOON_DAYS else "valid"), []

    def permission(self, finding):
        """State of the best exception. Only valid and ending_soon allow a finding to stay open."""
        states = [self.exception_state(row)[0] for row in self.exceptions.get(finding["id"], [])]
        for state in ("valid", "ending_soon", "basis_changed", "self_approved", "too_long", "expired", "waiting"):
            if state in states:
                return state
        return "none"

    def allowed_open(self, finding):
        return finding["status"] == "accepted" and self.permission(finding) in ("valid", "ending_soon")

    def dangerous(self, finding):
        """Attackers use it and nothing shows that this asset is safe."""
        return finding["status"] in UNRESOLVED and self.facts(finding)["exploited"] == YES and self.affected(finding)[0] != NO
