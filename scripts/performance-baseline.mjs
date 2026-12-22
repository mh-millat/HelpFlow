#!/usr/bin/env node

const baseUrl = (process.env.HF_LOAD_BASE_URL ?? 'http://127.0.0.1:4000').replace(/\/$/, '');
const organizationId = process.env.HF_LOAD_ORGANIZATION_ID;
const apiKey = process.env.HF_LOAD_API_KEY;
const durationSeconds = Number(process.env.HF_LOAD_DURATION_SECONDS ?? 30);
const concurrency = Number(process.env.HF_LOAD_CONCURRENCY ?? 4);

if (!organizationId || !apiKey) {
  throw new Error(
    'Set HF_LOAD_ORGANIZATION_ID and HF_LOAD_API_KEY to a dedicated read-only test key.',
  );
}
if (!Number.isInteger(durationSeconds) || durationSeconds < 1 || durationSeconds > 3600) {
  throw new Error('HF_LOAD_DURATION_SECONDS must be an integer from 1 through 3600.');
}
if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 100) {
  throw new Error('HF_LOAD_CONCURRENCY must be an integer from 1 through 100.');
}

const routes = [
  { path: '/health', weight: 1 },
  { path: '/ready', weight: 1 },
  { path: `/api/v1/organizations/${encodeURIComponent(organizationId)}/members`, weight: 8 },
];
const routeFor = () => {
  const draw = Math.random() * 10;
  return routes[draw < 1 ? 0 : draw < 2 ? 1 : 2];
};
const results = [];
const failures = [];
const startedAt = Date.now();
const deadline = startedAt + durationSeconds * 1000;

async function worker() {
  while (Date.now() < deadline) {
    const route = routeFor();
    const start = performance.now();
    try {
      const response = await fetch(`${baseUrl}${route.path}`, {
        headers: route.path.startsWith('/api/') ? { authorization: `Bearer ${apiKey}` } : {},
        signal: AbortSignal.timeout(10_000),
      });
      const elapsed = performance.now() - start;
      await response.body?.cancel();
      results.push({ route: route.path, status: response.status, elapsed });
      if (!response.ok) failures.push({ route: route.path, status: response.status });
    } catch (error) {
      failures.push({
        route: route.path,
        error: error instanceof Error ? error.message : 'request failed',
      });
    }
  }
}

await Promise.all(Array.from({ length: concurrency }, () => worker()));
const elapsedSeconds = (Date.now() - startedAt) / 1000;
const latencies = results.map((item) => item.elapsed).sort((a, b) => a - b);
const percentile = (p) =>
  latencies.length
    ? latencies[Math.min(latencies.length - 1, Math.ceil(p * latencies.length) - 1)]
    : null;
const byRoute = Object.fromEntries(
  routes.map(({ path }) => {
    const selected = results.filter((result) => result.route === path);
    const values = selected.map((result) => result.elapsed).sort((a, b) => a - b);
    return [
      path,
      {
        requests: selected.length,
        errors: selected.filter((result) => result.status < 200 || result.status >= 300).length,
        p50Ms: values.length ? values[Math.ceil(values.length * 0.5) - 1] : null,
        p95Ms: values.length ? values[Math.ceil(values.length * 0.95) - 1] : null,
      },
    ];
  }),
);

console.log(
  JSON.stringify(
    {
      startedAt: new Date(startedAt).toISOString(),
      baseUrl,
      workload: {
        durationSeconds,
        concurrency,
        requestMix: '10% /health, 10% /ready, 80% organization member read',
      },
      observed: {
        elapsedSeconds,
        requests: results.length,
        errors: failures.length,
        requestsPerSecond: results.length / elapsedSeconds,
        latencyMs: { p50: percentile(0.5), p95: percentile(0.95), p99: percentile(0.99) },
        byRoute,
      },
      sampleFailures: failures.slice(0, 20),
      limitations: [
        'Single-process HTTP baseline; does not measure browser rendering, database internals, queue throughput, or resource consumption.',
        'Run only against an authorized staging environment with a dedicated least-privilege API key.',
        'Results describe this exact environment and workload; they are not production targets or availability claims.',
      ],
    },
    null,
    2,
  ),
);
