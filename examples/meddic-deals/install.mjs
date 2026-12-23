import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { Client, waitFor } from '../manufacturing/lib/client.mjs';
import { actions, agent, metrics, trials } from './capabilities.mjs';
import { data, datasetSql, ontomap } from './model.mjs';
import { expectedGates, expectedPipeline, expectedSignings, expectedSources } from './sample.mjs';
import { zip } from './lib/zip.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const { values: args } = parseArgs({ options: {
  url: { type: 'string' }, state: { type: 'string' }, 'create-domain': { type: 'boolean' }, 'db-container': { type: 'string' },
  'db-host': { type: 'string', default: 'postgres' }, language: { type: 'string', default: 'en' },
  'prepare-only': { type: 'boolean' }, verify: { type: 'boolean' }, help: { type: 'boolean' },
} });
if (args.help) {
  console.log('node examples/meddic-deals/install.mjs --url URL --state OUTSIDE_REPO/state.json --create-domain --db-container NAME [--db-host HOST] [--language en|zh] [--prepare-only]\nRepeat with the same --state to resume, or add --verify for read-only checks. Credentials: ONTOMATO_USERNAME / ONTOMATO_PASSWORD, or ONTOMATO_TK / ONTOMATO_API_KEY for an existing empty domain.');
  process.exit(0);
}
if (!args.url || !args.state) throw Error('--url and --state are required');
if (!['en', 'zh'].includes(args.language)) throw Error('--language must be en or zh');
const statePath = path.resolve(args.state);
const repository = path.resolve(root, '../..');
if (statePath.startsWith(repository + path.sep)) throw Error('Keep private installation state outside the repository');
fs.mkdirSync(path.dirname(statePath), { recursive: true, mode: 0o700 });
const state = fs.existsSync(statePath) ? JSON.parse(fs.readFileSync(statePath, 'utf8')) : { version: 1, url: args.url, metrics: {}, actions: {}, stages: {} };
if (state.url !== args.url || state.version !== 1) throw Error('State belongs to another URL or package version');
const save = () => { fs.writeFileSync(statePath, JSON.stringify(state, null, 2), { mode: 0o600 }); };
const stage = async (key, run) => {
  if (state.stages[key]) return;
  console.log(`Installing ${key}…`);
  await run();
  state.stages[key] = true;
  save();
};
const stamp = crypto.createHash('sha256').update(statePath).digest('hex').slice(0, 12);
const client = new Client(args.url, process.env.ONTOMATO_API_KEY ? { 'X-API-Key': process.env.ONTOMATO_API_KEY } : { tk: process.env.ONTOMATO_TK ?? '' });

async function signIn() {
  if (state.admin && state.domainId) await client.login(state.admin.username, state.admin.password, state.domainId);
  else if (process.env.ONTOMATO_USERNAME && process.env.ONTOMATO_PASSWORD) await client.login(process.env.ONTOMATO_USERNAME, process.env.ONTOMATO_PASSWORD);
  if (state.domainId) return;
  if (!args['create-domain']) {
    state.domainId = (await client.api('/domain-config/metadata')).domainId;
    return save();
  }
  // Save the generated identity first, so an unclear outcome cannot create a second domain.
  state.admin ??= { username: `sample_${stamp}`, password: crypto.randomBytes(24).toString('base64url') };
  const domainName = `MEDDIC Deals Sample ${stamp}`;
  save();
  if ((await client.api('/domain/list', {})).some(d => d.domainName === domainName)) throw Error('A matching domain exists; inspect it before adopting it');
  const domain = await client.api('/domain/create', { domainName, domainDesc: 'Fictional B2B sales sample. Safe to remove as a whole.',
    adminLoginCode: state.admin.username, adminPassword: await client.encrypt(state.admin.password) });
  state.domainId = domain.id;
  save();
  await client.login(state.admin.username, state.admin.password, state.domainId);
}

function createDatabase() {
  const container = args['db-container'];
  if (!/^[\w.-]+$/.test(container ?? '')) throw Error('Provide --db-container with the PostgreSQL container name');
  state.database ??= { name: `sample_${stamp}`, password: crypto.randomBytes(24).toString('base64url') };
  save();
  const { name, password } = state.database;
  const psql = (database, sql) => {
    const result = spawnSync('docker', ['exec', '-i', container, 'sh', '-c', `exec psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d ${database}`], { input: sql, encoding: 'utf8' });
    if (result.status !== 0) throw Error(`docker exec psql failed (exit ${result.status}); check the container`);
    return result.stdout;
  };
  if (psql('postgres', `SELECT datname FROM pg_database WHERE datname='${name}';`).includes(name)) throw Error('The sample database already exists after an incomplete install; inspect it before retrying');
  psql('postgres', `CREATE ROLE ${name} LOGIN PASSWORD '${password}';\nCREATE DATABASE ${name} OWNER ${name};\n`);
  psql(name, `${datasetSql()}GRANT ALL ON ALL TABLES IN SCHEMA public TO ${name};\n`);
  return { type: 'postgresql', url: `jdbc:postgresql://${args['db-host']}:5432/${name}?currentSchema=public`, user: name, password };
}

/** Create or adopt the named definition, then wait for the code explanation that publication requires. */
async function draft(owner, key, definition) {
  const existing = (await client.api(`/${owner}/queryList`, {})).filter(item => item.name === definition.name);
  if (existing.length > 1) throw Error(`Ambiguous definition: ${definition.name}`);
  const saved = existing[0] ? await client.api(`/${owner}/queryById`, { id: existing[0].id }) : await client.api(`/${owner}/save`, definition);
  await client.api('/function/reExplain', { ids: [saved.function.id], missingOnly: false });
  await waitFor(() => client.api('/function/queryById', { id: saved.function.id }), value => {
    if (value.explanationStatus === 'failed') throw Error(`${key}: code explanation failed; check that the domain has a working model, then resume`);
    return value.explanationStatus === 'ready';
  }, key);
  return saved.id;
}

async function publish(owner, id, extra = {}) {
  await client.api(`/${owner}/setStatus`, { ids: [id], status: 'PUBLISHED', ...extra });
  // A refused publication still answers with success, so read the result back.
  if ((await client.api(`/${owner}/queryById`, { id })).status !== 'PUBLISHED') throw Error('Publication was refused; inspect the definition in the workbench');
}

async function publishAction(key) {
  const id = await draft('action', key, actions[key]);
  const extra = trials[key].sample ?? {};
  const sample = { objDatas: Object.entries(data).map(([className, rows]) => ({ className, rows: [...rows, ...(extra[className] ?? [])] })), relDatas: [], vectorDatas: [] };
  const passes = async parameters => (await client.api('/action/trial', { id, sample, parameters })).passed;
  if (await passes(trials[key].refuse)) throw Error(`${key}: a call that must be refused was accepted`);
  // Publication looks at the latest trial only, so the accepted call comes last.
  if (!await passes(trials[key].accept)) throw Error(`${key}: the sandbox trial failed`);
  await publish('action', id);
  state.actions[key] = id;
}

async function addKnowledge() {
  const items = JSON.parse(fs.readFileSync(path.join(root, 'knowledge.json'), 'utf8')).map(item => ({ ...item, id: `${item.id}-${stamp}` }));
  const base = '/api/data-query/ontology/ai/knowledge-governance';
  const work = await client.request(`${base}/skill-runs`, { message: JSON.stringify(items) }, 'POST', { 'Idempotency-Key': crypto.randomUUID() });
  const act = (name, body) => client.request(`${base}/${work.id}/runs/${work.runId}/actions/${name}`, body, 'POST',
    { 'X-Ontomato-Session-Id': work.sessionId, 'X-Ontomato-Run-Id': work.runId });
  try {
    const { sourceId } = await act('read_input', {});
    await act('import_knowledge', { items: items.map(item => ({ ...item, sourceIds: [sourceId] })) });
  } finally { await client.request(`${base}/${work.id}/skill-runs/${work.runId}/close`, {}, 'POST'); }
}

async function importSkill() {
  const folder = path.join(root, 'skill', args.language);
  const body = new FormData();
  body.set('file', new Blob([zip(Object.fromEntries(fs.readdirSync(folder).map(name => [`${agent.skill}/${name}`, fs.readFileSync(path.join(folder, name))])))]), `${agent.skill}.zip`);
  body.set('overwrite', 'true');
  const response = await fetch(`${client.url}/api/skills/import`, { method: 'POST', headers: client.credentials, body, redirect: 'error', signal: AbortSignal.timeout(60000) });
  if (!response.ok) throw Error(`Skill import failed: HTTP ${response.status}`);
}

async function createAgent() {
  const answer = await client.request('/api/assistant/agent-definitions');
  const list = Array.isArray(answer) ? answer : answer.agents ?? answer.items ?? [];
  const { skill, ...definition } = agent;
  const platform = name => ({ namespace: { kind: 'provider', provider: 'platform' }, name });
  const created = list.find(item => item.name === agent.name) ?? await client.request('/api/assistant/agent-definitions', {
    ...definition, systemPrompt: `${agent.systemPrompt} Respond in ${args.language === 'zh' ? 'Chinese' : 'English'}.`, icon: null, enabled: true, modelSelection: { modelId: null },
    skills: [{ namespace: { kind: 'domain', domainId: state.domainId }, name: skill, preload: true }, ...['ontoplato-analyst', 'ontoplato-query', 'ontoplato-workflow-operator'].map(platform)],
    classNames: [], enabledMcpServiceIds: [], delegationTargets: null, sortOrder: 3, executionUserId: null, publicationAccess: { kind: 'domain' },
  }, 'POST', { 'Idempotency-Key': crypto.randomUUID() });
  state.agentId = created.id;
}

async function verify() {
  const execute = (key, param = {}) => client.api('/metricView/execute', { id: state.metrics[key], param });
  const wrong = [];
  const compare = (label, actual, expected) => { if (actual !== expected) wrong.push(label); };
  for (const [id, expected] of Object.entries(expectedGates)) {
    const steps = {};
    for (const row of await execute('gate_review', { opportunity_id: id })) steps[row.step] = (steps[row.step] ?? '') + row.state[0].toUpperCase();
    compare(id, Object.values(steps).join(' '), expected);
  }
  for (const [id, expected] of Object.entries(expectedSources))
    compare(id, (await execute('customer_attribution', { organization_id: id })).map(row => [row.seller, row.source, row.opened_year].filter(Boolean).join(' ')).join(', '), expected);
  const pipeline = Object.fromEntries((await execute('pipeline_summary')).map(row => [`${row.currency} ${row.group}`, row.opportunities]));
  for (const key of Object.keys(expectedPipeline)) compare(key, pipeline[key], expectedPipeline[key]);
  const signings = Object.fromEntries((await execute('signing_review', { year: '2026' })).map(row => [row.contract_id, `${row.signing_group} ${row.first_deal}`]));
  for (const key of Object.keys(expectedSignings)) compare(key, signings[key], expectedSignings[key]);
  if (wrong.length) throw Error(`Results differ from the untouched sample for: ${wrong.join(', ')}`);
  for (const id of Object.values(state.actions)) {
    const action = await client.api('/action/queryById', { id });
    if (action.status !== 'PUBLISHED' || action.approvalMode !== 'human') throw Error('An action is not published as expected');
  }
  console.log(`Verified ${Object.keys(expectedGates).length} deals, ${Object.keys(expectedSources).length} customers, ${Object.keys(expectedSignings).length} contracts and ${Object.keys(state.actions).length} published actions.`);
}

await signIn();
if (args.verify) await verify();
else {
  await stage('empty domain check', async () => {
    const schema = await client.api('/admin/getSchema');
    if ((schema.classDefs ?? schema.classList ?? []).length) throw Error('Install only into an empty, dedicated domain');
  });
  await stage('database', async () => {
    const config = createDatabase();
    await client.api('/businessConfig/testDataAdapter', config);
    await client.api('/businessConfig/useDataAdapter', config);
  });
  await stage('ontology', () => client.api('/admin/setSchema', ontomap));
  if (args['prepare-only']) console.log('Data and ontology are ready. Configure a model in this domain, then run again without --prepare-only.');
  else {
    for (const [key, definition] of Object.entries(metrics)) await stage(`function ${key}`, async () => {
      const id = await draft('metricView', key, definition);
      await publish('metricView', id, { publicationAccess: { kind: 'domain' } });
      state.metrics[key] = id;
    });
    for (const key of Object.keys(actions)) await stage(`action ${key}`, () => publishAction(key));
    await stage('business knowledge', addKnowledge);
    // The platform checks that an agent's domain skills exist, so the skill comes first.
    await stage('skill', importSkill);
    await stage('agent', createAgent);
    await verify();
    console.log(`Installed. Open ${args.url}/#/home in the sample domain. Private credentials and receipt: ${statePath}`);
  }
}
