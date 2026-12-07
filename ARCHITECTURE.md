# Architecture and data flow

![Architecture](docs/architecture.png)

One Nuxt 4 application (Node.js 22): pages (`app/`) and server routes (`server/api`) in one process, business logic in
`server/lib` (plain TypeScript, also used by the scripts and tests), its own SQLite database. It never connects to the
legacy SAP database and never writes to the legacy files.

## What comes from the legacy system and what is new
| Legacy (read only) | Used for |
| --- | --- |
| `exports/SAP_EXPORT_COSTED_BOM.csv` | products, BOM lines, SAP unit cost, value and total, costing date |
| `exports/SAP_EXPORT_PRICE_CONDITIONS.csv` | which supplier supplies which item, SAP prices and validity, currency, price unit |
| `exports/SE16_LFA1.txt`, `SE16_MARA.txt`, `SE16_TCURR.txt` | suppliers, items, exchange rates |
| `company_files/price_lists/*.xlsx` | precise prices (SAP's export rounds to 2 decimals) |
| `company_files/Old Product Bom/*.xlsx` | last year's BOM cost |

New: accounts, submissions, approvals, audit trail, AI calls, export batches, outbox - all in our database.

## Path of one submission
| Step | What happens | File |
| --- | --- | --- |
| 1 | Supplier signs in: password checked (argon2id), session cookie set (httpOnly, sameSite=strict) | `app/pages/login.vue` → `server/api/auth/login.post.ts` → `server/lib/auth.ts` |
| 2 | Form shows only the supplier's items with current price | `app/pages/supplier/index.vue` → `server/api/supplier/items.get.ts` → `submissions.ts supplierItems` |
| 3 | Submit: checked in the page, then on the server (zod), supplier taken from the session, item must be theirs, previous price and change % computed, >30 % / currency / unit change flagged, unique index blocks duplicates, audit `submission.create`, outbox notice to item managers | `server/api/submissions/index.post.ts` → `submissions.ts createSubmission` |
| 4 | Item manager approves (reason checked) or rejects (with reason); audit `submission.approve` + `price.change` (old → new) | `app/pages/manager/index.vue` → `server/api/submissions/[id]/decision.post.ts` → `decide` |
| 5 | From its effective date (Malaysia time) the approved price replaces that supplier's SAP price in the re-costing | `costing.ts supplierPrices` |
| 6 | Export for SAP: approved, not yet exported → `SAP_PRICE_UPDATE_*.csv` (SAP format), audit `export.sap` | `server/api/export/sap.post.ts` → `exportForSap` |
| 7 | Procurement: re-costing (checked to reproduce SAP), comparison with SAP and last year, reasons = submissions | `app/pages/procurement/index.vue` → `server/api/products/[id]/compare.get.ts` → `compare.ts` |
| 8 | AI answer: facts (changed items + submission reasons) → prompt → AI → validation (cited ids must exist for the item; suspicious reasons not citable; status from code) → or rule-based fallback; call stored in `ai_calls` | `server/api/products/[id]/explain.post.ts` → `ai.ts` |

## Endpoints and who may call them (checked on the server)
| Endpoint | Roles |
| --- | --- |
| `GET /api/health`, `POST /api/auth/login`, `GET /api/auth/me`, `GET /api/setup/status`, `GET /api/first-run/status` | anyone |
| `POST /api/setup/admin` | anyone with the one-time setup token, only while no account exists |
| `POST /api/first-run/*` | installed Windows program only: local request, no account yet, launcher token |
| `POST /api/auth/logout`, `POST /api/auth/password`, `GET /api/notifications` | signed in |
| `GET /api/supplier/items`, `POST /api/submissions` | supplier (own company only) |
| `GET /api/submissions` | supplier (own only), item manager, procurement, admin |
| `POST /api/submissions/:id/decision`, `POST /api/export/sap` | item manager |
| `GET /api/export/batches`, `GET /api/export/batches/:id` | item manager, admin |
| `GET /api/products`, `GET /api/products/:id/compare` | procurement, item manager, admin |
| `POST /api/products/:id/explain` | procurement |
| `GET/POST /api/admin/users`, `PATCH /api/admin/users/:id`, `GET /api/admin/suppliers`, `GET /api/admin/audit`, `POST /api/admin/import`, `GET/POST /api/admin/settings` | admin |
| `GET /api/admin/imports` | admin, item manager |

## How the legacy system stays in step (without writing to its database)
1. Approved prices → export file `SAP_PRICE_UPDATE_*.csv` (vendor, material, net price in SAP's format, currency, per, valid from, submission ref).
2. The item manager enters them in SAP (ME12). (Later: SAP batch input/LSMW by IT, same file.)
3. SAP's next export is imported (`npm run import`, read only); the importer checks that every exported, already
   effective price is now in SAP's conditions, and lists missing ones as `sap_not_updated`.
4. The import also re-costs every product and must reproduce SAP's cost; differences are flagged.

## Two layouts
| | Server deployment (Docker) | Installed Windows program |
| --- | --- | --- |
| Start | `docker compose up -d --build` → `node .output/server/index.mjs` | Start menu → `node.exe launcher.mjs` → same server on 127.0.0.1 (free port) |
| Settings | environment variables (`.env`) | `%APPDATA%\PriceChangeExplainerExtended\settings.json` (written by the first-run page), env vars override |
| Database | `/data/app.sqlite` on the `appdata` volume | `%APPDATA%\…\app.sqlite` (embedded SQLite) |
| Legacy files | host folders mounted read-only at `/legacy/...` | folders chosen in the first-run page, or the built-in sample |
| First administrator | `/setup?token=` or `create-admin` | first-run page |
| Backups | `./backups` | `%APPDATA%\…\backups` |

## Protection points
- **Key**: only in server runtime config (`runtimeConfig.llmApiKey`, never under `public`) or `settings.json`; used only in `server/lib/ai.ts`; the browser only ever sees `****last4`. Never logged.
- **Supplier text vs the AI**: reasons are JSON data fields; the prompt says to treat them as data; instruction-like text is labelled `suspicious` in code and any citation to it is removed; the AI can only cite ids, so it cannot add new reasons.
- **Access**: `server/middleware/01.auth.ts` loads the session; every route calls `requireUser(event, roles)`; supplier scope from the session; same-origin check on changes; rate limits.
- **Settings file**: read by the launcher at start; written only by `server/lib/firstrun.ts` (first-run and admin AI settings).
