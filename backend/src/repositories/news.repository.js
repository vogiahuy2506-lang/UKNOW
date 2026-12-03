import db from '../config/database.js';

const PUBLIC_COLS = `
  id, slug, title, summary, cover_image_url, category, body_html,
  author_name, is_featured, status, published_at, view_count,
  seo_title, seo_description, created_at, updated_at
`;

const LIST_COLS = `
  id, slug, title, summary, cover_image_url, category,
  author_name, is_featured, status, published_at, view_count,
  created_at, updated_at
`;

export async function listPublic({ category, q, featured, limit = 12, offset = 0 } = {}) {
  const conditions = [`status = 'published'`];
  const params = [];

  if (category && category !== 'all') {
    params.push(category);
    conditions.push(`category = $${params.length}`);
  }
  if (typeof featured === 'boolean') {
    params.push(featured);
    conditions.push(`is_featured = $${params.length}`);
  }
  if (q && String(q).trim()) {
    params.push(`%${String(q).trim()}%`);
    conditions.push(`(title ILIKE $${params.length} OR summary ILIKE $${params.length})`);
  }

  const whereClause = conditions.join(' AND ');

  const countRes = await db.query(
    `SELECT COUNT(*)::int AS total FROM news_articles WHERE ${whereClause}`,
    params
  );

  const listParams = [...params, limit, offset];
  const { rows } = await db.query(
    `SELECT ${LIST_COLS}
     FROM news_articles
     WHERE ${whereClause}
     ORDER BY is_featured DESC, COALESCE(published_at, created_at) DESC, id DESC
     LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
    listParams
  );

  return {
    items: rows,
    total: countRes.rows[0]?.total || 0,
  };
}

export async function findPublicBySlug(slug) {
  const { rows } = await db.query(
    `SELECT ${PUBLIC_COLS}
     FROM news_articles
     WHERE slug = $1 AND status = 'published'
     LIMIT 1`,
    [slug]
  );
  return rows[0] || null;
}

export async function incrementViewCount(id) {
  await db.query(
    `UPDATE news_articles SET view_count = view_count + 1 WHERE id = $1`,
    [id]
  );
}

export async function listRelated({ category, excludeId, limit = 3 }) {
  const { rows } = await db.query(
    `SELECT ${LIST_COLS}
     FROM news_articles
     WHERE status = 'published' AND id <> $1
     ORDER BY (CASE WHEN category = $2 THEN 0 ELSE 1 END), COALESCE(published_at, created_at) DESC
     LIMIT $3`,
    [excludeId, category, limit]
  );
  return rows;
}

export async function findSlugExists(slug, excludeId = null) {
  const params = [slug];
  let sql = `SELECT 1 FROM news_articles WHERE slug = $1`;
  if (excludeId != null) {
    params.push(excludeId);
    sql += ` AND id <> $2`;
  }
  sql += ` LIMIT 1`;
  const { rows } = await db.query(sql, params);
  return rows.length > 0;
}

export async function adminList({ status, category, q, limit = 50, offset = 0 } = {}) {
  const conditions = [];
  const params = [];

  if (status && status !== 'all') {
    params.push(status);
    conditions.push(`status = $${params.length}`);
  }
  if (category && category !== 'all') {
    params.push(category);
    conditions.push(`category = $${params.length}`);
  }
  if (q && String(q).trim()) {
    params.push(`%${String(q).trim()}%`);
    conditions.push(`(title ILIKE $${params.length} OR slug ILIKE $${params.length})`);
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const countRes = await db.query(
    `SELECT COUNT(*)::int AS total FROM news_articles ${whereClause}`,
    params
  );

  const listParams = [...params, limit, offset];
  const { rows } = await db.query(
    `SELECT ${LIST_COLS}
     FROM news_articles
     ${whereClause}
     ORDER BY updated_at DESC, id DESC
     LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
    listParams
  );

  return {
    items: rows,
    total: countRes.rows[0]?.total || 0,
  };
}

export async function adminFindById(id) {
  const { rows } = await db.query(
    `SELECT ${PUBLIC_COLS}, created_by FROM news_articles WHERE id = $1 LIMIT 1`,
    [id]
  );
  return rows[0] || null;
}

export async function adminCreate(data) {
  const { rows } = await db.query(
    `INSERT INTO news_articles (
       slug, title, summary, cover_image_url, category, body_html,
       author_name, is_featured, status, published_at, seo_title, seo_description, created_by
     )
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
     RETURNING ${PUBLIC_COLS}, created_by`,
    [
      data.slug,
      data.title,
      data.summary || '',
      data.cover_image_url || null,
      data.category,
      data.body_html || '',
      data.author_name || 'FounderAI Team',
      Boolean(data.is_featured),
      data.status,
      data.published_at || null,
      data.seo_title || null,
      data.seo_description || null,
      data.created_by || null,
    ]
  );
  return rows[0];
}

export async function adminUpdate(id, data) {
  const { rows } = await db.query(
    `UPDATE news_articles
     SET slug = $2,
         title = $3,
         summary = $4,
         cover_image_url = $5,
         category = $6,
         body_html = $7,
         author_name = $8,
         is_featured = $9,
         status = $10,
         published_at = $11,
         seo_title = $12,
         seo_description = $13,
         updated_at = NOW()
     WHERE id = $1
     RETURNING ${PUBLIC_COLS}, created_by`,
    [
      id,
      data.slug,
      data.title,
      data.summary || '',
      data.cover_image_url || null,
      data.category,
      data.body_html || '',
      data.author_name || 'FounderAI Team',
      Boolean(data.is_featured),
      data.status,
      data.published_at || null,
      data.seo_title || null,
      data.seo_description || null,
    ]
  );
  return rows[0] || null;
}

export async function adminDelete(id) {
  const { rowCount } = await db.query(`DELETE FROM news_articles WHERE id = $1`, [id]);
  return rowCount > 0;
}
