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
} from 'react-icons/hi';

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
  busyAction = null,
}) {
  const [expanded, setExpanded] = useState(false);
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
          <div className="flex items-center gap-1.5 shrink-0">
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
              <span>Chỉnh sửa</span>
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
              <p className="text-sm font-semibold text-[#2C2825] dark:text-dk-text">
                Đã thêm khách hàng: {card.fullName}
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
