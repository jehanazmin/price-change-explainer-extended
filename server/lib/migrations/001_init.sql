-- 001_init: schema for the supplier price submission system.
-- Money is stored as TEXT holding an exact decimal ("12.8300"), never REAL. Arithmetic uses decimal.js.
-- Dates (effective dates) are TEXT 'YYYY-MM-DD' in Malaysia time (Asia/Kuala_Lumpur, UTC+8, no DST).
-- Timestamps are TEXT ISO-8601 in UTC ('2026-12-07T03:10:19.123Z').

-- ---------------------------------------------------------------- legacy data (imported, read only)
CREATE TABLE import_runs (
  id            INTEGER PRIMARY KEY,
  started_at    TEXT NOT NULL,
  finished_at   TEXT,
  status        TEXT NOT NULL CHECK (status IN ('running','ok','failed')),
  files         TEXT NOT NULL DEFAULT '[]',   -- JSON: name, size, sha256
  counts        TEXT NOT NULL DEFAULT '{}',   -- JSON
  sap_costing_date TEXT,
  recost_check  TEXT,                         -- JSON: lines matched / total
  error         TEXT
);

CREATE TABLE import_issues (
  id       INTEGER PRIMARY KEY,
  run_id   INTEGER NOT NULL REFERENCES import_runs(id),
  kind     TEXT NOT NULL,       -- unknown_supplier | unknown_item | price_conflict | file_problem
  ref      TEXT NOT NULL,       -- file / sheet / row or SAP line
  message  TEXT NOT NULL
);

CREATE TABLE suppliers (
  id           TEXT PRIMARY KEY,          -- SAP vendor number (LIFNR without zeros) or 'X-<n>' if not in SAP
  name         TEXT NOT NULL,
  country      TEXT,
  currency     TEXT,
  known_in_sap INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE items (
  id           TEXT PRIMARY KEY,          -- SAP material number
  description  TEXT NOT NULL,
  uom          TEXT,
  type         TEXT,                      -- ROH (purchased item) | FERT (finished product)
  known_in_sap INTEGER NOT NULL DEFAULT 1
);

-- SAP info-record price conditions, with the precise price from the item manager's price list where it matches.
CREATE TABLE baseline_prices (
  id           INTEGER PRIMARY KEY,
  supplier_id  TEXT NOT NULL REFERENCES suppliers(id),
  item_id      TEXT NOT NULL REFERENCES items(id),
  price        TEXT NOT NULL,
  currency     TEXT NOT NULL,
  per          TEXT NOT NULL,
  valid_from   TEXT NOT NULL,
  valid_to     TEXT NOT NULL,
  sap_price    TEXT NOT NULL,             -- as exported by SAP (rounded to 2 decimals)
  source       TEXT NOT NULL,             -- SAP line + price list file/sheet/row
  remark       TEXT                       -- the item manager's note for this price (from the price list)
);
CREATE INDEX baseline_item ON baseline_prices(item_id, supplier_id, valid_from);

CREATE TABLE fx_rates (
  currency   TEXT NOT NULL,
  valid_from TEXT NOT NULL,
  rate       TEXT NOT NULL,               -- MYR per 1 unit
  PRIMARY KEY (currency, valid_from)
);

CREATE TABLE products (
  id          TEXT PRIMARY KEY,
  description TEXT NOT NULL,
  sap_total   TEXT,                       -- SAP costed BOM material cost
  sap_costing_date TEXT
);

CREATE TABLE bom_lines (
  product_id     TEXT NOT NULL REFERENCES products(id),
  item_no        TEXT NOT NULL,
  item_id        TEXT NOT NULL REFERENCES items(id),
  qty            TEXT NOT NULL,
  uom            TEXT,
  sap_unit_cost  TEXT,
  sap_value      TEXT,
  source         TEXT NOT NULL,
  PRIMARY KEY (product_id, item_no)
);

CREATE TABLE old_boms (
  product_id   TEXT PRIMARY KEY REFERENCES products(id),
  costing_date TEXT,
  total        TEXT,
  source       TEXT NOT NULL
);

CREATE TABLE old_bom_lines (
  product_id  TEXT NOT NULL,
  item_id     TEXT NOT NULL,
  qty         TEXT NOT NULL,
  unit_cost   TEXT NOT NULL,
  ext_cost    TEXT NOT NULL,
  source      TEXT NOT NULL,
  PRIMARY KEY (product_id, item_id)
);

-- ---------------------------------------------------------------- accounts
CREATE TABLE users (
  id             INTEGER PRIMARY KEY,
  email          TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name           TEXT NOT NULL,
  role           TEXT NOT NULL CHECK (role IN ('supplier','item_manager','procurement','admin')),
  supplier_id    TEXT REFERENCES suppliers(id),
  password_hash  TEXT NOT NULL,
  disabled       INTEGER NOT NULL DEFAULT 0,
  failed_logins  INTEGER NOT NULL DEFAULT 0,
  locked_until   TEXT,
  must_change_password INTEGER NOT NULL DEFAULT 0,
  created_at     TEXT NOT NULL,
  created_by     INTEGER,
  CHECK ((role = 'supplier') = (supplier_id IS NOT NULL))
);

CREATE TABLE sessions (
  token_hash  TEXT PRIMARY KEY,           -- SHA-256 of the cookie value; the raw token is never stored
  user_id     INTEGER NOT NULL REFERENCES users(id),
  created_at  TEXT NOT NULL,
  expires_at  TEXT NOT NULL
);

-- ---------------------------------------------------------------- submissions
CREATE TABLE submissions (
  id               INTEGER PRIMARY KEY,
  supplier_id      TEXT NOT NULL REFERENCES suppliers(id),
  item_id          TEXT NOT NULL REFERENCES items(id),
  price            TEXT NOT NULL,
  currency         TEXT NOT NULL CHECK (length(currency) = 3),
  per              INTEGER NOT NULL CHECK (per IN (1, 100, 1000)),
  effective_date   TEXT NOT NULL,
  reason           TEXT NOT NULL CHECK (length(trim(reason)) >= 5),
  status           TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  previous_price   TEXT,
  previous_currency TEXT,
  previous_per     INTEGER,
  change_pct       TEXT,
  flagged          INTEGER NOT NULL DEFAULT 0,
  flag_reason      TEXT,
  submitted_by     INTEGER NOT NULL REFERENCES users(id),
  submitted_at     TEXT NOT NULL,
  decided_by       INTEGER REFERENCES users(id),
  decided_at       TEXT,
  decision_reason  TEXT,
  exported_batch   INTEGER,
  CHECK (status = 'pending' OR (decided_by IS NOT NULL AND decision_reason IS NOT NULL))
);
-- Double submissions: one live (pending or approved) price per supplier, item and effective date.
CREATE UNIQUE INDEX submissions_one_live
  ON submissions(supplier_id, item_id, effective_date) WHERE status IN ('pending','approved');
CREATE INDEX submissions_status ON submissions(status, submitted_at);

CREATE TABLE export_batches (
  id          INTEGER PRIMARY KEY,
  created_at  TEXT NOT NULL,
  created_by  INTEGER NOT NULL REFERENCES users(id),
  file_name   TEXT NOT NULL,
  content     TEXT NOT NULL,
  rows        INTEGER NOT NULL
);

-- ---------------------------------------------------------------- audit trail (append only)
CREATE TABLE audit_log (
  id          INTEGER PRIMARY KEY,
  at          TEXT NOT NULL,
  actor_id    INTEGER,
  actor_email TEXT,
  action      TEXT NOT NULL,              -- login.ok, login.failed, submission.create, submission.approve, ...
  entity      TEXT,
  entity_id   TEXT,
  old_value   TEXT,                       -- JSON
  new_value   TEXT,                       -- JSON
  reason      TEXT,
  request_id  TEXT,
  prev_hash   TEXT NOT NULL,
  hash        TEXT NOT NULL               -- SHA-256 over prev_hash + this row: any edit breaks the chain
);
CREATE TRIGGER audit_no_update BEFORE UPDATE ON audit_log
BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;
CREATE TRIGGER audit_no_delete BEFORE DELETE ON audit_log
BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;

-- ---------------------------------------------------------------- AI calls and simulated email
CREATE TABLE ai_calls (
  id             INTEGER PRIMARY KEY,
  at             TEXT NOT NULL,
  day            TEXT NOT NULL,           -- Malaysia date, for the daily cost cap
  user_id        INTEGER,
  product_id     TEXT,
  provider       TEXT,
  model          TEXT,
  prompt_version TEXT,
  input_tokens   INTEGER,
  output_tokens  INTEGER,
  cost_usd       TEXT,
  ms             INTEGER,
  outcome        TEXT NOT NULL,           -- ai | fallback | cap_reached | rate_limited
  error          TEXT,
  validation     TEXT
);
CREATE INDEX ai_calls_day ON ai_calls(day);

CREATE TABLE outbox (
  id        INTEGER PRIMARY KEY,
  at        TEXT NOT NULL,
  user_id   INTEGER,                      -- recipient user (or NULL = all of a role)
  role      TEXT,
  subject   TEXT NOT NULL,
  body      TEXT NOT NULL
);
