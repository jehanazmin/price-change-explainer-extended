# Cost estimate (Scenario 2)

> Fill in the bracketed values after `npm run eval` (the run log `logs/runs.jsonl` and table `ai_calls` record real tokens).

| | Value |
| --- | --- |
| Model | <provider:model> (same models as Scenario 1) |
| Date of run / AI calls in the run log | <yyyy-mm-dd> / <n> |
| Price per 1M input / output tokens | USD 0.10 / USD 0.50 (source: <pricing page URL>, read <date>) |
| Input tokens per question | prompt size measured: 1,031 (2 changed items) to 3,938 (all 15 items changed) by characters / 4; Scenario 1 showed real counts about 27 % higher → **1,300 - 5,000**. Run log average: <n> |
| Output tokens per question | Scenario 1 run log: 2,900 - 3,700 (includes the model's reasoning tokens). Run log average: <n> |

**Why fewer input tokens than Scenario 1 (11,800):** only items whose price changed through a submission are sent,
each with one checked reason, instead of every remark in the price lists.

## Cost per question
Typical (2 changed items): 1,300 / 1e6 × 0.10 + 3,000 / 1e6 × 0.50 = 0.00013 + 0.00150 = **USD 0.0016**
Worst case (all items): 5,000 / 1e6 × 0.10 + 3,700 / 1e6 × 0.50 = 0.0005 + 0.00185 = **USD 0.0024**

## Per month
660 procurement questions (3 staff × 10 a day × 22 days, as in Scenario 1) × USD 0.0024 = **USD 1.58 (about RM 7)**.
Submissions and approvals do not call the AI (free).

## Controls (PR-12)
- Daily cap `NUXT_AI_DAILY_CAP_USD` (default USD 2 ≈ 830 questions a day); when reached, the rule-based answer is shown.
- Per user: 5 calls a minute, 100 a day. Every call is stored with tokens and cost in `ai_calls`.

## Check against the run log
Run-log cost per question: USD <x> vs estimate USD 0.0016 - 0.0024. Gap: <n> % (explain if above 20 %).
