-- Migration 319: Nâng cấp thông minh cho Chiến dịch (Auto-Stop on Reply, Event Triggers, Simple A/B Test)

-- 1. Tự động dừng chuỗi khi khách hàng đã phản hồi trong Hộp thư
ALTER TABLE campaigns
  ADD COLUMN IF NOT EXISTS stop_on_reply BOOLEAN NOT NULL DEFAULT false;

-- 2. Chiến dịch tự chạy theo hành vi / sự kiện khách hàng (Form, Thẻ, Tái mua)
CREATE TABLE IF NOT EXISTS campaign_event_triggers (
  id BIGSERIAL PRIMARY KEY,
  workspace_owner_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  campaign_id BIGINT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  trigger_type VARCHAR(40) NOT NULL
    CHECK (trigger_type IN ('form_submitted', 'tag_added', 'customer_inactivity')),
  trigger_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT true,
  cooldown_hours INTEGER NOT NULL DEFAULT 24,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_campaign_event_triggers_owner_type
  ON campaign_event_triggers (workspace_owner_id, trigger_type, is_active);

CREATE INDEX IF NOT EXISTS idx_campaign_event_triggers_campaign
  ON campaign_event_triggers (campaign_id);

-- 3. So sánh 2 phiên bản nội dung (A/B Test đơn giản)
CREATE TABLE IF NOT EXISTS campaign_ab_tests (
  id BIGSERIAL PRIMARY KEY,
  campaign_id BIGINT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  run_id BIGINT REFERENCES campaign_runs(id) ON DELETE SET NULL,
  variant_a_content TEXT NOT NULL,
  variant_b_content TEXT NOT NULL,
  test_ratio_percent INTEGER NOT NULL DEFAULT 20,
  wait_hours INTEGER NOT NULL DEFAULT 2,
  winner_metric VARCHAR(24) NOT NULL DEFAULT 'reply_rate'
    CHECK (winner_metric IN ('reply_rate', 'open_rate')),
  winner_variant VARCHAR(4)
    CHECK (winner_variant IS NULL OR winner_variant IN ('A', 'B')),
  status VARCHAR(24) NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'testing', 'completed', 'cancelled')),
  evaluate_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_campaign_ab_tests_campaign
  ON campaign_ab_tests (campaign_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_campaign_ab_tests_pending_eval
  ON campaign_ab_tests (status, evaluate_at)
  WHERE status = 'testing';
