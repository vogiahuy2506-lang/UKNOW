import { useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import {
  HiOutlineCheckCircle,
  HiOutlineExclamationCircle,
  HiOutlinePencilAlt,
  HiOutlinePaperAirplane,
  HiOutlineBookmark,
  HiOutlineExternalLink,
  HiOutlineClock,
  HiOutlineUserGroup,
  HiOutlineSparkles,
  HiOutlineClipboardCopy,
  HiOutlineGlobeAlt,
} from 'react-icons/hi';
import { updateLandingPageAdmin } from '../../landing-pages/services/landingPagesAdminApi.service';

const CHANNEL_LABEL = {
  zalo: 'Zalo cá nhân',
  zalo_group: 'Nhóm Zalo',
  email: 'Email',
};

const ROUTE_ALIASES = {
  '/templates': '/settings/templates',
  '/channels': '/settings/channels',
  '/inbox': '/settings/inbox',
};

function resolveWorkspaceLink(raw, fallback) {
  const path = String(raw || fallback || '').trim();
  const legacyLpMatch = path.match(/^\/settings\/landing-pages\/(\d+)\/edit$/);
  if (legacyLpMatch) return `/landing/${legacyLpMatch[1]}`;
  if (path.startsWith('/app/forms')) return path.slice(4);
  return ROUTE_ALIASES[path] || path;
}

/**
 * Thẻ kết quả / xác nhận hành động hiển thị ngay trong luồng chat Copilot.
 * Thiết kế Warm Editorial thân thiện người low-tech: đọc 3 dòng là hiểu, bấm 1 nút là xong.
 */
export default function CopilotActionCard({
  card,
  onOpenCanvas,
  onSaveDraft,
  onRunNow,
  onSchedule,
  onTriggerLanding,
  onQuickTestSend,
  onQuickPrompt,
  busyAction = null,
}) {
  const [expanded, setExpanded] = useState(false);
  const [activeLandingPageIdx, setActiveLandingPageIdx] = useState(0);
  const [landingPublished, setLandingPublished] = useState(Boolean(card?.isPublished));
  const [publishingLanding, setPublishingLanding] = useState(false);
  const [showSchedulePicker, setShowSchedulePicker] = useState(false);
  const [scheduleDateTime, setScheduleDateTime] = useState(() => {
    const d = new Date(Date.now() + 24 * 60 * 60 * 1000);
    d.setHours(9, 0, 0, 0);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T09:00`;
  });

  if (!card || typeof card !== 'object') return null;

  if (card.kind === 'template_saved') {
    return (
      <div className="mt-3 rounded-2xl border border-[#DCE8DD] dark:border-dk-border bg-[#F4FAF5] dark:bg-dk-raised p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <HiOutlineCheckCircle className="w-5 h-5 text-[#1F7A4D] dark:text-emerald-400 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#2C2825] dark:text-dk-text">
                Đã lưu mẫu tin vào Thư viện nội dung
              </p>
              <p className="text-xs text-[#6B655D] dark:text-dk-muted mt-0.5">
                {card.name} · {CHANNEL_LABEL[card.channel] || card.channel}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {card.body && onQuickTestSend && (
              <button
                type="button"
                onClick={() => onQuickTestSend({ channel: card.channel, message: card.body, subject: card.subject })}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-semibold border border-[#F5CBB6] bg-[#FFF4EE] text-[#E85A1B] hover:bg-[#FFE9DC] dark:border-orange-800/60 dark:bg-orange-950/30 dark:text-orange-300 transition-colors"
              >
                <HiOutlinePaperAirplane className="w-3.5 h-3.5 rotate-45" />
                <span>Gửi thử</span>
              </button>
            )}
            {card.name && onQuickPrompt && (
              <button
                type="button"
                onClick={() => onQuickPrompt(`Dựng giúp mình 1 chiến dịch ${card.channel === 'email' ? 'Email' : 'Zalo'} sử dụng mẫu tin "${card.name}" vừa lưu nhé.`)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-medium border border-[#D4DFD5] dark:border-dk-border bg-white dark:bg-dk-inset text-[#2C2825] dark:text-dk-text hover:border-[#E85A1B]/50 hover:text-[#E85A1B] transition-colors"
              >
                <HiOutlineSparkles className="w-3.5 h-3.5 text-[#E85A1B]" />
                <span>Tạo chiến dịch</span>
              </button>
            )}
            {card.body && (
              <button
                type="button"
                onClick={() => {
                  navigator?.clipboard?.writeText?.(card.body).then(
                    () => toast.success('Đã sao chép nội dung mẫu tin'),
                    () => toast.error('Không thể sao chép lúc này')
                  );
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-medium border border-[#D4DFD5] dark:border-dk-border bg-white dark:bg-dk-inset text-[#2C2825] dark:text-dk-text hover:border-[#E85A1B]/50 hover:text-[#E85A1B] transition-colors"
              >
                <HiOutlineClipboardCopy className="w-3.5 h-3.5" />
                <span>Sao chép</span>
              </button>
            )}
            <Link
              to={resolveWorkspaceLink(card.link, '/settings/templates')}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium border border-[#D4DFD5] dark:border-dk-border bg-white dark:bg-dk-inset text-[#2C2825] dark:text-dk-text hover:border-[#E85A1B]/50 hover:text-[#E85A1B] transition-colors"
            >
              <span>Mở Thư viện</span>
              <HiOutlineExternalLink className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
        {card.body && (
          <div className="mt-2.5 rounded-xl bg-white/90 dark:bg-dk-inset border border-[#E5ECE6] dark:border-dk-border px-3 py-2 text-xs text-[#3F3A35] dark:text-dk-text whitespace-pre-line line-clamp-4">
            {card.subject ? `Tiêu đề: ${card.subject}\n\n` : ''}
            {card.body}
          </div>
        )}
      </div>
    );
  }

  if (card.kind === 'memory_saved') {
    return (
      <div className="mt-2.5 inline-flex items-center gap-2 rounded-full border border-[#ECE6DC] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-raised px-3.5 py-1.5 text-xs text-[#5C554C] dark:text-dk-muted">
        <HiOutlineSparkles className="w-3.5 h-3.5 text-[#E85A1B] shrink-0" />
        <span>Đã ghi nhớ: <strong className="text-[#2C2825] dark:text-dk-text font-medium">{card.fact}</strong></span>
      </div>
    );
  }

  if (card.kind === 'profile_updated') {
    return (
      <div className="mt-3 rounded-2xl border border-[#DCE8DD] dark:border-dk-border bg-[#F4FAF5] dark:bg-dk-raised p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <HiOutlineCheckCircle className="w-5 h-5 text-[#1F7A4D] dark:text-emerald-400 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#2C2825] dark:text-dk-text">
                Đã cập nhật Hồ sơ doanh nghiệp: {card.companyName}
              </p>
              <p className="text-xs text-[#6B655D] dark:text-dk-muted mt-0.5">
                {[card.industry, card.tone].filter(Boolean).join(' · ') || 'Trợ lý AI sẽ dùng thông tin này cho mọi tin nhắn và trang bán hàng.'}
              </p>
            </div>
          </div>
          <Link
            to={resolveWorkspaceLink(card.link, '/settings/ai-profile')}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium border border-[#D4DFD5] dark:border-dk-border bg-white dark:bg-dk-inset text-[#2C2825] dark:text-dk-text hover:border-[#E85A1B]/50 hover:text-[#E85A1B] transition-colors shrink-0"
          >
            <span>Xem hồ sơ</span>
            <HiOutlineExternalLink className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>
    );
  }

  if (card.kind === 'landing_v2_created') {
    const pages = Array.isArray(card.pages) && card.pages.length > 0 ? card.pages : [];
    const safeIdx = Math.min(activeLandingPageIdx, Math.max(0, pages.length - 1));
    const currentPage = pages[safeIdx] || null;
    const studioHref = resolveWorkspaceLink(card.studioLink, `/landing/${card.landingPageId || ''}`);
    const publicHref = card.publicUrl
      ? `${window.location.origin}${card.publicUrl}`
      : null;

    const handlePublishNow = async () => {
      if (!card.landingPageId || publishingLanding) return;
      setPublishingLanding(true);
      try {
        await updateLandingPageAdmin(card.landingPageId, { isPublished: true });
        setLandingPublished(true);
        toast.success('Đã xuất bản Website thành công!');
      } catch (err) {
        toast.error(err?.response?.data?.message || 'Không thể xuất bản lúc này');
      } finally {
        setPublishingLanding(false);
      }
    };

    return (
      <div className="mt-3 rounded-2xl border border-[#DCE8DD] dark:border-dk-border bg-white dark:bg-dk-raised shadow-sm overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3.5 bg-[#F4FAF5] dark:bg-dk-surface border-b border-[#E5ECE6] dark:border-dk-border flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <HiOutlineCheckCircle className="w-5 h-5 text-[#1F7A4D] dark:text-emerald-400 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <p className="text-sm font-semibold text-[#2C2825] dark:text-dk-text truncate">
                  Đã tạo Website: {card.title}
                </p>
                {card.industryLabel && (
                  <span className="inline-flex items-center rounded-full bg-[#FFF4EE] border border-[#F5CBB6] px-2 py-0.5 text-[10px] font-semibold text-[#E85A1B] dark:bg-orange-950/40 dark:border-orange-800/60 dark:text-orange-300">
                    {card.industryLabel}
                  </span>
                )}
                <span className="inline-flex items-center rounded-full bg-white dark:bg-dk-raised border border-[#E5DDD0] dark:border-dk-border px-2 py-0.5 text-[10px] font-medium text-[#6B655D] dark:text-dk-text2">
                  {pages.length || 1} trang
                </span>
              </div>
              <p className="text-xs text-[#6B655D] dark:text-dk-muted mt-0.5">
                Đồng bộ hoàn toàn với Landing Studio — bấm để chỉnh chữ, đổi ảnh, gắn tên miền riêng hoặc xuất bản ngay.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <Link
              to={studioHref}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold bg-[#E85A1B] text-white hover:bg-[#D14D13] transition-colors"
            >
              <HiOutlinePencilAlt className="w-3.5 h-3.5" />
              <span>Mở trong Landing Studio</span>
            </Link>

            {!landingPublished ? (
              <button
                type="button"
                disabled={publishingLanding}
                onClick={handlePublishNow}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border border-[#E5DDD0] dark:border-dk-border bg-white dark:bg-dk-inset text-[#2C2825] dark:text-dk-text hover:border-[#E85A1B]/50 hover:text-[#E85A1B] disabled:opacity-50 transition-colors"
              >
                <HiOutlineGlobeAlt className="w-3.5 h-3.5 text-[#E85A1B]" />
                <span>{publishingLanding ? 'Đang xuất bản…' : 'Xuất bản ngay'}</span>
              </button>
            ) : (
              <>
                {publicHref && (
                  <a
                    href={publicHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold border border-[#D4DFD5] dark:border-dk-border bg-white dark:bg-dk-inset text-[#1F7A4D] dark:text-emerald-400 hover:bg-[#F4FAF5] transition-colors"
                  >
                    <HiOutlineExternalLink className="w-3.5 h-3.5" />
                    <span>Xem trang trực tiếp</span>
                  </a>
                )}
                {publicHref && (
                  <button
                    type="button"
                    onClick={() => {
                      navigator?.clipboard?.writeText?.(publicHref).then(
                        () => toast.success('Đã sao chép đường dẫn website'),
                        () => toast.error('Không thể sao chép link')
                      );
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-medium border border-[#E5DDD0] dark:border-dk-border bg-white dark:bg-dk-inset text-[#2C2825] dark:text-dk-text hover:border-[#E85A1B]/50 hover:text-[#E85A1B] transition-colors"
                  >
                    <HiOutlineClipboardCopy className="w-3.5 h-3.5" />
                    <span>Chép link</span>
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {/* Multi-page switcher pills */}
        {pages.length > 1 && (
          <div className="px-4 py-2 bg-[#FAF7F2] dark:bg-dk-surface/60 border-b border-[#ECE6DC] dark:border-dk-border flex flex-wrap items-center gap-1.5">
            {pages.map((p, i) => (
              <button
                key={p.path || `page-${i}`}
                type="button"
                onClick={() => setActiveLandingPageIdx(i)}
                className={`px-2.5 py-1 rounded-full text-xs font-medium transition-colors ${
                  i === safeIdx
                    ? 'bg-[#FFF4EE] text-[#E85A1B] border border-[#F5CBB6] dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-800/60'
                    : 'bg-white dark:bg-dk-raised text-[#6B655D] dark:text-dk-text2 border border-[#ECE6DC] dark:border-dk-border hover:text-[#2C2825]'
                }`}
              >
                {p.title || (p.path ? `/${p.path}` : 'Trang chủ')}
              </button>
            ))}
          </div>
        )}

        {/* Sandboxed Live Preview */}
        {currentPage?.htmlContent && (
          <div className="relative bg-[#FBF8F3] dark:bg-dk-bg">
            <iframe
              title={`Xem trước ${currentPage.title || card.title}`}
              srcDoc={currentPage.htmlContent}
              sandbox="allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox"
              className={`w-full border-0 transition-all ${expanded ? 'h-[560px]' : 'h-[340px]'}`}
            />
            <div className="px-4 py-2 bg-[#FAF7F2] dark:bg-dk-surface border-t border-[#ECE6DC] dark:border-dk-border flex items-center justify-between text-xs text-[#7D756D] dark:text-dk-text2">
              <span className="truncate font-mono text-[11px]">
                {card.slug ? `/lp/${card.slug}${currentPage.path ? `/${currentPage.path}` : ''}` : ''}
              </span>
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                className="font-semibold text-[#E85A1B] hover:underline shrink-0"
              >
                {expanded ? 'Thu gọn khung xem trước' : 'Mở rộng khung xem trước'}
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (card.kind === 'landing_trigger') {
    const isBuilding = busyAction === `landing:${card.title}`;
    return (
      <div className="mt-3 rounded-2xl border border-[#E7DFD3] dark:border-dk-border bg-white dark:bg-dk-raised p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[#2C2825] dark:text-dk-text">
              Dựng trang bán hàng: {card.title}
            </p>
            <p className="text-xs text-[#6B655D] dark:text-dk-muted mt-0.5">
              Bấm nút bên cạnh để AI thiết kế bản xem trước hoàn chỉnh kèm form nhận thông tin khách.
            </p>
          </div>
          {onTriggerLanding && (
            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={() => onTriggerLanding(card)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold bg-[#E85A1B] text-white hover:bg-[#D14D13] disabled:opacity-50 transition-colors shrink-0"
            >
              <HiOutlineSparkles className="w-3.5 h-3.5" />
              <span>{isBuilding ? 'Đang dựng trang…' : 'Dựng trang ngay'}</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  if (card.kind === 'form_created') {
    const shareUrl = card.publicUrl
      ? `${window.location.origin}${card.publicUrl}`
      : null;
    return (
      <div className="mt-3 rounded-2xl border border-[#DCE8DD] dark:border-dk-border bg-[#F4FAF5] dark:bg-dk-raised p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <HiOutlineCheckCircle className="w-5 h-5 text-[#1F7A4D] dark:text-emerald-400 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#2C2825] dark:text-dk-text">
                Đã tạo biểu mẫu: {card.title}
              </p>
              <p className="text-xs text-[#6B655D] dark:text-dk-muted mt-0.5">
                {card.fieldCount || 3} trường thông tin · Đã sẵn sàng nhận khách đăng ký
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {shareUrl && (
              <button
                type="button"
                onClick={() => {
                  navigator?.clipboard?.writeText?.(shareUrl).then(
                    () => toast.success('Đã sao chép link biểu mẫu gửi khách'),
                    () => toast.error('Không thể sao chép link')
                  );
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold bg-[#E85A1B] text-white hover:bg-[#D14D13] transition-colors"
              >
                <HiOutlineClipboardCopy className="w-3.5 h-3.5" />
                <span>Chép link gửi khách</span>
              </button>
            )}
            <Link
              to={resolveWorkspaceLink(card.editLink, '/forms')}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium border border-[#D4DFD5] dark:border-dk-border bg-white dark:bg-dk-inset text-[#2C2825] dark:text-dk-text hover:border-[#E85A1B]/50 hover:text-[#E85A1B] transition-colors"
            >
              <span>Mở trong Form Studio</span>
              <HiOutlineExternalLink className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (card.kind === 'customer_saved') {
    return (
      <div className="mt-3 rounded-2xl border border-[#DCE8DD] dark:border-dk-border bg-[#F4FAF5] dark:bg-dk-raised p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <HiOutlineCheckCircle className="w-5 h-5 text-[#1F7A4D] dark:text-emerald-400 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#2C2825] dark:text-dk-text flex flex-wrap items-center gap-1.5">
                <span>{card.updatedExisting ? 'Đã cập nhật khách hàng' : 'Đã thêm khách hàng'}: {card.fullName}</span>
                {card.tagName && (
                  <span className="inline-flex items-center rounded-full bg-[#FFF4EE] border border-[#F5CBB6] px-2 py-0.5 text-[10px] font-bold text-[#E85A1B] dark:bg-orange-950/40 dark:border-orange-800/60 dark:text-orange-300">
                    Thẻ: {card.tagName}
                  </span>
                )}
              </p>
              <p className="text-xs text-[#6B655D] dark:text-dk-muted mt-0.5">
                {[card.phone, card.email, card.notes].filter(Boolean).join(' · ') || 'Đã lưu vào danh bạ khách hàng'}
              </p>
            </div>
          </div>
          <Link
            to={resolveWorkspaceLink(card.link, '/customers')}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium border border-[#D4DFD5] dark:border-dk-border bg-white dark:bg-dk-inset text-[#2C2825] dark:text-dk-text hover:border-[#E85A1B]/50 hover:text-[#E85A1B] transition-colors shrink-0"
          >
            <span>Mở danh bạ</span>
            <HiOutlineExternalLink className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>
    );
  }

  if (card.kind === 'test_message_sent') {
    return (
      <div className="mt-3 rounded-2xl border border-[#DCE8DD] dark:border-dk-border bg-[#F4FAF5] dark:bg-dk-raised p-4">
        <div className="flex items-start gap-2.5">
          <HiOutlineCheckCircle className="w-5 h-5 text-[#1F7A4D] dark:text-emerald-400 shrink-0 mt-0.5" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-[#2C2825] dark:text-dk-text">
              Đã gửi thử thành công tới {card.recipient} ({CHANNEL_LABEL[card.channel] || card.channel})
            </p>
            {card.preview && (
              <p className="mt-1.5 rounded-xl bg-white/90 dark:bg-dk-inset border border-[#E5ECE6] dark:border-dk-border px-3 py-2 text-xs text-[#3F3A35] dark:text-dk-text whitespace-pre-line">
                {card.preview}
              </p>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (card.kind === 'daily_briefing_card') {
    return (
      <div className="mt-3 rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-raised p-4">
        <p className="text-xs font-bold uppercase tracking-wide text-[#78726A] dark:text-dk-text2">
          Tổng quan nhanh hôm nay
        </p>
        <div className="mt-2.5 grid grid-cols-2 sm:grid-cols-4 gap-2">
          <Link to="/customers" className="rounded-xl border border-[#ECE6DC] bg-white p-2.5 hover:border-[#F5CBB6] transition-colors dark:border-dk-border dark:bg-dk-surface">
            <span className="text-[10px] text-[#78726A] dark:text-dk-muted block">Khách mới hôm nay</span>
            <span className="text-base font-bold tabular-nums text-[#2C2825] dark:text-dk-text">{card.newCustomersToday ?? 0}</span>
          </Link>
          <Link to="/settings/inbox" className="rounded-xl border border-[#ECE6DC] bg-white p-2.5 hover:border-[#F5CBB6] transition-colors dark:border-dk-border dark:bg-dk-surface">
            <span className="text-[10px] text-[#78726A] dark:text-dk-muted block">Liên hệ chờ xử lý</span>
            <span className="text-base font-bold tabular-nums text-[#E85A1B] dark:text-orange-400">{card.unhandledContacts ?? 0}</span>
          </Link>
          <Link to="/campaigns" className="rounded-xl border border-[#ECE6DC] bg-white p-2.5 hover:border-[#F5CBB6] transition-colors dark:border-dk-border dark:bg-dk-surface">
            <span className="text-[10px] text-[#78726A] dark:text-dk-muted block">Chiến dịch đang bật</span>
            <span className="text-base font-bold tabular-nums text-emerald-700 dark:text-emerald-400">{card.activeCampaigns ?? 0}</span>
          </Link>
          <Link to="/landing" className="rounded-xl border border-[#ECE6DC] bg-white p-2.5 hover:border-[#F5CBB6] transition-colors dark:border-dk-border dark:bg-dk-surface">
            <span className="text-[10px] text-[#78726A] dark:text-dk-muted block">Trang bán hàng</span>
            <span className="text-base font-bold tabular-nums text-[#2C2825] dark:text-dk-text">{card.publishedLandingPages ?? 0}/{card.totalLandingPages ?? 0}</span>
          </Link>
        </div>
      </div>
    );
  }

  if (card.kind === 'landing_cro_audit') {
    const score = Number(card.score) || 0;
    return (
      <div className="mt-3 rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-raised p-4 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-sm font-semibold text-[#2C2825] dark:text-dk-text">
              Điểm tối ưu trang: {card.title}
            </p>
            <p className="text-xs text-[#6B655D] dark:text-dk-muted mt-0.5">
              Đạt <strong className="text-[#E85A1B]">{score}/100 điểm</strong> chuyển đổi
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {card.editLink && (
              <Link
                to={resolveWorkspaceLink(card.editLink, '/landing')}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium border border-[#E5DDD0] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-inset text-[#2C2825] dark:text-dk-text hover:border-[#E85A1B] hover:text-[#E85A1B] transition-colors"
              >
                <span>Mở trang</span>
                <HiOutlineExternalLink className="w-3.5 h-3.5" />
              </Link>
            )}
          </div>
        </div>
        {Array.isArray(card.improvements) && card.improvements.length > 0 && (
          <ul className="space-y-1 text-xs text-[#57514A] dark:text-dk-text2 list-disc pl-4">
            {card.improvements.map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  if (card.kind === 'campaign_status_updated') {
    const isPaused = card.status === 'paused';
    return (
      <div className="mt-3 rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-raised p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <HiOutlineCheckCircle className={`w-5 h-5 shrink-0 mt-0.5 ${isPaused ? 'text-[#E85A1B]' : 'text-[#1F7A4D] dark:text-emerald-400'}`} />
            <div>
              <p className="text-sm font-semibold text-[#2C2825] dark:text-dk-text">
                {isPaused ? 'Đã tạm dừng' : 'Đã bật lại'}: {card.campaignName}
              </p>
              <p className="text-xs text-[#6B655D] dark:text-dk-muted mt-0.5">
                {isPaused ? 'Chuỗi gửi tin sẽ không gửi thêm tin mới cho tới khi bạn bật lại.' : 'Chuỗi gửi tin đã sẵn sàng hoạt động trở lại.'}
              </p>
            </div>
          </div>
          {card.link && (
            <Link
              to={resolveWorkspaceLink(card.link, '/campaigns')}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium border border-[#E5DDD0] dark:border-dk-border text-[#2C2825] dark:text-dk-text hover:border-[#E85A1B] hover:text-[#E85A1B] transition-colors shrink-0"
            >
              <span>Xem chi tiết</span>
              <HiOutlineExternalLink className="w-3.5 h-3.5" />
            </Link>
          )}
        </div>
      </div>
    );
  }

  if (card.kind === 'campaign_run_report') {
    const ok = Number(card.failedCount || 0) === 0;
    return (
      <div className="mt-3 rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-raised p-4 shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            {ok ? (
              <HiOutlineCheckCircle className="w-5 h-5 text-[#1F7A4D] dark:text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <HiOutlineExclamationCircle className="w-5 h-5 text-[#E85A1B] shrink-0 mt-0.5" />
            )}
            <div>
              <p className="text-sm font-semibold text-[#2C2825] dark:text-dk-text">
                {card.title || `Báo cáo gửi tin: ${card.campaignName || 'Chuỗi tin nhắn'}`}
              </p>
              <p className="text-xs text-[#6B655D] dark:text-dk-muted mt-1">
                Đã gửi thành công <strong className="text-[#2C2825] dark:text-dk-text">{card.sentCount ?? 0}</strong> tin
                {Number(card.failedCount || 0) > 0 ? ` · ${card.failedCount} tin chưa gửi được` : ' · Không có lỗi'}.
              </p>
            </div>
          </div>
          {card.campaignId && (
            <Link
              to={`/campaigns/${card.campaignId}`}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium border border-[#E5DDD0] dark:border-dk-border text-[#2C2825] dark:text-dk-text hover:border-[#E85A1B] hover:text-[#E85A1B] transition-colors shrink-0"
            >
              <span>Xem chi tiết</span>
              <HiOutlineExternalLink className="w-3.5 h-3.5" />
            </Link>
          )}
        </div>
      </div>
    );
  }

  if (card.kind === 'scenario_draft' && card.scenario) {
    const scn = card.scenario;
    const steps = Array.isArray(scn.steps) ? scn.steps : [];
    const missing = Array.isArray(scn.missingItems) ? scn.missingItems : [];
    const isSaving = busyAction === `save:${scn.id}`;
    const isRunning = busyAction === `run:${scn.id}`;

    return (
      <div className="mt-3 rounded-2xl border border-[#E7DFD3] dark:border-dk-border bg-white dark:bg-dk-raised p-4 shadow-[0_2px_10px_rgba(44,40,37,0.04)]">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF3EB] dark:bg-dk-inset px-2.5 py-0.5 text-[11px] font-medium text-[#C84A12] dark:text-orange-300">
              {CHANNEL_LABEL[scn.channel] || scn.channel} · {steps.length} bước
            </span>
            <h4 className="text-[15px] font-semibold text-[#2C2825] dark:text-dk-text mt-1.5">
              {scn.campaignName}
            </h4>
          </div>
          {onOpenCanvas && (
            <button
              type="button"
              onClick={() => onOpenCanvas(scn)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border border-[#E5DDD0] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-inset text-[#2C2825] dark:text-dk-text hover:border-[#E85A1B]/60 hover:text-[#E85A1B] transition-colors"
            >
              <HiOutlinePencilAlt className="w-3.5 h-3.5" />
              <span>Xem &amp; Sửa chi tiết</span>
            </button>
          )}
        </div>

        {/* Tóm tắt 3 dòng dễ hiểu cho người low-tech */}
        <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
          <div className="rounded-xl bg-[#FBF8F3] dark:bg-dk-inset border border-[#EFE9DF] dark:border-dk-border px-3 py-2">
            <span className="text-[#8A847A] dark:text-dk-muted block">Gửi từ</span>
            <span className="font-medium text-[#2C2825] dark:text-dk-text mt-0.5 block truncate">
              {scn.senderAccount?.name || 'Chưa kết nối kênh'}
            </span>
          </div>
          <div className="rounded-xl bg-[#FBF8F3] dark:bg-dk-inset border border-[#EFE9DF] dark:border-dk-border px-3 py-2">
            <span className="text-[#8A847A] dark:text-dk-muted flex items-center gap-1">
              <HiOutlineUserGroup className="w-3.5 h-3.5" /> Gửi cho ai
            </span>
            <span className="font-medium text-[#2C2825] dark:text-dk-text mt-0.5 block truncate">
              {scn.audienceLabel || 'Khách hàng đã lưu'}
            </span>
          </div>
          <div className="rounded-xl bg-[#FBF8F3] dark:bg-dk-inset border border-[#EFE9DF] dark:border-dk-border px-3 py-2">
            <span className="text-[#8A847A] dark:text-dk-muted flex items-center gap-1">
              <HiOutlineClock className="w-3.5 h-3.5" /> Lịch gửi
            </span>
            <span className="font-medium text-[#2C2825] dark:text-dk-text mt-0.5 block truncate">
              {steps.length > 1 ? `Chuỗi ${steps.length} tin nhắn` : `Gửi 1 lần · ${steps[0]?.timeOfDay || '09:00'}`}
            </span>
          </div>
        </div>

        {/* Xem nhanh nội dung các bước */}
        <div className="mt-3 space-y-2">
          {(expanded ? steps : steps.slice(0, 2)).map((step, idx) => (
            <div
              key={`${scn.id}-s-${idx}`}
              className="rounded-xl border border-[#EFE9DF] dark:border-dk-border bg-[#FCFBF8] dark:bg-dk-inset/60 px-3 py-2"
            >
              <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-[#8A847A] dark:text-dk-muted">
                <span>Ngày {step.dayOffset} · {step.timeOfDay || '09:00'}</span>
                <span className="truncate">{step.title}</span>
              </div>
              <p className="text-xs text-[#2C2825] dark:text-dk-text mt-1 whitespace-pre-line line-clamp-3">
                {step.body}
              </p>
            </div>
          ))}
          {steps.length > 2 && (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="text-xs font-medium text-[#E85A1B] hover:underline"
            >
              {expanded ? 'Thu gọn bớt' : `Xem thêm ${steps.length - 2} bước nữa`}
            </button>
          )}
        </div>

        {/* Cảnh báo thiếu kết nối kèm nút 1 chạm */}
        {missing.length > 0 && (
          <div className="mt-3 rounded-xl border border-[#F5D0B8] dark:border-orange-900/50 bg-[#FFF7F0] dark:bg-dk-inset px-3 py-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-[#9A3412] dark:text-orange-300">
              <HiOutlineExclamationCircle className="w-4 h-4 shrink-0" />
              <span>{missing[0].label}</span>
            </div>
            <Link
              to={resolveWorkspaceLink(missing[0].link, '/settings/channels')}
              className="text-xs font-semibold text-[#E85A1B] hover:underline shrink-0"
            >
              Kết nối ngay →
            </Link>
          </div>
        )}

        {/* Thanh hành động 1 chạm */}
        <div className="mt-3.5 pt-3 border-t border-[#EFE9DF] dark:border-dk-border flex flex-wrap items-center gap-2">
          {scn.readyToRun && scn.canRun && onRunNow && (
            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={() => onRunNow(scn)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold bg-[#E85A1B] text-white hover:bg-[#D14D13] disabled:opacity-50 transition-colors"
            >
              <HiOutlinePaperAirplane className="w-3.5 h-3.5 rotate-45" />
              <span>{isRunning ? 'Đang gửi…' : 'Đồng ý gửi ngay'}</span>
            </button>
          )}
          {scn.readyToRun && scn.canCreate && onSchedule && (
            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={() => setShowSchedulePicker((v) => !v)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-medium border border-[#E5DDD0] dark:border-dk-border bg-[#FFF7F0] dark:bg-dk-inset text-[#C84A12] dark:text-orange-300 hover:border-[#E85A1B] disabled:opacity-50 transition-colors"
            >
              <HiOutlineClock className="w-3.5 h-3.5" />
              <span>Hẹn giờ gửi</span>
            </button>
          )}
          {scn.canCreate && onSaveDraft && (
            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={() => onSaveDraft(scn)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-medium border border-[#E5DDD0] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-inset text-[#2C2825] dark:text-dk-text hover:border-[#E85A1B]/50 hover:text-[#E85A1B] disabled:opacity-50 transition-colors"
            >
              <HiOutlineBookmark className="w-3.5 h-3.5" />
              <span>{isSaving ? 'Đang lưu…' : 'Lưu bản nháp'}</span>
            </button>
          )}
          {steps[0]?.body && onQuickTestSend && (
            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={() =>
                onQuickTestSend({
                  channel: scn.channel === 'email' ? 'email' : 'zalo',
                  message: steps[0].body,
                  subject: steps[0].subject || scn.campaignName,
                })
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-medium border border-[#F5CBB6] dark:border-orange-800/60 bg-white dark:bg-dk-surface text-[#E85A1B] dark:text-orange-300 hover:bg-[#FFF4EE] disabled:opacity-50 transition-colors"
            >
              <HiOutlinePaperAirplane className="w-3.5 h-3.5 rotate-45" />
              <span>Gửi thử bước 1</span>
            </button>
          )}
        </div>

        {showSchedulePicker && onSchedule && (
          <div className="mt-3 rounded-xl border border-[#EFE9DF] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-inset p-3 flex flex-wrap items-center gap-2">
            <input
              type="datetime-local"
              value={scheduleDateTime}
              onChange={(e) => setScheduleDateTime(e.target.value)}
              className="rounded-lg border border-[#E5DDD0] dark:border-dk-border bg-white dark:bg-dk-surface px-2.5 py-1.5 text-xs text-[#2C2825] dark:text-dk-text focus:outline-none focus:border-[#E85A1B]"
            />
            <button
              type="button"
              disabled={Boolean(busyAction) || !scheduleDateTime}
              onClick={() => {
                onSchedule(scn, scheduleDateTime);
                setShowSchedulePicker(false);
              }}
              className="px-3.5 py-1.5 rounded-full text-xs font-semibold bg-[#E85A1B] text-white hover:bg-[#D14D13] disabled:opacity-50 transition-colors"
            >
              Xác nhận hẹn giờ
            </button>
          </div>
        )}
      </div>
    );
  }

  return null;
}
