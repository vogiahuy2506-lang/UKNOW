import landingPageRepository from '../../repositories/landingPage.repository.js';
import landingPageSubpageRepository from '../../repositories/landingPageSubpage.repository.js';
import { invalidateDomainResolverPayload } from '../../middleware/domainResolver.js';

const RESERVED_SUBPATHS = new Set([
  'api',
  'lp',
  'lp-assets',
  'assets',
  'static',
  'admin',
  'login',
  'register',
  'favicon.ico',
  'robots.txt',
  'sitemap.xml',
]);

const MAX_SUBPAGES_PER_SITE = 20;

export function normalizeSubpagePath(rawPath) {
  const cleaned = String(rawPath || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/^\/+|\/+$/g, '')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return cleaned;
}

export function validateSubpagePath(rawPath) {
  const path = normalizeSubpagePath(rawPath);
  if (!path || path.length < 2) {
    const err = new Error('Đường dẫn trang con phải có ít nhất 2 ký tự (VD: bang-gia, gioi-thieu, cam-on)');
    err.statusCode = 400;
    throw err;
  }
  if (RESERVED_SUBPATHS.has(path)) {
    const err = new Error(`Đường dẫn "/${path}" thuộc hệ thống, vui lòng chọn tên khác`);
    err.statusCode = 400;
    throw err;
  }
  return path;
}

function sanitizeSeoMeta(raw) {
  if (!raw || typeof raw !== 'object') return {};
  return {
    title: String(raw.title || '').trim().slice(0, 140),
    description: String(raw.description || '').trim().slice(0, 320),
    ogImage: String(raw.ogImage || '').trim().slice(0, 500),
  };
}

async function assertCanAccessLandingPage(landingPageId, user) {
  const page = await landingPageRepository.findById(landingPageId);
  if (!page) {
    const err = new Error('Không tìm thấy trang web');
    err.statusCode = 404;
    throw err;
  }
  if (user && user.role !== 'superadmin') {
    const ownerId = Number(user.workspaceOwnerId || user.id);
    const pageOwner = Number(page.workspaceOwnerId || page.idUser || 0);
    if (pageOwner && ownerId && pageOwner !== ownerId) {
      const err = new Error('Bạn không có quyền chỉnh sửa trang web này');
      err.statusCode = 403;
      throw err;
    }
  }
  return page;
}

class LandingPageSubpageService {
  async list(landingPageId, user) {
    await assertCanAccessLandingPage(landingPageId, user);
    return landingPageSubpageRepository.listByLandingPageId(landingPageId);
  }

  async create(landingPageId, payload = {}, user) {
    const site = await assertCanAccessLandingPage(landingPageId, user);
    const count = await landingPageSubpageRepository.countByLandingPageId(landingPageId);
    if (count >= MAX_SUBPAGES_PER_SITE) {
      const err = new Error(`Mỗi website hỗ trợ tối đa ${MAX_SUBPAGES_PER_SITE} trang con`);
      err.statusCode = 400;
      throw err;
    }

    const title = String(payload.title || '').trim().slice(0, 255);
    if (!title) {
      const err = new Error('Vui lòng nhập tên trang con');
      err.statusCode = 400;
      throw err;
    }
    const path = validateSubpagePath(payload.path || title);
    const existing = await landingPageSubpageRepository.findByPath(landingPageId, path);
    if (existing) {
      const err = new Error(`Đường dẫn "/${path}" đã tồn tại trong website này`);
      err.statusCode = 409;
      throw err;
    }

    const created = await landingPageSubpageRepository.create({
      landingPageId,
      path,
      title,
      htmlContent: String(payload.htmlContent || ''),
      seoMeta: sanitizeSeoMeta(payload.seoMeta),
      isPublished: payload.isPublished !== false,
      sortOrder: count,
    });
    invalidateDomainResolverPayload(site.id, site.slug);
    return created;
  }

  async update(landingPageId, subpageId, payload = {}, user) {
    const site = await assertCanAccessLandingPage(landingPageId, user);
    const current = await landingPageSubpageRepository.findById(landingPageId, subpageId);
    if (!current) {
      const err = new Error('Không tìm thấy trang con');
      err.statusCode = 404;
      throw err;
    }

    const updates = {};
    if (payload.title !== undefined) {
      const nextTitle = String(payload.title || '').trim().slice(0, 255);
      if (!nextTitle) {
        const err = new Error('Tên trang con không được để trống');
        err.statusCode = 400;
        throw err;
      }
      updates.title = nextTitle;
    }
    if (payload.path !== undefined) {
      const nextPath = validateSubpagePath(payload.path);
      if (nextPath !== current.path) {
        const dup = await landingPageSubpageRepository.findByPath(landingPageId, nextPath);
        if (dup && dup.id !== current.id) {
          const err = new Error(`Đường dẫn "/${nextPath}" đã tồn tại trong website này`);
          err.statusCode = 409;
          throw err;
        }
      }
      updates.path = nextPath;
    }
    if (payload.htmlContent !== undefined) {
      updates.htmlContent = String(payload.htmlContent || '');
    }
    if (payload.seoMeta !== undefined) {
      updates.seoMeta = sanitizeSeoMeta(payload.seoMeta);
    }
    if (payload.isPublished !== undefined) {
      updates.isPublished = Boolean(payload.isPublished);
    }
    if (payload.sortOrder !== undefined) {
      updates.sortOrder = Number(payload.sortOrder) || 0;
    }

    const updated = await landingPageSubpageRepository.update(landingPageId, subpageId, updates);
    invalidateDomainResolverPayload(site.id, site.slug);
    return updated;
  }

  async remove(landingPageId, subpageId, user) {
    const site = await assertCanAccessLandingPage(landingPageId, user);
    const deleted = await landingPageSubpageRepository.remove(landingPageId, subpageId);
    if (!deleted) {
      const err = new Error('Không tìm thấy trang con để xoá');
      err.statusCode = 404;
      throw err;
    }
    invalidateDomainResolverPayload(site.id, site.slug);
    return { deleted: true };
  }

  async reorder(landingPageId, orderedIds = [], user) {
    const site = await assertCanAccessLandingPage(landingPageId, user);
    const ids = (Array.isArray(orderedIds) ? orderedIds : [])
      .map((v) => parseInt(String(v), 10))
      .filter((v) => Number.isFinite(v));
    const list = await landingPageSubpageRepository.reorder(landingPageId, ids);
    invalidateDomainResolverPayload(site.id, site.slug);
    return list;
  }
}

export default new LandingPageSubpageService();
