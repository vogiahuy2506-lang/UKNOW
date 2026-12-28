/**
 * Chuyển đổi mã/chuỗi lỗi kỹ thuật trên màn hình Giám sát gửi tin
 * thành câu tiếng Việt rõ ràng, dễ hiểu cho chủ shop kèm gợi ý xử lý.
 * Chuỗi gốc vẫn được giữ lại ở `raw` (dùng cho tooltip `title`).
 */

const EXACT_PATTERNS = [
  {
    test: (text) => text.includes('uncertain state') || text.includes('reservation_uncertain'),
    label: 'Chưa rõ tin đã tới Zalo hay chưa',
    hint: 'Hệ thống đang tự kiểm tra đối soát; bạn có thể kiểm tra trực tiếp trong nhóm/chat Zalo.',
  },
  {
    test: (text) => text.includes('concurrent_send_in_progress') || text.includes('already in progress'),
    label: 'Đang có một lượt gửi khác xử lý tin này',
    hint: 'Vui lòng chờ lượt hiện tại hoàn tất, không cần gửi lại.',
  },
  {
    test: (text) => text.includes('tham số không hợp lệ') || text.includes('invalid_parameter') || text.includes('invalid parameter'),
    label: 'Số này chưa dùng Zalo hoặc thông tin người nhận không hợp lệ',
    hint: 'Kiểm tra lại định dạng SĐT hoặc bỏ qua số này.',
  },
  {
    test: (text) => text.includes('not_found') || text.includes('recipient_not_found') || text.includes('không tìm thấy người nhận'),
    label: 'Số này chưa dùng Zalo',
    hint: 'Tạm bỏ qua và tự mở kiểm tra lại sau 30 ngày.',
  },
  {
    test: (text) => text.includes('stranger_blocked') || text.includes('not_friend_or_blocked') || text.includes('người lạ'),
    label: 'Khách chặn tin từ người lạ',
    hint: 'Bạn vẫn có thể gửi lời mời kết bạn cho khách này.',
  },
  {
    test: (text) => text.includes('sender_blocked') || text.includes('bị chặn'),
    label: 'Tài khoản gửi đang bị khách chặn',
    hint: 'Tạm bỏ qua, tự mở lại sau 7 ngày.',
  },
  {
    test: (text) => text.includes('policy_violation') || text.includes('chính sách'),
    label: 'Bị Zalo tạm chặn theo chính sách chống spam',
    hint: 'Tạm nghỉ và tự mở lại sau 7 ngày.',
  },
  {
    test: (text) => text.includes('zalo_unreachable_cached'),
    label: 'Tạm chặn do trước đó chưa gửi được Zalo',
    hint: 'Hệ thống tự mở lại sau 7–30 ngày.',
  },
  {
    test: (text) => text.includes('phone_lookup_rate_limit') || text.includes('quá nhiều') || text.includes('rate limit') || text.includes('too many'),
    label: 'Tài khoản đã hết lượt tra SĐT tạm thời',
    hint: 'Hệ thống sẽ tự gửi tiếp khi hết thời gian tạm nghỉ.',
  },
  {
    test: (text) => text.includes('zalo_group_unreachable') || text.includes('không còn trong nhóm') || text.includes('nhóm không tồn tại'),
    label: 'Không truy cập được nhóm Zalo này',
    hint: 'Kiểm tra tài khoản gửi còn là thành viên của nhóm không.',
  },
  {
    test: (text) => text.includes('account_disconnected') || text.includes('session') || text.includes('cookie') || text.includes('needs_reauth') || text.includes('mất kết nối'),
    label: 'Tài khoản Zalo bị mất kết nối',
    hint: 'Vào Quản lý kênh gửi để quét QR đăng nhập lại.',
    action: { label: 'Mở quản lý Zalo', to: '/app/settings/channels#zalo' },
  },
  {
    test: (text) => text.includes('zalo_send_not_delivered') || text.includes('zalo_silent_drop') || text.includes('không xác nhận phát tin'),
    label: 'Zalo nhận lệnh nhưng chưa xác nhận tin đã tới người nhận',
    hint: 'Giảm tốc độ gửi hoặc kiểm tra lại tài khoản trong Quản lý kênh gửi.',
    action: { label: 'Mở quản lý Zalo', to: '/app/settings/channels#zalo' },
  },
  {
    test: (text) => text.includes('zalo_account_mutex_timeout') || text.includes('tự mở khoá'),
    label: 'Kết nối Zalo bị treo quá 5 phút',
    hint: 'Hệ thống đã tự mở khoá kết nối và sẽ thử lại ở lượt kế tiếp.',
  },
  // ── Telegram / WhatsApp ────────────────────────────────────────────────────
  {
    test: (text) =>
      text.includes('auth_key_unregistered')
      || text.includes('session_revoked')
      || text.includes('telegram_not_connected')
      || text.includes('user_deactivated'),
    label: 'Tài khoản Telegram đã bị đăng xuất hoặc hết phiên',
    hint: 'Vào Quản lý kênh gửi để kết nối lại tài khoản Telegram.',
    action: { label: 'Mở quản lý Telegram', to: '/app/settings/channels#telegram' },
  },
  {
    test: (text) =>
      text.includes('whatsapp_not_connected')
      || text.includes('logged_out')
      || text.includes('bad_mac')
      || text.includes('connection closed'),
    label: 'Tài khoản WhatsApp bị mất kết nối',
    hint: 'Vào Quản lý kênh gửi để quét mã kết nối lại WhatsApp.',
    action: { label: 'Mở quản lý WhatsApp', to: '/app/settings/channels#whatsapp' },
  },
  // ── Email / Gmail / SMTP ───────────────────────────────────────────────────
  {
    test: (text) => text.includes('454 4.7.0') || text.includes('temporary authentication failure'),
    label: 'Máy chủ email tạm thời từ chối đăng nhập',
    hint: 'Hệ thống sẽ tự thử lại; nếu lặp lại nhiều lần hãy kiểm tra kết nối email.',
    action: { label: 'Kiểm tra Email', to: '/app/settings/channels#email' },
  },
  {
    test: (text) =>
      text.includes('534-5.7.9')
      || text.includes('webloginrequired')
      || text.includes('log in with your web browser')
      || text.includes('application-specific password')
      || text.includes('invalid login')
      || text.includes('535')
      || text.includes('username and password not accepted')
      || text.includes('authentication failed'),
    label: 'Gmail hoặc email gửi tin đã bị đăng xuất / sai mật khẩu ứng dụng',
    hint: 'Vào Quản lý kênh gửi để kiểm tra mật khẩu ứng dụng hoặc kết nối lại Gmail.',
    action: { label: 'Kết nối lại Email', to: '/app/settings/channels#email' },
  },
  {
    test: (text) =>
      text.includes('530 5.7.0')
      || text.includes('must issue a starttls')
      || text.includes('econnrefused')
      || text.includes('enotfound'),
    label: 'Không kết nối được tới máy chủ gửi email (SMTP)',
    hint: 'Kiểm tra lại địa chỉ máy chủ SMTP, cổng kết nối và bảo mật SSL/TLS trong Quản lý kênh gửi.',
    action: { label: 'Kiểm tra cấu hình Email', to: '/app/settings/channels#email' },
  },
  {
    test: (text) => text.includes('550 5.7.1') || text.includes('blocked using spamhaus') || text.includes('rejected as spam'),
    label: 'Thư bị máy chủ người nhận từ chối do nghi ngờ spam',
    hint: 'Giảm tốc độ gửi, làm gọn nội dung email và kiểm tra bản ghi SPF/DKIM của tên miền gửi.',
  },
  {
    test: (text) => text.includes('daily user sending quota') || text.includes('550 5.4.5') || text.includes('sending limit'),
    label: 'Tài khoản Gmail/email đã hết hạn mức gửi trong ngày',
    hint: 'Chờ qua ngày mới hoặc giảm số lượng gửi mỗi ngày.',
    action: { label: 'Quản lý kênh Email', to: '/app/settings/channels#email' },
  },
  {
    test: (text) => text.includes('timeout') || text.includes('etimedout') || text.includes('econnreset'),
    label: 'Kết nối tới kênh gửi bị chậm hoặc gián đoạn',
    hint: 'Hệ thống sẽ tự thử lại.',
  },
  {
    test: (text) => text.includes('quota') || text.includes('hạn mức'),
    label: 'Đã chạm hạn mức gửi tin của tài khoản hoặc gói dịch vụ',
    hint: 'Chờ qua kỳ hạn mức mới hoặc nâng cấp gói.',
    action: { label: 'Xem gói dịch vụ', to: '/app/billing' },
  },
];

/**
 * Trả về nhãn tiếng Việt thân thiện và gợi ý xử lý cho lý do lỗi/bỏ qua.
 *
 * @param {string|null|undefined} rawReason
 * @param {string} [fallback]
 * @returns {{ label: string, hint: string|null, action: { label: string, to: string }|null, raw: string, translated: boolean }}
 */
export function formatDeliveryFailureReason(rawReason, fallback = 'Chưa xác định được lý do') {
  const raw = String(rawReason || '').trim();
  if (!raw) {
    return { label: fallback, hint: null, action: null, raw: '', translated: false };
  }
  // Nếu chuỗi đã chứa thông báo ngày tự mở lại (từ backend) thì giữ nguyên để không mất thông tin ngày cụ thể.
  const lower = raw.toLowerCase();
  if (lower.includes('tự mở lại ngày')) {
    return { label: raw, hint: null, action: null, raw, translated: true };
  }
  for (const rule of EXACT_PATTERNS) {
    if (rule.test(lower)) {
      return {
        label: rule.label,
        hint: rule.hint,
        action: rule.action || null,
        raw,
        translated: true,
      };
    }
  }
  return { label: raw, hint: null, action: null, raw, translated: false };
}
