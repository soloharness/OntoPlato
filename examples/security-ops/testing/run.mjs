// Runs the packaged functions against the in-memory stand-in for the platform.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { actions, metrics, trials } from '../capabilities.mjs';
import { data as sample, ontomap } from '../model.mjs';

const runtime = fileURLToPath(new URL('query_runtime.py', import.meta.url));
export const attributes = Object.fromEntries(ontomap.classDefs.map(c => [c.name, c.attrs.map(a => a.name).sort()]));

/** Run one packaged function against a copy of the sample, optionally changed first. */
export function run(key, parameters = {}, { from = sample, change, user = 'sam', env = {}, pageSize } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'security-ops-'));
  try {
    const data = structuredClone(from);
    change?.(data);
    fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify(data));
    fs.copyFileSync(runtime, path.join(dir, 'query_runtime.py'));
    for (const file of (metrics[key] ?? actions[key]).function.files)
      fs.writeFileSync(path.join(dir, file.path), pageSize ? file.content.replace('PAGE_SIZE = 5000', `PAGE_SIZE = ${pageSize}`) : file.content);
    const result = spawnSync('python3', ['-S', 'main.py'], { cwd: dir, encoding: 'utf8', env: { ...process.env, PYTHONUTF8: '1',
      SAMPLE_DATA: path.join(dir, 'data.json'), SAMPLE_PARAMETERS: JSON.stringify(parameters),
      SAMPLE_IDENTITY: JSON.stringify(user ? { loginCode: user } : {}), ...env } });
    // A crash must not pass for a refusal.
    if (result.status !== 0) assert.match(result.stderr, /^(ValueError|RuntimeError): .+$/m, result.stderr);
    const after = JSON.parse(fs.readFileSync(path.join(dir, 'data.json'), 'utf8'));
    for (const [name, rows] of Object.entries(after)) for (const row of rows) assert.deepEqual(Object.keys(row).sort(), attributes[name], `${name} ${row.id}`);
    return { ok: result.status === 0, error: result.stderr, data: after, output: result.status === 0 ? JSON.parse(result.stdout) : null };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
export const answer = (key, parameters, options) => {
  const { ok, error, output } = run(key, parameters, options);
  assert.ok(ok, error);
  return output.answer;
};
export const does = (key, parameters, options) => {
  const result = run(key, parameters, options);
  assert.ok(result.ok, result.error);
  return result;
};
export const refuses = (key, parameters, reason, options) => {
  const result = run(key, parameters, options);
  assert.equal(result.ok, false, `${key} accepted ${JSON.stringify(parameters)}`);
  assert.match(result.error, reason);
  return result.data;
};
export const find = (rows, id) => rows.find(row => row.id === id);
export const set = (table, id, values) => data => { assert.ok(find(data[table], id), id); Object.assign(find(data[table], id), values); };
export const add = (table, ...rows) => data => data[table].push(...rows.map(row => ({ ...Object.fromEntries(attributes[table].map(a => [a, null])), ...row })));
export const all = (...changes) => data => changes.forEach(change => change(data));
export const accept = key => trials[key].accept;
