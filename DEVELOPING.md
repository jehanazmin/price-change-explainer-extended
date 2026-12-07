# Developing

## Get the code
```bash
git clone https://github.com/<YOUR-USERNAME>/price-change-explainer-extended.git
cd price-change-explainer-extended
```
To suggest a change to someone else's copy: fork, clone your fork, open a pull request.

## Requirements
Node.js **22 LTS** (20.19+ works) and npm 10. Docker (Compose v2) for the production deployment. Windows, macOS or Linux.

## Run from source (Windows PowerShell)
```powershell
npm ci
Copy-Item .env.example .env          # fill in NUXT_SESSION_SECRET, NUXT_SETUP_TOKEN, AI key, folders. Never share .env.
npm run import -- ..\Capstone1_student\exports ..\Capstone1_student\company_files   # or sample_data\exports sample_data\company_files
npm run dev                          # development: http://localhost:3000 (hot reload)
npm run build; npm start             # production build: http://localhost:3000
```
First administrator: open `/setup?token=<NUXT_SETUP_TOKEN>` or `npm run create-admin`.
Demo accounts (sample data only): `$env:DEMO_MODE="true"; npm run seed-demo` (password `Demo-pass-2026`).

## Tests (no AI cost: the AI is replaced by a stand-in)
```bash
npm test            # vitest: re-costing, validation, permissions, approval flow, AI controls (38 tests)
npm run build && npm run test:e2e   # Playwright: main journey on the production build (first time: npx playwright install chromium)
npm run lint
npm run typecheck
```
CI (`.github/workflows/ci.yml`) runs exactly these plus `npm audit --omit=dev --audit-level=high` on every push.

## AI evaluation (calls the AI: a few cents)
```bash
EVAL_MODELS="openai:<model-a>,openai:<model-b>" npm run eval -- <exports> <company_files>
```
Uses `NUXT_LLM_API_KEY` / `NUXT_LLM_BASE_URL` from `.env`; writes `submission/eval_results.json` and `logs/runs.jsonl`.

## Load test (PR-15)
```bash
npm run build && npm start   # in another terminal, with demo accounts:
BASE_URL=http://127.0.0.1:3000 LT_SUPPLIER=kilat@demo.test LT_SUPPLIER_PW=Demo-pass-2026 LT_PROC=proc@demo.test LT_PROC_PW=Demo-pass-2026 npm run loadtest
```

## Build the Windows installer
Built **on Windows** (native modules better-sqlite3 and argon2 must be the Windows builds).
- Automatic: `git tag v1.0.0; git push origin v1.0.0` → `.github/workflows/release.yml` tests, builds, assembles
  `dist\app` (node.exe + `.output` + migrations + prompts + sample data + `installer/launcher.mjs`), smoke-tests it,
  checks for keys, builds `PriceChangeExplainerExtended-Setup-1.0.0.exe` with Inno Setup and attaches it to the Release.
- By hand: run the same steps as `release.yml` in PowerShell, then
  `& "C:\Program Files (x86)\Inno Setup 6\ISCC.exe" /DAppVersion=1.0.0 installer\PriceChangeExplainerExtended.iss`.
Test it on a clean Windows PC/VM without Node.js or Docker (SUBMISSION.md section 7).

## Working rules
Branch → pull request → merge; small commits; never commit `.env`, keys, databases, installers or company files.
Before pushing, both must print nothing:
```powershell
git ls-files | Select-String -Pattern '(^|/)\.env$'
git grep -n -I -E "sk-[A-Za-z0-9_-]{20,}"
```
If you change an endpoint, a port or a permission, update ARCHITECTURE.md in the same pull request.

## Where things live
| To change… | Edit |
| --- | --- |
| Database schema (add a new numbered file, never edit an applied one) | `server/lib/migrations/00N_*.sql` |
| Reading the SAP files / Excel files | `server/lib/legacy/sap.ts`, `server/lib/legacy/excel.ts`, `server/lib/xlsx.ts` |
| Import job, flags, SAP-in-step check | `server/lib/importer.ts` |
| Costing rule (average of suppliers, FX, rounding) | `server/lib/costing.ts` |
| Comparison and reason status | `server/lib/compare.ts` |
| Submission rules, flag limit, approval, SAP export | `server/lib/submissions.ts` |
| Accounts, passwords, lock-out, sessions | `server/lib/auth.ts` |
| Audit trail | `server/lib/audit.ts` |
| AI: facts sent, validation, fallback, limits | `server/lib/ai.ts`; prompt `prompts/explain_v1.md` (bump the version line) |
| Permissions of an endpoint | the `requireUser(event, [...roles])` line in `server/api/**` |
| Security headers, rate limit, request log | `server/middleware/00.request.ts` |
| Settings | `nuxt.config.ts` (`runtimeConfig`) and `.env.example` |
| Pages | `app/pages/**`, styles `app/assets/main.css` |
| Windows launcher / installer | `installer/launcher.mjs`, `installer/PriceChangeExplainerExtended.iss`, `.github/workflows/release.yml` |
| Tests | `tests/*.test.ts`, `e2e/journey.spec.ts`, `eval/testset.json` |
