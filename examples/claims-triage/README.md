# Motor claims triage

[简体中文](README.zh-CN.md)

Which motor claims can be paid right away, which need a person, and which belong together? This sample suggests a route for every open claim and shows its reasons. A person decides.

Its point is something that a score per claim cannot show: **six small, well-documented claims from six customers look fine one by one, but three phones and one payee account connect them.** Phones and accounts are objects of their own here, so claims of different customers meet at them.

It contains an ontology (14 classes, 14 relationships), four read functions, six actions, one skill, one agent definition and fictional data.

## The model

| Group | Classes |
| --- | --- |
| Business objects (10) | Party, Insurance Policy, Claim, Service Provider, Contact Point, Contact of a Claim, Claim Document, Policy Clause, Investigation, Employee |
| Records that are only added (3) | Triage Decision, Contact Review, Decline Proposal |
| Reference data (1) | Triage Policy, one record per version of the rules |

## Functions

| Question | Function |
| --- | --- |
| Which claims can we pay right away, and what is due? | *Claim Triage* |
| What is this claim connected to, step by step? | *Linked Claims* |
| Which small claims belong together? | *Linked Groups* |
| Do we investigate the right claims? | *Triage Review* |

The rules are in [`functions/network.py`](functions/network.py) and [`functions/triage.py`](functions/triage.py).

- **A group needs three claims from three policyholders** that share phones or payee accounts, directly or over other claims. A couple with one phone, a fleet with many vehicles or a popular garage does not make a group.
- **Shared contacts often have a good reason.** A person can record that a phone belongs to a broker. Until that review runs out, the phone links nothing.
- **A contact used by very many claims links nothing either**, but its claims go to a person until somebody says what the contact is. This keeps a hotline from putting everybody under suspicion.
- **One weak signal is not enough.** An early loss or a contradicting photo alone leads to manual review, not to an investigation.
- **Reading a document is not checking it.** What an assistant found in a photo counts after a person has checked it.
- **Cleared claims stay cleared** until new claims join the group.
- ***Triage Review* checks the rules themselves:** how many investigations each reason caused, how many were justified, and which fast-track claims now belong to a group.

## Actions

| Purpose | Actions |
| --- | --- |
| Route | *Route Claim*: the fast track is refused while any reason speaks against it |
| Investigate | *Open Investigation* for one claim or its group, *Close Investigation*, *Review Shared Contact* |
| Decline | *Propose Decline* with clause, facts and explanation; *Decide Decline* by a second person |

Paying, calculating the amount and writing to the customer stay in your claims system. If somebody else changed the same object first, the action changes nothing and says so. The attempt stays in the records as `not_applied`.

## Install

You need a running OntoPlato instance, Node.js 24, and Docker access to its PostgreSQL container. The installer creates a separate domain and database.

```bash
export ONTOMATO_USERNAME=superAdmin
read -s ONTOMATO_PASSWORD && export ONTOMATO_PASSWORD
node examples/claims-triage/install.mjs --url http://127.0.0.1:3000 \
  --state ~/ontoplato-samples/claims-triage.json --create-domain --db-container ontoplato-postgres-1 --prepare-only
```

Configure a model in the new domain; publication needs it to explain the code. Then run the same command without `--create-domain` and `--prepare-only`. The state file holds generated passwords, so keep it private.

- `--language zh` installs the Chinese skill.
- `--verify` compares the results with the untouched sample. It fails once you have routed or closed a claim.
- Business knowledge stays pending until an administrator reviews it.

## Before you use real data

- **Check the rules with your legal, compliance and data protection teams.** The thresholds are examples, not recommendations. A suggested investigation is not a finding, and a decline always needs a person.
- **Store a keyed hash and a masked label for phones and accounts**, not the value itself. Normalize the value before hashing, or equal numbers will not match.
- **Links need access to all claims of the period.** If some are hidden from a user, groups look smaller. The functions cannot detect that.
- **Running an action needs an execution grant.** The installer grants nothing. Give *Decide Decline* only to people who may decide this.
- **`approvalMode: human` asks for confirmation in conversations; the server does not enforce it.** The checks inside each action always apply.
- Leave `triage_policy.sample_today` empty, so that the current date is used.
- Use OntoPlato login names in `claim.handler`; otherwise the check for a second person has no effect.

Not included: health and property claims, reserves, payments, recovery of paid claims, underwriting and writing back to the claims system.

## Test

```bash
node --test examples/claims-triage/sample.node-test.mjs
```

The tests need Node.js and Python 3 only. They run the packaged functions against an in-memory stand-in for `query_runtime`.
