-- Pending emails stay pending during a bounded delivery lease.
ALTER TABLE notification_log ADD COLUMN created_at INTEGER NOT NULL DEFAULT 0;
ALTER TABLE notification_log ADD COLUMN next_attempt_at INTEGER NOT NULL DEFAULT 0;
ALTER TABLE notification_log ADD COLUMN recipient TEXT;
CREATE INDEX idx_email_due ON notification_log(channel,status,next_attempt_at);
