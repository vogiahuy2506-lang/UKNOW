-- Migration 314: Bảng tin tức / blog công khai (FounderAI News)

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
