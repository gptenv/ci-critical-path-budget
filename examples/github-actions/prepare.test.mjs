import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import service from '../../service.mjs';

const fixture = name => new URL(name, import.meta.url);
const read = name => JSON.parse(readFileSync(fixture(name), 'utf8'));

test('CLI imports a synthetic GitHub jobs response and emits only the paid API input', () => {
  const prepared = execFileSync(process.execPath, [fileURLToPath(fixture('prepare.mjs')),
    fileURLToPath(fixture('jobs.json')), fileURLToPath(fixture('graph.json'))], { encoding: 'utf8' });
  assert.deepEqual(JSON.parse(prepared), service.example);
});

test('rejects partial pages, ambiguous or omitted jobs, invalid times and cycles', async () => {
  const { prepare } = await import('./prepare.mjs');
  const exportData = read('jobs.json');
  const graph = read('graph.json');
  assert.throws(() => prepare({ ...exportData, total_count: 4 }, graph), /complete jobs export/);
  assert.throws(() => prepare({ ...exportData, jobs: [exportData.jobs[0], ...exportData.jobs.slice(0, 2)] }, graph), /duplicate job name/i);
  assert.throws(() => prepare(exportData, graph.slice(1)), /map every exported job/);
  assert.throws(() => prepare({ ...exportData, jobs: exportData.jobs.map((job, i) => i === 0 ? { ...job, completed_at: null } : job) }, graph), /timestamps/);
  assert.throws(() => prepare({ ...exportData, jobs: exportData.jobs.map((job, i) => i === 0 ? { ...job, completed_at: '2026-01-01T00:00:00+00:00', started_at: '2026-01-02T00:00:00Z' } : job) }, graph), /timestamps/);
  assert.throws(() => prepare(exportData, [{ ...graph[0], after: ['test'] }, ...graph.slice(1)]), /cycle/);
});
