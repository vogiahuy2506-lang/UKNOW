import db from '../../config/database.js';
import { isAdminRole } from '../../utils/roleScope.util.js';
import { enforceResourceLimitTx } from '../../utils/userResourceLimit.util.js';
import { inferCampaignTypeFromNodes, resolveCampaignTypeLimitKey } from '../../utils/campaignTypeInference.util.js';
import campaignCrudRepository from '../../repositories/campaign/campaignCrud.repository.js';
import campaignFlowService from './campaignFlow.service.js';
import campaignNodeReferences from './campaignNodeReferences.service.js';
import { countCampaignRecipientsEstimate } from './campaignApproval.service.js';
import uploadController from '../../controllers/upload.controller.js';
import { getWorkspaceContext } from '../../utils/workspaceContext.util.js';
import { labelCampaignRunFailure } from '../../utils/campaignRunFailureLabel.util.js';
import { assertCampaignNodesZaloAccountsAccessible } from './campaignZaloAccess.service.js';
import { assertCampaignNodesChannelAccountsAccessible } from './campaignChannelAccess.service.js';

/**
 * PR-8a (UI nói thật) Việc 3 — DTO lượt failed mới nhất trong 7 ngày cho dòng đỏ ở FE. Nhãn Việt
 * hoá lấy từ campaignRunFailureLabel.util.js (dùng lại, không chép bảng lỗi sang FE).
 *
 * @param {object} item hàng thô từ campaignCrudRepository/campaignShareRepository
 * @returns {{id: number, errorMessage: string|null, label: string, at: string}|null}
 */
function mapLastFailedRun(item) {
  if (!item.last_failed_run_id) return null;
  return {
    id: item.last_failed_run_id,
    errorMessage: item.last_failed_run_error_message,
    label: labelCampaignRunFailure(item.last_failed_run_error_message).message,
    at: item.last_failed_run_completed_at,
  };
}

function createNotFoundError(message = 'Không tìm thấy chiến dịch') {
  const err = new Error(message);
  err.statusCode = 404;
  return err;
}

function createConflictError(message) {
  const err = new Error(message);
  err.statusCode = 409;
  return err;
}

/**
 * Trạng thái mà `PUT /campaigns/:id` được đặt không cần `campaigns_run` — đều là trạng thái
 * KHÔNG gửi tin. Chuyển sang trạng thái khác (active...) là kích hoạt/phát hành, cùng quyền với
 * POST /:id/publish (docs/employee-route-policy-matrix.md).
 */
const STATUSES_WITHOUT_RUN_PERMISSION = new Set(['draft', 'paused']);

/**
 * Nhân viên thiếu `campaigns_run` không được đổi trạng thái chiến dịch sang trạng thái gửi được.
 * Chủ workspace và super admin giữ toàn quyền (cùng quy tắc với requirePermission).
 *
 * @param {object} context kết quả resolveCampaignContext
 * @param {unknown} nextStatus status client gửi (undefined/null = không đổi)
 * @param {string|null} currentStatus
 */
function assertCanChangeCampaignStatus(context, nextStatus, currentStatus) {
  if (nextStatus === undefined || nextStatus === null) return;
  if (String(nextStatus) === String(currentStatus ?? '')) return;
  if (STATUSES_WITHOUT_RUN_PERMISSION.has(String(nextStatus))) return;
  if (context.isSuperAdmin || context.contextType !== 'employee') return;
  if (context.permissions?.campaigns_run === true) return;
  const error = new Error('Bạn không có quyền kích hoạt chiến dịch (cần quyền campaigns_run)');
  error.statusCode = 403;
  error.code = 'PERMISSION_DENIED';
  throw error;
}

function resolveCampaignContext({ authUser = null, userId = null, roleCode = null, workspaceOwnerId = null } = {}) {
  if (authUser) return getWorkspaceContext(authUser);
  return {
    actorUserId: Number(userId),
    workspaceOwnerId: Number(workspaceOwnerId ?? userId),
    contextType: 'self',
    roleCode,
    isSuperAdmin: isAdminRole(roleCode),
  };
}

class CampaignCrudService {
  /**
   * Get campaigns list with filters and pagination.
   *
   * @param {object} input
   * @returns {Promise<object>}
   */
  async getAllCampaigns({ authUser, userId, roleCode, workspaceOwnerId, page = 1, limit = 10, status, type, search, origin, state, excludeDraft }) {
    const offset = (page - 1) * limit;
    const context = resolveCampaignContext({ authUser, userId, roleCode, workspaceOwnerId });
    const isAdmin = context.isSuperAdmin;

    const scope = {
      userId: context.actorUserId,
      workspaceOwnerId: context.workspaceOwnerId,
      isAdmin,
    };
    const rows = await campaignCrudRepository.findCampaigns({ ...scope, status, type, search, origin, state, excludeDraft, limit, offset });
    const total = await campaignCrudRepository.countCampaigns({ ...scope, status, type, search, origin, state, excludeDraft });

    // C-28 — chiến dịch nhân viên gửi lên chờ chủ duyệt CHƯA chạy nên campaign_customers rỗng, cột
    // total_customers ra 0; hộp thoại "Duyệt & gửi" sẽ nói "0 người nhận". Với đúng các dòng này, dùng
    // cùng phép đếm với ngưỡng duyệt (countCampaignRecipientsEstimate) để số hiển thị = số quyết định.
    await Promise.all(
      rows
        .filter((item) => item.status === 'pending_owner_approval' && !Number(item.total_customers))
        .map(async (item) => {
          item.total_customers = await countCampaignRecipientsEstimate(item.id);
        })
    );

    return {
      items: rows.map((item) => ({
        id: item.id,
        campaignName: item.campaign_name,
        description: item.description,
        campaignType: item.campaign_type,
        status: item.status,
        startDate: item.start_date,
        endDate: item.end_date,
        totalCustomers: item.total_customers,
        totalSent: item.total_sent,
        totalDelivered: item.total_delivered,
        totalOpened: item.total_opened,
        totalClicked: item.total_clicked,
        totalConverted: item.total_converted,
        totalRevenue: item.total_revenue,
        createdAt: item.created_at,
        updatedAt: item.updated_at,
        publishedAt: item.published_at,
        lastRunAt: item.last_run_at,
        runningCount: item.running_count,
        completedCount: item.completed_count,
        failedCount: item.failed_count,
        lastFailedRun: mapLastFailedRun(item),
        enabledScheduleCount: item.enabled_schedule_count ?? 0,
        createdBy: item.creator_name ? { name: item.creator_name } : null,
        origin: item.origin,
      })),
      pagination: {
        page: parseInt(page, 10),
        limit: parseInt(limit, 10),
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Get one campaign detail with nodes and connections.
   *
   * @param {object} input
   * @returns {Promise<object|null>}
   */
  async getCampaignById({ authUser, userId, roleCode, workspaceOwnerId, campaignId }) {
    const context = resolveCampaignContext({ authUser, userId, roleCode, workspaceOwnerId });
    const isAdmin = context.isSuperAdmin;

    const campaign = await campaignCrudRepository.findCampaignById({
      campaignId,
      isAdmin,
      userId: context.actorUserId,
      actorUserId: context.actorUserId,
      workspaceOwnerId: context.workspaceOwnerId,
      allowShared: context.contextType === 'self',
    });
    if (!campaign) return null;

    const nodesRows = await campaignCrudRepository.findNodesByCampaignId(campaignId);
    const connectionsRows = await campaignCrudRepository.findConnectionsByCampaignId(campaignId);

    return {
      id: campaign.id,
      campaignName: campaign.campaign_name,
      description: campaign.description,
      campaignType: campaign.campaign_type,
      status: campaign.status,
      origin: campaign.origin,
      workspaceOwnerId: campaign.workspace_owner_id,
      flowJson: campaign.flow_json,
      landingPageUrl: campaign.landing_page_url,
      startDate: campaign.start_date,
      endDate: campaign.end_date,
      timezone: campaign.timezone,
      totalCustomers: campaign.total_customers,
      totalSent: campaign.total_sent,
      totalDelivered: campaign.total_delivered,
      totalOpened: campaign.total_opened,
      totalClicked: campaign.total_clicked,
      totalConverted: campaign.total_converted,
      totalRevenue: campaign.total_revenue,
      createdAt: campaign.created_at,
      updatedAt: campaign.updated_at,
      publishedAt: campaign.published_at,
      lastRunAt: campaign.last_run_at,
      nodes: nodesRows.map((node) => ({
        id: node.id,
        nodeType: node.node_type,
        nodeSubtype: node.node_subtype,
        nodeName: node.node_name,
        nodeDescription: node.node_description,
        positionX: node.position_x,
        positionY: node.position_y,
        config: node.config,
        isActive: node.is_active,
      })),
      connections: connectionsRows.map((conn) => ({
        id: conn.id,
        sourceNodeId: conn.source_node_id,
        targetNodeId: conn.target_node_id,
        connectionType: conn.connection_type,
        connectionLabel: conn.connection_label,
        conditionConfig: conn.condition_config,
      })),
    };
  }

  /**
   * Tạo campaign mới kèm nodes/connections trong một transaction.
   *
   * @param {object} input
   * @returns {Promise<object>}
   */
  async createCampaign({
    authUser,
    userId,
    roleCode,
    workspaceOwnerId,
    campaignName,
    description,
    campaignType: declaredCampaignType,
    landingPageUrl,
    startDate,
    endDate,
    timezone = 'Asia/Ho_Chi_Minh',
    flowJson,
    nodes,
    connections,
  }) {
    const context = resolveCampaignContext({ authUser, userId, roleCode, workspaceOwnerId });
    // PLAN_THU_CONG_GOP_4_KENH — hộp tạo chỉ còn 4 kênh; Zalo cá nhân/nhóm, Telegram cá nhân/nhóm là khối trong sơ đồ,
    // nên loại lưu xuống được SUY từ khối gửi thật có trong sơ đồ (hạn mức theo loại vẫn tính đúng loại cuối cùng).
    const campaignType = inferCampaignTypeFromNodes(nodes, declaredCampaignType);
    // PLAN_GIAO_TAI_KHOAN_ZALO_CHO_NHAN_VIEN PR-G3 — nhân viên chỉ lưu được chiến dịch dùng tài khoản Zalo được giao (kể cả
    // node get_all_*). Kiểm TRƯỚC khi mở giao dịch; chủ / super admin qua. Trợ lý AI cũng tạo chiến dịch qua đây.
    await assertCampaignNodesZaloAccountsAccessible(context, nodes);
    // PLAN_GIAO_TK_TG_WA PR-H2 — như Zalo: node send_telegram / send_whatsapp chỉ dùng tài khoản được giao.
    await assertCampaignNodesChannelAccountsAccessible(context, nodes);
    // 'mixed', 'telegram', 'telegram_group' và 'whatsapp': không có hạn mức số chiến dịch riêng theo loại → null (chỉ chịu trần 'campaigns' chung).
    const typeResourceKey = resolveCampaignTypeLimitKey(campaignType);

    const client = await db.getClient();
    try {
      await client.query('BEGIN');

      await enforceResourceLimitTx(client, {
        userId: context.workspaceOwnerId,
        roleCode: context.roleCode,
        resourceKey: 'campaigns',
      });
      if (typeResourceKey) {
        await enforceResourceLimitTx(client, {
          userId: context.workspaceOwnerId,
          roleCode: context.roleCode,
          resourceKey: typeResourceKey,
        });
      }

      const campaign = await campaignCrudRepository.insertCampaignTx(client, {
        userId: context.actorUserId,
        workspaceOwnerId: context.workspaceOwnerId,
        createdBy: context.actorUserId,
        campaignName,
        description,
        campaignType,
        landingPageUrl,
        startDate,
        endDate,
        timezone,
        flowJson: flowJson ? JSON.stringify(flowJson) : null,
      });

      const nodeIdMap = {};
      const orderMap = campaignFlowService.buildExecutionOrderMap(nodes || [], connections || [], {
        nodeIdKey: 'tempId',
        fallbackKey: 'id',
        sourceKey: 'sourceNodeId',
        targetKey: 'targetNodeId',
      });

      if (nodes && nodes.length > 0) {
        for (let idx = 0; idx < nodes.length; idx += 1) {
          const node = nodes[idx];
          const nodeKey = String(node.tempId ?? node.id ?? '');
          const executionOrder = orderMap.get(nodeKey) || idx + 1;
          const nodeType = node.nodeType ?? node.node_type ?? 'unknown';
          const nodeSubtype = node.nodeSubtype ?? node.node_subtype ?? '';
          const nodeName = node.nodeName ?? node.node_name ?? 'Node';
          const nodeDescription = node.nodeDescription ?? node.node_description ?? '';
          const positionX = node.positionX ?? node.position_x ?? 0;
          const positionY = node.positionY ?? node.position_y ?? 0;
          const newNodeId = await campaignCrudRepository.insertNodeTx(client, {
            campaignId: campaign.id,
            nodeType,
            nodeSubtype,
            nodeName,
            nodeDescription,
            positionX,
            positionY,
            config: JSON.stringify(node.config || {}),
            executionOrder,
          });
          nodeIdMap[node.tempId || node.id] = newNodeId;
        }

        const resolveId = (id) => {
          if (id == null || String(id).trim() === '') return id;
          const mapped = nodeIdMap[String(id)];
          return mapped != null ? String(mapped) : String(id);
        };
        for (const node of nodes) {
          const tempKey = String(node.tempId ?? node.id ?? '');
          const dbId = nodeIdMap[tempKey];
          if (dbId == null) continue;
          const updatedConfig = campaignFlowService.normalizeNodeReferenceConfig(node.config || {}, resolveId);
          if (JSON.stringify(node.config || {}) !== JSON.stringify(updatedConfig)) {
            await campaignCrudRepository.updateNodeConfigTx(client, dbId, updatedConfig);
          }
        }
      }

      if (connections && connections.length > 0) {
        const sortedConnections = [...connections].sort((a, b) => {
          const sourceA = orderMap.get(String(a?.sourceNodeId ?? '')) || Number.MAX_SAFE_INTEGER;
          const sourceB = orderMap.get(String(b?.sourceNodeId ?? '')) || Number.MAX_SAFE_INTEGER;
          if (sourceA !== sourceB) return sourceA - sourceB;
          const targetA = orderMap.get(String(a?.targetNodeId ?? '')) || Number.MAX_SAFE_INTEGER;
          const targetB = orderMap.get(String(b?.targetNodeId ?? '')) || Number.MAX_SAFE_INTEGER;
          return targetA - targetB;
        });
        for (const conn of sortedConnections) {
          const sourceId = nodeIdMap[conn.sourceNodeId];
          const targetId = nodeIdMap[conn.targetNodeId];
          if (sourceId == null || targetId == null) continue;
          await campaignCrudRepository.insertConnectionTx(client, {
            campaignId: campaign.id,
            sourceNodeId: sourceId,
            targetNodeId: targetId,
            connectionType: conn.connectionType || 'default',
            connectionLabel: conn.connectionLabel,
            conditionConfig: conn.conditionConfig ? JSON.stringify(conn.conditionConfig) : null,
          });
        }
      }

      await client.query('COMMIT');
      return {
        id: campaign.id,
        campaignName: campaign.campaign_name,
        campaignType: campaign.campaign_type,
        status: campaign.status,
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Cập nhật campaign; thay nodes/connections nếu `nodes` được gửi trong body.
   *
   * @param {object} input
   * @returns {Promise<{ id: number, campaignName: string, status: string }>}
   */
  async updateCampaign({
    authUser,
    campaignId,
    userId,
    roleCode,
    workspaceOwnerId,
    isContentUpdate,
    campaignName,
    description,
    campaignType: declaredCampaignType,
    status,
    landingPageUrl,
    startDate,
    endDate,
    timezone,
    flowJson,
    stopOnReply,
    nodes,
    connections,
  }) {
    const context = resolveCampaignContext({ authUser, userId, roleCode, workspaceOwnerId });
    const isAdmin = context.isSuperAdmin;
    // PR-G3 — chỉ khi body THAY node: nhân viên không được cài tài khoản Zalo chưa giao (xem createCampaign).
    if (nodes !== undefined) {
      await assertCampaignNodesZaloAccountsAccessible(context, nodes);
      await assertCampaignNodesChannelAccountsAccessible(context, nodes);
    }
    const client = await db.getClient();
    try {
      await client.query('BEGIN');

      const existing = await campaignCrudRepository.findCampaignByIdTx(client, {
        campaignId,
        isAdmin,
        userId: context.actorUserId,
        workspaceOwnerId: context.workspaceOwnerId,
      });
      if (!existing) {
        throw createNotFoundError();
      }

      assertCanChangeCampaignStatus(context, status, existing.status);

      // PLAN_THU_CONG_GOP_4_KENH — loại suy từ khối gửi khi body thay sơ đồ (không thay sơ đồ thì giữ loại khai báo / loại cũ).
      // Loại đổi so với bản đang lưu → kiểm hạn mức của loại MỚI như lúc tạo (vượt → 403, rollback, không lưu).
      const campaignType = nodes !== undefined
        ? inferCampaignTypeFromNodes(nodes, declaredCampaignType ?? existing.campaign_type)
        : declaredCampaignType;
      const typeLimitKey = campaignType && campaignType !== existing.campaign_type
        ? resolveCampaignTypeLimitKey(campaignType)
        : null;
      if (typeLimitKey) {
        await enforceResourceLimitTx(client, {
          userId: context.workspaceOwnerId,
          roleCode: context.roleCode,
          resourceKey: typeLimitKey,
        });
      }

      if (isContentUpdate) {
        const hasRunning = await campaignCrudRepository.hasRunningRunTx(client, campaignId);
        if (hasRunning) {
          throw createConflictError(
            'Chiến dịch đang chạy. Vui lòng dừng lượt chạy tại trang Chạy chiến dịch (CampaignRun) trước khi lưu thay đổi.'
          );
        }
      }

      const updated = await campaignCrudRepository.updateCampaignFieldsTx(client, {
        campaignId,
        isAdmin,
        userId: context.actorUserId,
        workspaceOwnerId: context.workspaceOwnerId,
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
      });

      const finalStatus = status !== undefined ? status : existing.status;

      let nodesCountBefore = null;
      if (nodes !== undefined || finalStatus === 'active') {
        nodesCountBefore = await campaignCrudRepository.countNodesByCampaignTx(client, campaignId);
      }
      const nodesAfterCount = nodes !== undefined
        ? (Array.isArray(nodes) ? nodes.length : 0)
        : (nodesCountBefore ?? 0);

      // Cấm campaign có trạng thái active khi rỗng node (do xoá hết node hoặc do đổi status sang active)
      if (finalStatus === 'active' && nodesAfterCount === 0) {
        const error = new Error(
          existing.status === 'active'
            ? 'Không thể xoá toàn bộ node của chiến dịch đã kích hoạt'
            : 'Không thể kích hoạt chiến dịch khi chưa có node nào'
        );
        error.code = existing.status === 'active' ? 'CANNOT_EMPTY_ACTIVE_CAMPAIGN' : 'CANNOT_ACTIVATE_EMPTY_CAMPAIGN';
        error.statusCode = 409;
        throw error;
      }

      // Cấm xoá sạch node của campaign khác draft (ví dụ paused, running, completed...)
      if (finalStatus !== 'draft' && Array.isArray(nodes) && nodes.length === 0 && (nodesCountBefore || 0) > 0) {
        const error = new Error('Không thể xoá toàn bộ node của chiến dịch đã kích hoạt');
        error.code = 'CANNOT_EMPTY_ACTIVE_CAMPAIGN';
        error.statusCode = 409;
        throw error;
      }

      if (nodes !== undefined) {
        await campaignCrudRepository.deleteConnectionsByCampaignTx(client, campaignId);
        await campaignCrudRepository.deleteNodesByCampaignTx(client, campaignId);

        const nodeIdMap = {};
        const orderMap = campaignFlowService.buildExecutionOrderMap(nodes || [], connections || [], {
          nodeIdKey: 'tempId',
          fallbackKey: 'id',
          sourceKey: 'sourceNodeId',
          targetKey: 'targetNodeId',
        });
        for (let idx = 0; idx < nodes.length; idx += 1) {
          const node = nodes[idx];
          const nodeKey = String(node.tempId ?? node.id ?? '');
          const executionOrder = orderMap.get(nodeKey) || idx + 1;
          const newNodeId = await campaignCrudRepository.insertNodeTx(client, {
            campaignId,
            // Cùng khuôn mặc định với `createCampaign`: `campaign_nodes.node_subtype` là NOT NULL,
            // nên client bỏ trống trường này thì INSERT ném 23502 và người dùng nhận 500 "Lỗi server".
            // Đường TẠO đã chặn bằng `?? ''` từ đầu, đường CẬP NHẬT thì quên — đo thật trên production
            // 23/09/2026: PUT /campaigns/:id không kèm nodeSubtype → 500.
            nodeType: node.nodeType ?? node.node_type ?? 'unknown',
            nodeSubtype: node.nodeSubtype ?? node.node_subtype ?? '',
            nodeName: node.nodeName ?? node.node_name ?? 'Node',
            nodeDescription: node.nodeDescription ?? node.node_description ?? '',
            positionX: node.positionX || 0,
            positionY: node.positionY || 0,
            config: JSON.stringify(node.config || {}),
            executionOrder,
          });
          nodeIdMap[node.tempId || node.id] = newNodeId;
        }

        const resolveIdUpd = (nodeRefId) => {
          if (nodeRefId == null || String(nodeRefId).trim() === '') return nodeRefId;
          const mapped = nodeIdMap[String(nodeRefId)];
          return mapped != null ? String(mapped) : String(nodeRefId);
        };
        for (const node of nodes) {
          const tempKey = String(node.tempId ?? node.id ?? '');
          const dbId = nodeIdMap[tempKey];
          if (dbId == null) continue;
          const updatedConfig = campaignFlowService.normalizeNodeReferenceConfig(node.config || {}, resolveIdUpd);
          if (JSON.stringify(node.config || {}) !== JSON.stringify(updatedConfig)) {
            await campaignCrudRepository.updateNodeConfigTx(client, dbId, updatedConfig);
          }
        }

        if (connections) {
          const sortedConnections = [...connections].sort((a, b) => {
            const sourceA = orderMap.get(String(a?.sourceNodeId ?? '')) || Number.MAX_SAFE_INTEGER;
            const sourceB = orderMap.get(String(b?.sourceNodeId ?? '')) || Number.MAX_SAFE_INTEGER;
            if (sourceA !== sourceB) return sourceA - sourceB;
            const targetA = orderMap.get(String(a?.targetNodeId ?? '')) || Number.MAX_SAFE_INTEGER;
            const targetB = orderMap.get(String(b?.targetNodeId ?? '')) || Number.MAX_SAFE_INTEGER;
            return targetA - targetB;
          });
          for (const conn of sortedConnections) {
            const sourceId = nodeIdMap[conn.sourceNodeId];
            const targetId = nodeIdMap[conn.targetNodeId];
            if (sourceId == null || targetId == null) continue;
            await campaignCrudRepository.insertConnectionTx(client, {
              campaignId,
              sourceNodeId: sourceId,
              targetNodeId: targetId,
              connectionType: conn.connectionType || 'default',
              connectionLabel: conn.connectionLabel,
              conditionConfig: conn.conditionConfig ? JSON.stringify(conn.conditionConfig) : null,
            });
          }
        }
      }

      await client.query('COMMIT');
      return {
        id: updated.id,
        campaignName: updated.campaign_name,
        status: updated.status,
        campaignType: updated.campaign_type ?? campaignType ?? existing.campaign_type ?? null,
        nodesTruoc: nodes !== undefined ? nodesCountBefore : null,
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Xóa campaign (CASCADE nodes/connections) và thu thập file keys cần dọn S3.
   * `config.attachments` của node do client ghi, nên chỉ giữ key trong không gian
   * `uploads/<chủ workspace của chiến dịch>/`; `ownerUserId` đi kèm để lớp xoá kiểm lại.
   *
   * @param {object} input
   * @returns {Promise<{ fileKeysToDelete: string[], ownerUserId: number }>}
   */
  async deleteCampaign({ campaignId, authUser, userId, roleCode, workspaceOwnerId }) {
    const context = resolveCampaignContext({ authUser, userId, roleCode, workspaceOwnerId });
    const isAdmin = context.isSuperAdmin;
    const client = await db.getClient();
    const allFileKeysToDelete = [];

    try {
      await client.query('BEGIN');

      const existing = await campaignCrudRepository.findCampaignByIdTx(client, {
        campaignId,
        isAdmin,
        userId: context.actorUserId,
        workspaceOwnerId: context.workspaceOwnerId,
      });
      if (!existing) {
        throw createNotFoundError();
      }

      const nodesRows = await campaignCrudRepository.findNodesByCampaignIdTx(client, campaignId);
      for (const node of nodesRows) {
        try {
          const config = node.config;
          if (config && config.emailTemplateId) {
            const attachments = await campaignCrudRepository.findEmailTemplateAttachmentsTx(client, {
              templateId: config.emailTemplateId,
              isAdmin,
              userId: context.actorUserId,
              workspaceOwnerId: isAdmin
                ? Number(existing.workspace_owner_id || existing.id_user)
                : context.workspaceOwnerId,
            });
            if (attachments && attachments.length > 0) {
              const fileKeys = attachments
                .map((att) => uploadController.normalizeStorageKey(att))
                .filter(Boolean);
              allFileKeysToDelete.push(...fileKeys);
            }
          }
          if (config && config.attachments && Array.isArray(config.attachments)) {
            const fileKeys = config.attachments
              .map((att) => uploadController.normalizeStorageKey(att))
              .filter(Boolean);
            allFileKeysToDelete.push(...fileKeys);
          }
        } catch (nodeError) {
          console.warn('Error processing node attachments:', nodeError);
        }
      }

      await campaignCrudRepository.deleteCampaignTx(client, {
        campaignId,
        isAdmin,
        userId: context.actorUserId,
        workspaceOwnerId: context.workspaceOwnerId,
      });
      await client.query('COMMIT');

      const campaignOwnerId = Number(existing.workspace_owner_id || existing.id_user);
      const ownerPrefix = `uploads/${campaignOwnerId}/`;
      const fileKeysToDelete = [...new Set(allFileKeysToDelete)].filter((key) => {
        if (key.startsWith(ownerPrefix)) return true;
        console.warn(`[CampaignCrud] Không xoá tệp ngoài workspace ${campaignOwnerId} khi xoá chiến dịch ${campaignId}: ${key}`);
        return false;
      });

      return { fileKeysToDelete, ownerUserId: campaignOwnerId };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Duplicate campaign with all nodes and connections in one transaction.
   *
   * @param {object} input
   * @returns {Promise<object|null>}
   */
  async duplicateCampaign({ authUser, userId, roleCode, workspaceOwnerId, campaignId, campaignName }) {
    const context = resolveCampaignContext({ authUser, userId, roleCode, workspaceOwnerId });
    const client = await db.getClient();
    try {
      await client.query('BEGIN');
      const isAdmin = context.isSuperAdmin;

      const originalCampaign = await campaignCrudRepository.findCampaignByIdTx(client, {
        campaignId,
        isAdmin,
        userId: context.actorUserId,
        workspaceOwnerId: context.workspaceOwnerId,
      });
      if (!originalCampaign) {
        await client.query('ROLLBACK');
        return null;
      }

      // Only owner can duplicate (not shared campaigns)
      if (Number(originalCampaign.workspace_owner_id || originalCampaign.id_user) !== context.workspaceOwnerId && !isAdmin) {
        await client.query('ROLLBACK');
        const error = new Error('Chỉ chủ sở hữu mới có thể nhân bản chiến dịch');
        error.statusCode = 403;
        throw error;
      }

      // Cannot duplicate marketplace purchased campaigns
      if (originalCampaign.origin === 'marketplace_purchased') {
        await client.query('ROLLBACK');
        const error = new Error('Không thể nhân bản chiến dịch mua từ marketplace');
        error.statusCode = 403;
        throw error;
      }

      // PR-G3 — bản sao mang nguyên id tài khoản Zalo của bản gốc: nhân viên chỉ nhân bản được khi MỌI tài khoản trong
      // chiến dịch gốc đã giao cho họ (không thì bản sao là đường vòng cài tài khoản chưa giao). Chủ / super admin qua.
      const originalNodesRows = await campaignCrudRepository.findNodesByCampaignIdTx(client, campaignId);
      await assertCampaignNodesZaloAccountsAccessible(context, originalNodesRows);
      await assertCampaignNodesChannelAccountsAccessible(context, originalNodesRows);

      await enforceResourceLimitTx(client, {
        userId: context.workspaceOwnerId,
        roleCode: context.roleCode,
        resourceKey: 'campaigns',
      });

      const newCampaign = await campaignCrudRepository.insertCampaignTx(client, {
        userId: context.actorUserId,
        workspaceOwnerId: context.workspaceOwnerId,
        createdBy: context.actorUserId,
        campaignName,
        description: originalCampaign.description,
        campaignType: originalCampaign.campaign_type,
        landingPageUrl: originalCampaign.landing_page_url,
        startDate: originalCampaign.start_date,
        endDate: originalCampaign.end_date,
        timezone: originalCampaign.timezone,
        flowJson: originalCampaign.flow_json,
      });

      const nodesRows = originalNodesRows;
      const nodeIdMap = {};
      for (const node of nodesRows) {
        const newNodeId = await campaignCrudRepository.insertNodeTx(client, {
          campaignId: newCampaign.id,
          nodeType: node.node_type,
          nodeSubtype: node.node_subtype,
          nodeName: node.node_name,
          nodeDescription: node.node_description,
          positionX: node.position_x,
          positionY: node.position_y,
          config: node.config,
          executionOrder: node.execution_order,
        });
        nodeIdMap[node.id] = newNodeId;
      }

      // Lượt 2 — khối giữ tham chiếu tới khối khác trong `config` (zaloGroupNodeId, recipientNodeId, templateMappings[].nodeId…).
      // Chép nguyên văn thì bản sao trỏ id khối của chiến dịch GỐC → nguồn hụt, run "completed" 0/0. Đổi sang id khối mới.
      // Khoá/giá trị đều là chuỗi (BIGSERIAL pg trả chuỗi, config có khi lưu số). Tham chiếu ngoài chiến dịch nguồn giữ nguyên.
      const referenceIdMap = new Map(
        Object.entries(nodeIdMap).map(([oldId, newId]) => [String(oldId), String(newId)])
      );
      for (const node of nodesRows) {
        // config có thể về dạng chuỗi JSON (cột json/text cũ) — parse trước, không thì remap bỏ qua cả khối.
        const sourceConfig = campaignNodeReferences.parseNodeConfig(node.config);
        if (!sourceConfig) continue;
        const nextConfig = campaignNodeReferences.remapNodeReferencesDeep(sourceConfig, referenceIdMap);
        if (nextConfig !== sourceConfig) {
          await campaignCrudRepository.updateNodeConfigTx(client, nodeIdMap[node.id], nextConfig);
        }
      }

      const connectionsRows = await campaignCrudRepository.findConnectionsByCampaignIdTx(client, campaignId);
      for (const conn of connectionsRows) {
        const newSourceId = nodeIdMap[conn.source_node_id];
        const newTargetId = nodeIdMap[conn.target_node_id];
        if (newSourceId && newTargetId) {
          await campaignCrudRepository.insertConnectionTx(client, {
            campaignId: newCampaign.id,
            sourceNodeId: newSourceId,
            targetNodeId: newTargetId,
            connectionType: conn.connection_type,
            connectionLabel: conn.connection_label,
            conditionConfig: conn.condition_config,
          });
        }
      }

      await client.query('COMMIT');
      return {
        id: newCampaign.id,
        campaignName: newCampaign.campaign_name,
        campaignType: newCampaign.campaign_type,
        status: newCampaign.status,
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Publish one campaign if current status is draft/paused.
   *
   * @param {object} input
   * @returns {Promise<object|null>}
   */
  async publishCampaign({ authUser, userId, roleCode, workspaceOwnerId, campaignId }) {
    const context = resolveCampaignContext({ authUser, userId, roleCode, workspaceOwnerId });

    const existing = await campaignCrudRepository.findCampaignById({
      campaignId,
      isAdmin: context.isSuperAdmin,
      userId: context.actorUserId,
      workspaceOwnerId: context.workspaceOwnerId,
    });

    if (!existing || !['draft', 'paused'].includes(existing.status)) {
      return null;
    }

    const nodes = await campaignCrudRepository.findNodesByCampaignId(campaignId);
    if (!nodes || nodes.length === 0) {
      const error = new Error('Không thể kích hoạt chiến dịch khi chưa có node nào');
      error.code = 'CANNOT_ACTIVATE_EMPTY_CAMPAIGN';
      error.statusCode = 409;
      throw error;
    }

    return campaignCrudRepository.publishCampaign({
      campaignId,
      isAdmin: context.isSuperAdmin,
      userId: context.actorUserId,
      workspaceOwnerId: context.workspaceOwnerId,
    });
  }

  /**
   * Same rules as `publishCampaign` (draft/paused only, chặn campaign 0 node bằng
   * CANNOT_ACTIVATE_EMPTY_CAMPAIGN), nhưng chạy trên transaction client — dùng khi kích hoạt phải
   * nguyên tử với một thao tác khác (PLAN_DAT_LICH_CHIEN_DICH_NHAP 2026-09-23: kích hoạt + tạo/bật
   * lịch chạy phải cùng thành công hoặc cùng không).
   *
   * @param {object} client pg transaction client (đã BEGIN)
   * @param {object} input
   * @returns {Promise<object|null>} null nếu campaign không tồn tại/không phải draft/paused
   */
  async publishCampaignTx(client, { authUser, userId, roleCode, workspaceOwnerId, campaignId }) {
    const context = resolveCampaignContext({ authUser, userId, roleCode, workspaceOwnerId });

    const existing = await campaignCrudRepository.findCampaignByIdTx(client, {
      campaignId,
      isAdmin: context.isSuperAdmin,
      userId: context.actorUserId,
      workspaceOwnerId: context.workspaceOwnerId,
    });

    if (!existing || !['draft', 'paused'].includes(existing.status)) {
      return null;
    }

    const nodes = await campaignCrudRepository.findNodesByCampaignIdTx(client, campaignId);
    if (!nodes || nodes.length === 0) {
      const error = new Error('Không thể kích hoạt chiến dịch khi chưa có node nào');
      error.code = 'CANNOT_ACTIVATE_EMPTY_CAMPAIGN';
      error.statusCode = 409;
      throw error;
    }

    return campaignCrudRepository.publishCampaignTx(client, {
      campaignId,
      isAdmin: context.isSuperAdmin,
      userId: context.actorUserId,
      workspaceOwnerId: context.workspaceOwnerId,
    });
  }

  /**
   * Pause one campaign if current status is active.
   *
   * @param {object} input
   * @returns {Promise<object|null>}
   */
  async pauseCampaign({ authUser, userId, roleCode, workspaceOwnerId, campaignId }) {
    const context = resolveCampaignContext({ authUser, userId, roleCode, workspaceOwnerId });
    const scope = {
      campaignId,
      isAdmin: context.isSuperAdmin,
      userId: context.actorUserId,
      workspaceOwnerId: context.workspaceOwnerId,
    };
    const client = await db.getClient();
    try {
      await client.query('BEGIN');
      const locked = await campaignCrudRepository.lockCampaignForPauseTx(client, scope);
      if (!locked || locked.status !== 'active') {
        await client.query('ROLLBACK');
        return null;
      }
      // Bộ chạy không kiểm trạng thái chiến dịch giữa chừng: nếu còn lượt running thì
      // "paused" chỉ là nhãn, tin vẫn gửi. Áp đúng luật giao diện: từ chối.
      if (await campaignCrudRepository.hasRunningRunTx(client, campaignId)) {
        const error = createConflictError(
          'Chiến dịch đang chạy. Vui lòng bấm Dừng trên dòng chiến dịch trước khi tạm dừng.'
        );
        error.code = 'CAMPAIGN_HAS_RUNNING_RUN';
        throw error;
      }
      const paused = await campaignCrudRepository.pauseCampaign({ ...scope, client });
      await client.query('COMMIT');
      return paused;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
}

export default new CampaignCrudService();
