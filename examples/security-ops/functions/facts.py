"""What is known about an asset, and whether a rule fits it. The answer is yes, no or unconfirmed."""
from records import by_key, read, read_in

YES, NO, UNCONFIRMED = "yes", "no", "unconfirmed"
# Field of the rule and the fact it is compared with.
CONDITIONS = [("ownership_types", "ownership"), ("cii", "critical infrastructure status"), ("industries", "industry"), ("countries", "country"),
              ("severities", "severity"), ("exposure", "exposure"), ("exploited", "exploited"), ("personal_data", "people leaked")]
CII = "critical infrastructure status"
# Only an authority designates critical infrastructure. A reported change does not end the designation.
CII_STATUS = {"designated": YES, "change_reported": YES, "withdrawn": NO, "none_received": NO}


def both(answers):
    """One clear "no" settles it. Otherwise a missing fact leaves it open; it never counts as "no"."""
    answers = list(answers)
    return NO if NO in answers else UNCONFIRMED if UNCONFIRMED in answers else YES


def split(value):
    return [part.strip() for part in str(value or "").split(",") if part.strip()]


def conditions(rule, facts):
    answers = {fact: UNCONFIRMED if not facts.get(fact) else YES if facts[fact] in split(rule[field]) else NO for field, fact in CONDITIONS if rule[field]}
    if rule["min_protection_level"]:
        level = facts.get("protection level")
        answers["protection level"] = UNCONFIRMED if level is None else YES if int(level) >= int(rule["min_protection_level"]) else NO
    return answers


def open_facts(answers):
    return {fact for fact, answer in answers.items() if answer == UNCONFIRMED}


def listed(values):
    return ", ".join(sorted(values)) or None


class Landscape:
    """Assets with their systems and units."""

    def __init__(self, asset_ids=()):
        self.units = by_key(read("org_unit", ["name", "ownership_type", "industry", "country"]))
        self.systems = by_key(read("business_system", ["name", "org_unit_id", "depends_on_id", "criticality", "protection_level", "cii_status"]))
        self.assets = by_key(read_in("asset", ["name", "system_id", "kind", "exposure", "software_name", "software_version"], "id", asset_ids))

    def system_facts(self, system_id):
        system = self.systems.get(system_id) or {}
        unit = self.units.get(system.get("org_unit_id")) or {}
        return {"system": system.get("name"), "unit": unit.get("name"), "ownership": unit.get("ownership_type"), "industry": unit.get("industry"), "country": unit.get("country"),
                "criticality": system.get("criticality"), "protection level": system.get("protection_level"), CII: CII_STATUS.get(system.get("cii_status"))}

    def facts(self, asset_id):
        asset = self.assets.get(asset_id) or {}
        return {"asset": asset.get("name"), "exposure": asset.get("exposure"), **self.system_facts(asset.get("system_id"))}

    def affected_systems(self, system_id):
        """The system itself and everything that cannot run without it, step by step."""
        found, waiting = {system_id: (0, None)}, [system_id]
        while waiting:
            current = waiting.pop(0)
            for other in self.systems.values():
                if other["depends_on_id"] == current and other["id"] not in found:
                    found[other["id"]] = (found[current][0] + 1, current)
                    waiting.append(other["id"])
        return found
