import db from '../config/database.js';
import uploadController from './upload.controller.js';
import { serverError, paginate } from '../helpers.js';
import campaignFlowService from '../services/campaign/campaignFlow.service.js';
import campaignCustomerRepository from '../repositories/campaign/campaignCustomer.repository.js';
import campaignRunService, {
  EMAIL_API_DELAY_MIN_MS,
  EMAIL_API_DELAY_MAX_MS,
} from '../services/campaign/campaignRun.service.js';
import campaignNodeDataService from '../services/campaign/campaignNodeData.service.js';
import campaignExecutionLogService from '../services/campaign/campaignExecutionLog.service.js';
import campaignEmailSenderService from '../services/campaign/campaignEmailSender.service.js';
import campaignCrudService from '../services/campaign/campaignCrud.service.js';
import campaignEstimateService from '../services/campaign/campaignEstimate.service.js';
import { evaluateApprovalThreshold, markPendingOwnerApproval } from '../services/campaign/campaignApproval.service.js';
import { checkUserResourceLimit } from '../utils/userResourceLimit.util.js';
import { logWorkspace, AUDIT_ACTIONS, AUDIT_ENTITY_TYPES } from '../services/audit.service.js';
import { getWorkspaceAuditContext } from '../utils/auditContext.util.js';
import { checkSendQuota, recordDirectSendUsage } from '../utils/userSendLimit.util.js';
import campaignZaloSenderService from '../services/campaign/campaignZaloSender.service.js';
import zaloSettingsController from './zaloSettings.controller.js';
import emailSettingsController from './emailSettings.controller.js';
import emailSettingsSmtpService from '../services/email/emailSettingsSmtp.service.js';
import campaignQuickSendService from '../services/campaign/campaignQuickSend.service.js';
import campaignSmartFeaturesService from '../services/campaign/campaignSmartFeatures.service.js';
import campaignEventTriggerService from '../services/campaign/campaignEventTrigger.service.js';
import campaignAbTestService from '../services/campaign/campaignAbTest.service.js';
import {
  isZaloOutboundResultSuccessful,
  describeZaloOutboundFailure,
} from '../utils/zaloDispatchDelivery.util.js';
import { getWorkspaceContext, resolveWorkspaceOwnerId } from '../utils/workspaceContext.util.js';
import { ingestQuickSendAttachment } from '../services/campaign/quickSendAttachment.service.js';
import { StorageQuotaExceededError } from '../services/storage/storageQuota.service.js';
import { getEnabledAdapterChannelsForBuilder } from '../services/campaign/campaignChannelRegistry.service.js';
import {
  getChannelEntitlements,
  filterChannelsByEntitlement,
} from '../services/campaign/channelEntitlement.service.js';
import chatbotTelegramRepository from '../repositories/chatbot/chatbotTelegram.repository.js';
import { listTelegramGroupsForAccount } from '../services/campaign/telegramGroups.service.js';
import { listWhatsAppGroupsForSession } from '../services/campaign/whatsappGroups.service.js';
import { listWhatsAppAccountsForOwner } from '../services/campaign/channels/whatsapp.campaignChannel.js';
import { inferCampaignTypeFromNodes, resolveCampaignTypeLimitKey } from '../utils/campaignTypeInference.util.js';
import {
  accessChannelOfRoute,
  assertChannelAccountAccess,
  getAccessibleChannelAccountRefs,
  isChannelAccountAccessible,
  CHANNEL_ACCOUNT_NOT_ASSIGNED_CODE,
} from '../services/user/memberChannelAccess.service.js';
import {
  isQuickSendAdapterChannel,
  listQuickSendConversations,
  estimateQuickSendAdapter,
  sendQuickAdapterMessage,
} from '../services/campaign/quickSendAdapter.service.js';

class CampaignController {
  /**
   * Infer primitive type from a JS value for schema preview.
   *
   * @param {unknown} value
   * @returns {string}
   */
  inferValueType(value) {
    return campaignFlowService.inferValueType(value);
  }

  /**
   * Build schema array from first row in items.
   *
   * @param {Array<object>} rows
   * @returns {Array<{key: string, type: string}>}
   */
  buildSchemaFromRows(rows) {
    return campaignFlowService.buildSchemaFromRows(rows);
  }

  /**
   * Build success message for a node subtype.
   *
   * @param {string} nodeSubtype
   * @param {{ fetched?: number, total?: number, inserted?: number, updated?: number, skipped?: number }} stats
   * @returns {string}
   */
  buildNodeSuccessMessage(nodeSubtype, stats = {}) {
    return campaignFlowService.buildNodeSuccessMessage(nodeSubtype, stats);
  }

  /**
   * Normalize value for save_customer preview/log payload.
   *
   * @param {unknown} value
   * @returns {unknown}
   */
  normalizeSaveCustomerLogValue(value) {
    return campaignFlowService.normalizeSaveCustomerLogValue(value);
  }

  /**
   * Build fixed-schema items for save_customer execution log.
   *
   * @param {Array<object>} rows source rows with __nodeData
   * @param {object} fieldMap save_customer field mapping config
   * @param {Array<object>} customFields custom field mapping config
   * @returns {Array<object>}
   */
  buildSaveCustomerLogItems(rows = [], fieldMap = {}, customFields = []) {
    return campaignFlowService.buildSaveCustomerLogItems(
      rows,
      fieldMap,
      customFields,
      (row, config) => this.getFieldValue(row, config)
    );
  }

  /**
   * Parse email list from comma/newline/semicolon text.
   *
   * @param {string} text
   * @returns {string[]}
   */
  parseEmailList(text) {
    return campaignFlowService.parseEmailList(text);
  }

  /**
   * Build topological execution order map from graph connections.
   *
   * @param {Array<object>} nodes
   * @param {Array<object>} connections
   * @param {{ nodeIdKey: string, sourceKey: string, targetKey: string, fallbackKey?: string }} options
   * @returns {Map<string, number>}
   */
  buildExecutionOrderMap(nodes, connections, options) {
    return campaignFlowService.buildExecutionOrderMap(nodes, connections, options);
  }

  /**
   * Build a map from flow node id (frontend) to DB node id (campaign_nodes).
   *
   * @param {object|string|null} flowJson campaign.flow_json
   * @param {Array<object>} dbNodes rows from campaign_nodes
   * @returns {Map<string, string>}
   */
  buildFlowNodeIdMap(flowJson, dbNodes = []) {
    return campaignFlowService.buildFlowNodeIdMap(flowJson, dbNodes);
  }

  /**
   * Normalize config node reference ids to DB node ids.
   *
   * @param {object} config node config
   * @param {(id: unknown) => string} resolveNodeId resolver
   * @returns {object}
   */
  normalizeNodeReferenceConfig(config, resolveNodeId) {
    return campaignFlowService.normalizeNodeReferenceConfig(config, resolveNodeId);
  }

  /**
   * Kiểm tra lỗi enum khi DB chưa có giá trị `zalo_group`.
   *
   * @param {any} error lỗi phát sinh từ PostgreSQL
   * @returns {boolean}
   */
  isUnsupportedZaloGroupCampaignTypeError(error) {
    const code = String(error?.code || '').trim();
    const message = String(error?.message || '').toLowerCase();
    return code === '22P02' && message.includes('campaign_type') && message.includes('zalo_group');
  }

  /**
   * Trả lỗi rõ nghĩa để người dùng biết cần cập nhật enum campaign_type.
   *
   * @param {import('express').Response} res
   * @returns {import('express').Response}
   */
  sendZaloGroupMigrationRequired(res) {
    return res.status(400).json({
      success: false,
      message:
        'Database chưa hỗ trợ loại chiến dịch Zalo nhóm. Vui lòng chạy file SQL backend/sql/20260301_add_campaign_type_zalo_group.sql rồi thử lại.',
    });
  }

  /**
   * Lấy danh sách campaigns của user (có phân trang và lọc).
   * Query: page, limit, status, type, search.
   * @param {import('express').Request} req
   * @param {import('express').Response} res
   */
  async getAll(req, res) {
    try {
      const { page = 1, limit = 10, status, type, search, origin, state, excludeDraft } = req.query;

      if (state !== undefined && state !== null && state !== '') {
        if (!['running', 'scheduled', 'inactive', 'draft'].includes(state)) {
          return res.status(400).json({
            success: false,
            message: 'state không hợp lệ',
          });
        }
      }

      const data = await campaignCrudService.getAllCampaigns({
        authUser: req.user,
        page,
        limit,
        status,
        type,
        search,
        origin,
        state: state || undefined,
        // Bỏ chiến dịch nháp ngay trong SQL — `/app/customers` cần phân trang + tổng đúng (C-09).
        excludeDraft: ['1', 'true'].includes(String(excludeDraft ?? '').toLowerCase()) || undefined,
      });

      res.json({
        success: true,
        data,
      });
    } catch (error) {
      console.error('Get campaigns error:', error);
      res.status(500).json({
        success: false,
        message: 'Lỗi server'
      });
    }
  }

  /**
   * Lấy chi tiết campaign kèm nodes và connections.
   * @param {import('express').Request} req - params: { id }
   * @param {import('express').Response} res
   */
  async getById(req, res) {
    try {
      const { id } = req.params;
      const campaign = await campaignCrudService.getCampaignById({
        authUser: req.user,
        campaignId: id,
      });
      if (!campaign) {
        return res.status(404).json({
          success: false,
          message: 'Không tìm thấy chiến dịch'
        });
      }

      res.json({
        success: true,
        data: campaign,
      });
    } catch (error) {
      console.error('Get campaign error:', error);
      res.status(500).json({
        success: false,
        message: 'Lỗi server'
      });
    }
  }

  /**
   * Tạo mới campaign cùng nodes và connections (trong một transaction).
   * @param {import('express').Request} req - body: { campaignName, description, campaignType, nodes?, connections?, flowJson? }
   * @param {import('express').Response} res
   */
  async create(req, res) {
    try {
      const workspaceContext = getWorkspaceContext(req.user);
      const {
        campaignName,
        description,
        campaignType: declaredCampaignType,
        landingPageUrl,
        startDate,
        endDate,
        timezone = 'Asia/Ho_Chi_Minh',
        flowJson,
        nodes,
        connections
      } = req.body;
      // PLAN_THU_CONG_GOP_4_KENH — kiểm hạn mức theo loại SUY từ sơ đồ (service suy lại cùng hàm, idempotent).
      const campaignType = inferCampaignTypeFromNodes(nodes, declaredCampaignType);

      const campaignLimitCheck = await checkUserResourceLimit({
        userId: workspaceContext.workspaceOwnerId,
        roleCode: workspaceContext.roleCode,
        resourceKey: 'campaigns',
      });
      if (!campaignLimitCheck.allowed) {
        return res.status(400).json({
          success: false,
          message: campaignLimitCheck.message,
          limitReached: true,
        });
      }

      const typeResourceKey = resolveCampaignTypeLimitKey(campaignType);
      if (typeResourceKey) {
        const typeLimitCheck = await checkUserResourceLimit({
          userId: workspaceContext.workspaceOwnerId,
          roleCode: workspaceContext.roleCode,
          resourceKey: typeResourceKey,
        });
        if (!typeLimitCheck.allowed) {
          return res.status(400).json({ success: false, message: typeLimitCheck.message, limitReached: true });
        }
      }

      const campaign = await campaignCrudService.createCampaign({
        authUser: req.user,
        campaignName,
        description,
        campaignType,
        landingPageUrl,
        startDate,
        endDate,
        timezone,
        flowJson,
        nodes,
        connections,
      });

      // `via` phân biệt campaign do trợ lý AI dựng với campaign người dùng tự dựng trong Builder.
      // Trước đây hai đường ghi ra sự kiện giống hệt nhau, nên không đếm được đường AI được dùng
      // bao nhiêu — trong khi WIZARD_DEAD_END lại đếm được số phiên hỏng. Có tử số, không có mẫu số.
      await logWorkspace(getWorkspaceAuditContext(req), AUDIT_ACTIONS.CAMPAIGN_CREATED, AUDIT_ENTITY_TYPES.CAMPAIGN, campaign.id, { name: campaign.campaignName, type: campaign.campaignType, via: req.campaignVia || 'builder' });
      res.status(201).json({
        success: true,
        message: 'Tạo chiến dịch thành công',
        data: campaign,
      });
    } catch (error) {
      console.error('Create campaign error:', error);
      // PLAN_GIAO_TAI_KHOAN_ZALO_CHO_NHAN_VIEN PR-G3: nhân viên dùng tài khoản Zalo chưa được giao (cả đường trợ lý AI,
      // `ai.controller.executeCampaign` gọi lại hàm này và chuyển nguyên status/body).
      if (error?.code === 'ZALO_ACCOUNT_NOT_ASSIGNED' || error?.code === CHANNEL_ACCOUNT_NOT_ASSIGNED_CODE) {
        return res.status(403).json({
          success: false,
          code: error.code,
          message: error.message,
        });
      }
      if (error?.code === 'RESOURCE_LIMIT_EXCEEDED' || error?.limitReached) {
        return res.status(error.statusCode || 403).json({
          success: false,
          message: error.message,
          limitReached: true,
        });
      }
      if (this.isUnsupportedZaloGroupCampaignTypeError(error)) {
        return this.sendZaloGroupMigrationRequired(res);
      }
      res.status(500).json({
        success: false,
        message: 'Lỗi server'
      });
    }
  }

  /**
   * Cập nhật campaign. Nếu có nodes/connections, xóa cũ và tạo lại trong transaction.
   * @param {import('express').Request} req - params: { id }, body: campaign fields
   * @param {import('express').Response} res
   */
  async update(req, res) {
    try {
      const { id } = req.params;
      const {
        campaignName,
        description,
        campaignType,
        status,
        landingPageUrl,
        startDate,
        endDate,
        timezone,
        flowJson,
        stopOnReply,
        nodes,
        connections,
      } = req.body;

      const data = await campaignCrudService.updateCampaign({
        campaignId: id,
        authUser: req.user,
        isContentUpdate: campaignFlowService.isCampaignContentUpdateRequest(req.body),
        campaignName,
        description,
        campaignType,
        status,
        landingPageUrl,
        startDate,
        endDate,
        timezone,
        flowJson,
        stopOnReply,
        nodes,
        connections,
      });

      try {
        await logWorkspace(
          getWorkspaceAuditContext(req),
          AUDIT_ACTIONS.CAMPAIGN_UPDATED,
          AUDIT_ENTITY_TYPES.CAMPAIGN,
          Number(id),
          {
            nodesTruoc: data?.nodesTruoc ?? null,
            nodesSau: Array.isArray(nodes) ? nodes.length : null,
          }
        );
      } catch (auditErr) {
        console.warn('[Campaign] CAMPAIGN_UPDATED audit failed:', auditErr?.message);
      }

      res.json({
        success: true,
        message: 'Cập nhật chiến dịch thành công',
        data,
      });
    } catch (error) {
      console.error('Update campaign error:', error);
      // PLAN_THU_CONG_GOP_4_KENH — đổi loại (suy từ sơ đồ) vượt hạn mức loại mới: cùng hợp đồng với tạo mới (limitReached), không lưu.
      if (error?.code === 'RESOURCE_LIMIT_EXCEEDED' || error?.limitReached) {
        return res.status(error.statusCode || 400).json({
          success: false,
          message: error.message,
          limitReached: true,
        });
      }
      if (error?.statusCode === 403) {
        return res.status(403).json({
          success: false,
          code: error.code || 'PERMISSION_DENIED',
          message: error.message,
        });
      }
      if (error?.statusCode === 404) {
        return res.status(404).json({
          success: false,
          message: error.message || 'Không tìm thấy chiến dịch',
        });
      }
      if (error?.statusCode === 409) {
        return res.status(409).json({
          success: false,
          code: error.code || 'CONFLICT',
          message: error.message,
        });
      }
      if (this.isUnsupportedZaloGroupCampaignTypeError(error)) {
        return this.sendZaloGroupMigrationRequired(res);
      }
      res.status(500).json({
        success: false,
        message: 'Lỗi server',
      });
    }
  }

  /**
   * Xóa campaign và các tài nguyên liên quan (nodes, connections, file local nếu có).
   * @param {import('express').Request} req - params: { id }
   * @param {import('express').Response} res
   */
  async delete(req, res) {
    try {
      const { id } = req.params;

      const { fileKeysToDelete, ownerUserId } = await campaignCrudService.deleteCampaign({
        campaignId: id,
        authUser: req.user,
      });

      if (fileKeysToDelete.length > 0) {
        try {
          const result = await uploadController.deleteFromS3(fileKeysToDelete, { ownerUserId });
          console.log(`🗑️ Deleted ${result?.deletedCount ?? 0}/${fileKeysToDelete.length} local files for campaign ${id}`);
        } catch (s3Error) {
          console.error('Error deleting local files for campaign:', id, s3Error);
        }
      }

      await logWorkspace(getWorkspaceAuditContext(req), AUDIT_ACTIONS.CAMPAIGN_DELETED, AUDIT_ENTITY_TYPES.CAMPAIGN, Number(id), {});
      res.json({
        success: true,
        message: 'Xóa chiến dịch thành công',
      });
    } catch (error) {
      console.error('Delete campaign error:', error);
      if (error?.statusCode === 404) {
        return res.status(404).json({
          success: false,
          message: error.message || 'Không tìm thấy chiến dịch',
        });
      }
      res.status(500).json({
        success: false,
        message: 'Lỗi máy chủ',
      });
    }
  }

  /**
   * Đặt trạng thái campaign thành 'active' (publish).
   * @param {import('express').Request} req - params: { id }
   * @param {import('express').Response} res
   */
  async publish(req, res) {
    try {
      const { id } = req.params;

      const campaign = await campaignCrudService.publishCampaign({
        authUser: req.user,
        campaignId: id,
      });

      if (!campaign) {
        return res.status(404).json({
          success: false,
          message: 'Không tìm thấy chiến dịch hoặc chiến dịch đã được kích hoạt'
        });
      }

      // Trước bản này publish() không ghi audit gì cả (soát lúc làm PLAN_DAT_LICH_CHIEN_DICH_NHAP
      // 2026-09-23 — CAMPAIGN_PAUSED cũng vậy, khai báo nhưng chưa ai gọi). Lỗi ghi log không được
      // làm hỏng việc kích hoạt đã thành công — cùng khuôn try/catch riêng như chỗ khác trong file.
      try {
        await logWorkspace(getWorkspaceAuditContext(req), AUDIT_ACTIONS.CAMPAIGN_ACTIVATED, AUDIT_ENTITY_TYPES.CAMPAIGN, campaign.id, {
          viaSchedule: false,
        });
      } catch (auditErr) {
        console.warn('[Campaign] publish audit failed:', auditErr?.message);
      }

      res.json({
        success: true,
        message: 'Kích hoạt chiến dịch thành công',
        data: {
          id: campaign.id,
          status: campaign.status
        }
      });
    } catch (error) {
      console.error('Publish campaign error:', error);
      if (error?.statusCode === 409) {
        return res.status(409).json({
          success: false,
          code: error.code || 'CONFLICT',
          message: error.message,
        });
      }
      res.status(500).json({
        success: false,
        message: 'Lỗi server'
      });
    }
  }

  /**
   * Tạm dừng campaign đang active (đặt status = 'paused').
   * @param {import('express').Request} req - params: { id }
   * @param {import('express').Response} res
   */
  async pause(req, res) {
    try {
      const { id } = req.params;

      const campaign = await campaignCrudService.pauseCampaign({
        authUser: req.user,
        campaignId: id,
      });

      if (!campaign) {
        return res.status(404).json({
          success: false,
          message: 'Không tìm thấy chiến dịch hoặc chiến dịch không đang hoạt động'
        });
      }

      res.json({
        success: true,
        message: 'Tạm dừng chiến dịch thành công',
        data: {
          id: campaign.id,
          status: campaign.status
        }
      });
    } catch (error) {
      if (error?.code === 'CAMPAIGN_HAS_RUNNING_RUN') {
        return res.status(409).json({
          success: false,
          code: 'CAMPAIGN_HAS_RUNNING_RUN',
          message: 'Chiến dịch đang chạy. Vui lòng bấm Dừng trên dòng chiến dịch trước khi tạm dừng.'
        });
      }
      console.error('Pause campaign error:', error);
      res.status(500).json({
        success: false,
        message: 'Lỗi server'
      });
    }
  }

  /**
   * Chạy campaign ngay lập tức.
   *
   * Input body:
   * - source: 'campaign_run' | 'schedule'
   * - runName: tên lượt chạy hiển thị
   * - scheduleId: id lịch (khi source=schedule)
   * - adjacentZaloNodeDelayMs: delay giữa 2 node Zalo liền kề (ms)
   * - continuousMode: bật/tắt chế độ 1 run quét liên tục khách mới
   * - pollIntervalMs: (legacy) chu kỳ quét khách mới (ms) khi continuousMode=true
   * - resumeFromRunId: id lượt continuous cũ cần chạy tiếp để không gửi lại khách đã xử lý
   * - continueRunId: id run continuous cũ cần chạy tiếp bằng chính run_id đó (không tạo run mới)
   *
   * Response:
   * - runId, campaignId, runName, status
   * @param {import('express').Request} req
   * @param {import('express').Response} res
   */
  async run(req, res) {
    try {
      const workspaceContext = getWorkspaceContext(req.user);
      const campaignId = parseInt(req.params.id, 10);
      const source = String(req.body?.source || '').trim().toLowerCase();
      const scheduleId = Number.isFinite(parseInt(req.body?.scheduleId, 10))
        ? parseInt(req.body.scheduleId, 10)
        : null;
      const runName = String(req.body?.runName || '').trim();
      // "Chạy ngay" tự kích hoạt chiến dịch nháp/tạm dừng trong cùng giao dịch chạy — chỉ có tác
      // dụng khi source khác 'schedule' (chốt chặn thật nằm ở campaignRun.service.js, cờ này chỉ
      // là tín hiệu ý định từ người bấm nút, không tự đủ để bỏ qua ràng buộc lịch).
      const autoActivate = req.body?.autoActivate === true || String(req.body?.autoActivate || '').trim().toLowerCase() === 'true';
      const adjacentZaloNodeDelayMsRaw = Number.parseInt(req.body?.adjacentZaloNodeDelayMs, 10);
      const adjacentZaloNodeDelayMs = Number.isFinite(adjacentZaloNodeDelayMsRaw) && adjacentZaloNodeDelayMsRaw >= 0
        ? adjacentZaloNodeDelayMsRaw
        : null;
      const continuousModeRaw = String(req.body?.continuousMode ?? '').trim().toLowerCase();
      const continuousMode = continuousModeRaw === 'true' || req.body?.continuousMode === true;
      const pollIntervalMsRaw = Number.parseInt(req.body?.pollIntervalMs, 10);
      const pollIntervalMinutesRaw = Number.parseInt(
        req.body?.pollIntervalMinutes
          ?? req.body?.continuousCycleMinutes
          ?? req.body?.continuous_cycle_minutes,
        10
      );
      let pollIntervalMs = null;
      // Tương thích ngược:
      // - payload mới gửi `pollIntervalMs` (milliseconds)
      // - payload cũ có thể gửi nhầm phút vào `pollIntervalMs` hoặc dùng key phút riêng.
      if (Number.isFinite(pollIntervalMsRaw) && pollIntervalMsRaw > 0) {
        pollIntervalMs = pollIntervalMsRaw >= 1000
          ? pollIntervalMsRaw
          : pollIntervalMsRaw * 60 * 1000;
      } else if (Number.isFinite(pollIntervalMinutesRaw) && pollIntervalMinutesRaw > 0) {
        pollIntervalMs = pollIntervalMinutesRaw * 60 * 1000;
      }
      const resumeFromRunIdRaw = Number.parseInt(req.body?.resumeFromRunId, 10);
      const resumeFromRunId = Number.isFinite(resumeFromRunIdRaw) && resumeFromRunIdRaw > 0
        ? resumeFromRunIdRaw
        : null;
      const continueRunIdRaw = Number.parseInt(req.body?.continueRunId, 10);
      const continueRunId = Number.isFinite(continueRunIdRaw) && continueRunIdRaw > 0
        ? continueRunIdRaw
        : null;

      if (!['campaign_run', 'schedule'].includes(source)) {
        return res.status(400).json({
          success: false,
          message: 'Chỉ được chạy chiến dịch từ trang Chạy chiến dịch',
        });
      }
      if (continueRunId !== null && source !== 'campaign_run') {
        return res.status(400).json({
          success: false,
          message: 'Chỉ hỗ trợ chạy tiếp run continuous từ trang Chạy chiến dịch',
        });
      }
      if (continueRunId !== null && !continuousMode) {
        return res.status(400).json({
          success: false,
          message: 'Chạy tiếp run cũ chỉ áp dụng cho chế độ continuous',
        });
      }

      // Kiểm tra ngưỡng phê duyệt nếu là nhân viên chạy
      if (workspaceContext.contextType === 'employee') {
        // Chiến dịch phải thuộc workspace TRƯỚC khi đánh giá ngưỡng: câu trả lời bên dưới nêu số người
        // nhận của chiến dịch và markPendingOwnerApproval đổi trạng thái nó — không được chạy trên
        // chiến dịch của tenant khác (cùng tiêu chí với findCampaignForRunTx → 404 như đường chạy thật).
        await campaignRunService.assertCampaignInRunScope({
          campaignId,
          isAdmin: workspaceContext.isSuperAdmin,
          workspaceOwnerId: workspaceContext.workspaceOwnerId,
        });
        const { threshold, totalCustomers, requiresApproval } = await evaluateApprovalThreshold({
          ownerId: workspaceContext.workspaceOwnerId,
          campaignId,
        });
        if (requiresApproval) {
          const marked = await markPendingOwnerApproval({
            ownerId: workspaceContext.workspaceOwnerId,
            campaignId,
            auditContext: getWorkspaceAuditContext(req),
            threshold,
            totalCustomers,
            actorUserId: workspaceContext.actorUserId,
          });
          if (!marked) {
            return res.status(404).json({ success: false, message: 'Không tìm thấy chiến dịch' });
          }
          return res.json({
            success: true,
            message: `Chiến dịch có ${totalCustomers} người nhận, vượt ngưỡng yêu cầu phê duyệt (${threshold}). Vui lòng chờ chủ tài khoản duyệt.`,
            data: {
              campaignId,
              status: 'pending_owner_approval',
              requiresApproval: true,
            },
          });
        }
      }

      let runRecord;
      if (continueRunId !== null) {
        runRecord = await campaignRunService.resumeContinuousRunRecord({
          campaignId,
          workspaceOwnerId: workspaceContext.workspaceOwnerId,
          actorUserId: workspaceContext.actorUserId,
          roleCode: workspaceContext.roleCode,
          isAdmin: workspaceContext.isSuperAdmin,
          runId: continueRunId,
          runOptions: {
            adjacentZaloNodeDelayMs,
            pollIntervalMs,
          },
          // Thao tác của NGƯỜI DÙNG: chạy tiếp lượt đã xong = chiếm suất chiến dịch trở lại → phải còn chỗ.
          enforceCampaignSlot: true,
        });
      } else {
        // `scheduleId` trong body chỉ được nhận khi đúng là lịch của chiến dịch này, cùng workspace.
        const verifiedScheduleId = await campaignRunService.resolveVerifiedScheduleId({
          scheduleId,
          campaignId,
          isAdmin: workspaceContext.isSuperAdmin,
          workspaceOwnerId: workspaceContext.workspaceOwnerId,
        });
        runRecord = await this.createCampaignRunRecord({
          campaignId,
          workspaceOwnerId: workspaceContext.workspaceOwnerId,
          actorUserId: workspaceContext.actorUserId,
          roleCode: workspaceContext.roleCode,
          isAdmin: workspaceContext.isSuperAdmin,
          source,
          scheduleId: verifiedScheduleId,
          runName,
          runOptions: {
            adjacentZaloNodeDelayMs,
            continuousMode,
            pollIntervalMs,
            resumeFromRunId,
          },
          autoActivate,
          // Thao tác của NGƯỜI DÙNG (kể cả khi body ghi source='schedule'; lượt hẹn giờ thật do scheduler gọi thẳng
          // createCampaignRunRecord, không qua đây): chiến dịch đã chạy xong bấm chạy lại phải còn suất.
          enforceCampaignSlot: true,
        });
      }

      res.json({
        success: true,
        message: 'Đã bắt đầu chạy chiến dịch',
        data: {
          runId: runRecord.id,
          campaignId,
          runName: runRecord.run_name || runName || null,
          status: 'running'
        }
      });

      // Khởi động chiến dịch TRƯỚC khi ghi nhật ký.
      // Trước đây `await logWorkspace(...)` nằm ở giữa: nó chen một vòng đi-về DB vào
      // giữa lúc đã trả 200 "Đã bắt đầu chạy" và lúc thật sự chạy. Hệ quả là chiến dịch
      // khởi động muộn hơn thời điểm người dùng được báo, và nếu câu ghi nhật ký treo
      // (pool cạn — đúng lúc chạy chiến dịch là lúc pool căng nhất) thì chiến dịch KHÔNG
      // BAO GIỜ chạy dù API đã báo thành công; try/catch bắt được lỗi ném ra nhưng không
      // bắt được treo.
      const executionUserId = Number.parseInt(runRecord?.campaign_owner_id, 10)
        || workspaceContext.workspaceOwnerId;
      const isResume = continueRunId !== null || Boolean(resumeFromRunId);
      this.executeCampaign(campaignId, runRecord.id, executionUserId, workspaceContext.roleCode, {
        isResume,
        resumedBy: continueRunId !== null ? 'manual_continuous' : (resumeFromRunId ? 'manual_continuous_from' : undefined),
      }).catch(error => {
        console.error('Execute campaign error:', error);
      });

      try {
        await logWorkspace(
          getWorkspaceAuditContext(req),
          AUDIT_ACTIONS.CAMPAIGN_RUN_STARTED,
          AUDIT_ENTITY_TYPES.CAMPAIGN,
          campaignId,
          // `source` = nguồn kích hoạt lượt chạy (manual/schedule…), đã có từ trước.
          // `via` = campaign này được dựng bằng đường nào (ai/builder) — hai thứ khác nhau.
          { runId: runRecord.id, source, continuousMode: Boolean(continuousMode), via: req.campaignVia || 'builder' }
        );
      } catch (auditErr) {
        console.warn('[Campaign] CAMPAIGN_RUN_STARTED audit failed:', auditErr?.message);
      }
    } catch (error) {
      console.error('Run campaign error:', error);
      const statusCode = error.statusCode || 500;
      res.status(statusCode).json({
        success: false,
        ...(error.code ? { code: error.code } : {}),
        ...(error.limitReached ? { limitReached: true, resource: error.resource } : {}),
        message: error.message || 'Lỗi server khi chạy chiến dịch'
      });
    }
  }

  async createCampaignRunRecord({
    campaignId,
    userId = null,
    workspaceOwnerId = userId,
    actorUserId = userId,
    roleCode,
    isAdmin,
    source,
    scheduleId = null,
    runName = '',
    runOptions = {},
    activatePendingApproval = false,
    autoActivate = false,
    enforceCampaignSlot = false,
  }) {
    return campaignRunService.createCampaignRunRecord({
      campaignId,
      workspaceOwnerId,
      actorUserId,
      roleCode,
      isAdmin,
      source,
      scheduleId,
      runName,
      runOptions,
      activatePendingApproval,
      autoActivate,
      enforceCampaignSlot,
    });
  }

  /**
   * Thực thi chiến dịch trong background
   * @param {number} campaignId
   * @param {number} runId
   * @param {number} userId
   * @param {string|null} roleCode
   * @param {{resumedBy?: string}} executionOptions
   */
  async executeCampaign(campaignId, runId, userId, roleCode = null, executionOptions = {}) {
    await campaignRunService.executeCampaign(campaignId, runId, userId, roleCode, executionOptions);
  }

  /**
   * Lấy danh sách customers từ data node (sau lọc cột `dataSelectedColumns` nếu có).
   *
   * @param {object} node
   * @param {number} userId
   * @param {Array} allNodes - Tất cả nodes trong campaign (dùng cho save_customer)
   * @returns {Promise<{ items: Array<object>, dataLoadMeta: object }>}
   */
  async getCustomersFromDataNode(node, userId, allNodes = []) {
    return campaignNodeDataService.getCustomersFromDataNode(node, userId, allNodes);
  }

  /**
   * Lưu customers từ campaign vào database
   * @param {Array} customers - Danh sách customers
   * @param {number} campaignId - Campaign ID
   * @param {number} userId - User ID
   * @param {object} saveNode - Save customer node config
   */
  async saveCustomersFromCampaign(customers, campaignId, userId, saveNode, runId = null) {
    return campaignNodeDataService.saveCustomersFromCampaign(customers, campaignId, userId, saveNode, runId);
  }

  /**
   * Lấy giá trị field từ customer data theo config
   */
  getFieldValue(customerData, fieldConfig) {
    return campaignFlowService.getFieldValue(customerData, fieldConfig);
  }

  /**
   * Ensure campaign participation (tương tự customer.controller.js)
   */
  async ensureCampaignParticipation(client, campaignId, customerId, runId = null) {
    await campaignCustomerRepository.ensureCampaignParticipation(client, campaignId, customerId, runId);
  }

  async logExecutionNode({
    campaignId,
    runId,
    node,
    customerId = null,
    status = 'success',
    executionData = null,
    errorMessage = null,
    progressCurrent = null,
    progressTotal = null,
  }) {
    await campaignExecutionLogService.logExecutionNode({
      campaignId,
      runId,
      node,
      customerId,
      status,
      executionData,
      errorMessage,
      progressCurrent,
      progressTotal,
    });
  }

  /**
   * Gửi email cho một customer
   * @param {object} actionNode
   * @param {object} customer
   * @param {object} campaign
   * @param {number} runId - Campaign run ID để lưu log
   */
  async sendEmailToCustomer(actionNode, customer, campaign, runId) {
    return campaignEmailSenderService.sendEmailToCustomer(actionNode, customer, campaign, runId);
  }

  /**
   * Nhân bản campaign cùng với nodes và connections.
   * @param {import('express').Request} req - params: { id }, body: { campaignName }
   * @param {import('express').Response} res
   */
  async duplicate(req, res) {
    try {
      const { id } = req.params;
      const { campaignName } = req.body;
      const duplicated = await campaignCrudService.duplicateCampaign({
        authUser: req.user,
        campaignId: id,
        campaignName,
      });
      if (!duplicated) {
        return res.status(404).json({
          success: false,
          message: 'Không tìm thấy chiến dịch'
        });
      }

      res.status(201).json({
        success: true,
        message: 'Nhân bản chiến dịch thành công',
        data: duplicated,
      });
    } catch (error) {
      console.error('Duplicate campaign error:', error);
      const statusCode = error?.statusCode || 500;
      res.status(statusCode).json({
        success: false,
        message: statusCode === 500 ? 'Lỗi server' : (error?.message || 'Không thể nhân bản chiến dịch'),
        ...((error?.code === 'ZALO_ACCOUNT_NOT_ASSIGNED' || error?.code === CHANNEL_ACCOUNT_NOT_ASSIGNED_CODE) && { code: error.code }),
        ...(error?.limitReached && { limitReached: true }),
      });
    }
  }

    /**
   * Lấy cấu hình delay từ environment variables & shared rate limiter để đồng bộ với Campaign Builder preview.
   * @param {import('express').Request} req
   * @param {import('express').Response} res
   */
    async getDelayConfig(req, res) {
      try {
        const limiter = campaignRunService.zaloRateLimiter;
        const zaloPersonalPolicy = limiter.resolveOutboundPolicy('zalo_personal');
        const zaloGroupPolicy = limiter.resolveOutboundPolicy('zalo_group');
        const zaloFriendPolicy = limiter.resolveOutboundPolicy('zalo_friend_request');

        res.json({
          success: true,
          data: {
            zalo_personal: {
              minMs: zaloPersonalPolicy.minDelayMs || zaloPersonalPolicy.interMessageMinMs || 20000,
              maxMs: zaloPersonalPolicy.maxDelayMs || zaloPersonalPolicy.interMessageMaxMs || 50000,
            },
            zalo_group: {
              minMs: zaloGroupPolicy.minDelayMs || zaloGroupPolicy.interMessageMinMs || 20000,
              maxMs: zaloGroupPolicy.maxDelayMs || zaloGroupPolicy.interMessageMaxMs || 50000,
            },
            zalo_friend: {
              minMs: zaloFriendPolicy.minDelayMs || zaloFriendPolicy.interMessageMinMs || 20000,
              maxMs: zaloFriendPolicy.maxDelayMs || zaloFriendPolicy.interMessageMaxMs || 50000,
            },
            email: {
              minMs: EMAIL_API_DELAY_MIN_MS,
              maxMs: EMAIL_API_DELAY_MAX_MS,
            },
          },
        });
      } catch (error) {
        console.error('Get delay config error:', error);
        res.status(500).json({
          success: false,
          message: 'Lỗi server khi lấy cấu hình delay',
        });
      }
    }

  /**
   * GET /api/campaigns/channels
   * PLAN_PR7_NODE_TELEGRAM_TRINH_DUNG_2026-09-28 Việc 1 — trình dựng hỏi kênh 'adapter' nào đang
   * bật (cờ tắt -> mảng rỗng). KHÔNG trả policy/secret.
   * P9 — chỉ trả kênh mà GÓI của chủ workspace có (trần tài khoản kênh 0 -> ẩn khỏi palette/Gửi nhanh/nút tạo chiến dịch).
   */
  async getChannels(req, res) {
    try {
      const entitlements = await getChannelEntitlements(req.user);
      const channels = filterChannelsByEntitlement(getEnabledAdapterChannelsForBuilder(), entitlements);
      res.json({ success: true, data: { channels } });
    } catch (error) {
      console.error('Get campaign channels error:', error);
      res.status(500).json({ success: false, message: 'Lỗi server khi lấy danh sách kênh gửi' });
    }
  }

  /**
   * GET /api/campaigns/channels/telegram/accounts
   * PLAN_PR7_NODE_TELEGRAM_TRINH_DUNG_2026-09-28 Việc 2 — danh sách tài khoản Telegram (is_active)
   * của CHỦ workspace cho người dựng chiến dịch chọn (nhân viên chỉ có campaigns_create vẫn xem
   * được). KHÔNG trả phone/telegram_user_id.
   */
  async getTelegramAccountsForBuilder(req, res) {
    try {
      const ownerUserId = resolveWorkspaceOwnerId(req.user);
      // PLAN_GIAO_TK_TG_WA PR-H2: nhân viên chỉ thấy tài khoản ĐƯỢC GIAO (chủ / super admin: null = tất cả; lỗi đọc → []).
      const accessible = await getAccessibleChannelAccountRefs(getWorkspaceContext(req.user), 'telegram');
      const accounts = await chatbotTelegramRepository.listAccountsForUser(ownerUserId);
      const activeAccounts = accounts.filter((a) => a.is_active !== false && isChannelAccountAccessible(a.id, accessible));
      // Một truy vấn gom cho mọi tài khoản (không N+1) — FE cảnh báo khi nguồn hội thoại mà tài khoản có 0.
      const openCounts = await chatbotTelegramRepository.countOpenConversationsByAccountIds(
        activeAccounts.map((a) => a.id)
      );
      const data = activeAccounts
        .map((a) => {
          const name = [a.first_name, a.last_name].filter(Boolean).join(' ').trim();
          return {
            id: a.id,
            name: name || a.username || `Telegram #${a.id}`,
            username: a.username || null,
            openConversationCount: openCounts.get(Number(a.id)) ?? 0,
          };
        });
      res.json({ success: true, data });
    } catch (error) {
      console.error('Get Telegram accounts for builder error:', error);
      res.status(500).json({ success: false, message: 'Lỗi server khi lấy danh sách tài khoản Telegram' });
    }
  }

  /**
   * GET /api/campaigns/channels/whatsapp/accounts
   * PLAN_WHATSAPP_DAY_DU_2026-09-29 PR-W4a — phiên WhatsApp (Baileys) của CHỦ workspace cho người dựng chiến
   * dịch chọn. Nhân viên chỉ có campaigns_create vẫn xem được. KHÔNG trả SĐT/JID của chủ.
   */
  async getWhatsAppAccountsForBuilder(req, res) {
    try {
      const ownerUserId = resolveWorkspaceOwnerId(req.user);
      // PR-H2: nhân viên chỉ thấy phiên ĐƯỢC GIAO.
      const accessible = await getAccessibleChannelAccountRefs(getWorkspaceContext(req.user), 'whatsapp_baileys');
      const accounts = await listWhatsAppAccountsForOwner(ownerUserId);
      const data = accounts.filter((a) => isChannelAccountAccessible(a.sessionKey, accessible));
      res.json({ success: true, data });
    } catch (error) {
      console.error('Get WhatsApp accounts for builder error:', error);
      res.status(500).json({ success: false, message: 'Lỗi server khi lấy danh sách tài khoản WhatsApp' });
    }
  }

  /**
   * GET /api/campaigns/channels/telegram/accounts/:id/groups
   * PLAN_TELEGRAM_TRANG_THAI_PHIEN_VA_NHOM_2026-09-29 PR-E2 — nhóm Telegram tài khoản gửi được (đọc trực tiếp
   * từ Telegram). Tài khoản phải thuộc CHỦ workspace (404), phiên hỏng → 409.
   */
  async getTelegramAccountGroups(req, res) {
    try {
      const ownerUserId = resolveWorkspaceOwnerId(req.user);
      // PR-H2: kiểm tài khoản được giao TRƯỚC khi chạm Telegram.
      await assertChannelAccountAccess(getWorkspaceContext(req.user), 'telegram', req.params.id);
      const data = await listTelegramGroupsForAccount({ ownerUserId, accountId: req.params.id });
      res.json({ success: true, data });
    } catch (error) {
      if (error?.status && error.status < 600) {
        return res.status(error.status).json({ success: false, message: error.message, ...(error.code === CHANNEL_ACCOUNT_NOT_ASSIGNED_CODE && { code: error.code }) });
      }
      console.error('Get Telegram account groups error:', error);
      res.status(500).json({ success: false, message: 'Lỗi server khi lấy danh sách nhóm Telegram' });
    }
  }

  /**
   * GET /api/campaigns/channels/whatsapp/accounts/:sessionKey/groups
   * P8b — nhóm WhatsApp phiên gửi được (đọc trực tiếp từ WhatsApp). Phiên phải thuộc CHỦ workspace (404),
   * chưa kết nối -> 409. Quyền như nhóm Telegram (`campaigns_create`).
   */
  async getWhatsAppAccountGroups(req, res) {
    try {
      const ownerUserId = resolveWorkspaceOwnerId(req.user);
      // PR-H2: kiểm phiên được giao TRƯỚC khi chạm WhatsApp.
      await assertChannelAccountAccess(getWorkspaceContext(req.user), 'whatsapp_baileys', req.params.sessionKey);
      const data = await listWhatsAppGroupsForSession({ ownerUserId, sessionKey: req.params.sessionKey });
      res.json({ success: true, data });
    } catch (error) {
      if (error?.status && error.status < 600) {
        return res.status(error.status).json({ success: false, message: error.message, ...(error.code === CHANNEL_ACCOUNT_NOT_ASSIGNED_CODE && { code: error.code }) });
      }
      console.error('Get WhatsApp account groups error:', error);
      res.status(500).json({ success: false, message: 'Lỗi server khi lấy danh sách nhóm WhatsApp' });
    }
  }

  /**
   * GET /api/campaigns/channels/:channel/accounts/:accountRef/conversations
   * W7a — người ĐÃ NHẮN TỚI tài khoản (Telegram: accountId; WhatsApp: sessionKey) để chọn làm người nhận
   * gửi nhanh. Tài khoản phải thuộc CHỦ workspace (404). Chỉ trả { recipientKey, name }.
   */
  async getQuickSendAdapterConversations(req, res) {
    try {
      const ownerUserId = resolveWorkspaceOwnerId(req.user);
      // PR-H2: kiểm tài khoản được giao TRƯỚC khi liệt kê hội thoại. Kênh lạ → bỏ qua kiểm, service trả 404 như cũ.
      const accessChannel = accessChannelOfRoute(req.params.channel);
      if (accessChannel) {
        await assertChannelAccountAccess(getWorkspaceContext(req.user), accessChannel, req.params.accountRef);
      }
      const data = await listQuickSendConversations({
        channel: req.params.channel,
        ownerUserId,
        accountRef: req.params.accountRef,
      });
      res.json({ success: true, data });
    } catch (error) {
      if (error?.status && error.status < 600) {
        return res.status(error.status).json({ success: false, message: error.message, code: error.code });
      }
      console.error('Get quick-send adapter conversations error:', error);
      res.status(500).json({ success: false, message: 'Lỗi server khi lấy danh sách người đã nhắn' });
    }
  }

  /**
   * POST /api/campaigns/quick-send/:channel  (channel = telegram | whatsapp)
   * W7a — gửi nhanh MỘT tin cho MỘT người (trình duyệt lặp). Body: { accountId | sessionKey, recipientKey, message }.
   * Kết quả 200 luôn là { data: { item } } với item.status = success | failed | deferred.
   */
  async quickSendAdapter(req, res) {
    try {
      const rawKey = req.headers['idempotency-key'] || req.headers['x-idempotency-key']
        || req.body?.idempotencyKey || req.body?.requestKey || null;
      const { item } = await sendQuickAdapterMessage({
        channel: req.params.channel,
        authUser: req.user,
        body: req.body || {},
        idempotencyKey: rawKey,
      });
      res.json({ success: true, data: { item } });
    } catch (error) {
      const status = error?.status || error?.statusCode;
      if (status && status < 600) {
        return res.status(status).json({ success: false, message: error.message, code: error.code });
      }
      console.error('[QuickSend] quickSendAdapter error:', error);
      res.status(500).json({ success: false, message: 'Lỗi server khi gửi nhanh' });
    }
  }

  /**
   * GET /api/campaigns/:id/estimate?startAt=<ISO>&continuous=true|false
   * Ước tính thời điểm gửi XONG của một chiến dịch đã lưu (PLAN_UOC_TINH_THOI_GIAN_CHIEN_DICH 3.3): mô phỏng nhịp
   * nick, giờ nghỉ, trần giờ/ngày, nhiều nick, chuỗi nhiều bước (xem utils/campaignSendEstimate.util.js).
   * `startAt` thiếu/quá khứ → bây giờ. Không đếm được người nhận / không tải được nick → vẫn 200, kèm `warnings`.
   * Quyền xem chiến dịch kiểm bằng đúng `getCampaignById` của trang chi tiết (nhân viên/chia sẻ).
   */
  async getEstimate(req, res) {
    try {
      const campaignId = Number.parseInt(req.params.id, 10);
      if (!Number.isInteger(campaignId) || campaignId <= 0) {
        return res.status(400).json({ success: false, message: 'ID chiến dịch không hợp lệ' });
      }
      let startAt = null;
      const rawStartAt = String(req.query.startAt || '').trim();
      if (rawStartAt) {
        startAt = new Date(rawStartAt);
        if (Number.isNaN(startAt.getTime())) {
          return res.status(400).json({ success: false, message: 'startAt không hợp lệ (cần ISO 8601)' });
        }
        if (startAt.getTime() < Date.now()) startAt = null;
      }
      const visible = await campaignCrudService.getCampaignById({ authUser: req.user, campaignId });
      if (!visible) {
        return res.status(404).json({ success: false, message: 'Không tìm thấy chiến dịch' });
      }
      const data = await campaignEstimateService.estimateForCampaign({
        campaignId,
        ownerUserId: resolveWorkspaceOwnerId(req.user),
        startAt,
        continuous: String(req.query.continuous || '').trim().toLowerCase() === 'true',
      });
      if (!data) {
        return res.status(404).json({ success: false, message: 'Không tìm thấy chiến dịch' });
      }
      return res.json({ success: true, data });
    } catch (error) {
      console.error('Campaign estimate error:', error);
      return res.status(500).json({ success: false, message: 'Lỗi server khi ước tính thời gian gửi' });
    }
  }

  /**
   * GET /api/campaigns/quick-send/estimate?channel=zalo|email|telegram|whatsapp&recipients=N
   * Ước tính thời gian gửi và thông số khung giờ nghỉ đêm từ policy runtime thực tế.
   */
  async getQuickSendEstimate(req, res) {
    try {
      const channel = String(req.query.channel || 'email').trim().toLowerCase();
      const recipients = Math.max(1, parseInt(req.query.recipients, 10) || 1);

      // W7a — kênh adapter (Telegram/WhatsApp): ước tính từ descriptor.policy; cờ tắt -> 409.
      if (isQuickSendAdapterChannel(channel)) {
        try {
          return res.json({ success: true, data: estimateQuickSendAdapter({ channel, recipients }) });
        } catch (adapterError) {
          if (adapterError?.status && adapterError.status < 600) {
            return res.status(adapterError.status).json({ success: false, message: adapterError.message, code: adapterError.code });
          }
          throw adapterError;
        }
      }

      if (channel.startsWith('zalo')) {
        const limiter = campaignRunService.zaloRateLimiter;
        const policy = limiter.resolveOutboundPolicy(channel === 'zalo_group' ? 'zalo_group' : 'zalo_personal');
        const minDelayMs = policy.minDelayMs || policy.interMessageMinMs || 20_000;
        const maxDelayMs = policy.maxDelayMs || policy.interMessageMaxMs || 50_000;
        const avgDelayMs = (minDelayMs + maxDelayMs) / 2;

        const quietHoursStart = limiter.ZALO_OUTBOUND_QUIET_HOURS_START_SAFE;
        const quietHoursEnd = limiter.ZALO_OUTBOUND_QUIET_HOURS_END_SAFE;
        const qsFormatted = `${String(quietHoursStart).padStart(2, '0')}:00`;
        const qeFormatted = `${String(quietHoursEnd).padStart(2, '0')}:00`;

        if (recipients <= 1) {
          return res.json({
            success: true,
            data: {
              estimatedMs: 0,
              unit: 'immediate',
              value: 0,
              quietHours: {
                enabled: false,
                start: quietHoursStart,
                end: quietHoursEnd,
                startFormatted: qsFormatted,
                endFormatted: qeFormatted,
              },
            },
          });
        }

        const quietSpanHours = ((quietHoursEnd - quietHoursStart + 24) % 24) || 7;
        const activeSpanHours = 24 - quietSpanHours; // ví dụ 17h/ngày
        const activeDailyMs = activeSpanHours * 3600 * 1000;

        const totalActiveMs = (recipients - 1) * avgDelayMs;
        const fullDays = Math.floor(totalActiveMs / activeDailyMs);
        const remainderActiveMs = totalActiveMs % activeDailyMs;
        const totalWallClockMs = (fullDays * 24 * 3600 * 1000) + remainderActiveMs;

        let unit = 'seconds';
        let value = 0;
        if (totalWallClockMs < 60_000) {
          unit = 'seconds';
          value = Math.ceil(totalWallClockMs / 1000);
        } else if (totalWallClockMs < 3_600_000) {
          unit = 'minutes';
          value = Math.ceil(totalWallClockMs / 60_000);
        } else if (totalWallClockMs < 86_400_000) {
          unit = 'hours';
          value = Math.round((totalWallClockMs / 3_600_000) * 10) / 10;
        } else {
          unit = 'days';
          value = Math.round((totalWallClockMs / 86_400_000) * 10) / 10;
        }

        const quietHoursEnabled = totalActiveMs >= 2 * 3600 * 1000;

        return res.json({
          success: true,
          data: {
            estimatedMs: totalWallClockMs,
            unit,
            value,
            quietHours: {
              enabled: quietHoursEnabled,
              start: quietHoursStart,
              end: quietHoursEnd,
              startFormatted: qsFormatted,
              endFormatted: qeFormatted,
            },
          },
        });
      }

      // Email estimate — dùng cùng hằng số với campaign runner và getDelayConfig (mặc định 50-250ms, avg 150ms)
      const emailAvgDelayMs = (EMAIL_API_DELAY_MIN_MS + EMAIL_API_DELAY_MAX_MS) / 2;
      const totalMs = recipients <= 1 ? 0 : (recipients - 1) * emailAvgDelayMs;

      let unit = 'immediate';
      let value = 0;
      if (recipients <= 1 || totalMs <= 0) {
        unit = 'immediate';
        value = 0;
      } else if (totalMs < 60_000) {
        unit = 'seconds';
        value = Math.ceil(totalMs / 1000);
      } else if (totalMs < 3_600_000) {
        unit = 'minutes';
        value = Math.ceil(totalMs / 60_000);
      } else {
        unit = 'hours';
        value = Math.round((totalMs / 3_600_000) * 10) / 10;
      }

      return res.json({
        success: true,
        data: {
          estimatedMs: totalMs,
          unit,
          value,
          quietHours: {
            enabled: false,
            start: null,
            end: null,
            startFormatted: null,
            endFormatted: null,
          },
        },
      });
    } catch (error) {
      console.error('Quick send estimate error:', error);
      return res.status(500).json({ success: false, message: 'Lỗi server khi ước tính thời gian gửi' });
    }
  }

  /**
   * POST /api/campaigns/quick-send/test-send
   * Gửi thử nghiệm 1 tin nhắn/email cho người dùng kiểm tra trước khi gửi chiến dịch lớn.
   * Có rate limit chống lách hạn mức, kiểm tra quiet hours và account mutex Zalo dùng chung với campaign runner.
   */
  async testSendQuickCampaign(req, res) {
    try {
      const workspaceContext = getWorkspaceContext(req.user);
      const { actorUserId, workspaceOwnerId } = workspaceContext;
      const channel = String(req.body.channel || 'email').trim().toLowerCase();
      const recipient = String(req.body.recipient || '').trim();
      const message = String(req.body.message || '').trim();
      const subject = String(req.body.subject || '').trim();
      const accountId = req.body.accountId;
      const attachments = Array.isArray(req.body.attachments) ? req.body.attachments : [];
      const htmlContent = req.body.htmlContent;
      const idempotencyKey = req.headers?.['idempotency-key']
        || req.headers?.['x-idempotency-key']
        || req.body?.idempotencyKey
        || req.body?.clientKey
        || null;

      const result = await campaignQuickSendService.sendQuickTestMessage({
        actorUserId,
        workspaceOwnerId,
        // PLAN_GIAO_TAI_KHOAN_ZALO_CHO_NHAN_VIEN PR-G3: kênh Zalo chỉ gửi thử bằng tài khoản được giao cho người bấm.
        workspaceContext,
        roleCode: req.user?.role,
        channel,
        recipient,
        message,
        subject,
        accountId,
        attachments,
        htmlContent,
      }, { idempotencyKey });

      return res.json({
        success: true,
        message: result.message || `Đã gửi tin thử nghiệm thành công tới ${recipient}`,
        data: result.data || result,
      });
    } catch (error) {
      if (error.status === 403 || error.code === 'SEND_QUOTA_EXCEEDED' || error.code === 'RESOURCE_LIMIT_EXCEEDED') {
        return res.status(403).json({
          success: false,
          code: error.code || 'SEND_QUOTA_EXCEEDED',
          message: error.message || 'Bạn đã hết hạn mức gửi tin.',
          data: error.data,
        });
      }
      if (error.status === 409 || error.statusCode === 409 || error.code === 'CONCURRENT_SEND_IN_PROGRESS' || error.code === 'IDEMPOTENCY_KEY_REUSED' || error.code === 'RESERVATION_UNCERTAIN') {
        return res.status(409).json({
          success: false,
          code: error.code || 'IDEMPOTENCY_CONFLICT',
          message: error.message,
        });
      }
      if (error.status === 503 || error.statusCode === 503 || error.code === 'SEND_QUOTA_UNAVAILABLE') {
        return res.status(503).json({
          success: false,
          code: error.code || 'SERVICE_UNAVAILABLE',
          message: error.message,
        });
      }
      if (error.code === 'QUIET_HOURS_ACTIVE' || error.status === 400 || error.statusCode === 400 || error.statusCode === 422) {
        return res.status(error.status || error.statusCode || 400).json({
          success: false,
          code: error.code,
          message: error.message,
          data: error.data,
        });
      }
      console.error('[QuickSend] testSendQuickCampaign error:', error);
      return res.status(error.statusCode || error.status || 500).json({
        success: false,
        message: error.message || 'Lỗi server khi gửi thử nghiệm',
      });
    }
  }

  /**
   * Gửi thử bước tin nhắn đầu tiên của một chiến dịch đã lưu về chính Zalo/Email của người dùng.
   * POST /api/campaigns/:id/test-send
   * Body: { recipient, channel?, message?, subject?, accountId?, sampleName? }
   */
  async testSendCampaign(req, res) {
    try {
      const workspaceContext = getWorkspaceContext(req.user);
      const { actorUserId, workspaceOwnerId } = workspaceContext;
      const campaignId = Number.parseInt(req.params.id, 10);
      if (!Number.isInteger(campaignId) || campaignId <= 0) {
        return res.status(400).json({ success: false, message: 'ID chiến dịch không hợp lệ' });
      }

      const campRes = await db.query(
        `SELECT id, campaign_name, campaign_type, flow_json
         FROM campaigns
         WHERE id = $1 AND id_user = $2
         LIMIT 1`,
        [campaignId, workspaceOwnerId]
      );
      const camp = campRes.rows[0];
      if (!camp) {
        return res.status(404).json({ success: false, message: 'Không tìm thấy chiến dịch' });
      }

      const nodes = Array.isArray(camp.flow_json?.nodes) ? camp.flow_json.nodes : [];
      const firstSendNode = nodes.find((n) => {
        const sub = String(n?.data?.nodeSubtype || n?.data?.subtype || '').toLowerCase();
        return sub.includes('send_zalo') || sub.includes('send_email');
      });
      const nodeData = firstSendNode?.data || {};
      const inferredChannel = String(
        req.body?.channel
        || (String(nodeData.nodeSubtype || camp.campaign_type || '').toLowerCase().includes('zalo') ? 'zalo' : 'email')
      ).trim().toLowerCase();

      const recipient = String(req.body?.recipient || '').trim();
      if (!recipient) {
        return res.status(400).json({
          success: false,
          message: inferredChannel === 'zalo'
            ? 'Vui lòng nhập số điện thoại Zalo nhận tin thử.'
            : 'Vui lòng nhập địa chỉ Email nhận thư thử.',
        });
      }

      const rawMessage = String(
        req.body?.message
        || nodeData.zaloMessage
        || nodeData.message
        || nodeData.content
        || nodeData.emailBody
        || `Tin gửi thử từ chiến dịch "${camp.campaign_name}"`
      ).trim();
      const rawSubject = String(
        req.body?.subject
        || nodeData.emailSubject
        || nodeData.subject
        || `[Gửi thử] ${camp.campaign_name}`
      ).trim();
      const sampleName = String(req.body?.sampleName || 'Nguyễn Minh Anh').trim() || 'Nguyễn Minh Anh';
      const applySampleVars = (text) => String(text || '')
        .replace(/\{\{\s*(ten_khach|full_name|fullname|name|ten|ho_ten)\s*\}\}/gi, sampleName)
        .replace(/\{\{\s*(phone|sdt|so_dien_thoai)\s*\}\}/gi, '0912345678')
        .replace(/\{\{\s*(email)\s*\}\}/gi, 'khachhang@example.com');

      const accountId = req.body?.accountId || nodeData.zaloAccountId || nodeData.fromEmailId || undefined;
      const result = await campaignQuickSendService.sendQuickTestMessage({
        actorUserId,
        workspaceOwnerId,
        workspaceContext,
        roleCode: req.user?.role,
        channel: inferredChannel === 'zalo_group' ? 'zalo' : inferredChannel,
        recipient,
        message: applySampleVars(rawMessage),
        subject: applySampleVars(rawSubject),
        accountId,
        attachments: Array.isArray(req.body?.attachments) ? req.body.attachments : [],
      }, {
        idempotencyKey: req.headers?.['idempotency-key'] || req.body?.idempotencyKey || null,
      });

      return res.json({
        success: true,
        message: result.message || `Đã gửi thử thành công tới ${recipient}`,
        data: result.data || result,
      });
    } catch (error) {
      const status = error.statusCode || error.status || 500;
      return res.status(status).json({
        success: false,
        code: error.code,
        message: error.message || 'Không thể gửi tin thử nghiệm lúc này',
        data: error.data,
      });
    }
  }

  /**
   * AI tự tạo 3-5 phiên bản diễn đạt tự nhiên chống trùng lặp khi gửi Zalo cá nhân.
   * POST /api/campaigns/ai-variations
   * Body: { message, channel?, count? }
   */
  async generateAiVariations(req, res) {
    try {
      const { message, channel = 'zalo', count = 4 } = req.body || {};
      const variations = await campaignSmartFeaturesService.generateAiMessageVariations({
        message,
        channel,
        count,
      });
      return res.json({
        success: true,
        data: { variations },
      });
    } catch (error) {
      return res.status(error.statusCode || 500).json({
        success: false,
        message: error.message || 'Không thể tạo biến thể nội dung lúc này.',
      });
    }
  }

  async getEventTriggers(req, res) {
    try {
      const { workspaceOwnerId } = getWorkspaceContext(req.user);
      const campaignId = Number.parseInt(req.params.id, 10);
      if (!Number.isInteger(campaignId) || campaignId <= 0) {
        return res.status(400).json({ success: false, message: 'ID chiến dịch không hợp lệ' });
      }
      const triggers = await campaignEventTriggerService.listCampaignEventTriggers({ workspaceOwnerId, campaignId });
      return res.json({ success: true, data: triggers });
    } catch (error) {
      return res.status(error.statusCode || 500).json({ success: false, message: error.message || 'Lỗi tải cấu hình sự kiện tự động.' });
    }
  }

  async saveEventTrigger(req, res) {
    try {
      const { workspaceOwnerId } = getWorkspaceContext(req.user);
      const campaignId = Number.parseInt(req.params.id, 10);
      if (!Number.isInteger(campaignId) || campaignId <= 0) {
        return res.status(400).json({ success: false, message: 'ID chiến dịch không hợp lệ' });
      }
      const created = await campaignEventTriggerService.saveCampaignEventTrigger({
        workspaceOwnerId,
        campaignId,
        triggerType: req.body?.triggerType,
        triggerConfig: req.body?.triggerConfig,
        isActive: req.body?.isActive !== false,
        cooldownHours: req.body?.cooldownHours,
      });
      return res.status(201).json({ success: true, data: created });
    } catch (error) {
      return res.status(error.statusCode || 500).json({ success: false, message: error.message || 'Không thể lưu cấu hình sự kiện tự động.' });
    }
  }

  async deleteEventTrigger(req, res) {
    try {
      const { workspaceOwnerId } = getWorkspaceContext(req.user);
      const campaignId = Number.parseInt(req.params.id, 10);
      const triggerId = Number.parseInt(req.params.triggerId, 10);
      const deleted = await campaignEventTriggerService.deleteCampaignEventTrigger({ workspaceOwnerId, campaignId, triggerId });
      if (!deleted) {
        return res.status(404).json({ success: false, message: 'Không tìm thấy cấu hình sự kiện.' });
      }
      return res.json({ success: true });
    } catch (error) {
      return res.status(error.statusCode || 500).json({ success: false, message: error.message || 'Không thể xoá cấu hình sự kiện.' });
    }
  }

  async getAbTests(req, res) {
    try {
      const { workspaceOwnerId } = getWorkspaceContext(req.user);
      const campaignId = Number.parseInt(req.params.id, 10);
      if (!Number.isInteger(campaignId) || campaignId <= 0) {
        return res.status(400).json({ success: false, message: 'ID chiến dịch không hợp lệ' });
      }
      const list = await campaignAbTestService.listCampaignAbTests({ workspaceOwnerId, campaignId });
      return res.json({ success: true, data: list });
    } catch (error) {
      return res.status(error.statusCode || 500).json({ success: false, message: error.message || 'Lỗi tải dữ liệu A/B Test.' });
    }
  }

  async createAbTest(req, res) {
    try {
      const { workspaceOwnerId } = getWorkspaceContext(req.user);
      const campaignId = Number.parseInt(req.params.id, 10);
      if (!Number.isInteger(campaignId) || campaignId <= 0) {
        return res.status(400).json({ success: false, message: 'ID chiến dịch không hợp lệ' });
      }
      const created = await campaignAbTestService.createCampaignAbTest({
        workspaceOwnerId,
        campaignId,
        variantAContent: req.body?.variantAContent,
        variantBContent: req.body?.variantBContent,
        testRatioPercent: req.body?.testRatioPercent,
        waitHours: req.body?.waitHours,
        winnerMetric: req.body?.winnerMetric,
      });
      return res.status(201).json({ success: true, data: created });
    } catch (error) {
      return res.status(error.statusCode || 500).json({ success: false, message: error.message || 'Không thể tạo A/B Test.' });
    }
  }

  /**
   * Nhận tệp đính kèm cho Gửi nhanh khi soạn nội dung mới (không đi qua mẫu).
   * Tệp tạm (đã tải qua /uploads/temp) được chuyển sang storage lâu dài ở trạng thái 'temp',
   * tự hết hạn sau 7 ngày nếu không được dùng trong lượt gửi thật.
   * POST /api/campaigns/quick-send/attachments
   * Body: { tempId, originalName, contentType, size }
   */
  async uploadQuickSendAttachment(req, res) {
    try {
      const context = getWorkspaceContext(req.user);
      const { tempId, originalName, contentType, size } = req.body || {};
      if (!tempId) {
        return res.status(400).json({ success: false, message: 'Thiếu tempId tệp tạm' });
      }

      const data = await ingestQuickSendAttachment({
        tempId,
        originalName,
        contentType,
        size,
        ownerUserId: context.workspaceOwnerId,
        actorUserId: context.actorUserId,
      });

      return res.json({ success: true, data });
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
        console.error('[CampaignController.uploadQuickSendAttachment]', error);
      }
      return res.status(status).json({
        success: false,
        message: error.message || 'Lỗi khi tải tệp đính kèm lên',
      });
    }
  }

  /**
   * Phê duyệt chiến dịch đang chờ duyệt (owner-only).
   * POST /api/campaigns/:id/approve
   */
  async approve(req, res) {
    try {
      const workspaceContext = getWorkspaceContext(req.user);
      const campaignId = Number(req.params.id);

      const { rows } = await db.query(
        `SELECT id, status, campaign_name, workspace_owner_id, id_user FROM campaigns
         WHERE id = $1 AND (workspace_owner_id = $2 OR id_user = $2)`,
        [campaignId, workspaceContext.workspaceOwnerId]
      );
      const campaign = rows[0];
      if (!campaign) {
        return res.status(404).json({ success: false, message: 'Chiến dịch không tồn tại' });
      }

      if (campaign.status !== 'pending_owner_approval') {
        return res.status(409).json({
          success: false,
          code: 'CAMPAIGN_NOT_PENDING_APPROVAL',
          message: 'Chiến dịch không còn ở trạng thái chờ phê duyệt.',
        });
      }

      // Preflight, chuyển trạng thái active và tạo run phải cùng transaction.
      const runRecord = await this.createCampaignRunRecord({
        campaignId,
        workspaceOwnerId: workspaceContext.workspaceOwnerId,
        actorUserId: workspaceContext.actorUserId,
        roleCode: workspaceContext.roleCode,
        isAdmin: workspaceContext.isSuperAdmin,
        source: 'manual',
        runName: `${campaign.campaign_name} (Approved)`,
        activatePendingApproval: true,
        // Chủ bấm duyệt = người dùng kích hoạt: cùng cổng suất với Chạy ngay.
        enforceCampaignSlot: true,
      });

      this.executeCampaign(campaignId, runRecord.id, workspaceContext.workspaceOwnerId, workspaceContext.roleCode).catch(err => {
        console.error('Execute approved campaign error:', err);
      });

      try {
        await logWorkspace(
          getWorkspaceAuditContext(req),
          AUDIT_ACTIONS.CAMPAIGN_APPROVAL_APPROVED,
          AUDIT_ENTITY_TYPES.CAMPAIGN,
          campaignId,
          { runId: runRecord.id }
        );
      } catch (auditErr) {
        console.warn('[Campaign] CAMPAIGN_APPROVAL_APPROVED audit failed:', auditErr?.message);
      }

      return res.json({
        success: true,
        message: 'Đã phê duyệt và bắt đầu chạy chiến dịch',
        data: {
          runId: runRecord.id,
          campaignId,
          status: 'running',
        },
      });
    } catch (error) {
      console.error('Approve campaign error:', error);
      return res.status(error.statusCode || 500).json({
        success: false,
        ...(error.code ? { code: error.code } : {}),
        ...(error.limitReached ? { limitReached: true, resource: error.resource } : {}),
        message: error.message || 'Lỗi server khi phê duyệt chiến dịch',
      });
    }
  }

  /**
   * Từ chối chiến dịch đang chờ duyệt (owner-only).
   * POST /api/campaigns/:id/reject
   */
  async reject(req, res) {
    try {
      const workspaceContext = getWorkspaceContext(req.user);
      const campaignId = Number(req.params.id);
      const { reason = '' } = req.body || {};

      const { rows } = await db.query(
        `SELECT id, status FROM campaigns
         WHERE id = $1 AND (workspace_owner_id = $2 OR id_user = $2)`,
        [campaignId, workspaceContext.workspaceOwnerId]
      );
      if (!rows.length) {
        return res.status(404).json({ success: false, message: 'Chiến dịch không tồn tại' });
      }

      await db.query(
        `UPDATE campaigns SET status = 'draft', updated_at = NOW() WHERE id = $1`,
        [campaignId]
      );

      try {
        await logWorkspace(
          getWorkspaceAuditContext(req),
          AUDIT_ACTIONS.CAMPAIGN_APPROVAL_REJECTED,
          AUDIT_ENTITY_TYPES.CAMPAIGN,
          campaignId,
          { reason }
        );
      } catch (auditErr) {
        console.warn('[Campaign] CAMPAIGN_APPROVAL_REJECTED audit failed:', auditErr?.message);
      }

      return res.json({
        success: true,
        message: 'Đã từ chối chiến dịch và chuyển về bản nháp',
        data: { campaignId, status: 'draft' },
      });
    } catch (error) {
      console.error('Reject campaign error:', error);
      return res.status(error.statusCode || 500).json({
        success: false,
        message: error.message || 'Lỗi server khi từ chối chiến dịch',
      });
    }
  }
}

export default new CampaignController();
