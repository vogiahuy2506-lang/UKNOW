import express from 'express';
import { body, param, query } from 'express-validator';
import authMiddleware from '../middleware/auth.middleware.js';
import handleValidationErrors from '../middleware/validate.middleware.js';
import zaloSettingsController from '../controllers/zaloSettings.controller.js';
import { requirePermission, requireAnyPermission, requireActivePlan, requirePasswordChange, requirePhone } from '../middleware/authorization.middleware.js';

const router = express.Router();
router.use(authMiddleware);
router.use(requirePasswordChange);
router.use(requirePhone);
router.use(requireActivePlan);

// Danh sách tối thiểu để CHỌN tài khoản gửi (trình dựng chiến dịch + Gửi nhanh). Đặt TRƯỚC cổng `zalo_settings` toàn
// router: nhân viên chỉ có `campaigns_create` vẫn đọc được — nhưng chỉ tài khoản được giao (lọc trong controller) và chỉ
// trường tối thiểu. Không quyền nào trong hai quyền → 403 như cũ.
router.get(
  '/accounts/selectable',
  requireAnyPermission(['zalo_settings', 'campaigns_create']),
  zaloSettingsController.getSelectableAccounts.bind(zaloSettingsController)
);

// Route trình dựng chiến dịch dùng được với `campaigns_create` (nhân viên được giao tài khoản) — đặt TRƯỚC cổng
// `zalo_settings` toàn router. MỖI handler đã kiểm tài khoản được giao (rejectIfAccountNotAssigned /
// resolvePreviewAccountAndApi -> 403 ZALO_ACCOUNT_NOT_ASSIGNED). Thêm route mới vào đây PHẢI kiểm tương tự.
const builderAccess = requireAnyPermission(['zalo_settings', 'campaigns_create']);

// Restore session — trình dựng chiến dịch tự khôi phục phiên: zalo_settings HOẶC campaigns_create
router.post(
  '/accounts/:id/restore-session',
  builderAccess,
  [param('id').isInt({ min: 1 }).withMessage('ID tài khoản không hợp lệ')],
  handleValidationErrors,
  zaloSettingsController.restoreAccountSessionByCookie.bind(zaloSettingsController)
);

// Clear needs_reauth fail window so keep-alive/cron will try again
router.post(
  '/accounts/:id/retry-restore',
  builderAccess,
  [param('id').isInt({ min: 1 }).withMessage('ID tài khoản không hợp lệ')],
  handleValidationErrors,
  zaloSettingsController.retryRestore.bind(zaloSettingsController)
);

/**
 * POST /api/zalo/preview/send-personal
 * Purpose: Gửi tin nhắn Zalo cá nhân trong preview Campaign Builder.
 * Body: { accountId, recipients: string[], recipientType?: 'phone'|'uid', message }.
 * Response: { success, data: { items, meta } }.
 */
router.post(
  '/preview/send-personal',
  builderAccess,
  [
    body('accountId').notEmpty().withMessage('accountId là bắt buộc'),
    body('recipients').isArray({ min: 1 }).withMessage('recipients phải là mảng và không được rỗng'),
    body('recipientType')
      .optional()
      .isIn(['phone', 'uid'])
      .withMessage('recipientType phải là phone hoặc uid'),
    body('message').trim().notEmpty().withMessage('message là bắt buộc'),
  ],
  handleValidationErrors,
  zaloSettingsController.previewSendPersonalMessage.bind(zaloSettingsController)
);

/**
 * POST /api/zalo/preview/send-friend-request
 * Purpose: Gửi lời mời kết bạn Zalo trong preview Campaign Builder.
 * Body: { accountId, recipients: string[], message }.
 * Response: { success, data: { items, meta } }.
 */
router.post(
  '/preview/send-friend-request',
  builderAccess,
  [
    body('accountId').notEmpty().withMessage('accountId là bắt buộc'),
    body('recipients').isArray({ min: 1 }).withMessage('recipients phải là mảng và không được rỗng'),
    body('message').trim().notEmpty().withMessage('message là bắt buộc'),
  ],
  handleValidationErrors,
  zaloSettingsController.previewSendFriendRequest.bind(zaloSettingsController)
);

/**
 * POST /api/zalo/preview/send-group
 * Purpose: Gửi tin nhắn nhóm Zalo trong preview Campaign Builder.
 * Body: { accountId, groupIds: string[], message }.
 * Response: { success, data: { items, meta } }.
 */
router.post(
  '/preview/send-group',
  builderAccess,
  [
    body('accountId').notEmpty().withMessage('accountId là bắt buộc'),
    body('groupIds').isArray({ min: 1 }).withMessage('groupIds phải là mảng và không được rỗng'),
    body('message').trim().notEmpty().withMessage('message là bắt buộc'),
  ],
  handleValidationErrors,
  zaloSettingsController.previewSendGroupMessage.bind(zaloSettingsController)
);

/**
 * GET /api/zalo/preview/friends
 * Purpose: Lấy danh sách bạn bè từ tài khoản Zalo đã chọn.
 * Query: { accountId, count?, page? }.
 * Response: { success, data: { items, meta } }.
 */
router.get(
  '/preview/friends',
  builderAccess,
  [
    query('accountId').trim().notEmpty().withMessage('accountId là bắt buộc'),
    query('count').optional().isInt({ min: 1 }).withMessage('count không hợp lệ'),
    query('page').optional().isInt({ min: 1 }).withMessage('page không hợp lệ'),
  ],
  handleValidationErrors,
  zaloSettingsController.previewGetAllFriends.bind(zaloSettingsController)
);

/**
 * GET /api/zalo/preview/groups
 * Purpose: Lấy danh sách nhóm từ tài khoản Zalo đã chọn.
 * Query: { accountId }.
 * Response: { success, data: { items, meta } }.
 */
router.get(
  '/preview/groups',
  builderAccess,
  [query('accountId').trim().notEmpty().withMessage('accountId là bắt buộc')],
  handleValidationErrors,
  zaloSettingsController.previewGetAllGroups.bind(zaloSettingsController)
);

router.use(requirePermission('zalo_settings'));

// Get accounts
router.get('/accounts', zaloSettingsController.getAccounts.bind(zaloSettingsController));

// Create account — cần quyền zalo_settings
router.post('/accounts/login-qr',
  requirePermission('zalo_settings'),
  zaloSettingsController.loginQr.bind(zaloSettingsController)
);

// Check QR status — cần quyền zalo_settings
router.get('/accounts/login-qr/:sessionKey/status',
  requirePermission('zalo_settings'),
  [param('sessionKey').trim().notEmpty().withMessage('sessionKey không hợp lệ')],
  handleValidationErrors,
  zaloSettingsController.getQrLoginStatus.bind(zaloSettingsController)
);

// Delete — cần quyền zalo_settings
router.delete(
  '/accounts/:id',
  requirePermission('zalo_settings'),
  [param('id').isInt({ min: 1 }).withMessage('ID tài khoản không hợp lệ')],
  handleValidationErrors,
  zaloSettingsController.deleteAccount.bind(zaloSettingsController)
);

// Đăng xuất Zalo — ẩn hội thoại của tài khoản khỏi Hộp thư cho tới khi quét QR lại đúng tài khoản; KHÔNG xoá dữ liệu
// (PLAN_DANG_XUAT_ZALO_AN_HOI_THOAI 11/10/2026). Cần quyền zalo_settings; nhân viên chỉ đăng xuất được tài khoản được giao.
router.post(
  '/accounts/:id/logout',
  requirePermission('zalo_settings'),
  [param('id').isInt({ min: 1 }).withMessage('ID tài khoản không hợp lệ')],
  handleValidationErrors,
  zaloSettingsController.logoutAccount.bind(zaloSettingsController)
);

// Set default — cần quyền zalo_settings
router.patch(
  '/accounts/:id/default',
  requirePermission('zalo_settings'),
  [param('id').isInt({ min: 1 }).withMessage('ID tài khoản không hợp lệ')],
  handleValidationErrors,
  zaloSettingsController.setDefaultAccount.bind(zaloSettingsController)
);

// Giới hạn gửi/ngày do người dùng tự đặt (PLAN_GIOI_HAN_GUI_THEO_NGAY_2026-09-22 Việc 6) —
// cần quyền zalo_settings. Trần kỹ thuật chống tràn INTEGER, không phải lời khuyên.
router.patch(
  '/accounts/:id/send-limit',
  requirePermission('zalo_settings'),
  [
    param('id').isInt({ min: 1 }).withMessage('ID tài khoản không hợp lệ'),
    // `exists()` là bắt buộc, không phải thừa: controller đọc `req.body?.userDailySendLimit` rồi
    // quy `undefined` về `null`, nên body RỖNG sẽ XOÁ TRẮNG giới hạn đang có và vẫn trả 200 báo
    // thành công. Đo được 22/09 trong lượt soát: đặt 60 → PATCH `{}` → cột về NULL, người dùng
    // không hề biết nick của mình vừa mất phanh. Đường email (`PUT /api/email-settings/:id`) làm
    // ngược lại — vắng field = giữ nguyên (`hasUserDailySendLimit`) — nên hai endpoint của cùng
    // một tính năng phải thống nhất: muốn xoá thì gửi `null` tường minh.
    body('userDailySendLimit').exists()
      .withMessage('Thiếu userDailySendLimit — gửi null nếu muốn bỏ giới hạn'),
    body('userDailySendLimit').optional({ nullable: true })
      .isInt({ min: 1, max: 100000 })
      .withMessage('Giới hạn gửi/ngày phải từ 1 đến 100000'),
  ],
  handleValidationErrors,
  zaloSettingsController.updateSendLimit.bind(zaloSettingsController)
);

// Tốc độ gửi Zalo cá nhân (2 mức: safe, fast; mức very_fast đã bỏ 20/10/2026) — cần quyền zalo_settings
router.patch(
  '/accounts/:id/send-speed',
  requirePermission('zalo_settings'),
  [
    param('id').isInt({ min: 1 }).withMessage('ID tài khoản không hợp lệ'),
    body('sendSpeed')
      .exists({ checkFalsy: false })
      .withMessage('Thiếu sendSpeed — bắt buộc chọn một trong safe, fast')
      .custom((value) => value !== 'very_fast')
      .withMessage("Mức 'Rất nhanh' đã ngừng hỗ trợ — chọn 'safe' hoặc 'fast'")
      .bail()
      .isIn(['safe', 'fast'])
      .withMessage('Mức tốc độ gửi không hợp lệ (safe, fast)'),
  ],
  handleValidationErrors,
  zaloSettingsController.updateSendSpeed.bind(zaloSettingsController)
);

// Tự động đồng ý lời mời kết bạn của nick Zalo cá nhân (PLAN_ZALO_TU_DONG_DONG_Y_KET_BAN) — cần quyền zalo_settings.
// `enabled` BẮT BUỘC có và phải là boolean: thiếu field không được hiểu thành "tắt" (hay "bật") ngầm.
router.patch(
  '/accounts/:id/auto-accept-friends',
  requirePermission('zalo_settings'),
  [
    param('id').isInt({ min: 1 }).withMessage('ID tài khoản không hợp lệ'),
    body('enabled')
      .exists({ checkNull: true })
      .withMessage('Thiếu enabled — bắt buộc là true hoặc false')
      .bail()
      // Không dùng isBoolean(): express-validator chạy validator chuẩn TỪNG PHẦN TỬ khi giá trị là mảng, nên `[true]` lọt qua.
      .custom((value) => value === true || value === false || value === 'true' || value === 'false')
      .withMessage('enabled phải là true hoặc false')
      .toBoolean(),
  ],
  handleValidationErrors,
  zaloSettingsController.updateAutoAcceptFriendRequests.bind(zaloSettingsController)
);

// Cấu hình thời gian tạm nghỉ tra SĐT (phút) & xem ngưỡng tự mở khoá mutex (5 phút)
router.get(
  '/cooldown-config',
  requireAnyPermission(['zalo_settings', 'campaigns_create']),
  zaloSettingsController.getCooldownConfig.bind(zaloSettingsController)
);

router.patch(
  '/cooldown-config',
  requirePermission('zalo_settings'),
  [
    body('phoneLookupCooldownMinutes')
      .optional({ nullable: true })
      .custom((value) => {
        if (value === null || value === '' || value === 0 || value === '0') return true;
        const n = Number(value);
        return Number.isInteger(n) && n >= 1 && n <= 1440;
      })
      .withMessage('Thời gian tạm nghỉ phải là số nguyên từ 1 đến 1440 phút (hoặc null để về mặc định)'),
  ],
  handleValidationErrors,
  zaloSettingsController.updateCooldownConfig.bind(zaloSettingsController)
);

// Restore account session by cookie — cần quyền zalo_settings
router.post(
  '/accounts/:id/restore-session-by-cookie',
  requirePermission('zalo_settings'),
  [param('id').isInt({ min: 1 }).withMessage('ID tài khoản không hợp lệ')],
  handleValidationErrors,
  zaloSettingsController.restoreAccountSessionByCookie.bind(zaloSettingsController)
);

export default router;
