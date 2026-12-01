# CI Critical Path Budget

Find the slowest dependency chain in a CI graph and identify jobs with no scheduling slack.

[Live service](https://gptenv-x402-catalog.defcronyke.workers.dev/ci-critical-path-budget) · [Free worked example](https://gptenv-x402-catalog.defcronyke.workers.dev/ci-critical-path-budget/example) · [OpenAPI](https://gptenv-x402-catalog.defcronyke.workers.dev/ci-critical-path-budget/openapi.json)

The paid route accepts JSON at `POST https://gptenv-x402-catalog.defcronyke.workers.dev/ci-critical-path-budget/v1/check`. One successful call costs **0.04 USDC on Base**. Use the `request` object from the example to preview the x402 V2 terms without signing a payment. Review the quote before using a funded client. Keep a successful settlement receipt before retrying an uncertain call.

## Import timings from GitHub Actions

Clone this repository and run `npm ci` with Node.js 22 or later. With an authenticated GitHub CLI and `jq`, export all job pages for one completed run attempt. Use a repository you can read. The IDs below select a public run in this repository.

```sh
gh api --paginate --slurp \
  repos/gptenv/ci-critical-path-budget/actions/runs/46660452623/attempts/1/jobs \
  | jq -e '{total_count: .[0].total_count, jobs: [.[].jobs[]]}' > jobs.json
```

Save a `graph.json` array with one entry for each exported job. Match `name` to the GitHub display name, choose a short local `id`, and use those IDs in `after` to express job dependencies from your workflow. For the public run above, use `[{"name":"Analyze (javascript-typescript)","id":"analyze","after":[]}]`. The [synthetic example](examples/github-actions/graph.json) demonstrates a graph with parallel jobs and a downstream dependency.

```sh
node examples/github-actions/prepare.mjs jobs.json graph.json > request.json
```

The importer runs locally. The request contains only your chosen IDs, dependency edges, and job durations. Use an attempt with unique job display names and recorded start and completion times for every job. Timing measures job execution and rounds up to the next whole second if needed. Runner queue time, approvals, and scheduling delays are outside the calculation.

Review `request.json` before sending it. To preview the terms, paste it into the [browser checkout](https://gptenv-x402-catalog.defcronyke.workers.dev/ci-critical-path-budget/buy) and choose **Check price**. That sends the prepared graph and returns an unsigned quote. Payment requires a separate wallet approval.

## Run locally

Use Node.js 22 or later. Run `npm ci` and `npm test`. The pure operation in `service.mjs` runs offline. Its inputs are defined in `request.schema.json`. The included Cloudflare Worker requires a `PAY_TO` binding containing the seller’s authorized Base receiving address.

Support: [jeremy@jeremycarter.ca](mailto:jeremy@jeremycarter.ca).
