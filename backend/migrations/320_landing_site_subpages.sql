-- Migration 320: Hỗ trợ Website / Landing Page đa trang con (Multi-Page Site Studio)
-- Cho phép 1 tên miền (subdomain hoặc tên miền riêng) phục vụ nhiều trang con:
-- / (trang chủ trong landing_pages) + /gioi-thieu, /bang-gia, /dich-vu, /lien-he, /cam-on...

CREATE TABLE IF NOT EXISTS landing_page_subpages (
  id BIGSERIAL PRIMARY KEY,
  landing_page_id BIGINT NOT NULL REFERENCES landing_pages(id) ON DELETE CASCADE,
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
  ON landing_page_subpages (landing_page_id, sort_order ASC, id ASC);

CREATE INDEX IF NOT EXISTS idx_landing_page_subpages_site_published_path
  ON landing_page_subpages (landing_page_id, path)
  WHERE is_published = true;
