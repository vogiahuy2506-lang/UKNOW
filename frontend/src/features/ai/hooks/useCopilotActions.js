import { useCallback } from 'react';
import { toast } from 'react-hot-toast';
import { useAuthStore } from '../../../stores/authStore';
import campaignApiService from '../../campaigns/services/campaignApi.service';

/**
 * Hook tập trung các hành động thực thi nhanh từ Copilot Action Cards
 * (gửi thử tin nhắn về máy chủ tài khoản, trích xuất ảnh đính kèm gần nhất cho Landing Page).
 */
export function useCopilotActions() {
  const user = useAuthStore((s) => s.user);

  const handleQuickTestSend = useCallback(
    async ({ channel = 'zalo', message = '', subject = '' }) => {
      const cleanChannel = String(channel || 'zalo').toLowerCase() === 'email' ? 'email' : 'zalo';
      const defaultRecipient = cleanChannel === 'zalo' ? (user?.phone || '') : (user?.email || '');
      const recipient = window.prompt(
        cleanChannel === 'zalo'
          ? 'Nhập số điện thoại Zalo của bạn để nhận tin gửi thử:'
          : 'Nhập địa chỉ Email của bạn để nhận thư gửi thử:',
        defaultRecipient
      );
      if (!recipient || !recipient.trim()) return;
      try {
        const rendered = String(message || '')
          .replace(/\{\{\s*(ten_khach|full_name|name)\s*\}\}/gi, 'Nguyễn Minh Anh')
          .replace(/\{\{\s*(phone|sdt)\s*\}\}/gi, '0912345678');
        await campaignApiService.testSendQuickMessage({
          channel: cleanChannel,
          recipient: recipient.trim(),
          message: rendered,
          subject: subject || '[Gửi thử từ Trợ lý AI]',
        });
        toast.success(`Đã gửi thử thành công tới ${recipient.trim()}!`);
      } catch (err) {
        toast.error(err?.response?.data?.message || 'Không thể gửi tin thử lúc này.');
      }
    },
    [user?.phone, user?.email]
  );

  const extractRecentImageAttachments = useCallback((messages = []) => {
    if (!Array.isArray(messages)) return [];
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const msg = messages[i];
      if (msg?.role === 'user' && Array.isArray(msg.attachments) && msg.attachments.length > 0) {
        return msg.attachments;
      }
    }
    return [];
  }, []);

  return {
    handleQuickTestSend,
    extractRecentImageAttachments,
  };
}

export default useCopilotActions;
