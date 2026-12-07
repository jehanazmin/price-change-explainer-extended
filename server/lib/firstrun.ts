// Installed (Windows) mode only: the launcher sets NUXT_FIRST_RUN_FILE to %APPDATA%\PriceChangeExplainerExtended\settings.json.
// The first-run pop-up writes the AI key, model, data folders and creates the first administrator.
// Rules (SUBMISSION.md 3.3): local requests only, only while no account exists, needs the launcher's one-time token,
// writes only the settings file, the key is never sent back to the browser.
import { existsSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { EXPORT_FILES } from './legacy/sap.ts'

export const SETTING_KEYS = ['NUXT_LLM_PROVIDER', 'NUXT_LLM_API_KEY', 'NUXT_LLM_MODEL', 'NUXT_LLM_BASE_URL', 'NUXT_LEGACY_EXPORT_DIR', 'NUXT_LEGACY_COMPANY_DIR', 'USE_SAMPLE_DATA', 'NUXT_SESSION_SECRET', 'NUXT_SETUP_TOKEN'] as const

export function readSettings(file: string): Record<string, string> {
  try { return JSON.parse(readFileSync(file, 'utf8')) } catch { return {} }
}

export function writeSettings(file: string, patch: Record<string, string | null>) {
  const allowed = Object.entries(patch).filter(([k]) => (SETTING_KEYS as readonly string[]).includes(k))
  const removed = new Set(allowed.filter(([, v]) => v === null).map(([k]) => k))
  const cur = Object.fromEntries([...Object.entries(readSettings(file)).filter(([k]) => !removed.has(k)),
    ...allowed.filter(([, v]) => v !== null)])
  writeFileSync(file + '.tmp', JSON.stringify(cur, null, 2), { encoding: 'utf8', mode: 0o600 })
  renameSync(file + '.tmp', file)
}

export function checkFolder(path: string, kind: 'exports' | 'company'): { ok: boolean, message: string } {
  if (!path || !existsSync(path)) return { ok: false, message: 'This folder does not exist.' }
  if (kind === 'exports') {
    const found = Object.values(EXPORT_FILES).filter(f => existsSync(join(path, f)))
    const missing = Object.values(EXPORT_FILES).filter(f => !found.includes(f))
    return { ok: !missing.length, message: `Found ${found.length} of ${Object.values(EXPORT_FILES).length} SAP export files.` + (missing.length ? ` Missing: ${missing.join(', ')}` : '') }
  }
  const count = (d: string) => (existsSync(join(path, d)) ? readdirSync(join(path, d)).filter(f => f.endsWith('.xlsx')).length : 0)
  const pl = count('price_lists'), ob = count('Old Product Bom')
  return { ok: pl > 0 && ob > 0, message: `Found ${pl} price lists and ${ob} old product BOM files.` + (pl && ob ? '' : " Expected sub-folders 'price_lists' and 'Old Product Bom'.") }
}

export async function testKey(provider: string, apiKey: string, model: string, baseUrl: string): Promise<{ ok: boolean, message: string }> {
  if (!apiKey) return { ok: false, message: 'Enter a key.' }
  try {
    const ctl = AbortSignal.timeout(15000)
    let r: Response
    if (provider === 'anthropic') {
      r = await fetch(`${(baseUrl || 'https://api.anthropic.com').replace(/\/$/, '')}/v1/messages`, { method: 'POST', signal: ctl,
        headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({ model, max_tokens: 5, messages: [{ role: 'user', content: 'ping' }] }) })
    }
    else {
      r = await fetch(`${(baseUrl || 'https://api.openai.com/v1').replace(/\/$/, '')}/chat/completions`, { method: 'POST', signal: ctl,
        headers: { 'content-type': 'application/json', 'authorization': `Bearer ${apiKey}` },
        body: JSON.stringify({ model, max_completion_tokens: 200, messages: [{ role: 'user', content: 'Reply OK' }] }) })
    }
    if (r.status === 401 || r.status === 403) return { ok: false, message: 'The AI service rejected this key.' }
    if (r.status === 404) return { ok: false, message: 'The key works but the model name was not found.' }
    if (!r.ok) return { ok: false, message: `The AI service answered HTTP ${r.status}.` }
    return { ok: true, message: 'Key works.' }
  }
  catch { return { ok: false, message: 'Could not reach the AI service (check the internet connection).' } }
}
