import { useEffect, useState } from 'react';
import {
  HiX,
  HiPhone,
  HiMail,
  HiLocationMarker,
  HiClock,
  HiOutlineClipboardCopy,
  HiOutlineUserAdd,
  HiOutlineDocumentText,
  HiOutlineTag,
  HiOutlinePencilAlt,
} from 'react-icons/hi';
import toast from 'react-hot-toast';
import { useI18n } from '../../i18n';
import { CRM_TAGS } from './utils/crmTags';

const parseVisitorInfo = (value) => {
  if (!value) return {};
  if (typeof value === 'string') {
    try {
      return JSON.parse(value);
    } catch {
      return {};
    }
  }
  return value;
};

/**
 * Bảng "Chi tiết & CRM Mini" của một hội thoại.
 * Khi gọi độc lập chỉ với `{ conversation, onClose }` (như test H-17), giữ hiển thị chỉ-đọc gọn gàng;
 * khi truyền `crmEnabled` từ `InboxOutboxPage`, hiển thị đầy đủ CRM Mini: Nhãn chốt đơn, Ghi chú nội bộ,
 * Lưu nhanh vào Danh bạ Khách hàng và Tóm tắt hội thoại 1 chạm.
 */
const ConversationDetails = ({
  conversation,
  onClose,
  crmEnabled = false,
  crmMeta = null,
  onSaveCrmMeta = null,
  onSaveCustomer = null,
  onSummarizeConversation = null,
}) => {
  const { t, locale } = useI18n();
  const [selectedTag, setSelectedTag] = useState(crmMeta?.crmTag || '');
  const [noteDraft, setNoteDraft] = useState(crmMeta?.internalNote || '');
  const [followUpAt, setFollowUpAt] = useState(crmMeta?.followUpAt || null);
  const [savingMeta, setSavingMeta] = useState(false);
  const [savingCustomer, setSavingCustomer] = useState(false);
  const [summaryBullets, setSummaryBullets] = useState([]);
  const [loadingSummary, setLoadingSummary] = useState(false);

  const convKey = conversation ? `${conversation.type}-${conversation.id}` : '';

  useEffect(() => {
    setSelectedTag(crmMeta?.crmTag || '');
    setNoteDraft(crmMeta?.internalNote || '');
    setFollowUpAt(crmMeta?.followUpAt || null);
  }, [convKey, crmMeta?.crmTag, crmMeta?.internalNote, crmMeta?.followUpAt]);

  useEffect(() => {
    setSummaryBullets([]);
  }, [convKey]);

  if (!conversation) return null;

  const visitorInfo = parseVisitorInfo(conversation.visitorInfo ?? conversation.visitor_info);
  const visitorName = conversation.visitorName ?? conversation.visitor_name;
  const startedAt = conversation.startedAt ?? conversation.started_at;
  const lastMessageAt = conversation.lastMessageAt ?? conversation.last_message_at;
  const isGroup = conversation.isGroup === true || visitorInfo.is_group === true;
  const groupName = conversation.groupName || visitorInfo.group_name || visitorInfo.groupName;

  const formatDate = (dateString) => {
    if (!dateString) return '-';
    const date = new Date(dateString);
    if (Number.isNaN(date.getTime())) return '-';
    return date.toLocaleString(locale === 'en' ? 'en-US' : 'vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const getChannelInfo = () => {
    const channels = {
      web: { label: t('inbox.webChat') },
      zalo_oa: { label: t('inbox.zaloOA') },
      zalo_personal: { label: t('inbox.zaloPersonal') },
      zalo_group: { label: t('inbox.zaloGroup') },
      whatsapp_baileys: { label: 'WhatsApp' },
      telegram: { label: 'Telegram' },
    };
    return channels[conversation.channel] || { label: conversation.channel };
  };

  const channel = getChannelInfo();

  const handleTagClick = async (tagKey) => {
    const nextTag = selectedTag === tagKey ? '' : tagKey;
    setSelectedTag(nextTag);
    if (!onSaveCrmMeta) return;
    setSavingMeta(true);
    try {
      await onSaveCrmMeta({ crmTag: nextTag, internalNote: noteDraft, followUpAt });
      toast.success(nextTag ? 'Đã gắn nhãn hội thoại' : 'Đã bỏ nhãn hội thoại');
    } catch {
      toast.error('Không thể lưu nhãn');
    } finally {
      setSavingMeta(false);
    }
  };

  const handleSaveNote = async () => {
    if (!onSaveCrmMeta || savingMeta) return;
    setSavingMeta(true);
    try {
      await onSaveCrmMeta({ crmTag: selectedTag, internalNote: noteDraft, followUpAt });
      toast.success('Đã lưu ghi chú nội bộ');
    } catch {
      toast.error('Không thể lưu ghi chú');
    } finally {
      setSavingMeta(false);
    }
  };

  const handleSetFollowUp = async (preset) => {
    if (!onSaveCrmMeta || savingMeta) return;
    let targetIso = null;
    if (preset === '2h') {
      targetIso = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    } else if (preset === 'tomorrow9') {
      const d = new Date();
      d.setDate(d.getDate() + 1);
      d.setHours(9, 0, 0, 0);
      targetIso = d.toISOString();
    } else if (preset === '3d') {
      const d = new Date();
      d.setDate(d.getDate() + 3);
      d.setHours(9, 0, 0, 0);
      targetIso = d.toISOString();
    }
    setFollowUpAt(targetIso);
    setSavingMeta(true);
    try {
      await onSaveCrmMeta({
        crmTag: selectedTag,
        internalNote: noteDraft,
        followUpAt: targetIso,
        followUpNote: noteDraft.slice(0, 120) || (visitorName ? `Nhắn lại ${visitorName}` : 'Chăm lại khách'),
      });
      toast.success(targetIso ? 'Đã đặt lịch hẹn nhắc chăm lại khách' : 'Đã xoá lịch nhắc');
    } catch {
      toast.error('Không thể lưu lịch hẹn nhắc');
    } finally {
      setSavingMeta(false);
    }
  };

  const handleCopyPhone = () => {
    if (!visitorInfo.phone) return;
    navigator.clipboard?.writeText(visitorInfo.phone);
    toast.success(`Đã sao chép ${visitorInfo.phone}`);
  };

  const handleQuickSaveCustomer = async () => {
    if (!onSaveCustomer || savingCustomer) return;
    setSavingCustomer(true);
    try {
      await onSaveCustomer({
        name: visitorName || 'Khách từ Hộp thư',
        phone: visitorInfo.phone || '',
        email: visitorInfo.email || '',
      });
    } finally {
      setSavingCustomer(false);
    }
  };

  const handleSummarize = async () => {
    if (!onSummarizeConversation || loadingSummary) return;
    setLoadingSummary(true);
    try {
      const bullets = await onSummarizeConversation();
      setSummaryBullets(Array.isArray(bullets) ? bullets : []);
    } catch {
      toast.error('Không thể tóm tắt hội thoại lúc này');
    } finally {
      setLoadingSummary(false);
    }
  };

  return (
    <div className="w-full sm:w-80 bg-white dark:bg-dk-surface lg:rounded-3xl lg:border lg:border-[#ECE6DC] dark:lg:border-dk-border lg:shadow-sm border-l border-[#ECE6DC] dark:border-dk-border flex flex-col h-full shrink-0 overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3.5 border-b border-[#ECE6DC] dark:border-dk-border flex items-center justify-between">
        <h3 className="font-editorial font-semibold text-base text-[#2C2825] dark:text-dk-text tracking-tight">
          {t('inbox.conversationDetails')}
        </h3>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('common.close')}
          className="p-1.5 text-[#78726A] dark:text-dk-text2 hover:text-[#2C2825] dark:hover:text-dk-text hover:bg-[#F3EFE8] dark:hover:bg-dk-raised rounded-full transition-colors"
        >
          <HiX className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* Visitor Profile Card */}
        <div className="bg-[#FBF8F3] dark:bg-dk-raised border border-[#ECE6DC] dark:border-dk-border rounded-2xl p-3.5">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-11 h-11 rounded-full bg-[#FEF3C7] dark:bg-orange-950/50 border border-[#FDE68A] dark:border-orange-800/60 flex items-center justify-center text-[#451A03] dark:text-orange-200 text-base font-semibold shrink-0">
              {visitorName?.[0]?.toUpperCase() || '?'}
            </div>
            <div className="min-w-0">
              <h4 className="font-semibold text-sm text-[#2C2825] dark:text-dk-text truncate">
                {visitorName || t('inbox.anonymousCustomer')}
              </h4>
              <p className="text-xs text-[#78726A] dark:text-dk-text2 mt-0.5">
                {channel.label}
              </p>
            </div>
          </div>

          {/* Contact details */}
          <div className="space-y-2">
            {visitorInfo.phone && (
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <HiPhone className="w-3.5 h-3.5 text-[#E85A1B] shrink-0" />
                  <span className="text-[#2C2825] dark:text-dk-text font-medium truncate">
                    {visitorInfo.phone}
                  </span>
                </div>
                {crmEnabled && (
                  <button
                    type="button"
                    onClick={handleCopyPhone}
                    className="p-1 rounded text-[#78726A] hover:text-[#E85A1B] hover:bg-white dark:hover:bg-dk-surface"
                    title="Sao chép SĐT"
                  >
                    <HiOutlineClipboardCopy className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}
            {visitorInfo.email && (
              <div className="flex items-center gap-2 text-xs">
                <HiMail className="w-3.5 h-3.5 text-[#78726A] dark:text-dk-muted shrink-0" />
                <span className="text-[#2B2926] dark:text-dk-text truncate">{visitorInfo.email}</span>
              </div>
            )}
            {visitorInfo.location && (
              <div className="flex items-center gap-2 text-xs">
                <HiLocationMarker className="w-3.5 h-3.5 text-[#78726A] dark:text-dk-muted shrink-0" />
                <span className="text-[#2B2926] dark:text-dk-text">{visitorInfo.location}</span>
              </div>
            )}
          </div>

          {/* 1-Click CRM Actions */}
          {crmEnabled && !isGroup && onSaveCustomer && (
            <div className="mt-3 pt-3 border-t border-[#ECE6DC] dark:border-dk-border flex flex-wrap gap-2">
              <button
                type="button"
                disabled={savingCustomer}
                onClick={handleQuickSaveCustomer}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-full bg-[#E85A1B] hover:bg-[#2B2926] dark:bg-orange-500 dark:hover:bg-orange-600 text-white text-[11px] font-semibold transition-colors disabled:opacity-50"
              >
                <HiOutlineUserAdd className="w-3.5 h-3.5" />
                <span>{savingCustomer ? 'Đang lưu...' : 'Lưu vào Khách hàng'}</span>
              </button>
              {visitorInfo.phone && (
                <a
                  href={`tel:${visitorInfo.phone}`}
                  className="inline-flex items-center justify-center px-3 py-1.5 rounded-full border border-[#E5DDD0] dark:border-dk-border bg-white dark:bg-dk-surface text-[#2C2825] dark:text-dk-text text-[11px] font-semibold hover:border-[#E85A1B]"
                >
                  Gọi
                </a>
              )}
            </div>
          )}
        </div>

        {/* 1-Click AI Summary */}
        {crmEnabled && onSummarizeConversation && (
          <div className="rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#2C2825] dark:text-dk-text flex items-center gap-1.5">
                <HiOutlineDocumentText className="w-4 h-4 text-[#E85A1B]" />
                Tóm tắt nhanh
              </span>
              <button
                type="button"
                disabled={loadingSummary}
                onClick={handleSummarize}
                className="text-[11px] font-semibold text-[#E85A1B] dark:text-orange-400 hover:underline disabled:opacity-50"
              >
                {loadingSummary ? 'Đang tóm tắt...' : summaryBullets.length ? 'Làm mới' : 'Tóm tắt ngay'}
              </button>
            </div>
            {summaryBullets.length > 0 ? (
              <ul className="space-y-1.5 text-xs text-[#524E47] dark:text-dk-text2 leading-relaxed">
                {summaryBullets.map((line, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#E85A1B] mt-1.5 shrink-0" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[11px] text-[#78726A] dark:text-dk-muted leading-relaxed">
                Bấm để tóm tắt khách đang hỏi gì và bước chốt đơn tiếp theo.
              </p>
            )}
          </div>
        )}

        {/* CRM Sales Stage Tags */}
        {crmEnabled && onSaveCrmMeta && (
          <div className="rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface p-3.5 space-y-2.5">
            <div className="text-xs font-semibold text-[#2C2825] dark:text-dk-text flex items-center gap-1.5">
              <HiOutlineTag className="w-4 h-4 text-[#E85A1B]" />
              Nhãn chốt đơn
            </div>
            <div className="flex flex-wrap gap-1.5">
              {CRM_TAGS.map((tag) => {
                const active = selectedTag === tag.key;
                return (
                  <button
                    key={tag.key}
                    type="button"
                    disabled={savingMeta}
                    onClick={() => handleTagClick(tag.key)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-all ${
                      active
                        ? `${tag.pillClass} ring-2 ring-[#E85A1B]/30`
                        : 'border-[#E5DDD0] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-raised text-[#524E47] dark:text-dk-text2 hover:border-[#D9CFC0]'
                    }`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${tag.dotClass}`} aria-hidden="true" />
                    {tag.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Follow-up Reminder (1-tap presets) */}
        {crmEnabled && onSaveCrmMeta && (
          <div className="rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#2C2825] dark:text-dk-text flex items-center gap-1.5">
                <HiClock className="w-4 h-4 text-[#E85A1B]" />
                Hẹn nhắc chăm lại
              </span>
              {followUpAt && (
                <button
                  type="button"
                  disabled={savingMeta}
                  onClick={() => handleSetFollowUp('clear')}
                  className="text-[11px] font-semibold text-[#78726A] hover:text-red-500"
                >
                  Xoá hẹn
                </button>
              )}
            </div>
            {followUpAt && (
              <div className="rounded-xl bg-[#FEF3C7]/70 dark:bg-amber-950/40 border border-[#FDE68A] dark:border-amber-800/50 px-3 py-2 text-[11px] text-[#9A3412] dark:text-amber-300 font-medium">
                Nhắc lúc: <span className="font-mono font-semibold">{formatDate(followUpAt)}</span>
              </div>
            )}
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { key: '2h', label: 'Sau 2 giờ' },
                { key: 'tomorrow9', label: 'Mai 9h' },
                { key: '3d', label: 'Sau 3 ngày' },
              ].map((p) => (
                <button
                  key={p.key}
                  type="button"
                  disabled={savingMeta}
                  onClick={() => handleSetFollowUp(p.key)}
                  className="px-2 py-1.5 rounded-full border border-[#E5DDD0] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-raised hover:border-[#E85A1B] hover:text-[#E85A1B] dark:hover:text-orange-400 text-[11px] font-semibold text-[#524E47] dark:text-dk-text2 transition-colors disabled:opacity-50"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Internal Note */}
        {crmEnabled && onSaveCrmMeta && (
          <div className="rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface p-3.5 space-y-2">
            <div className="text-xs font-semibold text-[#2C2825] dark:text-dk-text flex items-center gap-1.5">
              <HiOutlinePencilAlt className="w-4 h-4 text-[#E85A1B]" />
              Ghi chú nội bộ
            </div>
            <textarea
              rows={3}
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              placeholder="Ghi chú nhu cầu, size, hẹn giao hàng..."
              className="w-full px-3 py-2 text-xs rounded-xl border border-[#E5DDD0] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-inset text-[#2C2825] dark:text-dk-text placeholder-[#9A948A] focus:outline-none focus:bg-white dark:focus:bg-dk-surface focus:border-[#E85A1B] resize-none"
            />
            <button
              type="button"
              disabled={savingMeta}
              onClick={handleSaveNote}
              className="w-full py-1.5 rounded-full bg-[#F4EFE6] hover:bg-[#ECE4D6] dark:bg-dk-raised dark:hover:bg-dk-strong text-[#2C2825] dark:text-dk-text text-xs font-semibold transition-colors disabled:opacity-50"
            >
              {savingMeta ? 'Đang lưu...' : 'Lưu ghi chú'}
            </button>
          </div>
        )}

        {/* Timeline */}
        <div className="rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface p-3.5">
          <h4 className="text-xs font-semibold text-[#2C2825] dark:text-dk-text mb-2.5 flex items-center gap-1.5">
            <HiClock className="w-4 h-4 text-[#78726A] dark:text-dk-muted" />
            {t('inbox.timeline')}
          </h4>
          <div className="space-y-2 text-xs">
            <div className="flex justify-between gap-2">
              <span className="text-[#78726A] dark:text-dk-text2">{t('inbox.startedAt')}</span>
              <span className="text-[#2C2825] dark:text-dk-text font-mono">{formatDate(startedAt)}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[#78726A] dark:text-dk-text2">{t('inbox.lastMessage')}</span>
              <span className="text-[#2C2825] dark:text-dk-text font-mono">{formatDate(lastMessageAt)}</span>
            </div>
            {conversation.unreadCount > 0 && (
              <div className="flex justify-between gap-2">
                <span className="text-[#78726A] dark:text-dk-text2">{t('inbox.unread')}</span>
                <span className="text-[#E85A1B] dark:text-orange-400 font-semibold">{conversation.unreadCount}</span>
              </div>
            )}
          </div>
        </div>

        {/* Group info */}
        {isGroup && (
          <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/40 rounded-2xl p-3.5">
            <h4 className="text-xs font-semibold text-amber-900 dark:text-amber-300 mb-2">
              {t('inbox.groupInfo')}
            </h4>
            <div className="space-y-2 text-xs">
              {groupName && (
                <div className="flex justify-between gap-2">
                  <span className="text-amber-700 dark:text-amber-400">{t('inbox.groupName')}</span>
                  <span className="text-amber-950 dark:text-amber-200 font-medium text-right">{groupName}</span>
                </div>
              )}
              {visitorInfo.sender_name && (
                <div className="flex justify-between gap-2">
                  <span className="text-amber-700 dark:text-amber-400">{t('inbox.sender')}</span>
                  <span className="text-amber-950 dark:text-amber-200 font-medium text-right">
                    {visitorInfo.sender_name}
                  </span>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default ConversationDetails;
