-- 0002_schema_v2.sql
-- The current schema, replacing what 0001 made.
--
-- Why drop and recreate instead of altering:
--   * 0001 is on main and may already be applied to the remote D1, so it can
--     never be edited again; every change has to be a new migration.
--   * SQLite can't add a CHECK constraint or change a foreign key on an
--     existing table.
--   * Nothing has written a row yet: the worker only answers /health and
--     /clock (the tick, KAN-37/38, and the writes, KAN-53, aren't merged). So
--     dropping loses nothing.
-- Tables are dropped children first, so no ON DELETE CASCADE ever runs.
--
-- DON'T COPY THIS PATTERN once real data exists. From 0003 on, change tables
-- with ALTER TABLE, or copy-and-rename keeping the rows.
--
-- All timestamps are epoch milliseconds in UTC. Booleans are 0 or 1.
--
-- The CHECK constraints keep every status column to the values the rules
-- engine knows. A bug that writes anything else fails loudly at the insert
-- instead of leaving a row no screen can read. They mirror the union types in
-- packages/shared/src/types.ts - change both together.

DROP TABLE IF EXISTS notification_log;
DROP TABLE IF EXISTS step_runs;
DROP TABLE IF EXISTS runs;
DROP TABLE IF EXISTS steps;
DROP TABLE IF EXISTS settings;
DROP TABLE IF EXISTS workflows;

CREATE TABLE workflows (
  id                     TEXT    PRIMARY KEY,
  name                   TEXT    NOT NULL,
  color                  TEXT    NOT NULL DEFAULT '#6366f1',
  icon                   TEXT    NOT NULL DEFAULT '',
  -- The one tag, also the workflow's category for Reports. NULL when untagged.
  tag                    TEXT    CHECK (tag IS NULL OR length(trim(tag)) BETWEEN 1 AND 30),
  loop_interval_minutes  INTEGER NOT NULL CHECK (loop_interval_minutes > 0),
  next_start_at          INTEGER NOT NULL,
  -- 0 while paused: keeps its setup, starts no new runs.
  is_active              INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  -- Set when deleted. Deleting archives: the row and its history stay, it
  -- never starts again. The tick must skip rows where this is set.
  deleted_at             INTEGER,
  created_at             INTEGER NOT NULL,
  updated_at             INTEGER NOT NULL
);

CREATE TABLE steps (
  id               TEXT    PRIMARY KEY,
  workflow_id      TEXT    NOT NULL REFERENCES workflows (id) ON DELETE CASCADE,
  position         INTEGER NOT NULL,
  title            TEXT    NOT NULL,
  estimate_minutes INTEGER NOT NULL CHECK (estimate_minutes > 0),
  UNIQUE (workflow_id, position)
);

CREATE TABLE runs (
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

CREATE TABLE step_runs (
  id               TEXT    PRIMARY KEY,
  run_id           TEXT    NOT NULL REFERENCES runs (id) ON DELETE CASCADE,
  -- The step this was made from. Set to NULL, not deleted, when the step is
  -- removed from its workflow: the run keeps its own copy below.
  step_id          TEXT    REFERENCES steps (id) ON DELETE SET NULL,
  -- Copied from the step when the run opens. A run reads these, never the
  -- step, so editing a workflow only changes its next run.
  title            TEXT    NOT NULL CHECK (length(title) >= 1),
  estimate_minutes INTEGER NOT NULL CHECK (estimate_minutes > 0),
  position         INTEGER NOT NULL,
  due_at           INTEGER NOT NULL,
  activated_at     INTEGER,
  completed_at     INTEGER,
  status           TEXT    NOT NULL CHECK (status IN ('pending', 'active', 'overdue', 'completed')),
  early_minutes    INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE notification_log (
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

CREATE TABLE settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- Every change to a workflow and its steps, in order. Written on each save,
-- delete and restore (see describeChanges in packages/shared); never
-- rewritten. History's "Workflow schema" subtab (KAN-67) reads it.
CREATE TABLE workflow_changes (
  id          TEXT    PRIMARY KEY,
  workflow_id TEXT    NOT NULL REFERENCES workflows (id) ON DELETE CASCADE,
  at          INTEGER NOT NULL,
  kind        TEXT    NOT NULL CHECK (kind IN (
                'workflow_created', 'workflow_edited', 'workflow_paused', 'workflow_resumed',
                'workflow_deleted', 'workflow_restored',
                'step_added', 'step_removed', 'step_renamed', 'step_retimed', 'step_moved')),
  -- No foreign key: the step may since have been removed.
  step_id     TEXT,
  -- What changed, as JSON: {"field":"name","from":"A","to":"B"}, {"title":"Film","position":1}…
  detail      TEXT    NOT NULL DEFAULT '{}' CHECK (json_valid(detail))
);

-- Only the rows a tick actually needs.
CREATE INDEX idx_workflows_next_start ON workflows (is_active, next_start_at) WHERE deleted_at IS NULL;
CREATE INDEX idx_step_runs_run ON step_runs (run_id, position);
CREATE INDEX idx_notification_log_pending ON notification_log (status, channel);
CREATE INDEX idx_workflow_changes_workflow ON workflow_changes (workflow_id, at);
