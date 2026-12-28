import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { HiX, HiSearch, HiExclamationCircle, HiOutlinePaperClip } from 'react-icons/hi';
import { useI18n } from '../../i18n';
import MessageAttachments from '../../components/MessageAttachments';
import {
  getMessagePreviewText,
  getNormalizedMessageText,
  normalizeMessageContent,
} from './utils/normalizeMessageContent';
import { resolveMediaKind } from './utils/conversationPreview';
import RenderTextWithLinks from '../../utils/renderTextWithLinks';
import { getSafeImageUrl, getSafeLinkUrl } from '../../utils/safeUrl.util';

const RETRYING_STALE_MS = 2 * 60 * 1000;

const formatMessageTime = (dateString, locale = 'vi') => {
  if (!dateString) return '';
  const date = new Date(dateString);
  return date.toLocaleTimeString(locale === 'en' ? 'en-US' : 'vi-VN', { hour: '2-digit', minute: '2-digit' });
};

function parseMessageMetadata(message) {
  const raw = typeof message.metadata === 'string'
    ? JSON.parse(message.metadata || '{}')
    : (message.metadata || {});
  return raw && typeof raw === 'object' ? raw : {};
}

function getSendState(metadata, now = Date.now()) {
  const send = metadata?.send;
  if (!send || typeof send !== 'object') return { kind: 'ok' };
  const status = send.status;
  if (status === 'failed') {
    return { kind: 'failed', error: send.error || '', canRetry: true };
  }
  if (status === 'retrying') {
    const lockedAt = send.lockedAt ? new Date(send.lockedAt).getTime() : NaN;
    const failedAt = send.failedAt ? new Date(send.failedAt).getTime() : NaN;
    const anchor = Number.isFinite(lockedAt) ? lockedAt : failedAt;
    const stale = !Number.isFinite(anchor) || (now - anchor) >= RETRYING_STALE_MS;
    return {
      kind: stale ? 'failed' : 'retrying',
      error: send.error || '',
      canRetry: stale,
    };
  }
  return { kind: 'ok' };
}

const formatMessageDate = (dateString, t, locale = 'vi') => {
  if (!dateString) return '';
  const date = new Date(dateString);
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);

  if (date.toDateString() === today.toDateString()) {
    return t ? (t('inbox.today') || 'Hôm nay') : 'Hôm nay';
  } else if (date.toDateString() === yesterday.toDateString()) {
    return t ? (t('inbox.yesterday') || 'Hôm qua') : 'Hôm qua';
  }
  return date.toLocaleDateString(locale === 'en' ? 'en-US' : 'vi-VN', { day: 'numeric', month: 'long', year: 'numeric' });
};

const isSameDay = (date1, date2) => {
  if (!date1 || !date2) return false;
  return new Date(date1).toDateString() === new Date(date2).toDateString();
};

const MessageBubble = ({
  message,
  isOwn,
  showDate,
  isGroupConversation,
  isGroupChannel, 
  onRetry,
  retryingMessageId,
  messageLabels,
  currentUserId,
}) => {
  const { t, locale } = useI18n();
  // Web chat (trang công khai + widget nhúng) ghi tin bot với role 'assistant'
  // (chatbot.controller addWebChatMessage), các kênh khác ghi 'bot'. Không gộp thì tin bot
  // web hiện bên phía khách như thể khách tự nói (phát hiện 14/09/2026 khi widget bắt đầu lưu tin).
  const isBot = message.role === 'bot' || message.role === 'assistant';
  const isAgent = message.role === 'agent';
  const isVisitor = message.role === 'visitor';
  
  const metadata = parseMessageMetadata(message);
  const visitorInfo = typeof message.visitor_info === 'string' ? JSON.parse(message.visitor_info || '{}') : (message.visitor_info || {});
  const sendState = isAgent ? getSendState(metadata) : { kind: 'ok' };
  const sendFailed = sendState.kind === 'failed';
  const sendRetrying = sendState.kind === 'retrying';
  const isRetryBusy = retryingMessageId != null && Number(retryingMessageId) === Number(message.id);
  
  const senderName = metadata.sender_name || visitorInfo.sender_name || message.sender_name;
  
  let attachments = message.attachments;
  if (typeof attachments === 'string') {
    try {
      attachments = JSON.parse(attachments);
    } catch {
      attachments = [];
    }
  }
  if (!Array.isArray(attachments)) {
    attachments = attachments ? [attachments] : [];
  }
  
  let showSenderName = false;
  if (isVisitor) {
    if (isGroupChannel || isGroupConversation) {
      showSenderName = true;
    } else {
      showSenderName = !!senderName;
    }
  }

  const isAgentMessage = isOwn || isAgent || isBot;
  // Nhân viên trả lời cũng là role 'agent'; `metadata.actor_user_id` cho biết ai gửi: không phải người đang xem thì ghi
  // "Nhân viên" thay vì "Bạn" (H-29).
  const actorId = metadata.actor_user_id;
  const sentByOther = isAgent && actorId != null && currentUserId != null && String(actorId) !== String(currentUserId);
  // Ảnh/tệp/video Zalo lưu dạng thẻ JSON trong content: nhận ra qua msg_type_raw và hiện ảnh/tên tệp, KHÔNG in URL (H-08).
  const mediaKind = resolveMediaKind({ rawType: metadata.msg_type_raw });
  const normalizedContent = normalizeMessageContent(message.content, messageLabels);
  const normalizedText = getNormalizedMessageText(normalizedContent);
  // Nội dung thẻ link đến từ tin nhắn của bên thứ ba: chỉ dựng <a>/<img> khi scheme an toàn
  // (http/https/mailto/tel; ảnh: http/https/data:image). Còn lại hiện chữ thường.
  const linkHref = normalizedContent.type === 'link' ? getSafeLinkUrl(normalizedContent.href) : '';
  const linkThumbUrl = linkHref ? getSafeImageUrl(normalizedContent.thumbUrl) : '';
  const isMediaCard = Boolean(linkHref) && ['image', 'gif', 'video', 'file', 'voice'].includes(mediaKind);
  const mediaImageUrl = isMediaCard && (mediaKind === 'image' || mediaKind === 'gif')
    ? (linkThumbUrl || getSafeImageUrl(linkHref))
    : '';
  const mediaCaption = normalizedContent.title || '';

  const renderTextWithLinks = (text) => (
    <p
      className="text-[14.5px] whitespace-pre-wrap break-words leading-relaxed"
      style={{ overflowWrap: 'anywhere' }}
    >
      <RenderTextWithLinks
        text={text}
        linkClassName={`break-all underline font-medium hover:opacity-80 transition-opacity ${
          isBot
            ? 'text-[#B45309] dark:text-amber-300'
            : isAgentMessage
              ? 'text-orange-200'
              : 'text-[#E85A1B] dark:text-orange-400'
        }`}
      />
    </p>
  );

  return (
    <>
      {showDate && (
        <div className="flex items-center justify-center my-5">
          <span className="text-[11px] font-semibold text-[#6B645C] dark:text-dk-text2 bg-white dark:bg-dk-surface border border-[#ECE6DC] dark:border-dk-border px-3.5 py-1 rounded-full shadow-2xs">
            {formatMessageDate(message.createdAt, t, locale)}
          </span>
        </div>
      )}

      <div className={`flex min-w-0 mb-4 ${isAgentMessage ? 'justify-end' : 'justify-start'}`}>
        <div className={`max-w-[75%] min-w-0 ${isAgentMessage ? 'order-2' : 'order-1'}`}>
          {/* Sender label */}
          <div className={`flex items-center justify-between gap-3 mb-1 ${isAgentMessage ? 'flex-row-reverse' : ''}`}>
            {isVisitor && showSenderName && senderName && (
              <div className="flex items-center gap-2">
                <div className="w-6 h-6 rounded-full bg-[#F4EFE6] dark:bg-dk-raised border border-[#E7DFD3] dark:border-dk-border flex items-center justify-center text-[11px] font-semibold text-[#524E47] dark:text-dk-text">
                  {senderName[0]?.toUpperCase() || '?'}
                </div>
                <span className="text-xs font-semibold text-[#524E47] dark:text-dk-text">{senderName}</span>
              </div>
            )}
            {isBot && (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#9A3412] dark:text-amber-300 bg-[#FEF3C7] dark:bg-amber-950/50 border border-[#FDE68A] dark:border-amber-800/50 px-2.5 py-0.5 rounded-full">
                <span className="w-1.5 h-1.5 rounded-full bg-[#E85A1B]" aria-hidden="true" />
                {t('inbox.bot')}
              </span>
            )}
            {isAgent && (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#524E47] dark:text-dk-text2 bg-[#F4EFE6] dark:bg-dk-raised border border-[#E7DFD3] dark:border-dk-border px-2.5 py-0.5 rounded-full">
                {sentByOther ? t('inbox.agent') : t('inbox.you')}
              </span>
            )}
          </div>

          {/* Message bubble — 3 distinct Warm Editorial roles: Customer (white), AI Bot (sunlit cream), You/Staff (deep ink) */}
          <div
            className={`relative group min-w-0 ${
              sendFailed
                ? 'bg-red-50 dark:bg-red-950/40 text-red-900 dark:text-red-200 rounded-2xl rounded-br-sm border border-red-200 dark:border-red-900/50'
                : sendRetrying
                  ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-950 dark:text-amber-200 rounded-2xl rounded-br-sm border border-amber-200 dark:border-amber-900/50'
                : isBot
                  ? 'bg-[#FEF3C7]/85 dark:bg-amber-950/40 text-[#451A03] dark:text-amber-100 rounded-2xl rounded-br-sm border border-[#FDE68A] dark:border-amber-800/50'
                : isAgentMessage
                  ? 'bg-[#E85A1B] dark:bg-orange-600 text-white rounded-2xl rounded-br-sm'
                : 'bg-white dark:bg-dk-surface text-[#2C2825] dark:text-dk-text rounded-2xl rounded-bl-sm border border-[#ECE6DC] dark:border-dk-border'
            }`}
          >
            
            <div className="px-4 py-3 min-w-0">
              {isMediaCard && (
                <div className="space-y-1.5">
                  {mediaImageUrl ? (
                    <a href={linkHref} target="_blank" rel="noopener noreferrer" className="block">
                      <img
                        src={mediaImageUrl}
                        alt={mediaCaption || messageLabels[mediaKind]}
                        loading="lazy"
                        className="max-h-64 max-w-full rounded-2xl object-cover"
                      />
                    </a>
                  ) : (
                    <a
                      href={linkHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`flex items-center gap-2 text-sm font-medium underline hover:opacity-80 ${
                        sendFailed || sendRetrying ? 'text-red-700 dark:text-red-300' : isAgentMessage ? 'text-white/90' : 'text-primary-600 dark:text-primary-400'
                      }`}
                    >
                      <HiOutlinePaperClip className="w-4 h-4 shrink-0" />
                      <span className="break-words" style={{ overflowWrap: 'anywhere' }}>
                        {mediaKind === 'file' && mediaCaption ? mediaCaption : messageLabels[mediaKind]}
                      </span>
                      <span className="shrink-0 text-xs font-normal">
                        ({mediaKind === 'file' ? t('inbox.download') : t('inbox.openMedia')})
                      </span>
                    </a>
                  )}
                  {mediaImageUrl && mediaCaption && (
                    <p className="text-sm leading-snug break-words" style={{ overflowWrap: 'anywhere' }}>{mediaCaption}</p>
                  )}
                </div>
              )}

              {!isMediaCard && normalizedText && linkHref && (
                <div className="space-y-1.5">
                  {linkThumbUrl && (
                    <img
                      src={linkThumbUrl}
                      alt={normalizedContent.title || messageLabels.link}
                      className="max-h-32 w-full rounded-2xl object-cover"
                    />
                  )}
                  {normalizedContent.title && (
                    <p className="text-[15px] font-semibold leading-snug break-words" style={{ overflowWrap: 'anywhere' }}>
                      {normalizedContent.title}
                    </p>
                  )}
                  {normalizedContent.description && (
                    <p className={`text-sm leading-snug break-words ${
                      sendFailed || sendRetrying ? 'text-red-700/80 dark:text-red-300' : isAgentMessage ? 'text-white/80' : 'text-gray-500 dark:text-dk-text2'
                    }`} style={{ overflowWrap: 'anywhere' }}>
                      {normalizedContent.description}
                    </p>
                  )}
                  <a
                    href={linkHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`block break-all text-sm underline font-medium hover:opacity-80 transition-opacity ${
                      sendFailed || sendRetrying ? 'text-red-700 dark:text-red-300' : isAgentMessage ? 'text-white/90' : 'text-primary-600 dark:text-primary-400'
                    }`}
                  >
                    {linkHref}
                  </a>
                </div>
              )}

              {!isMediaCard && normalizedText && !linkHref && (
                renderTextWithLinks(normalizedText)
              )}
              
              <MessageAttachments attachments={attachments} messageRole={message.role} />
            </div>

            {/* Time and status */}
            <div className={`flex items-center gap-1.5 px-4 pb-2 ${isAgentMessage ? 'justify-end' : 'justify-start'}`}>
              <span className={`text-[11px] font-mono ${
                sendFailed || sendRetrying
                  ? 'text-red-500 dark:text-red-400'
                  : isBot
                    ? 'text-[#92400E]/75 dark:text-amber-300/75'
                    : isAgentMessage
                      ? 'text-white/70'
                      : 'text-[#8A847A] dark:text-dk-muted'
              }`}>
                {formatMessageTime(message.createdAt, locale)}
              </span>
              {isAgent && sendFailed && (
                <span title={sendState.error || t('inbox.sendFailed')} className="text-red-600 dark:text-red-400">
                  <HiExclamationCircle className="w-4 h-4" />
                </span>
              )}
              {isAgent && sendRetrying && (
                <span title={t('inbox.sendRetrying')} className="text-amber-600 dark:text-amber-400 text-[11px] font-medium">
                  {t('inbox.sendRetrying')}
                </span>
              )}
            </div>

            {isAgent && sendFailed && sendState.canRetry && onRetry && (
              <div className="px-4 pb-3">
                <button
                  type="button"
                  disabled={isRetryBusy}
                  onClick={() => onRetry(message)}
                  className="rounded-lg border border-red-300 dark:border-red-700 bg-white dark:bg-dk-surface px-3 py-1.5 text-xs font-semibold text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/60 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isRetryBusy ? t('inbox.retrying') : t('inbox.retrySend')}
                </button>
              </div>
            )}

          </div>
        </div>
      </div>
    </>
  );
};

const MessageThread = ({
  messages,
  isLoading,
  conversation,
  onRetry,
  retryingMessageId,
  currentUserId,
  hasMoreOlder = false,
  isLoadingOlder = false,
  onLoadOlder,
}) => {
  const { t } = useI18n();
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [searchResults, setSearchResults] = useState([]);
  const messagesEndRef = useRef(null);
  const containerRef = useRef(null);
  const searchInputRef = useRef(null);
  const messageLabels = useMemo(() => ({
    sticker: t('inbox.messageSticker'),
    groupEvent: t('inbox.messageGroupEvent'),
    link: t('inbox.messageLink'),
    call: t('inbox.messageCall'),
    zaloEvent: t('inbox.messageZaloEvent'),
    image: t('inbox.previewImage'),
    gif: t('inbox.previewGif'),
    video: t('inbox.previewVideo'),
    file: t('inbox.previewFile'),
    voice: t('inbox.previewVoice'),
    location: t('inbox.previewLocation'),
  }), [t]);

  const rawVisitorInfo = conversation?.visitor_info || conversation?.visitorInfo || {};
  const visitorInfo = typeof rawVisitorInfo === 'string'
    ? JSON.parse(rawVisitorInfo || '{}')
    : rawVisitorInfo;
  
  const isGroupConversation = 
    conversation?.isGroup === true ||
    visitorInfo.is_group === true ||
    visitorInfo.isGroup === true ||
    visitorInfo.source === 'zalo_group' ||
    String(conversation?.visitor_name || conversation?.visitorName || '').startsWith('Nhóm ');
  
  const isGroupChannel = conversation?.channel === 'zalo_group' || conversation?.channel === 'zalo_personal';

  useEffect(() => {
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      const results = messages
        .map((msg, index) => ({ ...msg, index }))
        .filter(msg => getMessagePreviewText(msg.content, messageLabels).toLowerCase().includes(query));
      setSearchResults(results);
      
      if (results.length > 0) {
        setTimeout(() => {
          const element = containerRef.current?.querySelector(`[data-msg-index="${results[0].index}"]`);
          element?.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
        }, 100);
      }
    } else {
      setSearchResults([]);
    }
  }, [searchQuery, messages, messageLabels]);

  // H-01: tải tin cũ hơn thì chèn lên ĐẦU danh sách — giữ nguyên vị trí đang đọc thay vì nhảy xuống cuối.
  const olderScrollSnapshotRef = useRef(null);
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const snapshot = olderScrollSnapshotRef.current;
    if (snapshot) {
      olderScrollSnapshotRef.current = null;
      el.scrollTop = el.scrollHeight - snapshot.height + snapshot.top;
      return;
    }
    el.scrollTop = el.scrollHeight;
  }, [messages]);

  const handleLoadOlder = async () => {
    const el = containerRef.current;
    olderScrollSnapshotRef.current = el ? { height: el.scrollHeight, top: el.scrollTop } : null;
    const loaded = await onLoadOlder?.();
    if (!loaded) olderScrollSnapshotRef.current = null;
  };

  const messagesWithDate = messages.map((msg, index) => {
    const prevMsg = messages[index - 1];
    const showDate = !prevMsg || !isSameDay(prevMsg.createdAt, msg.createdAt);
    return { ...msg, showDate };
  });

  const toggleSearch = () => {
    setShowSearch(!showSearch);
    if (showSearch) {
      setSearchQuery('');
      setSearchResults([]);
    }
  };

  if (isLoading) {
    return (
      <div className="h-full min-h-0 flex items-center justify-center">
        <div className="text-center">
          <div className="w-14 h-14 border-[3px] border-primary-500 border-t-transparent rounded-full mx-auto mb-4 animate-spin"></div>
          <p className="text-gray-500 dark:text-dk-text2 font-medium">{t('inbox.loadingMessages')}</p>
        </div>
      </div>
    );
  }

  if (messages.length === 0) {
    return (
      <div className="h-full min-h-0 flex items-center justify-center">
        <div className="text-center p-8">
          <div className="w-20 h-20 mx-auto mb-4 rounded-3xl bg-gray-100 dark:bg-dk-raised flex items-center justify-center">
            <span className="text-4xl">💬</span>
          </div>
          <p className="text-lg font-semibold text-gray-700 dark:text-dk-text">{t('inbox.noMessages')}</p>
          <p className="text-sm text-gray-400 dark:text-dk-text2 mt-2">{t('inbox.startConversation')}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="grid h-full min-h-0 min-w-0 grid-rows-[auto,minmax(0,1fr)] overflow-hidden">
      {/* Search bar — ẩn mặc định, nút kính lúp ở góc mở/đóng (H-29) */}
      <div className={`bg-white dark:bg-dk-surface border-b border-gray-100 dark:border-dk-border flex-shrink-0 ${showSearch ? 'px-5 py-3' : 'px-5 py-1.5'}`}>
        <div className="flex items-center gap-3">
          {showSearch ? (
            <>
              <div className="relative flex-1">
                <HiSearch className="absolute left-3.5 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400 dark:text-dk-muted" />
                <input
                  ref={searchInputRef}
                  autoFocus
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t('inbox.searchMessages')}
                  className="w-full pl-10 pr-10 py-2.5 bg-gray-50 dark:bg-dk-inset border border-gray-200 dark:border-dk-border dark:text-dk-text dark:placeholder-dk-muted rounded-xl text-sm focus:outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 transition-all"
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery('')}
                    className="absolute right-3 top-1/2 transform -translate-y-1/2 p-1 text-gray-400 dark:text-dk-muted hover:text-gray-600 dark:hover:text-dk-text hover:bg-gray-200 dark:hover:bg-dk-strong rounded-lg transition-all"
                  >
                    <HiX className="w-4 h-4" />
                  </button>
                )}
              </div>
              {searchResults.length > 0 && (
                <span className="text-xs font-semibold text-primary-600 dark:text-primary-400 bg-primary-50 dark:bg-primary-950/40 px-3.5 py-2 rounded-xl">
                  {searchResults.length} {t('inbox.results')}
                </span>
              )}
            </>
          ) : (
            <div className="flex-1" />
          )}
          <button
            onClick={toggleSearch}
            aria-label={t('inbox.searchMessages')}
            title={t('inbox.searchMessages')}
            className={`p-2.5 rounded-xl transition-all ${
              showSearch ? 'text-primary-600 dark:text-primary-400 bg-primary-50 dark:bg-primary-950/40 shadow-sm' : 'text-gray-400 dark:text-dk-text2 hover:bg-gray-100 dark:hover:bg-dk-raised'
            }`}
          >
            {showSearch ? <HiX className="w-5 h-5" /> : <HiSearch className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Messages */}
      <div ref={containerRef} className="h-full min-h-0 min-w-0 overflow-y-scroll overscroll-contain px-5 py-4 [scrollbar-gutter:stable]">
        {hasMoreOlder && onLoadOlder && (
          <div className="flex justify-center pb-4">
            <button
              type="button"
              onClick={handleLoadOlder}
              disabled={isLoadingOlder}
              className="rounded-full border border-gray-200 dark:border-dk-border bg-white dark:bg-dk-raised px-4 py-1.5 text-xs font-semibold text-primary-600 dark:text-primary-400 shadow-sm hover:bg-primary-50 dark:hover:bg-dk-strong disabled:opacity-60"
            >
              {isLoadingOlder ? t('common.loading') : t('inbox.loadOlderMessages')}
            </button>
          </div>
        )}
        {messagesWithDate.map((msg, index) => {
          const isHighlighted = searchResults.some(r => r.index === index);
          return (
            <div 
              key={msg.id || index} 
              data-msg-index={index}
              className={isHighlighted ? 'bg-primary-50/50 dark:bg-primary-950/40 rounded-2xl -mx-4 px-4 py-2 my-2' : ''}
            >
              <MessageBubble
                message={msg}
                isOwn={msg.role === 'agent'}
                showDate={msg.showDate}
                isGroupConversation={isGroupConversation}
                isGroupChannel={isGroupChannel}
                conversation={conversation}
                onRetry={onRetry}
                retryingMessageId={retryingMessageId}
                messageLabels={messageLabels}
                currentUserId={currentUserId}
              />
            </div>
          );
        })}
        <div ref={messagesEndRef} data-messages-end />
      </div>
    </div>
  );
};

export default MessageThread;
