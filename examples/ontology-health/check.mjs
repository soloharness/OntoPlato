#!/usr/bin/env node
// Checks the health of one domain's ontology and writes a report. Reads only.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { Client } from '../manufacturing/lib/client.mjs';
import { collect } from './collect.mjs';
import { page } from './page.mjs';
import { compare, examine, report } from './rules.mjs';
import { describe, labels } from './text.mjs';

const usage = `node examples/ontology-health/check.mjs --url URL --out DIR [options]

  --name TEXT                    Title of the report (default: ontology)
  --language en|zh               Language of the page (default: en)
  --previous FILE                Earlier health.json. Marks what is new; old problems no longer fail the check
  --fresh CLASS.ATTRIBUTE=DAYS   The newest date may be this old. Repeat for more classes
  --run-metrics                  Also run published metrics that need no parameters
  --slow-seconds N               Limit for those runs (default: 10)
  --model-only                   Do not count records
  --parallel N                   Queries at the same time, 1 to 8 (default: 3)

Credentials: ONTOMATO_API_KEY, or ONTOMATO_TK, or ONTOMATO_USERNAME and ONTOMATO_PASSWORD.
Exit code: 0 no problem, 1 at least one (new) problem, 2 the check itself did not work.`;

const whole = (value, name, low, high) => {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < low || parsed > high) throw Error(`--${name} must be a whole number from ${low} to ${high}`);
  return parsed;
};

function freshRule(value) {
  const match = /^([^=]+)\.([^.=]+)=(\d{1,5})$/.exec(value);
  if (!match) throw Error(`--fresh expects CLASS.ATTRIBUTE=DAYS, not "${value}"`);
  return { className: match[1], field: match[2], days: Number(match[3]) };
}

export async function run(argv, env = process.env, print = console.log) {
  const { values } = parseArgs({ args: argv, options: {
    help: { type: 'boolean' }, url: { type: 'string' }, out: { type: 'string' }, name: { type: 'string', default: 'ontology' }, language: { type: 'string', default: 'en' },
    previous: { type: 'string' }, fresh: { type: 'string', multiple: true, default: [] }, 'run-metrics': { type: 'boolean', default: false }, 'slow-seconds': { type: 'string', default: '10' },
    'model-only': { type: 'boolean', default: false }, parallel: { type: 'string', default: '3' },
  } });
  if (values.help) { print(usage); return 0; }
  if (!values.url || !values.out) throw Error('--url and --out are required. See --help');
  if (!labels[values.language]) throw Error('--language must be en or zh');
  if (values['model-only'] && values.fresh.length) throw Error('--fresh needs the data; remove --model-only');
  const options = { fresh: values.fresh.map(freshRule), slowMs: whole(values['slow-seconds'], 'slow-seconds', 1, 3600) * 1000 };
  const parallel = whole(values.parallel, 'parallel', 1, 8);
  // Read first, so that a wrong path fails before the check and --out may be the same directory.
  const previous = values.previous ? JSON.parse(readFileSync(values.previous, 'utf8')) : null;

  const client = new Client(values.url, env.ONTOMATO_API_KEY ? { 'X-API-Key': env.ONTOMATO_API_KEY } : { tk: env.ONTOMATO_TK ?? '' });
  if (!env.ONTOMATO_API_KEY && !env.ONTOMATO_TK) {
    if (!env.ONTOMATO_USERNAME || !env.ONTOMATO_PASSWORD) throw Error('No credentials. See --help');
    await client.login(env.ONTOMATO_USERNAME, env.ONTOMATO_PASSWORD);
  }
  const snapshot = await collect(client, { data: !values['model-only'], runMetrics: values['run-metrics'], parallel });
  const result = report(snapshot, examine(snapshot, options), { name: values.name, options });
  if (previous) compare(result, previous);

  const directory = resolve(values.out);
  mkdirSync(directory, { recursive: true });
  writeFileSync(resolve(directory, 'health.json'), `${JSON.stringify(result, null, 2)}\n`);
  writeFileSync(resolve(directory, 'health.html'), page(result, values.language));

  const text = labels[values.language];
  print(['problem', 'warning', 'unchecked', 'note'].map(level => `${text[level]}: ${result.summary[level]}`).join('   '));
  for (const finding of result.findings.filter(item => item.level === 'problem')) {
    const { title, detail } = describe(finding, values.language);
    print(`- ${finding.isNew ? `[${text.fresh}] ` : ''}${title}: ${finding.subject}. ${detail}`);
  }
  print(resolve(directory, 'health.html'));
  return result.findings.some(finding => finding.level === 'problem' && (!previous || finding.isNew)) ? 1 : 0;
}

if (process.argv[1] && import.meta.filename === resolve(process.argv[1])) {
  run(process.argv.slice(2)).then(code => { process.exitCode = code; }, error => { console.error(`Error: ${error.message}`); process.exitCode = 2; });
}
