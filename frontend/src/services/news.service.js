import api from './api';

export const NEWS_CATEGORIES = [
  { key: 'all', label: 'Tất cả', badgeClass: 'bg-slate-100 text-slate-700 dark:bg-dk-raised dark:text-dk-text2' },
  { key: 'product_update', label: 'Cập nhật sản phẩm', badgeClass: 'bg-orange-100 text-orange-700 dark:bg-orange-950/50 dark:text-orange-300' },
  { key: 'guide', label: 'Hướng dẫn', badgeClass: 'bg-sky-100 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300' },
  { key: 'case_study', label: 'Case Study', badgeClass: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300' },
  { key: 'announcement', label: 'Thông báo', badgeClass: 'bg-purple-100 text-purple-700 dark:bg-purple-950/50 dark:text-purple-300' },
];

export function getNewsCategoryMeta(category, t) {
  const found = NEWS_CATEGORIES.find((c) => c.key === category) || NEWS_CATEGORIES[1];
  const label = typeof t === 'function' ? t(`news.categories.${found.key}`) : found.label;
  return { ...found, label };
}

export function formatNewsDate(dateStr, locale = 'vi') {
  if (!dateStr) return '';
  try {
    return new Date(dateStr).toLocaleDateString(locale === 'en' ? 'en-US' : 'vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

export function estimateReadingMinutes(html = '') {
  const text = String(html || '').replace(/<[^>]+>/g, ' ').trim();
  if (!text) return 1;
  const words = text.split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

// Public API
export const listPublicNews = (params = {}) => api.get('/public/news', { params });
export const getPublicNewsBySlug = (slug) => api.get(`/public/news/${encodeURIComponent(slug)}`);

// Admin API
export const adminListNews = (params = {}) => api.get('/admin/news', { params });
export const adminGetNews = (id) => api.get(`/admin/news/${id}`);
export const adminCreateNews = (payload) => api.post('/admin/news', payload);
export const adminUpdateNews = (id, payload) => api.put(`/admin/news/${id}`, payload);
export const adminDeleteNews = (id) => api.delete(`/admin/news/${id}`);
export const adminAiSuggestNews = (payload) => api.post('/admin/news/ai-suggest', payload);
export const adminUploadNewsCover = (file) => {
  const formData = new FormData();
  formData.append('file', file);
  return api.post('/uploads/help-image', formData, {
    headers: { 'Content-Type': undefined },
  });
};

export default {
  listPublicNews,
  getPublicNewsBySlug,
  adminListNews,
  adminGetNews,
  adminCreateNews,
  adminUpdateNews,
  adminDeleteNews,
};
