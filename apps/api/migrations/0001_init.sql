-- 0001_init.sql
-- The schema the worker owns. D1 is SQLite, so this is plain SQLite.
--
-- Apply it locally with:
--   pnpm --filter @weft/api run db:migrate:local
--
-- All timestamps are epoch milliseconds in UTC. Booleans are 0 or 1.
--
-- The CHECK constraints keep every status column to the values the rules
-- engine knows. A bug that writes anything else fails loudly at the insert
-- instead of leaving a row no screen can read. They mirror the union types in
-- packages/shared/src/types.ts - change both together.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS workflows (
  id                     TEXT    PRIMARY KEY,
  name                   TEXT    NOT NULL,
  color                  TEXT    NOT NULL DEFAULT '#6366f1',
  icon                   TEXT    NOT NULL DEFAULT '',
  loop_interval_minutes  INTEGER NOT NULL CHECK (loop_interval_minutes > 0),
  next_start_at          INTEGER NOT NULL,
  is_active              INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at             INTEGER NOT NULL,
  updated_at             INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS steps (
  id               TEXT    PRIMARY KEY,
  workflow_id      TEXT    NOT NULL REFERENCES workflows (id) ON DELETE CASCADE,
  position         INTEGER NOT NULL,
  title            TEXT    NOT NULL,
  estimate_minutes INTEGER NOT NULL CHECK (estimate_minutes > 0),
  UNIQUE (workflow_id, position)
);

CREATE TABLE IF NOT EXISTS runs (
  id                 TEXT    PRIMARY KEY,
  workflow_id        TEXT    NOT NULL REFERENCES workflows (id) ON DELETE CASCADE,
  scheduled_start_at INTEGER NOT NULL,
  started_at         INTEGER NOT NULL,
  ended_at           INTEGER,
  -- running: last step still open. completed: the last step was done (pass;
  -- earlier steps never done count as missed).
  -- timed_out: ended on its own at the last deadline (fail).
  status             TEXT    NOT NULL CHECK (status IN ('running', 'completed', 'timed_out')),
  -- The "network recovery" mark. All three stay NULL on a run that opened on
  -- time. When the tick opened it late (the worker was down), they record how
  -- late, how many older slots were skipped, and the step the system picked up
  -- at (NULL when every deadline had already passed). History shows the mark
  -- on that step; expanding it shows these details.
  recovered_late_ms  INTEGER CHECK (recovered_late_ms IS NULL OR recovered_late_ms >= 0),
  skipped_slots      INTEGER CHECK (skipped_slots IS NULL OR skipped_slots >= 0),
  pickup_position    INTEGER CHECK (pickup_position IS NULL OR pickup_position >= 1),
  CHECK ((recovered_late_ms IS NULL) = (skipped_slots IS NULL)),
  CHECK (recovered_late_ms IS NOT NULL OR pickup_position IS NULL),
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
  status        TEXT    NOT NULL CHECK (status IN ('pending', 'active', 'overdue', 'completed')),
  early_minutes INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS notification_log (
  id          TEXT    PRIMARY KEY,
  -- Unique per event per channel. This is what stops a retry sending twice.
  dedupe_key  TEXT    NOT NULL UNIQUE,
  type        TEXT    NOT NULL,
  -- email: sent by the worker. os and in_app: picked up by the app.
  channel     TEXT    NOT NULL CHECK (channel IN ('email', 'os', 'in_app')),
  run_id      TEXT    REFERENCES runs (id) ON DELETE CASCADE,
  step_run_id TEXT    REFERENCES step_runs (id) ON DELETE CASCADE,
  status      TEXT    NOT NULL CHECK (status IN ('pending', 'sent', 'delivered', 'failed')),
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
