# Ontology health check

[中文](README.zh-CN.md)

Reads one domain and writes a page that answers three questions: Can the assistant rely on this ontology? Which records do its answers silently leave out? What has stopped running since the last check?

It only reads. It installs nothing on the platform and has no dependencies beyond Node.js 24.

```bash
export ONTOMATO_API_KEY=change-me
node examples/ontology-health/check.mjs --url https://ontoplato.example.com --out ./health --name "Sales domain"
```

`health/health.html` is one file that works offline. `health/health.json` holds the same result for scripts and for the next comparison.

## What it checks

| | Problem | Warning | Note |
|---|---|---|---|
| **Model** | Relationship to a missing class or attribute | No single primary key, class without description, two classes with the same display name | Attributes without description, class without relationships |
| **Data** | References without a matching record, duplicate primary keys, data older than you allow | Class without records, relationship that no record uses | Attributes never filled |
| **Metrics and actions** | Action on a missing class, metric that does not run (`--run-metrics`) | Published without description, failed code explanation, waiting for review for 7 days, slow metric | |
| **Triggers** | Last run failed, paused, planned start missed by an hour | | |

Whatever could not be looked at appears as **Not checked**. It never counts as sound.

## Run it regularly

```bash
node examples/ontology-health/check.mjs --url "$URL" --out ./health --name "Sales domain" \
  --previous ./health/health.json --fresh sales_order.ordered_on=2
```

- `--previous` marks what is new, and lists what was solved. Known problems no longer fail the check, so an old domain can start with it today.
- `--fresh CLASS.ATTRIBUTE=DAYS` says how old the newest date may be. Nothing is guessed: without this option, age is not judged.
- Exit code 0: no (new) problem. 1: at least one. 2: the check itself did not work.
- Leave out `--previous` on the first run. Keep the first report under another name if you always want to compare with the same state: a problem counts as known from the second run on.

`--help` lists all options.

## Good to know

- **Account.** Counts cover the records the account can see. With row permissions, a reference can look broken only because the target is hidden. Use an account that sees the whole domain and may read the model.
- **Load.** One counting query per class (one more for every 40 attributes) and two per relationship, three at a time. They read whole tables, so run the check at a quiet hour for large sources, or use `--model-only`. `--run-metrics` runs Python code, one metric after another.
- **Privacy.** The report holds names, counts, the newest dates of `--fresh` and the error messages of triggers. It holds no records. Still, it describes your model: treat it as internal.
- **Not counted.** Relationships through link tables or graphs, relationships between two primary keys, and records without a primary key value. An empty text counts as filled, but not as a reference.

## Files and tests

`collect.mjs` reads, `rules.mjs` decides, `text.mjs` holds the wording in both languages, `page.mjs` writes the page. To add a check, add a code to `levels` and its wording.

```bash
node --test examples/ontology-health/health.node-test.mjs
```

The tests run against a small stand-in for the platform with planted defects (`testing/server.mjs`).
