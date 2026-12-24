# Security operations

[简体中文](README.zh-CN.md)

Which vulnerability do we fix first? May this one stay open? Is this alert an incident, whom do we have to tell, and by when? This sample answers with reasons and rules. A person decides.

Its point is something that a vulnerability scanner and an alert console cannot show separately: **the attackers came in through a vulnerability that somebody had allowed to stay open.** Findings, exceptions and incidents are linked here, so one question shows who allowed it, when and why, and that the reason had stopped being valid a week earlier.

It contains an ontology (17 classes, 34 relationships), nine read functions, twelve actions, one skill, one agent definition and fictional data.

## The model

| Group | Classes |
| --- | --- |
| What we have (5) | Organization Unit, Business System, Asset, Person, Account |
| Vulnerabilities (5) | Vulnerability, Finding, Exception, Task, Change |
| Incidents (4) | Alert, Incident, Containment Measure, Reporting Obligation |
| Rules and records (3) | Requirement, Evidence, Decision |

## Functions

| Question | Function |
| --- | --- |
| What should we fix today, and why? | *Findings by Urgency* |
| By when, and by which rule? | *Remediation Deadlines* |
| Which assets are affected? Which findings are false reports? | *Affected Assets* |
| Which exceptions no longer hold? Was one of them the way in? | *Exception Check* |
| Which alert comes first? | *Alerts by Priority* |
| How serious is the incident, and what do we not know yet? | *Incident Level* |
| To whom do we have to report, by when, and which fact is missing? | *Reporting Duties* |
| What stops if we isolate this server? | *Effect of Isolation* |
| Can this be closed? Which isolations have run out? | *Ready to Close?* |

- **Every rule answers yes, no or unconfirmed.** If a fact is missing, the function names it. A missing fact never counts as "no", "safe" or zero. See [`functions/facts.py`](functions/facts.py).
- **Ownership, critical infrastructure status, protection level, industry and country decide which rules apply.** A state-owned company is not critical infrastructure by itself, and a private one can be. In the sample, the private payment company has one hour to report, and ten minutes are left.
- **There is no score.** Lists are sorted by reasons that everybody can check.
- **An exception ends by itself**: on its last day, when it lasts too long, when the requester granted it, or when attackers start to use the vulnerability.

## Actions

| Purpose | Actions |
| --- | --- |
| Vulnerabilities | *Set Deadline*, *Select Treatment*, *Decide Exception* (by a second person), *Close Finding* (after somebody else has tested again) |
| Alerts | *Close Alert* (needs evidence or an approved change), *Escalate to Incident* |
| Incidents | *Set Incident Level*, *Order Isolation*, *Order Account Suspension*, *End or Extend Containment*, *Decide Reporting*, *Close Incident* |

**Actions only record decisions and tasks.** They touch no firewall, server or account and send no report. A person or your own system carries out the task, and the result comes back with your data. If somebody else changed the same object first, the action changes nothing and says so. The attempt stays in the records as `not_applied`.

## Install

You need a running OntoPlato instance, Node.js 24, and Docker access to its PostgreSQL container. The installer creates a separate domain and database.

```bash
export ONTOMATO_USERNAME=superAdmin
read -s ONTOMATO_PASSWORD && export ONTOMATO_PASSWORD
node examples/security-ops/install.mjs --url http://127.0.0.1:3000 \
  --state ~/ontoplato-samples/security-ops.json --create-domain --db-container ontoplato-postgres-1 --prepare-only
```

Configure a model in the new domain; publication needs it to explain the code. Then run the same command without `--create-domain` and `--prepare-only`. The state file holds generated passwords, so keep it private.

- `--language zh` installs the Chinese skill.
- `--verify` compares the results with the untouched sample. It fails once you have changed a finding or an incident.
- Business knowledge stays pending until an administrator reviews it.
- With a token or an API key, also set `ONTOMATO_USERNAME` to the login behind it. The action trials need it.
- **To try an action, add yourself to the class Person**, with your login as the ID and a role such as `security_manager`. The actions refuse everybody who is not listed there.

## Before you use real data

- **Check the rules.** They are records of the class Requirement. The Chinese reporting hours and levels and the GDPR rule are shortened from the public text and name their source. Everything marked `example value` is invented: days to fix, length of exceptions, hours of containment. None of it is legal advice.
- **This data is what an attacker wants most:** a list of what is still open, and where. Give read access to findings and exceptions only to people who need it.
- **Alerts and logs contain text written by attackers.** The functions never interpret it, and the skill tells the assistant to treat it as data. That lowers the risk but does not remove it, so keep the confirmation by a person.
- **Running an action needs an execution grant.** The installer grants nothing. The role in the class Person is a second check, so only administrators should be able to edit that class, and evidence.
- **`approvalMode: human` asks for confirmation in conversations; the server does not enforce it.** The checks inside each action always apply.
- Set `text_value` of `RULE-CLOCK` to your offset only, such as `+08:00`, so that the current time is used.

Simplifications: one main software and one main dependency per asset or system; versions are compared only if they are plain numbers, so a fix that a vendor ported back to an older version needs evidence; one main asset per incident. Not included: scanning, detection, forensics and carrying out changes.

## Test

```bash
node --test examples/security-ops/*.node-test.mjs
```

The tests need Node.js and Python 3 only. They run the packaged functions against an in-memory stand-in for `query_runtime`.
