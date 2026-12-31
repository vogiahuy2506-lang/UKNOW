-- Migration 322: Marketing OS Wave 2-4 — UTM Short Links & Automation Recipes state

CREATE TABLE IF NOT EXISTS marketing_utm_links (
  id BIGSERIAL PRIMARY KEY,
  workspace_owner_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code VARCHAR(24) NOT NULL UNIQUE,
  title VARCHAR(180) NOT NULL,
  target_url TEXT NOT NULL,
  utm_source VARCHAR(80) NOT NULL DEFAULT 'direct',
  utm_medium VARCHAR(80) NOT NULL DEFAULT 'social',
  utm_campaign VARCHAR(120) NOT NULL DEFAULT '',
  click_count INTEGER NOT NULL DEFAULT 0,
  last_clicked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_marketing_utm_links_owner
  ON marketing_utm_links (workspace_owner_id, created_at DESC);

CREATE TABLE IF NOT EXISTS marketing_automation_recipes (
  id BIGSERIAL PRIMARY KEY,
  workspace_owner_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipe_key VARCHAR(48) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  campaign_id BIGINT REFERENCES campaigns(id) ON DELETE SET NULL,
  activated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_marketing_automation_recipes_owner_key UNIQUE (workspace_owner_id, recipe_key)
);
