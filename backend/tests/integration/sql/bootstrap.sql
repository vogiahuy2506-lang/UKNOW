-- =====================================================================

-- Bootstrap schema cho integration test
-- =====================================================================
-- Đây là schema TỐI THIỂU đủ để chạy auth integration tests (register,
-- login, /me, refresh-token). KHÔNG phải full schema production.
--
-- Nguyên tắc:
--   * Schema phản ánh trạng thái CUỐI CÙNG sau khi đã áp dụng đủ
--     migrations 001-015 (vd: cột `role` dùng giá trị 'admin'/'user',
--     không phải 'superadmin'/'user_admin').
--   * Test setup sẽ DROP toàn bộ schema public rồi chạy file này 1 lần.
--   * Khi mở rộng test sang module khác (campaigns, payments, ...) hãy
--     thêm các bảng tương ứng vào đây.
-- =====================================================================

-- ─── Users + RBAC ───────────────────────────────────────────────────────
CREATE TABLE users (
  id                      BIGSERIAL PRIMARY KEY,
  username                VARCHAR(50)  NOT NULL UNIQUE,
  email                   VARCHAR(255) NOT NULL UNIQUE,
  password_hash           TEXT         NOT NULL,
  full_name               VARCHAR(255),
  avatar_url              TEXT,
  phone                   VARCHAR(20),
  status                  VARCHAR(20)  NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'inactive', 'pending_activation', 'deleted')),
  role                    VARCHAR(20)  NOT NULL DEFAULT 'user'
    CHECK (role IN ('admin', 'user', 'employee')),
  is_verified             BOOLEAN      NOT NULL DEFAULT FALSE,
  verified_at             TIMESTAMPTZ,
  failed_login_attempts   INTEGER      NOT NULL DEFAULT 0,
  locked_until            TIMESTAMPTZ,
  last_login_at           TIMESTAMPTZ,
  last_login_ip           VARCHAR(45),
  role_id                 INTEGER,
  active_plan_id          INTEGER,
  storage_quota_override_bytes BIGINT CHECK (
    storage_quota_override_bytes IS NULL OR storage_quota_override_bytes > 0
  ),
  preferred_ai_model      VARCHAR(80),
  subscription_expires_at TIMESTAMPTZ,
  plan_activated_at       TIMESTAMPTZ,
  overage_grace_until     TIMESTAMPTZ,
  -- Resource limits (migration 005-006)
  max_employees           INTEGER,
  max_campaigns           INTEGER,
  max_zalo_campaigns      INTEGER,
  max_zalo_group_campaigns INTEGER,
  max_email_campaigns     INTEGER,
  max_zalo_accounts       INTEGER,
  max_whatsapp_accounts   INTEGER,
  max_telegram_accounts   INTEGER,
  max_email_accounts      INTEGER,
  max_email_templates     INTEGER,
  max_zalo_templates      INTEGER,
  max_landing_pages       INTEGER,
  bot_daily_reply_cap     INTEGER CHECK (bot_daily_reply_cap IS NULL OR bot_daily_reply_cap > 0),
  ai_handoff_auto_resume_minutes INTEGER CHECK (
    ai_handoff_auto_resume_minutes IS NULL
    OR ai_handoff_auto_resume_minutes IN (5, 15, 30, 60)
  ),
  subscription_reminder_count SMALLINT NOT NULL DEFAULT 0,
  -- migration 094: buộc đổi mật khẩu sau khi chủ shop reset cho nhân viên
  must_change_password    BOOLEAN      NOT NULL DEFAULT FALSE,
  messages_per_period     INTEGER,
  is_fup_enabled          BOOLEAN      NOT NULL DEFAULT FALSE,
  auth_provider           VARCHAR(16)  NOT NULL DEFAULT 'local' CHECK (auth_provider IN ('local', 'google')),
  -- migration 141: hồ sơ xuất hoá đơn điền sẵn
  invoice_profile         JSONB,
  -- migration 166: ngưỡng duyệt chiến dịch nhân viên
  employee_campaign_approval_threshold INTEGER,
  -- migration 180: mã giới thiệu và người giới thiệu
  referral_code           VARCHAR(16),
  referred_by_user_id     BIGINT REFERENCES users(id) ON DELETE SET NULL,
  referred_at             TIMESTAMPTZ,
  -- migration 229: đã bỏ qua bước nhập mã giới thiệu (server chặn nhập bổ sung)
  referral_prompt_dismissed_at TIMESTAMPTZ,
  -- migration 189: mốc thời gian chấm dứt tài khoản
  deleted_at              TIMESTAMPTZ,
  -- migration 204: SĐT được xác thực bằng OTP — NULL nghĩa là chưa xác thực
  phone_verified_at       TIMESTAMPTZ,
  -- migration 207: mốc nhắc hạn ĐÃ GỬI trong chu kỳ hiện tại ({cycle, days}) — xem
  -- subscriptionReminderSettings.repository.js
  subscription_reminders_sent JSONB NOT NULL DEFAULT '{}'::jsonb,
  -- migration 220: công tắc nhận email khi khách để lại SĐT/email trong chatbot
  chatbot_contact_alert_email BOOLEAN NOT NULL DEFAULT true,
  -- migration 221: tần suất nhận thư tổng hợp hoạt động chatbot
  chatbot_digest_frequency VARCHAR(10) NOT NULL DEFAULT 'weekly' CHECK (chatbot_digest_frequency IN ('none', 'weekly', 'monthly')),
  created_at              TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at              TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_users_role  ON users(role);
CREATE INDEX idx_users_email ON users(email);
-- migration 179: SĐT chỉ được dùng cho 1 tài khoản
CREATE UNIQUE INDEX idx_users_phone_unique ON users (phone) WHERE phone IS NOT NULL;
-- migration 180: mã giới thiệu duy nhất
CREATE UNIQUE INDEX idx_users_referral_code ON users (referral_code) WHERE referral_code IS NOT NULL;
-- migration 189: mốc thời gian chấm dứt tài khoản
CREATE INDEX idx_users_deleted_at ON users (deleted_at) WHERE deleted_at IS NOT NULL;
CREATE INDEX idx_users_referred_by ON users (referred_by_user_id);

CREATE TABLE user_members (
  id          BIGSERIAL PRIMARY KEY,
  owner_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  employee_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_id     BIGINT,
  name        VARCHAR(255),
  email       VARCHAR(255),
  phone       VARCHAR(50),
  role        VARCHAR(50),
  member_status VARCHAR(20),
  permissions JSONB  NOT NULL DEFAULT '{}',
  status      VARCHAR(20) NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'inactive')),
  -- Send limits (migration 004)
  daily_send_limit     INTEGER,
  email_daily_limit    INTEGER,
  daily_email_limit    INTEGER,
  monthly_email_limit  INTEGER,
  zalo_daily_limit     INTEGER,
  daily_zalo_limit     INTEGER,
  monthly_zalo_limit   INTEGER,
  -- AI credit limits (migration 166)
  daily_ai_credit_limit   INTEGER,
  period_ai_credit_limit  INTEGER,
  -- migration 256: 'created' = chủ tạo tài khoản; 'linked' = liên kết tài khoản có sẵn
  origin      VARCHAR(16) NOT NULL DEFAULT 'linked'
    CONSTRAINT chk_user_members_origin CHECK (origin IN ('created', 'linked')),
  -- migration 257: NULL = đang chờ người bị liên kết bấm "Chấp nhận". DEFAULT NOW() (không phải
  -- NULL) — an toàn cho mọi INSERT không tường minh set cột này, chỉ linkExistingUserAsEmployee
  -- ghi đè NULL thật sự.
  accepted_at TIMESTAMPTZ DEFAULT NOW(),
  deleted_at  TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_owner_employee UNIQUE (owner_id, employee_id),
  CONSTRAINT chk_no_self_member CHECK (owner_id <> employee_id)
);

-- ─── Auth tokens & history ──────────────────────────────────────────────
CREATE TABLE refresh_tokens (
  id             BIGSERIAL PRIMARY KEY,
  id_user        BIGINT      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash     VARCHAR(64) NOT NULL,
  device_info    TEXT,
  ip_address     VARCHAR(45),
  expires_at     TIMESTAMPTZ NOT NULL,
  is_revoked     BOOLEAN     NOT NULL DEFAULT FALSE,
  revoked_at     TIMESTAMPTZ,
  revoked_reason VARCHAR(50),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_refresh_tokens_hash ON refresh_tokens(token_hash);
CREATE INDEX idx_refresh_tokens_user ON refresh_tokens(id_user);

-- Migration 276: 2FA TOTP (1 dong / user)
CREATE TABLE user_two_factor (
  user_id          BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  secret_enc       TEXT        NOT NULL,
  enabled_at       TIMESTAMPTZ,
  recovery_codes   JSONB       NOT NULL DEFAULT '[]'::jsonb,
  last_used_step   BIGINT,
  failed_attempts  INTEGER     NOT NULL DEFAULT 0,
  locked_until     TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE login_history (
  id             BIGSERIAL PRIMARY KEY,
  id_user        BIGINT REFERENCES users(id) ON DELETE CASCADE,
  email          VARCHAR(255) NOT NULL,
  login_status   VARCHAR(20)  NOT NULL
    CHECK (login_status IN ('success', 'failed', 'blocked')),
  ip_address     VARCHAR(45),
  user_agent     TEXT,
  failure_reason VARCHAR(100),
  created_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_login_history_user ON login_history(id_user);
CREATE INDEX idx_login_history_email_created ON login_history(email, created_at DESC);

-- ─── Verification codes (OTP/reset/invite) ─────────────────────────────
CREATE TABLE verification_codes (
  id         BIGSERIAL PRIMARY KEY,
  email      VARCHAR(255),
  code       VARCHAR(255) NOT NULL,
  type       VARCHAR(50)  NOT NULL DEFAULT 'email_verification',
  is_used    BOOLEAN      NOT NULL DEFAULT FALSE,
  expires_at TIMESTAMPTZ  NOT NULL,
  created_at TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  -- migration 204: OTP theo SĐT — phone/attempts mới; email nới NOT NULL (mã OTP theo SĐT
  -- không có email đi kèm). user_id BIGINT cho bảng này đã có sẵn từ trước qua ALTER TABLE
  -- riêng ở dưới (không có migration file gốc, xem migration 204 cho bối cảnh).
  phone      VARCHAR(20),
  attempts   SMALLINT     NOT NULL DEFAULT 0
);

CREATE INDEX idx_verification_codes_lookup ON verification_codes(email, code, type);
CREATE INDEX idx_verification_codes_phone ON verification_codes(phone, type, created_at DESC);

-- ─── Plans + Orders (payment) ──────────────────────────────────────────
CREATE TABLE plans (
  id                    SERIAL PRIMARY KEY,
  code                  VARCHAR(50)  UNIQUE,
  name                  VARCHAR(100) NOT NULL,
  price                 BIGINT       NOT NULL DEFAULT 0,
  description           TEXT,
  features              JSONB        NOT NULL DEFAULT '[]',
  is_active             BOOLEAN      NOT NULL DEFAULT TRUE,
  is_custom             BOOLEAN      NOT NULL DEFAULT FALSE,
  max_employees         INTEGER      NOT NULL DEFAULT 0,
  daily_email_limit     INTEGER,
  monthly_email_limit   INTEGER,
  daily_zalo_limit      INTEGER,
  monthly_zalo_limit    INTEGER,
  -- migration 271 (P10): han muc tin/thang rieng Telegram/WhatsApp (NULL = khong gioi han)
  monthly_telegram_limit INTEGER,
  monthly_whatsapp_limit INTEGER,
  max_landing_pages     INTEGER,
  max_campaigns         INTEGER,
  max_zalo_campaigns      INTEGER,
  max_zalo_group_campaigns INTEGER,
  max_email_campaigns     INTEGER,
  max_zalo_accounts     INTEGER,
  max_whatsapp_accounts INTEGER,
  max_telegram_accounts INTEGER,
  max_email_accounts    INTEGER,
  max_email_templates   INTEGER,
  max_zalo_templates    INTEGER,
  max_chatbots          INTEGER,
  ai_tokens_per_period  INTEGER,
  ai_credits_per_period INTEGER,
  ai_model              VARCHAR(64) DEFAULT 'gemini-2.5-flash',
  grace_period_days     INTEGER      NOT NULL DEFAULT 0,
  duration_days         INTEGER,
  price_yearly          BIGINT,
  sort_order            INTEGER      NOT NULL DEFAULT 0,
  status                VARCHAR(20)  NOT NULL DEFAULT 'active',
  messages_per_period   INTEGER,
  is_fup_enabled        BOOLEAN      NOT NULL DEFAULT FALSE,
  custom_owner_user_id  BIGINT,
  custom_config         JSONB,
  storage_limit_bytes  BIGINT NOT NULL DEFAULT 104857600 CHECK (storage_limit_bytes > 0),
  max_kb_documents     INTEGER NOT NULL DEFAULT 3 CHECK (max_kb_documents > 0),
  max_kb_extracted_chars BIGINT NOT NULL DEFAULT 100000 CHECK (max_kb_extracted_chars > 0),
  created_at            TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ─── AI model catalog (migration 077-078) ──────────────────────────────
CREATE TABLE ai_models (
  model_id                  VARCHAR(80) PRIMARY KEY,
  display_name              VARCHAR(120) NOT NULL,
  input_token_limit         INTEGER,
  output_token_limit        INTEGER,
  description               TEXT,
  version                   VARCHAR(40),
  thinking                  BOOLEAN,
  is_enabled                BOOLEAN      NOT NULL DEFAULT TRUE,
  is_fallback               BOOLEAN      NOT NULL DEFAULT FALSE,
  supports_generate_content BOOLEAN      NOT NULL DEFAULT TRUE,
  source                    VARCHAR(20)  NOT NULL DEFAULT 'google'
    CHECK (source IN ('google', 'manual')),
  last_seen_at              TIMESTAMPTZ,
  created_at                TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at                TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_ai_models_enabled_output
  ON ai_models(is_enabled, supports_generate_content, output_token_limit);
CREATE UNIQUE INDEX ai_models_one_fallback
  ON ai_models ((is_fallback)) WHERE is_fallback;

-- Integration-test fixture (not production seed).
INSERT INTO ai_models
  (model_id, display_name, input_token_limit, output_token_limit, is_enabled, supports_generate_content, source)
VALUES
  ('gemini-2.5-flash-lite', 'Gemini 2.5 Flash Lite', 1048576, 8192, TRUE, TRUE, 'google'),
  ('gemini-2.5-flash', 'Gemini 2.5 Flash', 1048576, 65536, TRUE, TRUE, 'google'),
  ('gemini-2.5-pro', 'Gemini 2.5 Pro', 1048576, 131072, FALSE, TRUE, 'google');

-- FK sau khi plans tồn tại: users.active_plan_id → plans(id)
-- Tên khớp Neon/production (migration 107): users_active_plan_id_fkey
ALTER TABLE users
  ADD CONSTRAINT users_active_plan_id_fkey
    FOREIGN KEY (active_plan_id) REFERENCES plans(id) ON DELETE SET NULL;

CREATE TABLE storage_objects (
  id BIGSERIAL PRIMARY KEY,
  pool_type VARCHAR(16) NOT NULL DEFAULT 'workspace'
    CHECK (pool_type IN ('workspace', 'system')),
  owner_user_id BIGINT REFERENCES users(id) ON DELETE RESTRICT,
  actor_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
  storage_key TEXT UNIQUE,
  temp_key TEXT UNIQUE,
  category VARCHAR(32) NOT NULL,
  state VARCHAR(24) NOT NULL
    CHECK (state IN ('active', 'temp', 'cleanup_pending', 'orphaned', 'deleted')),
  size_bytes BIGINT NOT NULL DEFAULT 0 CHECK (size_bytes >= 0),
  expires_at TIMESTAMPTZ,
  reference_type VARCHAR(40),
  reference_id VARCHAR(80),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT storage_objects_pool_owner_check CHECK (
    (pool_type = 'workspace' AND owner_user_id IS NOT NULL)
    OR (pool_type = 'system' AND owner_user_id IS NULL)
  ),
  CONSTRAINT storage_objects_live_key_check CHECK (
    state NOT IN ('active', 'temp', 'cleanup_pending')
    OR storage_key IS NOT NULL
    OR temp_key IS NOT NULL
  )
);
CREATE INDEX idx_storage_objects_owner_usage
  ON storage_objects (owner_user_id, pool_type, state)
  WHERE state IN ('active', 'temp', 'cleanup_pending');
CREATE INDEX idx_storage_objects_expiry
  ON storage_objects (expires_at)
  WHERE state = 'temp' AND expires_at IS NOT NULL;

ALTER TABLE plans
  ADD CONSTRAINT plans_custom_owner_user_fk
    FOREIGN KEY (custom_owner_user_id) REFERENCES users(id) ON DELETE SET NULL;

CREATE TABLE custom_plan_pricing (
  id           BIGSERIAL PRIMARY KEY,
  item_key     VARCHAR(50) UNIQUE NOT NULL,
  plan_column  VARCHAR(50),
  unit_price   BIGINT  NOT NULL DEFAULT 0,
  unit_size    INTEGER NOT NULL DEFAULT 1,
  included_qty INTEGER NOT NULL DEFAULT 0,
  min_qty      INTEGER NOT NULL DEFAULT 0,
  max_qty      INTEGER,
  step_qty     INTEGER NOT NULL DEFAULT 1,
  is_active    BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order   INTEGER NOT NULL DEFAULT 0,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT custom_plan_pricing_unit_size_positive CHECK (unit_size > 0),
  CONSTRAINT custom_plan_pricing_step_qty_positive CHECK (step_qty > 0),
  CONSTRAINT custom_plan_pricing_min_qty_nonneg CHECK (min_qty >= 0)
);

INSERT INTO custom_plan_pricing (item_key, plan_column, unit_price, unit_size, included_qty, min_qty, max_qty, step_qty, is_active, sort_order)
VALUES
  ('yearly_discount_percent', NULL, 20, 1, 0, 0, NULL, 1, TRUE, 0),
  ('zalo_monthly_capacity_per_account', NULL, 16000, 1, 0, 0, NULL, 1, TRUE, 0),
  ('telegram_monthly_capacity_per_account', NULL, 16000, 1, 0, 0, NULL, 1, TRUE, 0),
  ('whatsapp_monthly_capacity_per_account', NULL, 16000, 1, 0, 0, NULL, 1, TRUE, 0),
  ('base_fee', NULL, 199000, 1, 0, 1, 1, 1, TRUE, 10),
  ('zalo_messages', 'monthly_zalo_limit', 30000, 500, 500, 500, 200000, 500, TRUE, 20),
  ('emails', 'monthly_email_limit', 25000, 2500, 2500, 2500, 500000, 2500, TRUE, 30),
  ('ai_credits', 'ai_credits_per_period', 35000, 250, 250, 250, 50000, 250, TRUE, 40),
  ('zalo_accounts', 'max_zalo_accounts', 40000, 1, 1, 1, 50, 1, TRUE, 50),
  ('email_accounts', 'max_email_accounts', 40000, 1, 1, 1, 50, 1, TRUE, 60),
  ('landing_pages', 'max_landing_pages', 20000, 1, 1, 1, 200, 1, TRUE, 70),
  ('chatbots', 'max_chatbots', 70000, 1, 1, 1, 100, 1, TRUE, 80),
  ('employees', 'max_employees', 35000, 1, 1, 1, 100, 1, TRUE, 90),
  ('campaigns', 'max_campaigns', 10000, 1, 1, 1, 500, 1, TRUE, 100),
  ('zalo_campaigns', 'max_zalo_campaigns', 10000, 1, 0, 0, 200, 1, TRUE, 110),
  ('zalo_group_campaigns', 'max_zalo_group_campaigns', 10000, 1, 0, 0, 200, 1, TRUE, 120),
  ('email_campaigns', 'max_email_campaigns', 10000, 1, 0, 0, 200, 1, TRUE, 130),
  ('email_templates', 'max_email_templates', 8000, 1, 0, 0, 500, 1, TRUE, 140),
  ('zalo_templates', 'max_zalo_templates', 8000, 1, 0, 0, 500, 1, TRUE, 150),
  ('storage_gb', 'storage_limit_bytes', 15000, 1, 10, 10, 1000, 10, TRUE, 160),
  -- Migration 269 (P6) + 270: TK Telegram/WhatsApp — gia don vi = gia TK Zalo (40000), min/included = 1 nhu Zalo/email (270).
  ('telegram_accounts', 'max_telegram_accounts', 40000, 1, 1, 1, 50, 1, TRUE, 51),
  ('whatsapp_accounts', 'max_whatsapp_accounts', 40000, 1, 1, 1, 50, 1, TRUE, 52),
  -- Migration 271 (P10): tin/thang Telegram/WhatsApp — giong dong zalo_messages.
  ('telegram_messages', 'monthly_telegram_limit', 30000, 500, 500, 500, 200000, 500, TRUE, 21),
  ('whatsapp_messages', 'monthly_whatsapp_limit', 30000, 500, 500, 500, 200000, 500, TRUE, 22);

-- Khớp production (PLAN_SCHEMA_BUOC2): id/plan_id int4, amount numeric,
-- status/payment_method varchar(50), FK ON DELETE NO ACTION (giữ lịch sử tiền).
CREATE TABLE orders (
  id          SERIAL PRIMARY KEY,
  order_code  BIGINT       NOT NULL,
  code        VARCHAR(50),
  description TEXT,
  plan_name   VARCHAR(100),
  user_name   VARCHAR(255),
  plan_id     INTEGER      REFERENCES plans(id),
  amount      NUMERIC(12, 2) NOT NULL DEFAULT 0,
  total_amount NUMERIC(12, 2),
  final_amount NUMERIC(12, 2),
  user_email  VARCHAR(255),
  user_id     BIGINT       REFERENCES users(id),
  status      VARCHAR(50)  NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'success', 'cancelled', 'failed', 'refunded')),
  payment_status VARCHAR(50),
  payment_method VARCHAR(50) NOT NULL DEFAULT 'payos'
    CHECK (payment_method IN ('payos', 'manual', 'free', 'voucher')),
  note        TEXT,
  billing_period VARCHAR(10) NOT NULL DEFAULT 'monthly'
    CHECK (billing_period IN ('monthly', 'yearly')),
  original_amount NUMERIC(12, 2),
  discount_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  voucher_id  BIGINT,
  voucher_code VARCHAR(64),
  discount_source VARCHAR(24)
    CHECK (
      discount_source IS NULL
      OR discount_source IN ('public_code', 'private_code', 'automatic')
    ),
  discount_label VARCHAR(160),
  topup_config JSONB,
  invoice_info JSONB,
  custom_plan_config JSONB,
  paid_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  CONSTRAINT orders_order_code_key UNIQUE (order_code)
);

CREATE INDEX idx_orders_plan_id    ON orders(plan_id);
CREATE INDEX idx_orders_user_id    ON orders(user_id);
CREATE INDEX idx_orders_order_code ON orders(order_code);

-- Electronic invoices (migration 121 + 124)
CREATE TABLE einvoices (
  id               BIGSERIAL PRIMARY KEY,
  order_id         INTEGER      NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  ma_tra_cuu       VARCHAR(100) NOT NULL,
  mtchieu          VARCHAR(20)  NOT NULL,
  khmshdon         VARCHAR(20),
  khhdon           VARCHAR(20),
  ma_so_hdon       TEXT,
  so_hdon          VARCHAR(64),
  status           VARCHAR(32)  NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'processing', 'issued', 'failed', 'cqt_ok', 'cqt_rejected')),
  cqt_code         VARCHAR(64),
  error_code       VARCHAR(64),
  error_message    TEXT,
  pdf_url          TEXT,
  request_payload  JSONB,
  response_payload JSONB,
  issued_at        TIMESTAMPTZ,
  processing_started_at TIMESTAMPTZ,
  attempt_count    INTEGER NOT NULL DEFAULT 0,
  next_attempt_at  TIMESTAMPTZ,
  email_status     VARCHAR(24)
    CHECK (
      email_status IS NULL
      OR email_status IN ('pending', 'sending', 'sent', 'failed', 'skipped')
    ),
  email_attempt_count INTEGER NOT NULL DEFAULT 0,
  email_last_attempt_at TIMESTAMPTZ,
  email_next_attempt_at TIMESTAMPTZ,
  email_sent_at    TIMESTAMPTZ,
  email_last_error TEXT,
  created_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  CONSTRAINT einvoices_order_id_key UNIQUE (order_id),
  CONSTRAINT einvoices_ma_tra_cuu_key UNIQUE (ma_tra_cuu)
);

CREATE INDEX idx_einvoices_status_retry
  ON einvoices (status, error_code, updated_at);

CREATE INDEX idx_einvoices_worker_claim
  ON einvoices (status, next_attempt_at, updated_at);

CREATE INDEX idx_einvoices_email_worker
  ON einvoices (email_status, email_next_attempt_at, email_last_attempt_at);

-- Scheduled plan changes (migration 149)
CREATE TABLE scheduled_plan_changes (
  id            BIGSERIAL PRIMARY KEY,
  user_id       BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_id       BIGINT NOT NULL REFERENCES plans(id) ON DELETE RESTRICT,
  billing_period VARCHAR(10) NOT NULL CHECK (billing_period IN ('monthly','yearly')),
  order_id      BIGINT REFERENCES orders(id) ON DELETE SET NULL,
  amount_paid   BIGINT NOT NULL DEFAULT 0,
  status        VARCHAR(20) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','activated','superseded')),
  activate_after TIMESTAMPTZ NOT NULL,
  activated_at  TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX uq_scheduled_plan_change_pending
  ON scheduled_plan_changes (user_id) WHERE status = 'pending';

-- ─── Top-up pricing & grants (migration 099) ───────────────────────────
CREATE TABLE topup_pricing (
  id           BIGSERIAL PRIMARY KEY,
  item_key     VARCHAR(50) UNIQUE NOT NULL,
  unit_price   BIGINT  NOT NULL DEFAULT 0,
  min_qty      INTEGER NOT NULL DEFAULT 0,
  step_qty     INTEGER NOT NULL DEFAULT 1,
  max_qty      INTEGER,
  is_active    BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order   INTEGER NOT NULL DEFAULT 0,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT topup_pricing_unit_price_nonneg CHECK (unit_price >= 0),
  CONSTRAINT topup_pricing_min_qty_nonneg CHECK (min_qty >= 0),
  CONSTRAINT topup_pricing_step_qty_positive CHECK (step_qty > 0)
);

INSERT INTO topup_pricing (item_key, unit_price, min_qty, step_qty, max_qty, is_active, sort_order)
VALUES
  ('zalo_messages', 100, 50, 50, NULL, TRUE, 10),
  ('emails', 20, 250, 250, 50000, TRUE, 20),
  ('ai_credits', 200, 25, 25, 5000, TRUE, 30),
  -- Món cấu trúc (migration 109). employees tắt từ migration 112 — giữ dòng
  -- nhưng is_active = FALSE để test "không bán nhân viên" vẫn có gì để kiểm.
  ('zalo_accounts',  50000, 1, 1, 50,  TRUE,  40),
  ('email_accounts', 50000, 1, 1, 50,  TRUE,  50),
  ('landing_pages',  30000, 1, 1, 200, TRUE,  60),
  ('chatbots',      100000, 1, 1, 100, TRUE,  70),
  ('employees',      50000, 1, 1, 100, FALSE, 80),
  ('storage_gb',     25000, 5, 5, 200, TRUE,  90),
  -- Migration 269 (P6): slot TK Telegram/WhatsApp — gia mac dinh = gia slot Zalo (50000).
  ('telegram_accounts', 50000, 1, 1, 50, TRUE, 41),
  ('whatsapp_accounts', 50000, 1, 1, 50, TRUE, 42),
  -- Migration 271 (P10): mon tieu hao tin Telegram/WhatsApp — gia = gia zalo_messages (100d/tin, min/buoc 50).
  ('telegram_messages', 100, 50, 50, NULL, TRUE, 11),
  ('whatsapp_messages', 100, 50, 50, NULL, TRUE, 12);

CREATE TABLE topup_grants (
  id         BIGSERIAL PRIMARY KEY,
  user_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item_key   VARCHAR(50) NOT NULL,
  qty        INTEGER NOT NULL CHECK (qty > 0),
  order_id   BIGINT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  cycle_end  TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT topup_grants_order_item_unique UNIQUE (order_id, item_key)
);

CREATE INDEX idx_topup_grants_user_item_cycle
  ON topup_grants (user_id, item_key, cycle_end);

-- ─── Vouchers (migration 036) ──────────────────────────────────────────
CREATE TABLE vouchers (
  id                         BIGSERIAL PRIMARY KEY,
  code                       VARCHAR(64)  NOT NULL,
  name                       VARCHAR(160) NOT NULL,
  description                TEXT,
  discount_type              VARCHAR(20)  NOT NULL CHECK (discount_type IN ('percentage', 'fixed_amount')),
  discount_value             NUMERIC(12, 2) NOT NULL CHECK (discount_value >= 0),
  max_discount_amount        NUMERIC(12, 2),
  min_order_amount           NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (min_order_amount >= 0),
  applies_to_plan_codes      TEXT[],
  applies_to_billing_periods TEXT[],
  starts_at                  TIMESTAMPTZ,
  ends_at                    TIMESTAMPTZ,
  usage_limit                INTEGER CHECK (usage_limit IS NULL OR usage_limit >= 0),
  usage_limit_per_user       INTEGER CHECK (usage_limit_per_user IS NULL OR usage_limit_per_user >= 0),
  used_count                 INTEGER NOT NULL DEFAULT 0 CHECK (used_count >= 0),
  auto_apply                 BOOLEAN NOT NULL DEFAULT FALSE,
  offer_mode                 VARCHAR(24) NOT NULL DEFAULT 'public_code'
    CHECK (offer_mode IN ('public_code', 'private_code', 'automatic')),
  stackable                  BOOLEAN NOT NULL DEFAULT FALSE,
  is_active                  BOOLEAN NOT NULL DEFAULT TRUE,
  created_at                 TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                 TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_vouchers_offer_mode_eligibility
  ON vouchers (offer_mode, is_active, starts_at, ends_at);

CREATE UNIQUE INDEX vouchers_code_active_uniq ON vouchers (code) WHERE is_active = TRUE;

CREATE INDEX idx_orders_voucher_pending
  ON orders (voucher_id, status, created_at)
  WHERE voucher_id IS NOT NULL;

ALTER TABLE orders
  ADD CONSTRAINT orders_voucher_fk FOREIGN KEY (voucher_id) REFERENCES vouchers(id) ON DELETE SET NULL;

CREATE TABLE voucher_redemptions (
  id              BIGSERIAL PRIMARY KEY,
  voucher_id      BIGINT NOT NULL REFERENCES vouchers(id) ON DELETE CASCADE,
  order_id        BIGINT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  user_id         BIGINT REFERENCES users(id) ON DELETE SET NULL,
  user_email      VARCHAR(255),
  discount_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(order_id)
);

-- ─── Email module (settings + templates) ──────────────────────────────
-- Schema tối thiểu để test CRUD email-settings và email-templates.
-- Các cột tracking nâng cao (sent_count counters, daily/hourly) đủ để test
-- side-effect của incrementSentCount.

CREATE TABLE email_settings (
  id               BIGSERIAL PRIMARY KEY,
  id_user          BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name             VARCHAR(255) NOT NULL,
  email            VARCHAR(255) NOT NULL,
  reply_to         VARCHAR(255),
  smtp_host        VARCHAR(255),
  smtp_port        INTEGER,
  smtp_username    VARCHAR(255),
  smtp_password    TEXT,
  email_mode       TEXT         NOT NULL DEFAULT 'platform',
  platform_prefix  VARCHAR(50)  NOT NULL DEFAULT 'no-reply',
  use_tls          BOOLEAN      NOT NULL DEFAULT TRUE,
  daily_limit      INTEGER      NOT NULL DEFAULT 1000,
  hourly_limit     INTEGER      NOT NULL DEFAULT 100,
  daily_sent_count INTEGER      NOT NULL DEFAULT 0,
  total_sent_count INTEGER      NOT NULL DEFAULT 0,
  is_verified      BOOLEAN      NOT NULL DEFAULT FALSE,
  domain_verification_status VARCHAR(30) NOT NULL DEFAULT 'not_required',
  brand_domain     VARCHAR(255),
  domain_dns_records JSONB,
  domain_verified_at TIMESTAMPTZ,
  status           VARCHAR(20)  NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'inactive')),
  created_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_email_settings_user ON email_settings(id_user);
CREATE INDEX idx_email_settings_brand_domain
  ON email_settings(brand_domain)
  WHERE brand_domain IS NOT NULL;

CREATE TABLE email_templates (
  id            BIGSERIAL PRIMARY KEY,
  id_user       BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  template_name VARCHAR(255) NOT NULL,
  template_code VARCHAR(100),
  subject       TEXT,
  body_html     TEXT,
  body_text     TEXT,
  attachments   JSONB        NOT NULL DEFAULT '[]',
  variables     JSONB        NOT NULL DEFAULT '[]',
  category      VARCHAR(100),
  is_active     BOOLEAN      NOT NULL DEFAULT TRUE,
  usage_count   INTEGER      NOT NULL DEFAULT 0,
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_email_templates_user ON email_templates(id_user);

CREATE TABLE template_labels (
  id                 BIGSERIAL PRIMARY KEY,
  name               VARCHAR(100) NOT NULL,
  color              VARCHAR(20) NOT NULL DEFAULT '#6366f1',
  workspace_owner_id BIGINT REFERENCES users(id) ON DELETE CASCADE,
  created_by         BIGINT REFERENCES users(id) ON DELETE SET NULL,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT template_labels_name_workspace_owner_key UNIQUE (name, workspace_owner_id)
);
CREATE INDEX idx_template_labels_workspace_owner ON template_labels(workspace_owner_id);

-- ─── Campaigns module ─────────────────────────────────────────────────
-- Bảng tối thiểu để test CRUD campaign + publish/pause/duplicate + run
-- create-record. KHÔNG cover execute (cần BullMQ + email/zalo senders).

CREATE TABLE campaigns (
  id                    BIGSERIAL PRIMARY KEY,
  id_user               BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  workspace_owner_id    BIGINT       REFERENCES users(id) ON DELETE CASCADE,
  created_by            BIGINT       REFERENCES users(id) ON DELETE SET NULL,
  campaign_name         VARCHAR(255) NOT NULL,
  description           TEXT,
  -- Production: cột kiểu ENUM `campaign_type` ('email','zalo','mixed','zalo_group' + 'telegram','telegram_group' từ migration 260 + 'whatsapp' từ migration 262) — đo information_schema/pg_enum
  -- 28/09/2026. CHECK dưới đây giới hạn đúng tập đó. (PR-2 tách tầng kênh từng GỠ CHECK vì chỉ tìm trong
  -- pg_constraint — enum không nằm ở đó — làm bootstrap lỏng hơn prod; khôi phục 28/09.) Thêm loại chiến dịch
  -- mới phải `ALTER TYPE campaign_type ADD VALUE` trên prod VÀ sửa CHECK này.
  campaign_type         VARCHAR(30)  NOT NULL DEFAULT 'email'
    CHECK (campaign_type IN ('email', 'zalo', 'zalo_group', 'mixed', 'telegram', 'telegram_group', 'whatsapp')),
  status                VARCHAR(50)  NOT NULL DEFAULT 'draft',
  id_data_source        BIGINT,
  flow_json             JSONB,
  landing_page_url      TEXT,
  landing_page_form_id  BIGINT,
  start_date            TIMESTAMPTZ,
  end_date              TIMESTAMPTZ,
  timezone              VARCHAR(50)  NOT NULL DEFAULT 'Asia/Ho_Chi_Minh',
  total_customers       INTEGER      NOT NULL DEFAULT 0,
  total_sent            INTEGER      NOT NULL DEFAULT 0,
  total_delivered       INTEGER      NOT NULL DEFAULT 0,
  total_opened          INTEGER      NOT NULL DEFAULT 0,
  total_clicked         INTEGER      NOT NULL DEFAULT 0,
  total_converted       INTEGER      NOT NULL DEFAULT 0,
  total_revenue         BIGINT       NOT NULL DEFAULT 0,
  published_at          TIMESTAMPTZ,
  last_run_at           TIMESTAMPTZ,
  created_at            TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_campaigns_user ON campaigns(id_user);
CREATE INDEX idx_campaigns_workspace_owner ON campaigns(workspace_owner_id);
CREATE INDEX idx_campaigns_effective_workspace_owner ON campaigns((COALESCE(workspace_owner_id, id_user)));
CREATE INDEX idx_campaigns_created_by ON campaigns(created_by) WHERE created_by IS NOT NULL;
CREATE INDEX idx_campaigns_status ON campaigns(status);

CREATE TABLE campaign_nodes (
  id                BIGSERIAL PRIMARY KEY,
  id_campaign       BIGINT       NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  node_type         VARCHAR(50),
  node_subtype      VARCHAR(50),
  node_name         VARCHAR(255),
  node_description  TEXT,
  position_x        NUMERIC      DEFAULT 0,
  position_y        NUMERIC      DEFAULT 0,
  config            JSONB        NOT NULL DEFAULT '{}',
  execution_order   INTEGER      NOT NULL DEFAULT 1,
  is_active         BOOLEAN      NOT NULL DEFAULT TRUE,
  id_email_template BIGINT,
  id_zalo_template  BIGINT,
  created_at        TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_campaign_nodes_campaign ON campaign_nodes(id_campaign);

CREATE TABLE campaign_connections (
  id                BIGSERIAL PRIMARY KEY,
  id_campaign       BIGINT       NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  source_node_id    BIGINT       NOT NULL REFERENCES campaign_nodes(id) ON DELETE CASCADE,
  target_node_id    BIGINT       NOT NULL REFERENCES campaign_nodes(id) ON DELETE CASCADE,
  connection_type   VARCHAR(50)  NOT NULL DEFAULT 'default',
  connection_label  VARCHAR(255),
  condition_config  JSONB,
  created_at        TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_campaign_connections_campaign ON campaign_connections(id_campaign);

CREATE TABLE campaign_runs (
  id                BIGSERIAL PRIMARY KEY,
  id_campaign       BIGINT       NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  workspace_owner_id BIGINT      REFERENCES users(id) ON DELETE CASCADE,
  id_schedule       BIGINT,
  run_name          VARCHAR(255),
  run_type          VARCHAR(20)  NOT NULL DEFAULT 'manual'
    CHECK (run_type IN ('manual', 'scheduled')),
  status            VARCHAR(20)  NOT NULL DEFAULT 'running'
    CHECK (status IN ('running', 'completed', 'failed', 'stopped')),
  started_at        TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  completed_at      TIMESTAMPTZ,
  total_recipients  INTEGER      NOT NULL DEFAULT 0,
  successful_sends  INTEGER      NOT NULL DEFAULT 0,
  failed_sends      INTEGER      NOT NULL DEFAULT 0,
  skipped_sends     INTEGER      NOT NULL DEFAULT 0,
  error_message     TEXT,
  run_metadata      JSONB        NOT NULL DEFAULT '{}',
  triggered_by      BIGINT       REFERENCES users(id) ON DELETE SET NULL,
  created_at        TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_campaign_runs_campaign ON campaign_runs(id_campaign);
CREATE INDEX idx_campaign_runs_workspace_owner ON campaign_runs(workspace_owner_id);
CREATE INDEX idx_campaign_runs_status ON campaign_runs(status);
CREATE INDEX idx_campaign_runs_triggered_by ON campaign_runs (triggered_by) WHERE triggered_by IS NOT NULL;

-- Campaign executions — log từng node được engine xử lý cho mỗi customer/run.
-- Bảng tối thiểu để GET /api/campaign-runs/:id không 500 khi chưa có run nào.
CREATE TABLE campaign_executions (
  id                BIGSERIAL PRIMARY KEY,
  id_campaign       BIGINT       REFERENCES campaigns(id) ON DELETE CASCADE,
  id_run            BIGINT       REFERENCES campaign_runs(id) ON DELETE CASCADE,
  id_customer       BIGINT,
  status            VARCHAR(30),
  action_type       VARCHAR(50),
  path_taken        VARCHAR(50),
  execution_data    JSONB,
  error_message     TEXT,
  node_id           VARCHAR(100),
  node_name         VARCHAR(255),
  node_type         VARCHAR(50),
  node_subtype      VARCHAR(50),
  node_order        INTEGER,
  progress_current  INTEGER,
  progress_total    INTEGER,
  node_result_json  JSONB,
  created_at        TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_campaign_executions_run ON campaign_executions(id_run);

-- Campaign schedules (cron) — `id_schedule` trên campaign_runs trỏ về đây.
CREATE TABLE campaign_schedules (
  id              BIGSERIAL PRIMARY KEY,
  id_campaign     BIGINT       NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  workspace_owner_id BIGINT    REFERENCES users(id) ON DELETE CASCADE,
  created_by      BIGINT       REFERENCES users(id) ON DELETE SET NULL,
  schedule_name   VARCHAR(255) NOT NULL,
  schedule_type   VARCHAR(20)  NOT NULL
    CHECK (schedule_type IN ('once', 'daily', 'weekly', 'monthly', 'custom')),
  cron_expression VARCHAR(100) NOT NULL,
  enabled         BOOLEAN      NOT NULL DEFAULT TRUE,
  last_run_at     TIMESTAMPTZ,
  next_run_at     TIMESTAMPTZ,
  run_count       INTEGER      NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_campaign_schedules_campaign ON campaign_schedules(id_campaign);
CREATE INDEX idx_campaign_schedules_workspace_owner ON campaign_schedules(workspace_owner_id);
CREATE INDEX idx_campaign_schedules_created_by ON campaign_schedules(created_by) WHERE created_by IS NOT NULL;
-- Migration 231: mỗi (chiến dịch, kiểu lịch, cron) chỉ một lịch ĐANG BẬT (lịch tắt trùng vẫn được).
CREATE UNIQUE INDEX uq_campaign_schedules_enabled_dup
  ON campaign_schedules (id_campaign, schedule_type, cron_expression)
  WHERE enabled;

-- ─── Zalo module (settings + templates) ────────────────────────────────
-- Schema tối thiểu để CRUD zalo_settings (chỉ cột mà controller truy vấn)
-- và zalo_templates. cookie_text lưu plain text (production cũng plain —
-- không dùng AES như SMTP password).

CREATE TABLE zalo_settings (
  id                BIGSERIAL PRIMARY KEY,
  id_user           BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  display_name      VARCHAR(255) NOT NULL,
  zalo_user_id      VARCHAR(255),
  zalo_name         VARCHAR(255),
  zalo_phone        VARCHAR(50),
  login_method      VARCHAR(20)  NOT NULL DEFAULT 'qr',
  cookie_text       TEXT,
  status            VARCHAR(20)  NOT NULL DEFAULT 'disconnected',
  is_active         BOOLEAN      NOT NULL DEFAULT TRUE,
  is_default        BOOLEAN      NOT NULL DEFAULT FALSE,
  notes             TEXT,
  last_connected_at TIMESTAMPTZ,
  restore_fail_count INT NOT NULL DEFAULT 0,
  first_restore_fail_at TIMESTAMPTZ,
  last_restore_attempt_at TIMESTAMPTZ,
  phone_lookup_cooldown_until TIMESTAMPTZ,
  created_at        TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_zalo_settings_user ON zalo_settings(id_user);
CREATE INDEX idx_zalo_settings_phone_lookup_cooldown
  ON zalo_settings (phone_lookup_cooldown_until)
  WHERE phone_lookup_cooldown_until IS NOT NULL;

CREATE TABLE zalo_templates (
  id            BIGSERIAL PRIMARY KEY,
  id_user       BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  template_name VARCHAR(255) NOT NULL,
  template_code VARCHAR(100),
  subject       TEXT,
  body_html     TEXT,
  body_text     TEXT,
  attachments   JSONB        NOT NULL DEFAULT '[]',
  variables     JSONB        NOT NULL DEFAULT '[]',
  category      VARCHAR(100),
  is_active     BOOLEAN      NOT NULL DEFAULT TRUE,
  usage_count   INTEGER      NOT NULL DEFAULT 0,
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_zalo_templates_user ON zalo_templates(id_user);

-- ─── Contact submissions (migration 015) ──────────────────────────────
CREATE TABLE contact_submissions (
  id           BIGSERIAL PRIMARY KEY,
  name         VARCHAR(255) NOT NULL,
  email        VARCHAR(255) NOT NULL,
  phone        VARCHAR(50),
  company      VARCHAR(255),
  company_size VARCHAR(50),
  message      TEXT,
  status       VARCHAR(50) DEFAULT 'new'
    CHECK (status IN ('new', 'contacted', 'qualified', 'closed')),
  notes        TEXT,
  ip_address   VARCHAR(50),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_contact_submissions_email ON contact_submissions(email);

-- ─── Tracking short links ──────────────────────────────────────────────
-- Mã rút gọn `/t/:code` redirect 302 sang `destination_url`.
CREATE TABLE tracking_short_links (
  id              BIGSERIAL PRIMARY KEY,
  short_code      VARCHAR(32)  NOT NULL UNIQUE,
  destination_url TEXT         NOT NULL,
  channel         VARCHAR(50),
  tracking_token  VARCHAR(255),
  link_key        VARCHAR(255),
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_tracking_short_links_code ON tracking_short_links(short_code);

-- ─── Landing page leads ────────────────────────────────────────────────
-- Form lead landing public — không gắn với user (cấu trúc multi-tenant
-- shared trên trang public, không chia theo owner).
CREATE TABLE leads (
  id                  BIGSERIAL PRIMARY KEY,
  id_user             BIGINT,
  workspace_owner_id  BIGINT REFERENCES users(id) ON DELETE CASCADE,
  last_name           VARCHAR(255),
  first_name          VARCHAR(255),
  email               VARCHAR(255),
  phone               VARCHAR(50),
  occupation          VARCHAR(100),
  interest_area       VARCHAR(100),
  marketing_consent   BOOLEAN,
  unsubscribe_token   UUID         NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  consent_withdrawn_at TIMESTAMPTZ,
  landing_page_slug   VARCHAR(100),
  utm_source          VARCHAR(255),
  utm_medium          VARCHAR(255),
  utm_campaign        VARCHAR(255),
  utm_content         VARCHAR(255),
  utm_term            VARCHAR(255),
  custom_fields       JSONB        NOT NULL DEFAULT '{}'::jsonb,
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  CONSTRAINT leads_custom_fields_object_check CHECK (jsonb_typeof(custom_fields) = 'object')
);
CREATE INDEX idx_leads_slug ON leads(landing_page_slug);
CREATE INDEX idx_leads_email ON leads(email);
CREATE INDEX idx_leads_user ON leads(id_user);
CREATE INDEX idx_leads_workspace_owner ON leads(workspace_owner_id);
CREATE INDEX idx_leads_effective_workspace_owner ON leads((COALESCE(workspace_owner_id, id_user)));
CREATE INDEX idx_leads_created_at ON leads(created_at DESC);
-- Mirror migration 301 (PR-7b): chốt đồng ý (PR-2) tra leads theo 9 số cuối SĐT. Biểu thức khớp từng chữ với CONSENT_LEAD_PHONE_MATCH_SQL.
CREATE INDEX IF NOT EXISTS idx_leads_phone_key ON leads ((RIGHT(regexp_replace(phone, '[^0-9]', '', 'g'), 9)));

-- Landing page events — view/click/submit tracking cho landing page.
-- LeadService.createPublicLead ghi 1 event 'submit' nếu có slug.
CREATE TABLE landing_page_events (
  id                BIGSERIAL PRIMARY KEY,
  id_user           BIGINT,
  event_type        VARCHAR(20)  NOT NULL,
  landing_page_slug VARCHAR(100),
  target_url        TEXT,
  utm_source        VARCHAR(255),
  utm_medium        VARCHAR(255),
  utm_campaign      VARCHAR(255),
  utm_content       VARCHAR(255),
  utm_term          VARCHAR(255),
  visitor_id        VARCHAR(64),
  referrer          VARCHAR(2000),
  user_agent        TEXT,
  created_at        TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_landing_page_events_slug ON landing_page_events(landing_page_slug);
CREATE INDEX idx_landing_page_events_user ON landing_page_events(id_user);

-- ─── Customers (Batch B) ──────────────────────────────────────────────
-- Bảng khách hàng end-user (target list cho campaign). Multi-tenant theo id_user.
CREATE TABLE customers (
  id                      BIGSERIAL PRIMARY KEY,
  id_user                 BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  workspace_owner_id      BIGINT       REFERENCES users(id) ON DELETE CASCADE,
  created_by              BIGINT       REFERENCES users(id) ON DELETE SET NULL,
  email                   VARCHAR(255),
  phone                   VARCHAR(50),
  zalo_id                 VARCHAR(255),
  zalo_phone              VARCHAR(50),
  facebook_id             VARCHAR(255),
  full_name               VARCHAR(255),
  gender                  VARCHAR(10),
  customer_source         VARCHAR(50),
  consent_source          VARCHAR(30),
  source_landing_page     VARCHAR(255),
  source_form_id          VARCHAR(255),
  utm_source              VARCHAR(255),
  utm_medium              VARCHAR(255),
  utm_campaign            VARCHAR(255),
  has_purchased           BOOLEAN      NOT NULL DEFAULT FALSE,
  total_orders            INTEGER      NOT NULL DEFAULT 0,
  total_spent             BIGINT       NOT NULL DEFAULT 0,
  last_order_at           TIMESTAMPTZ,
  email_subscribed        BOOLEAN      NOT NULL DEFAULT TRUE,
  email_unsubscribed_at   TIMESTAMPTZ,
  email_hard_bounced      BOOLEAN      NOT NULL DEFAULT FALSE,
  -- PR-T3 (PLAN_EMAIL_SENT_AT_GIO_UTC_2026-09-27) — khớp production: TIMESTAMP không múi giờ
  -- (đo 28/09: 74.697/74.699 dòng lệch 7h so MAX(email_messages.created_at) trước khi sửa Việc 1+backfill).
  last_email_sent_at      TIMESTAMP,
  last_email_opened_at    TIMESTAMPTZ,
  last_zalo_sent_at       TIMESTAMPTZ,
  last_zalo_read_at       TIMESTAMPTZ,
  zalo_in_group           BOOLEAN,
  id_zalo_group           BIGINT,
  zalo_group_joined_at    TIMESTAMPTZ,
  zalo_is_friend          BOOLEAN,
  zalo_friend_added_at    TIMESTAMPTZ,
  notes                   TEXT,
  custom_fields           JSONB,
  created_at              TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at              TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_customers_user  ON customers(id_user);
CREATE INDEX idx_customers_workspace_owner ON customers(workspace_owner_id);
CREATE INDEX idx_customers_effective_workspace_owner ON customers((COALESCE(workspace_owner_id, id_user)));
CREATE INDEX idx_customers_created_by ON customers(created_by) WHERE created_by IS NOT NULL;
CREATE INDEX idx_customers_email ON customers(email);
CREATE INDEX idx_customers_phone ON customers(phone);
CREATE INDEX idx_customers_consent_source ON customers(consent_source);
-- Mirror migration 296 (PR-C2): danh sách khách + khớp trùng liên hệ.
CREATE INDEX idx_customers_ws_created ON customers ((COALESCE(workspace_owner_id, id_user)), created_at DESC, id DESC);
CREATE INDEX idx_customers_ws_email_key ON customers ((COALESCE(workspace_owner_id, id_user)), (LOWER(email)));
CREATE INDEX idx_customers_ws_phone_key ON customers ((COALESCE(workspace_owner_id, id_user)), (RIGHT(regexp_replace(phone, '[^0-9]', '', 'g'), 9)));

-- ─── Tag khách hàng (migration 304, PLAN_TAG_KHACH_HANG PR-T1) ─────────
CREATE TABLE customer_tags (
  id                 BIGSERIAL PRIMARY KEY,
  workspace_owner_id BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name               VARCHAR(60)  NOT NULL,
  color              VARCHAR(16),
  created_at         TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX uq_customer_tags_ws_lower_name ON customer_tags (workspace_owner_id, (LOWER(name)));

CREATE TABLE customer_tag_assignments (
  customer_id BIGINT      NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  tag_id      BIGINT      NOT NULL REFERENCES customer_tags(id) ON DELETE CASCADE,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  assigned_by BIGINT      REFERENCES users(id) ON DELETE SET NULL,
  source      VARCHAR(20) NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'campaign')),
  campaign_id BIGINT,
  run_id      BIGINT,
  PRIMARY KEY (customer_id, tag_id)
);
CREATE INDEX idx_customer_tag_assignments_tag ON customer_tag_assignments (tag_id);

-- ─── Courses (WooCommerce sync) ────────────────────────────────────────
CREATE TABLE courses (
  id              BIGSERIAL PRIMARY KEY,
  id_user         BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  workspace_owner_id BIGINT    REFERENCES users(id) ON DELETE CASCADE,
  created_by      BIGINT       REFERENCES users(id) ON DELETE SET NULL,
  course_code     VARCHAR(100),
  course_name     VARCHAR(255),
  price           NUMERIC(15, 2),
  original_price  NUMERIC(15, 2),
  description     TEXT,
  category        VARCHAR(255),
  thumbnail_url   TEXT,
  status          VARCHAR(20)  NOT NULL DEFAULT 'publish',
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_courses_user       ON courses(id_user);
CREATE INDEX idx_courses_workspace_owner ON courses(workspace_owner_id);
CREATE INDEX idx_courses_effective_workspace_owner ON courses((COALESCE(workspace_owner_id, id_user)));
CREATE INDEX idx_courses_created_by ON courses(created_by) WHERE created_by IS NOT NULL;
CREATE INDEX idx_courses_code       ON courses(course_code);
CREATE UNIQUE INDEX idx_courses_unique_workspace_code ON courses((COALESCE(workspace_owner_id, id_user)), course_code) WHERE course_code IS NOT NULL;

-- ─── Course relations ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS course_relations (
  id                BIGSERIAL PRIMARY KEY,
  id_course         BIGINT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  id_related_course BIGINT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  relation_type     VARCHAR(50) DEFAULT 'related',
  priority          INTEGER DEFAULT 1,
  created_at        TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT chk_no_self_relation CHECK (id_course <> id_related_course)
);
CREATE INDEX IF NOT EXISTS idx_course_relations_course ON course_relations(id_course);
CREATE INDEX IF NOT EXISTS idx_course_relations_related ON course_relations(id_related_course);

-- ─── Products (user-managed) ─────────────────────────────────────────
CREATE TABLE products (
  id              SERIAL PRIMARY KEY,
  id_user         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  workspace_owner_id BIGINT REFERENCES users(id) ON DELETE CASCADE,
  created_by      BIGINT REFERENCES users(id) ON DELETE SET NULL,
  product_code    VARCHAR(100),
  product_name    VARCHAR(255) NOT NULL,
  price           VARCHAR(100),
  original_price  VARCHAR(100),
  description     TEXT,
  usp             TEXT,
  category        VARCHAR(255),
  thumbnail_url   TEXT,
  product_url     TEXT,
  target_audience TEXT,
  status          VARCHAR(50) DEFAULT 'active',
  kind            VARCHAR(20) NOT NULL DEFAULT 'sale' CONSTRAINT products_kind_check CHECK (kind IN ('sale', 'event')),
  price_amount    BIGINT CONSTRAINT products_price_amount_check CHECK (price_amount IS NULL OR price_amount >= 0),
  created_at      TIMESTAMPTZ DEFAULT NOW(),
  updated_at      TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX idx_products_id_user ON products(id_user);
CREATE INDEX idx_products_workspace_owner ON products(workspace_owner_id);
CREATE INDEX idx_products_effective_workspace_owner ON products((COALESCE(workspace_owner_id, id_user)));
CREATE INDEX idx_products_created_by ON products(created_by) WHERE created_by IS NOT NULL;

-- ─── Email messages — outbound emails (tracking ready) ─────────────────
CREATE TABLE email_messages (
  id                      BIGSERIAL PRIMARY KEY,
  id_campaign             BIGINT       REFERENCES campaigns(id) ON DELETE SET NULL,
  id_run                  BIGINT       REFERENCES campaign_runs(id) ON DELETE SET NULL,
  id_customer             BIGINT       REFERENCES customers(id) ON DELETE SET NULL,
  id_email_template       BIGINT,
  id_email_setting        BIGINT,
  id_node                 BIGINT,
  message_id              VARCHAR(255),
  tracking_token          VARCHAR(255) UNIQUE,
  recipient_email         VARCHAR(255),
  recipient_name          VARCHAR(255),
  sender_email            VARCHAR(255),
  sender_name             VARCHAR(255),
  from_address            VARCHAR(255),
  reply_to                VARCHAR(255),
  brand_domain            VARCHAR(255),
  subject                 TEXT,
  body_html               TEXT,
  body_text               TEXT,
  email_step              INTEGER,
  sequence_message_order  INTEGER,
  status                  VARCHAR(30)  NOT NULL DEFAULT 'pending',
  open_count              INTEGER      NOT NULL DEFAULT 0,
  click_count             INTEGER      NOT NULL DEFAULT 0,
  first_opened_at         TIMESTAMP,
  last_opened_at          TIMESTAMP,
  first_clicked_at        TIMESTAMP,
  sent_at                 TIMESTAMP,
  delivered_at            TIMESTAMP,
  bounce_type             VARCHAR(10),
  bounce_code             VARCHAR(15),
  bounce_detected_via     VARCHAR(10),
  is_preview              BOOLEAN      NOT NULL DEFAULT FALSE,
  created_at              TIMESTAMP    NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_email_messages_customer ON email_messages(id_customer);
CREATE INDEX idx_email_messages_token    ON email_messages(tracking_token);
CREATE INDEX idx_email_messages_run      ON email_messages(id_run);
CREATE INDEX idx_email_messages_brand_domain
  ON email_messages(brand_domain)
  WHERE brand_domain IS NOT NULL;

-- ─── Zalo messages — outbound (group/person) ───────────────────────────
CREATE TABLE zalo_messages (
  id                  BIGSERIAL PRIMARY KEY,
  id_campaign         BIGINT       CONSTRAINT zalo_messages_campaign_fkey REFERENCES campaigns(id) ON DELETE SET NULL,
  id_run              BIGINT       REFERENCES campaign_runs(id) ON DELETE SET NULL,
  id_customer         BIGINT       REFERENCES customers(id) ON DELETE SET NULL,
  id_node             BIGINT,
  channel             VARCHAR(50),
  group_id            VARCHAR(100),
  tracking_token      VARCHAR(255) UNIQUE NOT NULL,
  tracking_metadata   JSONB,
  account_id          BIGINT,
  account_name        VARCHAR(255),
  click_count         INTEGER      NOT NULL DEFAULT 0,
  status              VARCHAR(30)  NOT NULL DEFAULT 'pending',
  sent_at             TIMESTAMP,
  first_clicked_at    TIMESTAMP,
  last_clicked_at     TIMESTAMP,
  message_text        TEXT,
  recipient_type      VARCHAR(30),
  recipient_value     VARCHAR(255),
  uid                 VARCHAR(255),
  tracking_base_url   VARCHAR(500),
  is_preview          BOOLEAN      NOT NULL DEFAULT FALSE,
  created_at          TIMESTAMP    NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMP    NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_zalo_messages_customer ON zalo_messages(id_customer);
CREATE INDEX idx_zalo_messages_token    ON zalo_messages(tracking_token);
CREATE INDEX idx_zalo_messages_account_created
  ON zalo_messages (account_id, created_at DESC)
  WHERE account_id IS NOT NULL;

-- ─── Campaign channel messages (migration 255, PR-2 tách tầng kênh gửi) ─
-- Log tin nhắn dùng chung cho kênh "adapter" (Telegram/WhatsApp từ PR-6+) — KHÔNG tái dùng
-- zalo_messages/email_messages cho kênh mới (mọi phép đếm quota Zalo không lọc channel).
CREATE TABLE campaign_channel_messages (
  id                    BIGSERIAL     PRIMARY KEY,
  id_campaign           BIGINT        REFERENCES campaigns(id) ON DELETE SET NULL,
  id_run                BIGINT        REFERENCES campaign_runs(id) ON DELETE SET NULL,
  id_node               BIGINT        REFERENCES campaign_nodes(id) ON DELETE SET NULL,
  channel               VARCHAR(30)   NOT NULL,
  account_key           TEXT,
  recipient_key         TEXT          NOT NULL,
  recipient_display     TEXT,
  step_index            INT           NOT NULL DEFAULT 1,
  status                VARCHAR(20)   NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'sent', 'failed')),
  error_category        VARCHAR(40),
  error_message         TEXT,
  provider_message_id   TEXT,
  is_preview            BOOLEAN       NOT NULL DEFAULT FALSE,
  quota_reservation_id  BIGINT,
  workspace_owner_id    BIGINT        REFERENCES users(id) ON DELETE SET NULL,
  actor_user_id         BIGINT        REFERENCES users(id) ON DELETE SET NULL,
  sent_at               TIMESTAMPTZ,
  created_at            TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ   NOT NULL DEFAULT now()
);
CREATE INDEX idx_campaign_channel_messages_run_channel
  ON campaign_channel_messages (id_run, channel);
CREATE INDEX idx_campaign_channel_messages_node_dedupe
  ON campaign_channel_messages (id_node, channel, recipient_key, step_index, created_at)
  WHERE status = 'sent';
CREATE INDEX idx_campaign_channel_messages_workspace_owner
  ON campaign_channel_messages (workspace_owner_id, channel, sent_at);
CREATE INDEX idx_campaign_channel_messages_account
  ON campaign_channel_messages (account_key, channel, sent_at);

-- ─── Campaign-customer pivot ───────────────────────────────────────────
-- Theo dõi tham gia + counters tương tác per (campaign, customer).
CREATE TABLE campaign_customers (
  id_campaign                 BIGINT       NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  id_customer                 BIGINT       NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  uknow_status                VARCHAR(30),
  has_opened                  BOOLEAN      NOT NULL DEFAULT FALSE,
  has_clicked                 BOOLEAN      NOT NULL DEFAULT FALSE,
  email_received_count        INTEGER      NOT NULL DEFAULT 0,
  email_opened_count          INTEGER      NOT NULL DEFAULT 0,
  email_clicked_count         INTEGER      NOT NULL DEFAULT 0,
  -- PR-T3 (PLAN_EMAIL_SENT_AT_GIO_UTC_2026-09-27) — 4 cột dưới đây khớp production: TIMESTAMP không
  -- múi giờ (đo 28/09: 102.662/102.662 last_email_sent_at, 102.659/102.662 first_email_sent_at lệch
  -- 7h; last_activity_at TRỘN — gửi ghi UTC qua ESR upsertCampaignCustomer, mở/nhấp ghi VN qua
  -- customerEmailTracking.repository.js). first/last_email_opened_at + first/last_email_clicked_at
  -- KHÔNG đổi — chỉ ghi qua đường mở/nhấp (VN), chưa từng lệch.
  joined_at                   TIMESTAMP,
  first_email_sent_at         TIMESTAMP,
  last_email_sent_at          TIMESTAMP,
  first_email_opened_at       TIMESTAMPTZ,
  last_email_opened_at        TIMESTAMPTZ,
  first_email_clicked_at      TIMESTAMPTZ,
  last_email_clicked_at       TIMESTAMPTZ,
  last_activity_at            TIMESTAMP,
  created_at                  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at                  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_campaign_customer UNIQUE (id_campaign, id_customer)
);
CREATE INDEX idx_campaign_customers_customer ON campaign_customers(id_customer);
CREATE INDEX idx_campaign_customers_campaign ON campaign_customers(id_campaign);

-- ─── Campaign participation (1-1 record per campaign+customer) ─────────
CREATE TABLE campaign_participations (
  id_customer   BIGINT       NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  id_campaign   BIGINT       NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  id_run        BIGINT       REFERENCES campaign_runs(id) ON DELETE SET NULL,
  joined_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_campaign_participation UNIQUE (id_customer, id_campaign)
);
CREATE INDEX idx_campaign_participations_customer ON campaign_participations(id_customer);
CREATE INDEX idx_campaign_participations_campaign ON campaign_participations(id_campaign);

-- ─── Customer purchases (order from WooCommerce or campaign-attributed) ─
CREATE TABLE customer_purchases (
  id                BIGSERIAL PRIMARY KEY,
  id_customer       BIGINT       NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  id_campaign       BIGINT       REFERENCES campaigns(id) ON DELETE SET NULL,
  id_run            BIGINT       REFERENCES campaign_runs(id) ON DELETE SET NULL,
  id_email_message  BIGINT       REFERENCES email_messages(id) ON DELETE SET NULL,
  id_zalo_message   BIGINT       REFERENCES zalo_messages(id) ON DELETE SET NULL,
  id_course         BIGINT       REFERENCES courses(id) ON DELETE SET NULL,
  order_id          VARCHAR(100),
  product_name      VARCHAR(500),
  product_type      VARCHAR(50),
  amount            BIGINT,
  currency          VARCHAR(10),
  payment_method    VARCHAR(100),
  purchase_date     TIMESTAMPTZ,
  created_at        TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_customer_purchases_customer ON customer_purchases(id_customer);
CREATE INDEX idx_customer_purchases_campaign ON customer_purchases(id_campaign);
CREATE INDEX idx_customer_purchases_order    ON customer_purchases(order_id);

-- ─── Customer journey — event log (open/click/purchase/etc.) ───────────
CREATE TABLE customer_journey (
  id                BIGSERIAL PRIMARY KEY,
  -- Khớp production (information_schema 27/09/2026: id_customer is_nullable=YES; 703 dòng NULL/30 ngày —
  -- gửi Zalo nhóm ghi journey không gắn khách, campaignRun.service.js logZaloSentJourneyEvent). NOT NULL
  -- cũ làm mọi tin nhóm gửi xong bị ghi đè status failed trong test (không có trên prod).
  id_customer       BIGINT       REFERENCES customers(id) ON DELETE CASCADE,
  id_campaign       BIGINT       REFERENCES campaigns(id) ON DELETE SET NULL,
  id_run            BIGINT       REFERENCES campaign_runs(id) ON DELETE SET NULL,
  id_node           BIGINT,
  id_email_message  BIGINT       REFERENCES email_messages(id) ON DELETE SET NULL,
  id_zalo_message   BIGINT       REFERENCES zalo_messages(id) ON DELETE SET NULL,
  event_type        VARCHAR(50)  NOT NULL,
  event_channel     VARCHAR(30),
  event_data        JSONB,
  ip_address        VARCHAR(45),
  user_agent        TEXT,
  device_type       VARCHAR(50),
  country           VARCHAR(50),
  city              VARCHAR(100),
  -- PR-T3 (PLAN_EMAIL_SENT_AT_GIO_UTC_2026-09-27) — khớp production: TIMESTAMP không múi giờ (đo
  -- 28/09: 3.771 dòng email_sent từ 07/09 lệch 7h so created_at). Giữ DEFAULT như prod.
  event_at          TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_at        TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_customer_journey_customer ON customer_journey(id_customer);
CREATE INDEX idx_customer_journey_campaign ON customer_journey(id_campaign);
CREATE INDEX idx_customer_journey_created_at ON customer_journey(created_at DESC);
CREATE INDEX idx_customer_journey_event_at ON customer_journey(event_at);

-- ─── Template files (attachments) ──────────────────────────────────────
CREATE TABLE template_files (
  id            BIGSERIAL PRIMARY KEY,
  storage_key   VARCHAR(500) NOT NULL UNIQUE,
  original_name VARCHAR(500),
  display_name  VARCHAR(500),
  mime_type     VARCHAR(200),
  file_size     BIGINT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_template_files_key ON template_files(storage_key);

-- ─── File access events (download tracking) ────────────────────────────
CREATE TABLE file_access_events (
  id           BIGSERIAL PRIMARY KEY,
  file_id      BIGINT,
  campaign_id  BIGINT,
  customer_id  BIGINT,
  email        VARCHAR(255),
  event_type   VARCHAR(30),
  ip_address   VARCHAR(45),
  user_agent   TEXT,
  occurred_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_file_access_events_file ON file_access_events(file_id);

-- ─── File download events ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS file_download_events (
  id          UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  file_id     UUID,
  campaign_id INTEGER REFERENCES campaigns(id) ON DELETE SET NULL,
  customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
  storage_key TEXT,
  email       TEXT,
  ip_address  VARCHAR(50),
  user_agent  TEXT,
  clicked_at  TIMESTAMPTZ DEFAULT NOW(),
  id_run      INTEGER REFERENCES campaign_runs(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_file_download_events_campaign ON file_download_events(campaign_id);
CREATE INDEX IF NOT EXISTS idx_file_download_events_customer ON file_download_events(customer_id);

-- ─── Usage tracking (migration 033) ───────────────────────────────────
CREATE TABLE usage_logs (
  id            BIGSERIAL PRIMARY KEY,
  id_user       BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  actor_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
  resource_type VARCHAR(50) NOT NULL,
  delta         INTEGER NOT NULL DEFAULT 1,
  period_start  TIMESTAMPTZ NOT NULL,
  period_end    TIMESTAMPTZ NOT NULL,
  metadata      JSONB DEFAULT '{}',
  created_at    TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX idx_usage_logs_user ON usage_logs(id_user);
CREATE INDEX idx_usage_logs_resource ON usage_logs(resource_type);
CREATE INDEX idx_usage_logs_period ON usage_logs(period_start, period_end);
CREATE INDEX idx_usage_logs_actor ON usage_logs (actor_user_id) WHERE actor_user_id IS NOT NULL;

-- ─── Dashboard insights (Gemini AI persistence) ───────────────────────
CREATE TABLE dashboard_insights (
  id                BIGSERIAL PRIMARY KEY,
  id_user           BIGINT      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  payload           JSONB       NOT NULL,
  filters_snapshot  JSONB,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_dashboard_insights_user ON dashboard_insights(id_user);

-- ─── Landing pages (CMS + dashboard stats source) ──────────────────────
CREATE TABLE landing_pages (
  id            BIGSERIAL PRIMARY KEY,
  id_user       BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  workspace_owner_id BIGINT REFERENCES users(id) ON DELETE CASCADE,
  created_by    BIGINT REFERENCES users(id) ON DELETE SET NULL,
  slug          VARCHAR(100) NOT NULL,
  title         VARCHAR(500),
  html_content  TEXT         NOT NULL DEFAULT '',
  is_published  BOOLEAN      NOT NULL DEFAULT FALSE,
  domain_type   VARCHAR(20)  NOT NULL DEFAULT 'system'
    CHECK (domain_type IN ('system', 'custom')),
  domain_subtype VARCHAR(20) DEFAULT NULL
    CHECK (domain_subtype IS NULL OR domain_subtype IN ('subdomain', 'apex')),
  custom_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_landing_pages_user ON landing_pages(id_user);
CREATE INDEX idx_landing_pages_workspace_owner ON landing_pages(workspace_owner_id);
CREATE INDEX idx_landing_pages_effective_workspace_owner ON landing_pages((COALESCE(workspace_owner_id, id_user)));
CREATE INDEX idx_landing_pages_created_by ON landing_pages(created_by) WHERE created_by IS NOT NULL;
CREATE INDEX idx_landing_pages_slug ON landing_pages(slug);

CREATE TABLE landing_page_domains (
  id                 BIGSERIAL PRIMARY KEY,
  landing_page_id    BIGINT NOT NULL REFERENCES landing_pages(id) ON DELETE CASCADE,
  hostname           TEXT NOT NULL,
  is_apex_domain     BOOLEAN NOT NULL DEFAULT FALSE,
  verification_token TEXT NOT NULL,
  status             TEXT NOT NULL DEFAULT 'pending_verification',
  cf_managed         BOOLEAN NOT NULL DEFAULT FALSE,
  cf_zone_id         TEXT,
  cf_record_id       TEXT,
  cf_hostname_id     VARCHAR(100),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  verified_at        TIMESTAMPTZ,
  CONSTRAINT chk_landing_page_domains_status CHECK (status IN ('pending_verification', 'active', 'disabled'))
);
CREATE UNIQUE INDEX uq_landing_page_domains_landing_page_id ON landing_page_domains(landing_page_id);
CREATE UNIQUE INDEX uq_landing_page_domains_hostname_lower ON landing_page_domains(LOWER(hostname));

-- ─── Custom domains & SSL (migration 019) ──────────────────────────────
CREATE TABLE IF NOT EXISTS custom_domains (
  id                  SERIAL PRIMARY KEY,
  user_id             BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  landing_page_id     BIGINT REFERENCES landing_pages(id) ON DELETE SET NULL,
  domain              VARCHAR(255) NOT NULL,
  subdomain           VARCHAR(128),
  status              VARCHAR(30) DEFAULT 'pending',
  verification_status VARCHAR(20) DEFAULT 'pending',
  verification_token  VARCHAR(255),
  verification_method VARCHAR(20) DEFAULT 'txt',
  ssl_status          VARCHAR(20) DEFAULT 'pending',
  ssl_cert_arn        VARCHAR(255),
  ssl_expires_at      TIMESTAMPTZ,
  dns_config          JSONB DEFAULT '{}',
  cname_target        VARCHAR(255),
  is_primary          BOOLEAN DEFAULT true,
  is_verified         BOOLEAN DEFAULT false,
  is_active           BOOLEAN DEFAULT true,
  error_message       TEXT,
  last_checked_at     TIMESTAMPTZ,
  verified_at         TIMESTAMPTZ,
  created_at          TIMESTAMPTZ DEFAULT NOW(),
  updated_at          TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT unique_user_domain UNIQUE (user_id, domain)
);
CREATE INDEX IF NOT EXISTS idx_custom_domains_user ON custom_domains(user_id);
CREATE INDEX IF NOT EXISTS idx_custom_domains_domain ON custom_domains(domain);
CREATE INDEX IF NOT EXISTS idx_custom_domains_status ON custom_domains(status);
CREATE INDEX IF NOT EXISTS idx_custom_domains_landing_page ON custom_domains(landing_page_id);

CREATE TABLE IF NOT EXISTS custom_domain_verifications (
  id                 SERIAL PRIMARY KEY,
  domain_id          BIGINT NOT NULL REFERENCES custom_domains(id) ON DELETE CASCADE,
  verification_type  VARCHAR(20) NOT NULL,
  verification_token VARCHAR(255),
  status             VARCHAR(20) NOT NULL,
  checked_at         TIMESTAMPTZ DEFAULT NOW(),
  response_data      JSONB
);
CREATE INDEX IF NOT EXISTS idx_domain_verifications_domain ON custom_domain_verifications(domain_id);

CREATE TABLE IF NOT EXISTS custom_domain_ssl (
  id                 SERIAL PRIMARY KEY,
  domain_id          BIGINT NOT NULL REFERENCES custom_domains(id) ON DELETE CASCADE,
  cert_arn           VARCHAR(255),
  cert_type          VARCHAR(20) DEFAULT 'letsencrypt',
  status             VARCHAR(20) DEFAULT 'pending',
  issued_at          TIMESTAMPTZ,
  expires_at         TIMESTAMPTZ,
  created_at         TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_domain_ssl_domain ON custom_domain_ssl(domain_id);

ALTER TABLE landing_pages ADD COLUMN IF NOT EXISTS custom_domain_id INTEGER REFERENCES custom_domains(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_landing_pages_custom_domain ON landing_pages(custom_domain_id);

-- ─── Landing page templates, overrides & sections (migration 018, 082, 084) ───
CREATE TABLE IF NOT EXISTS landing_page_templates (
  id             SERIAL PRIMARY KEY,
  name           VARCHAR(200) NOT NULL,
  category       VARCHAR(50) NOT NULL,
  thumbnail_url  TEXT,
  description    TEXT,
  html_structure TEXT NOT NULL,
  css_variables  JSONB DEFAULT '{}',
  default_config JSONB DEFAULT '{}',
  is_active      BOOLEAN DEFAULT true,
  created_at     TIMESTAMPTZ DEFAULT NOW(),
  updated_at     TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_lp_templates_category ON landing_page_templates(category);
CREATE INDEX IF NOT EXISTS idx_lp_templates_active ON landing_page_templates(is_active);

CREATE TABLE IF NOT EXISTS landing_page_overrides (
  id         SERIAL PRIMARY KEY,
  page       VARCHAR(50) NOT NULL CHECK (page IN ('hero', 'contact', 'pricing')),
  section    VARCHAR(100) NOT NULL,
  key        VARCHAR(100) NOT NULL,
  value_vi   TEXT,
  value_en   TEXT,
  extra_data JSONB,
  is_active  BOOLEAN DEFAULT true,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW(),
  UNIQUE(page, section, key)
);
CREATE INDEX IF NOT EXISTS idx_landing_overrides_page ON landing_page_overrides(page);
CREATE INDEX IF NOT EXISTS idx_landing_overrides_active ON landing_page_overrides(is_active);

CREATE TABLE IF NOT EXISTS landing_page_sections (
  id           SERIAL PRIMARY KEY,
  page         VARCHAR(50) NOT NULL,
  section      VARCHAR(50) NOT NULL,
  html_content TEXT,
  css_content  TEXT,
  config       JSONB DEFAULT '{}',
  is_active    BOOLEAN DEFAULT true,
  created_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(page, section)
);
CREATE INDEX IF NOT EXISTS idx_landing_sections_page ON landing_page_sections(page);
CREATE INDEX IF NOT EXISTS idx_landing_sections_page_section ON landing_page_sections(page, section);

-- ─── Landing featured courses (Batch C CMS) ────────────────────────────
CREATE TABLE landing_featured_courses (
  id            BIGSERIAL PRIMARY KEY,
  id_user       BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sort_order    INTEGER      NOT NULL DEFAULT 0,
  title_vi      VARCHAR(500) NOT NULL,
  title_en      VARCHAR(500) NOT NULL,
  tag_vi        VARCHAR(255) NOT NULL DEFAULT '',
  tag_en        VARCHAR(255) NOT NULL DEFAULT '',
  image_url     TEXT,
  link_url      TEXT         NOT NULL,
  is_active     BOOLEAN      NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_landing_featured_courses_user ON landing_featured_courses(id_user);

-- ─── Landing testimonials (Batch C CMS) ────────────────────────────────
CREATE TABLE landing_testimonials (
  id            BIGSERIAL PRIMARY KEY,
  id_user       BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sort_order    INTEGER      NOT NULL DEFAULT 0,
  quote_vi      TEXT         NOT NULL,
  quote_en      TEXT         NOT NULL,
  star_rating   SMALLINT     NOT NULL DEFAULT 5,
  name_vi       VARCHAR(255) NOT NULL,
  name_en       VARCHAR(255) NOT NULL,
  role_vi       VARCHAR(255) NOT NULL DEFAULT '',
  role_en       VARCHAR(255) NOT NULL DEFAULT '',
  location_vi   VARCHAR(255) NOT NULL DEFAULT '',
  location_en   VARCHAR(255) NOT NULL DEFAULT '',
  image_url     TEXT,
  is_active     BOOLEAN      NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_landing_testimonials_user ON landing_testimonials(id_user);

-- ─── Zalo accounts (minimal for delivery monitor tests) ────────────────
CREATE TABLE zalo_accounts (
  id         BIGSERIAL PRIMARY KEY,
  id_user    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  is_active  BOOLEAN NOT NULL DEFAULT TRUE,
  status     VARCHAR(20) NOT NULL DEFAULT 'disconnected',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_zalo_accounts_user ON zalo_accounts(id_user);

-- ─── Zalo unreachable phones (minimal for delivery monitor tests) ───────
CREATE TABLE zalo_unreachable_phones (
  id               BIGSERIAL PRIMARY KEY,
  id_user          BIGINT REFERENCES users(id) ON DELETE SET NULL,
  phone_normalized VARCHAR(20) NOT NULL,
  reason           TEXT,
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── Campaign run recipient steps (minimal for delivery monitor tests) ──
CREATE TABLE campaign_run_recipient_steps (
  id                 BIGSERIAL PRIMARY KEY,
  id_run             BIGINT REFERENCES campaign_runs(id) ON DELETE CASCADE,
  id_campaign        BIGINT REFERENCES campaigns(id) ON DELETE CASCADE,
  id_node            VARCHAR(100),
  channel            VARCHAR(50),
  recipient_key      TEXT,
  last_completed_step INTEGER NOT NULL DEFAULT 0,
  meta               JSONB NOT NULL DEFAULT '{}',
  is_fully_completed BOOLEAN NOT NULL DEFAULT FALSE,
  last_sent_at       TIMESTAMPTZ,
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_crrs_id_run ON campaign_run_recipient_steps(id_run);
CREATE UNIQUE INDEX uq_crrs_progress
  ON campaign_run_recipient_steps(id_run, id_node, channel, recipient_key);

-- ─── Audit logs ─────────────────────────────────────────────────────────
CREATE TABLE audit_logs (
  id          BIGSERIAL PRIMARY KEY,
  id_user     BIGINT REFERENCES users(id) ON DELETE SET NULL,
  owner_id    BIGINT REFERENCES users(id) ON DELETE SET NULL,
  category    VARCHAR(20) NOT NULL DEFAULT 'workspace',
  action      VARCHAR(100) NOT NULL,
  entity_type VARCHAR(50),
  entity_id   BIGINT,
  details     JSONB DEFAULT '{}',
  ip_address  VARCHAR(45),
  user_agent  TEXT,
  created_at  TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX idx_audit_logs_id_user    ON audit_logs(id_user);
CREATE INDEX idx_audit_logs_owner_id   ON audit_logs(owner_id);
CREATE INDEX idx_audit_logs_category   ON audit_logs(category);
CREATE INDEX idx_audit_logs_created_at ON audit_logs(created_at DESC);
CREATE INDEX idx_audit_logs_action     ON audit_logs(action);

-- ─── Web chat / custom chatbot ─────────────────────────────────────────
-- Cần cho test widget + hội thoại web chat. Phải khớp migration 031/041/095/098:
-- nếu lệch thì test xanh giả (đúng bài học lệch schema đã dính hai lần).

-- Chỉ dựng cột tối thiểu mà repository JOIN tới.
-- Di chuyển LÊN TRƯỚC zalo_personal_conversations (migration 168 thêm FK tới
-- custom_chatbots.id trong CREATE TABLE) — nếu để sau, Postgres báo
-- "relation custom_chatbots does not exist" khi bootstrap.sql chạy.
CREATE TABLE IF NOT EXISTS sub_assistants (
  id           BIGSERIAL PRIMARY KEY,
  id_user      BIGINT REFERENCES users(id) ON DELETE CASCADE,
  name         VARCHAR(255),
  description  TEXT,
  greeting_msg TEXT,
  avatar_url   TEXT,
  is_active    BOOLEAN DEFAULT true,
  settings     JSONB DEFAULT '{}',
  created_at   TIMESTAMPTZ DEFAULT NOW(),
  updated_at   TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS custom_chatbots (
  id                  BIGSERIAL PRIMARY KEY,
  id_user             BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name                VARCHAR(255) NOT NULL DEFAULT 'New Chatbot',
  description         TEXT DEFAULT '',
  system_instruction  TEXT DEFAULT '',
  greeting_msg        TEXT DEFAULT 'Xin chào! Tôi có thể giúp gì cho bạn?',
  avatar_url          TEXT DEFAULT NULL,
  is_active           BOOLEAN DEFAULT true,
  theme_color         VARCHAR(7) DEFAULT '#6366F1',
  position            VARCHAR(20) DEFAULT 'bottom-right',
  welcome_message     TEXT DEFAULT 'Xin chào! Tôi có thể giúp gì cho bạn?',
  primary_color       VARCHAR(7) DEFAULT '#6366F1',
  background_color    VARCHAR(7) DEFAULT '#FFFFFF',
  text_color          VARCHAR(7) DEFAULT '#1F2937',
  accent_color        VARCHAR(7) DEFAULT '#60A5FA',
  logo_url            TEXT DEFAULT NULL,
  show_avatar         BOOLEAN DEFAULT true,
  border_radius       INTEGER DEFAULT 16,
  chat_height         VARCHAR(10) DEFAULT '600px',
  suggested_questions TEXT[] DEFAULT '{}',
  widget_key          VARCHAR(100) UNIQUE DEFAULT NULL,
  temperature         DECIMAL(3,2) DEFAULT 0.7,
  max_tokens          INTEGER DEFAULT 2048,
  ai_model            VARCHAR(50) DEFAULT 'gemini-2.5-flash',
  allow_attachments   BOOLEAN NOT NULL DEFAULT FALSE,
  reply_limit_config  JSONB NOT NULL DEFAULT '{"version":1,"windows":{}}'::jsonb
    CHECK (jsonb_typeof(reply_limit_config) = 'object'),
  -- Migration 155: chatbot origin tracking (self_created, marketplace_purchased, shared)
  origin VARCHAR(50) DEFAULT 'self_created',
  -- Migration 222: nhãn kêu gọi mở chat trên widget web (script embed), mặc định TẮT
  launcher_label      VARCHAR(40) DEFAULT NULL,
  -- Migration 224: khung giờ chatbot được phép trả lời, mặc định NULL (24/7)
  active_hours        JSONB DEFAULT NULL
    CHECK (active_hours IS NULL OR jsonb_typeof(active_hours) = 'object'),
  -- Migration 261: cong tac bat/tat tra loi tung chatbot (KHONG phai is_active = xoa mem)
  replies_enabled     BOOLEAN NOT NULL DEFAULT true,
  -- Migration 264: tuy chinh Giao dien Widget chay that
  widget_auto_open    BOOLEAN NOT NULL DEFAULT false,
  embed_show_header   BOOLEAN NOT NULL DEFAULT true,
  embed_size          VARCHAR(10) NOT NULL DEFAULT 'medium'
    CHECK (embed_size IN ('small', 'medium', 'large')),
  -- Migration 284: id so chi chat cong khai duoc voi chatbot DA CO luc migrate (production backfill true);
  -- chatbot tao sau mac dinh false -> chi chat cong khai qua widget_key
  allow_public_numeric_id BOOLEAN NOT NULL DEFAULT false,
  created_at          TIMESTAMPTZ DEFAULT NOW(),
  updated_at          TIMESTAMPTZ DEFAULT NOW()
);

-- Migration 155: Index for filtering by origin
CREATE INDEX IF NOT EXISTS idx_custom_chatbots_origin ON custom_chatbots(origin) WHERE is_active = true;

-- Migration 155: Update existing chatbots to self_created
UPDATE custom_chatbots SET origin = 'self_created' WHERE origin IS NULL OR origin = '';

-- ─── Zalo personal unified inbox (migration 045) ───────────────────────
-- Khớp migration 045: is_group/group_id nằm trong visitor_info JSONB, không phải cột.
-- Migration 168: id_chatbot được gắn vào conversation để cô lập per-chatbot khi 1 zalo share nhiều chatbot.
CREATE TABLE IF NOT EXISTS zalo_personal_conversations (
  id               BIGSERIAL PRIMARY KEY,
  id_user          BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id_zalo_setting  BIGINT NOT NULL REFERENCES zalo_settings(id) ON DELETE CASCADE,
  id_chatbot       BIGINT REFERENCES custom_chatbots(id) ON DELETE SET NULL,
  external_id      VARCHAR(255) NOT NULL,
  visitor_name     VARCHAR(255),
  visitor_info     JSONB DEFAULT '{}',
  status           VARCHAR(20) DEFAULT 'active',
  session_reset_at TIMESTAMPTZ,
  ai_paused        BOOLEAN NOT NULL DEFAULT false,
  ai_paused_at     TIMESTAMPTZ,
  started_at       TIMESTAMPTZ DEFAULT NOW(),
  last_message_at  TIMESTAMPTZ DEFAULT NOW(),
  created_at       TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT uq_zalo_personal_conv UNIQUE (id_zalo_setting, external_id)
);

CREATE INDEX IF NOT EXISTS idx_zalo_personal_conv_chatbot
  ON zalo_personal_conversations (id_user, id_zalo_setting, id_chatbot)
  WHERE id_chatbot IS NOT NULL;

CREATE TABLE IF NOT EXISTS zalo_personal_messages (
  id               BIGSERIAL PRIMARY KEY,
  id_conversation  BIGINT NOT NULL REFERENCES zalo_personal_conversations(id) ON DELETE CASCADE,
  id_user          BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id_zalo_setting  BIGINT NOT NULL REFERENCES zalo_settings(id) ON DELETE CASCADE,
  role             VARCHAR(20) NOT NULL,
  content          TEXT NOT NULL,
  message_type     VARCHAR(20) DEFAULT 'text',
  external_id      VARCHAR(255),
  external_ts      TIMESTAMPTZ,
  attachments      JSONB DEFAULT '[]',
  metadata         JSONB DEFAULT '{}',
  is_read          BOOLEAN DEFAULT false,
  read_at          TIMESTAMPTZ,
  created_at       TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_zalo_personal_msg_quota_count
  ON zalo_personal_messages (id_user, created_at)
  WHERE role = 'agent' AND (metadata->>'source') = 'manual_inbox';
CREATE INDEX IF NOT EXISTS idx_zalo_personal_msg_user_created ON zalo_personal_messages (id_user, created_at);
-- Migration 282: index cho Hop thu (tin cuoi + dem chua doc).
CREATE INDEX IF NOT EXISTS idx_zalo_personal_msg_conv_created ON zalo_personal_messages (id_conversation, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_zalo_personal_msg_conv_unread ON zalo_personal_messages (id_conversation) WHERE role = 'visitor' AND is_read = false;
-- Migration 101: prevent duplicate inbound / sync rows (and bot echo after restart)
CREATE UNIQUE INDEX IF NOT EXISTS uniq_zalo_personal_msg_external
  ON zalo_personal_messages (id_zalo_setting, external_id)
  WHERE external_id IS NOT NULL;

-- ─── Zalo personal sender bindings ─────────────────────────────────────
CREATE TABLE IF NOT EXISTS zalo_personal_sender_bindings (
  id               BIGSERIAL PRIMARY KEY,
  id_user          BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id_campaign_run  BIGINT NOT NULL REFERENCES campaign_runs(id) ON DELETE CASCADE,
  phone_normalized VARCHAR(20) NOT NULL,
  id_zalo_account  BIGINT REFERENCES zalo_settings(id) ON DELETE CASCADE,
  error            TEXT,
  created_at       TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  updated_at       TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  CONSTRAINT chk_zalo_sender_binding_account_xor_error CHECK (
    ((id_zalo_account IS NOT NULL) AND (error IS NULL))
    OR ((id_zalo_account IS NULL) AND (error IS NOT NULL))
  ),
  CONSTRAINT uq_zalo_sender_binding_user_run_phone UNIQUE (id_user, id_campaign_run, phone_normalized)
);
CREATE INDEX IF NOT EXISTS idx_zalo_sender_bindings_user ON zalo_personal_sender_bindings(id_user);
CREATE INDEX IF NOT EXISTS idx_zalo_sender_bindings_account ON zalo_personal_sender_bindings(id_zalo_account);
CREATE INDEX IF NOT EXISTS idx_zalo_sender_bindings_campaign_run ON zalo_personal_sender_bindings(id_campaign_run);

-- ─── Chatbot settings (migration 031) ──────────────────────────────────
CREATE TABLE IF NOT EXISTS chatbot_settings (
  id               BIGSERIAL PRIMARY KEY,
  id_user          BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id_sub_assistant BIGINT REFERENCES sub_assistants(id) ON DELETE SET NULL,
  channel          VARCHAR(20) NOT NULL,
  is_enabled       BOOLEAN DEFAULT true,
  welcome_message  TEXT,
  ai_model         VARCHAR(50) DEFAULT 'gemini-2.5-flash',
  temperature      DECIMAL(3,2) DEFAULT 0.7,
  max_tokens       INTEGER DEFAULT 2048,
  response_style   VARCHAR(20) DEFAULT 'friendly',
  settings         JSONB DEFAULT '{}',
  created_at       TIMESTAMPTZ DEFAULT NOW(),
  updated_at       TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT uq_chatbot_user_channel UNIQUE (id_user, channel)
);

-- ─── Chatbot contact alerts (migration 219) ──────────────────────────────────
CREATE TABLE IF NOT EXISTS chatbot_contact_alerts (
  id                     BIGSERIAL PRIMARY KEY,
  id_user                BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  contact_type           VARCHAR(10) NOT NULL CHECK (contact_type IN ('phone', 'email')),
  contact_value          VARCHAR(255) NOT NULL,
  first_seen_at          TIMESTAMPTZ NOT NULL,
  last_seen_at           TIMESTAMPTZ NOT NULL,
  seen_count             INTEGER NOT NULL DEFAULT 1,
  last_source            VARCHAR(20) NOT NULL,
  last_conversation_id   BIGINT NOT NULL,
  last_message_id        BIGINT NOT NULL,
  last_excerpt           TEXT,
  pending_notify         BOOLEAN NOT NULL DEFAULT true,
  suppressed_reason      VARCHAR(30),
  last_notified_at       TIMESTAMPTZ,
  handled_at             TIMESTAMPTZ,
  handled_by             BIGINT REFERENCES users(id) ON DELETE SET NULL,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_chatbot_contact_alert UNIQUE (id_user, contact_type, contact_value)
);
CREATE INDEX IF NOT EXISTS idx_chatbot_contact_alerts_pending
  ON chatbot_contact_alerts (id_user) WHERE pending_notify = true;
CREATE INDEX IF NOT EXISTS idx_chatbot_contact_alerts_conv
  ON chatbot_contact_alerts (id_user, last_source, last_conversation_id);
CREATE INDEX IF NOT EXISTS idx_chatbot_contact_alerts_user_handled
  ON chatbot_contact_alerts (id_user, handled_at);

CREATE TABLE IF NOT EXISTS chatbot_contact_scan_cursors (
  source           VARCHAR(20) PRIMARY KEY,
  last_message_id  BIGINT NOT NULL DEFAULT 0,
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── Đếm lượt hỏi chatbot về sản phẩm (migration 281) ───────────────────
CREATE TABLE IF NOT EXISTS product_chat_mentions (
  id                 BIGSERIAL PRIMARY KEY,
  workspace_owner_id BIGINT      NOT NULL,
  product_id         INTEGER     NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  source             VARCHAR(20) NOT NULL,
  message_id         BIGINT      NOT NULL,
  conversation_key   TEXT        NOT NULL,
  created_at         TIMESTAMPTZ NOT NULL,
  CONSTRAINT uq_product_chat_mention UNIQUE (source, message_id, product_id)
);
CREATE INDEX IF NOT EXISTS idx_product_chat_mentions_ws_product_time
  ON product_chat_mentions (workspace_owner_id, product_id, created_at);

CREATE TABLE IF NOT EXISTS product_mention_scan_cursors (
  source           VARCHAR(20) PRIMARY KEY,
  last_message_id  BIGINT      NOT NULL DEFAULT 0,
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── Chatbot digest log (migration 221) ─────────────────────────────────
CREATE TABLE IF NOT EXISTS chatbot_digest_log (
  id            BIGSERIAL PRIMARY KEY,
  id_user       BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  period_key    VARCHAR(16) NOT NULL,
  period_start  TIMESTAMPTZ NOT NULL,
  period_end    TIMESTAMPTZ NOT NULL,
  stats         JSONB NOT NULL DEFAULT '{}',
  sent_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_chatbot_digest_user_period UNIQUE (id_user, period_key)
);
CREATE INDEX IF NOT EXISTS idx_chatbot_digest_log_user ON chatbot_digest_log(id_user);

-- ─── Channel connections (migration 031, 042, 231) ───────────────────
CREATE TABLE IF NOT EXISTS channel_connections (
  id                  BIGSERIAL PRIMARY KEY,
  id_user             BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  channel             VARCHAR(20) NOT NULL,
  display_name        VARCHAR(255),
  is_active           BOOLEAN DEFAULT true,
  credentials         JSONB DEFAULT '{}',
  webhook_url         TEXT,
  settings            JSONB DEFAULT '{}',
  webhook_token       VARCHAR(64) UNIQUE,
  external_channel_id VARCHAR(128),
  fb_user_id          TEXT,
  fb_page_id          TEXT,
  fb_page_name        TEXT,
  -- Migration 313: Ho tro nhieu Zalo OA tren cung mot workspace
  zalo_oa_id          VARCHAR(64),
  zalo_oa_name        VARCHAR(255),
  zalo_oa_avatar      TEXT,
  created_at          TIMESTAMPTZ DEFAULT NOW(),
  updated_at          TIMESTAMPTZ DEFAULT NOW(),
  -- Migration 231: widen UNIQUE to support multiple Facebook Pages per user.
  -- Rows for non-Facebook channels have NULL fb_page_id → no conflict.
  CONSTRAINT uq_channel_user_channel_fb_page UNIQUE (id_user, channel, fb_page_id)
);
CREATE INDEX IF NOT EXISTS idx_channel_conn_user ON channel_connections(id_user);
CREATE INDEX IF NOT EXISTS idx_channel_conn_channel ON channel_connections(channel);
CREATE INDEX IF NOT EXISTS idx_channel_connections_webhook_token ON channel_connections(webhook_token) WHERE webhook_token IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_channel_conn_fb_user ON channel_connections(fb_user_id) WHERE fb_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_channel_conn_fb_page ON channel_connections(fb_page_id) WHERE fb_page_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_channel_user_zalo_oa ON channel_connections (id_user, channel, zalo_oa_id) WHERE channel = 'zalo_oa';
CREATE INDEX IF NOT EXISTS idx_channel_conn_zalo_oa_id ON channel_connections (zalo_oa_id) WHERE zalo_oa_id IS NOT NULL;

-- ─── Facebook token tracking (migration 233) ─────────────────────────
-- Mirror của 233_facebook_token_tracking.sql: commit gốc (06209dca) thêm migration mà không đưa bảng
-- này vào đây, nên DB test thiếu bảng + trigger mà production sẽ có sau deploy.
CREATE TABLE IF NOT EXISTS facebook_token_tracking (
  id                    SERIAL PRIMARY KEY,
  channel_connection_id INTEGER NOT NULL REFERENCES channel_connections(id) ON DELETE CASCADE,
  token_created_at      TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  token_expires_at      TIMESTAMP WITH TIME ZONE,
  last_refreshed_at     TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  last_check_at         TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  is_valid              BOOLEAN DEFAULT true,
  error_message         TEXT,
  created_at            TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at            TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE (channel_connection_id)
);
CREATE INDEX IF NOT EXISTS idx_facebook_token_tracking_connection
  ON facebook_token_tracking(channel_connection_id);
CREATE INDEX IF NOT EXISTS idx_facebook_token_tracking_expiry
  ON facebook_token_tracking(token_expires_at)
  WHERE token_expires_at IS NOT NULL;

CREATE OR REPLACE FUNCTION update_facebook_token_tracking()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.credentials ? 'page_access_token' AND OLD.credentials->>'page_access_token' IS DISTINCT FROM NEW.credentials->>'page_access_token' THEN
    INSERT INTO facebook_token_tracking (channel_connection_id, token_created_at, token_expires_at, last_refreshed_at)
    VALUES (NEW.id, NOW(), NOW() + INTERVAL '55 days', NOW())
    ON CONFLICT (channel_connection_id)
    DO UPDATE SET
      token_created_at = NOW(),
      token_expires_at = NOW() + INTERVAL '55 days',
      last_refreshed_at = NOW(),
      updated_at = NOW();
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_facebook_token_tracking ON channel_connections;
CREATE TRIGGER trg_facebook_token_tracking
  AFTER UPDATE OF credentials ON channel_connections
  FOR EACH ROW
  WHEN (OLD.channel = 'facebook')
  EXECUTE FUNCTION update_facebook_token_tracking();

-- ─── Channel conversations & messages (migration 031, 032, 095) ────────
CREATE TABLE IF NOT EXISTS channel_conversations (
  id              BIGSERIAL PRIMARY KEY,
  id_user         BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id_channel      BIGINT NOT NULL REFERENCES channel_connections(id) ON DELETE CASCADE,
  channel         VARCHAR(20) DEFAULT NULL,
  external_id     VARCHAR(255),
  visitor_name    VARCHAR(255),
  visitor_info    JSONB DEFAULT '{}',
  status          VARCHAR(20) DEFAULT 'active',
  ai_paused       BOOLEAN NOT NULL DEFAULT false,
  ai_paused_at    TIMESTAMPTZ,
  started_at      TIMESTAMPTZ DEFAULT NOW(),
  last_message_at TIMESTAMPTZ DEFAULT NOW(),
  created_at      TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT uq_channel_external_id UNIQUE (id_channel, external_id)
);
CREATE INDEX IF NOT EXISTS idx_channel_conv_user ON channel_conversations(id_user);
CREATE INDEX IF NOT EXISTS idx_channel_conv_channel ON channel_conversations(id_channel);
CREATE INDEX IF NOT EXISTS idx_channel_conversations_status ON channel_conversations(status);
CREATE INDEX IF NOT EXISTS idx_channel_conversations_last_message ON channel_conversations(last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_channel_conv_user_status ON channel_conversations(id_user, status);

CREATE TABLE IF NOT EXISTS channel_messages (
  id              BIGSERIAL PRIMARY KEY,
  id_conversation BIGINT NOT NULL REFERENCES channel_conversations(id) ON DELETE CASCADE,
  id_user         BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id_channel      BIGINT NOT NULL REFERENCES channel_connections(id) ON DELETE CASCADE,
  role            VARCHAR(20) NOT NULL,
  content         TEXT NOT NULL,
  message_type    VARCHAR(20) DEFAULT 'text',
  external_id     VARCHAR(255),
  external_ts     TIMESTAMPTZ,
  attachments     JSONB DEFAULT '[]',
  metadata        JSONB DEFAULT '{}',
  raw_data        JSONB DEFAULT NULL,
  is_read         BOOLEAN DEFAULT false,
  read_at         TIMESTAMPTZ,
  created_at      TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_channel_messages_conv ON channel_messages(id_conversation);
CREATE INDEX IF NOT EXISTS idx_channel_messages_channel ON channel_messages(id_channel);

CREATE TABLE IF NOT EXISTS knowledge_bases (
  id               BIGSERIAL PRIMARY KEY,
  id_user          BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id_sub_assistant BIGINT REFERENCES sub_assistants(id) ON DELETE SET NULL,
  name             VARCHAR(255) NOT NULL,
  description      TEXT,
  is_active        BOOLEAN DEFAULT true,
  chunking_mode    VARCHAR(20) DEFAULT 'paragraph',
  chunk_size       INTEGER DEFAULT 500,
  settings         JSONB DEFAULT '{}',
  created_at       TIMESTAMPTZ DEFAULT NOW(),
  updated_at       TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS kb_documents (
  id              BIGSERIAL PRIMARY KEY,
  id_kb           BIGINT NOT NULL REFERENCES knowledge_bases(id) ON DELETE CASCADE,
  id_user         BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title           VARCHAR(500),
  source_type     VARCHAR(20) NOT NULL,
  source_url      TEXT,
  content_text    TEXT,
  file_name       VARCHAR(500),
  file_size       BIGINT,
  mime_type       VARCHAR(100),
  status          VARCHAR(20) DEFAULT 'pending',
  error_message   TEXT,
  chunk_count     INTEGER DEFAULT 0,
  extracted_chars BIGINT NOT NULL DEFAULT 0 CHECK (extracted_chars >= 0),
  metadata        JSONB DEFAULT '{}',
  created_at      TIMESTAMPTZ DEFAULT NOW(),
  updated_at      TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX idx_kb_documents_owner_usage
  ON kb_documents(id_user, status, extracted_chars);

CREATE TABLE IF NOT EXISTS kb_chunks (
  id          BIGSERIAL PRIMARY KEY,
  id_document BIGINT NOT NULL REFERENCES kb_documents(id) ON DELETE CASCADE,
  id_kb       BIGINT NOT NULL REFERENCES knowledge_bases(id) ON DELETE CASCADE,
  id_user     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  chunk_text  TEXT NOT NULL,
  embedding   JSONB,
  chunk_index INTEGER,
  metadata    JSONB DEFAULT '{}',
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS custom_chatbot_documents (
  id              BIGSERIAL PRIMARY KEY,
  chatbot_id      BIGINT NOT NULL REFERENCES custom_chatbots(id) ON DELETE CASCADE,
  owner_user_id   BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  source_type     VARCHAR(20) NOT NULL CHECK (source_type IN ('file', 'text', 'url')),
  source_key      VARCHAR(500) NOT NULL,
  title           VARCHAR(500),
  content_text    TEXT,
  status          VARCHAR(20) NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'processing', 'ready', 'error')),
  error_message   TEXT,
  extracted_chars BIGINT NOT NULL DEFAULT 0 CHECK (extracted_chars >= 0),
  chunk_count     INTEGER NOT NULL DEFAULT 0 CHECK (chunk_count >= 0),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (chatbot_id, source_key)
);
CREATE INDEX idx_custom_chatbot_documents_owner_usage
  ON custom_chatbot_documents(owner_user_id, status, extracted_chars);

CREATE TABLE IF NOT EXISTS custom_chatbot_chunks (
  id          BIGSERIAL PRIMARY KEY,
  document_id BIGINT REFERENCES custom_chatbot_documents(id) ON DELETE CASCADE,
  chatbot_id  BIGINT NOT NULL REFERENCES custom_chatbots(id) ON DELETE CASCADE,
  user_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  chunk_text  TEXT NOT NULL,
  embedding   JSONB,
  chunk_index INTEGER NOT NULL,
  source      VARCHAR(500),
  created_at  TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX idx_custom_chatbot_chunks_document
  ON custom_chatbot_chunks(document_id, chunk_index);

CREATE TABLE IF NOT EXISTS chatbot_studio_conversations (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  id_user         BIGINT REFERENCES users(id) ON DELETE CASCADE,
  id_chatbot      BIGINT NOT NULL REFERENCES custom_chatbots(id) ON DELETE CASCADE,
  session_id      VARCHAR(128) UNIQUE,
  title           VARCHAR(255),
  status          VARCHAR(32) DEFAULT 'active',
  message_count   INTEGER DEFAULT 0,
  last_message_at TIMESTAMPTZ,
  created_at      TIMESTAMPTZ DEFAULT NOW(),
  updated_at      TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_studio_conv_user
  ON chatbot_studio_conversations(id_user);
CREATE INDEX IF NOT EXISTS idx_studio_conv_chatbot
  ON chatbot_studio_conversations(id_chatbot);
CREATE INDEX IF NOT EXISTS idx_studio_conv_session
  ON chatbot_studio_conversations(session_id);
CREATE INDEX IF NOT EXISTS idx_studio_conv_status
  ON chatbot_studio_conversations(id_user, status);
CREATE INDEX IF NOT EXISTS idx_studio_conv_last_msg
  ON chatbot_studio_conversations(id_user, last_message_at DESC);

CREATE TABLE IF NOT EXISTS chatbot_studio_messages (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  id_conversation  UUID NOT NULL REFERENCES chatbot_studio_conversations(id) ON DELETE CASCADE,
  role             VARCHAR(32) NOT NULL,
  content          TEXT,
  message_type     VARCHAR(32) DEFAULT 'text',
  ai_model         VARCHAR(64),
  ai_tokens_used   INTEGER,
  ai_latency_ms    INTEGER,
  attachments      JSONB DEFAULT '[]',
  metadata         JSONB DEFAULT '{}',
  created_at       TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_studio_msg_conv
  ON chatbot_studio_messages(id_conversation);
CREATE INDEX IF NOT EXISTS idx_studio_msg_created
  ON chatbot_studio_messages(id_conversation, created_at DESC);

-- ─── Chatbot channel connections (migration 043 + 194) ─────────────
-- Migration 194 added 'whatsapp' to the channel_type CHECK and split the
-- single UNIQUE(id_chatbot, channel_type) into two partial UNIQUE
-- constraints so multiple WhatsApp accounts can coexist per chatbot while
-- legacy Zalo OA / Facebook rows remain single-row.
CREATE TABLE IF NOT EXISTS chatbot_channel_connections (
  id                  SERIAL PRIMARY KEY,
  id_chatbot          INTEGER NOT NULL REFERENCES custom_chatbots(id) ON DELETE CASCADE,
  channel_type        VARCHAR(32) NOT NULL,
  credentials         JSONB NOT NULL DEFAULT '{}',
  webhook_token       VARCHAR(64) UNIQUE NOT NULL,
  webhook_url         TEXT,
  display_name        VARCHAR(255),
  external_channel_id VARCHAR(128),
  is_active           BOOLEAN DEFAULT true,
  connected_at        TIMESTAMPTZ DEFAULT NOW(),
  last_activity_at    TIMESTAMPTZ,
  settings            JSONB DEFAULT '{}',
  -- WhatsApp Cloud API columns (migration 194). NULL for legacy rows.
  phone_number        VARCHAR(32),
  waba_id             VARCHAR(64),
  phone_number_id     VARCHAR(64),
  business_id         VARCHAR(64),
  app_id              VARCHAR(64),
  created_at          TIMESTAMPTZ DEFAULT NOW(),
  updated_at          TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT chatbot_channel_connections_channel_type_check
    CHECK (channel_type IN ('zalo_oa', 'facebook', 'whatsapp', 'whatsapp_baileys'))
);
-- Partial UNIQUE indexes (CREATE UNIQUE INDEX is the only form that supports
-- `WHERE` — PostgreSQL does NOT allow `ADD CONSTRAINT ... UNIQUE ... WHERE`).
-- Migration 313: tach rieng facebook va zalo_oa (zalo_oa ho tro multi-account theo external_channel_id)
CREATE UNIQUE INDEX IF NOT EXISTS uq_chatbot_channel_legacy_facebook
  ON chatbot_channel_connections(id_chatbot, channel_type)
  WHERE channel_type = 'facebook';
CREATE UNIQUE INDEX IF NOT EXISTS uq_chatbot_channel_zalo_oa
  ON chatbot_channel_connections(id_chatbot, channel_type, external_channel_id)
  WHERE channel_type = 'zalo_oa';
CREATE UNIQUE INDEX IF NOT EXISTS uq_chatbot_channel_whatsapp_idx
  ON chatbot_channel_connections(id_chatbot, channel_type, external_channel_id)
  WHERE channel_type IN ('whatsapp', 'whatsapp_baileys');
CREATE INDEX IF NOT EXISTS idx_chatbot_channels_chatbot ON chatbot_channel_connections(id_chatbot);
CREATE INDEX IF NOT EXISTS idx_chatbot_channels_token ON chatbot_channel_connections(webhook_token);
CREATE INDEX IF NOT EXISTS idx_chatbot_channels_type ON chatbot_channel_connections(channel_type);
CREATE INDEX IF NOT EXISTS idx_chatbot_channels_active ON chatbot_channel_connections(id_chatbot, channel_type, is_active) WHERE is_active = true;
CREATE INDEX IF NOT EXISTS idx_chatbot_channels_phone_id ON chatbot_channel_connections(phone_number_id) WHERE phone_number_id IS NOT NULL;

-- ─── Chatbot conversations & messages (migration 044) ──────────────────
CREATE TABLE IF NOT EXISTS chatbot_conversations (
  id              SERIAL PRIMARY KEY,
  id_chatbot      INTEGER NOT NULL REFERENCES custom_chatbots(id) ON DELETE CASCADE,
  id_channel      INTEGER REFERENCES chatbot_channel_connections(id) ON DELETE SET NULL,
  channel_type    VARCHAR(32) DEFAULT 'web',
  external_id     VARCHAR(128),
  source          VARCHAR(32),
  visitor_name    VARCHAR(255),
  visitor_info    JSONB DEFAULT '{}',
  status          VARCHAR(32) DEFAULT 'active',
  unread_count    INTEGER DEFAULT 0,
  last_message_at TIMESTAMPTZ,
  created_at      TIMESTAMPTZ DEFAULT NOW(),
  updated_at      TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(id_channel, external_id)
);
CREATE INDEX IF NOT EXISTS idx_chatbot_conv_chatbot ON chatbot_conversations(id_chatbot);
CREATE INDEX IF NOT EXISTS idx_chatbot_conv_channel ON chatbot_conversations(id_channel);
CREATE INDEX IF NOT EXISTS idx_chatbot_conv_external ON chatbot_conversations(external_id) WHERE external_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_chatbot_conv_status ON chatbot_conversations(id_chatbot, status);

CREATE TABLE IF NOT EXISTS chatbot_messages (
  id              SERIAL PRIMARY KEY,
  id_conversation INTEGER NOT NULL REFERENCES chatbot_conversations(id) ON DELETE CASCADE,
  role            VARCHAR(32) NOT NULL,
  content         TEXT,
  message_type    VARCHAR(32) DEFAULT 'text',
  external_id     VARCHAR(128),
  external_ts     TIMESTAMPTZ,
  attachments     JSONB DEFAULT '[]',
  metadata        JSONB DEFAULT '{}',
  ai_model        VARCHAR(64),
  ai_tokens_used  INTEGER,
  created_at      TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_chatbot_msg_conv ON chatbot_messages(id_conversation);
CREATE INDEX IF NOT EXISTS idx_chatbot_msg_created ON chatbot_messages(id_conversation, created_at DESC);

-- ─── Chatbot Zalo account settings (migration 052) ─────────────────────
CREATE TABLE IF NOT EXISTS chatbot_zalo_account_settings (
  id                 BIGSERIAL PRIMARY KEY,
  id_user            BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id_zalo_setting    BIGINT NOT NULL REFERENCES zalo_settings(id) ON DELETE CASCADE,
  is_enabled         BOOLEAN DEFAULT false,
  id_sub_assistant   BIGINT REFERENCES sub_assistants(id) ON DELETE SET NULL,
  welcome_message    TEXT,
  ai_model           VARCHAR(50) DEFAULT 'gemini-2.5-flash',
  temperature        DECIMAL(3,2) DEFAULT 0.7,
  max_tokens         INTEGER DEFAULT 2048,
  response_style     VARCHAR(20) DEFAULT 'friendly',
  system_instruction TEXT,
  settings           JSONB DEFAULT '{}',
  created_at         TIMESTAMPTZ DEFAULT NOW(),
  updated_at         TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT uq_chatbot_zalo_account UNIQUE (id_user, id_zalo_setting)
);
CREATE INDEX IF NOT EXISTS idx_chatbot_zalo_account_user ON chatbot_zalo_account_settings(id_user);
CREATE INDEX IF NOT EXISTS idx_chatbot_zalo_account_setting ON chatbot_zalo_account_settings(id_zalo_setting);

-- ─── Chatbot WhatsApp account settings (migration 194) ──────────────
-- Mirrors chatbot_zalo_account_settings but refs chatbot_channel_connections
-- (multi-account per chatbot) instead of zalo_settings. UNIQUE
-- (id_user, id_channel_connection, id_chatbot) lets the same WhatsApp account
-- be toggled independently for each chatbot.
CREATE TABLE IF NOT EXISTS chatbot_whatsapp_account_settings (
  id                    BIGSERIAL PRIMARY KEY,
  id_user               BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id_channel_connection INTEGER NOT NULL REFERENCES chatbot_channel_connections(id) ON DELETE CASCADE,
  id_chatbot            BIGINT REFERENCES custom_chatbots(id) ON DELETE CASCADE,
  is_enabled            BOOLEAN NOT NULL DEFAULT false,
  id_sub_assistant      BIGINT REFERENCES sub_assistants(id) ON DELETE SET NULL,
  welcome_message       TEXT,
  ai_model              VARCHAR(50) DEFAULT 'gemini-2.5-flash',
  temperature           DECIMAL(3,2) DEFAULT 0.7,
  max_tokens            INTEGER DEFAULT 2048,
  response_style        VARCHAR(20) DEFAULT 'friendly',
  system_instruction    TEXT,
  settings              JSONB NOT NULL DEFAULT '{}',
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_chatbot_whatsapp_account_chatbot
    UNIQUE (id_user, id_channel_connection, id_chatbot)
);
CREATE INDEX IF NOT EXISTS idx_chatbot_whatsapp_settings_user
  ON chatbot_whatsapp_account_settings(id_user);
CREATE INDEX IF NOT EXISTS idx_chatbot_whatsapp_settings_channel
  ON chatbot_whatsapp_account_settings(id_channel_connection);
CREATE INDEX IF NOT EXISTS idx_chatbot_whatsapp_settings_chatbot
  ON chatbot_whatsapp_account_settings(id_chatbot)
  WHERE id_chatbot IS NOT NULL;

-- ─── Per-user WhatsApp Cloud API app credentials (migration 195) ─────────
-- Allows each user to connect their own Meta App instead of sharing backend .env.
CREATE TABLE IF NOT EXISTS user_whatsapp_app_credentials (
  id                   BIGSERIAL PRIMARY KEY,
  id_user              BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  app_id               VARCHAR(64) NOT NULL,
  app_secret_encrypted TEXT NOT NULL,              -- AES-256-GCM encrypted with SMTP_SECRET_KEY
  app_name             VARCHAR(255),               -- Friendly label ("My Shop Dev")
  webhook_verify_token VARCHAR(128),               -- Optional per-app verify token
  is_default           BOOLEAN NOT NULL DEFAULT false,
  is_active            BOOLEAN NOT NULL DEFAULT true,
  last_used_at         TIMESTAMPTZ,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_user_whatsapp_app
  ON user_whatsapp_app_credentials(id_user, app_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_user_whatsapp_default
  ON user_whatsapp_app_credentials(id_user)
  WHERE is_default = true;
CREATE INDEX IF NOT EXISTS idx_user_whatsapp_app_active
  ON user_whatsapp_app_credentials(id_user, is_active)
  WHERE is_active = true;

-- ─── WhatsApp Baileys session settings (migration 196) ───────────────────
-- Per-(user, WhatsApp Baileys session, chatbot) AI settings.
-- Independent from chatbot_whatsapp_account_settings (Cloud API).
CREATE TABLE IF NOT EXISTS chatbot_whatsapp_baileys_settings (
  id                    BIGSERIAL PRIMARY KEY,
  id_user               BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  session_key           VARCHAR(128) NOT NULL,
  id_chatbot            BIGINT REFERENCES custom_chatbots(id) ON DELETE CASCADE,
  is_enabled            BOOLEAN NOT NULL DEFAULT false,
  id_sub_assistant      BIGINT REFERENCES sub_assistants(id) ON DELETE SET NULL,
  welcome_message       TEXT,
  ai_model              VARCHAR(50) DEFAULT 'gemini-2.5-flash',
  temperature           DECIMAL(3,2) DEFAULT 0.7,
  max_tokens            INTEGER DEFAULT 2048,
  response_style        VARCHAR(20) DEFAULT 'friendly',
  system_instruction    TEXT,
  settings              JSONB NOT NULL DEFAULT '{}',
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_chatbot_whatsapp_baileys_user_session_chatbot
    UNIQUE (id_user, session_key, id_chatbot)
);
CREATE INDEX IF NOT EXISTS idx_chatbot_whatsapp_baileys_user
  ON chatbot_whatsapp_baileys_settings(id_user);
CREATE INDEX IF NOT EXISTS idx_chatbot_whatsapp_baileys_session
  ON chatbot_whatsapp_baileys_settings(session_key);
CREATE INDEX IF NOT EXISTS idx_chatbot_whatsapp_baileys_chatbot
  ON chatbot_whatsapp_baileys_settings(id_chatbot)
  WHERE id_chatbot IS NOT NULL;

-- ─── WhatsApp Baileys session storage (migration 213) ────────────────────
-- Mirror nguyên văn từ file migration 213_whatsapp_baileys_session_db.sql.
-- Hai bảng thay thế cho on-disk folder `./whatsapp-sessions/<key>/` (creds.json
-- + app-state-sync-key-*.json) — multi-instance deploy cần share state qua DB.
-- Composite PK trên (session_key, type, id) giữ UPSERT O(1) cho Baileys'
-- SignalKeyStore.set.
CREATE TABLE IF NOT EXISTS whatsapp_baileys_session_creds (
  session_key VARCHAR(255) PRIMARY KEY,
  creds       JSONB NOT NULL,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE whatsapp_baileys_session_creds IS
  'One row per Baileys sessionKey. Stores the latest AuthenticationCreds blob from Baileys''s creds.update event.';
COMMENT ON COLUMN whatsapp_baileys_session_creds.creds IS
  'JSONB blob of Baileys AuthenticationCreds. Opaque to Postgres — schema lives in @whiskeysockets/baileys.';

CREATE TABLE IF NOT EXISTS whatsapp_baileys_session_keys (
  session_key VARCHAR(255) NOT NULL,
  type        VARCHAR(64)  NOT NULL,
  id          TEXT         NOT NULL,
  value       JSONB        NOT NULL,
  updated_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  PRIMARY KEY (session_key, type, id)
);

COMMENT ON TABLE whatsapp_baileys_session_keys IS
  'Per-(session, signal-type, key-id) Signal protocol keys Baileys asks us to persist via SignalKeyStore.set.';
COMMENT ON COLUMN whatsapp_baileys_session_keys.type IS
  'One of: app-state-sync-key, pre-key, session, sender-key, app-state-sync-version, lid-mapping, device-list';

-- Index for the legacy lookup `WHERE session_key = ?` done by the
-- session manager at startup (one query per sessionKey).
CREATE INDEX IF NOT EXISTS idx_whatsapp_baileys_session_keys_session
  ON whatsapp_baileys_session_keys(session_key);

-- ─── WhatsApp Baileys session profile (migration 214) ────────────────────
-- Mirror nguyên văn từ file migration 214_whatsapp_baileys_session_profile.sql.
-- Thay thế `profile.json` trong folder session — chỉ chứa meId + meName để UI
-- hiển thị label account trước khi socket hydrate.
CREATE TABLE IF NOT EXISTS whatsapp_baileys_session_profile (
  session_key VARCHAR(255) PRIMARY KEY
    REFERENCES whatsapp_baileys_session_creds(session_key)
    ON DELETE CASCADE,
  me_id       VARCHAR(64),
  me_name     TEXT,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE whatsapp_baileys_session_profile IS
  'Lightweight display metadata (meId + meName) per Baileys session. Authoritative source as of migration 214; replaces whatsapp-sessions/<key>/profile.json.';
COMMENT ON COLUMN whatsapp_baileys_session_profile.me_id IS
  'WhatsApp JID returned by Baileys on connection.open (e.g. "5511…@s.whatsapp.net"). Null until first successful scan.';
COMMENT ON COLUMN whatsapp_baileys_session_profile.me_name IS
  'WhatsApp pushName / verifiedName. Null until first successful scan or until the user renames the session.';

CREATE TABLE IF NOT EXISTS web_widget_configs (
  id               BIGSERIAL PRIMARY KEY,
  id_user          BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id_sub_assistant BIGINT REFERENCES sub_assistants(id) ON DELETE SET NULL,
  widget_key       VARCHAR(100) UNIQUE NOT NULL,
  display_name     VARCHAR(255),
  theme_color      VARCHAR(7) DEFAULT '#3B82F6',
  position         VARCHAR(20) DEFAULT 'bottom-right',
  welcome_message  TEXT,
  is_active        BOOLEAN DEFAULT true,
  allowed_domains  TEXT[],
  settings         JSONB DEFAULT '{}',
  logo_url         TEXT,
  primary_color    VARCHAR(7) DEFAULT '#3B82F6',
  background_color VARCHAR(7) DEFAULT '#FFFFFF',
  text_color       VARCHAR(7) DEFAULT '#1F2937',
  accent_color     VARCHAR(7) DEFAULT '#60A5FA',
  suggested_questions TEXT[] DEFAULT '{}',
  border_radius    INTEGER DEFAULT 16,
  show_avatar      BOOLEAN DEFAULT true,
  chat_height      VARCHAR(10) DEFAULT '500px',
  created_at       TIMESTAMPTZ DEFAULT NOW(),
  updated_at       TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS webchat_conversations (
  id               BIGSERIAL PRIMARY KEY,
  id_user          BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id_widget_config BIGINT NOT NULL REFERENCES web_widget_configs(id) ON DELETE CASCADE,
  session_id       VARCHAR(120),
  visitor_name     VARCHAR(255),
  visitor_email    VARCHAR(255),
  visitor_info     JSONB DEFAULT '{}',
  started_at       TIMESTAMPTZ DEFAULT NOW(),
  last_message_at  TIMESTAMPTZ DEFAULT NOW(),
  status           VARCHAR(20) DEFAULT 'active',
  ai_paused        BOOLEAN NOT NULL DEFAULT false,
  ai_paused_at     TIMESTAMPTZ,
  created_at       TIMESTAMPTZ DEFAULT NOW()
);

-- Migration 098 B5: chặn phân mảnh phiên đang hoạt động.
CREATE UNIQUE INDEX IF NOT EXISTS uniq_webchat_active_session
  ON webchat_conversations (id_widget_config, session_id)
  WHERE session_id IS NOT NULL AND status = 'active';

CREATE TABLE IF NOT EXISTS webchat_messages (
  id              BIGSERIAL PRIMARY KEY,
  id_conversation BIGINT NOT NULL REFERENCES webchat_conversations(id) ON DELETE CASCADE,
  id_user         BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role            VARCHAR(20) NOT NULL,
  content         TEXT NOT NULL,
  attachments     JSONB DEFAULT '[]',
  metadata        JSONB DEFAULT '{}',
  created_at      TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_webchat_messages_conv ON webchat_messages(id_conversation);

-- Media library (migration 117)
CREATE TABLE IF NOT EXISTS chat_attachments (
  id               BIGSERIAL PRIMARY KEY,
  id_user          BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  source           VARCHAR(24) NOT NULL
                   CHECK (source IN ('chatbot_web', 'chatbot_studio', 'ai_assistant', 'inbox_outbound')),
  storage_key      TEXT NOT NULL UNIQUE,
  display_name     VARCHAR(255),
  mime_type        VARCHAR(120),
  size_bytes       BIGINT,
  conversation_ref VARCHAR(64),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at       TIMESTAMPTZ
);
ALTER TABLE chat_attachments
  ADD COLUMN IF NOT EXISTS storage_object_id BIGINT REFERENCES storage_objects(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_chat_attachments_user
  ON chat_attachments (id_user, created_at DESC);

-- ─── Help center (migration 100) ───────────────────────────────────────
-- Production dùng pgvector (migration 100). Bootstrap test dùng JSONB để
-- chạy được trên postgres thuần (e2e image có thể chưa gắn pgvector).
-- Repository tự phát hiện kiểu cột và chọn đường insert/search phù hợp.

CREATE TABLE help_articles (
  id             BIGSERIAL PRIMARY KEY,
  slug           VARCHAR(120) NOT NULL,
  title          VARCHAR(255) NOT NULL,
  summary        TEXT NOT NULL DEFAULT '',
  body_md        TEXT NOT NULL DEFAULT '',
  body_html      TEXT,
  feature_key    VARCHAR(80) NOT NULL,
  primary_route  VARCHAR(255),
  sort_order     INTEGER NOT NULL DEFAULT 0,
  is_published   BOOLEAN NOT NULL DEFAULT FALSE,
  locale         VARCHAR(5) NOT NULL DEFAULT 'vi',
  is_stale       BOOLEAN NOT NULL DEFAULT FALSE,
  source_locale  VARCHAR(5),
  translated_at  TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT help_articles_slug_locale_key UNIQUE (slug, locale)
);

CREATE INDEX idx_help_articles_feature ON help_articles (feature_key, sort_order);
CREATE INDEX idx_help_articles_published ON help_articles (is_published) WHERE is_published = TRUE;
CREATE INDEX idx_help_articles_locale ON help_articles (locale, is_published);

CREATE TABLE help_article_media (
  id          BIGSERIAL PRIMARY KEY,
  article_id  BIGINT NOT NULL REFERENCES help_articles(id) ON DELETE CASCADE,
  type        VARCHAR(20) NOT NULL CHECK (type IN ('image', 'video')),
  url         TEXT NOT NULL,
  caption     TEXT,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_help_article_media_article ON help_article_media (article_id, sort_order);

CREATE TABLE help_article_chunks (
  id            BIGSERIAL PRIMARY KEY,
  article_id    BIGINT NOT NULL REFERENCES help_articles(id) ON DELETE CASCADE,
  chunk_index   INTEGER NOT NULL,
  content_text  TEXT NOT NULL,
  embedding     JSONB,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT help_article_chunks_unique UNIQUE (article_id, chunk_index)
);

CREATE INDEX idx_help_article_chunks_article ON help_article_chunks (article_id);

CREATE TABLE help_unanswered (
  id              BIGSERIAL PRIMARY KEY,
  question        TEXT NOT NULL,
  user_id         BIGINT REFERENCES users(id) ON DELETE SET NULL,
  asked_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  top_similarity  REAL,
  -- migration 259: vì sao dòng này được ghi vào backlog kho bài.
  reason          VARCHAR(32)
    CHECK (reason IS NULL OR reason IN ('low_similarity', 'model_said_no_doc', 'no_chunks'))
);

CREATE INDEX idx_help_unanswered_asked ON help_unanswered (asked_at DESC);

-- ─── Alerts + cron status (migration 104) ──────────────────────────────
CREATE TABLE alert_rules (
  id                SERIAL PRIMARY KEY,
  code              VARCHAR(64) NOT NULL UNIQUE,
  name              TEXT NOT NULL,
  description       TEXT,
  threshold_value   NUMERIC,
  window_minutes    INT,
  channel           VARCHAR(32) NOT NULL DEFAULT 'email',
  severity          VARCHAR(16) NOT NULL DEFAULT 'warning',
  enabled           BOOLEAN NOT NULL DEFAULT TRUE,
  cooldown_minutes  INT NOT NULL DEFAULT 60,
  config            JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO alert_rules (code, name, description, threshold_value, window_minutes, channel, severity, cooldown_minutes, config)
VALUES (
  'payos_reconcile_rescued',
  'Đối soát PayOS cứu được đơn đã trả',
  'Cron đối soát tìm thấy đơn PAID mà webhook chưa kích hoạt',
  1, NULL, 'email', 'critical', 30,
  '{"jobCode": "payos_order_reconcile"}'::jsonb
);

INSERT INTO alert_rules (code, name, description, threshold_value, window_minutes, channel, severity, cooldown_minutes, config)
VALUES (
  'einvoice_series_low',
  'Dải số hoá đơn Mắt Bão sắp hết hoặc sai năm',
  'Số lượng hoá đơn còn lại dưới ngưỡng hoặc ký hiệu hoá đơn không khớp năm hiện tại',
  50, NULL, 'email', 'critical', 360,
  '{"jobCode": "einvoice_series_check"}'::jsonb
);

INSERT INTO alert_rules (code, name, description, threshold_value, window_minutes, channel, severity, cooldown_minutes, config)
VALUES (
  'einvoice_stuck',
  'Hoá đơn điện tử kẹt — đã thu tiền, chưa xuất được',
  'Hoá đơn hỏng hẳn (cron không tự thử lại) hoặc đọng quá lâu ở trạng thái chờ',
  1, NULL, 'email', 'critical', 720,
  '{"staleHours": 6}'::jsonb
);

INSERT INTO alert_rules (code, name, description, threshold_value, window_minutes, channel, severity, cooldown_minutes, config)
VALUES (
  'campaign_run_failures',
  'Nhiều lượt chạy chiến dịch thất bại',
  'Có nhiều lượt chạy chiến dịch bị failed trong khoảng thời gian ngắn (kể cả chiến dịch chết sớm 0 recipient)',
  3, 60, 'email', 'critical', 60,
  '{}'::jsonb
);

INSERT INTO alert_rules (code, name, description, threshold_value, window_minutes, channel, severity, cooldown_minutes, config)
VALUES (
  'campaign_repeated_failures',
  'Chiến dịch hỏng lặp lại nhiều ngày',
  'Chiến dịch có lượt chạy thất bại liên tiếp trong >= 3 ngày và không có lượt nào thành công',
  1, 1440, 'email', 'critical', 720,
  '{"days": 3}'::jsonb
);

INSERT INTO alert_rules (code, name, description, threshold_value, window_minutes, channel, severity, cooldown_minutes, config)
VALUES (
  'campaign_run_stalled',
  'Lượt chạy chiến dịch đứng yên',
  'Có lượt chạy chiến dịch ở trạng thái running nhưng không có thêm hoạt động/execution nào trong 48 giờ qua',
  1, 2880, 'email', 'warning', 180,
  '{"hours": 48}'::jsonb
);

-- migration 251
INSERT INTO alert_rules (code, name, description, threshold_value, window_minutes, channel, severity, cooldown_minutes, config)
VALUES (
  'order_paid_after_cancelled',
  'Đơn cancelled/failed nhưng PayOS báo đã trả tiền',
  'Webhook PayOS xác nhận đã thu tiền cho một đơn đã bị huỷ/thất bại trong hệ thống - cần người thật xử lý tay (kích hoạt bù hoặc hoàn tiền), KHÔNG tự động kích hoạt gói',
  1, NULL, 'email', 'critical', 60,
  '{"maxAgeHours": 168}'::jsonb
);

INSERT INTO alert_rules (code, name, description, threshold_value, window_minutes, channel, severity, cooldown_minutes, config)
VALUES (
  'affiliate_closing_errored_referrers',
  'Đóng sổ hoa hồng affiliate có referrer lỗi',
  'Lượt đóng sổ hoa hồng affiliate gần nhất có referrer tính hoa hồng lỗi - cron vẫn báo success/noop nên không tự phát hiện được qua status, cần xem log AffiliateClosing và xử lý tay',
  1, NULL, 'email', 'critical', 60,
  '{"jobCode": "affiliate_month_closing"}'::jsonb
);

-- migration 265
INSERT INTO alert_rules (code, name, description, threshold_value, window_minutes, channel, severity, cooldown_minutes, config)
VALUES
(
  'db_backup_stale',
  'Sao luu DB ngoai VPS qua cu hoac mat',
  'Ban sao luu moi nhat trong GCS db-backups/ cu hon maxAgeHours (mac dinh 30 gio), khong co ban nao, hoac khong doc duoc GCS - kiem tra cron backup-offsite.sh tren host',
  1, NULL, 'email', 'critical', 360,
  '{"maxAgeHours": 30}'::jsonb
),
(
  'disk_usage_high',
  'Dia may chu gan day',
  'Dung luong dia may chu vuot thresholdPercent (mac dinh 85%) - don backup cu / docker image / log truoc khi dia day',
  1, NULL, 'email', 'warning', 360,
  '{"thresholdPercent": 85}'::jsonb
);

-- migration 266 (rules)
INSERT INTO alert_rules (code, name, description, threshold_value, window_minutes, channel, severity, cooldown_minutes, config)
VALUES
(
  'telegram_disconnected',
  'Tai khoan Telegram mat ket noi',
  'Tai khoan Telegram khong con nghe tin den qua N phut (nguon: channel_disconnect_alerts)',
  30, 30, 'email', 'critical', 60,
  '{}'::jsonb
),
(
  'whatsapp_disconnected',
  'Tai khoan WhatsApp mat ket noi',
  'Phien WhatsApp khong o trang thai open qua N phut (nguon: channel_disconnect_alerts)',
  30, 30, 'email', 'critical', 60,
  '{}'::jsonb
);

-- migration 286 (rules: ai_call_events)
INSERT INTO alert_rules (code, name, description, threshold_value, window_minutes, channel, severity, cooldown_minutes, config)
VALUES
(
  'ai_error_rate_high',
  'Ti le loi AI cao',
  'Trong cua so window_minutes co it nhat minCalls lan goi Gemini that va ti le loi (error + busy + timeout) vuot nguong - xem ai_call_events (layer gemini)',
  0.20, 30, 'email', 'critical', 120,
  '{"minCalls": 20}'::jsonb
),
(
  'ai_fallback_spike',
  'Model AI chinh phai chuyen du phong nhieu',
  'So lan phai chuyen sang model du phong (outcome fallback_ok) trong cua so vuot nguong - model chinh qua tai hoac bi khai tu',
  10, 60, 'email', 'warning', 360,
  '{}'::jsonb
),
(
  'ai_usage_write_failed',
  'Ghi so token AI that bai',
  'Co lan ghi usage hong (error_code USAGE_WRITE_FAILED) trong cua so - Google da tinh tien nhung so token khong co',
  0, 60, 'email', 'warning', 360,
  '{}'::jsonb
);

-- migration 287 (rule: storage_reconcile_anomaly)
INSERT INTO alert_rules (code, name, description, threshold_value, window_minutes, channel, severity, cooldown_minutes, config)
VALUES
(
  'storage_reconcile_anomaly',
  'Doi soat kho tep bat thuong',
  'Cron doi soat kho tep (storage_objects_reconcile) gan nhat co tep khong kiem duoc (loi quyen/mang), phanh hang loat da chan danh dau mat tep, hoac chay hong - kiem tra role IAM cua service account GCS',
  1, NULL, 'email', 'critical', 360,
  '{"jobCode": "storage_objects_reconcile", "withinHours": 26}'::jsonb
);

CREATE TABLE alert_events (
  id              BIGSERIAL PRIMARY KEY,
  rule_id         INT NOT NULL REFERENCES alert_rules(id) ON DELETE CASCADE,
  fired_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  measured_value  NUMERIC,
  message         TEXT,
  payload         JSONB NOT NULL DEFAULT '{}'::jsonb,
  resolved        BOOLEAN NOT NULL DEFAULT FALSE,
  resolved_at     TIMESTAMPTZ,
  resolved_by     BIGINT REFERENCES users(id) ON DELETE SET NULL,
  notified        BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX idx_alert_events_rule_fired ON alert_events (rule_id, fired_at DESC);
CREATE INDEX idx_alert_events_unresolved ON alert_events (resolved, fired_at DESC) WHERE resolved = FALSE;

CREATE TABLE cron_job_runs (
  id             BIGSERIAL PRIMARY KEY,
  job_code       VARCHAR(64) NOT NULL,
  started_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at    TIMESTAMPTZ,
  duration_ms    INT,
  status         VARCHAR(32) NOT NULL,
  result         JSONB NOT NULL DEFAULT '{}'::jsonb,
  error_message  TEXT
);
CREATE INDEX idx_cron_job_runs_job_started ON cron_job_runs (job_code, started_at DESC);

-- ─── Marketplace (migration 108) ──────────────────────────────────────
CREATE TABLE marketplace_listings (
    id BIGSERIAL PRIMARY KEY,
    id_user BIGINT NOT NULL REFERENCES users(id),
    resource_type VARCHAR(20) NOT NULL CHECK (resource_type IN ('campaign', 'chatbot', 'landing_page')),
    resource_id BIGINT NOT NULL,
    title VARCHAR(255) NOT NULL,
    description TEXT,
    category VARCHAR(50),
    tags TEXT[],
    price_credits INTEGER DEFAULT 0,
    status VARCHAR(20) DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'paused')),
    visibility VARCHAR(20) DEFAULT 'public' CHECK (visibility IN ('public', 'team')),
    view_count INTEGER DEFAULT 0,
    purchase_count INTEGER DEFAULT 0,
    rating_avg DECIMAL(3,2) DEFAULT 0,
    rating_count INTEGER DEFAULT 0,
    snapshot_data JSONB NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    published_at TIMESTAMPTZ
);

CREATE INDEX idx_listings_status ON marketplace_listings(status);
CREATE INDEX idx_listings_type ON marketplace_listings(resource_type);
CREATE INDEX idx_listings_category ON marketplace_listings(category);
CREATE INDEX idx_listings_rating ON marketplace_listings(rating_avg DESC);
CREATE INDEX idx_listings_user ON marketplace_listings(id_user);

CREATE TABLE marketplace_purchases (
    id BIGSERIAL PRIMARY KEY,
    id_user BIGINT NOT NULL REFERENCES users(id),
    listing_id BIGINT NOT NULL REFERENCES marketplace_listings(id),
    seller_id BIGINT NOT NULL REFERENCES users(id),
    credits_spent INTEGER NOT NULL,
    transaction_type VARCHAR(20) NOT NULL CHECK (transaction_type IN ('purchase', 'refund')),
    cloned_resource_id BIGINT,
    cloned_resource_type VARCHAR(20),
    purchased_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(id_user, listing_id)
);

CREATE INDEX idx_purchases_user ON marketplace_purchases(id_user);
CREATE INDEX idx_purchases_listing ON marketplace_purchases(listing_id);
CREATE INDEX idx_purchases_seller ON marketplace_purchases(seller_id);

CREATE TABLE marketplace_reviews (
    id BIGSERIAL PRIMARY KEY,
    id_user BIGINT NOT NULL REFERENCES users(id),
    listing_id BIGINT NOT NULL REFERENCES marketplace_listings(id),
    rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
    review_text TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(id_user, listing_id)
);

CREATE INDEX idx_reviews_listing ON marketplace_reviews(listing_id);
CREATE INDEX idx_reviews_user ON marketplace_reviews(id_user);

CREATE TABLE marketplace_favorites (
    id_user BIGINT NOT NULL REFERENCES users(id),
    listing_id BIGINT NOT NULL REFERENCES marketplace_listings(id),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    PRIMARY KEY (id_user, listing_id)
);

CREATE INDEX idx_favorites_user ON marketplace_favorites(id_user);
CREATE INDEX idx_favorites_listing ON marketplace_favorites(listing_id);

-- ─── Marketplace Seller Stats (migration 226) ──────────────────────────────
CREATE TABLE marketplace_seller_stats (
    id_user BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    total_earnings INTEGER DEFAULT 0,
    total_sales INTEGER DEFAULT 0,
    total_views INTEGER DEFAULT 0,
    available_balance INTEGER DEFAULT 0,
    pending_payout INTEGER DEFAULT 0,
    lifetime_paid_out INTEGER DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT chk_marketplace_seller_stats_available_balance_non_negative CHECK (available_balance >= 0)
);

CREATE INDEX idx_seller_stats_user ON marketplace_seller_stats(id_user);

-- ─── Marketplace Payout Requests (migration 226) ───────────────────────────
CREATE TABLE marketplace_payout_requests (
    id BIGSERIAL PRIMARY KEY,
    id_user BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    amount INTEGER NOT NULL,
    status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'paid')),
    payment_method VARCHAR(50),
    payment_details JSONB,
    admin_notes TEXT,
    requested_at TIMESTAMPTZ DEFAULT NOW(),
    processed_at TIMESTAMPTZ,
    processed_by BIGINT REFERENCES users(id)
);

CREATE INDEX idx_payout_requests_user ON marketplace_payout_requests(id_user);
CREATE INDEX idx_payout_requests_status ON marketplace_payout_requests(status);

CREATE OR REPLACE FUNCTION update_marketplace_seller_stats_timestamp()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ─── Trigger for marketplace_seller_stats.updated_at (mirrors migration 226)
DROP TRIGGER IF EXISTS trg_seller_stats_updated_at ON marketplace_seller_stats;
CREATE TRIGGER trg_seller_stats_updated_at
    BEFORE UPDATE ON marketplace_seller_stats
    FOR EACH ROW
    EXECUTE FUNCTION update_marketplace_seller_stats_timestamp();

-- ─── Schema migrations tracker ─────────────────────────────────────────
-- Tạo sẵn để migrationRunner không tự tạo + đánh dấu là đã chạy hết.
CREATE TABLE schema_migrations (
  filename        VARCHAR(255) PRIMARY KEY,
  ran_at          TIMESTAMPTZ DEFAULT NOW(),
  checksum_sha256 CHAR(64)
);

CREATE TABLE migration_runner_checkpoints (
  checkpoint  VARCHAR(100) PRIMARY KEY,
  release_id  VARCHAR(255) NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Migration 174 preflight snapshot. The production backup script creates this
-- defensively too because it must run before migration 174 itself.
CREATE TABLE migration_runner_preflight_backups (
  migration_filename VARCHAR(255) PRIMARY KEY,
  backup_path        TEXT NOT NULL,
  content_sha256     CHAR(64) NOT NULL,
  row_count          INTEGER NOT NULL CHECK (row_count >= 0),
  rows               JSONB NOT NULL,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE migration_runner_repair_results (
  migration_filename  VARCHAR(255) PRIMARY KEY,
  backup_path         TEXT NOT NULL,
  content_sha256      CHAR(64) NOT NULL,
  preflight_row_count INTEGER NOT NULL CHECK (preflight_row_count >= 0),
  repaired_row_count  INTEGER NOT NULL CHECK (repaired_row_count >= 0),
  skipped_row_count   INTEGER NOT NULL CHECK (skipped_row_count >= 0),
  preflight_created_at TIMESTAMPTZ NOT NULL,
  completed_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── Top-up wallet (migrations 110/111) ──────────────────────────────────
-- cycle_end NULL = ví vĩnh viễn (consumable). Có giá trị = structural.
ALTER TABLE topup_grants ALTER COLUMN cycle_end DROP NOT NULL;

-- Món tiêu hao KHÔNG được có hạn — ghi sai thì lỗi ngay tại chỗ ghi (migration 110).
ALTER TABLE topup_grants
  ADD CONSTRAINT topup_grants_consumable_no_expiry CHECK (
    item_key NOT IN ('zalo_messages', 'emails', 'ai_credits', 'telegram_messages', 'whatsapp_messages')
    OR cycle_end IS NULL
  );

CREATE TABLE IF NOT EXISTS topup_debits (
  id          BIGSERIAL PRIMARY KEY,
  user_id     BIGINT      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item_key    VARCHAR(50) NOT NULL,
  qty         INTEGER     NOT NULL CHECK (qty > 0),
  source_key  VARCHAR(120) NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT topup_debits_source_unique UNIQUE (item_key, source_key)
);

CREATE INDEX IF NOT EXISTS idx_topup_debits_user_item
  ON topup_debits (user_id, item_key);

CREATE TABLE IF NOT EXISTS topup_locked_resources (
  id            BIGSERIAL PRIMARY KEY,
  user_id       BIGINT      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  resource_key  VARCHAR(50) NOT NULL,
  resource_id   BIGINT      NOT NULL,
  locked_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT topup_locked_unique UNIQUE (resource_key, resource_id)
);

CREATE INDEX IF NOT EXISTS idx_topup_locked_user
  ON topup_locked_resources (user_id, resource_key);

-- ─── Misc columns required by newer services ────────────────────────────
-- usage_tracking.findProfileUsageCounts cần cj.campaign_id
ALTER TABLE customer_journey ADD COLUMN IF NOT EXISTS campaign_id BIGINT;

-- Plans AI tokens pricing (migration 064)
ALTER TABLE plans ADD COLUMN IF NOT EXISTS ai_tokens_per_period INTEGER;

-- Zalo restore tracking (zaloSettings test expects lastRestoreAttemptAt + restoreFailCount)
ALTER TABLE zalo_settings ADD COLUMN IF NOT EXISTS last_restore_attempt_at TIMESTAMPTZ;
ALTER TABLE zalo_settings ADD COLUMN IF NOT EXISTS restore_fail_count INTEGER NOT NULL DEFAULT 0;

-- ─── Marketplace triggers/functions (mirrors 115/128) ─────────────────────
-- Bảng đã được tạo ở phần trên; chỉ thêm function/trigger để service có thể UPDATE.
CREATE OR REPLACE FUNCTION update_marketplace_listing_timestamp()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION update_marketplace_reviews_timestamp()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_marketplace_listings_updated_at ON marketplace_listings;
CREATE TRIGGER trg_marketplace_listings_updated_at
  BEFORE UPDATE ON marketplace_listings
  FOR EACH ROW
  EXECUTE FUNCTION update_marketplace_listing_timestamp();

DROP TRIGGER IF EXISTS trg_marketplace_reviews_updated_at ON marketplace_reviews;
CREATE TRIGGER trg_marketplace_reviews_updated_at
  BEFORE UPDATE ON marketplace_reviews
  FOR EACH ROW
  EXECUTE FUNCTION update_marketplace_reviews_timestamp();

-- ─── Campaign marketplace origin (mirrors 129) ────────────────────────────
ALTER TABLE campaigns
  ADD COLUMN IF NOT EXISTS marketplace_purchase_id BIGINT
  REFERENCES marketplace_purchases(id) ON DELETE SET NULL;

ALTER TABLE campaigns
  ADD COLUMN IF NOT EXISTS origin VARCHAR(30) DEFAULT 'self_created'
  CHECK (origin IN ('self_created', 'marketplace_purchased'));

-- Ensure wide enough for 'marketplace_purchased' (21 chars) — mirrors 131.
ALTER TABLE campaigns
  ALTER COLUMN origin TYPE VARCHAR(30);

UPDATE campaigns SET origin = 'self_created' WHERE origin IS NULL;

CREATE INDEX IF NOT EXISTS idx_campaigns_origin ON campaigns(origin);
CREATE INDEX IF NOT EXISTS idx_campaigns_marketplace_purchase
  ON campaigns(marketplace_purchase_id);

CREATE OR REPLACE FUNCTION set_campaign_origin_trigger()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.marketplace_purchase_id IS NOT NULL THEN
    NEW.origin = 'marketplace_purchased';
  ELSE
    NEW.origin = 'self_created';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_set_campaign_origin ON campaigns;
CREATE TRIGGER trg_set_campaign_origin
  BEFORE INSERT OR UPDATE OF marketplace_purchase_id ON campaigns
  FOR EACH ROW
  EXECUTE FUNCTION set_campaign_origin_trigger();

-- ─── Campaign shares (mirrors 130) ────────────────────────────────────────
CREATE TABLE IF NOT EXISTS campaign_shares (
  id              BIGSERIAL PRIMARY KEY,
  id_campaign     BIGINT       NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  id_owner        BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id_recipient    BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipient_email VARCHAR(255) NOT NULL,
  share_type      VARCHAR(20)  NOT NULL DEFAULT 'view'
    CHECK (share_type IN ('view', 'edit')),
  can_run         BOOLEAN      DEFAULT FALSE,
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  UNIQUE(id_campaign, id_recipient)
);

CREATE INDEX IF NOT EXISTS idx_campaign_shares_campaign
  ON campaign_shares(id_campaign);
CREATE INDEX IF NOT EXISTS idx_campaign_shares_recipient
  ON campaign_shares(id_recipient);
CREATE INDEX IF NOT EXISTS idx_campaign_shares_owner
  ON campaign_shares(id_owner);

ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS share_count INTEGER DEFAULT 0;

CREATE OR REPLACE FUNCTION update_campaign_share_count()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE campaigns
      SET share_count = COALESCE(share_count, 0) + 1
      WHERE id = NEW.id_campaign;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE campaigns
      SET share_count = GREATEST(COALESCE(share_count, 0) - 1, 0)
      WHERE id = OLD.id_campaign;
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_update_campaign_share_count ON campaign_shares;
CREATE TRIGGER trg_update_campaign_share_count
  AFTER INSERT OR DELETE ON campaign_shares
  FOR EACH ROW
  EXECUTE FUNCTION update_campaign_share_count();

CREATE OR REPLACE FUNCTION update_campaign_shares_timestamp()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_campaign_shares_updated_at ON campaign_shares;
CREATE TRIGGER trg_campaign_shares_updated_at
  BEFORE UPDATE ON campaign_shares
  FOR EACH ROW
  EXECUTE FUNCTION update_campaign_shares_timestamp();

-- ─── Campaign shares mirror migration 246: pending claim ────────────────
-- Cho phép id_recipient NULL để share với email ngoài hệ thống + cột status.
ALTER TABLE campaign_shares
  ALTER COLUMN id_recipient DROP NOT NULL;
ALTER TABLE campaign_shares
  ADD COLUMN IF NOT EXISTS status VARCHAR(16) NOT NULL DEFAULT 'active'
  CHECK (status IN ('pending', 'active', 'revoked'));
UPDATE campaign_shares
  SET status = 'active'
  WHERE id_recipient IS NOT NULL AND status IS DISTINCT FROM 'active';
CREATE INDEX IF NOT EXISTS idx_campaign_shares_pending_email
  ON campaign_shares (lower(recipient_email))
  WHERE id_recipient IS NULL AND status = 'pending';

-- ─── Landing page shares (mirrors 227) ──────────────────────────────────
CREATE TABLE IF NOT EXISTS landing_page_shares (
  id              BIGSERIAL PRIMARY KEY,
  id_landing_page BIGINT       NOT NULL REFERENCES landing_pages(id) ON DELETE CASCADE,
  id_owner        BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  -- migration 245: id_recipient NULL cho phép share với email ngoài hệ thống (pending).
  id_recipient    BIGINT       REFERENCES users(id) ON DELETE CASCADE,
  recipient_email VARCHAR(255) NOT NULL,
  share_type      VARCHAR(20)  NOT NULL DEFAULT 'view'
    CHECK (share_type IN ('view', 'edit')),
  status          VARCHAR(16)  NOT NULL DEFAULT 'active'
    CHECK (status IN ('pending', 'active', 'revoked')),
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  UNIQUE(id_landing_page, id_recipient)
);

CREATE INDEX IF NOT EXISTS idx_landing_page_shares_landing ON landing_page_shares(id_landing_page);
CREATE INDEX IF NOT EXISTS idx_landing_page_shares_recipient ON landing_page_shares(id_recipient);
CREATE INDEX IF NOT EXISTS idx_landing_page_shares_owner ON landing_page_shares(id_owner);
-- migration 245: partial index cho auto-claim email pending (case-insensitive).
CREATE INDEX IF NOT EXISTS idx_landing_page_shares_pending_email
  ON landing_page_shares (lower(recipient_email))
  WHERE id_recipient IS NULL AND status = 'pending';

ALTER TABLE landing_pages ADD COLUMN IF NOT EXISTS share_count INTEGER DEFAULT 0;

CREATE OR REPLACE FUNCTION update_landing_page_share_count()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE landing_pages SET share_count = COALESCE(share_count, 0) + 1 WHERE id = NEW.id_landing_page;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE landing_pages SET share_count = GREATEST(COALESCE(share_count, 0) - 1, 0) WHERE id = OLD.id_landing_page;
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_update_landing_page_share_count ON landing_page_shares;
CREATE TRIGGER trg_update_landing_page_share_count
  AFTER INSERT OR DELETE ON landing_page_shares
  FOR EACH ROW
  EXECUTE FUNCTION update_landing_page_share_count();

CREATE OR REPLACE FUNCTION update_landing_page_shares_timestamp()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_landing_page_shares_updated_at ON landing_page_shares;
CREATE TRIGGER trg_landing_page_shares_updated_at
  BEFORE UPDATE ON landing_page_shares
  FOR EACH ROW
  EXECUTE FUNCTION update_landing_page_shares_timestamp();

-- ─── Chatbot shares (mirrors 247) ───────────────────────────────────────
CREATE TABLE IF NOT EXISTS chatbot_shares (
  id              BIGSERIAL PRIMARY KEY,
  id_chatbot      BIGINT       NOT NULL REFERENCES custom_chatbots(id) ON DELETE CASCADE,
  id_owner        BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id_recipient    BIGINT       REFERENCES users(id) ON DELETE CASCADE,
  recipient_email VARCHAR(255) NOT NULL,
  status          VARCHAR(16)  NOT NULL DEFAULT 'active'
    CHECK (status IN ('pending', 'active', 'revoked')),
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_chatbot_shares_chatbot
  ON chatbot_shares(id_chatbot);
CREATE INDEX IF NOT EXISTS idx_chatbot_shares_recipient
  ON chatbot_shares(id_recipient);
CREATE INDEX IF NOT EXISTS idx_chatbot_shares_owner
  ON chatbot_shares(id_owner);
CREATE INDEX IF NOT EXISTS idx_chatbot_shares_pending_email
  ON chatbot_shares (lower(recipient_email))
  WHERE id_recipient IS NULL AND status = 'pending';
-- De-dup: cùng (chatbot, recipient) chỉ giữ 1 share active.
CREATE UNIQUE INDEX IF NOT EXISTS uq_chatbot_shares_chatbot_recipient
  ON chatbot_shares(id_chatbot, id_recipient)
  WHERE id_recipient IS NOT NULL;

-- ─── Email settings ensure columns (mirrors 133) ──────────────────────────
-- Bảng email_settings đã có ở phần trên với platform_prefix/email_mode NOT NULL;
-- mirror migration 133 để chắc chắn.
ALTER TABLE email_settings
  ADD COLUMN IF NOT EXISTS platform_prefix VARCHAR(50) DEFAULT 'no-reply';
ALTER TABLE email_settings
  ADD COLUMN IF NOT EXISTS email_mode TEXT DEFAULT 'platform';

UPDATE email_settings SET platform_prefix = 'no-reply' WHERE platform_prefix IS NULL;
UPDATE email_settings SET email_mode = 'platform' WHERE email_mode IS NULL;

ALTER TABLE email_settings ALTER COLUMN platform_prefix SET NOT NULL;
ALTER TABLE email_settings ALTER COLUMN email_mode SET NOT NULL;

-- ─── Zalo message sender snapshot (mirrors 135) ─────────────────────────
ALTER TABLE zalo_messages ADD COLUMN IF NOT EXISTS account_id BIGINT;
ALTER TABLE zalo_messages ADD COLUMN IF NOT EXISTS account_name VARCHAR(255);
CREATE INDEX IF NOT EXISTS idx_zalo_messages_account_created
  ON zalo_messages (account_id, created_at DESC)
  WHERE account_id IS NOT NULL;

-- ─── Zalo friends sync (mirrors 142) ────────────────────────────────────
CREATE TABLE IF NOT EXISTS zalo_friends (
  id               BIGSERIAL PRIMARY KEY,
  id_zalo_setting  BIGINT NOT NULL REFERENCES zalo_settings(id) ON DELETE CASCADE,
  friend_id        VARCHAR(100) NOT NULL,
  display_name     VARCHAR(255),
  phone            VARCHAR(32),
  avatar_url       TEXT,
  synced_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT zalo_friends_setting_friend_key UNIQUE (id_zalo_setting, friend_id)
);
CREATE INDEX IF NOT EXISTS idx_zalo_friends_setting ON zalo_friends(id_zalo_setting);
CREATE INDEX IF NOT EXISTS idx_zalo_friends_search ON zalo_friends(id_zalo_setting, display_name);

-- ─── AI activity summaries cache (mirrors 146) ───────────────────────────
CREATE TABLE IF NOT EXISTS ai_activity_summaries (
  id BIGSERIAL PRIMARY KEY,
  id_user BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day_key VARCHAR(10) NOT NULL,
  last_message_at TIMESTAMPTZ,
  payload JSONB NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT uniq_ai_activity_user_day UNIQUE (id_user, day_key)
);

CREATE INDEX IF NOT EXISTS idx_ai_activity_summaries_user_day
  ON ai_activity_summaries (id_user, day_key);

-- ─── Landing page versions (mirrors 147) ──────────────────────────────────
CREATE TABLE IF NOT EXISTS landing_page_versions (
  id BIGSERIAL PRIMARY KEY,
  id_landing_page BIGINT NOT NULL REFERENCES landing_pages(id) ON DELETE CASCADE,
  id_user BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  workspace_owner_id BIGINT REFERENCES users(id) ON DELETE CASCADE,
  created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
  storage_key TEXT NOT NULL,
  title VARCHAR(255),
  html_hash VARCHAR(64) NOT NULL,
  size_bytes BIGINT NOT NULL DEFAULT 0,
  source VARCHAR(32) NOT NULL DEFAULT 'manual',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_landing_page_versions_page_created
  ON landing_page_versions (id_landing_page, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_landing_page_versions_user
  ON landing_page_versions (id_user);

CREATE INDEX IF NOT EXISTS idx_landing_page_versions_workspace_owner
  ON landing_page_versions (workspace_owner_id);

CREATE INDEX IF NOT EXISTS idx_landing_page_versions_created_by
  ON landing_page_versions (created_by)
  WHERE created_by IS NOT NULL;

-- ─── roles / users.id_role ────────────────────────────────────────────────
-- Bảng này có trên production từ TRƯỚC khi có hệ thống migration, nên không
-- nằm trong migrations/ lẫn schema.sql. Thiếu nó thì findProfileBase()
-- (LEFT JOIN roles ON u.id_role = r.id) ném lỗi, controller rơi vào nhánh dự
-- phòng và trả hồ sơ KHÔNG có trường gói — trang Tổng quan gói hiện
-- "Tài khoản chưa được gán gói dịch vụ" dù tài khoản có gói hẳn hoi.
CREATE TABLE IF NOT EXISTS roles (
  id          SERIAL PRIMARY KEY,
  role_code   VARCHAR(50) UNIQUE,
  role_name   VARCHAR(100),
  description TEXT,
  is_system   BOOLEAN NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE users ADD COLUMN IF NOT EXISTS id_role INTEGER REFERENCES roles(id);
ALTER TABLE users ADD COLUMN IF NOT EXISTS role_id INTEGER REFERENCES roles(id);

-- ─── Notifications & Email Logs (migration 083) ────────────────────────
DO $$ BEGIN
  CREATE TYPE notification_type AS ENUM (
    'maintenance', 'announcement', 'promotion', 'warning', 'reminder', 'security'
  );
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE notification_priority AS ENUM ('low', 'normal', 'high', 'urgent');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE schedule_type AS ENUM ('now', 'scheduled', 'recurring');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE recurrence_pattern AS ENUM ('daily', 'weekly', 'monthly');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE notification_status AS ENUM ('draft', 'scheduled', 'sending', 'sent', 'failed', 'cancelled');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

CREATE TABLE IF NOT EXISTS notifications (
  id                  SERIAL PRIMARY KEY,
  type                notification_type NOT NULL DEFAULT 'announcement',
  title               VARCHAR(255) NOT NULL,
  title_en            VARCHAR(255),
  message             TEXT NOT NULL,
  message_en          TEXT,
  html_content        TEXT,
  html_content_en     TEXT,
  metadata            JSONB DEFAULT '{}',
  priority            notification_priority DEFAULT 'normal',
  target_roles        TEXT[] DEFAULT NULL,
  target_plans        TEXT[] DEFAULT NULL,
  target_statuses     TEXT[] DEFAULT NULL,
  target_user_ids     INTEGER[] DEFAULT NULL,
  target_emails       TEXT[] DEFAULT NULL,
  registered_before   TIMESTAMP,
  registered_after    TIMESTAMP,
  schedule_type       schedule_type DEFAULT 'now',
  scheduled_at        TIMESTAMP,
  recurrence_pattern  VARCHAR(20),
  recurrence_end_date TIMESTAMP,
  is_recurring        BOOLEAN DEFAULT false,
  recipient_count     INTEGER DEFAULT 0,
  sent_count          INTEGER DEFAULT 0,
  failed_count        INTEGER DEFAULT 0,
  delivered_count     INTEGER DEFAULT 0,
  opened_count        INTEGER DEFAULT 0,
  open_rate           DECIMAL(5,2) DEFAULT 0,
  status              notification_status DEFAULT 'draft',
  sent_at             TIMESTAMP,
  created_by          INTEGER REFERENCES users(id),
  created_at          TIMESTAMP DEFAULT NOW(),
  updated_at          TIMESTAMP DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_notifications_status ON notifications(status);
CREATE INDEX IF NOT EXISTS idx_notifications_type ON notifications(type);
CREATE INDEX IF NOT EXISTS idx_notifications_scheduled ON notifications(scheduled_at) WHERE status = 'scheduled';
CREATE INDEX IF NOT EXISTS idx_notifications_created ON notifications(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_type_status ON notifications(type, status);
CREATE INDEX IF NOT EXISTS idx_notifications_created_by ON notifications(created_by);

-- Migration 290: bản tin admin chọn kênh gửi (email / chuông)
ALTER TABLE notifications
  ADD COLUMN IF NOT EXISTS channels TEXT[] NOT NULL DEFAULT '{email}',
  ADD COLUMN IF NOT EXISTS in_app_count INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS notification_email_logs (
  id              SERIAL PRIMARY KEY,
  notification_id INTEGER REFERENCES notifications(id) ON DELETE CASCADE,
  user_id         INTEGER REFERENCES users(id),
  email           VARCHAR(255) NOT NULL,
  message_id      VARCHAR(255),
  status          VARCHAR(20) DEFAULT 'pending',
  sent_at         TIMESTAMP,
  delivered_at    TIMESTAMP,
  opened_at       TIMESTAMP,
  bounced_at      TIMESTAMP,
  error_message   TEXT,
  retry_count     INTEGER DEFAULT 0,
  created_at      TIMESTAMP DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_email_logs_notification ON notification_email_logs(notification_id);
CREATE INDEX IF NOT EXISTS idx_email_logs_user ON notification_email_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_email_logs_email ON notification_email_logs(email);
CREATE INDEX IF NOT EXISTS idx_email_logs_status ON notification_email_logs(status);
CREATE INDEX IF NOT EXISTS idx_email_logs_created ON notification_email_logs(created_at);

-- ─── AI Chat Sessions & Messages (migration 029) ───────────────────────
CREATE TABLE IF NOT EXISTS ai_chat_sessions (
  id         BIGSERIAL PRIMARY KEY,
  id_user    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title      VARCHAR(255) NOT NULL DEFAULT 'Cuộc trò chuyện mới',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ai_chat_sessions_user ON ai_chat_sessions(id_user, updated_at DESC);

CREATE TABLE IF NOT EXISTS ai_chat_messages (
  id             BIGSERIAL PRIMARY KEY,
  session_id     BIGINT NOT NULL REFERENCES ai_chat_sessions(id) ON DELETE CASCADE,
  role           VARCHAR(10) NOT NULL CHECK (role IN ('user', 'assistant')),
  content        TEXT NOT NULL DEFAULT '',
  type           VARCHAR(50),
  data           JSONB,
  missing_fields JSONB,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ai_chat_messages_session ON ai_chat_messages(session_id, id ASC);

-- ─── Business Profiles & Chunks (migration 010) ────────────────────────
-- Production dùng pgvector (migration 010). Bootstrap test dùng JSONB để
-- chạy được trên postgres thuần (không cần extension pgvector).
CREATE TABLE IF NOT EXISTS business_profiles (
  id              BIGSERIAL PRIMARY KEY,
  user_id         BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  company_name    VARCHAR(255),
  industry        VARCHAR(100),
  products        TEXT,
  target_audience TEXT,
  tone            VARCHAR(50) DEFAULT 'professional',
  brand_color     VARCHAR(7),
  extra_context   TEXT,
  created_at      TIMESTAMPTZ DEFAULT NOW(),
  updated_at      TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT uq_business_profile_user UNIQUE (user_id)
);
CREATE INDEX IF NOT EXISTS idx_business_profiles_user ON business_profiles(user_id);

CREATE TABLE IF NOT EXISTS business_profile_chunks (
  id          BIGSERIAL PRIMARY KEY,
  user_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  chunk_text  TEXT NOT NULL,
  embedding   JSONB,
  metadata    JSONB DEFAULT '{}',
  created_at  TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_bpc_user ON business_profile_chunks(user_id);

-- ─── Zalo Groups (migration 062) ───────────────────────────────────────
CREATE TABLE IF NOT EXISTS zalo_groups (
  id               BIGSERIAL PRIMARY KEY,
  id_zalo_setting  BIGINT NOT NULL REFERENCES zalo_settings(id) ON DELETE CASCADE,
  group_id         VARCHAR(100) NOT NULL,
  group_name       VARCHAR(255),
  member_count     INTEGER DEFAULT 0,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_zalo_groups_setting ON zalo_groups(id_zalo_setting);

-- ─── Diagnostic Runs & Messages (migration 047) ────────────────────────
CREATE TABLE IF NOT EXISTS diagnostic_runs (
  id                     BIGSERIAL    PRIMARY KEY,
  channel                VARCHAR(30)  NOT NULL,
  account_id             BIGINT       REFERENCES zalo_settings(id) ON DELETE SET NULL,
  message_text           TEXT         NOT NULL,
  inter_message_delay_ms INT          NOT NULL DEFAULT 5000,
  status                 VARCHAR(20)  NOT NULL DEFAULT 'running',
  total_count            INT          NOT NULL DEFAULT 0,
  sent_count             INT          NOT NULL DEFAULT 0,
  failed_count           INT          NOT NULL DEFAULT 0,
  created_by             BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at             TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  completed_at           TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS diagnostic_messages (
  id            BIGSERIAL    PRIMARY KEY,
  run_id        BIGINT       NOT NULL REFERENCES diagnostic_runs(id) ON DELETE CASCADE,
  seq           INT          NOT NULL,
  recipient     VARCHAR(100) NOT NULL,
  status        VARCHAR(20)  NOT NULL DEFAULT 'pending',
  sent_at       TIMESTAMPTZ,
  delay_ms      INT,
  error_code    VARCHAR(100),
  error_message TEXT,
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_diagnostic_messages_run ON diagnostic_messages(run_id, seq);

-- ─── Cột do ALTER TABLE trong migration thêm vào ─────────────────────────
-- bootstrap.sql dựng bảng theo hình dạng BAN ĐẦU của chúng; những cột được
-- thêm bằng ALTER TABLE ở migration sau đó thì không có. Bảng tồn tại nhưng
-- thiếu cột là kiểu lỗi khó thấy: đếm bảng thấy đủ, mà truy vấn vẫn vỡ.
--
-- Đã gặp thật: hộp thư trả 500 "column wm.is_read does not exist" dù
-- webchat_messages đã có sẵn trong file này.
--
-- Danh sách dưới đây do scripts/checkBootstrapColumns.js dò ra bằng cách quét
-- mọi ALTER TABLE ... ADD COLUMN trong migrations/ rồi đối chiếu với DB test.
-- Thêm cột mới cho bảng cũ ở migration thì nhớ chạy lại script đó.

ALTER TABLE ai_chat_sessions
  ADD COLUMN IF NOT EXISTS wizard_state JSONB;

ALTER TABLE business_profiles
  ADD COLUMN logo_url TEXT;

ALTER TABLE chatbot_settings
  ADD COLUMN IF NOT EXISTS system_instruction TEXT;

ALTER TABLE chatbot_zalo_account_settings
  ADD COLUMN IF NOT EXISTS id_chatbot BIGINT REFERENCES custom_chatbots(id) ON DELETE SET NULL;

-- Migration 160 (drift phát hiện khi làm PLAN_VA_BAT_TAT_AI_2026-09-28 PR-B mục 5): bootstrap.sql
-- có cột id_chatbot (ALTER ngay trên) nhưng CHƯA BAO GIỜ mirror việc đổi UNIQUE constraint — CREATE
-- TABLE gốc (uq_chatbot_zalo_account) vẫn chỉ (id_user, id_zalo_setting), nên setEnabled()'s
-- ON CONFLICT (id_user, id_zalo_setting, id_chatbot) luôn ném lỗi "no unique or exclusion
-- constraint" trên DB test thật — chỉ không lộ ra vì mọi test trước giờ mock db.query, chưa có
-- integration test nào chạm write path này.
ALTER TABLE chatbot_zalo_account_settings
  DROP CONSTRAINT IF EXISTS uq_chatbot_zalo_account;
ALTER TABLE chatbot_zalo_account_settings
  ADD CONSTRAINT uq_chatbot_zalo_account_chatbot UNIQUE (id_user, id_zalo_setting, id_chatbot);

ALTER TABLE diagnostic_messages
  ADD COLUMN IF NOT EXISTS dry_run BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE diagnostic_messages
  ADD COLUMN IF NOT EXISTS wait_ms INT, ADD COLUMN IF NOT EXISTS wait_reason VARCHAR(40), ADD COLUMN IF NOT EXISTS lookup_ms INT, ADD COLUMN IF NOT EXISTS send_ms INT, ADD COLUMN IF NOT EXISTS attempts INT, ADD COLUMN IF NOT EXISTS error_category VARCHAR(60), ADD COLUMN IF NOT EXISTS resolved_uid VARCHAR(64), ADD COLUMN IF NOT EXISTS zalo_name VARCHAR(255);

ALTER TABLE diagnostic_runs
  ADD COLUMN IF NOT EXISTS mode VARCHAR(20) NOT NULL DEFAULT 'fast', ADD COLUMN IF NOT EXISTS policy_snapshot JSONB, ADD COLUMN IF NOT EXISTS skipped_count INT NOT NULL DEFAULT 0;

ALTER TABLE landing_page_templates
  ADD COLUMN IF NOT EXISTS is_public BOOLEAN DEFAULT false;

ALTER TABLE landing_page_templates
  ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE landing_pages
  ADD COLUMN IF NOT EXISTS template_id INTEGER REFERENCES landing_page_templates(id);

ALTER TABLE topup_grants
  ADD COLUMN IF NOT EXISTS reminder_count INTEGER NOT NULL DEFAULT 0;

ALTER TABLE webchat_messages
  ADD COLUMN IF NOT EXISTS is_read BOOLEAN DEFAULT false;

ALTER TABLE webchat_messages
  ADD COLUMN IF NOT EXISTS read_at TIMESTAMPTZ;

-- ─── Cột từ schema production gốc (uknow_campaign_schema.sql) & migrations ───
ALTER TABLE campaign_customers
  ADD COLUMN IF NOT EXISTS source_node_id BIGINT;

ALTER TABLE campaign_nodes
  ADD COLUMN IF NOT EXISTS parallel_group_id VARCHAR(50),
  ADD COLUMN IF NOT EXISTS id_message_sequence BIGINT,
  ADD COLUMN IF NOT EXISTS id_email_setting BIGINT,
  ADD COLUMN IF NOT EXISTS id_zalo_setting BIGINT,
  ADD COLUMN IF NOT EXISTS id_zalo_group BIGINT,
  ADD COLUMN IF NOT EXISTS total_entered INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_completed INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_failed INTEGER DEFAULT 0;

ALTER TABLE campaign_run_recipient_steps
  ADD COLUMN IF NOT EXISTS first_seen_at TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS first_step_sent_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS next_due_at TIMESTAMPTZ;

ALTER TABLE email_messages
  ADD COLUMN IF NOT EXISTS id_execution BIGINT,
  ADD COLUMN IF NOT EXISTS id_sequence BIGINT,
  ADD COLUMN IF NOT EXISTS id_enrollment BIGINT,
  ADD COLUMN IF NOT EXISTS queued_at TIMESTAMP,
  ADD COLUMN IF NOT EXISTS bounced_at TIMESTAMP,
  ADD COLUMN IF NOT EXISTS bounce_reason TEXT,
  ADD COLUMN IF NOT EXISTS error_message TEXT;

ALTER TABLE login_history
  ADD COLUMN IF NOT EXISTS device_type VARCHAR(50),
  ADD COLUMN IF NOT EXISTS browser VARCHAR(100),
  ADD COLUMN IF NOT EXISTS os VARCHAR(100),
  ADD COLUMN IF NOT EXISTS country VARCHAR(100),
  ADD COLUMN IF NOT EXISTS city VARCHAR(100);

ALTER TABLE refresh_tokens
  ADD COLUMN IF NOT EXISTS last_used_at TIMESTAMPTZ;

ALTER TABLE template_files
  ADD COLUMN IF NOT EXISTS template_id INTEGER;

ALTER TABLE zalo_settings
  ADD COLUMN IF NOT EXISTS zalo_personal_outbound_per_hour_limit INTEGER,
  ADD COLUMN IF NOT EXISTS zalo_personal_outbound_delay_min_ms INTEGER,
  ADD COLUMN IF NOT EXISTS zalo_personal_outbound_delay_max_ms INTEGER;

ALTER TABLE zalo_unreachable_phones
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE verification_codes
  ADD COLUMN IF NOT EXISTS user_id BIGINT;

ALTER TABLE knowledge_bases
  ADD COLUMN IF NOT EXISTS embedding_model VARCHAR(50) DEFAULT 'gemini-embedding-004';

ALTER TABLE email_messages
  ADD COLUMN IF NOT EXISTS is_preview BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE zalo_messages
  ADD COLUMN IF NOT EXISTS is_preview BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE email_messages
  ADD COLUMN IF NOT EXISTS bounce_type VARCHAR(10),
  ADD COLUMN IF NOT EXISTS bounce_code VARCHAR(15),
  ADD COLUMN IF NOT EXISTS bounce_detected_via VARCHAR(10);

-- ─── Migration 178: Wave 2 send_quota_reservations ───────────────────────────
CREATE TABLE IF NOT EXISTS send_quota_reservations (
  id BIGSERIAL PRIMARY KEY,
  reservation_key VARCHAR(191) NOT NULL UNIQUE,
  request_fingerprint VARCHAR(64) NOT NULL,
  fingerprint_version VARCHAR(10) NOT NULL DEFAULT 'v1',
  billing_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  actor_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
  membership_id BIGINT REFERENCES user_members(id) ON DELETE SET NULL,
  channel VARCHAR(10) NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  is_metered BOOLEAN NOT NULL DEFAULT true,
  wallet_item_key VARCHAR(50),
  wallet_quantity INTEGER NOT NULL DEFAULT 0 CHECK (wallet_quantity >= 0),
  source_type VARCHAR(50) NOT NULL,
  source_ref JSONB NOT NULL DEFAULT '{}',
  status VARCHAR(20) NOT NULL,
  vn_day_start TIMESTAMPTZ NOT NULL,
  vn_day_end TIMESTAMPTZ NOT NULL,
  cycle_start TIMESTAMPTZ,
  cycle_end TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  provider_reference VARCHAR(255),
  failure_code VARCHAR(100),
  response_snapshot JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  sending_at TIMESTAMPTZ,
  consumed_at TIMESTAMPTZ,
  released_at TIMESTAMPTZ,
  uncertain_at TIMESTAMPTZ,
  CONSTRAINT chk_sqr_channel CHECK (channel IN ('email', 'zalo', 'telegram', 'whatsapp')),
  CONSTRAINT chk_sqr_status CHECK (status IN ('reserved', 'sending', 'consumed', 'released', 'uncertain')),
  CONSTRAINT chk_sqr_wallet_quantity CHECK (wallet_quantity <= quantity),
  CONSTRAINT chk_sqr_fingerprint CHECK (request_fingerprint ~ '^[0-9a-f]{64}$'),
  CONSTRAINT chk_sqr_wallet_item_key CHECK ((wallet_quantity > 0 AND wallet_item_key IN ('emails', 'zalo_messages', 'telegram_messages', 'whatsapp_messages')) OR (wallet_quantity = 0 AND wallet_item_key IS NULL)),
  CONSTRAINT chk_sqr_metered_wallet CHECK (is_metered = true OR wallet_quantity = 0),
  CONSTRAINT chk_sqr_response_snapshot_size CHECK (response_snapshot IS NULL OR octet_length(response_snapshot::text) <= 4096)
);

CREATE INDEX IF NOT EXISTS idx_sqr_billing_day
  ON send_quota_reservations (billing_user_id, status, vn_day_start, vn_day_end)
  WHERE is_metered = true;

CREATE INDEX IF NOT EXISTS idx_sqr_billing_cycle
  ON send_quota_reservations (billing_user_id, channel, status, cycle_start, cycle_end)
  WHERE is_metered = true;

CREATE INDEX IF NOT EXISTS idx_sqr_employee
  ON send_quota_reservations (billing_user_id, actor_user_id, channel, status, vn_day_start, vn_day_end)
  WHERE actor_user_id IS NOT NULL AND is_metered = true;

CREATE INDEX IF NOT EXISTS idx_sqr_sweeper
  ON send_quota_reservations (status, expires_at)
  WHERE status IN ('reserved', 'sending');

CREATE INDEX IF NOT EXISTS idx_sqr_wallet
  ON send_quota_reservations (billing_user_id, wallet_item_key, status)
  WHERE wallet_quantity > 0 AND status IN ('reserved', 'sending', 'uncertain');

ALTER TABLE email_messages
  ADD COLUMN IF NOT EXISTS quota_reservation_id BIGINT;
CREATE UNIQUE INDEX IF NOT EXISTS uq_em_quota_reservation_id
  ON email_messages (quota_reservation_id)
  WHERE quota_reservation_id IS NOT NULL;

ALTER TABLE zalo_messages
  ADD COLUMN IF NOT EXISTS quota_reservation_id BIGINT;
CREATE UNIQUE INDEX IF NOT EXISTS uq_zm_quota_reservation_id
  ON zalo_messages (quota_reservation_id)
  WHERE quota_reservation_id IS NOT NULL;

ALTER TABLE zalo_personal_messages
  ADD COLUMN IF NOT EXISTS quota_reservation_id BIGINT;
CREATE UNIQUE INDEX IF NOT EXISTS uq_zpm_quota_reservation_id
  ON zalo_personal_messages (quota_reservation_id)
  WHERE quota_reservation_id IS NOT NULL;

ALTER TABLE usage_logs
  ADD COLUMN IF NOT EXISTS quota_reservation_id BIGINT;
CREATE UNIQUE INDEX IF NOT EXISTS uq_ul_quota_reservation_id
  ON usage_logs (quota_reservation_id)
  WHERE quota_reservation_id IS NOT NULL;

-- ─── Migration 181: affiliate_revenue_events ─────────────────────────────
CREATE TABLE IF NOT EXISTS affiliate_revenue_events (
  id                BIGSERIAL PRIMARY KEY,
  referrer_user_id  BIGINT        NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  buyer_user_id     BIGINT        NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  order_id          INTEGER       NOT NULL UNIQUE REFERENCES orders(id) ON DELETE RESTRICT,
  amount            NUMERIC(12,2) NOT NULL,
  month_key         CHAR(7)       NOT NULL,
  created_at        TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_are_referrer_month ON affiliate_revenue_events (referrer_user_id, month_key);
CREATE INDEX IF NOT EXISTS idx_are_buyer_user_id  ON affiliate_revenue_events (buyer_user_id);

-- ─── Migration 182: campaign_run_recipient_steps_backup_182 ─────────────
CREATE TABLE IF NOT EXISTS campaign_run_recipient_steps_backup_182 (
  id                  BIGSERIAL PRIMARY KEY,
  migration_batch_id  UUID NOT NULL,
  source_id           BIGINT NOT NULL,
  id_run              BIGINT,
  source_row          JSONB NOT NULL,
  backed_up_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── Migration 183: affiliate_periods + affiliate_ledger ────────────────
CREATE TABLE IF NOT EXISTS affiliate_periods (
  id                BIGSERIAL PRIMARY KEY,
  referrer_user_id  BIGINT        NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  month_key         CHAR(7)       NOT NULL,
  gross_revenue     NUMERIC(12,2) NOT NULL,
  tier_level        SMALLINT      NOT NULL,
  rate_percent      SMALLINT      NOT NULL,
  commission_amount NUMERIC(12,2) NOT NULL,
  closed_at         TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  UNIQUE (referrer_user_id, month_key)
);

CREATE TABLE IF NOT EXISTS affiliate_ledger (
  id          BIGSERIAL PRIMARY KEY,
  user_id     BIGINT        NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  entry_type  VARCHAR(20)   NOT NULL CHECK (entry_type IN ('commission','withdrawal','adjustment')),
  amount      NUMERIC(12,2) NOT NULL,
  ref_type    VARCHAR(20),
  ref_id      BIGINT,
  note        TEXT,
  created_at  TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_affiliate_ledger_user ON affiliate_ledger (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_affiliate_periods_month ON affiliate_periods (month_key);

-- ─── Migration 184: affiliate_withdrawals ───────────────────────────────
CREATE TABLE IF NOT EXISTS affiliate_withdrawals (
  id                    BIGSERIAL PRIMARY KEY,
  user_id               BIGINT        NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  partner_type          VARCHAR(10)   NOT NULL DEFAULT 'personal'
    CHECK (partner_type IN ('personal', 'company')),
  amount_gross          NUMERIC(12,2) NOT NULL,
  tax_amount            NUMERIC(12,2) NOT NULL,
  amount_net            NUMERIC(12,2) NOT NULL,
  full_name             VARCHAR(255)  NOT NULL,
  tax_code              VARCHAR(20),
  bank_name             VARCHAR(255)  NOT NULL,
  bank_account_number   VARCHAR(50)   NOT NULL,
  bank_account_name     VARCHAR(255)  NOT NULL,
  id_card_number_enc    TEXT,
  id_card_issued_date   DATE,
  id_card_issued_place  VARCHAR(255),
  company_name          VARCHAR(255),
  company_address       TEXT,
  invoice_reference     VARCHAR(100),
  status                VARCHAR(20)   NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','paid','rejected')),
  requested_at          TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  processed_at          TIMESTAMPTZ,
  processed_by          BIGINT REFERENCES users(id) ON DELETE SET NULL,
  note                  TEXT
);
CREATE INDEX IF NOT EXISTS idx_affiliate_withdrawals_user
  ON affiliate_withdrawals (user_id, requested_at DESC);
CREATE INDEX IF NOT EXISTS idx_affiliate_withdrawals_status
  ON affiliate_withdrawals (status, requested_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_affiliate_withdrawals_one_pending
  ON affiliate_withdrawals (user_id) WHERE status = 'pending';

-- ─── Migration 185: custom_chatbots.response_style ──────────────────────
ALTER TABLE custom_chatbots
  ADD COLUMN IF NOT EXISTS response_style VARCHAR(20) DEFAULT 'friendly';

-- ─── Migration 187: user_consents (Nghị định 330/2026/NĐ-CP) ──────────
CREATE TABLE IF NOT EXISTS user_consents (
  id               BIGSERIAL PRIMARY KEY,
  user_id          BIGINT       NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  purpose          VARCHAR(40)  NOT NULL,
  granted          BOOLEAN      NOT NULL,
  document_version VARCHAR(20)  NOT NULL,
  document_hash    CHAR(64),
  source           VARCHAR(30)  NOT NULL,
  ip_address       VARCHAR(64),
  user_agent       TEXT,
  created_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_user_consents_user_purpose ON user_consents (user_id, purpose, created_at DESC);

-- ─── Migration 201: configurable super-admin menu layout ──────────────
CREATE TABLE IF NOT EXISTS admin_menu_layouts (
  scope       VARCHAR(32) PRIMARY KEY,
  categories  JSONB       NOT NULL DEFAULT '[]'::jsonb,
  updated_by  BIGINT      REFERENCES users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- Migration 258: link ngoài (YouTube/link bất kỳ) trong menu khách — chỉ scope app_user dùng.
  links       JSONB       NOT NULL DEFAULT '[]'::jsonb,
  CONSTRAINT admin_menu_layouts_scope_check CHECK (scope IN ('super_admin', 'app_user')),
  CONSTRAINT admin_menu_layouts_categories_array_check CHECK (jsonb_typeof(categories) = 'array'),
  CONSTRAINT admin_menu_layouts_links_array_check CHECK (jsonb_typeof(links) = 'array')
);

-- ─── Migration 203: editable welcome email ───────────────────────────
CREATE TABLE IF NOT EXISTS system_email_templates (
  template_key VARCHAR(64) PRIMARY KEY,
  subject      TEXT        NOT NULL,
  body_html    TEXT        NOT NULL,
  updated_by   BIGINT      REFERENCES users(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- Migration 206: nới CHECK cho 2 thư hạn gói mới (plan_expiring, plan_expired) — super admin
  -- sửa được nội dung, giống thư welcome đã có từ 203.
  CONSTRAINT system_email_templates_key_check CHECK (template_key IN ('welcome', 'plan_expiring', 'plan_expired'))
);

-- ─── Migration 207: super admin tự đặt lịch nhắc hạn gói ──────────────
CREATE TABLE IF NOT EXISTS subscription_reminder_settings (
  id          BOOLEAN     PRIMARY KEY DEFAULT TRUE CHECK (id),
  days_before INTEGER[]   NOT NULL DEFAULT '{7,3}',
  -- Migration 299: mốc nhắc riêng cho gói năm (days_before = gói tháng).
  days_before_yearly INTEGER[] NOT NULL DEFAULT '{30,7,3}',
  updated_by  BIGINT      REFERENCES users(id) ON DELETE SET NULL,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
INSERT INTO subscription_reminder_settings (id) VALUES (TRUE) ON CONFLICT (id) DO NOTHING;

-- ─── Telegram cá nhân (migration 050_create_telegram_accounts.sql — đánh nhầm số, đúng ra 205,
-- xem ghi chú grandfather trong migrationNumbering.util.spec.js) ─────────────────────────────
-- Mirror nguyên văn từ file migration (fe86e428, 11/09/2026), chỉ đổi IF NOT EXISTS thành
-- CREATE thường theo phong cách bootstrap. Bốn bảng, 11+8+15+11 = 45 cột.
CREATE TABLE telegram_accounts (
    id SERIAL PRIMARY KEY,
    id_user INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    telegram_user_id BIGINT NOT NULL,
    phone VARCHAR(32),
    first_name VARCHAR(255),
    last_name VARCHAR(255),
    username VARCHAR(255),
    is_active BOOLEAN DEFAULT true,
    last_activity_at TIMESTAMP WITH TIME ZONE,
    -- session_string placeholder dropped by migration 218 (was a
    -- never-populated TEXT column from migration 212). The real
    -- Telegram session state now lives in `telegram_session_state.state`
    -- (encrypted JSONB blob), added in migration 217.
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(telegram_user_id),
    UNIQUE(id_user, telegram_user_id)
);
CREATE INDEX idx_telegram_accounts_user ON telegram_accounts(id_user);
CREATE INDEX idx_telegram_accounts_active ON telegram_accounts(id_user, is_active);

-- ─── Telegram mtcute session storage (migration 217) ─────────────────────
-- Mirror nguyên văn từ file migration 217_telegram_session_state.sql.
-- Một bảng duy nhất thay cho file SQLite `.telegram-sessions/<key>/client.session`.
-- Mỗi row = một Telegram account, blob JSONB chứa TOÀN BỘ mtcute state
-- (kv + authKeys + peers + refMessages + self + primaryDcs) đã được mã hoá
-- AES-256-GCM bằng cùng helper `encryptBaileysBlob` mà WhatsApp đang dùng
-- (key = SMTP_SECRET_KEY). Opaque đối với Postgres — schema thuộc @mtcute/core.
CREATE TABLE IF NOT EXISTS telegram_session_state (
  telegram_user_id BIGINT PRIMARY KEY
    REFERENCES telegram_accounts(telegram_user_id)
    ON DELETE CASCADE,
  state              JSONB        NOT NULL,
  schema_version     INTEGER      NOT NULL DEFAULT 1,
  updated_at         TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE telegram_session_state IS
  'One row per Telegram account. AES-256-GCM-encrypted JSONB blob holding the entire mtcute StorageProvider state (kv, authKeys, peers, refMessages, self, primaryDcs). Replaces the on-disk SQLite file at .telegram-sessions/<storageKey>/client.session as the source of truth.';
COMMENT ON COLUMN telegram_session_state.state IS
  'JSONB blob of the entire mtcute auth state, wrapped as { enc: "enc:v1:..." } at the service layer. Opaque to Postgres — schema lives in @mtcute/core.';
COMMENT ON COLUMN telegram_session_state.schema_version IS
  'Bumped when the in-memory state shape produced by `telegramMtProtoStorage.js` changes in a non-backwards-compatible way. Lets future readers detect and reject old-format blobs instead of silently mis-loading them.';

CREATE INDEX IF NOT EXISTS idx_telegram_session_state_updated
  ON telegram_session_state(updated_at DESC);

CREATE TABLE telegram_chatbot_settings (
    id SERIAL PRIMARY KEY,
    id_telegram_account INTEGER NOT NULL REFERENCES telegram_accounts(id) ON DELETE CASCADE,
    id_chatbot INTEGER NOT NULL REFERENCES custom_chatbots(id) ON DELETE CASCADE,
    is_enabled BOOLEAN DEFAULT false,
    is_enabled_dm BOOLEAN DEFAULT true,
    is_enabled_group BOOLEAN DEFAULT false,
    chatbot_system_instruction TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(id_telegram_account, id_chatbot)
);
CREATE INDEX idx_telegram_settings_account ON telegram_chatbot_settings(id_telegram_account);
CREATE INDEX idx_telegram_settings_chatbot ON telegram_chatbot_settings(id_chatbot);
CREATE INDEX idx_telegram_settings_enabled ON telegram_chatbot_settings(id_chatbot) WHERE is_enabled = true;

CREATE TABLE telegram_personal_conversations (
    id SERIAL PRIMARY KEY,
    id_user INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    id_telegram_account INTEGER NOT NULL REFERENCES telegram_accounts(id) ON DELETE CASCADE,
    external_id VARCHAR(128) NOT NULL,
    display_name VARCHAR(255),
    visitor_name VARCHAR(255),
    visitor_info JSONB DEFAULT '{}',
    id_chatbot INTEGER REFERENCES custom_chatbots(id) ON DELETE SET NULL,
    ai_paused BOOLEAN DEFAULT false,
    ai_paused_at TIMESTAMP WITH TIME ZONE,
    status VARCHAR(16) DEFAULT 'open',
    started_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    last_message_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(id_telegram_account, external_id, status)
);
CREATE INDEX idx_telegram_conv_user ON telegram_personal_conversations(id_user);
CREATE INDEX idx_telegram_conv_account_peer ON telegram_personal_conversations(id_telegram_account, external_id);
CREATE INDEX idx_telegram_conv_chatbot ON telegram_personal_conversations(id_chatbot);

CREATE TABLE telegram_personal_messages (
    id SERIAL PRIMARY KEY,
    id_conversation INTEGER NOT NULL REFERENCES telegram_personal_conversations(id) ON DELETE CASCADE,
    id_user INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    external_message_id VARCHAR(64),
    role VARCHAR(16) NOT NULL CHECK (role IN ('visitor', 'bot', 'agent', 'system')),
    content TEXT,
    message_type VARCHAR(16) DEFAULT 'text',
    attachments JSONB DEFAULT '[]',
    metadata JSONB DEFAULT '{}',
    is_read BOOLEAN DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX idx_telegram_msg_conv ON telegram_personal_messages(id_conversation, created_at DESC);
CREATE INDEX idx_telegram_msg_user ON telegram_personal_messages(id_user);

-- ─── Forms & Form Submissions (migration 216_forms_and_submissions.sql) ───────
CREATE TABLE IF NOT EXISTS forms (
  id                  BIGSERIAL PRIMARY KEY,
  workspace_owner_id  BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_by_user_id  BIGINT REFERENCES users(id) ON DELETE SET NULL,
  public_key          VARCHAR(32) NOT NULL UNIQUE,
  title               VARCHAR(200) NOT NULL,
  description         TEXT,
  fields              JSONB NOT NULL DEFAULT '[]'::jsonb,
  settings            JSONB NOT NULL DEFAULT '{}'::jsonb,
  booking_config      JSONB,
  payment_config      JSONB,
  theme               JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_published        BOOLEAN NOT NULL DEFAULT FALSE,
  admin_disabled_at   TIMESTAMPTZ,
  landing_page_id     BIGINT REFERENCES landing_pages(id) ON DELETE SET NULL,
  product_id          INTEGER REFERENCES products(id) ON DELETE SET NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT forms_fields_array_check CHECK (jsonb_typeof(fields) = 'array')
);
CREATE INDEX IF NOT EXISTS idx_forms_landing_page_id ON forms (landing_page_id)
  WHERE landing_page_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_forms_product_id ON forms (product_id)
  WHERE product_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS form_submissions (
  id                   BIGSERIAL PRIMARY KEY,
  form_id              BIGINT NOT NULL REFERENCES forms(id) ON DELETE CASCADE,
  workspace_owner_id   BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  access_token         VARCHAR(64) NOT NULL UNIQUE,
  answers              JSONB NOT NULL DEFAULT '{}'::jsonb,
  respondent_name      VARCHAR(255),
  respondent_email     VARCHAR(255),
  respondent_phone     VARCHAR(50),
  marketing_consent    BOOLEAN,
  status               VARCHAR(20) NOT NULL DEFAULT 'submitted',
  appointment_at       TIMESTAMPTZ,
  confirmation_sent_at TIMESTAMPTZ,
  reminder_sent_at     TIMESTAMPTZ,
  payment_code         VARCHAR(16),
  payment_amount       BIGINT,
  payment_snapshot     JSONB,
  hold_expires_at      TIMESTAMPTZ,
  payer_reported_paid_at TIMESTAMPTZ,
  payment_receipt_key  TEXT,
  payment_receipt_uploaded_at TIMESTAMPTZ,
  payment_receipt_waived_reason VARCHAR(40),
  payment_receipt_upload_count SMALLINT NOT NULL DEFAULT 0,
  paid_confirmed_at    TIMESTAMPTZ,
  paid_confirmed_by    BIGINT REFERENCES users(id) ON DELETE SET NULL,
  submitter_ip_hash    VARCHAR(64),
  landing_page_slug    VARCHAR(255),
  utm_source           VARCHAR(255),
  utm_medium           VARCHAR(255),
  utm_campaign         VARCHAR(255),
  utm_content          VARCHAR(255),
  utm_term             VARCHAR(255),
  unsubscribe_token    UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  consent_withdrawn_at TIMESTAMPTZ,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT form_submissions_status_check
    CHECK (status IN ('submitted', 'pending_payment', 'confirmed', 'cancelled'))
);

CREATE INDEX IF NOT EXISTS idx_forms_owner ON forms (workspace_owner_id);
CREATE INDEX IF NOT EXISTS idx_forms_public_key ON forms (public_key);
CREATE INDEX IF NOT EXISTS idx_form_submissions_form_created ON form_submissions (form_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_form_submissions_owner ON form_submissions (workspace_owner_id);
CREATE INDEX IF NOT EXISTS idx_form_submissions_slot ON form_submissions (form_id, appointment_at) WHERE appointment_at IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_form_submissions_payment_code ON form_submissions (workspace_owner_id, payment_code) WHERE payment_code IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_form_submissions_owner_landing ON form_submissions (workspace_owner_id, landing_page_slug)
  WHERE landing_page_slug IS NOT NULL;
-- Mirror migration 301 (PR-7b): chốt đồng ý (PR-2) tra bài nộp theo email / 9 số cuối SĐT cho từng người nhận.
CREATE INDEX IF NOT EXISTS idx_form_submissions_owner_email_key ON form_submissions (workspace_owner_id, (LOWER(respondent_email)));
CREATE INDEX IF NOT EXISTS idx_form_submissions_owner_phone_key ON form_submissions (workspace_owner_id, (RIGHT(regexp_replace(respondent_phone, '[^0-9]', '', 'g'), 9)));


-- --- Migration 228: notification_templates (super admin save-as) ------------
CREATE TABLE IF NOT EXISTS notification_templates (
  id                   SERIAL PRIMARY KEY,
  type_key             VARCHAR(32)  NOT NULL,
  slug                 VARCHAR(64)  NOT NULL,
  name                 VARCHAR(120) NOT NULL,
  description          TEXT,
  subject              VARCHAR(200) NOT NULL,
  body_html            TEXT         NOT NULL,
  is_active            BOOLEAN      NOT NULL DEFAULT TRUE,
  schedule_type        VARCHAR(16)  NOT NULL DEFAULT 'now',
  scheduled_at         TIMESTAMPTZ,
  recurrence_pattern   VARCHAR(16),
  recurrence_end_date  TIMESTAMPTZ,
  last_dispatched_at   TIMESTAMPTZ,
  created_by           INTEGER      REFERENCES users(id) ON DELETE SET NULL,
  created_at           TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  CONSTRAINT notification_templates_type_check
    CHECK (type_key IN ('maintenance','announcement','promotion','warning','reminder','security')),
  CONSTRAINT notification_templates_schedule_check
    CHECK (schedule_type IN ('now','scheduled','recurring')),
  CONSTRAINT notification_templates_recurrence_check
    CHECK (recurrence_pattern IS NULL
        OR recurrence_pattern IN ('daily','weekly','monthly')),
  CONSTRAINT notification_templates_slug_unique UNIQUE (type_key, slug)
);

CREATE INDEX IF NOT EXISTS idx_notification_templates_type_active
  ON notification_templates(type_key) WHERE is_active = TRUE;

CREATE INDEX IF NOT EXISTS idx_notification_templates_due
  ON notification_templates(schedule_type, scheduled_at)
  WHERE schedule_type IN ('scheduled','recurring') AND is_active = TRUE;

-- --- Migration 230: system_payment_accounts (cấu hình TK nhận thanh toán) ---
CREATE TABLE IF NOT EXISTS system_payment_accounts (
  id SERIAL PRIMARY KEY,
  is_active BOOLEAN NOT NULL DEFAULT true,
  account_name TEXT NOT NULL,
  account_number TEXT NOT NULL,
  bank_bin TEXT NOT NULL,
  bank_name TEXT NOT NULL,
  is_default BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_bank_bin_format CHECK (bank_bin ~ '^[0-9]{6}$'),
  CONSTRAINT chk_account_number_format CHECK (account_number ~ '^[0-9]{6,19}$')
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_system_payment_accounts_default
  ON system_payment_accounts (is_default)
  WHERE is_default = true;

CREATE INDEX IF NOT EXISTS idx_system_payment_accounts_active
  ON system_payment_accounts (is_active, is_default DESC);

-- --- Migration 236: user_daily_send_limit (giới hạn gửi/ngày do người dùng tự đặt, theo tài khoản gửi) ---
ALTER TABLE email_settings
  ADD COLUMN IF NOT EXISTS user_daily_send_limit INTEGER NULL;
ALTER TABLE zalo_settings
  ADD COLUMN IF NOT EXISTS user_daily_send_limit INTEGER NULL;

CREATE INDEX IF NOT EXISTS idx_email_messages_setting_sent
  ON email_messages (id_email_setting, sent_at)
  WHERE id_email_setting IS NOT NULL AND NOT is_preview;
CREATE INDEX IF NOT EXISTS idx_zalo_messages_account_sent
  ON zalo_messages (account_id, sent_at)
  WHERE account_id IS NOT NULL AND NOT is_preview;

-- --- Migration 239: workspace_owner_id for email_messages and zalo_messages ---
ALTER TABLE email_messages ADD COLUMN IF NOT EXISTS workspace_owner_id BIGINT REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE zalo_messages  ADD COLUMN IF NOT EXISTS workspace_owner_id BIGINT REFERENCES users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_email_messages_owner_sent ON email_messages(workspace_owner_id, sent_at);
CREATE INDEX IF NOT EXISTS idx_zalo_messages_owner_sent  ON zalo_messages(workspace_owner_id, sent_at);

-- --- Migration 241: actor_user_id for email_messages and zalo_messages ---
ALTER TABLE email_messages ADD COLUMN IF NOT EXISTS actor_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE zalo_messages  ADD COLUMN IF NOT EXISTS actor_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_email_messages_owner_actor_sent ON email_messages(workspace_owner_id, actor_user_id, sent_at);
CREATE INDEX IF NOT EXISTS idx_zalo_messages_owner_actor_sent  ON zalo_messages(workspace_owner_id, actor_user_id, sent_at);

-- --- Migration 253: orders 'refunded' + cột ghi nhận hoàn tiền + affiliate_revenue_events.reversed_at ---
-- (CHECK orders_status_check đã thêm 'refunded' ngay tại CREATE TABLE orders ở trên.)
ALTER TABLE orders ADD COLUMN IF NOT EXISTS refunded_at   TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS refunded_by   BIGINT REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS refund_reason TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS refund_meta   JSONB;
ALTER TABLE affiliate_revenue_events ADD COLUMN IF NOT EXISTS reversed_at TIMESTAMPTZ;

-- --- Migration 254: index cho cửa sổ chống trùng liên-run, khoá theo id_node (PR-7b, SỬA lần 3) ---
CREATE INDEX IF NOT EXISTS idx_email_messages_node_recipient_step_created
  ON email_messages (id_node, lower(btrim(recipient_email)), email_step, created_at)
  WHERE status IN ('sent', 'delivered', 'opened', 'clicked');

CREATE INDEX IF NOT EXISTS idx_zalo_messages_node_channel_created
  ON zalo_messages (id_node, channel, created_at)
  WHERE (tracking_metadata->>'status') = 'sent';

-- --- Migration 266: channel_disconnect_alerts (P3 PLAN_TG_WA_DAY_DU) ---
CREATE TABLE IF NOT EXISTS channel_disconnect_alerts (
  channel            VARCHAR(20)  NOT NULL CHECK (channel IN ('zalo_personal', 'telegram', 'whatsapp')),
  account_ref        VARCHAR(255) NOT NULL,
  id_user            BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  account_label      VARCHAR(255),
  disconnected_since TIMESTAMPTZ,
  last_alerted_at    TIMESTAMPTZ,
  updated_at         TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  PRIMARY KEY (channel, account_ref)
);
CREATE INDEX IF NOT EXISTS idx_channel_disconnect_alerts_user ON channel_disconnect_alerts (id_user);

-- --- Migration 267: tran gui/ngay + toc do gui theo tai khoan Telegram/WhatsApp (P4 PLAN_TG_WA_DAY_DU) ---
ALTER TABLE telegram_accounts
  ADD COLUMN IF NOT EXISTS user_daily_send_limit INTEGER NULL,
  ADD COLUMN IF NOT EXISTS outbound_delay_min_ms INTEGER NULL,
  ADD COLUMN IF NOT EXISTS outbound_delay_max_ms INTEGER NULL;
CREATE TABLE IF NOT EXISTS whatsapp_account_settings (
  session_key           TEXT        PRIMARY KEY,
  id_user               BIGINT      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_daily_send_limit INTEGER     NULL,
  outbound_delay_min_ms INTEGER     NULL,
  outbound_delay_max_ms INTEGER     NULL,
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_whatsapp_account_settings_user ON whatsapp_account_settings (id_user);

-- --- Migration 268: whatsapp_account_settings.id (khoa tai khoan WhatsApp sau ha goi, P6 PLAN_TG_WA_DAY_DU) ---
ALTER TABLE whatsapp_account_settings ADD COLUMN IF NOT EXISTS id BIGSERIAL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_whatsapp_account_settings_id ON whatsapp_account_settings (id);

-- --- Migration 272: channel_messages.quota_reservation_id (Hop thu TG/WA tinh han muc, P11 PLAN_TG_WA_DAY_DU) ---
ALTER TABLE channel_messages ADD COLUMN IF NOT EXISTS quota_reservation_id BIGINT;
CREATE UNIQUE INDEX IF NOT EXISTS uq_cm_quota_reservation_id
  ON channel_messages (quota_reservation_id)
  WHERE quota_reservation_id IS NOT NULL;

-- --- Migration 273: usage_logs.id_user nullable (PR-12: dong usage cua khach vang lai / he thong khong co chu) ---
ALTER TABLE usage_logs ALTER COLUMN id_user DROP NOT NULL;

-- --- Migration 274: send_quota_shadow_daily + send_quota_shadow_mismatches (dau vet shadow han muc) ---
CREATE TABLE IF NOT EXISTS send_quota_shadow_daily (
  vn_day DATE NOT NULL,
  channel VARCHAR(20) NOT NULL,
  total INTEGER NOT NULL DEFAULT 0,
  both_allowed INTEGER NOT NULL DEFAULT 0,
  both_denied INTEGER NOT NULL DEFAULT 0,
  legacy_allow_atomic_deny INTEGER NOT NULL DEFAULT 0,
  legacy_deny_atomic_allow INTEGER NOT NULL DEFAULT 0,
  atomic_candidate_error INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (vn_day, channel)
);

CREATE TABLE IF NOT EXISTS send_quota_shadow_mismatches (
  id BIGSERIAL PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  vn_day DATE NOT NULL,
  channel VARCHAR(20) NOT NULL,
  user_id BIGINT,
  ctx_billing_user_id BIGINT,
  atomic_billing_user_id BIGINT,
  legacy_allowed BOOLEAN NOT NULL,
  atomic_allowed BOOLEAN NOT NULL,
  legacy_detail TEXT,
  atomic_diag JSONB,
  atomic_error TEXT,
  source_type VARCHAR(50)
);

CREATE INDEX IF NOT EXISTS idx_sqsm_created_at ON send_quota_shadow_mismatches (created_at);

-- --- Migration 277: ai_unavailable_notices (G3b PLAN_SUA_AI_DOT2: moc email bao chu + cau xin loi cho khach khi AI khong tra loi duoc) ---
CREATE TABLE IF NOT EXISTS ai_unavailable_notices (
  id_user      BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind         VARCHAR(20)  NOT NULL CHECK (kind IN ('owner_email', 'visitor_apology')),
  notice_key   VARCHAR(200) NOT NULL DEFAULT '',
  last_sent_at TIMESTAMPTZ  NOT NULL,
  send_count   INTEGER      NOT NULL DEFAULT 1,
  PRIMARY KEY (id_user, kind, notice_key)
);
CREATE INDEX IF NOT EXISTS idx_ai_unavailable_notices_sent ON ai_unavailable_notices (last_sent_at);

-- --- Migration 283: member_channel_accounts (PLAN_GIAO_TAI_KHOAN_ZALO_CHO_NHAN_VIEN PR-G1: giao tung tai khoan Zalo ca nhan cho nhan vien) ---
CREATE TABLE IF NOT EXISTS member_channel_accounts (
  id          BIGSERIAL PRIMARY KEY,
  owner_id    BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  employee_id BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  channel     VARCHAR(30)  NOT NULL,
  account_ref TEXT         NOT NULL,
  source      VARCHAR(20)  NOT NULL DEFAULT 'assigned'
    CONSTRAINT chk_member_channel_accounts_source CHECK (source IN ('assigned', 'self_login', 'legacy')),
  created_by  BIGINT       REFERENCES users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_member_channel_accounts UNIQUE (owner_id, employee_id, channel, account_ref)
);
CREATE INDEX IF NOT EXISTS idx_member_channel_accounts_employee ON member_channel_accounts (owner_id, employee_id, channel);
CREATE INDEX IF NOT EXISTS idx_member_channel_accounts_ref ON member_channel_accounts (channel, account_ref);

-- --- Migration 285: ai_call_events (PLAN_SUA_AI_DOT4_PR10 D-15: so ghi ben cac lan goi AI thanh/bai) ---
CREATE TABLE IF NOT EXISTS ai_call_events (
  id            BIGSERIAL    PRIMARY KEY,
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  owner_user_id BIGINT       NULL,
  actor_user_id BIGINT       NULL,
  layer         VARCHAR(10)  NOT NULL DEFAULT 'gemini',
  feature       VARCHAR(60)  NOT NULL,
  model         VARCHAR(80)  NULL,
  outcome       VARCHAR(20)  NOT NULL,
  http_status   INTEGER      NULL,
  error_code    VARCHAR(60)  NULL,
  duration_ms   INTEGER      NULL,
  meta          JSONB        NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS idx_ai_call_events_created ON ai_call_events (created_at);
CREATE INDEX IF NOT EXISTS idx_ai_call_events_feature_created ON ai_call_events (feature, created_at);

-- --- Migration 288: user_notifications (PLAN_TICKET_GOP_Y_VA_CHUONG_THONG_BAO PR-1: hop thu chuong thong bao trong app) ---
CREATE TABLE IF NOT EXISTS user_notifications (
  id              BIGSERIAL    PRIMARY KEY,
  user_id         BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_type      VARCHAR(48)  NOT NULL,
  title           VARCHAR(255) NOT NULL,
  title_en        VARCHAR(255),
  message         TEXT         NOT NULL,
  message_en      TEXT,
  link            VARCHAR(500),
  severity        VARCHAR(16)  NOT NULL DEFAULT 'info'
    CHECK (severity IN ('info', 'success', 'warning', 'error')),
  metadata        JSONB        NOT NULL DEFAULT '{}'::jsonb,
  notification_id INTEGER      REFERENCES notifications(id) ON DELETE SET NULL,
  dedupe_key      VARCHAR(120),
  read_at         TIMESTAMPTZ,
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_user_notifications_user_created
  ON user_notifications (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_user_notifications_user_unread
  ON user_notifications (user_id) WHERE read_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_user_notifications_dedupe
  ON user_notifications (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL;

-- --- Migration 289: notification_preferences + notification_event_settings (tuy chon email + cau hinh mac dinh theo su kien) ---
CREATE TABLE IF NOT EXISTS notification_preferences (
  user_id       BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_type    VARCHAR(48)  NOT NULL,
  email_enabled BOOLEAN      NOT NULL,
  updated_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, event_type)
);
CREATE TABLE IF NOT EXISTS notification_event_settings (
  event_type             VARCHAR(48)  PRIMARY KEY,
  in_app_enabled         BOOLEAN      NOT NULL DEFAULT true,
  email_enabled          BOOLEAN      NOT NULL DEFAULT true,
  user_can_disable_email BOOLEAN      NOT NULL DEFAULT true,
  updated_by             INTEGER      REFERENCES users(id) ON DELETE SET NULL,
  updated_at             TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
INSERT INTO notification_event_settings (event_type, in_app_enabled, email_enabled, user_can_disable_email)
VALUES
  ('admin_broadcast',             true, true,  true),
  ('campaign_run_completed',      true, false, true),
  ('campaign_run_failed',         true, true,  true),
  ('campaign_approval_required',  true, true,  false),
  ('campaign_schedule_skipped',   true, true,  true),
  ('support_ticket_replied',      true, true,  false),
  ('support_ticket_closed',       true, false, true),
  ('support_ticket_created',      true, true,  false),
  ('support_ticket_user_replied', true, true,  false)
ON CONFLICT (event_type) DO NOTHING;

-- --- Migration 293: mac dinh thong bao chi con chuong (email_enabled = false cho moi su kien) ---
UPDATE notification_event_settings
   SET email_enabled = false,
       updated_at = NOW()
 WHERE email_enabled IS DISTINCT FROM false;

-- --- Migration 291: support_tickets + support_ticket_messages (PLAN_TICKET_GOP_Y_VA_CHUONG_THONG_BAO PR-4: ticket gop y / ho tro) ---
CREATE TABLE IF NOT EXISTS support_tickets (
  id                  BIGSERIAL    PRIMARY KEY,
  user_id             BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  workspace_owner_id  BIGINT       REFERENCES users(id) ON DELETE SET NULL,
  subject             VARCHAR(200) NOT NULL,
  category            VARCHAR(24)  NOT NULL
    CHECK (category IN ('feedback', 'bug', 'billing', 'other')),
  status              VARCHAR(24)  NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'awaiting_user', 'closed')),
  last_message_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  last_admin_reply_at TIMESTAMPTZ,
  closed_at           TIMESTAMPTZ,
  closed_by           INTEGER      REFERENCES users(id) ON DELETE SET NULL,
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_support_tickets_status_last_message
  ON support_tickets (status, last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_support_tickets_user_created
  ON support_tickets (user_id, created_at DESC);
CREATE TABLE IF NOT EXISTS support_ticket_messages (
  id             BIGSERIAL   PRIMARY KEY,
  ticket_id      BIGINT      NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
  author_user_id BIGINT      REFERENCES users(id) ON DELETE SET NULL,
  author_role    VARCHAR(8)  NOT NULL
    CHECK (author_role IN ('user', 'admin')),
  body           TEXT        NOT NULL,
  attachments    JSONB       NOT NULL DEFAULT '[]'::jsonb,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_support_ticket_messages_ticket_created
  ON support_ticket_messages (ticket_id, created_at);

-- --- Migration 294: 6 su kien thong bao cu vao chuong (PLAN_TICKET_GOP_Y_VA_CHUONG_THONG_BAO PR-6) ---
INSERT INTO notification_event_settings (event_type, in_app_enabled, email_enabled, user_can_disable_email)
VALUES
  ('campaign_quota_exhausted', true, false, true),
  ('chatbot_contact_left',     true, false, true),
  ('channel_disconnected',     true, false, true),
  ('plan_expiring',            true, true,  false),
  ('plan_expired',             true, true,  false),
  ('ai_unavailable',           true, false, true)
ON CONFLICT (event_type) DO NOTHING;

-- --- Migration 298: orders.payment_reminder_sent_at + khoa mau thu order_payment_reminder + su kien thong bao (PLAN_NHAC_THANH_TOAN_LAI_SAU_2_GIO PR-A) ---
ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_reminder_sent_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_orders_payment_reminder_scan
  ON orders (created_at)
  WHERE payment_reminder_sent_at IS NULL AND status = 'cancelled';
ALTER TABLE system_email_templates
  DROP CONSTRAINT IF EXISTS system_email_templates_key_check,
  ADD CONSTRAINT system_email_templates_key_check
    CHECK (template_key IN ('welcome', 'plan_expiring', 'plan_expired', 'employee_invitation', 'order_payment_reminder'));
INSERT INTO notification_event_settings (event_type, in_app_enabled, email_enabled, user_can_disable_email)
VALUES
  ('order_payment_reminder', true, true, true)
ON CONFLICT (event_type) DO NOTHING;

-- --- Migration 295: email_suppressions (PLAN_RA_SOAT_DOT3 PR-Q1: huy dang ky / hard bounce chan moi nguon nguoi nhan) ---
CREATE TABLE IF NOT EXISTS email_suppressions (
  id                  BIGSERIAL    PRIMARY KEY,
  workspace_owner_id  BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  email_lower         VARCHAR(320) NOT NULL,
  reason              VARCHAR(20)  NOT NULL CHECK (reason IN ('unsubscribe', 'hard_bounce')),
  source              VARCHAR(40),
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  CONSTRAINT email_suppressions_workspace_email_key UNIQUE (workspace_owner_id, email_lower)
);

-- --- Migration 297: landing_page_forms (PLAN_BIEU_MAU_TUY_BIEN_AI_LANDING PR-6: chi muc landing <-> bieu mau nhieu-nhieu) ---
CREATE TABLE IF NOT EXISTS landing_page_forms (
  landing_page_id BIGINT      NOT NULL REFERENCES landing_pages(id) ON DELETE CASCADE,
  form_id         BIGINT      NOT NULL REFERENCES forms(id) ON DELETE CASCADE,
  position        INT         NOT NULL,
  kind            VARCHAR(20),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (landing_page_id, form_id)
);
CREATE INDEX IF NOT EXISTS idx_landing_page_forms_form_id ON landing_page_forms (form_id);

-- --- Migration 300: form_file_uploads (PLAN_BIEU_MAU_TUY_BIEN_AI_LANDING PR-4b: phien tai tep tam cua truong `file`) ---
CREATE TABLE IF NOT EXISTS form_file_uploads (
  id                 UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  form_id            BIGINT       NOT NULL REFERENCES forms(id) ON DELETE CASCADE,
  workspace_owner_id BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  field_key          VARCHAR(64)  NOT NULL,
  object_key         TEXT         NOT NULL UNIQUE,
  file_name          VARCHAR(255) NOT NULL,
  file_ext           VARCHAR(10)  NOT NULL,
  content_type       VARCHAR(127) NOT NULL,
  declared_size      BIGINT       NOT NULL CHECK (declared_size > 0),
  max_bytes          BIGINT       NOT NULL CHECK (max_bytes > 0),
  status             VARCHAR(10)  NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'used')),
  submission_id      BIGINT,
  expires_at         TIMESTAMPTZ  NOT NULL,
  used_at            TIMESTAMPTZ,
  created_at         TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_form_file_uploads_pending_expiry
  ON form_file_uploads (expires_at) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_form_file_uploads_used_at
  ON form_file_uploads (used_at) WHERE status = 'used';
CREATE INDEX IF NOT EXISTS idx_form_file_uploads_form
  ON form_file_uploads (form_id);
CREATE INDEX IF NOT EXISTS idx_form_file_uploads_owner_pending
  ON form_file_uploads (workspace_owner_id) WHERE status = 'pending';

INSERT INTO notification_event_settings (event_type, in_app_enabled, email_enabled, user_can_disable_email)
VALUES ('form_file_quota_exceeded', true, false, true)
ON CONFLICT (event_type) DO NOTHING;

-- --- Migration 302: su kien chuong form_submission_received (PLAN_BIEU_MAU_TUY_BIEN_AI_LANDING PR-8c: co bai nop moi o bieu mau) ---
INSERT INTO notification_event_settings (event_type, in_app_enabled, email_enabled, user_can_disable_email)
VALUES ('form_submission_received', true, false, true)
ON CONFLICT (event_type) DO NOTHING;

-- --- Migration 303: zalo_settings.auto_accept_friend_requests (PLAN_ZALO_TU_DONG_DONG_Y_KET_BAN: Zalo ca nhan tu dong dong y loi moi ket ban, bat/tat theo nick) ---
ALTER TABLE zalo_settings
  ADD COLUMN IF NOT EXISTS auto_accept_friend_requests BOOLEAN NOT NULL DEFAULT FALSE;

-- --- Migration 305: TikTok Business Messaging — mở rộng chatbot_channel_connections.channel_type + bảng tài khoản riêng ---
-- (PLAN_TIKTOK_BUSINESS_MESSAGING_INTEGRATION PR-1: chat voi khach TikTok qua Business Messaging API.
-- Pattern: copy từ migration 200 (SUPERSET CHECK, DROP+ADD ngay trong cùng transaction, không table rewrite;
-- giá trị mới bao trùm giá trị cũ nên existing rows vẫn valid). Bảng tài khoản riêng copy từ pattern
-- telegram_accounts / zalo_accounts vì mỗi user có thể liên kết nhiều tài khoản TikTok Business.
-- access_token / refresh_token mã hoá bằng `encryptSmtpSecret` ở app layer
-- (backend/src/utils/smtpSecretCrypto.js:51-64, AES-256-GCM, key SMTP_SECRET_KEY env, prefix `enc:v1:`),
-- KHÔNG phải ở SQL — tương tự zaloCookieCrypto / baileysAuthCrypto. Migration chỉ tạo cột TEXT.)
ALTER TABLE chatbot_channel_connections
  DROP CONSTRAINT IF EXISTS chatbot_channel_connections_channel_type_check;
ALTER TABLE chatbot_channel_connections
  ADD CONSTRAINT chatbot_channel_connections_channel_type_check
    CHECK (channel_type IN ('zalo_oa', 'facebook', 'whatsapp', 'whatsapp_baileys', 'tiktok_business'));

CREATE TABLE IF NOT EXISTS tiktok_business_accounts (
  id BIGSERIAL PRIMARY KEY,
  id_user BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  business_id TEXT NOT NULL,                   -- open_id từ TikTok OAuth
  display_name TEXT,                           -- tên hiển thị trong FE
  access_token TEXT NOT NULL,                  -- đã mã hoá bằng encryptSmtpSecret (enc:v1:...)
  refresh_token TEXT NOT NULL,                 -- đã mã hoá
  scope TEXT,                                  -- các scope user đã grant
  access_token_expires_at TIMESTAMPTZ NOT NULL,
  refresh_token_expires_at TIMESTAMPTZ NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  last_webhook_at TIMESTAMPTZ,
  -- Region + tier (Bẫy 14, 16): từ GET /v2/user/info/ response
  region TEXT,                                 -- 'APAC' | 'LATAM' | 'METAP' | 'NA' (EEA/CH/UK blocked)
  role TEXT,                                   -- 'business_account' (Verified / Advanced / General) | 'personal_account'
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_tiktok_business_accounts_user_business UNIQUE (id_user, business_id)
);

CREATE INDEX IF NOT EXISTS idx_tiktok_business_accounts_user_active
  ON tiktok_business_accounts (id_user, is_active);
CREATE INDEX IF NOT EXISTS idx_tiktok_business_accounts_expiring
  ON tiktok_business_accounts (access_token_expires_at)
  WHERE is_active = true;

-- --- Migration 306: tiktok_outbound_log (PLAN_TIKTOK_BUSINESS_MESSAGING_INTEGRATION PR-3 việc 6) ---
-- Audit log cho rate limit 10 tin/48h (Bẫy 3). Mỗi row = 1 tin bot gửi đi. Chỉ lưu metadata
-- (business_id, unique_identifier, conversation_id, sent_at) — KHÔNG lưu body để tránh PII.
-- Redis là lớp rate limit chính; bảng này là fallback khi Redis miss/fail + audit cross-check.
CREATE TABLE IF NOT EXISTS tiktok_outbound_log (
  id BIGSERIAL PRIMARY KEY,
  business_id TEXT NOT NULL,
  unique_identifier TEXT NOT NULL,
  conversation_id TEXT NOT NULL,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tiktok_outbound_log_business_user_recent
  ON tiktok_outbound_log (business_id, unique_identifier, sent_at DESC);

CREATE INDEX IF NOT EXISTS idx_tiktok_outbound_log_sent_at
  ON tiktok_outbound_log (sent_at);

-- --- Migration 310: tiktok_scheduled_posts (bo lich dang bai TikTok video/anh cho tai khoan Business da lien ket) ---
CREATE TABLE IF NOT EXISTS tiktok_scheduled_posts (
  id BIGSERIAL PRIMARY KEY,
  id_user BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  account_id BIGINT NOT NULL REFERENCES tiktok_business_accounts(id) ON DELETE CASCADE,
  post_type TEXT NOT NULL CHECK (post_type IN ('video', 'photo')),
  caption TEXT NOT NULL DEFAULT '',
  video_url TEXT,                                   -- HTTPS công khai, domain đã verify trên TikTok
  photo_urls JSONB NOT NULL DEFAULT '[]'::jsonb,    -- tối đa 35 URL HTTPS
  privacy_level TEXT NOT NULL DEFAULT 'PUBLIC_TO_EVERYONE',
  scheduled_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'scheduled'
    CHECK (status IN ('scheduled', 'publishing', 'processing', 'published', 'failed', 'cancelled')),
  share_id TEXT,                                    -- publish_id khi poll trạng thái
  tiktok_post_ids JSONB,                            -- post_ids khi PUBLISH_COMPLETE
  poll_count INTEGER NOT NULL DEFAULT 0,
  next_poll_at TIMESTAMPTZ,
  processing_started_at TIMESTAMPTZ,
  published_at TIMESTAMPTZ,
  error_code TEXT,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tiktok_scheduled_posts_due
  ON tiktok_scheduled_posts (scheduled_at)
  WHERE status = 'scheduled';

CREATE INDEX IF NOT EXISTS idx_tiktok_scheduled_posts_polling
  ON tiktok_scheduled_posts (next_poll_at)
  WHERE status = 'processing';

CREATE INDEX IF NOT EXISTS idx_tiktok_scheduled_posts_user_time
  ON tiktok_scheduled_posts (id_user, scheduled_at DESC);

-- --- Migration 307: su kien chuong campaign_sending_slow (PLAN_THAM_CHIEU_KHOI_VA_RUN_BO_CHAM PR-3: chien dich gui cham vi Zalo gioi han tra so / cam nhan nguoi la) ---
INSERT INTO notification_event_settings (event_type, in_app_enabled, email_enabled, user_can_disable_email)
VALUES ('campaign_sending_slow', true, false, true)
ON CONFLICT (event_type) DO NOTHING;

-- --- Migration 313: Zalo OA multi-account & per-chatbot settings ---
CREATE TABLE IF NOT EXISTS system_domain_verifications (
    id SERIAL PRIMARY KEY,
    platform VARCHAR(32) NOT NULL DEFAULT 'zalo',
    domain VARCHAR(255) NOT NULL,
    verification_code TEXT NOT NULL,
    file_name VARCHAR(255),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE (platform, domain)
);

CREATE TABLE IF NOT EXISTS chatbot_zalo_oa_settings (
    id SERIAL PRIMARY KEY,
    id_chatbot INTEGER NOT NULL REFERENCES custom_chatbots(id) ON DELETE CASCADE,
    id_channel_connection INTEGER NOT NULL REFERENCES channel_connections(id) ON DELETE CASCADE,
    id_user INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    is_active BOOLEAN DEFAULT true,
    settings JSONB DEFAULT '{}',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE (id_chatbot, id_channel_connection)
);

CREATE INDEX IF NOT EXISTS idx_chatbot_zalo_oa_active
  ON chatbot_zalo_oa_settings (id_channel_connection, is_active)
  WHERE is_active = true;

-- --- Migration 314: Bang tin tuc / blog cong khai (FounderAI News) ---
CREATE TABLE IF NOT EXISTS news_articles (
  id BIGSERIAL PRIMARY KEY,
  slug VARCHAR(220) NOT NULL UNIQUE,
  title VARCHAR(255) NOT NULL,
  summary TEXT DEFAULT '',
  cover_image_url TEXT,
  category VARCHAR(50) NOT NULL DEFAULT 'product_update'
    CHECK (category IN ('product_update', 'guide', 'case_study', 'announcement')),
  body_html TEXT NOT NULL DEFAULT '',
  author_name VARCHAR(120) NOT NULL DEFAULT 'FounderAI Team',
  is_featured BOOLEAN NOT NULL DEFAULT FALSE,
  status VARCHAR(20) NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'published')),
  published_at TIMESTAMPTZ,
  view_count INTEGER NOT NULL DEFAULT 0,
  seo_title VARCHAR(255),
  seo_description TEXT,
  created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_news_articles_status_published
  ON news_articles (status, published_at DESC);

CREATE INDEX IF NOT EXISTS idx_news_articles_category_status
  ON news_articles (category, status);

CREATE INDEX IF NOT EXISTS idx_news_articles_featured_status
  ON news_articles (is_featured, status);

-- --- Migration 317: Luu FCM/APNs device token cho Mobile App Push Notifications ---
CREATE TABLE IF NOT EXISTS user_device_tokens (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE,
  platform VARCHAR(20) NOT NULL DEFAULT 'android'
    CHECK (platform IN ('ios', 'android', 'web')),
  device_name VARCHAR(120),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_device_tokens_user_id
  ON user_device_tokens (user_id);

-- --- Migration 318: Tri nho dai han cua Tro ly Founder AI Copilot theo tung shop ---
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

-- --- Migration 319: Nang cap thong minh cho Chien dich (stop_on_reply, event_triggers, ab_tests) ---
ALTER TABLE campaigns
  ADD COLUMN IF NOT EXISTS stop_on_reply BOOLEAN NOT NULL DEFAULT false;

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


-- Migration 320: Website / Landing Page đa trang con
CREATE TABLE IF NOT EXISTS public.landing_page_subpages (
  id BIGSERIAL PRIMARY KEY,
  landing_page_id BIGINT NOT NULL REFERENCES public.landing_pages(id) ON DELETE CASCADE,
  path VARCHAR(120) NOT NULL,
  title VARCHAR(255) NOT NULL,
  html_content TEXT NOT NULL DEFAULT '',
  seo_meta JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_published BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_landing_page_subpages_site_path UNIQUE (landing_page_id, path)
);

CREATE INDEX IF NOT EXISTS idx_landing_page_subpages_site_order
  ON public.landing_page_subpages (landing_page_id, sort_order ASC, id ASC);

CREATE INDEX IF NOT EXISTS idx_landing_page_subpages_site_published_path
  ON public.landing_page_subpages (landing_page_id, path)
  WHERE is_published = true;


-- Migration 321: CRM Pipeline (Kanban), Lead Scoring & Smart Segments
ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS pipeline_stage VARCHAR(32) NOT NULL DEFAULT 'new',
  ADD COLUMN IF NOT EXISTS deal_value BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS lead_score INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS lead_temperature VARCHAR(16) NOT NULL DEFAULT 'cold',
  ADD COLUMN IF NOT EXISTS last_activity_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS utm_source VARCHAR(120);

CREATE INDEX IF NOT EXISTS idx_customers_owner_pipeline_stage
  ON public.customers (COALESCE(workspace_owner_id, id_user), pipeline_stage);

CREATE INDEX IF NOT EXISTS idx_customers_owner_lead_score
  ON public.customers (COALESCE(workspace_owner_id, id_user), lead_score DESC);


-- Migration 322: Marketing OS Wave 2-4 — UTM Short Links & Automation Recipes
CREATE TABLE IF NOT EXISTS public.marketing_utm_links (
  id BIGSERIAL PRIMARY KEY,
  workspace_owner_id BIGINT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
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
  ON public.marketing_utm_links (workspace_owner_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.marketing_automation_recipes (
  id BIGSERIAL PRIMARY KEY,
  workspace_owner_id BIGINT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  recipe_key VARCHAR(48) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  campaign_id BIGINT REFERENCES public.campaigns(id) ON DELETE SET NULL,
  activated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_marketing_automation_recipes_owner_key UNIQUE (workspace_owner_id, recipe_key)
);
