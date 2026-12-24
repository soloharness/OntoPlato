"""What has to be true before something may be closed. Every check says yes, no or unconfirmed."""
from alerts import changes_on, explaining_changes
from facts import NO, UNCONFIRMED, YES
from findings import Findings
from incidents import Incidents, assets_in_open_incidents
from records import as_date, moment, read, read_one

EVIDENCE = ["kind", "result", "summary", "collected_by", "collected_on"]
MEASURE = ["incident_id", "kind", "asset_id", "account_id", "starts_at", "valid_until", "undo", "status", "ordered_by"]


def check(name, answer, detail):
    return {"check": name, "answer": answer, "detail": detail}


def yes_if(test):
    return YES if test else NO


def names(rows):
    return ", ".join(row["id"] for row in rows)


def evidence_for(field, object_id):
    """Oldest first."""
    return sorted(read("evidence", EVIDENCE, (field, "=", object_id)), key=lambda row: (str(row["collected_on"] or ""), row["id"]))


def finding_checks(rules, finding_id):
    findings = Findings(rules, ("id", "=", finding_id))
    if finding_id not in findings.rows:
        raise ValueError("This finding does not exist or is not readable")
    finding = findings.rows[finding_id]
    tasks = [t for t in read("remediation_task", ["kind", "owner", "status", "done_on"], ("finding_id", "=", finding_id)) if t["status"] != "cancelled"]
    done = [as_date(t["done_on"]) for t in tasks if t["status"] == "done" and t["done_on"]]
    finished = bool(tasks) and len(done) == len(tasks)
    retests = [e for e in evidence_for("finding_id", finding_id) if e["kind"] == "retest" and e["collected_on"] and finished and as_date(e["collected_on"]) >= max(done)]
    last = retests[-1] if retests else None
    checks = [check("Work is done", yes_if(finished), names(tasks) or "There is no task"),
              check("Retest after the work", YES if last and last["result"] == "gone" else NO if last else UNCONFIRMED, "%s: %s" % (last["id"], last["result"]) if last else "Nobody has tested again"),
              check("Tested by somebody else", UNCONFIRMED if not last or not last["collected_by"] else yes_if(last["collected_by"] not in {t["owner"] for t in tasks}), last["collected_by"] if last else None)]
    vulnerability, asset = findings.vulnerability(finding), findings.landscape.assets.get(finding["asset_id"]) or {}
    # A library inside another program has no version of its own here. Then the retest decides.
    if finding["treatment"] == "fix" and (not asset.get("software_name") or asset["software_name"].lower() == str(vulnerability["software_name"]).lower()):
        answer, why = findings.affected(finding)
        checks.append(check("Installed version is fixed", {YES: NO, NO: YES}.get(answer, UNCONFIRMED), why))
    return checks


def alert_checks(rules, alert_id):
    alert = read_one("alert", ["asset_id", "raised_at"], alert_id)
    proof = [e for e in evidence_for("alert_id", alert_id) if e["result"] in ("harmless", "clean")]
    changes = explaining_changes(alert, changes_on([alert["asset_id"]]))
    cases = sorted(assets_in_open_incidents().get(alert["asset_id"], []))
    checks = [check("Explained by evidence or an approved change", YES if proof or changes else UNCONFIRMED, names(proof) or ", ".join(changes) or "Nobody has recorded why it is harmless")]
    if cases:
        checks.append(check("Evidence, because the asset is part of an open incident", YES if proof else UNCONFIRMED, ", ".join(cases)))
    return checks


def measure_checks(rules, measure_id):
    measure = read_one("containment_measure", MEASURE, measure_id)
    ordered = moment(measure["starts_at"], "Ordered at")
    recent = [e for e in evidence_for("incident_id", measure["incident_id"]) if ordered and e["collected_on"] and as_date(e["collected_on"]) >= ordered.date()]
    checks = [check("Way back is written down", yes_if(measure["undo"]), measure["undo"])]
    if measure["kind"] == "suspend":
        proof = [e for e in recent if e["result"] == "credentials_changed"]
        return checks + [check("Credentials were changed", YES if proof else UNCONFIRMED, names(proof) or "No evidence since the suspension")]
    findings = Findings(rules, ("asset_id", "=", measure["asset_id"]))
    dangerous = [finding for finding in findings.rows.values() if findings.dangerous(finding)]
    proof = [e for e in recent if e["result"] == "clean"]
    return checks + [check("Asset was found clean", YES if proof else UNCONFIRMED, names(proof) or "No evidence since the isolation"),
                     check("No open vulnerability that attackers use", yes_if(not dangerous), names(dangerous) or None)]


def incident_checks(rules, incident_id):
    incidents = Incidents(rules, ("id", "=", incident_id))
    if incident_id not in incidents.rows:
        raise ValueError("This incident does not exist or is not readable")
    incident = incidents.rows[incident_id]
    level, _, missing = incidents.level(incident, incidents.facts(incident))
    decided = incident["severity"] and int(incident["severity"]) <= level
    of_incident = ("incident_id", "=", incident_id)
    active = [m for m in read("containment_measure", ["status"], of_incident) if m["status"] == "ordered"]
    waiting = [t for t in read("remediation_task", ["status"], of_incident) if t["status"] == "to_do"]
    alerts = [a for a in read("alert", ["asset_id"], ("status", "=", "open")) if a["asset_id"] and a["asset_id"] == incident["main_asset_id"]]
    checks = [check("Level is decided and its facts are known", NO if not decided else UNCONFIRMED if missing else YES, "Missing: " + ", ".join(sorted(missing)) if missing else "Level %s" % (incident["severity"] or "not decided")),
              check("No containment is left over", yes_if(not active), names(active) or None), check("No task is left over", yes_if(not waiting), names(waiting) or None),
              check("No open alert on the main asset", yes_if(not alerts), names(alerts) or None)]
    if incident["entry_finding_id"]:
        findings = Findings(rules, ("id", "=", incident["entry_finding_id"]))
        entry = findings.rows.get(incident["entry_finding_id"])
        checks.append(check("The way in is closed or has a valid exception", yes_if(entry["status"] in ("closed", "not_applicable") or findings.allowed_open(entry)) if entry else UNCONFIRMED, incident["entry_finding_id"]))
    obligations = read("reporting_obligation", ["requirement_id", "status", "sent_at"], of_incident)
    unsent = [o["requirement_id"] for o in obligations if o["status"] == "to_report" and not o["sent_at"]]
    sent = {o["requirement_id"] for o in obligations if o["status"] == "to_report" and o["sent_at"]}
    duties = [d for d in incidents.duties(incident) if d["rule"]["id"] not in sent]
    late = sorted(set(unsent) | {d["rule"]["id"] for d in duties if d["applies"] == YES})
    unclear = sorted(d["rule"]["id"] for d in duties if d["applies"] == UNCONFIRMED)
    checks.append(check("Every report that is due was sent", NO if late else UNCONFIRMED if unclear else YES, ", ".join(late + unclear) or None))
    return checks


CHECKS = {"finding": finding_checks, "alert": alert_checks, "containment_measure": measure_checks, "incident": incident_checks}


def readiness(rules, kind, object_id):
    if kind not in CHECKS:
        raise ValueError("The kind must be one of: " + ", ".join(CHECKS))
    return CHECKS[kind](rules, object_id)


def require(checks):
    unmet = ["%s (%s%s)" % (c["check"], c["answer"], ": " + c["detail"] if c["detail"] else "") for c in checks if c["answer"] != YES]
    if unmet:
        raise ValueError("Not ready: " + "; ".join(unmet))
