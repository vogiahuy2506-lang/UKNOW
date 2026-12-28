-- 316: Workspace VietQR Bank Account + Inbox Follow-up Reminders

CREATE TABLE IF NOT EXISTS workspace_bank_accounts (
  owner_user_id INTEGER PRIMARY KEY,
  bank_bin VARCHAR(20) NOT NULL,
  bank_name VARCHAR(120) NOT NULL,
  account_no VARCHAR(50) NOT NULL,
  account_name VARCHAR(120) NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE inbox_conversation_crm_meta
  ADD COLUMN IF NOT EXISTS follow_up_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS follow_up_note VARCHAR(300) NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_inbox_crm_meta_followup
  ON inbox_conversation_crm_meta (owner_user_id, follow_up_at)
  WHERE follow_up_at IS NOT NULL;
