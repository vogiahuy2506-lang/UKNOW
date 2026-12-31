import express from 'express';
import { body } from 'express-validator';
import campaignController from '../controllers/campaign.controller.js';
import campaignShareController from '../controllers/campaignShare.controller.js';
import campaignSimpleController from '../controllers/campaignSimple.controller.js';
import channelAccountSendSettingsController from '../controllers/channelAccountSendSettings.controller.js';
import founderaiController from '../controllers/founderai.controller.js';
import authMiddleware from '../middleware/auth.middleware.js';
import handleValidationErrors from '../middleware/validate.middleware.js';
import { channelEntitlementContext } from '../middleware/channelEntitlement.middleware.js';
import { requirePlatformStoreOwner } from '../middleware/platformStoreOwner.middleware.js';
import {
  requirePermission,
  requireActivePlan,
  requirePasswordChange,
  requirePhone,
  requireSelfContext,
} from '../middleware/authorization.middleware.js';
import { campaignRunLimiter, campaignShareLimiter, quickSendTestLimiter, uploadLimiter } from '../middleware/rateLimiter.middleware.js';
import { storageCapacityGuard } from '../middleware/storageCapacity.middleware.js';
import { getStoragePaths } from '../utils/storageCapacity.util.js';

const router = express.Router();
const CAMPAIGN_TYPE_OPTIONS = ['email', 'zalo', 'zalo_group', 'mixed', 'telegram', 'telegram_group', 'whatsapp'];
const workspaceUploadCapacityGuard = storageCapacityGuard({ paths: [getStoragePaths().uploads] });

router.use(authMiddleware);
router.use(requirePasswordChange);
router.use(requirePhone);
router.use(requireActivePlan);

// Get all — chỉ cần quyền xem
router.get('/', requirePermission('campaigns_view'), campaignController.getAll.bind(campaignController));

router.get('/delay-config', requirePermission('campaigns_view'), campaignController.getDelayConfig.bind(campaignController));

// PLAN_PR7_NODE_TELEGRAM_TRINH_DUNG_2026-09-28 Việc 1+2 — PHẢI đứng TRƯỚC `/:id` (dòng dưới),
// nếu không Express khớp "channels" thành tham số :id.
router.get('/channels', requirePermission('campaigns_view'), campaignController.getChannels.bind(campaignController));
router.get('/channels/telegram/accounts', requirePermission('campaigns_create'), campaignController.getTelegramAccountsForBuilder.bind(campaignController));
router.get('/channels/whatsapp/accounts', requirePermission('campaigns_create'), campaignController.getWhatsAppAccountsForBuilder.bind(campaignController));
router.get('/channels/telegram/accounts/:id/groups', requirePermission('campaigns_create'), campaignController.getTelegramAccountGroups.bind(campaignController));
router.get('/channels/whatsapp/accounts/:sessionKey/groups', requirePermission('campaigns_create'), campaignController.getWhatsAppAccountGroups.bind(campaignController));
// P4 (PLAN_TG_WA_DAY_DU) — trần gửi/ngày + tốc độ gửi theo tài khoản Telegram (accountRef = id) / WhatsApp (accountRef = sessionKey).
// Quyền = chatbot_channels_manage (cùng quyền với trang Kênh Telegram/WhatsApp nơi đặt các giá trị này), KHÔNG dùng campaigns_create:
// nhân viên chỉ dựng chiến dịch không được tự nới phanh an toàn của tài khoản. Chỉ CHỦ workspace/nhân viên có quyền trong workspace đó.
router.get(
  '/channels/:channel/accounts/:accountRef/send-settings',
  requirePermission('chatbot_channels_manage'),
  channelAccountSendSettingsController.get.bind(channelAccountSendSettingsController)
);
router.patch(
  '/channels/:channel/accounts/:accountRef/send-settings',
  requirePermission('chatbot_channels_manage'),
  channelAccountSendSettingsController.update.bind(channelAccountSendSettingsController)
);
// W7a — người đã nhắn tới tài khoản (Telegram: accountId, WhatsApp: sessionKey), cho gửi nhanh.
router.get('/channels/:channel/accounts/:accountRef/conversations', requirePermission('campaigns_create'), campaignController.getQuickSendAdapterConversations.bind(campaignController));

// Quick send estimate & test send (rate limited 5 tests/hour per user)
router.get('/quick-send/estimate', requirePermission('campaigns_view'), campaignController.getQuickSendEstimate.bind(campaignController));
router.post('/quick-send/test-send', quickSendTestLimiter, requirePermission('campaigns_create'), campaignController.testSendQuickCampaign.bind(campaignController));
router.post(
  '/quick-send/attachments',
  uploadLimiter,
  requirePermission('campaigns_create'),
  workspaceUploadCapacityGuard,
  campaignController.uploadQuickSendAttachment.bind(campaignController)
);
// W7a — gửi nhanh kênh adapter (Telegram/WhatsApp), 1 người/request. ĐỨNG SAU test-send/attachments (đường dẫn cố định
// khớp trước); kênh lạ -> 404 ở service.
router.post('/quick-send/:channel', requirePermission('campaigns_create'), campaignController.quickSendAdapter.bind(campaignController));

// Tạo chiến dịch TỪNG BƯỚC (/app/campaigns/simple) — PLAN_TAO_CHIEN_DICH_TUNG_BUOC_2026-10-14 PR-1. PHẢI đứng TRƯỚC mọi `/:id`.
// `channelEntitlementContext` BẮT BUỘC: compileCampaign/validateNodeConfig đọc quyền kênh theo gói của chủ workspace từ ngữ cảnh
// do middleware này đặt (`isChannelBlockedByPlan`); thiếu nó thì chốt "gói không có kênh Zalo" im lặng mất. `POST /` bên dưới không gắn.
router.post('/simple/preview', requirePermission('campaigns_create'), channelEntitlementContext, campaignSimpleController.preview.bind(campaignSimpleController));
router.post('/simple', requirePermission('campaigns_create'), channelEntitlementContext, campaignSimpleController.create.bind(campaignSimpleController));

// AI tự tạo 3-5 biến thể câu chữ chống spam Zalo (đặt trước `/:id`)
router.post('/ai-variations', requirePermission('campaigns_create'), campaignController.generateAiVariations.bind(campaignController));

// Ước tính thời gian gửi xong (PLAN_UOC_TINH_THOI_GIAN 3.3) — hai đoạn đường dẫn nên `/:id` không nuốt được; vẫn đặt trước cho rõ.
router.get('/:id/estimate', requirePermission('campaigns_view'), campaignController.getEstimate.bind(campaignController));

// Get by id — chỉ cần quyền xem
router.get('/:id', requirePermission('campaigns_view'), campaignController.getById.bind(campaignController));

// Create — cần quyền tạo
router.post('/',
  requirePermission('campaigns_create'),
  [
    body('campaignName').trim().notEmpty().withMessage('Tên chiến dịch không được để trống'),
    body('campaignType').isIn(CAMPAIGN_TYPE_OPTIONS).withMessage('Loại chiến dịch không hợp lệ')
  ],
  handleValidationErrors,
  campaignController.create.bind(campaignController)
);

// Update — cần quyền tạo
router.put('/:id',
  requirePermission('campaigns_create'),
  [
    body('campaignName').optional().trim().notEmpty().withMessage('Tên chiến dịch không được để trống'),
    body('campaignType').optional().isIn(CAMPAIGN_TYPE_OPTIONS).withMessage('Loại chiến dịch không hợp lệ')
  ],
  handleValidationErrors,
  campaignController.update.bind(campaignController)
);

// Delete — cần quyền tạo
router.delete('/:id', requirePermission('campaigns_create'), campaignController.delete.bind(campaignController));

// Publish — cần quyền chạy
router.post('/:id/publish', requirePermission('campaigns_run'), campaignController.publish.bind(campaignController));

// Pause
router.post('/:id/pause', requirePermission('campaigns_run'), campaignController.pause.bind(campaignController));

// Run campaign — cần quyền chạy; rate limit sau auth (key theo user)
router.post('/:id/run', campaignRunLimiter, requirePermission('campaigns_run'), campaignController.run.bind(campaignController));

// Gửi thử chiến dịch về máy của chính người dùng trước khi chạy thật (rate limit 5 lần/giờ)
router.post('/:id/test-send', quickSendTestLimiter, requirePermission('campaigns_create'), campaignController.testSendCampaign.bind(campaignController));

// Phase 3: Sự kiện tự động (Form / Thẻ khách / Tái mua) & A/B Test đơn giản
router.get('/:id/event-triggers', requirePermission('campaigns_view'), campaignController.getEventTriggers.bind(campaignController));
router.post('/:id/event-triggers', requirePermission('campaigns_create'), campaignController.saveEventTrigger.bind(campaignController));
router.delete('/:id/event-triggers/:triggerId', requirePermission('campaigns_create'), campaignController.deleteEventTrigger.bind(campaignController));
router.get('/:id/ab-tests', requirePermission('campaigns_view'), campaignController.getAbTests.bind(campaignController));
router.post('/:id/ab-tests', requirePermission('campaigns_create'), campaignController.createAbTest.bind(campaignController));

// Approve campaign (owner-only)
router.post('/:id/approve', requireSelfContext, requirePermission('campaigns_run'), campaignController.approve.bind(campaignController));

// Reject campaign (owner-only)
router.post('/:id/reject', requireSelfContext, requirePermission('campaigns_run'), campaignController.reject.bind(campaignController));

// Duplicate — cần quyền tạo
router.post('/:id/duplicate',
  requirePermission('campaigns_create'),
  [
    body('campaignName').trim().notEmpty().withMessage('Tên chiến dịch không được để trống')
  ],
  handleValidationErrors,
  campaignController.duplicate.bind(campaignController)
);

// Đồng bộ trạng thái khách hàng từ Founder AI cho chiến dịch cụ thể
// Dùng khoá WooCommerce của NỀN TẢNG và hỏi đơn founderai.biz theo email khách trong chiến dịch (dò được email nào đã mua khoá học):
// cùng cổng với các route customers/orders của founderai — chỉ workspace của super admin.
router.post('/:id/sync-founderai', requirePermission('campaigns_view'), requirePlatformStoreOwner, founderaiController.syncCampaignUknow.bind(founderaiController));

// ============ Campaign Sharing ============

// Share a campaign with another user
router.post('/:id/share',
  requireSelfContext,
  requirePermission('campaigns_view'),
  campaignShareLimiter,
  [
    body('recipientEmail').isEmail().withMessage('Email không hợp lệ'),
    body('shareType').optional().isIn(['view', 'edit']).withMessage('Loại chia sẻ không hợp lệ')
  ],
  handleValidationErrors,
  campaignShareController.share.bind(campaignShareController)
);

// Get campaigns shared with me
router.get('/shared/with-me',
  requireSelfContext,
  requirePermission('campaigns_view'),
  campaignShareController.getSharedWithMe.bind(campaignShareController)
);

// Get campaigns I've shared with others
router.get('/shared/by-me',
  requireSelfContext,
  requirePermission('campaigns_view'),
  campaignShareController.getSharedByMe.bind(campaignShareController)
);

// Get all shares for a campaign (owner only)
router.get('/:id/shares',
  requireSelfContext,
  requirePermission('campaigns_view'),
  campaignShareController.getCampaignShares.bind(campaignShareController)
);

// Revoke a share
router.delete('/:id/share',
  requireSelfContext,
  requirePermission('campaigns_view'),
  campaignShareController.revokeShare.bind(campaignShareController)
);

export default router;
