-- The budget's warnings and cleanups say something the type alone cannot
-- carry: how full the history is, and what a pass removed. One column, used
-- only by the history rows; every other row leaves it empty.
ALTER TABLE notification_log ADD COLUMN detail TEXT;

-- History retention (KAN-68, KAN-69).
--
-- One row holds the three settings a cleanup pass takes its orders from: how
-- many days after a deletion a workflow counts as deleted "a long time" ago,
-- the order the three cleanup groups are taken in, and the workflows whose
-- history automatic cleanup never removes.
--
-- The CHECK is the database's own answer to an out-of-range value, so the
-- worker cannot store one either (KAN-69).
CREATE TABLE history_retention (
  id                  INTEGER PRIMARY KEY CHECK (id = 1),
  long_ago_days       INTEGER NOT NULL DEFAULT 90 CHECK (long_ago_days BETWEEN 30 AND 180),
  cleanup_order       TEXT    NOT NULL DEFAULT '["deleted-long-ago","deleted","active"]',
  protected_workflows TEXT    NOT NULL DEFAULT '[]'
);
INSERT INTO history_retention (id) VALUES (1);

-- The budget's own state: what the history measured, and what the worker has
-- already warned about. One row, written by the scheduled check.
CREATE TABLE history_budget (
  id          INTEGER PRIMARY KEY CHECK (id = 1),
  used_bytes  INTEGER NOT NULL DEFAULT 0,
  state       TEXT    NOT NULL DEFAULT 'under' CHECK (state IN ('under', 'warning', 'critical', 'full')),
  warned      TEXT    NOT NULL DEFAULT '[]',
  blocked     INTEGER NOT NULL DEFAULT 0,
  checked_at  INTEGER NOT NULL DEFAULT 0,
  blocked_at  INTEGER NOT NULL DEFAULT 0
);
INSERT INTO history_budget (id) VALUES (1);
