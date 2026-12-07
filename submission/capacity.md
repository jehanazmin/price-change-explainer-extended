# Capacity measurement (PR-15)

**Target:** 20 users at once; pages (not the AI answer) respond in under 1 second at the 95th percentile.

**Method:** `npm run loadtest` (autocannon) against the production build with the full legacy data (12 products,
214 BOM lines) and real sessions: 20 concurrent connections for 20 seconds, cycling through the page shell, the
supplier's items and history, the product list, the procurement re-costing of 200001 (the heaviest call) and the
approval queue. Machine: 2 vCPU Linux container, Node.js 22.23, 2026-12-07.

| Requests | Rate | p50 | p90 | **p95** | p99 | max | Errors | Non-2xx |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 14,651 | 733 /s | 25 ms | 42 ms | **54 ms** | 64 ms | 288 ms | 0 | 0 |

Result: **pass** (p95 54 ms < 1,000 ms). Raw output: `submission/capacity.json`.

**AI answer:** the page shows "Asking the AI (up to 30 seconds)…" with a spinner; the server deadline is 30 s
(`NUXT_AI_DEADLINE_MS`), after which the rule-based answer is returned. Measured in the evaluation run: 2.8 - 9.8 s (gpt-6-luna average 4.3 s).

Re-run on your machine:
```bash
BASE_URL=http://127.0.0.1:3000 LT_SUPPLIER=kilat@demo.test LT_SUPPLIER_PW=Demo-pass-2026 LT_PROC=proc@demo.test LT_PROC_PW=Demo-pass-2026 npm run loadtest
```
(The sign-in limit is 10 per minute per IP; the load test signs in only twice.)
