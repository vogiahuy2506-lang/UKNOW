import * as newsRepo from '../repositories/news.repository.js';
import { generateGeminiContent } from '../utils/geminiClient.util.js';
import { resolveAllowedModel } from './ai/aiModelPolicy.service.js';
import { DEFAULT_AI_MODEL } from '../utils/aiModelTier.util.js';

export const NEWS_CATEGORIES = ['product_update', 'guide', 'case_study', 'announcement'];
export const NEWS_STATUSES = ['draft', 'published'];

export function slugifyNewsTitle(input) {
  const normalized = String(input || '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-');

  return normalized || 'bai-viet';
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getBaseUrl() {
  return String(process.env.FRONTEND_URL || 'https://founderai.biz').replace(/\/+$/, '');
}

function resolveAbsoluteImageUrl(imageUrl, baseUrl) {
  const raw = String(imageUrl || '').trim();
  if (!raw) return `${baseUrl}/og-cover.png`;
  if (/^https?:\/\//i.test(raw)) return raw;
  return `${baseUrl}${raw.startsWith('/') ? raw : `/${raw}`}`;
}

export function buildNewsOgHtml({ title, description, image, url, type = 'article', publishedTime = null }) {
  const safeTitle = escapeHtml(title);
  const safeDesc = escapeHtml(description);
  const safeImage = escapeHtml(image);
  const safeUrl = escapeHtml(url);
  const safeType = escapeHtml(type);
  const publishedMeta = publishedTime
    ? `\n  <meta property="article:published_time" content="${escapeHtml(new Date(publishedTime).toISOString())}" />`
    : '';

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle}</title>
  <meta name="description" content="${safeDesc}" />
  <link rel="canonical" href="${safeUrl}" />
  <meta property="og:site_name" content="FounderAI" />
  <meta property="og:type" content="${safeType}" />
  <meta property="og:title" content="${safeTitle}" />
  <meta property="og:description" content="${safeDesc}" />
  <meta property="og:image" content="${safeImage}" />
  <meta property="og:url" content="${safeUrl}" />${publishedMeta}
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${safeTitle}" />
  <meta name="twitter:description" content="${safeDesc}" />
  <meta name="twitter:image" content="${safeImage}" />
</head>
<body>
  <main>
    <h1>${safeTitle}</h1>
    <p>${safeDesc}</p>
    <p><a href="${safeUrl}">${safeUrl}</a></p>
  </main>
</body>
</html>`;
}

async function ensureUniqueSlug(baseSlug, excludeId = null) {
  const cleanBase = slugifyNewsTitle(baseSlug);
  let candidate = cleanBase;
  let counter = 2;
  while (await newsRepo.findSlugExists(candidate, excludeId)) {
    candidate = `${cleanBase}-${counter}`;
    counter += 1;
  }
  return candidate;
}

function normalizeCategory(category) {
  const value = String(category || 'product_update').trim();
  return NEWS_CATEGORIES.includes(value) ? value : 'product_update';
}

function normalizeStatus(status) {
  return String(status || '').trim() === 'published' ? 'published' : 'draft';
}

export async function listPublicNews({ category, q, featured, page = 1, limit = 12 } = {}) {
  const safeLimit = Math.min(Math.max(Number(limit) || 12, 1), 50);
  const safePage = Math.max(Number(page) || 1, 1);
  const offset = (safePage - 1) * safeLimit;
  const parsedFeatured = featured === 'true' || featured === true
    ? true
    : (featured === 'false' || featured === false ? false : undefined);

  const { items, total } = await newsRepo.listPublic({
    category,
    q,
    featured: parsedFeatured,
    limit: safeLimit,
    offset,
  });

  return {
    items,
    total,
    page: safePage,
    limit: safeLimit,
    totalPages: Math.max(Math.ceil(total / safeLimit), 1),
  };
}

export async function getPublicNewsBySlug(slug) {
  const article = await newsRepo.findPublicBySlug(slug);
  if (!article) {
    const err = new Error('Không tìm thấy bài viết');
    err.status = 404;
    throw err;
  }

  // Tăng lượt xem không chặn response
  newsRepo.incrementViewCount(article.id).catch(() => {});
  const related = await newsRepo.listRelated({
    category: article.category,
    excludeId: article.id,
    limit: 3,
  });

  return { article, related };
}

export async function getNewsIndexOgHtml() {
  const baseUrl = getBaseUrl();
  return buildNewsOgHtml({
    title: 'Tin tức & Kiến thức Marketing Automation | FounderAI',
    description: 'Cập nhật tính năng mới, hướng dẫn tăng trưởng đa kênh Zalo, Email, WhatsApp, Telegram và AI Chatbot từ FounderAI.',
    image: `${baseUrl}/og-cover.png`,
    url: `${baseUrl}/tin-tuc`,
    type: 'website',
  });
}

export async function getNewsArticleOgHtml(slug) {
  const baseUrl = getBaseUrl();
  const article = await newsRepo.findPublicBySlug(slug);
  if (!article) {
    return null;
  }

  const title = article.seo_title || `${article.title} | FounderAI`;
  const description = article.seo_description || article.summary || 'Tin tức và hướng dẫn từ FounderAI.';
  const image = resolveAbsoluteImageUrl(article.cover_image_url, baseUrl);
  const url = `${baseUrl}/tin-tuc/${encodeURIComponent(article.slug)}`;

  return buildNewsOgHtml({
    title,
    description,
    image,
    url,
    type: 'article',
    publishedTime: article.published_at || article.created_at,
  });
}

export async function adminListNews({ status, category, q, page = 1, limit = 50 } = {}) {
  const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 100);
  const safePage = Math.max(Number(page) || 1, 1);
  const offset = (safePage - 1) * safeLimit;
  const { items, total } = await newsRepo.adminList({
    status,
    category,
    q,
    limit: safeLimit,
    offset,
  });
  return { items, total, page: safePage, limit: safeLimit };
}

export async function adminGetNews(id) {
  const article = await newsRepo.adminFindById(id);
  if (!article) {
    const err = new Error('Không tìm thấy bài viết');
    err.status = 404;
    throw err;
  }
  return article;
}

export async function adminCreateNews(payload, userId) {
  const title = String(payload?.title || '').trim();
  if (!title) {
    const err = new Error('Tiêu đề bài viết không được để trống');
    err.status = 400;
    throw err;
  }

  const status = normalizeStatus(payload?.status);
  const slug = await ensureUniqueSlug(payload?.slug || title);
  const publishedAt = status === 'published'
    ? (payload?.published_at ? new Date(payload.published_at) : new Date())
    : null;

  return newsRepo.adminCreate({
    slug,
    title,
    summary: String(payload?.summary || '').trim(),
    cover_image_url: payload?.cover_image_url ? String(payload.cover_image_url).trim() : null,
    category: normalizeCategory(payload?.category),
    body_html: String(payload?.body_html || ''),
    author_name: String(payload?.author_name || 'FounderAI Team').trim() || 'FounderAI Team',
    is_featured: Boolean(payload?.is_featured),
    status,
    published_at: publishedAt,
    seo_title: payload?.seo_title ? String(payload.seo_title).trim() : null,
    seo_description: payload?.seo_description ? String(payload.seo_description).trim() : null,
    created_by: userId || null,
  });
}

export async function adminUpdateNews(id, payload) {
  const existing = await adminGetNews(id);
  const title = payload?.title !== undefined ? String(payload.title || '').trim() : existing.title;
  if (!title) {
    const err = new Error('Tiêu đề bài viết không được để trống');
    err.status = 400;
    throw err;
  }

  const status = payload?.status !== undefined ? normalizeStatus(payload.status) : existing.status;
  const requestedSlug = payload?.slug !== undefined ? String(payload.slug || '').trim() : existing.slug;
  const slug = requestedSlug && requestedSlug !== existing.slug
    ? await ensureUniqueSlug(requestedSlug, id)
    : existing.slug;

  let publishedAt = existing.published_at;
  if (status === 'published' && !publishedAt) {
    publishedAt = payload?.published_at ? new Date(payload.published_at) : new Date();
  } else if (payload?.published_at) {
    publishedAt = new Date(payload.published_at);
  }

  return newsRepo.adminUpdate(id, {
    slug,
    title,
    summary: payload?.summary !== undefined ? String(payload.summary || '').trim() : existing.summary,
    cover_image_url: payload?.cover_image_url !== undefined
      ? (payload.cover_image_url ? String(payload.cover_image_url).trim() : null)
      : existing.cover_image_url,
    category: payload?.category !== undefined ? normalizeCategory(payload.category) : existing.category,
    body_html: payload?.body_html !== undefined ? String(payload.body_html || '') : existing.body_html,
    author_name: payload?.author_name !== undefined
      ? (String(payload.author_name || '').trim() || 'FounderAI Team')
      : existing.author_name,
    is_featured: payload?.is_featured !== undefined ? Boolean(payload.is_featured) : existing.is_featured,
    status,
    published_at: publishedAt,
    seo_title: payload?.seo_title !== undefined
      ? (payload.seo_title ? String(payload.seo_title).trim() : null)
      : existing.seo_title,
    seo_description: payload?.seo_description !== undefined
      ? (payload.seo_description ? String(payload.seo_description).trim() : null)
      : existing.seo_description,
  });
}

export async function adminDeleteNews(id) {
  const deleted = await newsRepo.adminDelete(id);
  if (!deleted) {
    const err = new Error('Không tìm thấy bài viết');
    err.status = 404;
    throw err;
  }
  return true;
}

/**
 * Dùng Gemini gợi ý tóm tắt ngắn + SEO Title + SEO Description từ tiêu đề & nội dung bài tin.
 */
export async function adminAiSuggestNews({ title, body_html }) {
  const cleanTitle = String(title || '').trim();
  const plainBody = String(body_html || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 4000);

  if (!cleanTitle && !plainBody) {
    const err = new Error('Vui lòng nhập tiêu đề hoặc nội dung bài viết trước khi gợi ý');
    err.status = 400;
    throw err;
  }

  const apiKey = String(process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    const err = new Error('Chưa cấu hình GEMINI_API_KEY');
    err.status = 503;
    throw err;
  }

  const model = await resolveAllowedModel(null).catch(() => DEFAULT_AI_MODEL);
  const prompt = `Bạn là biên tập viên SEO cho FounderAI (nền tảng Marketing Automation).
Dựa trên tiêu đề và nội dung bài viết sau, hãy trả về DUY NHẤT một JSON hợp lệ (không markdown, không \`\`\`json) gồm 3 trường:
- "summary": tóm tắt ngắn 1-2 câu hấp dẫn bằng tiếng Việt (khoảng 120-200 ký tự)
- "seo_title": tiêu đề SEO chuẩn Google (tối đa 60 ký tự, có dấu tiếng Việt)
- "seo_description": mô tả meta SEO chuẩn Google (tối đa 160 ký tự, có dấu tiếng Việt)

Tiêu đề: ${cleanTitle || '(chưa có)'}
Nội dung: ${plainBody || '(chưa có)'}`;

  const result = await generateGeminiContent({
    parts: [{ text: prompt }],
    model,
    apiKey,
    temperature: 0.3,
    maxOutputTokens: 512,
    thinkingBudget: 0,
    feature: 'admin_news_seo',
  });

  const raw = String(result?.text || '').trim().replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  try {
    const parsed = JSON.parse(raw);
    return {
      summary: String(parsed.summary || '').trim(),
      seo_title: String(parsed.seo_title || '').trim().slice(0, 70),
      seo_description: String(parsed.seo_description || '').trim().slice(0, 170),
    };
  } catch {
    return {
      summary: raw.slice(0, 220),
      seo_title: cleanTitle.slice(0, 60),
      seo_description: raw.slice(0, 160),
    };
  }
}
