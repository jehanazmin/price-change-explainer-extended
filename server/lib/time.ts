// Time zone rules: effective dates are calendar dates in Malaysia time (Asia/Kuala_Lumpur, UTC+8, no
// daylight saving). A price "takes effect on its date" from 00:00 Malaysia time on that date.
// Timestamps (audit, submissions) are stored in UTC ISO-8601 and shown in Malaysia time.
export const TIME_ZONE = 'Asia/Kuala_Lumpur'

export function todayMY(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}

export function nowIso(): string {
  return new Date().toISOString()
}

export function isIsoDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const d = new Date(s + 'T00:00:00Z')
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
}
