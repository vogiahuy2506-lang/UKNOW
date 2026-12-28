import { useState } from 'react';
import {
  HiChatAlt2,
  HiDeviceMobile,
  HiOutlineChatAlt2,
  HiUser,
  HiUserGroup,
} from 'react-icons/hi';
import { FaTelegramPlane, FaWhatsapp } from 'react-icons/fa';
import { useI18n } from '../../i18n';
import ConfirmModal from './ConfirmModal';
import { getConversationPreview } from './utils/conversationPreview';
import { formatTime } from './utils/formatTime';
import { getCrmTagMeta } from './utils/crmTags';

const isPlaceholderGroupName = (name) => {
  const value = String(name || '').trim();
  if (!value || value === 'Nhóm') return true;
  if (value.startsWith('Nhóm group_')) return true;
  return /^Nhóm \d+$/.test(value);
};

const CHANNEL_LABELS = (t) => ({
  web: { label: t('inbox.webChat'), Icon: HiChatAlt2, bg: 'bg-sky-600', text: 'text-sky-600' },
  zalo_oa: { label: t('inbox.zaloOA'), Icon: HiDeviceMobile, bg: 'bg-blue-600', text: 'text-blue-600' },
  facebook: { label: t('inbox.facebook'), Icon: HiChatAlt2, bg: 'bg-blue-600', text: 'text-blue-600' },
  zalo_personal: { label: t('inbox.zaloPersonal'), Icon: HiUser, bg: 'bg-[#E85A1B]', text: 'text-[#E85A1B]' },
  zalo_group: { label: t('inbox.zaloGroup') || 'Zalo Nhóm', Icon: HiUserGroup, bg: 'bg-amber-600', text: 'text-amber-600' },
  whatsapp_baileys: { label: 'WhatsApp', Icon: FaWhatsapp, bg: 'bg-emerald-600', text: 'text-emerald-600' },
  telegram: { label: 'Telegram', Icon: FaTelegramPlane, bg: 'bg-sky-500', text: 'text-sky-500' },
  tiktok_business: { label: 'TikTok', Icon: HiChatAlt2, bg: 'bg-rose-600', text: 'text-rose-600' },
});

const parseVisitorInfo = (visitorInfo) => {
  if (!visitorInfo) return {};
  if (typeof visitorInfo === 'string') {
    try {
      return JSON.parse(visitorInfo);
    } catch {
      return {};
    }
  }
  return visitorInfo || {};
};

const getDisplayName = (conv, t) => {
  const defaultCustomer = t('inbox.customer');
  const defaultGroup = t('inbox.group');
  if (!conv) return defaultCustomer;
  const visitorInfo = parseVisitorInfo(conv.visitor_info || conv.visitorInfo);
  
  if (visitorInfo.is_group) {
    const groupName = visitorInfo.group_name || visitorInfo.groupName || conv.groupName || conv.group_name;
    if (groupName && !isPlaceholderGroupName(groupName)) {
      return groupName;
    }
    if (conv.visitorName && !isPlaceholderGroupName(conv.visitorName)) {
      return conv.visitorName;
    }
    const groupId = visitorInfo.group_id || visitorInfo.groupId || '';
    const shortId = groupId.replace('group_', '').slice(-6);
    return `${defaultGroup} ${shortId}`;
  }
  
  const senderName = visitorInfo.sender_name || visitorInfo.senderName;
  if (senderName) {
    return senderName;
  }
  
  return conv.visitorName || defaultCustomer;
};

const isGroupConversation = (conv) => {
  const visitorInfo = parseVisitorInfo(conv.visitor_info || conv.visitorInfo);
  return visitorInfo.is_group === true || visitorInfo.source === 'zalo_group';
};

const getLastMessageAt = (conv) =>
  conv.lastMessageAt || conv.last_message_at || conv.updatedAt || conv.createdAt || '';

/**
 * Huy hiệu AI của một hội thoại (H-09). Chỉ hiện khi nó có nghĩa:
 *  - chatbot phải ĐANG BẬT cho tài khoản đó và hội thoại không phải nhóm (AI không bao giờ trả lời nhóm);
 *  - tắt tay (không có mốc tự bật lại) → "AI tắt";
 *  - bạn vừa trả lời và AI đang nghỉ (còn trong thời gian chờ, hoặc tự bật lại đang tắt) → "Bạn đang trả lời";
 *  - quá mốc tự bật lại rồi thì không hiện gì: cờ ở DB còn đó nhưng AI sẽ tự trả lời ở tin khách kế tiếp.
 * Bản cũ hiện "Tạm dừng" cho cả cờ đã quá hạn, cho nhóm, và cho tài khoản chưa từng bật chatbot (10/11 hội thoại của
 * admin đều dính).
 */
const getAiBadge = (conv, isGroup, now = Date.now()) => {
  if (!conv.aiPaused || conv.chatbotEnabled === false || isGroup) return null;
  if (!conv.aiPausedAt) return 'off';
  if (conv.aiResumeAt === null) return 'replying';
  if (typeof conv.aiResumeAt === 'string' && new Date(conv.aiResumeAt).getTime() > now) return 'replying';
  return null;
};

const truncateMessage = (preview, maxLength = 45) => {
  if (!preview) return '';
  if (preview.length <= maxLength) return preview;
  return preview.slice(0, maxLength) + '...';
};

const ConversationItem = ({ 
  conv, 
  isSelected, 
  onSelect, 
  onDelete,
  crmMeta,
  t,
  locale
}) => {
  const isGroup = isGroupConversation(conv);
  const channelMap = CHANNEL_LABELS(t);
  const channel = (isGroup && conv.channel === 'zalo_personal' ? channelMap.zalo_group : channelMap[conv.channel]) || channelMap.web;
  const ChannelIcon = channel.Icon || HiChatAlt2;
  const displayName = getDisplayName(conv, t);
  const crmTag = getCrmTagMeta(crmMeta?.crmTag);
  const messageLabels = {
    sticker: t('inbox.previewSticker'),
    groupEvent: t('inbox.messageGroupEvent'),
    link: t('inbox.messageLink'),
    call: t('inbox.previewCall'),
    zaloEvent: t('inbox.messageZaloEvent'),
    image: t('inbox.previewImage'),
    file: t('inbox.previewFile'),
    video: t('inbox.previewVideo'),
    gif: t('inbox.previewGif'),
    location: t('inbox.previewLocation'),
    voice: t('inbox.previewVoice'),
  };
  const preview = getConversationPreview({
    content: conv.lastMessage,
    rawType: conv.lastMessageRawType,
    attachmentType: conv.lastMessageAttachmentType,
    messageType: conv.lastMessageType,
    sender: conv.lastMessageSender,
    isGroup,
    role: conv.lastMessageRole,
  }, messageLabels);
  const aiBadge = getAiBadge(conv, isGroup);

  const hasUnread = conv.unreadCount > 0;
  const lastMessageTime = formatTime(getLastMessageAt(conv), t, locale);
  const selectedConversation = isGroup
    ? {
        ...conv,
        visitorName: displayName,
        groupName: displayName,
        visitorInfo: {
          ...parseVisitorInfo(conv.visitor_info || conv.visitorInfo),
          group_name: displayName,
        },
      }
    : conv;
  const handleSelect = () => onSelect(selectedConversation);
  const handleKeyDown = (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      handleSelect();
    }
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={handleSelect}
      onKeyDown={handleKeyDown}
      className={`mx-2 my-1 cursor-pointer px-3 py-2.5 text-left transition-all group relative rounded-2xl border ${
        isSelected
          ? 'bg-[#FFF3EC]/85 dark:bg-orange-950/30 border-[#F5CBB6] dark:border-orange-800/60 shadow-2xs'
          : 'border-transparent hover:bg-[#FBF8F3] dark:hover:bg-dk-raised/60 hover:border-[#ECE6DC] dark:hover:border-dk-border/60'
      }`}
    >
      <div className="flex items-start gap-3">
        <div className="relative flex-shrink-0">
          <div className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-semibold border ${
            isGroup
              ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200/80 dark:border-amber-800/50'
              : isSelected
                ? 'bg-[#FEF3C7] dark:bg-orange-950/50 text-[#451A03] dark:text-orange-200 border-[#FDE68A] dark:border-orange-800/60'
                : 'bg-[#F4EFE6] dark:bg-dk-raised text-[#524E47] dark:text-dk-text border-[#E7DFD3] dark:border-dk-border'
          }`}>
            {displayName ? displayName[0]?.toUpperCase() : '?'}
          </div>
          <span
            className={`absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full flex items-center justify-center text-white border border-white dark:border-dk-surface ${channel.bg}`}
            title={channel.label}
          >
            <ChannelIcon className="w-2.5 h-2.5" />
          </span>
          {hasUnread && (
            <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-0.5 bg-[#E85A1B] rounded-full border-2 border-white dark:border-dk-surface flex items-center justify-center">
              <span className="text-[9px] text-white font-bold leading-none">
                {conv.unreadCount > 9 ? '9+' : conv.unreadCount}
              </span>
            </span>
          )}
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2 mb-0.5">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className={`font-semibold text-[13.5px] truncate ${
                isSelected ? 'text-[#2C2825] dark:text-dk-text' : hasUnread ? 'text-[#2C2825] dark:text-dk-text' : 'text-[#2B2926] dark:text-dk-text'
              }`}>
                {displayName || t('inbox.customer')}
              </span>
              {aiBadge === 'off' && (
                <span className="shrink-0 text-[9px] px-1.5 py-px rounded-full bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 font-medium">
                  {t('inbox.badgeAiOff')}
                </span>
              )}
              {aiBadge === 'replying' && (
                <span className="shrink-0 text-[9px] px-1.5 py-px rounded-full bg-[#FEF3C7] dark:bg-orange-950/40 text-[#9A3412] dark:text-orange-300 border border-[#FDE68A] dark:border-orange-800/50 font-medium">
                  {t('inbox.badgeYouReplying')}
                </span>
              )}
            </div>
            <div className="flex h-6 w-12 shrink-0 items-center justify-end">
              <span className={`text-[10px] text-gray-400 dark:text-dk-muted transition-opacity ${onDelete ? 'group-hover:opacity-0' : ''}`}>
                {lastMessageTime}
              </span>
              {onDelete && (
                <button
                  type="button"
                  aria-label={t('inbox.confirmDeleteTitle')}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onDelete(conv, e);
                  }}
                  className="absolute right-2 top-2 hidden p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg transition-all group-hover:flex focus:outline-none focus:ring-2 focus:ring-red-300"
                  title={t('inbox.confirmDeleteTitle')}
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                  </svg>
                </button>
              )}
            </div>
          </div>

          {preview && (
            <p className={`text-xs truncate ${
              hasUnread ? 'text-[#2C2825] dark:text-dk-text font-semibold' : 'text-[#78726A] dark:text-dk-text2'
            }`}>
              {truncateMessage(preview, 52)}
            </p>
          )}
          {crmTag && (
            <div className="mt-1.5 flex items-center gap-1.5">
              <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-px text-[10px] font-semibold ${crmTag.pillClass}`}>
                <span className={`h-1.5 w-1.5 rounded-full ${crmTag.dotClass}`} aria-hidden="true" />
                {crmTag.label}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const EmptyState = ({ title, hint, actionLabel, onAction }) => (
  <div className="flex-1 flex items-center justify-center text-[#66625B] dark:text-dk-text2">
    <div className="text-center p-8">
      <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-[#FBF8F3] dark:bg-dk-raised border border-[#ECE6DC] dark:border-dk-border flex items-center justify-center">
        <HiOutlineChatAlt2 className="w-8 h-8 text-[#E85A1B] dark:text-orange-400" />
      </div>
      <p className="text-base font-semibold text-[#2C2825] dark:text-dk-text">{title}</p>
      <p className="text-sm text-[#78726A] dark:text-dk-muted mt-1.5">{hint}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 inline-flex items-center rounded-full bg-[#E85A1B] hover:bg-[#D14C12] px-4 py-2 text-xs font-semibold text-white transition-colors"
        >
          {actionLabel}
        </button>
      )}
    </div>
  </div>
);

const LoadingSkeleton = () => (
  <div className="flex-1 overflow-y-auto px-3 py-2 space-y-3">
    {[1, 2, 3, 4, 5, 6].map((i) => (
      <div key={i} className="flex items-start gap-2.5 animate-pulse">
        <div className="w-10 h-10 rounded-xl bg-gray-200 dark:bg-dk-raised" />
        <div className="flex-1">
          <div className="flex justify-between mb-1.5">
            <div className="h-3.5 bg-gray-200 dark:bg-dk-raised rounded w-32" />
            <div className="h-3 bg-gray-200 dark:bg-dk-raised rounded w-10" />
          </div>
          <div className="h-3 bg-gray-200 dark:bg-dk-raised rounded w-full" />
        </div>
      </div>
    ))}
  </div>
);

const ConversationList = ({
  conversations,
  isLoading,
  selectedId,
  onSelect,
  onLoadMore,
  hasMore,
  onDelete,
  /** Đang có bộ lọc / từ khoá tìm kiếm: danh sách rỗng nghĩa là "không khớp" chứ không phải "chưa có gì". */
  hasActiveFilters = false,
  /**
   * Thay hai giọng rỗng mặc định bằng nội dung riêng: `{ title, hint, actionLabel?, onAction? }`. Trang Hộp thư dùng khi
   * đang xem một kênh CHƯA kết nối ("Chưa kết nối Telegram" + nút kết nối). Không truyền → hành vi cũ nguyên vẹn.
   */
  emptyState = null,
  crmMetaMap = null,
}) => {
  const { t, locale } = useI18n();
  const [deleteTarget, setDeleteTarget] = useState(null);

  // Thứ tự do server quyết định (mới nhất trước, trên TOÀN bộ danh sách) — không sắp lại phía FE: bản cũ chỉ sắp trong
  // 20–40 hội thoại đã tải nên "Chưa đọc"/"Tên A-Z" ở trang 2 không bao giờ được đưa lên (H-13).
  const filteredConversations = conversations;

  const handleDeleteClick = (conv) => {
    setDeleteTarget(conv);
  };

  const handleConfirmDelete = () => {
    if (deleteTarget) {
      onDelete?.(deleteTarget);
      setDeleteTarget(null);
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0 bg-white dark:bg-dk-surface">
      {isLoading && conversations.length === 0 && <LoadingSkeleton />}

      {!isLoading && filteredConversations.length === 0 && (
        emptyState ? (
          <EmptyState
            title={emptyState.title}
            hint={emptyState.hint}
            actionLabel={emptyState.actionLabel}
            onAction={emptyState.onAction}
          />
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-6">
            <EmptyState
              title={hasActiveFilters ? t('inbox.emptyFilteredTitle') : t('inbox.emptyListTitle')}
              hint={hasActiveFilters ? t('inbox.emptyFilteredHint') : t('inbox.emptyListHint')}
            />
            {!hasActiveFilters && (
              <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
                <a
                  href="/app/settings/channels#zalo"
                  className="inline-flex items-center rounded-full bg-[#E85A1B] hover:bg-[#D14C12] px-4 py-2 text-xs font-semibold text-white transition-colors"
                >
                  Kết nối Zalo ngay →
                </a>
                <a
                  href="/app/chatbot-studio"
                  className="inline-flex items-center rounded-full border border-[#ECE6DC] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-raised px-4 py-2 text-xs font-semibold text-[#2C2825] dark:text-dk-text hover:border-[#E85A1B]/50 transition-colors"
                >
                  Tạo trợ lý Website →
                </a>
              </div>
            )}
          </div>
        )
      )}

      {filteredConversations.length > 0 && (
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
          {filteredConversations.map((conv) => (
            <ConversationItem
              key={`${conv.type}-${conv.id}`}
              conv={conv}
              isSelected={selectedId === `${conv.type}-${conv.id}`}
              onSelect={onSelect}
              onDelete={onDelete ? handleDeleteClick : undefined}
              crmMeta={crmMetaMap?.[`${conv.type}-${conv.id}`] || null}
              t={t}
              locale={locale}
            />
          ))}

          {hasMore && (
            <button
              onClick={onLoadMore}
              disabled={isLoading}
              className="w-full p-4 text-sm text-primary-600 dark:text-primary-400 hover:bg-primary-50 dark:hover:bg-primary-950/20 transition-colors font-semibold border-t border-gray-100 dark:border-dk-border"
            >
              {isLoading ? (
                <span className="flex items-center justify-center gap-2">
                  <span className="animate-spin w-4 h-4 border-2 border-primary-500 border-t-transparent rounded-full"></span>
                  {t('common.loading')}
                </span>
              ) : (
                t('inbox.loadMoreConversations')
              )}
            </button>
          )}
        </div>
      )}

      <ConfirmModal
        isOpen={deleteTarget !== null}
        title={t('inbox.confirmDeleteTitle')}
        message={t('inbox.confirmDelete')}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
        confirmText={t('common.delete')}
        cancelText={t('common.cancel')}
        danger
      />
    </div>
  );
};

export default ConversationList;
