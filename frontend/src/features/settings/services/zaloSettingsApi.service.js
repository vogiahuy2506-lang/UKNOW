import api from '../../../services/api';
import { generateIdempotencyKey } from '../../../utils/idempotency.util';

const zaloSettingsApiService = {
  listAccounts() {
    return api.get('/zalo/accounts');
  },

  // Danh sách tối thiểu để CHỌN tài khoản gửi (trình dựng chiến dịch, Gửi nhanh); nhân viên chỉ có campaigns_create vẫn gọi được.
  listSelectableAccounts() {
    return api.get('/zalo/accounts/selectable');
  },

  deleteAccount(accountId) {
    return api.delete(`/zalo/accounts/${accountId}`);
  },

  // Đăng xuất Zalo (PLAN_DANG_XUAT_ZALO_AN_HOI_THOAI 11/10/2026): ẩn hội thoại của tài khoản khỏi Hộp thư cho tới khi quét QR lại
  // đúng tài khoản Zalo đó. KHÁC deleteAccount — không xoá dữ liệu.
  logoutAccount(accountId) {
    return api.post(`/zalo/accounts/${accountId}/logout`);
  },

  setDefaultAccount(accountId) {
    return api.patch(`/zalo/accounts/${accountId}/default`);
  },

  // PLAN_GIOI_HAN_GUI_THEO_NGAY_2026-09-22/23, PR-4. Body PHẢI luôn có `userDailySendLimit` (kể cả
  // khi bỏ giới hạn thì gửi `null` tường minh) — backend chặn 400 nếu thiếu field, vì thiếu từng bị
  // hiểu nhầm thành "xoá trắng" (xem zaloSettings.routes.js). Đừng gọi hàm này với body rỗng.
  updateSendLimit(accountId, userDailySendLimit) {
    return api.patch(`/zalo/accounts/${accountId}/send-limit`, { userDailySendLimit });
  },

  updateSendSpeed(accountId, sendSpeed) {
    return api.patch(`/zalo/accounts/${accountId}/send-speed`, { sendSpeed });
  },

  getCooldownConfig() {
    return api.get('/zalo/cooldown-config');
  },

  updateCooldownConfig(phoneLookupCooldownMinutes) {
    return api.patch('/zalo/cooldown-config', { phoneLookupCooldownMinutes });
  },

  // PLAN_ZALO_TU_DONG_DONG_Y_KET_BAN_2026-10-17: bật/tắt tự động đồng ý lời mời kết bạn của nick. Body PHẢI có `enabled` kiểu
  // boolean (true/false tường minh) — backend chặn 400 nếu thiếu, không hiểu ngầm thành tắt.
  updateAutoAcceptFriends(accountId, enabled) {
    return api.patch(`/zalo/accounts/${accountId}/auto-accept-friends`, { enabled });
  },

  createLoginQr() {
    return api.post('/zalo/accounts/login-qr');
  },

  restoreSession(accountId) {
    return api.post(`/zalo/accounts/${accountId}/restore-session`);
  },

  retryRestore(accountId) {
    return api.post(`/zalo/accounts/${accountId}/retry-restore`);
  },

  getLoginQrStatus(sessionKey) {
    return api.get(`/zalo/accounts/login-qr/${sessionKey}/status`);
  },

  // Gửi tin nhắn Zalo cá nhân (dùng cho Quick Send) — recipientType mặc định 'phone' để không đổi hành vi hiện có.
  sendMessage(payload, options = {}) {
    const key = options.idempotencyKey || payload?.idempotencyKey || generateIdempotencyKey();
    return api.post('/zalo/preview/send-personal', {
      accountId: payload.accountId,
      recipients: [payload.phone],
      recipientType: payload.recipientType || 'phone',
      message: payload.message || '',
      attachments: Array.isArray(payload.attachments) ? payload.attachments : [],
    }, {
      ...options,
      headers: {
        'Idempotency-Key': key,
        ...(options.headers || {}),
      },
    });
  },

  // Gửi tin nhắn nhóm Zalo (dùng cho Quick Send PR-2) — cùng cơ chế Idempotency-Key với
  // sendMessage. Body backend là { accountId, groupIds: string[], message } (khác sendMessage
  // dùng `recipients`) — xem backend/src/routes/zaloSettings.routes.js:122.
  sendGroupMessage(payload, options = {}) {
    const key = options.idempotencyKey || payload?.idempotencyKey || generateIdempotencyKey();
    return api.post('/zalo/preview/send-group', {
      accountId: payload.accountId,
      groupIds: [payload.groupId],
      message: payload.message || '',
      attachments: Array.isArray(payload.attachments) ? payload.attachments : [],
    }, {
      ...options,
      headers: {
        'Idempotency-Key': key,
        ...(options.headers || {}),
      },
    });
  },
};

export default zaloSettingsApiService;
