import { useState, useEffect, useRef, useMemo } from 'react';
import {
  HiPaperAirplane,
  HiPaperClip,
  HiX,
  HiOutlineEmojiHappy,
  HiOutlinePhotograph,
  HiDocument,
  HiOutlineLightningBolt,
  HiOutlineChatAlt2,
  HiOutlinePlus,
  HiOutlineTrash,
  HiOutlineQrcode,
} from 'react-icons/hi';
import toast from 'react-hot-toast';
import { useI18n } from '../../i18n';
import useStorageQuota from '../storage/useStorageQuota';
import { validateFilesBeforeUpload, getUploadValidationErrorMessage } from '../storage/validateUpload';
import { notifyStorageQuotaRefresh } from '../storage/storageEvents';
import VoiceDictationButton from '../ai/components/VoiceDictationButton';
import VietQrModal from './VietQrModal';

const EMOJI_GROUPS = [
  { name: '😊', emojis: ['😀', '😃', '😄', '😁', '😆', '😅', '🤣', '😂', '🙂', '😊', '😇', '🥰', '😍', '🤩', '😘', '😗', '😚', '😋', '😛', '😜', '🤪', '😝'] },
  { name: '👋', emojis: ['👋', '🤚', '🖐️', '✋', '🖖', '👌', '🤌', '🤏', '✌️', '🤞', '🤟', '🤘', '🤙', '👈', '👉', '👆', '🖕', '👇', '☝️', '👍', '👎'] },
  { name: '❤️', emojis: ['❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍', '🤎', '💔', '❣️', '💕', '💞', '💓', '💗', '💖', '💘', '💝', '💟'] },
  { name: '🎉', emojis: ['🎉', '🎊', '🎈', '🎁', '🎀', '🏆', '🥇', '🥈', '🥉', '🏅', '🎖️', '🎗️', '🎟️', '🎫'] },
];

const DEFAULT_QUICK_REPLIES = [
  {
    id: 'greeting',
    shortcut: 'chao',
    label: 'Chào hỏi & hỗ trợ',
    content: 'Chào anh/chị, em có thể hỗ trợ thông tin gì cho mình hôm nay ạ?',
  },
  {
    id: 'pricing',
    shortcut: 'banggia',
    label: 'Gửi bảng giá',
    content: 'Dạ em gửi anh/chị thông tin chi tiết và bảng giá ưu đãi hiện tại ạ:',
  },
  {
    id: 'phone',
    shortcut: 'sdt',
    label: 'Xin SĐT tư vấn',
    content: 'Anh/chị cho em xin số điện thoại để bộ phận tư vấn liên hệ hỗ trợ nhanh nhất ạ.',
  },
  {
    id: 'confirm',
    shortcut: 'hen',
    label: 'Xác nhận lịch hẹn',
    content: 'Dạ bên em đã ghi nhận thông tin của anh/chị. Cảm ơn anh/chị đã tin tưởng!',
  },
  {
    id: 'followup',
    shortcut: 'cho',
    label: 'Hẹn phản hồi',
    content: 'Em đang kiểm tra thông tin này và sẽ phản hồi anh/chị trong ít phút nữa ạ.',
  },
];

// `allowAttachments=false`: kênh Hộp thư chưa gửi được tệp (Telegram, WhatsApp QR) — ẩn nút đính kèm.
const ReplyInput = ({
  onSend,
  disabled,
  placeholder,
  replyingTo,
  onCancelReply,
  allowAttachments = true,
  quickReplies = null,
  onSaveQuickReplies = null,
  onSuggestReplies = null,
  visitorName = '',
  onMarkWaitingPayment = null,
}) => {
  const { t, locale } = useI18n();
  const [message, setMessage] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showQuickReplies, setShowQuickReplies] = useState(false);
  const [showAddReplyForm, setShowAddReplyForm] = useState(false);
  const [newReply, setNewReply] = useState({ shortcut: '', label: '', content: '' });
  const [savingReplies, setSavingReplies] = useState(false);
  const [showFileMenu, setShowFileMenu] = useState(false);
  const [uploadedFiles, setUploadedFiles] = useState([]);
  const [aiSuggestions, setAiSuggestions] = useState([]);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);
  const [showVietQr, setShowVietQr] = useState(false);
  const { usage: storageQuota } = useStorageQuota();
  const textareaRef = useRef(null);
  const quickReplyRef = useRef(null);
  const fileInputRef = useRef(null);
  const imageInputRef = useRef(null);
  const pickerRef = useRef(null);

  const placeholderText = placeholder || t('inbox.typeMessage') || 'Nhập tin nhắn hoặc gõ / để chọn mẫu nhanh...';

  const replyList = useMemo(
    () => (Array.isArray(quickReplies) && quickReplies.length > 0 ? quickReplies : DEFAULT_QUICK_REPLIES),
    [quickReplies]
  );

  // Slash command `/` filtering when user starts typing with `/`
  const slashQuery = message.startsWith('/') ? message.slice(1).trim().toLowerCase() : null;
  const slashMatches = useMemo(() => {
    if (slashQuery === null) return [];
    if (!slashQuery) return replyList;
    return replyList.filter(
      (item) =>
        (item.shortcut || '').toLowerCase().includes(slashQuery) ||
        (item.label || '').toLowerCase().includes(slashQuery) ||
        (item.content || '').toLowerCase().includes(slashQuery)
    );
  }, [slashQuery, replyList]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (pickerRef.current && !pickerRef.current.contains(event.target)) {
        setShowEmojiPicker(false);
      }
    };
    if (showEmojiPicker) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showEmojiPicker]);

  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = Math.min(textareaRef.current.scrollHeight, 120) + 'px';
    }
  }, [message]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if ((!message.trim() && uploadedFiles.length === 0) || isSending || disabled) return;

    setIsSending(true);
    try {
      await onSend(message.trim(), replyingTo, uploadedFiles);
      if (uploadedFiles.length > 0) {
        notifyStorageQuotaRefresh();
      }
      setMessage('');
      setUploadedFiles([]);
      setAiSuggestions([]);
      if (textareaRef.current) {
        textareaRef.current.style.height = 'auto';
      }
      if (onCancelReply) {
        onCancelReply();
      }
    } catch (err) {
      console.error('Failed to send message:', err);
    } finally {
      setIsSending(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Escape') {
      setShowQuickReplies(false);
      setShowEmojiPicker(false);
      setShowFileMenu(false);
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(e);
    }
  };

  const addEmoji = (emoji) => {
    setMessage((prev) => prev + emoji);
    textareaRef.current?.focus();
  };

  const applyQuickReply = (textValue, replaceSlash = false) => {
    setMessage((prev) => {
      if (replaceSlash || prev.startsWith('/')) return textValue;
      return prev.trim() ? `${prev.trimEnd()} ${textValue}` : textValue;
    });
    setShowQuickReplies(false);
    textareaRef.current?.focus();
  };

  const handleAddQuickReply = async () => {
    if (!onSaveQuickReplies) return;
    if (!newReply.content.trim()) {
      toast.error('Vui lòng nhập nội dung mẫu trả lời');
      return;
    }
    setSavingReplies(true);
    try {
      const nextList = [
        ...replyList,
        {
          shortcut: newReply.shortcut.trim() || `mau${replyList.length + 1}`,
          label: newReply.label.trim() || `Mẫu ${replyList.length + 1}`,
          content: newReply.content.trim(),
        },
      ];
      await onSaveQuickReplies(nextList);
      setNewReply({ shortcut: '', label: '', content: '' });
      setShowAddReplyForm(false);
      toast.success('Đã lưu mẫu trả lời nhanh');
    } catch {
      toast.error('Không thể lưu mẫu trả lời nhanh');
    } finally {
      setSavingReplies(false);
    }
  };

  const handleDeleteQuickReply = async (index) => {
    if (!onSaveQuickReplies) return;
    setSavingReplies(true);
    try {
      const nextList = replyList.filter((_, idx) => idx !== index);
      await onSaveQuickReplies(nextList);
      toast.success('Đã xoá mẫu trả lời nhanh');
    } catch {
      toast.error('Không thể xoá mẫu trả lời nhanh');
    } finally {
      setSavingReplies(false);
    }
  };

  const handleRequestSuggestions = async () => {
    if (!onSuggestReplies || loadingSuggestions) return;
    setLoadingSuggestions(true);
    try {
      const list = await onSuggestReplies();
      setAiSuggestions(Array.isArray(list) ? list : []);
    } catch {
      toast.error('Không thể tạo gợi ý câu trả lời lúc này');
    } finally {
      setLoadingSuggestions(false);
    }
  };

  const handleFileSelect = (e, type) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    const validation = validateFilesBeforeUpload(files, storageQuota);
    if (!validation.ok) {
      toast.error(getUploadValidationErrorMessage(validation, t, locale));
      return;
    }

    const newFiles = files.map((file) => ({
      id: Date.now() + Math.random(),
      file,
      name: file.name,
      size: file.size,
      type: file.type,
      preview: type === 'image' ? URL.createObjectURL(file) : null,
    }));

    setUploadedFiles((prev) => [...prev, ...newFiles]);
    setShowFileMenu(false);
  };

  const removeFile = (fileId) => {
    setUploadedFiles((prev) => {
      const file = prev.find((f) => f.id === fileId);
      if (file?.preview) {
        URL.revokeObjectURL(file.preview);
      }
      return prev.filter((f) => f.id !== fileId);
    });
  };

  const getReplyPreview = () => {
    if (!replyingTo) return null;
    const content = replyingTo.content || '';
    const maxLength = 60;
    return content.length > maxLength ? content.substring(0, maxLength) + '...' : content;
  };

  const formatSize = (bytes) => {
    if (!bytes) return '';
    const units = ['B', 'KB', 'MB', 'GB'];
    let unitIndex = 0;
    let size = bytes;
    while (size >= 1024 && unitIndex < units.length - 1) {
      size /= 1024;
      unitIndex++;
    }
    return `${size.toFixed(1)} ${units[unitIndex]}`;
  };

  const canSend = (message.trim() || uploadedFiles.length > 0) && !isSending && !disabled;

  return (
    <form
      onSubmit={handleSubmit}
      className="shrink-0 border-t border-[#ECE6DC] dark:border-dk-border px-3 sm:px-4 py-3 bg-white dark:bg-dk-surface relative"
    >
      {/* Slash command `/` popup */}
      {slashQuery !== null && slashMatches.length > 0 && (
        <div className="absolute bottom-full left-3 right-3 sm:left-4 sm:right-auto sm:w-96 mb-2 bg-white dark:bg-dk-surface rounded-2xl border border-[#ECE6DC] dark:border-dk-border shadow-lg z-30 overflow-hidden">
          <div className="px-3.5 py-2 border-b border-[#F0EAE0] dark:border-dk-border flex items-center justify-between text-[11px] font-semibold text-[#66625B] dark:text-dk-text2">
            <span>Mẫu trả lời nhanh ({slashMatches.length})</span>
            <span className="font-mono text-[10px]">Esc để đóng</span>
          </div>
          <div className="max-h-52 overflow-y-auto p-1.5 space-y-0.5">
            {slashMatches.map((item, idx) => (
              <button
                key={item.id || idx}
                type="button"
                onClick={() => applyQuickReply(item.content, true)}
                className="w-full text-left px-3 py-2 rounded-xl hover:bg-[#FBF8F3] dark:hover:bg-dk-raised transition-colors"
              >
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-[#FEF3C7] dark:bg-orange-950/40 text-[#9A3412] dark:text-orange-300">
                    /{item.shortcut}
                  </span>
                  <span className="text-xs font-semibold text-[#2C2825] dark:text-dk-text truncate">
                    {item.label}
                  </span>
                </div>
                <p className="text-[11px] text-[#66625B] dark:text-dk-text2 line-clamp-1 mt-0.5">
                  {item.content}
                </p>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* AI Smart Reply Suggestions Strip */}
      {aiSuggestions.length > 0 && (
        <div className="mb-2.5 p-2.5 rounded-2xl bg-[#FBF8F3] dark:bg-dk-raised border border-[#ECE6DC] dark:border-dk-border">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-[11px] font-semibold text-[#9A3412] dark:text-orange-300">
              Gợi ý câu trả lời (bấm để điền vào ô nhập, không tự gửi):
            </span>
            <button
              type="button"
              onClick={() => setAiSuggestions([])}
              className="p-0.5 text-[#78726A] hover:text-[#2C2825] dark:hover:text-dk-text"
              aria-label="Đóng gợi ý"
            >
              <HiX className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {aiSuggestions.map((s, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  setMessage(s.text);
                  setAiSuggestions([]);
                  textareaRef.current?.focus();
                }}
                className="text-left px-3 py-1.5 rounded-xl bg-white dark:bg-dk-surface border border-[#E5DDD0] dark:border-dk-border hover:border-[#E85A1B] text-xs transition-colors max-w-full"
              >
                <span className="font-semibold text-[#E85A1B] dark:text-orange-400 mr-1.5">
                  {s.title}:
                </span>
                <span className="text-[#2B2926] dark:text-dk-text line-clamp-1">{s.text}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Smart Assist Toolbar */}
      {onSuggestReplies && (
        <div className="mb-2 flex items-center gap-2 overflow-x-auto pb-0.5">
          <button
            type="button"
            disabled={loadingSuggestions || disabled}
            onClick={handleRequestSuggestions}
            className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FEF3C7]/80 dark:bg-orange-950/40 border border-[#FDE68A] dark:border-orange-800/50 text-[#9A3412] dark:text-orange-300 hover:bg-[#FEF3C7] text-[11px] font-semibold transition-colors disabled:opacity-50"
          >
            <HiOutlineChatAlt2 className="w-3.5 h-3.5" />
            <span>{loadingSuggestions ? 'Đang tạo gợi ý...' : 'Gợi ý trả lời'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setShowQuickReplies((prev) => !prev);
              setShowEmojiPicker(false);
              setShowFileMenu(false);
            }}
            className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FBF8F3] dark:bg-dk-raised border border-[#ECE6DC] dark:border-dk-border text-[#524E47] dark:text-dk-text2 hover:border-[#D9CFC0] text-[11px] font-semibold transition-colors"
          >
            <HiOutlineLightningBolt className="w-3.5 h-3.5 text-[#E85A1B]" />
            <span>Mẫu nhanh (/)</span>
          </button>
          <button
            type="button"
            onClick={() => setShowVietQr(true)}
            className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FBF8F3] dark:bg-dk-raised border border-[#ECE6DC] dark:border-dk-border text-[#524E47] dark:text-dk-text2 hover:border-[#E85A1B] hover:text-[#E85A1B] dark:hover:text-orange-400 text-[11px] font-semibold transition-colors"
          >
            <HiOutlineQrcode className="w-3.5 h-3.5 text-[#E85A1B]" />
            <span>Gửi QR thanh toán</span>
          </button>
        </div>
      )}

      {/* Reply preview */}
      {replyingTo && (
        <div className="mb-2.5 p-2.5 bg-[#FBF8F3] dark:bg-dk-raised border border-[#ECE6DC] dark:border-dk-border rounded-xl flex items-center justify-between">
          <div className="flex items-center gap-2.5 flex-1 min-w-0">
            <div className="w-1 h-8 bg-[#E85A1B] rounded-full" />
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-[#E85A1B] dark:text-orange-400">
                {replyingTo.role === 'agent' ? (t('inbox.you') || 'Bạn') : (t('inbox.customer') || 'Khách hàng')}
              </p>
              <p className="text-xs text-[#66625B] dark:text-dk-text2 truncate">{getReplyPreview()}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancelReply}
            className="p-1.5 text-[#8A847A] hover:text-[#2C2825] dark:hover:text-dk-text rounded-lg"
            title={t('common.cancel') || 'Hủy'}
          >
            <HiX className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Uploaded files preview */}
      {uploadedFiles.length > 0 && (
        <div className="mb-2.5 flex flex-wrap gap-2">
          {uploadedFiles.map((file) => (
            <div
              key={file.id}
              className="relative group flex items-center gap-2 p-2 bg-[#FBF8F3] dark:bg-dk-raised border border-[#ECE6DC] dark:border-dk-border rounded-xl"
            >
              {file.type.startsWith('image/') ? (
                <img src={file.preview} alt={file.name} className="w-11 h-11 rounded-lg object-cover" />
              ) : (
                <div className="w-11 h-11 rounded-lg bg-[#F4EFE6] dark:bg-dk-strong flex items-center justify-center text-[#524E47] dark:text-dk-text">
                  <HiDocument className="w-5 h-5" />
                </div>
              )}
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-[#2C2825] dark:text-dk-text truncate max-w-[110px]">
                  {file.name}
                </p>
                <p className="text-[11px] text-[#78726A] dark:text-dk-muted">{formatSize(file.size)}</p>
              </div>
              <button
                type="button"
                onClick={() => removeFile(file.id)}
                className="p-1 text-[#8A847A] hover:text-red-500 rounded-lg transition-colors"
              >
                <HiX className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Input row */}
      <div className="flex items-end gap-2">
        {/* File attachment menu */}
        {allowAttachments && (
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowFileMenu(!showFileMenu)}
              className="p-2.5 text-[#78726A] hover:text-[#2C2825] dark:hover:text-dk-text hover:bg-[#F4EFE6] dark:hover:bg-dk-raised rounded-xl transition-colors"
              title={t('inbox.attachments') || 'Đính kèm'}
            >
              <HiPaperClip className="w-5 h-5" />
            </button>

            {showFileMenu && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setShowFileMenu(false)} />
                <div className="absolute bottom-full left-0 mb-2 w-52 bg-white dark:bg-dk-raised rounded-2xl shadow-xl border border-[#ECE6DC] dark:border-dk-border z-20 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => imageInputRef.current?.click()}
                    className="w-full flex items-center gap-3 px-4 py-3 hover:bg-[#FBF8F3] dark:hover:bg-dk-surface transition-colors"
                  >
                    <HiOutlinePhotograph className="w-5 h-5 text-[#E85A1B]" />
                    <span className="text-sm font-medium text-[#2C2825] dark:text-dk-text">
                      {t('inbox.uploadImage') || 'Gửi hình ảnh'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full flex items-center gap-3 px-4 py-3 hover:bg-[#FBF8F3] dark:hover:bg-dk-surface transition-colors"
                  >
                    <HiDocument className="w-5 h-5 text-sky-600 dark:text-sky-400" />
                    <span className="text-sm font-medium text-[#2C2825] dark:text-dk-text">
                      {t('inbox.uploadFile') || 'Gửi tệp đính kèm'}
                    </span>
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {allowAttachments && (
          <>
            <input
              ref={imageInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => handleFileSelect(e, 'image')}
            />
            <input
              ref={fileInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => handleFileSelect(e, 'file')}
            />
          </>
        )}

        {/* Emoji picker */}
        <div className="relative" ref={pickerRef}>
          <button
            type="button"
            onClick={() => setShowEmojiPicker(!showEmojiPicker)}
            className="p-2.5 text-[#78726A] hover:text-[#2C2825] dark:hover:text-dk-text hover:bg-[#F4EFE6] dark:hover:bg-dk-raised rounded-xl transition-colors"
            title="Emoji"
          >
            <HiOutlineEmojiHappy className="w-5 h-5" />
          </button>

          {showEmojiPicker && (
            <div className="absolute bottom-full left-0 mb-2 w-72 sm:w-80 bg-white dark:bg-dk-raised rounded-2xl shadow-xl border border-[#ECE6DC] dark:border-dk-border z-20 overflow-hidden">
              <div className="p-2.5 border-b border-[#F0EAE0] dark:border-dk-border flex gap-2 overflow-x-auto">
                {EMOJI_GROUPS.map((group, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => addEmoji(group.emojis[0])}
                    className="p-1.5 hover:bg-[#FBF8F3] dark:hover:bg-dk-surface rounded-xl text-lg"
                    title={group.name}
                  >
                    {group.name}
                  </button>
                ))}
              </div>
              <div className="p-3 max-h-48 overflow-y-auto">
                {EMOJI_GROUPS.map((group, idx) => (
                  <div key={idx} className="mb-3">
                    <p className="text-xs font-semibold text-[#8A847A] dark:text-dk-text2 mb-1.5">{group.name}</p>
                    <div className="flex flex-wrap gap-1">
                      {group.emojis.map((emoji, eIdx) => (
                        <button
                          key={eIdx}
                          type="button"
                          onClick={() => addEmoji(emoji)}
                          className="p-1.5 hover:bg-[#FBF8F3] dark:hover:bg-dk-surface rounded-lg text-lg"
                        >
                          {emoji}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Quick replies popup anchor (when toolbar button or icon is clicked) */}
        <div className="relative" ref={quickReplyRef}>
          {!onSuggestReplies && (
            <button
              type="button"
              onClick={() => {
                setShowQuickReplies((prev) => !prev);
                setShowEmojiPicker(false);
                setShowFileMenu(false);
              }}
              className={`p-2.5 rounded-xl transition-colors ${
                showQuickReplies
                  ? 'text-[#E85A1B] bg-[#FEF3C7]'
                  : 'text-[#78726A] hover:text-[#2C2825] dark:hover:text-dk-text hover:bg-[#F4EFE6] dark:hover:bg-dk-raised'
              }`}
              title={locale === 'en' ? 'Quick replies' : 'Mẫu trả lời nhanh'}
            >
              <HiOutlineLightningBolt className="w-5 h-5" />
            </button>
          )}

          {showQuickReplies && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setShowQuickReplies(false)} />
              <div className="absolute bottom-full left-0 mb-2 w-80 sm:w-96 bg-white dark:bg-dk-surface rounded-2xl shadow-xl border border-[#ECE6DC] dark:border-dk-border z-20 overflow-hidden">
                <div className="px-3.5 py-2.5 border-b border-[#F0EAE0] dark:border-dk-border flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#2C2825] dark:text-dk-text flex items-center gap-1.5">
                    <HiOutlineLightningBolt className="w-3.5 h-3.5 text-[#E85A1B]" />
                    Mẫu trả lời nhanh của shop
                  </span>
                  {onSaveQuickReplies && (
                    <button
                      type="button"
                      onClick={() => setShowAddReplyForm((v) => !v)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#E85A1B] hover:underline"
                    >
                      <HiOutlinePlus className="w-3.5 h-3.5" />
                      {showAddReplyForm ? 'Đóng' : 'Thêm mẫu'}
                    </button>
                  )}
                </div>

                {showAddReplyForm && onSaveQuickReplies && (
                  <div className="p-3 bg-[#FBF8F3] dark:bg-dk-raised border-b border-[#ECE6DC] dark:border-dk-border space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={newReply.shortcut}
                        onChange={(e) => setNewReply((p) => ({ ...p, shortcut: e.target.value }))}
                        placeholder="Lệnh tắt (vd: stk)"
                        className="px-2.5 py-1.5 text-xs rounded-lg border border-[#E5DDD0] dark:border-dk-border bg-white dark:bg-dk-inset text-[#2C2825] dark:text-dk-text"
                      />
                      <input
                        type="text"
                        value={newReply.label}
                        onChange={(e) => setNewReply((p) => ({ ...p, label: e.target.value }))}
                        placeholder="Tên mẫu (vd: Số tài khoản)"
                        className="px-2.5 py-1.5 text-xs rounded-lg border border-[#E5DDD0] dark:border-dk-border bg-white dark:bg-dk-inset text-[#2C2825] dark:text-dk-text"
                      />
                    </div>
                    <textarea
                      rows={2}
                      value={newReply.content}
                      onChange={(e) => setNewReply((p) => ({ ...p, content: e.target.value }))}
                      placeholder="Nội dung tin nhắn mẫu..."
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#E5DDD0] dark:border-dk-border bg-white dark:bg-dk-inset text-[#2C2825] dark:text-dk-text resize-none"
                    />
                    <button
                      type="button"
                      disabled={savingReplies}
                      onClick={handleAddQuickReply}
                      className="w-full py-1.5 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] text-white text-xs font-semibold disabled:opacity-50"
                    >
                      {savingReplies ? 'Đang lưu...' : 'Lưu mẫu này'}
                    </button>
                  </div>
                )}

                <div className="p-1.5 max-h-60 overflow-y-auto space-y-0.5">
                  {replyList.map((item, idx) => (
                    <div
                      key={item.id || idx}
                      className="flex items-start gap-1 rounded-xl hover:bg-[#FBF8F3] dark:hover:bg-dk-raised transition-colors group"
                    >
                      <button
                        type="button"
                        onClick={() => applyQuickReply(item.content)}
                        className="flex-1 text-left px-3 py-2 min-w-0"
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#FEF3C7] dark:bg-orange-950/40 text-[#9A3412] dark:text-orange-300">
                            /{item.shortcut || `mau${idx + 1}`}
                          </span>
                          <p className="text-xs font-semibold text-[#2C2825] dark:text-dk-text truncate">
                            {item.label}
                          </p>
                        </div>
                        <p className="text-[11px] text-[#66625B] dark:text-dk-text2 line-clamp-2 mt-0.5">
                          {item.content}
                        </p>
                      </button>
                      {onSaveQuickReplies && !item.isDefault && (
                        <button
                          type="button"
                          onClick={() => handleDeleteQuickReply(idx)}
                          className="p-2 text-[#8A847A] hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity"
                          title="Xoá mẫu"
                        >
                          <HiOutlineTrash className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Text input */}
        <div className="flex-1 relative">
          <textarea
            ref={textareaRef}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={placeholderText}
            disabled={disabled || isSending}
            rows={1}
            className="w-full px-4 py-2.5 bg-[#FBF8F3] dark:bg-dk-inset border border-[#E5DDD0] dark:border-dk-border rounded-2xl resize-none focus:outline-none focus:bg-white dark:focus:bg-dk-surface focus:border-[#E85A1B] disabled:opacity-60 disabled:cursor-not-allowed text-sm text-[#2C2825] dark:text-dk-text placeholder-[#9A948A] dark:placeholder-dk-muted"
            style={{ minHeight: '44px', maxHeight: '120px' }}
          />
        </div>

        {/* Voice input button (Vietnamese vi-VN, auto-hides if unsupported) */}
        <VoiceDictationButton
          disabled={disabled || isSending}
          onTranscript={(text) => {
            setMessage((prev) => (prev.trim() ? `${prev.trimEnd()} ${text}` : text));
            textareaRef.current?.focus();
          }}
        />

        {/* Send button */}
        <button
          type="submit"
          disabled={!canSend}
          className={`px-4 py-2.5 rounded-full transition-colors min-w-[44px] min-h-[44px] inline-flex items-center justify-center gap-1.5 font-semibold text-xs ${
            canSend
              ? 'bg-[#E85A1B] hover:bg-[#D14C12] dark:bg-orange-500 dark:hover:bg-orange-600 text-white shadow-sm'
              : 'bg-[#F3EFE8] dark:bg-dk-raised text-[#9A948A] dark:text-dk-muted cursor-not-allowed'
          }`}
          title={t('inbox.send') || 'Gửi tin nhắn'}
        >
          {isSending ? (
            <svg className="animate-spin w-4 h-4" fill="none" viewBox="0 0 24 24">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
            </svg>
          ) : (
            <HiPaperAirplane className="w-4 h-4 rotate-90" />
          )}
        </button>
      </div>

      <VietQrModal
        open={showVietQr}
        onClose={() => setShowVietQr(false)}
        visitorName={visitorName}
        onMarkWaitingPayment={onMarkWaitingPayment}
        onInsertMessage={(text) => {
          setMessage(text);
          textareaRef.current?.focus();
        }}
      />
    </form>
  );
};

export default ReplyInput;
