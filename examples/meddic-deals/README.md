# B2B deals with MEDDIC evidence

[简体中文](README.zh-CN.md)

This sample follows a deal through six sales steps, from the first inquiry to the signed contract. It answers two kinds of questions from the same records:

- **Deal review:** What has the customer actually confirmed, and what is only our opinion?
- **Yearly review:** Who opened this customer, did the company leads pay off, and which signings are new business?

It contains an ontology (17 classes, 37 relationships), nine read functions, eleven actions, one skill, one agent definition and fictional data. The model is adapted from an existing six-step sales ontology design; company-specific fields, systems, people and figures are not part of it.

## The model

| Group | Classes |
| --- | --- |
| Business objects | Organization, Contact, Opportunity, Stakeholder, Interaction, Sales Document (with numbered items), Quote, Contract, Sales Task |
| Records that are only added | Evidence, Go or No-Go Decision, Change Event, Attribution Correction |
| Reference data | Employee or System Account, Source Record, Sales Policy |

- **A lead is the first stage of an opportunity, not a separate object.** The ID stays the same from the inquiry to the contract. The original inquiry never changes. Duplicate leads are merged and keep their own date and source.
- **Evidence has one topic.** 33 topics belong to eight dimensions: the six MEDDIC elements plus paper process and competition. Each record says who told us, whether it is first-hand, relayed or our estimate, and when it was said, recorded and checked.
- **Six kinds of change are recorded as events:** account owner, deal owner, stage, forecast, lead assignment and closing. The object shows the current value and points at the event that set it.

## Deal review

| Question | Function |
| --- | --- |
| What is missing? Can the deal move on? | *Gate Review* |
| Where do forecast and facts differ? | *Forecast Review* |
| How big is the pipeline? | *Pipeline Summary* |

Each step ends with a set of checks, 36 in total. They are listed in [`functions/gates.py`](functions/gates.py). A check is `met`, `lapsed` or `open`, and **nobody can enter it**.

- **Milestones stay done, conditions can lapse.** A meeting that took place stays done. The buyer's priority lapses after 90 days, after an objection, or when a new person becomes the buyer.
- **Only the economic buyer speaks for the economic buyer.** "The champion says the CFO agreed" is relayed.
- **A champion is somebody who has acted for us.** A title or a friendly attitude is not enough.
- **Leaving Discovery qualifies a deal.** Only qualified, active deals count as pipeline.
- **Go needs seven confirmations from the buyer** and a date for the review meeting. It sets a limit for person-days and cost. A proof of concept needs a go decision in force, a finished plan and enough remaining budget.
- **A signed contract wins the deal**, if it was reviewed and matches its quote.

## Yearly review

| Question | Function |
| --- | --- |
| Who opened this customer? | *Customer Attribution* |
| Which signings are new business? | *Signing Review* |
| Who opened new customers, compared with earlier years? | *New Customer Review* |
| What became of the leads? | *Lead Review* |
| Which leads belong to a known customer? | *Unlinked Leads* |
| What should we ask in the review? | *Review Prompts* |

The rules are in [`functions/attribution.py`](functions/attribution.py).

- **The first contact opens a customer**, unless the customer signed earlier or somebody else was there first. A customer without contact for more than two years who never signed can be opened again.
- **A lead counts only if it came before the first contact.** Leads that nobody linked are matched by company name. A match is a candidate until a person confirms it.
- **Each branch or subsidiary is a customer of its own.** A department is not.
- **Results can be corrected, facts cannot.** One person proposes a correction, another one confirms it. The result of the rule stays visible.
- **Review prompts are questions for a conversation**, not a rating of people.

Thresholds are data in `sales_policy`, with one record per version, and attribution results name the version they used. The values are examples, not recommendations.

## Actions

| Purpose | Actions |
| --- | --- |
| Leads | *Confirm Customer of a Lead*, *Assign Lead or Deal*, *Close Lead or Deal* |
| Deals | *Record Evidence*, *Move Stage*, *Update Forecast*, *Decide Go or No-Go*, *Request Task* |
| Customers | *Change Account Owner*, *Propose Attribution Correction*, *Review Attribution Correction* |

If somebody else changed the same object first, the action changes nothing and says so. The attempt stays in the records as `not_applied`.

## Install

You need a running OntoPlato instance, Node.js 24, and Docker access to its PostgreSQL container. The installer creates a separate domain and database.

```bash
export ONTOMATO_USERNAME=superAdmin
read -s ONTOMATO_PASSWORD && export ONTOMATO_PASSWORD
node examples/meddic-deals/install.mjs --url http://127.0.0.1:3000 \
  --state ~/ontoplato-samples/meddic-deals.json --create-domain --db-container ontoplato-postgres-1 --prepare-only
```

Configure a model in the new domain; publication needs it to explain the code. Then run the same command without `--create-domain` and `--prepare-only`. The state file holds generated passwords, so keep it private.

- `--language zh` installs the Chinese skill.
- `--verify` compares the results with the untouched sample. It fails once you have changed records that affect them.
- Business knowledge stays pending until an administrator reviews it.

## Permissions

The installer grants nothing. Decide these points before you use real data:

- **Attribution needs access to all visits, deals and contracts.** If some are hidden, a customer can look newly opened although a colleague was there first. The functions cannot detect that. Grant them to people with full access.
- **Restrict leads by row.** Before assignment, only lead operations should see them; afterwards the owner and their team.
- **Running an action needs an execution grant.** Give *Decide Go or No-Go* and *Review Attribution Correction* only to people who may decide this.
- **`approvalMode: human` asks for confirmation in conversations; the server does not enforce it.** The checks inside each action always apply. If you need a second approval, put the action in a workflow.

## Connect your CRM

- Join on the IDs of the source system, never on names. Keep several source records per opportunity in `source_record`.
- Map leads and opportunities to one class. If your CRM links them, use one ID; otherwise let *Unlinked Leads* find candidates.
- Import employees with their dates, and mark automation accounts as `system`.
- Import a first signing date for contracts that are older than your data.
- Fill change events from the CRM history and mark them as `backfilled`.
- Leave `sales_policy.sample_today` empty, so that the current date is used.

Not included: marketing, price calculation, delivery, payments, revenue recognition, customer messages and writing back to the CRM.

## Test

```bash
node --test examples/meddic-deals/sample.node-test.mjs
```

The tests need Node.js and Python 3 only. They run the packaged functions against an in-memory stand-in for `query_runtime`.
