import { useState, useRef, useCallback, forwardRef, useImperativeHandle } from 'react';
import { HiOutlinePaperAirplane, HiOutlinePaperClip, HiOutlineX } from 'react-icons/hi';
import toast from 'react-hot-toast';
import { useI18n } from '../../../i18n';
import api from '../../../services/api';
import useStorageQuota from '../../storage/useStorageQuota';
import { validateFilesBeforeUpload, getUploadValidationErrorMessage } from '../../storage/validateUpload';
import { notifyStorageQuotaRefresh } from '../../storage/storageEvents';
import {
  LANDING_AI_HINT_RATIO,
  LANDING_AI_INSTRUCTION_MAX_CHARS,
} from '../utils/landingAiInputLimits.js';

/**
 * Composer input cho chat panel:
 * - Enter để gửi, Shift+Enter để xuống dòng
 * - Đính kèm ảnh (.png,.jpg,.jpeg,.webp,.gif,.heic,.heif) hoặc tài liệu (.pdf,.docx,.doc,.pptx,.xlsx,.xls,.txt,.csv)
 * - Tải lên /uploads/temp với hạn mức lưu trữ
 * - Nếu chỉ có file mà không có prompt, tự điền filesOnlyPrompt
 * - Disabled khi isStreaming hoặc isUploading
 * - `maxLength`: trần ký tự (B-2) — mặc định là trần của lượt SỬA trang; ô tạo trang mới truyền trần lớn hơn.
 */
const ChatComposer = forwardRef(function ChatComposer({
  onSend,
  disabled = false,
  isCentered = false,
  maxLength = LANDING_AI_INSTRUCTION_MAX_CHARS,
}, ref) {
  const tc = useI18n('landingCanvas.chat');
  const { t, locale } = useI18n();
  const { usage: storageQuota } = useStorageQuota();

  const [value, setValue] = useState('');
  const [uploadedFiles, setUploadedFiles] = useState([]);
  const [isUploading, setIsUploading] = useState(false);

  const textareaRef = useRef(null);
  const fileInputRef = useRef(null);

  // "Nhờ AI tạo" ở thẻ empty-state (PLAN_LANDING_DAN_HTML_CO_SAN_2026-09-13.md, Việc 2) cần focus
  // thẳng vào ô nhập chat — expose qua ref thay vì query DOM từ ngoài.
  useImperativeHandle(ref, () => ({
    focus: () => textareaRef.current?.focus(),
  }));

  const handleFileSelect = async (e) => {
    const rawFiles = Array.from(e.target.files || []);
    e.target.value = '';
    if (!rawFiles.length) return;

    const validation = validateFilesBeforeUpload(rawFiles, storageQuota);
    if (!validation.ok) {
      toast.error(getUploadValidationErrorMessage(validation, t, locale));
      return;
    }

    setIsUploading(true);
    try {
      const results = await Promise.all(
        rawFiles.map(async (file) => {
          const previewUrl = file.type.startsWith('image/') ? URL.createObjectURL(file) : null;
          const fd = new FormData();
          fd.append('file', file);
          const res = await api.post('/uploads/temp', fd, {
            headers: { 'Content-Type': 'multipart/form-data' },
          });
          return { ...res.data.data, previewUrl };
        })
      );
      setUploadedFiles((prev) => [...prev, ...results]);
      notifyStorageQuotaRefresh();
    } catch (err) {
      // Hiện đúng lý do server trả (ổ đĩa đang bảo vệ, hết dung lượng, quá nhiều lượt tải…) —
      // câu chung chung từng khiến sếp báo "không upload được" mà không ai biết vì sao (15/09).
      toast.error(err?.response?.data?.message || tc('uploadError') || 'Tải tệp lên thất bại');
    } finally {
      setIsUploading(false);
    }
  };

  const removeFile = (index) => {
    setUploadedFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSend = useCallback(() => {
    const trimmed = value.trim();
    const hasFiles = uploadedFiles.length > 0;
    if ((!trimmed && !hasFiles) || disabled || isUploading) return;

    const promptToSend = trimmed || tc('filesOnlyPrompt');
    onSend?.({ prompt: promptToSend, files: uploadedFiles });
    setValue('');
    setUploadedFiles([]);
    textareaRef.current?.focus();
  }, [value, uploadedFiles, disabled, isUploading, onSend, tc]);

  const handleKeyDown = useCallback(
    (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        handleSend();
      }
    },
    [handleSend]
  );

  const canSend = !disabled && !isUploading && (Boolean(value.trim()) || uploadedFiles.length > 0);
  const showLimitHint = value.length >= maxLength * LANDING_AI_HINT_RATIO;

  return (
    <div className="border-t border-[#ECE6DC] dark:border-dk-border p-3 shrink-0 bg-[#FBF8F3] dark:bg-dk-surface">
      {uploadedFiles.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-2">
          {uploadedFiles.map((f, i) => (
            <div
              key={f.tempId || i}
              className="flex items-center gap-1.5 bg-[#FFF4EE] dark:bg-orange-500/15 border border-[#F5CBB6] dark:border-orange-500/30 rounded-full px-2.5 py-1 text-xs text-[#2C2825] dark:text-dk-text"
            >
              {f.previewUrl ? (
                <img src={f.previewUrl} alt="" className="w-4 h-4 object-cover rounded-full shrink-0" />
              ) : (
                <HiOutlinePaperClip className="w-3.5 h-3.5 text-[#E85A1B] shrink-0" />
              )}
              <span className="truncate max-w-[140px] font-medium">{f.originalName || 'file'}</span>
              <button
                type="button"
                onClick={() => removeFile(i)}
                className="p-0.5 text-[#8A8177] hover:text-rose-500 transition-colors shrink-0"
                title={tc('removeFile')}
              >
                <HiOutlineX className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="rounded-2xl border border-[#E5DDD0] dark:border-dk-border bg-white dark:bg-dk-inset p-2 shadow-2xs focus-within:border-[#E85A1B] focus-within:ring-2 focus-within:ring-[#E85A1B]/15 transition-all">
        <textarea
          ref={textareaRef}
          rows={isCentered ? 3 : 3}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={handleKeyDown}
          maxLength={maxLength}
          placeholder={isCentered ? (tc('placeholder') || 'Mô tả ý tưởng trang bạn muốn tạo (sản phẩm, ưu đãi, phong cách...)') : 'Nhập yêu cầu chỉnh sửa trang (VD: đổi sang tông sáng ấm, thêm bảng giá...)'}
          disabled={disabled || isUploading}
          className="w-full resize-none bg-transparent px-2 py-1 text-xs sm:text-sm leading-relaxed text-[#2C2825] dark:text-dk-text placeholder:text-[#8A8177] dark:placeholder:text-dk-muted focus:outline-none disabled:cursor-not-allowed"
          style={{ minHeight: isCentered ? 72 : 60, maxHeight: isCentered ? 180 : 140 }}
        />

        <div className="mt-1.5 flex items-center justify-between gap-2 pt-1.5 border-t border-[#F3EFE8] dark:border-dk-border/60">
          <div className="flex items-center gap-1.5">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".png,.jpg,.jpeg,.webp,.gif,.heic,.heif,.pdf,.docx,.doc,.pptx,.xlsx,.xls,.txt,.csv"
              onChange={handleFileSelect}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={disabled || isUploading}
              className="inline-flex items-center gap-1 rounded-full border border-[#E5DDD0] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-raised hover:border-[#E85A1B] text-[#57514A] dark:text-dk-text2 hover:text-[#E85A1B] px-2.5 py-1 text-[11px] font-medium disabled:opacity-40 transition-colors"
              title={tc('attachHint') || tc('attach')}
            >
              {isUploading ? (
                <div className="w-3.5 h-3.5 border-2 border-[#E85A1B] border-t-transparent rounded-full animate-spin" />
              ) : (
                <HiOutlinePaperClip className="w-3.5 h-3.5" />
              )}
              <span>Đính kèm ảnh</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleSend}
            disabled={!canSend}
            className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] text-white px-3.5 py-1.5 text-xs font-semibold active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed transition-all shadow-2xs shrink-0"
            title={tc('send')}
          >
            <span>{isCentered ? (tc('generatePage', 'Tạo trang')) : 'Gửi'}</span>
            <HiOutlinePaperAirplane className="w-3.5 h-3.5 rotate-45" />
          </button>
        </div>
      </div>

      {showLimitHint && (
        <p role="status" className="mt-1.5 px-1 text-[11px] text-amber-600">
          {tc('charLimitHint', { used: value.length, max: maxLength })}
        </p>
      )}

      {isCentered && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-[11px] text-gray-400 dark:text-dk-muted mt-2 px-1 select-none">
          <span>{tc('shortcutHint', '💡 Nhấn Enter để gửi lệnh • Shift + Enter để xuống dòng')}</span>
          <span>{tc('attachHintShort', 'Đính kèm hình ảnh hoặc file văn bản tham khảo nếu có')}</span>
        </div>
      )}
    </div>
  );
});

export default ChatComposer;
