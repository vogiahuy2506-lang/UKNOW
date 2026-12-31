import campaignCustomerRepository from '../repositories/campaign/campaignCustomer.repository.js';
import customerHelperService from '../services/customer/customerHelper.service.js';
import customerQueryService from '../services/customer/customerQuery.service.js';
import customerExportService from '../services/customer/customerExport.service.js';
import customerInterestedService from '../services/customer/customerInterested.service.js';
import customerJourneyService from '../services/customer/customerJourney.service.js';
import customerProfileService from '../services/customer/customerProfile.service.js';
import customerCampaignJourneyDetailService from '../services/customer/customerCampaignJourneyDetail.service.js';
import customerEmailTrackingService from '../services/customer/customerEmailTracking.service.js';
import customerZaloTrackingService from '../services/customer/customerZaloTracking.service.js';
import customerMutationService from '../services/customer/customerMutation.service.js';
import customerTimelineService from '../services/customer/customerTimeline.service.js';
import crmPipelineService from '../services/customer/crmPipeline.service.js';
import { PLATFORM_STORE_ADMIN_ONLY } from '../services/founderai/platformStoreAccess.service.js';
import { getWorkspaceContext } from '../utils/workspaceContext.util.js';
import { getWorkspaceAuditContext } from '../utils/auditContext.util.js';
import { logWorkspace, AUDIT_ACTIONS, AUDIT_ENTITY_TYPES } from '../services/audit.service.js';

class CustomerController {
  sendTrackingPixel(res) {
    const { buffer, headers } = customerHelperService.getTrackingPixelResponse();
    res.set(headers);
    return res.status(200).send(buffer);
  }

  mapJourneyEvent(row) {
    return customerHelperService.mapJourneyEvent(row);
  }

  async ensureCampaignParticipation(client, campaignId, customerId, runId = null) {
    await campaignCustomerRepository.ensureCampaignParticipation(client, campaignId, customerId, runId);
  }

  async resolvePurchaseOrderStatusExpr(alias = 'cp') {
    return customerHelperService.resolvePurchaseOrderStatusExpr(alias);
  }

  normalizeCustomerSource(value) {
    return customerHelperService.normalizeCustomerSource(value);
  }

  // Lấy danh sách customers
  /**
   * Lấy danh sách khách hàng của user (phân trang, lọc theo status/source/campaign/search).
   * @param {import('express').Request} req - query: { page, limit, status, search, source, consentSource, emailStatus, campaignId }
   * @param {import('express').Response} res
   */
  async getAll(req, res) {
    try {
      const userId = getWorkspaceContext(req.user).workspaceOwnerId;
      const { page = 1, limit = 10, status, search, source, campaignId, consentSource, emailStatus, tagIds } = req.query;
      const purchaseOrderStatusExpr = await this.resolvePurchaseOrderStatusExpr('cp');
      const data = await customerQueryService.getAllCustomers({
        userId,
        page,
        limit,
        status,
        search,
        source,
        consentSource,
        emailStatus,
        campaignId,
        tagIds,
        purchaseOrderStatusExpr,
      });

      res.json({
        success: true,
        data,
      });
    } catch (error) {
      if (error.statusCode) {
        return res.status(error.statusCode).json({ success: false, message: error.message });
      }
      console.error('Get customers error:', error);
      res.status(500).json({
        success: false,
        message: 'Lỗi server'
      });
    }
  }

  /**
   * Xuất khách ra CSV (UTF-8 có BOM) theo đúng bộ lọc của danh sách, tối đa 10.000 dòng.
   * Ghi từng đợt xuống kết nối thay vì dựng một chuỗi khổng lồ; bị cắt thì báo qua `X-Export-Truncated`.
   *
   * @param {import('express').Request} req - query: { status, search, source, consentSource, emailStatus, campaignId }
   * @param {import('express').Response} res
   */
  async exportCsv(req, res) {
    try {
      const userId = getWorkspaceContext(req.user).workspaceOwnerId;
      const purchaseOrderStatusExpr = await this.resolvePurchaseOrderStatusExpr('cp');
      const { header, lines, rowCount, truncated } = await customerExportService.buildCustomerCsv({
        userId,
        filters: req.query,
        purchaseOrderStatusExpr,
      });

      const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      res.status(200);
      res.set({
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="khach-hang-${stamp}.csv"`,
        'Cache-Control': 'no-store',
        'X-Export-Row-Count': String(rowCount),
        'X-Export-Truncated': truncated ? 'true' : 'false',
        'Access-Control-Expose-Headers': 'Content-Disposition, X-Export-Row-Count, X-Export-Truncated',
      });
      res.write(header);
      const CHUNK_LINES = 500;
      for (let index = 0; index < lines.length; index += CHUNK_LINES) {
        res.write(lines.slice(index, index + CHUNK_LINES).join(''));
      }
      return res.end();
    } catch (error) {
      if (res.headersSent) {
        console.error('Export customers csv error (đã gửi một phần):', error);
        return res.end();
      }
      if (error.statusCode) {
        return res.status(error.statusCode).json({ success: false, message: error.message });
      }
      console.error('Export customers csv error:', error);
      return res.status(500).json({ success: false, message: 'Lỗi server' });
    }
  }

  /**
   * Lấy danh sách tin nhắn Zalo group đã gửi trong một chiến dịch.
   * Dùng cho tab thống kê click/nội dung tin ở trang khách hàng chiến dịch Zalo group.
   *
   * @param {import('express').Request} req - params: { campaignId }, query: { page?, limit?, search? }
   * @param {import('express').Response} res
   * @returns {Promise<void>}
   */
  async getCampaignZaloGroupMessages(req, res) {
    try {
      const userId = getWorkspaceContext(req.user).workspaceOwnerId;
      const purchaseOrderStatusExpr = await this.resolvePurchaseOrderStatusExpr('cp');
      const data = await customerQueryService.getCampaignZaloGroupMessages({
        userId,
        campaignId: req.params.campaignId,
        page: req.query.page,
        limit: req.query.limit,
        search: req.query.search,
        purchaseOrderStatusExpr,
      });

      res.json({
        success: true,
        data,
      });
    } catch (error) {
      if (error.statusCode) {
        return res.status(error.statusCode).json({
          success: false,
          message: error.message,
        });
      }
      console.error('Get campaign zalo group messages error:', error);
      return res.status(500).json({
        success: false,
        message: 'Lỗi server',
      });
    }
  }
  // Lay danh sach khach hang da de lai thong tin va khoa hoc quan tam/mua on-hold
  /**
   * Lấy danh sách khách hàng đã để lại thông tin quan tâm hoặc đã mua khoá học.
   * @param {import('express').Request} req - query: { page, limit, search, courseCode, status, campaignId, courseQuery }
   * @param {import('express').Response} res
   */
  async getInterestedCustomersWithCourses(req, res) {
    try {
      const userId = getWorkspaceContext(req.user).workspaceOwnerId;
      const purchaseOrderStatusExpr = await this.resolvePurchaseOrderStatusExpr('cp');
      const data = await customerInterestedService.getInterestedCustomersWithCourses({
        userId,
        campaignId: req.query.campaignId,
        limit: req.query.limit,
        courseIds: req.query.courseIds,
        courseStatuses: req.query.courseStatuses,
        courseQuery: req.query.courseQuery,
        customerType: req.query.customerType,
        purchaseOrderStatusExpr,
        tagIds: req.query.tagIds,
      });

      res.json({
        success: true,
        data,
      });
    } catch (error) {
      if (error.statusCode === 400) {
        return res.status(400).json({ success: false, message: error.message });
      }
      console.error('Get interested customers with courses error:', error);
      res.status(500).json({
        success: false,
        message: 'Khong the lay du lieu khach hang de lai thong tin',
      });
    }
  }

  /**
   * Lấy danh sách khách hàng từ Founder AI API dựa trên orders
   * Map course_code (DB) với product_id (API)
   * @param {import('express').Request} req
   * @param {import('express').Response} res
   */
  async getInterestedCustomersFromUknowApi(req, res) {
    try {
      const userId = getWorkspaceContext(req.user).workspaceOwnerId;
      const data = await customerInterestedService.getInterestedCustomersFromUknowApi({
        userId,
        limit: req.query.limit,
        courseIds: req.query.courseIds,
        courseQuery: req.query.courseQuery,
        customerType: req.query.customerType,
      });

      res.json({
        success: true,
        data,
      });
    } catch (error) {
      if (error.code === PLATFORM_STORE_ADMIN_ONLY) {
        return res.status(403).json({ success: false, message: error.message, code: error.code });
      }
      console.error('Get interested customers from Founder AI API error:', error.response?.data || error.message);
      res.status(500).json({
        success: false,
        message: 'Khong the lay du lieu khach hang tu Founder AI API',
      });
    }
  }

  // Lấy chi tiết customer
  /**
   * Lấy thông tin chi tiết khách hàng: thông tin cơ bản, lịch sử mua hàng, email journey, hành trình.
   * @param {import('express').Request} req - params: { id }
   * @param {import('express').Response} res
   */
  async getById(req, res) {
    try {
      const userId = getWorkspaceContext(req.user).workspaceOwnerId;
      const customerId = parseInt(req.params.id, 10);
      const data = await customerProfileService.getById({
        userId,
        customerId,
      });
      if (!data) {
        return res.status(404).json({
          success: false,
          message: 'Không tìm thấy khách hàng'
        });
      }

      res.json({
        success: true,
        data,
      });
    } catch (error) {
      console.error('Get customer error:', error);
      res.status(500).json({
        success: false,
        message: 'Lỗi server'
      });
    }
  }

  // Tạo mới customer
  // Lấy danh sách campaign mà customer đã tham gia
  /**
   * Lấy danh sách các campaign mà khách hàng đã tham gia.
   * @param {import('express').Request} req - params: { id }
   * @param {import('express').Response} res
   */
  async getCampaignParticipations(req, res) {
    try {
      const userId = getWorkspaceContext(req.user).workspaceOwnerId;
      const customerId = parseInt(req.params.id, 10);
      const data = await customerJourneyService.getCampaignParticipations({
        userId,
        customerId,
      });

      res.json({
        success: true,
        data,
      });
    } catch (error) {
      if (error.statusCode) {
        return res.status(error.statusCode).json({
          success: false,
          message: error.message,
        });
      }
      console.error('Get campaign participations error:', error);
      res.status(500).json({
        success: false,
        message: 'Lỗi server',
      });
    }
  }

  // Lấy hành trình customer (hỗ trợ lọc theo campaign)
  /**
   * Lấy hành trình tương tác của khách hàng (tất cả sự kiện journey_events), có thể lọc theo campaign.
   * @param {import('express').Request} req - params: { id }, query: { campaignId?, page?, limit? }
   * @param {import('express').Response} res
   */
  async getJourney(req, res) {
    try {
      const userId = getWorkspaceContext(req.user).workspaceOwnerId;
      const customerId = parseInt(req.params.id, 10);
      const { timeline, summary } = await customerJourneyService.getJourney({
        userId,
        customerId,
        campaignId: req.query.campaignId,
      });

      res.json({
        success: true,
        data: timeline,
        summary,
      });
    } catch (error) {
      if (error.statusCode) {
        return res.status(error.statusCode).json({
          success: false,
          message: error.message,
        });
      }
      console.error('Get customer journey error:', error);
      res.status(500).json({
        success: false,
        message: 'Lỗi server',
      });
    }
  }

  /**
   * Nội dung một email đã gửi cho khách (nạp riêng khi mở email, không kèm trong hồ sơ/journey).
   * @param {import('express').Request} req - params: { id, emailId }
   * @param {import('express').Response} res
   */
  async getEmailBody(req, res) {
    try {
      const userId = getWorkspaceContext(req.user).workspaceOwnerId;
      const data = await customerJourneyService.getEmailBody({
        userId,
        customerId: parseInt(req.params.id, 10),
        emailId: parseInt(req.params.emailId, 10),
      });
      res.json({ success: true, data });
    } catch (error) {
      if (error.statusCode) {
        return res.status(error.statusCode).json({ success: false, message: error.message });
      }
      console.error('Get customer email body error:', error);
      res.status(500).json({ success: false, message: 'Lỗi server' });
    }
  }

  // Chi tiết hành trình customer trong 1 campaign
  /**
   * Lấy chi tiết hành trình của khách hàng trong một campaign cụ thể: email, mua hàng, sự kiện.
   * @param {import('express').Request} req - params: { id, campaignId }
   * @param {import('express').Response} res
   */
  async getCampaignJourneyDetail(req, res) {
    try {
      const userId = getWorkspaceContext(req.user).workspaceOwnerId;
      const customerId = parseInt(req.params.id, 10);
      const campaignId = parseInt(req.params.campaignId, 10);
      const data = await customerCampaignJourneyDetailService.getCampaignJourneyDetail({
        userId,
        customerId,
        campaignId,
      });

      res.json({
        success: true,
        data,
      });
    } catch (error) {
      if (error.statusCode) {
        return res.status(error.statusCode).json({
          success: false,
          message: error.message,
        });
      }
      console.error('Get campaign journey detail error:', error);
      res.status(500).json({
        success: false,
        message: 'Lỗi server',
      });
    }
  }

  // Tracking mở email qua pixel
  /**
   * Tracking email open: trả về ảnh pixel 1x1 và ghi nhận sự kiện mở email.
   * Endpoint công khai (không cần auth). Token được nhúng trong URL email.
   * @param {import('express').Request} req - params: { token }
   * @param {import('express').Response} res
   */
  async trackEmailOpen(req, res) {
    const token = String(req.params.token || '').trim();
    // req.ip đã tính theo `trust proxy` (chỉ tin chặng proxy nội bộ/Cloudflare) — không đọc thẳng
    // X-Forwarded-For vì client tự đặt được header này.
    const clientIp = req.ip || req.socket?.remoteAddress || null;
    const userAgent = req.get('user-agent') || null;
    const referer = req.get('referer') || null;
    // PLAN_RA_SOAT_DOT3 PR-Q1 việc 6 — pixel luôn trả ảnh: db.getClient() cạn pool (ném trước try của service) từng
    // làm client email nhận 500 thay vì ảnh 1x1, và lượt mở mất.
    try {
      await customerEmailTrackingService.trackEmailOpen({ token, clientIp, userAgent, referer });
    } catch (error) {
      console.error('[email-open-pixel] lỗi ghi nhận, vẫn trả pixel:', error?.message || error);
    }
    return this.sendTrackingPixel(res);
  }
  // Tracking click link trong email
  /**
   * Tracking email click: ghi nhận sự kiện click và redirect khách hàng đến URL gốc.
   * Endpoint công khai (không cần auth). Token được nhúng trong URL email.
   * @param {import('express').Request} req - params: { token }
   * @param {import('express').Response} res
   */
  async trackEmailClick(req, res) {
    const token = String(req.params.token || '').trim();
    const rawUrl = String(req.query.url || '').trim();
    const label = String(req.query.label || '').trim().slice(0, 200) || null;
    const linkKey = String(req.query.lk || '').trim().slice(0, 120) || null;
    // PR-Q1 việc 6 — link bấm luôn chuyển hướng: lỗi lấy kết nối DB (trước try của service) không được biến thành 500
    // cho người đang bấm link trong thư. Lỗi thì về trang chủ ứng dụng như khi URL đích không hợp lệ.
    let redirectUrl;
    try {
      ({ redirectUrl } = await customerEmailTrackingService.trackEmailClick({ token, rawUrl, label, linkKey }));
    } catch (error) {
      console.error('[email-click] lỗi ghi nhận, vẫn chuyển hướng:', error?.message || error);
      redirectUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
    }
    return res.redirect(302, redirectUrl);
  }

  /**
   * Xử lý yêu cầu hủy đăng ký email (unsubscribe) từ link trong email.
   * Endpoint công khai (không cần auth). Token được nhúng trong link email.
   * @param {import('express').Request} req - params: { token }
   * @param {import('express').Response} res
   */
  async trackEmailUnsubscribe(req, res) {
    const token = String(req.params.token || '').trim();
    const privacyPolicyUrl = String(process.env.PRIVACY_POLICY_URL || '').trim()
      || 'https://campaign.digiso.vn/privacy-policy';
    const { statusCode, html } = await customerEmailTrackingService.trackEmailUnsubscribe({
      token,
      privacyPolicyUrl,
      confirm: req.method === 'POST',
    });
    return res.status(statusCode).send(html);
  }

  /**
   * Tracking click link trong tin nhắn Zalo và redirect tới URL gốc.
   * Endpoint công khai (không cần auth).
   *
   * @param {import('express').Request} req - params: { token }
   * @param {import('express').Response} res
   */
  async trackZaloClick(req, res) {
    const defaultRedirect = process.env.FRONTEND_URL || 'http://localhost:5173';
    const token = String(req.params.token || '').trim();
    const linkKey = String(req.query.lk || '').trim().slice(0, 120) || null;
    const redirectUrl = customerZaloTrackingService.resolveRedirectUrl(req.query, defaultRedirect);
    const result = await customerZaloTrackingService.trackZaloClick({ token, redirectUrl, linkKey });
    return res.redirect(302, result.redirectUrl);
  }

  /**
   * Tạo mới một khách hàng.
   * @param {import('express').Request} req - body: { email, phone, fullName, gender, customerSource, notes }
   * @param {import('express').Response} res
   */
  async create(req, res) {
    try {
      const { workspaceOwnerId, actorUserId } = getWorkspaceContext(req.user);
      const data = await customerMutationService.create({
        workspaceOwnerId,
        actorUserId,
        payload: req.body,
      });

      await logWorkspace(
        getWorkspaceAuditContext(req),
        AUDIT_ACTIONS.CUSTOMER_CREATED,
        AUDIT_ENTITY_TYPES.CUSTOMER,
        data.id,
        {}
      );

      return res.status(201).json({
        success: true,
        message: 'Tạo khách hàng thành công',
        data,
      });
    } catch (error) {
      console.error('Create customer error:', error);
      return res.status(error.statusCode || 500).json({
        success: false,
        message: error.statusCode ? error.message : 'Lỗi server',
      });
    }
  }

  // Bulk import/update customers
  /**
   * Import/upsert hàng loạt khách hàng. Hỗ trợ match theo email, phone hoặc cả hai.
   * Nếu có campaignId, tự động liên kết khách hàng vào campaign.
   * @param {import('express').Request} req - body: { items: Array, campaignId?, upsertBy?: 'email'|'phone'|'email_or_phone' }
   * @param {import('express').Response} res
   */
  async bulkUpsert(req, res) {
    try {
      const { workspaceOwnerId, actorUserId } = getWorkspaceContext(req.user);
      const data = await customerMutationService.bulkUpsert({
        workspaceOwnerId,
        actorUserId,
        payload: req.body,
      });

      // Nhật ký chỉ ghi số tổng + số dòng lỗi — danh sách lỗi theo dòng (tới 2.000 phần tử) không nhét vào audit log.
      const { errors: rowErrors, ...bulkSummary } = data;
      await logWorkspace(
        getWorkspaceAuditContext(req),
        AUDIT_ACTIONS.CUSTOMER_BULK_UPSERTED,
        AUDIT_ENTITY_TYPES.CUSTOMER,
        null,
        { ...bulkSummary, errorCount: rowErrors.length }
      );

      return res.json({
        success: true,
        message: 'Lưu khách hàng thành công',
        data,
      });
    } catch (error) {
      console.error('Bulk upsert customers error:', error);
      return res.status(error.statusCode || 500).json({
        success: false,
        message: error.statusCode ? error.message : 'Lỗi server',
      });
    }
  }

  // Cập nhật customer
  /**
   * Cập nhật thông tin khách hàng.
   * @param {import('express').Request} req - params: { id }, body: { email, phone, fullName, gender, customerSource, notes, customFields }
   * @param {import('express').Response} res
   */
  async update(req, res) {
    try {
      const { workspaceOwnerId } = getWorkspaceContext(req.user);
      const data = await customerMutationService.update({
        workspaceOwnerId,
        id: req.params.id,
        payload: req.body,
      });

      await logWorkspace(
        getWorkspaceAuditContext(req),
        AUDIT_ACTIONS.CUSTOMER_UPDATED,
        AUDIT_ENTITY_TYPES.CUSTOMER,
        data.id,
        {}
      );

      return res.json({
        success: true,
        message: 'Cập nhật khách hàng thành công',
        data,
      });
    } catch (error) {
      console.error('Update customer error:', error);
      return res.status(error.statusCode || 500).json({
        success: false,
        message: error.statusCode ? error.message : 'Lỗi server',
      });
    }
  }

  // Xóa customer
  /**
   * Xóa khách hàng.
   * @param {import('express').Request} req - params: { id }
   * @param {import('express').Response} res
   */
  async delete(req, res) {
    try {
      const { workspaceOwnerId } = getWorkspaceContext(req.user);
      await customerMutationService.delete({
        workspaceOwnerId,
        id: req.params.id,
      });

      await logWorkspace(
        getWorkspaceAuditContext(req),
        AUDIT_ACTIONS.CUSTOMER_DELETED,
        AUDIT_ENTITY_TYPES.CUSTOMER,
        Number(req.params.id),
        {}
      );

      return res.json({
        success: true,
        message: 'Xóa khách hàng thành công',
      });
    } catch (error) {
      console.error('Delete customer error:', error);
      return res.status(error.statusCode || 500).json({
        success: false,
        message: error.statusCode ? error.message : 'Lỗi server',
      });
    }
  }

  /**
   * GET /api/customers/:id/timeline
   * Hồ sơ 360° tổng hợp lịch sử chiến dịch, biểu mẫu, hộp thư và thẻ của khách hàng.
   */
  async getTimeline(req, res) {
    try {
      const { workspaceOwnerId } = getWorkspaceContext(req.user);
      const data = await customerTimelineService.getCustomer360Timeline({
        workspaceOwnerId,
        customerId: Number(req.params.id),
      });
      return res.json({ success: true, data });
    } catch (error) {
      return res.status(error.statusCode || 500).json({
        success: false,
        message: error.statusCode ? error.message : 'Không thể tải dòng thời gian khách hàng',
      });
    }
  }

  async getPipelineBoard(req, res) {
    try {
      const { workspaceOwnerId } = getWorkspaceContext(req.user);
      const data = await crmPipelineService.getPipelineBoard(workspaceOwnerId);
      return res.json({ success: true, data });
    } catch (error) {
      return res.status(error.statusCode || 500).json({
        success: false,
        message: error.statusCode ? error.message : 'Không thể tải phễu chốt đơn',
      });
    }
  }

  async updatePipeline(req, res) {
    try {
      const { workspaceOwnerId } = getWorkspaceContext(req.user);
      const data = await crmPipelineService.updateCustomerPipeline(
        workspaceOwnerId,
        Number(req.params.id),
        req.body || {}
      );
      return res.json({ success: true, data });
    } catch (error) {
      return res.status(error.statusCode || 500).json({
        success: false,
        message: error.statusCode ? error.message : 'Không thể cập nhật giai đoạn phễu',
      });
    }
  }

  async recalculateLeadScores(req, res) {
    try {
      const { workspaceOwnerId } = getWorkspaceContext(req.user);
      const data = await crmPipelineService.recalculateWorkspaceLeadScores(workspaceOwnerId);
      return res.json({ success: true, data });
    } catch (error) {
      return res.status(error.statusCode || 500).json({
        success: false,
        message: error.statusCode ? error.message : 'Không thể tính lại điểm tiềm năng',
      });
    }
  }

  async getSmartSegments(req, res) {
    try {
      const { workspaceOwnerId } = getWorkspaceContext(req.user);
      const data = await crmPipelineService.getSmartSegments(workspaceOwnerId);
      return res.json({ success: true, data });
    } catch (error) {
      return res.status(error.statusCode || 500).json({
        success: false,
        message: error.statusCode ? error.message : 'Không thể tải phân khúc thông minh',
      });
    }
  }

}

export default new CustomerController();




