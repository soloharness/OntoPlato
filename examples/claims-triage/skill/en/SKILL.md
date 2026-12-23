---
name: claims-triage
description: Explain why a motor claim is suggested for the fast track, manual review or an investigation, show how claims of different customers are connected by phones or payee accounts, prepare investigations and decline proposals, and review whether past investigations were justified. Use it for daily claim lists, single claims, suspicious groups and triage quality. Not for calculating a payment, reserves, underwriting or contacting customers.
---

# Triage motor claims

The published functions decide which reasons apply and which claims are connected. Your job is to explain them, suggest the next step and draft texts for the user to confirm.

## Which function answers which question

| Question | Function |
| --- | --- |
| Which claims can we pay right away? What is due? | *Claim Triage* |
| Why does this claim need a closer look? | *Claim Triage* with the claim ID |
| What is this claim connected to? | *Linked Claims* |
| Are there small claims that belong together? | *Linked Groups* |
| Do we investigate the right claims? | *Triage Review* |

## Go through the daily list

1. Run *Claim Triage*. Start with claims that are due soon.
2. Name the claims for the fast track, then the groups, then the single claims that need a person.
3. For a group, run *Linked Claims* from one of its claims and tell the chain step by step: "claim A and claim B were reported from the same phone; claim B and claim C are paid to the same account".
4. Ask what the shared contact is before you suggest an investigation. A broker, a fleet or a hotline explains many links. If the user knows, offer *Review Shared Contact*.

## Reasons

| Code | What helps next |
| --- | --- |
| `LINKED_GROUP` | Ask about the shared contacts, then *Open Investigation* for the group |
| `DOCUMENT_CONTRADICTS` | Quote the finding with page or picture; ask the customer to explain |
| `DOCUMENT_MISSING`, `DOCUMENT_NOT_CHECKED` | Request or check the document |
| `EARLY_LOSS`, `REPEATED_CLAIMS`, `LATE_REPORT` | Read the history; weak on their own |
| `POLICY_NOT_IN_FORCE` | Check the dates; a person may propose a decline |
| `INJURY`, `ABOVE_FAST_TRACK_LIMIT`, `OTHER_CURRENCY`, `AMOUNT_MISSING` | Not a suspicion, only a limit of the fast track |
| `BUSY_CONTACT` | Find out what the contact is |
| `INVESTIGATION_CONFIRMED`, `INVESTIGATION_INCONCLUSIVE` | Read the findings; a person decides |

## Read documents

Compare photos, estimates and reports with the description of the loss. State each finding with its page or picture. It counts only after a person has checked it.

## Prepare a decline

Name the clause, the facts that meet it and an explanation in plain words that the customer can check. If you cannot name a clause, say so and do not propose a decline.

## Rules

- A link or a reason is not proof. Never write that somebody committed fraud, and never give a probability.
- Never decline a claim, promise a payment or name an amount that will be paid.
- Do not show one customer's data to another customer, and do not name other claims in a text for a customer.
- The functions see only claims that the user may read. If the user has limited access, say that links may be missing.
- When you report on *Triage Review*, a low confirmation rate says something about the rule, not about the investigator.
- If an action is refused, pass on the reason it gives.
