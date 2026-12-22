-- 0001_init.sql
-- The schema the worker owns. D1 is SQLite, so this is plain SQLite.
--
-- Apply it locally with:
--   npm run db:migrate:local --workspace @weft/worker
--
-- All timestamps are epoch milliseconds in UTC. Booleans are 0 or 1.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS workflows (
  id                     TEXT    PRIMARY KEY,
  name                   TEXT    NOT NULL,
  color                  TEXT    NOT NULL DEFAULT '#6366f1',
  icon                   TEXT    NOT NULL DEFAULT '',
  loop_interval_minutes  INTEGER NOT NULL,
  next_start_at          INTEGER NOT NULL,
  is_active              INTEGER NOT NULL DEFAULT 1,
  created_at             INTEGER NOT NULL,
  updated_at             INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS steps (
  id               TEXT    PRIMARY KEY,
  workflow_id      TEXT    NOT NULL REFERENCES workflows (id) ON DELETE CASCADE,
  position         INTEGER NOT NULL,
  title            TEXT    NOT NULL,
  estimate_minutes INTEGER NOT NULL,
  UNIQUE (workflow_id, position)
);

CREATE TABLE IF NOT EXISTS runs (
  id                 TEXT    PRIMARY KEY,
  workflow_id        TEXT    NOT NULL REFERENCES workflows (id) ON DELETE CASCADE,
  scheduled_start_at INTEGER NOT NULL,
  started_at         INTEGER NOT NULL,
  ended_at           INTEGER,
  status             TEXT    NOT NULL,
  -- Makes opening a run idempotent: a repeated tick cannot open a second
  -- run for the same slot.
  UNIQUE (workflow_id, scheduled_start_at)
);

CREATE TABLE IF NOT EXISTS step_runs (
  id            TEXT    PRIMARY KEY,
  run_id        TEXT    NOT NULL REFERENCES runs (id) ON DELETE CASCADE,
  step_id       TEXT    NOT NULL REFERENCES steps (id) ON DELETE CASCADE,
  position      INTEGER NOT NULL,
  due_at        INTEGER NOT NULL,
  activated_at  INTEGER,
  completed_at  INTEGER,
  status        TEXT    NOT NULL,
  early_minutes INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS notification_log (
  id          TEXT    PRIMARY KEY,
  -- Unique per event per channel. This is what stops a retry sending twice.
  dedupe_key  TEXT    NOT NULL UNIQUE,
  type        TEXT    NOT NULL,
  channel     TEXT    NOT NULL,
  run_id      TEXT    REFERENCES runs (id) ON DELETE CASCADE,
  step_run_id TEXT    REFERENCES step_runs (id) ON DELETE CASCADE,
  status      TEXT    NOT NULL,
  attempts    INTEGER NOT NULL DEFAULT 0,
  sent_at     INTEGER,
  error       TEXT
);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- Only the rows a tick actually needs.
CREATE INDEX IF NOT EXISTS idx_workflows_next_start ON workflows (is_active, next_start_at);
CREATE INDEX IF NOT EXISTS idx_step_runs_run ON step_runs (run_id, position);
CREATE INDEX IF NOT EXISTS idx_notification_log_pending ON notification_log (status, channel);
