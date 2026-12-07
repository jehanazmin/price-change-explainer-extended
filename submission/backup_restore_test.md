# Backup and restore test (PR-5)

Run on 2026-12-07 against the production build (same layout as the Docker image), sample data.

| Step | Command | Result |
| --- | --- | --- |
| 1. Data before the backup | supplier submits S1 and S2; item manager approves S1, rejects S2 | `S1 approved`, `S2 rejected` |
| 2. Restart | stop (SIGTERM) and start the server | log `shutdown {db: closed}`; after restart S1 and S2 still there (data survives a restart) |
| 3. Backup while running | `npm run backup` | `{"backup":"…/app-20261207-043413.sqlite","integrity":"ok","counts":{"users":5,"submissions":2,"audit_log":28}}` |
| 4. Disaster | stop the server, **delete** `app.sqlite`, `-wal`, `-shm` | database gone |
| 5. Restore | `npm run restore -- backups/app-20261207-043413.sqlite` | `{"counts":{"users":5,"submissions":2,"audit_log":28}}` |
| 6. Check | start the server; item manager lists submissions; `/api/health` | `S2 rejected`, `S1 approved` - **the submissions made before the backup are back**; health `ok` |

Repeat it yourself (Docker): see `docs/runbook.md` section 6.
