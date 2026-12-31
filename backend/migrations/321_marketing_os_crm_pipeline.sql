-- Migration 321: Marketing OS Wave 1 — CRM Pipeline (Kanban), Lead Scoring & Smart Segments

ALTER TABLE customers
  ADD COLUMN IF NOT EXISTS pipeline_stage VARCHAR(32) NOT NULL DEFAULT 'new',
  ADD COLUMN IF NOT EXISTS deal_value BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS lead_score INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS lead_temperature VARCHAR(16) NOT NULL DEFAULT 'cold',
  ADD COLUMN IF NOT EXISTS last_activity_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS utm_source VARCHAR(120);

CREATE INDEX IF NOT EXISTS idx_customers_owner_pipeline_stage
  ON customers (COALESCE(workspace_owner_id, id_user), pipeline_stage);

CREATE INDEX IF NOT EXISTS idx_customers_owner_lead_score
  ON customers (COALESCE(workspace_owner_id, id_user), lead_score DESC);
