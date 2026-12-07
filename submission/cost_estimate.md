# Cost estimate (Scenario 2)

| | Value |
| --- | --- |
| Model chosen | openai:gpt-6-luna (compared with openai:gpt-5.6-luna) |
| Date of run / AI calls in the run log | 2026-12-07 / 24 (12 per model, `logs/runs.jsonl`) |
| Price per 1M input / output tokens | USD 0.10 / USD 0.50 (source: <pricing page URL>, read <date>) |
| Input tokens per question (run log) | 771 - 935, average **838** |
| Output tokens per question (run log) | gpt-6-luna 328 - 718, average **548** (gpt-5.6-luna 545) |

## Cost per question (run log)
838 / 1,000,000 × 0.10 + 548 / 1,000,000 × 0.50 = 0.000084 + 0.000274 = **USD 0.00036** (about 0.15 sen).
The run log's own cost column agrees: average USD 0.000358, maximum USD 0.000453.

## Per month
660 procurement questions (3 staff × 10 a day × 22 days, as in Scenario 1) × USD 0.00036 = **USD 0.24 a month (about RM 1)**.
Worst case seen (USD 0.000453): USD 0.30 a month. Supplier submissions and approvals never call the AI.
A product with all 15 items changed sends about 4,000-5,000 input tokens: still under USD 0.002 per question.

## Check against the first estimate
Before the run I estimated USD 0.0016 - 0.0024 per question (1,300-5,000 tokens in, ~3,000 out, from Scenario 1's
output size). The run log shows USD 0.00036 - **about 4-6 times less**, outside the 20 % tolerance. Reasons:
1. Input: the test products had 1-2 changed items, so the facts are small (838 tokens); the estimate assumed more changes.
2. Output: Scenario 2 answers are short (one checked reason per supplier, prompt v1.1), so the model writes and reasons
   far less: 548 tokens instead of Scenario 1's 3,700.
The estimate above now uses the run-log figures.

## Controls (PR-12)
- Daily cap `NUXT_AI_DAILY_CAP_USD` (default USD 2 ≈ 5,500 questions a day at this price); when reached, the rule-based
  answer is shown. Per user: 5 calls a minute, 100 a day. Every call is stored with tokens and cost in `ai_calls`.

## Failure and load
If the AI is slow or down, procurement still gets the re-costing, the comparison and every submitted reason (rule-based
answer). AI answers took 2.8 - 9.8 s (well under the 30 s limit); pages respond in 54 ms at p95 with 20 users
(`submission/capacity.md`).
