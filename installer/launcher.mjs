// Windows launcher (runs with the bundled node.exe): keeps settings in %APPDATA%\PriceChangeExplainerExtended,
// starts the production server on 127.0.0.1 (a free port), opens the browser, restarts after first-run setup.
// Closing this window stops the system.
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const appDir = dirname(fileURLToPath(import.meta.url))
const dataDir = join(process.env.APPDATA || join(process.env.HOME || '.', '.config'), 'PriceChangeExplainerExtended')
mkdirSync(join(dataDir, 'backups'), { recursive: true })
const settingsFile = join(dataDir, 'settings.json')
const load = () => { try { return JSON.parse(readFileSync(settingsFile, 'utf8')) } catch { return {} } }
let s = load()
if (!s.NUXT_SESSION_SECRET) {                         // first start: random secrets, never a default
  s = { ...s, NUXT_SESSION_SECRET: randomBytes(32).toString('hex'), NUXT_SETUP_TOKEN: randomBytes(24).toString('hex') }
  writeFileSync(settingsFile, JSON.stringify(s, null, 2), { mode: 0o600 })
}
const freePort = start => new Promise(resolve => {
  const srv = createServer().once('error', () => resolve(freePort(start + 1))).once('listening', () => srv.close(() => resolve(start)))
  srv.listen(start, '127.0.0.1')
})
const port = await freePort(3000)
const url = `http://127.0.0.1:${port}`
function openBrowser(path) { spawn('cmd', ['/c', 'start', '', url + path], { detached: true, stdio: 'ignore', windowsHide: true }).on('error', () => console.log(`Open ${url}${path} in your browser.`)).unref() }

let firstOpen = true
function run() {
  s = load()
  const env = { ...s, ...process.env, NODE_ENV: 'production', HOST: '127.0.0.1', PORT: String(port), NUXT_DB_PATH: join(dataDir, 'app.sqlite'),
    NUXT_PROMPT_DIR: join(appDir, 'prompts'), MIGRATIONS_DIR: join(appDir, 'server', 'lib', 'migrations'), NUXT_FIRST_RUN_FILE: settingsFile,
    NUXT_APP_DIR: appDir, BACKUP_DIR: join(dataDir, 'backups'), NUXT_RATE_LIMIT_PER_MINUTE: '1000' }
  const child = spawn(process.execPath, [join(appDir, '.output', 'server', 'index.mjs')], { env, stdio: 'inherit', cwd: appDir })
  if (firstOpen) {
    firstOpen = false
    setTimeout(() => openBrowser(s.NUXT_SETUP_TOKEN ? `/first-run?token=${s.NUXT_SETUP_TOKEN}` : '/login'), 2500)
  }
  child.on('exit', (code) => {
    if (code === 3) { console.log('Settings saved - restarting…'); setTimeout(run, 500); return }
    process.exit(code ?? 0)
  })
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGBREAK', 'SIGHUP']) process.on(sig, () => child.kill('SIGTERM'))
}
console.log('='.repeat(64))
console.log(` Price Change Explainer (extended) is running at ${url}`)
console.log(` Your data: ${dataDir}`)
console.log(' Keep this window open. Close it to stop the system.')
console.log('='.repeat(64))
if (!existsSync(join(appDir, '.output', 'server', 'index.mjs'))) { console.error('Program files are missing - reinstall.'); process.exit(1) }
run()
