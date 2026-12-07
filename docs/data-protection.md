# Data protection (PR-17) - Personal Data Protection Act 2010 (Malaysia)

I am not a lawyer; this is the design's position, to be reviewed by the company's data protection officer.

## What personal data the system holds
| Data | Why it is needed | Where |
| --- | --- | --- |
| Name and work email of each account holder (supplier staff, item manager, procurement, administrator) | sign-in, showing who submitted or approved a price | `users` |
| Password | sign-in - only an argon2id hash is stored | `users.password_hash` |
| Who did what, when | audit trail required by the company (PR-4) | `audit_log` |
| Session token | staying signed in - only its SHA-256 hash, expires after 8 hours | `sessions` |

Supplier **company** data (vendor number, name, country, currency) comes from SAP and is business data, not personal data.
**Not collected**: phone numbers, addresses, IC numbers, IP addresses in the database, browser fingerprints. The only
"contact detail" is the work email used to sign in - limited to what is needed (PR-17).
Logs contain user ids, never emails, passwords, cookies or keys. The AI service receives supplier company names,
prices and reasons - no personal data.

## Retention
| Data | Kept for |
| --- | --- |
| Accounts | while the supplier relationship / employment lasts; disabled accounts are kept (needed to read the audit trail) and anonymised on request after 7 years |
| Submissions and audit trail | 7 years (Malaysian record-keeping for business and tax records), then deleted by the administrator |
| Sessions | 8 hours; expired sessions are deleted at the next sign-in |
| AI call log (`ai_calls`) | 1 year (cost tracking) |
| Simulated email outbox | 1 year |
| Backups | 30 most recent (`BACKUP_KEEP`) |

## PDPA principles
- **General / Notice and choice (s.6, s.7)**: supplier contacts are told, when their account is created, that their name and work email are used to sign in and to record their price submissions; add this notice to the account email.
- **Disclosure (s.8)**: data is shown only to the company's item managers, procurement and administrators; suppliers see only their own company's submissions (PR-7). The AI provider receives no personal data.
- **Security (s.9)**: hashed passwords, httpOnly/sameSite/secure cookies, role checks on every route, rate limits, append-only audit trail, encrypted HTTPS via the reverse proxy, backups kept off the server.
- **Retention (s.10)**: periods above.
- **Data integrity (s.11)**: users keep their own name/password up to date; administrators correct emails.
- **Access (s.12)**: a person can ask the administrator for a copy of their account data and audit entries.
- **Cross-border transfer (s.129)**: the AI service may process data outside Malaysia; only business data is sent. If the company's policy requires, use `NUXT_LLM_PROVIDER=none` (rule-based answers) or a provider region that meets the policy.
