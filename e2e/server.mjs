// Starts the PRODUCTION build (.output) on a fresh database loaded with sample_data, for the e2e test.
import { spawn, execFileSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const dir = mkdtempSync(join(tmpdir(), 'pcx-e2e-'))
const env = { ...process.env, NODE_ENV: 'production', NUXT_DB_PATH: join(dir, 'app.sqlite'), PORT: process.env.PORT || '3210',
  NUXT_SESSION_SECRET: 'e2e-session-secret-0123456789abcdef0123456789', NUXT_SETUP_TOKEN: 'e2e-setup-token-0123456789',
  NUXT_LLM_PROVIDER: 'none', NUXT_LEGACY_EXPORT_DIR: 'sample_data/exports', NUXT_LEGACY_COMPANY_DIR: 'sample_data/company_files' }
execFileSync(process.execPath, ['scripts/import.ts'], { env, stdio: 'inherit' })
const child = spawn(process.execPath, ['.output/server/index.mjs'], { env, stdio: 'inherit' })
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => child.kill(s))
