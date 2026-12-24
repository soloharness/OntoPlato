"""Reasons to look at an alert first, and approved work that explains it."""
from facts import YES, CII, Landscape
from findings import UNRESOLVED, Findings
from incidents import assets_in_open_incidents
from records import by_key, moment, read, read_in

ALERT = ["title", "severity", "asset_id", "account_id", "raised_at", "status", "incident_id", "last_decision_id"]
REASONS = {
    "ASSET_IN_INCIDENT": "The asset is part of an open incident", "EXPLOITED_VULNERABILITY": "The asset has an open vulnerability that attackers use",
    "PRIVILEGED_ACCOUNT": "A privileged account is involved", "CRITICAL_SYSTEM": "The system is critical", "TOOL_SAYS_HIGH": "The detection tool rates it high",
    "ASSET_UNKNOWN": "The asset or its criticality is not recorded", "EXPECTED_CHANGE": "Approved work took place on this asset at that time"}


def explaining_changes(alert, changes):
    raised = moment(alert["raised_at"], "Raised at")
    return [change["id"] for change in changes if raised and change["asset_id"] and change["asset_id"] == alert["asset_id"] and change["status"] in ("approved", "done")
            and change["window_start"] and change["window_end"] and moment(change["window_start"]) <= raised <= moment(change["window_end"])]


def changes_on(asset_ids):
    return read_in("change_request", ["title", "asset_id", "window_start", "window_end", "status"], "asset_id", asset_ids)


class Alerts:
    def __init__(self, rules, *tests):
        self.rows = read("alert", ALERT, *tests)
        assets = {row["asset_id"] for row in self.rows if row["asset_id"]}
        self.landscape, self.changes, self.incidents = Landscape(assets), changes_on(assets), assets_in_open_incidents()
        self.accounts = by_key(read_in("account", ["name", "privileged"], "id", (row["account_id"] for row in self.rows)))
        findings = Findings(rules, ("status", "in", list(UNRESOLVED)))
        self.dangerous = {finding["asset_id"] for finding in findings.rows.values() if finding["asset_id"] in assets and findings.dangerous(finding)}

    def reasons(self, alert):
        facts = self.landscape.facts(alert["asset_id"])
        account = self.accounts.get(alert["account_id"]) or {}
        tests = {"ASSET_IN_INCIDENT": alert["asset_id"] in self.incidents, "EXPLOITED_VULNERABILITY": alert["asset_id"] in self.dangerous,
                 "PRIVILEGED_ACCOUNT": account.get("privileged") == YES, "CRITICAL_SYSTEM": facts["criticality"] == "high" or facts[CII] == YES,
                 "TOOL_SAYS_HIGH": alert["severity"] == "high", "ASSET_UNKNOWN": not facts["criticality"], "EXPECTED_CHANGE": bool(explaining_changes(alert, self.changes))}
        return [code for code, found in tests.items() if found]

    @staticmethod
    def priority(reasons):
        """Plain groups instead of a score, so that everybody can check why an alert comes first."""
        if {"ASSET_IN_INCIDENT", "EXPLOITED_VULNERABILITY"} & set(reasons) or {"PRIVILEGED_ACCOUNT", "CRITICAL_SYSTEM"} <= set(reasons):
            return "now"
        if "EXPECTED_CHANGE" in reasons:
            return "explained"
        return "today" if reasons else "routine"
