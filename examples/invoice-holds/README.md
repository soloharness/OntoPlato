# Invoice holds sample

[简体中文](README.zh-CN.md)

ERP systems already compare purchase orders, receipts and invoices, and put an invoice on hold when they disagree. This sample covers the step after that: **why is this invoice on hold, who can clear it, and can it be released now?**

It contains an ontology (9 classes, 9 relationships), three read functions, three actions, one skill, one agent definition and fictional data.

| Question | Capability |
| --- | --- |
| Why is this invoice on hold? | Function *Explain Invoice Hold* |
| What should we work on first? | Function *Invoice Hold Worklist* |
| How much money is held, and by what? | Function *Held Value by Cause* |
| Ask someone to fix it | Action *Open Hold Resolution Task* |
| The cause is gone | Action *Release Invoice Hold* |
| We accept the difference | Action *Release Invoice with Exception* |

## Rules

The reasons and who acts on them are listed in [the skill](skill/en/SKILL.md). The code is in [`functions/hold_rules.py`](functions/hold_rules.py).

- **Quantities.** Invoices for the same order line queue up: approved and paid ones first, then pending ones by entry time. Each invoice is compared with what the earlier ones leave over, so two invoices for the same goods cannot both pass.
- **Receipts.** `match_type` on the order line selects two-, three- or four-way matching.
- **Prices.** An invoice is over when the unit price exceeds the percentage limit, or the total excess on the order line exceeds the amount limit.
- **Tolerances** are records in `match_tolerance`. The sample values are not recommendations.
- **Holds the rules do not cover**, such as a manual hold, are reported as `UNEXPLAINED_HOLD` and never released here.

Every release checks the rules again, refuses the person who entered the invoice, and stores who decided what and why.

## Install

You need a running OntoPlato instance, Node.js 24, and Docker access to its PostgreSQL container. The installer creates a separate domain and database.

```bash
export ONTOMATO_USERNAME=superAdmin
read -s ONTOMATO_PASSWORD && export ONTOMATO_PASSWORD
node examples/invoice-holds/install.mjs --url http://127.0.0.1:3000 \
  --state ~/ontoplato-samples/invoice-holds.json --create-domain --db-container ontoplato-postgres-1 --prepare-only
```

Configure a model in the new domain; publication needs it to explain the code. Then run the same command without `--create-domain` and `--prepare-only`. The state file holds generated passwords, so keep it private.

- `--language zh` installs the Chinese skill.
- `--verify` compares the hold reasons with the untouched sample. It fails once you have released an invoice.
- Business knowledge stays pending until an administrator reviews it.

## Permissions

- **Running an action needs an execution grant.** Give *Release Invoice with Exception* only to people who may accept the risk. The installer does not grant anything.
- **`approvalMode: human` asks for confirmation in conversations; the server does not enforce it.** The checks inside each action always apply. If you need a second person to approve, put the action in a workflow.
- **People who release invoices must be able to read all invoices on the same order lines.** If an invoice line is visible but its invoice is not, the check stops. Rows hidden completely cannot be detected.

## Connect your ERP

Map your own tables to the same classes. Keep these points in mind:

- `entered_by` has to use OntoPlato login names, or the separation-of-duties check has no effect.
- Write decisions to your own table and let your existing ERP interface remove the block. Do not write to ERP tables directly.
- Queries stop at 20,000 rows by default. If the invoices of ten suppliers exceed that, the check refuses to answer instead of using part of the data; archive or partition old invoices in your mapping.
- Credit notes, unit-of-measure conversion and freight lines are not covered. Lines without an order are reported as `NO_PO_LINE`.

## Test

```bash
node --test examples/invoice-holds/sample.node-test.mjs
```

The tests need Node.js and Python 3 only. They run the packaged functions against an in-memory stand-in for `query_runtime`.
