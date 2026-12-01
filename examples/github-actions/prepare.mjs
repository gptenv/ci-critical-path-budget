import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import service from '../../service.mjs';

const timestamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

export function prepare(exportData, graph) {
  if (!Array.isArray(exportData?.jobs) || exportData.total_count !== exportData.jobs.length) {
    throw new Error('Pass a complete jobs export with total_count and jobs.');
  }
  const byName = new Map();
  for (const job of exportData.jobs) {
    if (typeof job?.name !== 'string' || !job.name.trim()) {
      throw new Error('Every exported job must have a display name.');
    }
    if (byName.has(job.name)) throw new Error(`Duplicate job name ${JSON.stringify(job.name)}.`);
    byName.set(job.name, job);
  }
  if (!Array.isArray(graph) || graph.length !== byName.size) {
    throw new Error('The graph must map every exported job exactly once.');
  }
  const jobs = graph.map(entry => {
    const job = byName.get(entry?.name);
    if (!job) throw new Error('The graph must map every exported job exactly once.');
    byName.delete(entry.name);
    const start = Date.parse(job.started_at);
    const end = Date.parse(job.completed_at);
    if (job.status !== 'completed' || job.conclusion === 'skipped' ||
      !timestamp.test(job.started_at) || !timestamp.test(job.completed_at) || !(end >= start)) {
      throw new Error(`Expected completed job timestamps for ${JSON.stringify(entry.name)}.`);
    }
    return { id: entry.id, seconds: Math.ceil((end - start) / 1000), after: entry.after };
  });
  const request = service.schema.parse({ jobs });
  service.run(request);
  return request;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const paths = process.argv.slice(2);
    if (paths.length !== 2) throw new Error('Usage: node prepare.mjs jobs.json graph.json');
    const [exportData, graph] = paths.map(path => JSON.parse(readFileSync(path, 'utf8')));
    console.log(JSON.stringify(prepare(exportData, graph), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
