import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import toast from 'react-hot-toast';
import { HiOutlinePaperAirplane, HiOutlineX } from 'react-icons/hi';
import { useAuthStore } from '../../../stores/authStore';
import campaignApiService from '../services/campaignApi.service';

/**
 * Modal "Gửi thử cho tôi" — cho phép người dùng gửi bước tin nhắn đầu tiên của chiến dịch
 * về chính Zalo hoặc Email của mình kèm tên khách hàng mẫu trước khi chạy thật.
 */
export default function CampaignTestSendModal({ open, campaign, onClose }) {
  const user = useAuthStore((s) => s.user);
  const isZalo = String(campaign?.campaignType || '').toLowerCase().includes('zalo');
  const defaultRecipient = isZalo ? (user?.phone || '') : (user?.email || '');

  const [recipient, setRecipient] = useState(defaultRecipient);
  const [sampleName, setSampleName] = useState('Nguyễn Minh Anh');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (open) {
      setRecipient(isZalo ? (user?.phone || '') : (user?.email || ''));
    }
  }, [open, isZalo, user?.phone, user?.email]);

  if (!open || !campaign) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!recipient.trim()) {
      toast.error(isZalo ? 'Vui lòng nhập số điện thoại Zalo nhận tin thử.' : 'Vui lòng nhập địa chỉ Email nhận thư thử.');
      return;
    }
    try {
      setSending(true);
      const res = await campaignApiService.testSendCampaign(campaign.id, {
        recipient: recipient.trim(),
        sampleName: sampleName.trim() || 'Nguyễn Minh Anh',
      });
      toast.success(res.data?.message || `Đã gửi thử thành công tới ${recipient.trim()}`);
      onClose?.();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Không thể gửi tin thử nghiệm lúc này.');
    } finally {
      setSending(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#141413]/45 p-4 backdrop-blur-sm" data-testid="campaign-test-send-modal">
      <div className="absolute inset-0" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="test-send-title"
        className="relative w-full max-w-md overflow-hidden rounded-3xl border border-[#ECE6DC] bg-white shadow-[0_24px_64px_-20px_rgba(20,20,19,0.28)] dark:border-dk-border dark:bg-dk-surface"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#F0EAE0] px-6 py-5 dark:border-dk-border">
          <div>
            <h3 id="test-send-title" className="font-editorial text-lg font-semibold text-[#2C2825] dark:text-dk-text">
              Gửi thử về máy của bạn
            </h3>
            <p className="mt-0.5 text-xs text-[#66625B] dark:text-dk-text2">
              Kiểm tra cách tin nhắn hiển thị thực tế trước khi gửi cho khách hàng.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-2 text-[#78726A] transition-colors hover:bg-[#F4EFE6] hover:text-[#2C2825] dark:hover:bg-dk-raised dark:hover:text-dk-text"
            aria-label="Đóng"
          >
            <HiOutlineX className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 bg-[#FBF8F3]/40 p-6 dark:bg-dk-bg/40">
          <div className="rounded-2xl border border-[#ECE6DC] bg-white px-4 py-3 text-xs text-[#57514A] dark:border-dk-border dark:bg-dk-surface dark:text-dk-text2">
            <span className="font-semibold text-[#2C2825] dark:text-dk-text">Chiến dịch:</span> {campaign.campaignName}
          </div>

          <div>
            <label htmlFor="test-send-recipient" className="block text-xs font-semibold text-[#2C2825] dark:text-dk-text">
              {isZalo ? 'Số điện thoại Zalo nhận tin thử' : 'Địa chỉ Email nhận thư thử'}
            </label>
            <input
              id="test-send-recipient"
              type={isZalo ? 'tel' : 'email'}
              value={recipient}
              onChange={(e) => setRecipient(e.target.value)}
              placeholder={isZalo ? 'VD: 0912345678' : 'VD: ban@congty.vn'}
              className="mt-1.5 w-full rounded-xl border border-[#E5DDD0] bg-white px-3.5 py-2.5 text-sm text-[#2C2825] placeholder:text-[#8A8177] focus:border-[#E85A1B] focus:outline-none focus:ring-2 focus:ring-[#E85A1B]/15 dark:border-dk-border dark:bg-dk-inset dark:text-dk-text dark:placeholder:text-dk-muted"
              required
            />
          </div>

          <div>
            <label htmlFor="test-send-sample-name" className="block text-xs font-semibold text-[#2C2825] dark:text-dk-text">
              Tên khách hàng mẫu (dùng điền vào biến xưng hô)
            </label>
            <input
              id="test-send-sample-name"
              type="text"
              value={sampleName}
              onChange={(e) => setSampleName(e.target.value)}
              placeholder="Nguyễn Minh Anh"
              className="mt-1.5 w-full rounded-xl border border-[#E5DDD0] bg-white px-3.5 py-2.5 text-sm text-[#2C2825] placeholder:text-[#8A8177] focus:border-[#E85A1B] focus:outline-none focus:ring-2 focus:ring-[#E85A1B]/15 dark:border-dk-border dark:bg-dk-inset dark:text-dk-text dark:placeholder:text-dk-muted"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full border border-[#E5DDD0] bg-white px-4 py-2 text-xs font-semibold text-[#57514A] hover:bg-[#F4EFE6] dark:border-dk-border dark:bg-dk-surface dark:text-dk-text2 dark:hover:bg-dk-raised"
            >
              Huỷ
            </button>
            <button
              type="submit"
              disabled={sending}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#E85A1B] px-5 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-[#D14C12] disabled:opacity-60"
            >
              <HiOutlinePaperAirplane className="h-3.5 w-3.5 rotate-45" />
              <span>{sending ? 'Đang gửi thử...' : 'Gửi thử ngay'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
