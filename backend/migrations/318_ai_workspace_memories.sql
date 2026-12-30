-- Migration 318: Trí nhớ dài hạn của Trợ lý Founder AI Copilot theo từng shop (Workspace Memory)
CREATE TABLE IF NOT EXISTS ai_workspace_memories (
  id BIGSERIAL PRIMARY KEY,
  id_user BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category VARCHAR(32) NOT NULL DEFAULT 'general'
    CHECK (category IN ('tone', 'schedule', 'channel', 'general')),
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_workspace_memories_user
  ON ai_workspace_memories (id_user, updated_at DESC);
