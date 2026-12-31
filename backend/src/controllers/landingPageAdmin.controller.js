import landingPageAdminService from '../services/landingPage/landingPageAdmin.service.js';
import landingPageDomainService from '../services/landingPage/landingPageDomain.service.js';
import landingPageSubpageService from '../services/landingPage/landingPageSubpage.service.js';
import { INDUSTRY_LIST } from '../services/landing/industryDesignRules.js';
import { generateMultiPageSiteWithAiDirector } from '../services/landing/aiLandingDirector.service.js';
import {
  renderCustomAiMultiPageSite,
  renderIndustryMultiPageSite,
} from '../services/landing/industryLandingRenderer.service.js';
import { generateIndustryImage } from '../services/landing/landingImageGenerator.service.js';
import { logWorkspace, AUDIT_ACTIONS, AUDIT_ENTITY_TYPES } from '../services/audit.service.js';
import { getWorkspaceAuditContext } from '../utils/auditContext.util.js';
import landingPageRepository from '../repositories/landingPage.repository.js';
import { getWorkspaceContext, getWorkspaceScope } from '../utils/workspaceContext.util.js';
import { ingestLandingAttachments } from '../services/landing/landingAsset.service.js';
import { StorageQuotaExceededError } from '../services/storage/storageQuota.service.js';

/**
 * API quản trị — CRUD landing page HTML (auth + admin).
 */
class LandingPageAdminController {
  /**
   * GET /api/admin/landing-pages
   *
   * @param {import('express').Request} req
   * @param {import('express').Response} res
   */
  async list(req, res) {
    try {
      const rows = await landingPageAdminService.list(req.user);
      return res.json({ success: true, data: rows });
    } catch (error) {
      console.error('[LandingPageAdminController.list]', error);
      return res.status(500).json({ success: false, message: 'Không thể tải danh sách' });
    }
  }

  /**
   * GET /api/admin/landing-pages/:id
   *
   * @param {import('express').Request} req
   * @param {import('express').Response} res
   */
  async getById(req, res) {
    try {
      const id = parseInt(String(req.params.id), 10);
      if (!Number.isFinite(id)) {
        return res.status(400).json({ success: false, message: 'Id không hợp lệ' });
      }
      const row = await landingPageAdminService.getById(id, req.user);
      return res.json({ success: true, data: row });
    } catch (error) {
      const status = error.statusCode || 500;
      if (status >= 500) console.error('[LandingPageAdminController.getById]', error);
      return res.status(status).json({ success: false, message: error.message || 'Lỗi' });
    }
  }

  /**
   * POST /api/admin/landing-pages
   *
   * Body: slug, title?, htmlContent?, isPublished?
   *
   * @param {import('express').Request} req
   * @param {import('express').Response} res
   */
  async create(req, res) {
    try {
      const userId = req.user?.id;
      if (!userId) {
        return res.status(401).json({ success: false, message: 'Thiếu thông tin người dùng' });
      }
      const row = await landingPageAdminService.create(req.body || {}, req.user);
      await logWorkspace(
        getWorkspaceAuditContext(req),
        AUDIT_ACTIONS.LANDING_PAGE_CREATED,
        AUDIT_ENTITY_TYPES.LANDING_PAGE,
        row.id,
        { slug: row.slug, title: row.title, isPublished: row.isPublished }
      );
      return res.status(201).json({ success: true, data: row });
    } catch (error) {
      const status = error.statusCode || 500;
      if (status >= 500) console.error('[LandingPageAdminController.create]', error);
      return res.status(status).json({ success: false, message: error.message || 'Không thể tạo', ...(error.limitReached && { limitReached: true }) });
    }
  }

  /**
   * PUT /api/admin/landing-pages/:id
   *
   * @param {import('express').Request} req
   * @param {import('express').Response} res
   */
  async update(req, res) {
    try {
      const userId = req.user?.id;
      if (!userId) {
        return res.status(401).json({ success: false, message: 'Thiếu thông tin người dùng' });
      }
      const id = parseInt(String(req.params.id), 10);
      if (!Number.isFinite(id)) {
        return res.status(400).json({ success: false, message: 'Id không hợp lệ' });
      }
      const row = await landingPageAdminService.update(id, req.body || {}, req.user);
      await logWorkspace(
        getWorkspaceAuditContext(req),
        AUDIT_ACTIONS.LANDING_PAGE_UPDATED,
        AUDIT_ENTITY_TYPES.LANDING_PAGE,
        id,
        { slug: row.slug, title: row.title, isPublished: row.isPublished }
      );
      const response = { success: true, data: row };
      if (row?.warning) {
        response.warning = row.warning;
      }
      return res.json(response);
    } catch (error) {
      const status = error.statusCode || 500;
      if (status >= 500) console.error('[LandingPageAdminController.update]', error);
      return res.status(status).json({ success: false, message: error.message || 'Không thể cập nhật' });
    }
  }

  /**
   * DELETE /api/admin/landing-pages/:id
   *
   * @param {import('express').Request} req
   * @param {import('express').Response} res
   */
  async remove(req, res) {
    try {
      const id = parseInt(String(req.params.id), 10);
      if (!Number.isFinite(id)) {
        return res.status(400).json({ success: false, message: 'Id không hợp lệ' });
      }
      await landingPageAdminService.remove(id, req.user);
      await logWorkspace(
        getWorkspaceAuditContext(req),
        AUDIT_ACTIONS.LANDING_PAGE_DELETED,
        AUDIT_ENTITY_TYPES.LANDING_PAGE,
        id,
        {}
      );
      return res.json({ success: true });
    } catch (error) {
      const status = error.statusCode || 500;
      if (status >= 500) console.error('[LandingPageAdminController.remove]', error);
      return res.status(status).json({ success: false, message: error.message || 'Không thể xóa' });
    }
  }

  /**
   * GET /api/admin/landing-pages/:id/custom-domain
   */
  async getCustomDomain(req, res) {
    try {
      const id = parseInt(String(req.params.id), 10);
      if (!Number.isFinite(id)) {
        return res.status(400).json({ success: false, message: 'Id không hợp lệ' });
      }
      const data = await landingPageDomainService.getForLanding(id, req.user);
      return res.json({ success: true, data });
    } catch (error) {
      const status = error.statusCode || 500;
      if (status >= 500) console.error('[LandingPageAdminController.getCustomDomain]', error);
      return res.status(status).json({ success: false, message: error.message || 'Lỗi' });
    }
  }

  /**
   * POST /api/admin/landing-pages/:id/custom-domain/check
   * Body: { hostname: "lp.example.com", isApexDomain: false }
   * Xem trước DNS — KHÔNG ghi gì. 200 { verified, dnsRecords, message, ... }; verified=false vẫn là 200 (chưa đúng
   * không phải lỗi của request). Lỗi điều kiện (404 trang, 400 chưa xuất bản/hết hạn mức, 409 hostname trùng) như PUT.
   */
  async postCustomDomainCheck(req, res) {
    try {
      const id = parseInt(String(req.params.id), 10);
      if (!Number.isFinite(id)) {
        return res.status(400).json({ success: false, message: 'Id không hợp lệ' });
      }
      const hostname = String(req.body?.hostname || '').trim();
      const isApexDomain = Boolean(req.body?.isApexDomain);
      const data = await landingPageDomainService.checkHostname(id, hostname, isApexDomain, req.user);
      return res.json({ success: true, data });
    } catch (error) {
      const status = error.statusCode || 500;
      if (status >= 500) console.error('[LandingPageAdminController.postCustomDomainCheck]', error);
      return res.status(status).json({ success: false, message: error.message || 'Không kiểm tra được' });
    }
  }

  /**
   * PUT /api/admin/landing-pages/:id/custom-domain
   * Body: { hostname: "www.example.com", isApexDomain: false }
   * Chỉ kết nối khi DNS đã trỏ đúng; chưa đúng → 422 kèm `data` (bảng bản ghi cần thêm), không ghi gì.
   */
  async putCustomDomain(req, res) {
    try {
      const id = parseInt(String(req.params.id), 10);
      if (!Number.isFinite(id)) {
        return res.status(400).json({ success: false, message: 'Id không hợp lệ' });
      }
      const hostname = String(req.body?.hostname || '').trim();
      const isApexDomain = Boolean(req.body?.isApexDomain);
      const data = await landingPageDomainService.setHostname(id, hostname, isApexDomain, req.user);
      await logWorkspace(
        getWorkspaceAuditContext(req),
        AUDIT_ACTIONS.LANDING_DOMAIN_UPDATED,
        AUDIT_ENTITY_TYPES.LANDING_PAGE_DOMAIN,
        id,
        { hostname: data.hostname || hostname, status: data.status, isApexDomain }
      );
      return res.json({ success: true, data });
    } catch (error) {
      const status = error.statusCode || 500;
      if (status >= 500) console.error('[LandingPageAdminController.putCustomDomain]', error);
      return res.status(status).json({
        success: false,
        message: error.message || 'Không thể lưu',
        ...(error.data ? { data: error.data } : {}),
      });
    }
  }

  /**
   * POST /api/admin/landing-pages/:id/custom-domain/verify
   */
  async postCustomDomainVerify(req, res) {
    try {
      const id = parseInt(String(req.params.id), 10);
      if (!Number.isFinite(id)) {
        return res.status(400).json({ success: false, message: 'Id không hợp lệ' });
      }
      const data = await landingPageDomainService.verifyDns(id, req.user);
      await logWorkspace(
        getWorkspaceAuditContext(req),
        AUDIT_ACTIONS.LANDING_DOMAIN_VERIFIED,
        AUDIT_ENTITY_TYPES.LANDING_PAGE_DOMAIN,
        id,
        { hostname: data.hostname, status: data.status }
      );
      return res.json({ success: true, data });
    } catch (error) {
      const status = error.statusCode || 500;
      if (status >= 500) console.error('[LandingPageAdminController.postCustomDomainVerify]', error);
      return res.status(status).json({ success: false, message: error.message || 'Xác minh thất bại' });
    }
  }

  /**
   * DELETE /api/admin/landing-pages/:id/custom-domain
   */
  async deleteCustomDomain(req, res) {
    try {
      const id = parseInt(String(req.params.id), 10);
      if (!Number.isFinite(id)) {
        return res.status(400).json({ success: false, message: 'Id không hợp lệ' });
      }
      const data = await landingPageDomainService.remove(id, req.user);
      await logWorkspace(
        getWorkspaceAuditContext(req),
        AUDIT_ACTIONS.LANDING_DOMAIN_DELETED,
        AUDIT_ENTITY_TYPES.LANDING_PAGE_DOMAIN,
        id,
        {}
      );
      return res.json({ success: true, data });
    } catch (error) {
      const status = error.statusCode || 500;
      if (status >= 500) console.error('[LandingPageAdminController.deleteCustomDomain]', error);
      return res.status(status).json({ success: false, message: error.message || 'Không thể xóa' });
    }
  }

  /**
   * POST /api/admin/landing-pages/:id/free-link
   * Body: { slug?: string }
   * Cấp lại link miễn phí <slug>.founderai.biz cho trang mất link (domain_type='custom' mà không còn hàng tên miền).
   * Trang đang có tên miền riêng → 409 (không đụng); đã có link miễn phí đang chạy → 200, không đổi gì.
   */
  async postFreeLink(req, res) {
    try {
      const id = parseInt(String(req.params.id), 10);
      if (!Number.isFinite(id)) {
        return res.status(400).json({ success: false, message: 'Id không hợp lệ' });
      }
      const data = await landingPageAdminService.restoreFreeLink(id, req.body || {}, req.user);
      if (data.restored) {
        await logWorkspace(
          getWorkspaceAuditContext(req),
          AUDIT_ACTIONS.LANDING_DOMAIN_UPDATED,
          AUDIT_ENTITY_TYPES.LANDING_PAGE_DOMAIN,
          id,
          { hostname: data.domain?.hostname, status: data.domain?.status, restoredFreeLink: true }
        );
      }
      return res.json({ success: true, data });
    } catch (error) {
      const status = error.statusCode || 500;
      if (status >= 500) console.error('[LandingPageAdminController.postFreeLink]', error);
      return res.status(status).json({ success: false, message: error.message || 'Không thể cấp lại link miễn phí' });
    }
  }

  /**
   * GET /api/admin/landing-pages/:id/versions
   */
  async listVersions(req, res) {
    try {
      const id = parseInt(String(req.params.id), 10);
      if (!Number.isFinite(id)) {
        return res.status(400).json({ success: false, message: 'Id không hợp lệ' });
      }
      const data = await landingPageAdminService.listVersions(id, req.user);
      return res.json({ success: true, data });
    } catch (error) {
      const status = error.statusCode || 500;
      if (status >= 500) console.error('[LandingPageAdminController.listVersions]', error);
      return res.status(status).json({ success: false, message: error.message || 'Không thể tải danh sách phiên bản' });
    }
  }

  /**
   * GET /api/admin/landing-pages/:id/versions/:versionId/preview
   */
  async previewVersion(req, res) {
    try {
      const id = parseInt(String(req.params.id), 10);
      const versionId = parseInt(String(req.params.versionId), 10);
      if (!Number.isFinite(id) || !Number.isFinite(versionId)) {
        return res.status(400).json({ success: false, message: 'Id không hợp lệ' });
      }
      const data = await landingPageAdminService.previewVersion(id, versionId, req.user);
      return res.json({ success: true, data });
    } catch (error) {
      const status = error.statusCode || 500;
      if (status >= 500) console.error('[LandingPageAdminController.previewVersion]', error);
      return res.status(status).json({ success: false, message: error.message || 'Không thể xem trước phiên bản' });
    }
  }

  /**
   * DELETE /api/admin/landing-pages/:id/versions/:versionId
   */
  async deleteVersion(req, res) {
    try {
      const id = parseInt(String(req.params.id), 10);
      const versionId = parseInt(String(req.params.versionId), 10);
      if (!Number.isFinite(id) || !Number.isFinite(versionId)) {
        return res.status(400).json({ success: false, message: 'Id không hợp lệ' });
      }
      const data = await landingPageAdminService.deleteVersion(id, versionId, req.user);
      await logWorkspace(
        getWorkspaceAuditContext(req),
        AUDIT_ACTIONS.LANDING_VERSION_DELETED,
        AUDIT_ENTITY_TYPES.LANDING_PAGE_VERSION,
        versionId,
        { landingPageId: id }
      );
      return res.json({ success: true, data, message: 'Đã xóa phiên bản thành công' });
    } catch (error) {
      const status = error.statusCode || 500;
      if (status >= 500) console.error('[LandingPageAdminController.deleteVersion]', error);
      return res.status(status).json({ success: false, message: error.message || 'Không thể xóa phiên bản' });
    }
  }

  /**
   * GET /api/admin/landing-pages/:id/sheets-sync
   * Trả về cấu hình Google Sheets sync hiện tại của landing page.
   */
  async getSheetsSync(req, res) {
    try {
      const id = parseInt(String(req.params.id), 10);
      if (!Number.isFinite(id)) {
        return res.status(400).json({ success: false, message: 'Id không hợp lệ' });
      }
      const data = await landingPageAdminService.getSheetsSync(id, req.user);
      return res.json({ success: true, data });
    } catch (error) {
      const status = error.statusCode || 500;
      if (status >= 500) console.error('[LandingPageAdminController.getSheetsSync]', error);
      return res.status(status).json({ success: false, message: error.message || 'Lỗi' });
    }
  }

  /**
   * PUT /api/admin/landing-pages/:id/sheets-sync
   * Body: { enabled: bool, webhookUrl: string, sheetName?: string, secret?: string }
   * - Cho phép admin bật/tắt auto-sync lead sang Google Sheets (qua Google Apps Script webhook).
   * - Không ghi đè các key khác trong customConfig.
   */
  async putSheetsSync(req, res) {
    try {
      const id = parseInt(String(req.params.id), 10);
      if (!Number.isFinite(id)) {
        return res.status(400).json({ success: false, message: 'Id không hợp lệ' });
      }
      const data = await landingPageAdminService.updateSheetsSync(id, req.body || {}, req.user);
      await logWorkspace(
        getWorkspaceAuditContext(req),
        AUDIT_ACTIONS.LANDING_PAGE_UPDATED,
        AUDIT_ENTITY_TYPES.LANDING_PAGE,
        id,
        { sheetsSync: data }
      );
      return res.json({ success: true, data, message: 'Đã lưu cấu hình Google Sheets' });
    } catch (error) {
      const status = error.statusCode || 500;
      if (status >= 500) console.error('[LandingPageAdminController.putSheetsSync]', error);
      return res.status(status).json({ success: false, message: error.message || 'Không thể lưu cấu hình' });
    }
  }

  /**
   * POST /api/admin/landing-pages/assets
   *
   * Tải ảnh cho landing page (không qua AI).
   * Body: { tempId, originalName, contentType, size, landingPageId? }
   */
  async uploadAsset(req, res) {
    try {
      const context = getWorkspaceContext(req.user);
      const { tempId, originalName, contentType, size, landingPageId } = req.body || {};

      if (!tempId) {
        return res.status(400).json({ success: false, message: 'Thiếu tempId tệp tạm' });
      }

      let resolvedLandingPageId = null;
      if (landingPageId) {
        const scope = getWorkspaceScope(req.user);
        const lp = await landingPageRepository.findByIdInScope(landingPageId, scope).catch(() => null);
        if (lp) {
          resolvedLandingPageId = lp.id;
        }
      }

      const { assets, documents } = await ingestLandingAttachments({
        files: [{ tempId, originalName, contentType, size }],
        ownerUserId: context.workspaceOwnerId,
        actorUserId: req.user.id,
        landingPageId: resolvedLandingPageId,
        imagesOnly: true,
      });

      if (documents.length > 0 || assets.length === 0) {
        return res.status(400).json({ success: false, message: 'Chỉ nhận ảnh PNG/JPG/WebP/GIF/HEIC' });
      }

      const asset = assets[0];
      return res.json({
        success: true,
        data: {
          url: asset.url,
          storageKey: asset.storageKey,
          originalName: asset.originalName,
          sizeBytes: asset.sizeBytes,
        },
      });
    } catch (error) {
      if (error instanceof StorageQuotaExceededError) {
        return res.status(error.status || 413).json({
          success: false,
          code: error.code || 'STORAGE_QUOTA_EXCEEDED',
          message: error.message,
          data: error.usage,
        });
      }
      const status = error.status || error.statusCode || 500;
      if (status >= 500) {
        console.error('[LandingPageAdminController.uploadAsset]', error);
      }
      return res.status(status).json({
        success: false,
        message: error.message || 'Lỗi khi tải ảnh lên',
      });
    }
  }

  /**
   * POST /api/admin/landing-pages/:id/duplicate
   * Nhân bản nhanh một Landing Page thành bản nháp mới.
   */
  async duplicate(req, res) {
    try {
      const id = parseInt(String(req.params.id), 10);
      if (!Number.isFinite(id)) {
        return res.status(400).json({ success: false, message: 'Id không hợp lệ' });
      }
      const created = await landingPageAdminService.duplicate(id, req.user);
      return res.status(201).json({ success: true, data: created });
    } catch (error) {
      const status = error.statusCode || 500;
      if (status >= 500) console.error('[LandingPageAdminController.duplicate]', error);
      return res.status(status).json({
        success: false,
        message: error.message || 'Không thể nhân bản trang lúc này',
        ...(error.limitReached && { limitReached: true }),
      });
    }
  }

  /**
   * POST /api/admin/landing-pages/:id/cro-audit
   * Chấm điểm tối ưu chuyển đổi (CRO) dựa trên HTML và số liệu thực tế của trang.
   */
  async croAudit(req, res) {
    try {
      const id = parseInt(String(req.params.id), 10);
      if (!Number.isFinite(id)) {
        return res.status(400).json({ success: false, message: 'Id không hợp lệ' });
      }
      const audit = await landingPageAdminService.croAudit(id, req.user, req.body?.stats || {});
      return res.json({ success: true, data: audit });
    } catch (error) {
      const status = error.statusCode || 500;
      if (status >= 500) console.error('[LandingPageAdminController.croAudit]', error);
      return res.status(status).json({ success: false, message: error.message || 'Không thể chấm điểm trang lúc này' });
    }
  }

  async listSubpages(req, res) {
    try {
      const id = parseInt(String(req.params.id), 10);
      if (!Number.isFinite(id)) return res.status(400).json({ success: false, message: 'Id không hợp lệ' });
      const data = await landingPageSubpageService.list(id, req.user);
      return res.json({ success: true, data });
    } catch (error) {
      const status = error.statusCode || 500;
      if (status >= 500) console.error('[LandingPageAdminController.listSubpages]', error);
      return res.status(status).json({ success: false, message: error.message || 'Không thể tải danh sách trang con' });
    }
  }

  async createSubpage(req, res) {
    try {
      const id = parseInt(String(req.params.id), 10);
      if (!Number.isFinite(id)) return res.status(400).json({ success: false, message: 'Id không hợp lệ' });
      const data = await landingPageSubpageService.create(id, req.body || {}, req.user);
      return res.status(201).json({ success: true, data });
    } catch (error) {
      const status = error.statusCode || 500;
      if (status >= 500) console.error('[LandingPageAdminController.createSubpage]', error);
      return res.status(status).json({ success: false, message: error.message || 'Không thể tạo trang con' });
    }
  }

  async updateSubpage(req, res) {
    try {
      const id = parseInt(String(req.params.id), 10);
      const subpageId = parseInt(String(req.params.subpageId), 10);
      if (!Number.isFinite(id) || !Number.isFinite(subpageId)) {
        return res.status(400).json({ success: false, message: 'Id không hợp lệ' });
      }
      const data = await landingPageSubpageService.update(id, subpageId, req.body || {}, req.user);
      return res.json({ success: true, data });
    } catch (error) {
      const status = error.statusCode || 500;
      if (status >= 500) console.error('[LandingPageAdminController.updateSubpage]', error);
      return res.status(status).json({ success: false, message: error.message || 'Không thể cập nhật trang con' });
    }
  }

  async deleteSubpage(req, res) {
    try {
      const id = parseInt(String(req.params.id), 10);
      const subpageId = parseInt(String(req.params.subpageId), 10);
      if (!Number.isFinite(id) || !Number.isFinite(subpageId)) {
        return res.status(400).json({ success: false, message: 'Id không hợp lệ' });
      }
      const data = await landingPageSubpageService.remove(id, subpageId, req.user);
      return res.json({ success: true, data });
    } catch (error) {
      const status = error.statusCode || 500;
      if (status >= 500) console.error('[LandingPageAdminController.deleteSubpage]', error);
      return res.status(status).json({ success: false, message: error.message || 'Không thể xoá trang con' });
    }
  }

  async reorderSubpages(req, res) {
    try {
      const id = parseInt(String(req.params.id), 10);
      if (!Number.isFinite(id)) return res.status(400).json({ success: false, message: 'Id không hợp lệ' });
      const data = await landingPageSubpageService.reorder(id, req.body?.orderedIds || [], req.user);
      return res.json({ success: true, data });
    } catch (error) {
      const status = error.statusCode || 500;
      if (status >= 500) console.error('[LandingPageAdminController.reorderSubpages]', error);
      return res.status(status).json({ success: false, message: error.message || 'Không thể sắp xếp trang con' });
    }
  }

  // ============ Landing Studio V2 ============

  async listV2Industries(_req, res) {
    const data = INDUSTRY_LIST.map((item) => ({
      key: item.key,
      label: item.label,
      shortLabel: item.shortLabel,
      tagline: item.tagline,
      servicePage: item.servicePage,
      swatches: [item.palette.bg, item.palette.accent, item.palette.ink],
    }));
    return res.json({ success: true, data });
  }

  async generateV2Site(req, res) {
    try {
      const { workspaceOwnerId } = getWorkspaceContext(req.user);
      const data = await generateMultiPageSiteWithAiDirector({
        brief: req.body?.brief || '',
        industryOverride: req.body?.industry || null,
        existingPageData: req.body?.existingPageData || null,
        existingImages: req.body?.existingImages || null,
        ownerUserId: workspaceOwnerId,
      });
      return res.json({ success: true, data });
    } catch (error) {
      const status = error.statusCode || 500;
      if (status >= 500) console.error('[LandingPageAdminController.generateV2Site]', error);
      return res.status(status).json({
        success: false,
        message: error.message || 'Không thể tạo trang lúc này',
      });
    }
  }

  async rerenderV2Site(req, res) {
    try {
      const pageData = req.body?.pageData || {};
      const industryKey = req.body?.industry || 'ecommerce_retail';
      const images = req.body?.images || {};
      const hasCustomPages = Array.isArray(pageData.pages) && pageData.pages.length > 0;
      const rendered = hasCustomPages
        ? renderCustomAiMultiPageSite({
            brandName: pageData.brandName || 'Thương hiệu của bạn',
            siteTitle: pageData.siteTitle || pageData.brandName || '',
            promoBanner: pageData.promoBanner || '',
            industryKey,
            images,
            customPages: pageData.pages,
          })
        : renderIndustryMultiPageSite({
            pageData,
            industryKey,
            images,
          });
      return res.json({ success: true, data: rendered });
    } catch (error) {
      console.error('[LandingPageAdminController.rerenderV2Site]', error);
      return res.status(500).json({ success: false, message: 'Không thể đổi phong cách lúc này' });
    }
  }

  async regenerateV2Image(req, res) {
    try {
      const { workspaceOwnerId } = getWorkspaceContext(req.user);
      const data = await generateIndustryImage({
        prompt: req.body?.prompt || '',
        industryKey: req.body?.industry || 'ecommerce_retail',
        slot: req.body?.slot === 'story' ? 'story' : 'hero',
        ownerUserId: workspaceOwnerId,
      });
      return res.json({ success: true, data });
    } catch (error) {
      console.error('[LandingPageAdminController.regenerateV2Image]', error);
      return res.status(500).json({ success: false, message: 'Không thể tạo ảnh mới lúc này' });
    }
  }
}

export default new LandingPageAdminController();

