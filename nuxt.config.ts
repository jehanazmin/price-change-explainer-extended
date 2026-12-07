// All settings come from environment variables (PR-1). Nuxt maps NUXT_<NAME> to runtimeConfig.<name>.
// Everything here is server-only (nothing under `public`), so keys never reach the browser.
export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: false },
  ssr: false, // every page needs a signed-in user; rendered in the browser, data from the API
  modules: ['@nuxt/eslint'],
  css: ['~/assets/main.css'],
  app: { head: { htmlAttrs: { lang: 'en' }, title: 'Supplier Price Submissions - Randicor Epic', meta: [{ name: 'viewport', content: 'width=device-width, initial-scale=1' }] } },
  runtimeConfig: {
    dbPath: './.data/app.sqlite',              // NUXT_DB_PATH
    sessionSecret: '',                        // NUXT_SESSION_SECRET (required in production, >= 32 chars)
    cookieSecure: false,                      // NUXT_COOKIE_SECURE=true behind HTTPS
    setupToken: '',                           // NUXT_SETUP_TOKEN: one-time token for the first-administrator page
    legacyExportDir: '',                      // NUXT_LEGACY_EXPORT_DIR
    legacyCompanyDir: '',                     // NUXT_LEGACY_COMPANY_DIR
    changeFlagPct: 30,                        // NUXT_CHANGE_FLAG_PCT
    promptDir: './prompts',                   // NUXT_PROMPT_DIR
    llmProvider: 'openai',                    // NUXT_LLM_PROVIDER: openai | anthropic | none
    llmApiKey: '',                            // NUXT_LLM_API_KEY
    llmModel: '',                             // NUXT_LLM_MODEL
    llmBaseUrl: '',                           // NUXT_LLM_BASE_URL
    aiDeadlineMs: 30000,                      // NUXT_AI_DEADLINE_MS
    aiRetries: 2,                             // NUXT_AI_RETRIES
    aiDailyCapUsd: 2,                         // NUXT_AI_DAILY_CAP_USD
    aiPriceInPerMtok: 0.10,                      // NUXT_AI_PRICE_IN_PER_MTOK
    aiPriceOutPerMtok: 0.50,                     // NUXT_AI_PRICE_OUT_PER_MTOK
    aiPerUserPerMinute: 5,                    // NUXT_AI_PER_USER_PER_MINUTE
    aiPerUserPerDay: 100,                     // NUXT_AI_PER_USER_PER_DAY
    rateLimitPerMinute: 300,                  // NUXT_RATE_LIMIT_PER_MINUTE (per client IP, API)
    trustProxy: false,                        // NUXT_TRUST_PROXY=true behind a reverse proxy (use X-Forwarded-For)
  },
  nitro: {
    externals: { external: ['better-sqlite3', '@node-rs/argon2'] },
  },
  typescript: { tsConfig: { compilerOptions: { allowImportingTsExtensions: true } } },
})
