// Scripts read the same settings as the server (environment variables / .env via --env-file-if-exists).
export const dbPath = () => process.env.NUXT_DB_PATH || './.data/app.sqlite'
export function need(name: string): string {
  const v = process.env[name]
  if (!v) { console.error(`Missing setting ${name} (see .env.example)`); process.exit(2) }
  return v
}
