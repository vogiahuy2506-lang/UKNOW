import { HiOutlineArrowLeft } from 'react-icons/hi';

/**
 * Tiêu đề trang dùng chung — thay cho 37 trang tự viết `text-2xl font-bold text-gray-900`.
 * Biểu tượng cam + tiêu đề + một dòng mô tả; nút hành động chính nằm bên phải, xuống dòng
 * khi màn hình hẹp. Xem `_internal/PLAN_THIET_KE_LAI_TRANG_DOI_TAC_VA_KHUON_CHUNG_2026-09-15.md`.
 *
 * @param {object} props
 * @param {React.ComponentType} [props.icon] - component icon (ví dụ từ react-icons), tự thêm class màu/kích thước
 * @param {React.ReactNode} props.title
 * @param {React.ReactNode} [props.subtitle]
 * @param {React.ReactNode} [props.actions] - nút/khối hành động, đặt bên phải
 * @param {() => void} [props.onBack] - callback khi bấm nút quay lại
 * @param {string} [props.backLabel] - nhãn (aria-label) nút quay lại; trang truyền `t(...)` để theo ngôn ngữ,
 *   mặc định tiếng Việt. Không gọi `useI18n` ở đây để component dùng được ngoài I18nProvider.
 */
export default function PageHeader({ icon: Icon, title, subtitle, actions, actionsRef, onBack, backLabel = 'Quay lại' }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="min-w-0 flex items-center gap-3.5">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="p-2 rounded-xl text-slate-500 dark:text-dk-text2 hover:text-slate-800 dark:hover:text-dk-text hover:bg-slate-100 dark:hover:bg-dk-raised transition-colors shrink-0"
            aria-label={backLabel}
          >
            <HiOutlineArrowLeft className="w-5 h-5" />
          </button>
        )}
        {Icon && (
          <div className="flex items-center justify-center w-11 h-11 rounded-2xl bg-[#FFF3EC] dark:bg-orange-950/50 border border-[#F5CBB6] dark:border-orange-800/60 text-[#E85A1B] dark:text-orange-400 shrink-0">
            <Icon className="w-5 h-5" aria-hidden="true" />
          </div>
        )}
        <div className="min-w-0">
          <h1 className="font-editorial text-2xl sm:text-[28px] font-semibold tracking-tight text-[#2C2825] dark:text-dk-text leading-tight">
            {title}
          </h1>
          {subtitle && (
            typeof subtitle === 'string' ? (
              <p className="text-xs sm:text-sm text-[#6B645C] dark:text-dk-text2 mt-0.5">{subtitle}</p>
            ) : (
              <div className="text-xs sm:text-sm text-[#6B645C] dark:text-dk-text2 mt-0.5">{subtitle}</div>
            )
          )}
        </div>
      </div>
      {(actions || actionsRef) && (
        <div
          ref={actionsRef}
          id="page-header-actions"
          className="flex items-center gap-2 flex-wrap shrink-0 empty:hidden"
        >
          {actions}
        </div>
      )}
    </div>
  );
}
