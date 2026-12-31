import { HiOutlineColorSwatch, HiOutlineDesktopComputer, HiOutlineDeviceMobile } from 'react-icons/hi';
import { useI18n } from '../../../../i18n';
import { TopbarSegmented } from '../../../../components/editor/AdminEditorShell';
import FormRenderer from '../FormRenderer';
import { buildFormPageBackgroundStyle } from '../../utils/formTheme.util';
import { hasShowIf } from '../../utils/formShowIf.util';
import { FORM_THEME_PRESETS } from '../../constants/formTheme';

// Bề rộng khung điện thoại (khớp màn hình rộng ~390px cần kiểm tra không tràn ngang).
const MOBILE_FRAME_WIDTH = 390;

const noopSubmit = () => {};

/**
 * Cột PHẢI của trình soạn: xem trước SỐNG dùng chính FormRenderer của trang công khai (previewMode — mọi ô bị khoá,
 * nút gửi không làm gì, KHÔNG gọi API nộp bài). Dựng từ state nháp hiện tại chứ không phải bản đã lưu, nên thấy ngay
 * ô đồng ý (theo cài đặt thật), bộ chọn lịch (khi bật đặt lịch), chữ hướng dẫn, placeholder, màu, font, banner, logo.
 * Chuyển Máy tính / Điện thoại (khung rộng 390px). Biểu mẫu nhiều bước (khối ngắt trang) cũng xem được ngay ở đây:
 * Tiếp / Quay lại hoạt động, không kiểm trường bắt buộc, không gọi API nộp bài.
 *
 * Điều kiện hiển thị (PR-8a): các câu hỏi đang là NGUỒN của một điều kiện được mở khoá để bấm thử — ô phụ thuộc hiện / ẩn tức thì
 * y như khách sẽ thấy (kèm một dòng nhắc bên dưới tiêu đề khi biểu mẫu có điều kiện).
 */
export default function FormPreviewPane({
  form,
  backgroundColor,
  backgroundImageUrl,
  backgroundImageOverlay,
  device,
  onDeviceChange,
  activeThemePreset,
  onApplyThemePreset,
}) {
  const { t } = useI18n();
  const isMobile = device === 'mobile';
  // Nền NGOÀI thẻ (màu + ảnh nền phủ lớp tối) — cùng hàm với trang công khai nên xem trước khớp với thứ khách thấy.
  const canvasBackgroundStyle = buildFormPageBackgroundStyle({ backgroundColor, backgroundImageUrl, backgroundImageOverlay });

  return (
    <div className="p-3 sm:p-4 space-y-3 min-w-0" data-testid="form-preview-pane">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-dk-text">{t('forms.editorPage.preview.title')}</h2>
          <p className="text-[11px] text-slate-500 dark:text-dk-text2">{t('forms.editorPage.preview.hint')}</p>
          {hasShowIf(form?.fields) && (
            <p data-testid="form-preview-showif-hint" className="text-[11px] text-sky-700 dark:text-sky-300">
              {t('forms.editorPage.preview.showIfHint')}
            </p>
          )}
        </div>
        <TopbarSegmented
          ariaLabel={t('forms.editorPage.preview.deviceLabel')}
          value={device}
          onChange={onDeviceChange}
          options={[
            { value: 'desktop', label: t('forms.editorPage.preview.desktop'), icon: HiOutlineDesktopComputer },
            { value: 'mobile', label: t('forms.editorPage.preview.mobile'), icon: HiOutlineDeviceMobile },
          ]}
        />
      </div>

      {onApplyThemePreset && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface px-3 py-2">
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#6B645C] dark:text-dk-text2 mr-1">
            <HiOutlineColorSwatch className="w-3.5 h-3.5 text-[#E85A1B]" />
            Đổi tông màu (1 giây):
          </span>
          {FORM_THEME_PRESETS.map((preset, idx) => {
            const active = activeThemePreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onApplyThemePreset(preset)}
                title={t(`forms.editorPage.theme.presets.${preset.id}`)}
                aria-label={`Màu nhanh ${idx + 1}`}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                  active
                    ? 'border-[#E85A1B] bg-[#FFF4EE] dark:bg-orange-950/40 text-[#E85A1B] dark:text-orange-300'
                    : 'border-[#E5DDD0] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-raised text-[#57514A] dark:text-dk-text2 hover:border-[#E85A1B]/50'
                }`}
              >
                <span
                  className="w-2.5 h-2.5 rounded-full border border-black/10 shrink-0"
                  style={{ backgroundColor: preset.primaryColor }}
                />
                <span aria-hidden="true">{t(`forms.editorPage.theme.presets.${preset.id}`)}</span>
              </button>
            );
          })}
        </div>
      )}

      <div
        data-testid="form-preview-canvas"
        className="rounded-2xl border border-[#ECE6DC] dark:border-dk-border p-3 sm:p-5 overflow-x-hidden box-border bg-[#FBF8F3] dark:bg-dk-surface"
        style={canvasBackgroundStyle}
      >
        <div
          data-testid="form-preview-frame"
          data-device={device}
          style={isMobile ? { width: MOBILE_FRAME_WIDTH, maxWidth: '100%' } : undefined}
          className={
            isMobile
              ? 'mx-auto rounded-[28px] border-[6px] border-slate-800 shadow-xl overflow-hidden bg-white'
              : 'w-full'
          }
        >
          {/* Khung điện thoại rộng 390px nhưng breakpoint `sm:` đo theo viewport → ép 1 cột để thấy đúng bố cục mobile */}
          <FormRenderer form={form} onSubmit={noopSubmit} previewMode singleColumn={isMobile} />
        </div>
      </div>
    </div>
  );
}
