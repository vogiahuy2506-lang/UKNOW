import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import toast from 'react-hot-toast';
import {
  HiOutlineChat,
  HiOutlineClipboardList,
  HiOutlineMail,
  HiOutlinePaperAirplane,
  HiOutlinePhone,
  HiOutlineSparkles,
  HiOutlineX,
} from 'react-icons/hi';
import api from '../../../services/api';
import campaignApiService from '../../campaigns/services/campaignApi.service';

const KIND_BADGE = {
  campaign: { label: 'Chiến dịch', cls: 'bg-[#FFF4EE] text-[#E85A1B] border-[#F5CBB6] dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-800/60' },
  form: { label: 'Biểu mẫu', cls: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800/60' },
  inbox: { label: 'Hộp thư', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60' },
};

/**
 * Ngăn kéo Hồ sơ Khách hàng 360° (Warm Editorial):
 * - Dòng thời gian tổng hợp (Chiến dịch · Biểu mẫu · Hộp thư)
 * - Gửi tin Zalo / Email nhanh 1 chạm ngay trong drawer
 * - Nhờ Trợ lý AI gợi ý cách chăm sóc riêng cho khách này
 */
export default function Customer360Drawer({ open, customer, onClose }) {
  const [loading, setLoading] = useState(false);
  const [timeline, setTimeline] = useState(null);
  const [quickChannel, setQuickChannel] = useState('zalo');
  const [quickMessage, setQuickMessage] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!open || !customer?.id) return undefined;
    let active = true;
    setLoading(true);
    setTimeline(null);
    setQuickChannel(customer.phone ? 'zalo' : 'email');
    setQuickMessage('');
    api
      .get(`/customers/${customer.id}/timeline`)
      .then((res) => {
        if (active) setTimeline(res.data?.data || null);
      })
      .catch(() => {
        if (active) setTimeline(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, customer?.id, customer?.phone]);

  if (!open || !customer) return null;

  const displayName = customer.fullName || customer.full_name || customer.email || customer.phone || 'Khách hàng';
  const phone = customer.phone || timeline?.customer?.phone || '';
  const email = customer.email || timeline?.customer?.email || '';
  const tags = timeline?.tags || customer.tags || [];
  const events = timeline?.events || [];

  const handleQuickSend = async (e) => {
    e.preventDefault();
    const recipient = quickChannel === 'zalo' ? phone : email;
    if (!recipient) {
      toast.error(quickChannel === 'zalo' ? 'Khách hàng này chưa có số điện thoại.' : 'Khách hàng này chưa có địa chỉ email.');
      return;
    }
    if (!quickMessage.trim()) {
      toast.error('Vui lòng nhập nội dung tin nhắn.');
      return;
    }
    try {
      setSending(true);
      await campaignApiService.testSendQuickMessage({
        channel: quickChannel,
        recipient,
        message: quickMessage.trim(),
        subject: `Tin nhắn gửi tới ${displayName}`,
      });
      toast.success(`Đã gửi tin ${quickChannel === 'zalo' ? 'Zalo' : 'Email'} tới ${displayName}!`);
      setQuickMessage('');
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Không thể gửi tin lúc này.');
    } finally {
      setSending(false);
    }
  };

  const handleAskAiCare = () => {
    onClose?.();
    const prompt = `Gợi ý giúp mình 1 tin nhắn Zalo ngắn gọn, tự nhiên để chăm sóc khách hàng "${displayName}"${phone ? ` (SĐT: ${phone})` : ''}${tags.length > 0 ? `, đang có thẻ: ${tags.map((t) => t.name).join(', ')}` : ''}.`;
    window.location.assign(`/assistant?prompt=${encodeURIComponent(prompt)}`);
  };

  return createPortal(
    <div className="fixed inset-0 z-50 flex justify-end bg-[#141413]/40 backdrop-blur-sm" data-testid="customer-360-drawer">
      <div className="absolute inset-0" onClick={onClose} aria-hidden="true" />
      <aside className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-[#ECE6DC] bg-white shadow-2xl dark:border-dk-border dark:bg-dk-surface">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#F0EAE0] bg-[#FBF8F3] px-5 py-4 dark:border-dk-border dark:bg-dk-raised">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#E85A1B]">Hồ sơ khách hàng 360°</p>
            <h3 className="mt-0.5 truncate text-lg font-bold text-[#2C2825] dark:text-dk-text">{displayName}</h3>
            <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-[#66625B] dark:text-dk-text2">
              {phone && (
                <span className="inline-flex items-center gap-1">
                  <HiOutlinePhone className="h-3.5 w-3.5" /> {phone}
                </span>
              )}
              {email && (
                <span className="inline-flex items-center gap-1 truncate">
                  <HiOutlineMail className="h-3.5 w-3.5" /> {email}
                </span>
              )}
            </div>
            {tags.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {tags.map((tag) => (
                  <span
                    key={tag.id || tag.name}
                    className="rounded-full border border-[#F5CBB6] bg-[#FFF4EE] px-2.5 py-0.5 text-[10px] font-semibold text-[#E85A1B] dark:border-orange-800/60 dark:bg-orange-950/30 dark:text-orange-300"
                  >
                    {tag.name}
                  </span>
                ))}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-[#78726A] hover:bg-[#ECE6DC] hover:text-[#2C2825] dark:hover:bg-dk-surface"
            aria-label="Đóng"
          >
            <HiOutlineX className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* 1-tap AI Care CTA */}
          <button
            type="button"
            onClick={handleAskAiCare}
            className="flex w-full items-center justify-center gap-2 rounded-full border border-[#F5CBB6] bg-[#FFF4EE] px-4 py-2 text-xs font-semibold text-[#E85A1B] transition-colors hover:bg-[#FFE9DC] dark:border-orange-800/60 dark:bg-orange-950/30 dark:text-orange-300"
          >
            <HiOutlineSparkles className="h-4 w-4" />
            <span>Nhờ Trợ lý AI gợi ý tin chăm sóc khách này</span>
          </button>

          {/* Quick 1-tap message composer */}
          <form onSubmit={handleQuickSend} className="rounded-2xl border border-[#ECE6DC] bg-[#FBF8F3]/70 p-3.5 space-y-2.5 dark:border-dk-border dark:bg-dk-inset/60">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#2C2825] dark:text-dk-text">Nhắn nhanh 1 chạm</span>
              <div className="inline-flex rounded-full border border-[#E5DDD0] bg-white p-0.5 text-[11px] dark:border-dk-border dark:bg-dk-surface">
                <button
                  type="button"
                  onClick={() => setQuickChannel('zalo')}
                  className={`rounded-full px-2.5 py-0.5 font-semibold transition-colors ${quickChannel === 'zalo' ? 'bg-[#E85A1B] text-white' : 'text-[#66625B] dark:text-dk-text2'}`}
                >
                  Zalo
                </button>
                <button
                  type="button"
                  onClick={() => setQuickChannel('email')}
                  className={`rounded-full px-2.5 py-0.5 font-semibold transition-colors ${quickChannel === 'email' ? 'bg-[#E85A1B] text-white' : 'text-[#66625B] dark:text-dk-text2'}`}
                >
                  Email
                </button>
              </div>
            </div>
            <textarea
              rows={2}
              value={quickMessage}
              onChange={(e) => setQuickMessage(e.target.value)}
              placeholder={`Nhập tin nhắn ${quickChannel === 'zalo' ? 'Zalo' : 'Email'} gửi tới ${displayName}...`}
              className="w-full resize-none rounded-xl border border-[#E5DDD0] bg-white px-3 py-2 text-xs text-[#2C2825] focus:border-[#E85A1B] focus:outline-none dark:border-dk-border dark:bg-dk-surface dark:text-dk-text"
            />
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={sending || !quickMessage.trim()}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#E85A1B] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#D14C12] disabled:opacity-50"
              >
                <HiOutlinePaperAirplane className="h-3.5 w-3.5 rotate-45" />
                <span>{sending ? 'Đang gửi...' : 'Gửi ngay'}</span>
              </button>
            </div>
          </form>

          {/* 360° Timeline */}
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-[#78726A] dark:text-dk-text2 mb-3">
              Lịch sử tương tác ({events.length})
            </p>
            {loading ? (
              <div className="flex items-center justify-center py-8">
                <div className="h-6 w-6 animate-spin rounded-full border-2 border-[#E85A1B] border-t-transparent" />
              </div>
            ) : events.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#E5DDD0] p-6 text-center text-xs text-[#8A8177] dark:border-dk-border dark:text-dk-muted">
                <HiOutlineClipboardList className="mx-auto mb-2 h-6 w-6 opacity-60" />
                Chưa có lịch sử tương tác nào với khách hàng này.
              </div>
            ) : (
              <ol className="space-y-2.5">
                {events.map((ev) => {
                  const badge = KIND_BADGE[ev.kind] || KIND_BADGE.campaign;
                  return (
                    <li key={ev.id} className="rounded-2xl border border-[#ECE6DC] bg-white p-3 dark:border-dk-border dark:bg-dk-raised">
                      <div className="flex items-center justify-between gap-2">
                        <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badge.cls}`}>
                          <HiOutlineChat className="h-3 w-3" />
                          {badge.label}
                        </span>
                        {ev.at && (
                          <span className="text-[10px] text-[#8A8177] dark:text-dk-muted tabular-nums">
                            {new Date(ev.at).toLocaleString('vi-VN')}
                          </span>
                        )}
                      </div>
                      <p className="mt-1.5 text-xs font-semibold text-[#2C2825] dark:text-dk-text">{ev.title}</p>
                      {ev.detail && <p className="mt-0.5 text-[11px] text-[#66625B] dark:text-dk-text2">{ev.detail}</p>}
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
        </div>
      </aside>
    </div>,
    document.body
  );
}
