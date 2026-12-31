import db from '../config/database.js';

function mapRow(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    landingPageId: Number(row.landing_page_id),
    path: row.path,
    title: row.title,
    htmlContent: row.html_content || '',
    seoMeta: row.seo_meta && typeof row.seo_meta === 'object' ? row.seo_meta : {},
    isPublished: row.is_published !== false,
    sortOrder: Number(row.sort_order) || 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

class LandingPageSubpageRepository {
  async listByLandingPageId(landingPageId) {
    const { rows } = await db.query(
      `SELECT id, landing_page_id, path, title, html_content, seo_meta, is_published, sort_order, created_at, updated_at
       FROM landing_page_subpages
       WHERE landing_page_id = $1
       ORDER BY sort_order ASC, id ASC`,
      [landingPageId]
    );
    return rows.map(mapRow);
  }

  async findById(landingPageId, subpageId) {
    const { rows } = await db.query(
      `SELECT id, landing_page_id, path, title, html_content, seo_meta, is_published, sort_order, created_at, updated_at
       FROM landing_page_subpages
       WHERE landing_page_id = $1 AND id = $2
       LIMIT 1`,
      [landingPageId, subpageId]
    );
    return mapRow(rows[0]);
  }

  async findPublishedByPath(landingPageId, subPath) {
    const { rows } = await db.query(
      `SELECT id, landing_page_id, path, title, html_content, seo_meta, is_published, sort_order, created_at, updated_at
       FROM landing_page_subpages
       WHERE landing_page_id = $1 AND path = $2 AND is_published = true
       LIMIT 1`,
      [landingPageId, subPath]
    );
    return mapRow(rows[0]);
  }

  async findByPath(landingPageId, subPath) {
    const { rows } = await db.query(
      `SELECT id, landing_page_id, path, title, html_content, seo_meta, is_published, sort_order, created_at, updated_at
       FROM landing_page_subpages
       WHERE landing_page_id = $1 AND path = $2
       LIMIT 1`,
      [landingPageId, subPath]
    );
    return mapRow(rows[0]);
  }

  async countByLandingPageId(landingPageId) {
    const { rows } = await db.query(
      `SELECT COUNT(*)::int AS total FROM landing_page_subpages WHERE landing_page_id = $1`,
      [landingPageId]
    );
    return rows[0]?.total || 0;
  }

  async create({ landingPageId, path, title, htmlContent = '', seoMeta = {}, isPublished = true, sortOrder = 0 }) {
    const { rows } = await db.query(
      `INSERT INTO landing_page_subpages (landing_page_id, path, title, html_content, seo_meta, is_published, sort_order)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7)
       RETURNING id, landing_page_id, path, title, html_content, seo_meta, is_published, sort_order, created_at, updated_at`,
      [landingPageId, path, title, htmlContent, JSON.stringify(seoMeta || {}), isPublished, sortOrder]
    );
    return mapRow(rows[0]);
  }

  async update(landingPageId, subpageId, fields = {}) {
    const sets = [];
    const values = [];
    let idx = 1;

    if (fields.path !== undefined) {
      sets.push(`path = $${idx++}`);
      values.push(fields.path);
    }
    if (fields.title !== undefined) {
      sets.push(`title = $${idx++}`);
      values.push(fields.title);
    }
    if (fields.htmlContent !== undefined) {
      sets.push(`html_content = $${idx++}`);
      values.push(fields.htmlContent);
    }
    if (fields.seoMeta !== undefined) {
      sets.push(`seo_meta = $${idx++}::jsonb`);
      values.push(JSON.stringify(fields.seoMeta || {}));
    }
    if (fields.isPublished !== undefined) {
      sets.push(`is_published = $${idx++}`);
      values.push(Boolean(fields.isPublished));
    }
    if (fields.sortOrder !== undefined) {
      sets.push(`sort_order = $${idx++}`);
      values.push(Number(fields.sortOrder) || 0);
    }

    if (sets.length === 0) {
      return this.findById(landingPageId, subpageId);
    }

    sets.push('updated_at = NOW()');
    values.push(landingPageId, subpageId);

    const { rows } = await db.query(
      `UPDATE landing_page_subpages
       SET ${sets.join(', ')}
       WHERE landing_page_id = $${idx++} AND id = $${idx}
       RETURNING id, landing_page_id, path, title, html_content, seo_meta, is_published, sort_order, created_at, updated_at`,
      values
    );
    return mapRow(rows[0]);
  }

  async remove(landingPageId, subpageId) {
    const { rowCount } = await db.query(
      `DELETE FROM landing_page_subpages WHERE landing_page_id = $1 AND id = $2`,
      [landingPageId, subpageId]
    );
    return rowCount > 0;
  }

  async reorder(landingPageId, orderedIds = []) {
    if (!Array.isArray(orderedIds) || orderedIds.length === 0) {
      return this.listByLandingPageId(landingPageId);
    }
    for (let i = 0; i < orderedIds.length; i += 1) {
      await db.query(
        `UPDATE landing_page_subpages
         SET sort_order = $1, updated_at = NOW()
         WHERE landing_page_id = $2 AND id = $3`,
        [i, landingPageId, orderedIds[i]]
      );
    }
    return this.listByLandingPageId(landingPageId);
  }
}

export default new LandingPageSubpageRepository();
