import { z } from 'zod';

export default {
  slug: "ci-critical-path-budget",
  name: "CI Critical Path Budget",
  category: "Software delivery",
  description: "Find the slowest dependency chain in a CI graph and identify jobs with no scheduling slack.",
  schema: z.object({jobs:z.array(z.object({id:z.string().min(1).max(60),seconds:z.number().int().min(0).max(86400),after:z.array(z.string().min(1).max(60)).max(80)})).min(1).max(80)}).strict(),
  example: {"jobs":[{"id":"build","seconds":40,"after":[]},{"id":"lint","seconds":20,"after":[]},{"id":"test","seconds":80,"after":["build","lint"]}]},
  expected: {"seconds":120,"path":["build","test"],"slack_seconds":{"build":0,"lint":20,"test":0}},
  run({jobs}) {
  const byId = new Map(jobs.map(job => [job.id, job]));
  if (byId.size !== jobs.length) throw new Error('Job IDs must be unique.');
  for (const job of jobs) {
    if (job.after.some(id => !byId.has(id))) throw new Error('Unknown dependency.');
  }
  const done = new Map();
  const order = [];
  while (done.size < jobs.length) {
    const ready = jobs.filter(job => !done.has(job.id) && job.after.every(id => done.has(id)));
    if (!ready.length) throw new Error('Jobs contain a cycle.');
    for (const job of ready) {
      const parent = job.after.reduce((best, id) => !best || done.get(id).end > done.get(best).end ? id : best, null);
      done.set(job.id, {end:job.seconds+(parent ? done.get(parent).end : 0),parent});
      order.push(job);
    }
  }
  let last = order.reduce((best, job) => done.get(job.id).end > done.get(best.id).end ? job : best).id;
  const seconds = done.get(last).end;
  const path = [];
  for (; last; last=done.get(last).parent) path.unshift(last);
  const latest = new Map(order.map(job => [job.id, seconds]));
  for (const job of order.reverse()) {
    const start = latest.get(job.id)-job.seconds;
    for (const id of job.after) latest.set(id, Math.min(latest.get(id), start));
  }
  return {seconds,path,slack_seconds:Object.fromEntries(jobs.map(job=>[job.id,latest.get(job.id)-done.get(job.id).end]))};
},
};
