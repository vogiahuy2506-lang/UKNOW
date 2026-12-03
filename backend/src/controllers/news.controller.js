import * as newsService from '../services/news.service.js';

export async function listPublic(req, res) {
  try {
    const result = await newsService.listPublicNews(req.query);
    res.json({ success: true, result });
  } catch (err) {
    console.error('[News] listPublic error:', err);
    res.status(err.status || 500).json({ success: false, message: err.message || 'Lỗi server' });
  }
}

export async function getPublicBySlug(req, res) {
  try {
    const result = await newsService.getPublicNewsBySlug(req.params.slug);
    res.json({ success: true, result });
  } catch (err) {
    res.status(err.status || 500).json({ success: false, message: err.message || 'Lỗi server' });
  }
}

export async function renderIndexOg(_req, res) {
  try {
    const html = await newsService.getNewsIndexOgHtml();
    res.set('Content-Type', 'text/html; charset=utf-8');
    res.set('Cache-Control', 'public, max-age=300');
    res.status(200).send(html);
  } catch (err) {
    console.error('[News] renderIndexOg error:', err);
    res.status(500).send('Internal Server Error');
  }
}

export async function renderArticleOg(req, res) {
  try {
    const html = await newsService.getNewsArticleOgHtml(req.params.slug);
    if (!html) {
      const fallback = await newsService.getNewsIndexOgHtml();
      res.set('Content-Type', 'text/html; charset=utf-8');
      return res.status(404).send(fallback);
    }
    res.set('Content-Type', 'text/html; charset=utf-8');
    res.set('Cache-Control', 'public, max-age=300');
    return res.status(200).send(html);
  } catch (err) {
    console.error('[News] renderArticleOg error:', err);
    return res.status(500).send('Internal Server Error');
  }
}

export async function adminList(req, res) {
  try {
    const result = await newsService.adminListNews(req.query);
    res.json({ success: true, result });
  } catch (err) {
    console.error('[News] adminList error:', err);
    res.status(err.status || 500).json({ success: false, message: err.message || 'Lỗi server' });
  }
}

export async function adminGet(req, res) {
  try {
    const article = await newsService.adminGetNews(req.params.id);
    res.json({ success: true, result: article });
  } catch (err) {
    res.status(err.status || 500).json({ success: false, message: err.message || 'Lỗi server' });
  }
}

export async function adminCreate(req, res) {
  try {
    const article = await newsService.adminCreateNews(req.body, req.user?.id);
    res.status(201).json({ success: true, result: article });
  } catch (err) {
    res.status(err.status || 500).json({ success: false, message: err.message || 'Lỗi server' });
  }
}

export async function adminUpdate(req, res) {
  try {
    const article = await newsService.adminUpdateNews(req.params.id, req.body);
    res.json({ success: true, result: article });
  } catch (err) {
    res.status(err.status || 500).json({ success: false, message: err.message || 'Lỗi server' });
  }
}

export async function adminRemove(req, res) {
  try {
    await newsService.adminDeleteNews(req.params.id);
    res.json({ success: true });
  } catch (err) {
    res.status(err.status || 500).json({ success: false, message: err.message || 'Lỗi server' });
  }
}

export async function adminAiSuggest(req, res) {
  try {
    const result = await newsService.adminAiSuggestNews(req.body || {});
    res.json({ success: true, result });
  } catch (err) {
    res.status(err.status || 500).json({ success: false, message: err.message || 'Lỗi server' });
  }
}
