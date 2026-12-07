// Server-side helpers shared by all routes: the database, the signed-in user and role checks (PR-7).
import type { H3Event } from 'h3'
import { ZodError } from 'zod'
import { openDb, type DB } from '../lib/db.ts'
import type { Role, User } from '../lib/auth.ts'
import { join } from 'node:path'

let db: DB | null = null

export function useDb(): DB {
  if (!db) {
    const cfg = useRuntimeConfig()
    db = openDb(cfg.dbPath)
  }
  return db
}

export function closeDb() {
  if (db) { db.close(); db = null }
}

export function currentUser(event: H3Event): User | null {
  return (event.context.user as User | undefined) ?? null
}

/** Every route calls this: who is signed in, and is their role allowed? */
export function requireUser(event: H3Event, roles?: Role[]): User {
  const user = currentUser(event)
  if (!user) throw createError({ statusCode: 401, statusMessage: 'Please sign in' })
  if (roles && !roles.includes(user.role)) throw createError({ statusCode: 403, statusMessage: 'Your role is not allowed to do this' })
  return user
}

/** Turn validation and workflow errors into plain-language HTTP errors. */
export function toHttpError(e: any): never {
  if (e instanceof ZodError || (e?.name === 'ZodError' && Array.isArray(e?.issues))) {
    throw createError({ statusCode: 400, statusMessage: 'Please check the form', data: { fields: e.issues.map((i: any) => ({ field: i.path.join('.'), message: i.message })) } })
  }
  if (e?.statusCode) throw e
  if (e?.status && e.status < 500) throw createError({ statusCode: e.status, statusMessage: e.message })
  throw e
}

export function aiConfig() {
  const c = useRuntimeConfig()
  return { provider: String(c.llmProvider || 'none'), apiKey: String(c.llmApiKey || ''), model: String(c.llmModel || ''), baseUrl: String(c.llmBaseUrl || ''),
    deadlineMs: Number(c.aiDeadlineMs), retries: Number(c.aiRetries), dailyCapUsd: Number(c.aiDailyCapUsd), priceInPerMTok: Number(c.aiPriceInPerMtok),
    priceOutPerMTok: Number(c.aiPriceOutPerMtok), perUserPerMinute: Number(c.aiPerUserPerMinute), perUserPerDay: Number(c.aiPerUserPerDay),
    promptDir: process.env.NUXT_PROMPT_DIR || join(process.cwd(), 'prompts') }
}

export const SESSION_COOKIE = 'pcx_session'

export function sessionCookieOptions(maxAgeSeconds: number) {
  const cfg = useRuntimeConfig()
  return { httpOnly: true, sameSite: 'strict' as const, secure: !!cfg.cookieSecure, path: '/', maxAge: maxAgeSeconds }
}
