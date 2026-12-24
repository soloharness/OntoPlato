"""Incidents: level, reporting duties and the assets involved. Missing facts keep an answer open."""
from datetime import timedelta

from facts import CII, NO, UNCONFIRMED, YES, Landscape, both, conditions, open_facts
from records import by_key, moment, number, read, read_in

INCIDENT = ["title", "status", "severity", "lead", "main_asset_id", "entry_finding_id", "noticed_at", "outage_minutes", "people_leaked", "direct_loss", "loss_currency", "last_decision_id"]
FACTS = {"outage_minutes": "outage minutes", "people_leaked": "people leaked", "direct_loss": "direct loss"}
LOWEST_LEVEL = 4


class Incidents:
    def __init__(self, rules, *tests):
        self.rules = rules
        self.rows = by_key(read("incident", INCIDENT, *tests))
        self.landscape = Landscape(row["main_asset_id"] for row in self.rows.values())

    def facts(self, incident):
        return self.landscape.facts(incident["main_asset_id"])

    def level(self, incident, facts):
        """The most serious level that is certain, the rules behind it, and the facts that could make it more serious."""
        certain, possible = [], []
        for rule in self.rules.of("severity_level"):
            answers, value = conditions(rule, facts), incident[rule["metric"]]
            if rule["metric"] == "direct_loss" and value and incident["loss_currency"] != rule["limit_unit"]:
                value = None  # never compare amounts in different currencies
            answers[FACTS[rule["metric"]]] = UNCONFIRMED if value is None else YES if number(value) >= number(rule["limit_value"]) else NO
            fits = both(answers.values())
            if fits == YES:
                certain.append((int(rule["level"]), rule["id"]))
            elif fits == UNCONFIRMED:
                possible.append((int(rule["level"]), open_facts(answers)))
        level = min((found for found, _ in certain), default=LOWEST_LEVEL)
        return level, [rule_id for found, rule_id in certain if found == level], {fact for found, facts_open in possible if found < level for fact in facts_open}

    def applies(self, rule, incident):
        """If the critical infrastructure status is unknown, try both. If both give the same answer, the status does not matter."""
        facts = self.facts(incident)
        answers, missing = set(), set()
        for status in [facts[CII]] if facts[CII] else [YES, NO]:
            known = {**facts, CII: status}
            level, _, could_rise = self.level(incident, known)
            level = min(level, int(incident["severity"] or LOWEST_LEVEL))  # a person may see more than the rules
            leaked = incident["people_leaked"]
            known["people leaked"] = None if leaked is None else YES if number(leaked) > 0 else NO
            parts = conditions(rule, known)
            if rule["up_to_level"] and level > int(rule["up_to_level"]):
                parts["level"] = UNCONFIRMED if could_rise else NO
            answer = both(parts.values())
            answers.add(answer)
            if answer == UNCONFIRMED:
                missing |= {fact for fact in open_facts(parts) if fact != "level"} | (could_rise if parts.get("level") == UNCONFIRMED else set())
        if len(answers) > 1:
            return UNCONFIRMED, missing | {CII}
        return answers.pop(), missing

    def duties(self, incident):
        noticed = moment(incident["noticed_at"], "Noticed at")
        rows = []
        for rule in self.rules.of("report_hours"):
            answer, missing = self.applies(rule, incident)
            rows.append({"rule": rule, "applies": answer, "missing": missing | (set() if noticed or answer == NO else {"noticed at"}),
                         "due": noticed + timedelta(hours=float(rule["limit_value"])) if noticed else None})
        return rows


def assets_in_open_incidents():
    """Main asset, isolated assets and the assets of all alerts that belong to the incident."""
    found = {}
    cases = read("incident", ["main_asset_id"], ("status", "=", "open"))
    ids = [case["id"] for case in cases]
    pairs = [(case["main_asset_id"], case["id"]) for case in cases]
    for name in ("containment_measure", "alert"):
        pairs += [(row["asset_id"], row["incident_id"]) for row in read_in(name, ["asset_id", "incident_id"], "incident_id", ids)]
    for asset_id, incident_id in pairs:
        if asset_id:
            found.setdefault(asset_id, set()).add(incident_id)
    return found
