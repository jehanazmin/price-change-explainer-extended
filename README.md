# Price Change Explainer - Extended

A supplier price submission system for Randicor Epic Sdn Bhd that captures the reason for a price change at the source. Suppliers cannot submit a new price without a reason, the item manager checks and approves it, and procurement sees each product re-costed with the approved prices and compared with SAP and last year's costing. An AI explains which items changed and why, citing only the actual submissions, while the legacy SAP system keeps running unchanged alongside it.

- Author: Jehan Azmin

## Which scenario fits you?
This is **Scenario 2**: a new supplier price submission system that the company has to roll out and adopt.
If your company is **not ready to roll out and adopt a new system** and needs a workaround on its existing files, go to [Price change explainer](https://github.com/jehanazmin/price-change-explainer) (Scenario 1).

## Problem
When a product's price goes up, distributors ask why. Today suppliers email price lists, the item manager types prices and (often vague or blank) reasons into 49 Excel files in four layouts, and procurement compares BOMs by hand and digs through those files - about 50 minutes per question, and a third of the reasons are blank or vague. This system captures the reason **at the source**: a supplier cannot submit a price without one, the item manager checks it before approving, and procurement gets the answer in seconds.

## What it does
- **Built and working** (Nuxt 4, Node.js 22, SQLite)
  - Supplier sign-in; submission form (item - only their own -, price, currency, price per 1/100/1000, effective date, required reason), checked in the page and on the server; submission history with status.
  - Item manager approval queue: approve (reason checked) or reject (with reason); changes above 30 %, currency or unit changes are flagged; approved prices take effect on their date; export file for SAP.
  - Procurement page: product re-costed with approved (optionally pending) prices, compared with today's SAP costed BOM and last year's BOM; items up/down and their share; AI answer citing submissions (supplier and date), checked against the data, with a rule-based fallback.
  - Administration: create, disable, unlock, reset accounts; legacy import with flagged problems; audit trail with integrity check; AI settings.
  - Legacy link: read-only, re-runnable import of the SAP exports and Excel files; **the re-costing reproduces SAP's cost exactly (214/214 lines, 12/12 products) before any submission is applied**.
  - Production readiness PR-1 to PR-17: see [docs/requirements.md](docs/requirements.md).
- **Simulated** (allowed): email (notifications on the page / outbox table), HTTPS (reverse proxy; `NUXT_COOKIE_SECURE=true`), writing to SAP (export file), single sign-on and cloud hosting (not built).
- **Designed only**: supplier self-registration, multi-language interface (Malay).

## Install and use (user copy)
1. **Download** `PriceChangeExplainerExtended-Setup-<version>.exe` from the [Releases page](https://github.com/jehanazmin/price-change-explainer-extended/releases).
2. **Run it.** Windows may say "Windows protected your PC" (the file is not code-signed): click **More info**, then **Run anyway**. Next, Next, Finish.
3. **Open** *Price Change Explainer Extended* from the Start menu or desktop. A black window opens (keep it open; closing it stops the system) and your browser opens.
4. **First time only:** paste your AI key and press **Test key**, choose the SAP `exports` folder and the `company_files` folder (or tick **Use sample data**), create the first administrator, press **Save and start**.
5. **Use it:** the administrator creates accounts; a supplier submits a price with a reason; the item manager approves it; procurement chooses a product and presses **Explain the change**.

![First-run pop-up](docs/first-run.png)

- **Your key, your bill:** the AI service charges your account, about **USD 0.0004 per question** (`submission/cost_estimate.md`). The key stays in `%APPDATA%\PriceChangeExplainerExtended\settings.json` and is never sent to the browser.
- **Where data lives:** `%APPDATA%\PriceChangeExplainerExtended` (database `app.sqlite`, backups, settings). The legacy folders are only read.
- **Sample data:** products 200001 Rice cooker 1.8L, 200003 Electric kettle, 200006 Standing fan. Ask first: *"Why does 200001 cost more?"* after approving a submission for item 100009.
- **Uninstall:** Windows Settings > Apps. It asks whether to remove your data too (default: keep).
- **Troubleshooting:** *page does not open* - open the address shown in the black window; *key rejected* - Administrator > AI settings; *port in use* - the next free port is used automatically (see the black window); *folder not accepted* - the exports folder needs the 5 SAP files, the company folder needs `price_lists` and `Old Product Bom`.

## Demo video

https://github.com/user-attachments/assets/49193d60-dd96-4785-a0fc-6a9fb84d8d9d

## Architecture
![Architecture](docs/architecture.png)

The legacy system stays in step without anyone writing to its database: approved prices are exported as `SAP_PRICE_UPDATE_*.csv`, the item manager enters them in SAP (ME12), and the next import checks that SAP has them (otherwise flagged `sap_not_updated`). Details: [ARCHITECTURE.md](ARCHITECTURE.md).

## Run from source (developers)
Full steps in [DEVELOPING.md](DEVELOPING.md). In short:
1. Prerequisites: **Node.js 22 LTS** (20.19+ works), npm 10; Docker for the production deployment.
2. Install: `npm ci`
3. Settings: `cp .env.example .env` and fill in your own values.
4. Data: `npm run import -- <...>/Capstone1_student/exports <...>/Capstone1_student/company_files` (or `sample_data/exports sample_data/company_files`).
5. Start: production `npm run build && npm start` (http://localhost:3000), or `docker compose up -d --build`.
6. Test accounts (demo/sample mode only, never in production): `DEMO_MODE=true npm run seed-demo` creates
   `admin@demo.test`, `items@demo.test`, `proc@demo.test`, `kilat@demo.test` (supplier Kilat Manufacturing), `harmoni@demo.test` (supplier Harmoni Industrial) - password `Demo-pass-2026`. All names are fictional.

## Example
Two suppliers of item 100009 *Inner pot stainless 304* submit new prices effective 2027-01-16:
Harmoni Industrial MYR 12.83 → **13.5998** (+6 %), reason *"Stainless steel 304 coil price up 8% since November"*;
Kilat Manufacturing MYR 13.88 → **13.3248** (−4 %), reason *"Volume discount for 2027 annual contract commitment"*.
A third submission (+41.9 % on a sensor) is flagged and rejected by the item manager. Procurement opens 200001 Rice cooker 1.8L for 2027-01-16:
last year 58.0214 MYR · SAP now 61.6005 MYR · **re-costed 61.6542 MYR (+0.0537 vs SAP, +3.6328 vs last year)** · re-costing reproduces SAP: **Yes**.
100009 explains 100 % of the change vs SAP (four suppliers: (0.7698 − 0.5552) / 4 = 0.0537). The AI answer (gpt-6-luna) cites S1 under "Stainless steel price" and S2 under "Volume discount"; each reason shows its supplier, old → new price, effective date and approver. The rejected submission does not appear.

![Procurement page](docs/procurement.png)

## Production readiness (Scenario 2)
- **Run the production build:** `docker compose up -d --build` (or `npm run build && npm start`); never the dev server. Node.js 22.
- **Health check:** `GET /api/health` → `{"status":"ok","database":{"status":"ok"},...}`.
- **Tests:** `npm test` (38 unit/integration tests), `npm run test:e2e` (main journey in a browser), `npm run lint`, `npm run typecheck`. CI: ![ci](https://github.com/jehanazmin/price-change-explainer-extended/actions/workflows/ci.yml/badge.svg)
- **Backup and restore:** `npm run backup`, `npm run restore -- <file>`; tested in [submission/backup_restore_test.md](submission/backup_restore_test.md).
- **Capacity:** 20 users, p95 54 ms ([submission/capacity.md](submission/capacity.md)).
- **Runbook:** [docs/runbook.md](docs/runbook.md). **Data protection:** [docs/data-protection.md](docs/data-protection.md). **PR-1..PR-17 evidence:** [docs/requirements.md](docs/requirements.md).
- **Simulated:** email, HTTPS, SAP writing, SSO, cloud hosting (see above).

## Time saved
Assumptions: product with 15 items; 2 items changed price since the last SAP costing; 3 suppliers per item.
| Step | Before (minutes) | After (minutes) |
| --- | --- | --- |
| **Item manager, per supplier price change:** read the email, find the item's Excel file, type price and reason | 5 | - |
| **Item manager, per submission:** read the reason in the queue, approve or reject | - | 1 (measure) |
| Enter the approved price in SAP (both: SAP cannot be written to) | 2 | 2 |
| **Procurement, per question:** download BOM, compare with last year, find changed items | 20 | 0 |
| Open each changed item's price list, find the reason, judge it | 25 | 0 |
| Write the explanation | 5 | 0 |
| Choose the product, wait for the answer, read and check it | - | 2 (measure) |
| **Total for one question with 2 price changes** | 2 × 7 + 50 = **64** | 2 × 3 + 2 = **8** |

Time saved: **56 minutes (88 %)** per question with two price changes. "After" times must be measured on the system (stopwatch) and are recorded in `submission/evaluation.md`.

## Cost estimate
Measured in the run log (24 AI calls): about 838 input and 548 output tokens per question, **USD 0.00036 per question**, about USD 0.24 (RM 1) a month for 660 questions; capped by `NUXT_AI_DAILY_CAP_USD`. Details: [submission/cost_estimate.md](submission/cost_estimate.md).

## Evaluation
6 test cases with known answers (`eval/testset.json`): two suppliers of one item going up and down, a vague reason, a prompt injection hidden in a reason, a currency change, a rejected submission that must not appear, and two items with different reasons; 3 on products not used while writing the prompt. Two models, two runs each: **14/14 known reasons found, 0 invented, injection ignored 4/4, rejected submission never shown** for both models; gpt-6-luna chosen (4.3 s vs 6.6 s). Details and weaknesses found: [submission/evaluation.md](submission/evaluation.md).

## Security
- **Access:** every server route checks the session and the role (`requireUser`); the supplier id comes from the session, so a supplier never receives another supplier's data, even calling the API directly (tested).
- **Input/output:** zod validation on the server, 32 KB request limit, Vue escapes all output; no `v-html`.
- **Accounts:** argon2id, httpOnly + sameSite=strict (+secure) cookies, lock after 5 failures, sign-in rate limit, no default password.
- **AI:** called from the server only; the key never reaches the browser; supplier reasons are sent as data and instruction-like text is labelled and cannot be cited; only needed fields sent; per-user limit and daily cost cap.
- **Hardening:** CSP, nosniff, frame-deny headers; API rate limit; `npm audit --omit=dev` = 0 vulnerabilities; no secrets in logs or the repository (`.env.example` only).

## Assumptions, risks and limits
- SAP's costing rule (simple average of all valid suppliers at the date's exchange rate) was derived from the files and is checked at every import; if SAP changes it, the import shows the mismatch.
- A submission is the supplier's claim; the item manager is responsible for checking it. The AI only summarises recorded reasons.
- Changes that happened **before** go-live have no submissions; they are shown as "no submitted reason" (Scenario 1 explains those from the Excel files).
- Exchange rates for future dates use the latest SAP rate.
- One server process (SQLite): fine for this company's size (tested 20 concurrent users); a larger rollout would move to PostgreSQL.
- **Do not trust the answer when** a reason is marked vague or suspicious, the re-costing check says "NO", pending (what-if) prices are included, or the answer is the rule-based fallback for a large change.

## Improvement plan
**The prototype.** Next: email notifications through the company's mail server; supplier self-service password reset; Malay interface; attach quotation PDFs to a submission; PostgreSQL for larger scale; nonce-based CSP instead of `'unsafe-inline'`; read-only API for distributors.

**Rolling out to suppliers and keeping SAP in step.**
- *Suppliers who will not use it:* the item manager enters their emailed price on their behalf as a "proxy submission" (same form, flagged "entered by item manager", email attached) - nothing is lost, and the reason is still required. Start with the 5 largest suppliers by spend (most of the BOM value), then all local suppliers, then overseas ones.
- *Who approves:* the item manager approves up to the 30 % limit; above it, or a currency change, needs a second approval by the procurement manager (designed, not built).
- *Who enters the price in SAP:* the item manager, from the weekly export file; the import after the next SAP export lists anything SAP still lacks. Later, an SAP batch input (LSMW) or an IT-run upload of the same file removes the typing.
- *Plan:* month 1 pilot with 5 suppliers (1 developer week for fixes, supplier onboarding 1 hour each); month 2-3 all suppliers; Excel price lists frozen read-only after month 3. Cost: hosting on an existing server, AI about RM 10 a month. Who changes: suppliers (submit online), item manager (approve instead of type), procurement (use the page). Risks: suppliers keep emailing (mitigated by proxy submissions and a clear cut-over date), SAP and the system drift apart (mitigated by the `sap_not_updated` check), single point of failure (daily backups, runbook).

## AI assistance
Built with help from Claude (Anthropic) as coding assistant and mentor.

## License
MIT. See [LICENSE](LICENSE).
