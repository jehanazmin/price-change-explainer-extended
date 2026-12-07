// Structured logs: one JSON object per line on the console (stdout), with the request id when there is one.
// Never pass secrets, passwords, cookies or supplier contact details to these functions.
type Level = 'debug' | 'info' | 'warn' | 'error'
const order: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 }
const min = order[(process.env.LOG_LEVEL as Level) || 'info'] ?? 20

export function log(level: Level, msg: string, fields: Record<string, unknown> = {}) {
  if (order[level] < min) return
  const line = JSON.stringify({ time: new Date().toISOString(), level, msg, ...fields })
  if (level === 'error' || level === 'warn') process.stderr.write(line + '\n')
  else process.stdout.write(line + '\n')
}
