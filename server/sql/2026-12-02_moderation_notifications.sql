-- =====================================================================
-- CTU Confessions — moderation, blocking and push notifications
-- Run once on an existing database (local AND the Neon database).
-- Safe to re-run: every object is guarded with IF NOT EXISTS.
--
--   psql "postgresql://.../ctu_confession?sslmode=require" \
--        -f server/sql/2026-12-02_moderation_notifications.sql
-- =====================================================================
BEGIN;

-- 1. Blocks -----------------------------------------------------------
-- A block hides content in BOTH directions without revealing who wrote it.
CREATE TABLE IF NOT EXISTS blocks (
  blocker_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (blocker_id, blocked_id),
  CONSTRAINT blocks_no_self CHECK (blocker_id <> blocked_id)
);

CREATE INDEX IF NOT EXISTS idx_blocks_blocked ON blocks (blocked_id);

-- 2. Comment audit columns -------------------------------------------
ALTER TABLE comments ADD COLUMN IF NOT EXISTS deleted_by UUID REFERENCES users(id);
ALTER TABLE comments ADD COLUMN IF NOT EXISTS deleted_reason VARCHAR(255);

-- 3. Comment reports --------------------------------------------------
CREATE TABLE IF NOT EXISTS comment_reports (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  comment_id  UUID NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
  reporter_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason      VARCHAR(20) NOT NULL,
  details     VARCHAR(255),
  status      VARCHAR(10) NOT NULL DEFAULT 'open',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_by UUID REFERENCES users(id),
  resolved_at TIMESTAMPTZ,
  CONSTRAINT comment_reports_reason_valid CHECK (reason IN
    ('names-person','harassment','hate','explicit','spam','other')),
  CONSTRAINT comment_reports_status_valid CHECK (status IN
    ('open','removed','dismissed')),
  CONSTRAINT comment_reports_once UNIQUE (comment_id, reporter_id)
);

CREATE INDEX IF NOT EXISTS idx_comment_reports_open
  ON comment_reports (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_comment_reports_comment
  ON comment_reports (comment_id);

-- 4. Push tokens ------------------------------------------------------
CREATE TABLE IF NOT EXISTS push_tokens (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token      TEXT NOT NULL UNIQUE,
  platform   VARCHAR(10) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT push_tokens_platform_valid CHECK (platform IN ('ios','android'))
);

CREATE INDEX IF NOT EXISTS idx_push_tokens_user ON push_tokens (user_id);

-- 5. Schema gap: the API already inserts this column, but the original
--    setup script never created it. No-op on databases that have it.
ALTER TABLE users ADD COLUMN IF NOT EXISTS recovery_email VARCHAR(255);

-- 6. moderation_log must also record account and comment actions.
--    (The original setup script only allowed post actions and required a
--    confession, but the API already logs account actions.)
ALTER TABLE moderation_log
  ADD COLUMN IF NOT EXISTS target_user_id UUID REFERENCES users(id);
ALTER TABLE moderation_log ALTER COLUMN confession_id DROP NOT NULL;
ALTER TABLE moderation_log DROP CONSTRAINT IF EXISTS modlog_action_valid;
ALTER TABLE moderation_log ADD CONSTRAINT modlog_action_valid CHECK (action IN
  ('dismissed','deleted','reopened','restored',
   'account_disabled','account_restored','account_kept',
   'comment_deleted','comment_dismissed','comment_restored'));
ALTER TABLE moderation_log DROP CONSTRAINT IF EXISTS modlog_target;
ALTER TABLE moderation_log ADD CONSTRAINT modlog_target
  CHECK (confession_id IS NOT NULL OR target_user_id IS NOT NULL);

COMMIT;

-- Verify (expect the four new tables).
SELECT table_name
FROM information_schema.tables
WHERE table_schema = 'public'
  AND table_name IN ('blocks', 'comment_reports', 'push_tokens')
ORDER BY table_name;
