-- 315: Unified Inbox CRM Meta (tags & internal notes) + Workspace Quick Replies

CREATE TABLE IF NOT EXISTS inbox_conversation_crm_meta (
  id SERIAL PRIMARY KEY,
  owner_user_id INTEGER NOT NULL,
  conversation_type VARCHAR(40) NOT NULL DEFAULT 'zalo_personal',
  conversation_id INTEGER NOT NULL,
  crm_tag VARCHAR(40) NOT NULL DEFAULT '',
  internal_note TEXT NOT NULL DEFAULT '',
  updated_by INTEGER,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (owner_user_id, conversation_type, conversation_id)
);

CREATE INDEX IF NOT EXISTS idx_inbox_crm_meta_owner
  ON inbox_conversation_crm_meta (owner_user_id, crm_tag);

CREATE TABLE IF NOT EXISTS inbox_quick_replies (
  id SERIAL PRIMARY KEY,
  owner_user_id INTEGER NOT NULL,
  shortcut VARCHAR(40) NOT NULL,
  label VARCHAR(120) NOT NULL,
  content TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_inbox_quick_replies_owner
  ON inbox_quick_replies (owner_user_id, sort_order, id);
