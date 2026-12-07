# Runbook - Price Change Explainer Extended (PR-16)

For the person who runs the system. Commands are for the Docker deployment unless marked "Windows program".

## 1. Install
Requirements: Docker with Compose v2, 1 CPU, 1 GB RAM, 1 GB disk. (Without Docker: Node.js 22 LTS, see DEVELOPING.md.)
```bash
git clone https://github.com/<YOUR-USERNAME>/price-change-explainer-extended.git
cd price-change-explainer-extended
cp .env.example .env          # then edit it - section 2
docker compose up -d --build
```
Windows program: run `PriceChangeExplainerExtended-Setup-<version>.exe`; the first-run page asks for everything.

## 2. Configuration (`.env`, all settings are environment variables)
| Setting | Meaning |
| --- | --- |
| `NUXT_SESSION_SECRET` | **Required.** Random, at least 32 characters (`openssl rand -hex 32`). The server refuses to start without it. |
| `NUXT_SETUP_TOKEN` | One-time token for `/setup` (first administrator). Remove it after setup. |
| `NUXT_COOKIE_SECURE`, `NUXT_TRUST_PROXY` | `true` when served over HTTPS behind the reverse proxy. |
| `LEGACY_EXPORT_DIR`, `LEGACY_COMPANY_DIR` | Host folders with the SAP exports and the company's Excel files (mounted read-only). |
| `NUXT_LLM_PROVIDER`, `NUXT_LLM_API_KEY`, `NUXT_LLM_MODEL`, `NUXT_LLM_BASE_URL` | AI service. Provider `none` = rule-based answers only. |
| `NUXT_AI_DAILY_CAP_USD`, `NUXT_AI_PER_USER_PER_MINUTE/DAY`, `NUXT_AI_PRICE_IN/OUT_PER_MTOK` | AI cost controls. |
| `NUXT_CHANGE_FLAG_PCT` | Changes above this % are flagged for the item manager (default 30). |
| `APP_PORT`, `LOG_LEVEL` | Port on the host (default 3000), log level (info). |

HTTPS: put a reverse proxy in front (e.g. Caddy: `prices.example.com { reverse_proxy 127.0.0.1:3000 }`), then set `NUXT_COOKIE_SECURE=true` and `NUXT_TRUST_PROXY=true` and restart.

## 3. Start, stop, status
```bash
docker compose up -d            # start (also after a reboot: restart: unless-stopped)
docker compose stop             # stop cleanly (SIGTERM; database closed; 20 s grace)
docker compose ps               # health: "healthy"
curl http://localhost:3000/api/health
```
Windows program: start from the Start menu; close the black window to stop.

## 4. First administrator and users
- Open `http://<host>:3000/setup?token=<NUXT_SETUP_TOKEN>` and create the administrator (works only while no account exists), **or**
  `docker compose exec -e NUXT_ADMIN_EMAIL=you@company.my -e NUXT_ADMIN_NAME="Your Name" app node scripts/create-admin.ts` (asks for the password).
- Then remove `NUXT_SETUP_TOKEN` from `.env` and `docker compose up -d`.
- Administrator > Accounts: create supplier (linked to its SAP vendor), item manager and procurement accounts with a temporary password; the person must change it at first sign-in. Disable leavers; unlock locked accounts; reset passwords there.

## 5. Legacy data (import) and keeping SAP in step
```bash
docker compose exec app node scripts/import.ts      # or Administrator > Legacy import > Run import now
```
Run it after every new SAP export. It must report `214/214 lines ... reproduce SAP`; otherwise check the files.
Item manager: Approval queue > **Export approved prices for SAP** → enter the rows in SAP (ME12). After the next SAP
export and import, any approved price SAP still lacks is listed as `sap_not_updated` in Legacy import.

## 6. Backup and restore
```bash
docker compose exec app node scripts/backup.ts                        # -> ./backups/app-YYYYMMDD-HHMMSS.sqlite
```
Schedule it daily (cron: `0 1 * * * cd /srv/pcx && docker compose exec -T app node scripts/backup.ts`). Keep a copy off the server.
Restore:
```bash
docker compose stop app
docker compose run --rm app node scripts/restore.ts /backups/app-YYYYMMDD-HHMMSS.sqlite
docker compose up -d
```
Then check Administrator > Audit trail ("Integrity check passed") and that recent submissions are there.
Windows program: backups go to `%APPDATA%\PriceChangeExplainerExtended\backups`; stop the program and copy `app.sqlite` from a backup into that folder.

## 7. Rotating secrets
- **AI key**: create a new key at the provider, set `NUXT_LLM_API_KEY`, `docker compose up -d`, then revoke the old key. (Windows program: Administrator > AI settings, tested before saving.)
- **Session secret**: set a new `NUXT_SESSION_SECRET` and restart; also run `docker compose exec app node -e "require('better-sqlite3')('/data/app.sqlite').exec('DELETE FROM sessions')"` to sign everybody out.
- **A user's password**: Administrator > Accounts > Reset password (signs the user out).

## 8. Reading logs
```bash
docker compose logs -f app                                      # JSON, one line per event
docker compose logs app | grep '"level":"error"'                 # errors
docker compose logs app | grep '<request id>'                    # one request (X-Request-Id header / error page)
```
Useful messages: `startup`, `shutdown`, `request` (method, path, status, ms, user id), `request.error`, `ai.call` (outcome, ms, tokens), `setup.required`.
Logs never contain passwords, cookies, keys or supplier contact details.

## 9. When something is down
| Symptom | What to do |
| --- | --- |
| **AI down / slow / key rejected** | Nothing breaks: procurement gets the rule-based answer with the full comparison and the original reasons ("AI not used: ..."). Check `ai.call` log lines for the error. Key rejected → rotate the key (section 7). "Daily AI budget is used up" → raise `NUXT_AI_DAILY_CAP_USD` or wait until midnight (Malaysia time). |
| **Database down** (`/api/health` 503, `database.status: error`) | `docker compose logs app`. Disk full? `df -h`. Damaged file? Stop, restore the last backup (section 6). |
| **Server will not start** | `startup.refused` in the log: set `NUXT_SESSION_SECRET` (32+ chars). Port in use: change `APP_PORT`. |
| **Import failed** | Admin > Legacy import shows the error (missing file, unreadable Excel). Fix the files and run it again; the previous data stays until a run succeeds. |
| **User locked out** | Wait 15 minutes or Administrator > Accounts > Unlock. |
| **Too many requests (429)** | Normal protection; raise `NUXT_RATE_LIMIT_PER_MINUTE` if a proxy hides client IPs and `NUXT_TRUST_PROXY` is off. |

## 10. Updating
```bash
git pull && docker compose up -d --build      # migrations run automatically at start-up; take a backup first
```
