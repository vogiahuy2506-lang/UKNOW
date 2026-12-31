import {
  HiOutlineArrowRight,
  HiOutlineChatAlt2,
  HiOutlineChevronLeft,
  HiOutlineTemplate,
} from 'react-icons/hi';

/**
 * Màn hình chọn 1 trong 2 lối đi độc lập khi tạo mới (Landing Page hoặc Biểu mẫu):
 *  - Tạo thủ công từng bước (Guided 3-Step Wizard, 0 lượt AI)
 *  - Tạo nhanh bằng AI (1 ô prompt duy nhất → Live Checklist đang làm gì)
 */
export default function CreationModeChooser({
  title = 'Bạn muốn tạo theo cách nào?',
  subtitle = 'Chọn làm thủ công từng bước theo ý muốn hoặc mô tả 1 câu để Trợ lý AI dựng giúp.',
  manualTitle = 'Tạo thủ công từng bước',
  manualDesc = 'Tự chọn tên, bố cục, câu hỏi và màu sắc qua 3 bước rõ ràng. Không tốn lượt AI.',
  manualBullets = ['3 bước trực quan, làm chủ hoàn toàn', 'Xem trước cấu trúc ngay lập tức', 'Miễn phí, không tốn lượt AI'],
  aiTitle = 'Tạo nhanh bằng AI',
  aiDesc = 'Chỉ cần nhập 1 câu mô tả điều bạn muốn. AI sẽ tự động dựng trọn bộ và hiển thị từng bước đang làm.',
  aiBullets = ['Chỉ cần nhập 1 yêu cầu bằng tiếng Việt', 'Theo dõi danh sách việc AI đang xử lý', 'Chỉnh sửa lại thoải mái sau khi xong'],
  onChooseManual,
  onChooseAi,
  onBack,
  backLabel = 'Quay lại',
}) {
  return (
    <div className="w-full max-w-4xl mx-auto px-4 py-8 sm:py-12 space-y-8">
      {onBack && (
        <div>
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface hover:border-[#D5C9BA] px-3.5 py-1.5 text-xs font-semibold text-[#57514A] dark:text-dk-text2 hover:text-[#2C2825] dark:hover:text-dk-text transition-colors"
          >
            <HiOutlineChevronLeft className="w-4 h-4" />
            <span>{backLabel}</span>
          </button>
        </div>
      )}

      <div className="text-center space-y-2 max-w-2xl mx-auto">
        <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#2C2825] dark:text-dk-text tracking-tight">
          {title}
        </h1>
        <p className="text-sm text-[#6B645C] dark:text-dk-text2 leading-relaxed">
          {subtitle}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* Lối đi 1: Tạo thủ công từng bước */}
        <button
          type="button"
          onClick={onChooseManual}
          data-testid="choose-mode-manual"
          className="group text-left rounded-3xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface hover:border-[#E85A1B] p-6 sm:p-7 shadow-[0_8px_28px_-16px_rgba(44,40,37,0.12)] hover:shadow-[0_14px_34px_-16px_rgba(232,90,27,0.22)] transition-all flex flex-col justify-between gap-6"
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="w-11 h-11 rounded-2xl bg-[#FBF8F3] dark:bg-dk-raised border border-[#ECE6DC] dark:border-dk-border text-[#2C2825] dark:text-dk-text group-hover:bg-[#FFF4EE] dark:group-hover:bg-orange-950/40 group-hover:text-[#E85A1B] group-hover:border-[#F5CBB6] flex items-center justify-center transition-colors">
                <HiOutlineTemplate className="w-5 h-5" />
              </span>
              <span className="rounded-full bg-[#F3EFE8] dark:bg-dk-raised px-2.5 py-0.5 text-[11px] font-semibold text-[#57514A] dark:text-dk-text2">
                3 bước · 0 lượt AI
              </span>
            </div>

            <div className="space-y-1.5">
              <h2 className="font-editorial text-xl font-semibold text-[#2C2825] dark:text-dk-text group-hover:text-[#E85A1B] dark:group-hover:text-orange-400 transition-colors">
                {manualTitle}
              </h2>
              <p className="text-xs sm:text-sm text-[#6B645C] dark:text-dk-text2 leading-relaxed">
                {manualDesc}
              </p>
            </div>

            <ul className="space-y-1.5 pt-1">
              {manualBullets.map((b) => (
                <li key={b} className="flex items-center gap-2 text-xs text-[#57514A] dark:text-dk-text2">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#E85A1B] shrink-0" />
                  <span>{b}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#2C2825] dark:text-dk-text group-hover:text-[#E85A1B] dark:group-hover:text-orange-400 transition-colors">
            <span>Bắt đầu làm từng bước</span>
            <HiOutlineArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
          </div>
        </button>

        {/* Lối đi 2: Tạo bằng AI (1 Prompt → Live Checklist) */}
        <button
          type="button"
          onClick={onChooseAi}
          data-testid="choose-mode-ai"
          className="group text-left rounded-3xl border border-[#F5CBB6] dark:border-orange-800/60 bg-white dark:bg-dk-surface hover:border-[#E85A1B] p-6 sm:p-7 shadow-[0_8px_28px_-16px_rgba(232,90,27,0.16)] hover:shadow-[0_14px_34px_-16px_rgba(232,90,27,0.28)] transition-all flex flex-col justify-between gap-6"
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="w-11 h-11 rounded-2xl bg-[#FFF4EE] dark:bg-orange-950/40 border border-[#F5CBB6] dark:border-orange-800/60 text-[#E85A1B] dark:text-orange-400 flex items-center justify-center">
                <HiOutlineChatAlt2 className="w-5 h-5" />
              </span>
              <span className="rounded-full bg-[#FFF4EE] dark:bg-orange-950/40 border border-[#F5CBB6] dark:border-orange-800/60 px-2.5 py-0.5 text-[11px] font-semibold text-[#B84312] dark:text-orange-300">
                1 mô tả · Tự động
              </span>
            </div>

            <div className="space-y-1.5">
              <h2 className="font-editorial text-xl font-semibold text-[#2C2825] dark:text-dk-text group-hover:text-[#E85A1B] dark:group-hover:text-orange-400 transition-colors">
                {aiTitle}
              </h2>
              <p className="text-xs sm:text-sm text-[#6B645C] dark:text-dk-text2 leading-relaxed">
                {aiDesc}
              </p>
            </div>

            <ul className="space-y-1.5 pt-1">
              {aiBullets.map((b) => (
                <li key={b} className="flex items-center gap-2 text-xs text-[#57514A] dark:text-dk-text2">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#E85A1B] shrink-0" />
                  <span>{b}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#E85A1B] dark:text-orange-400">
            <span>Nhập 1 câu để AI dựng</span>
            <HiOutlineArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
          </div>
        </button>
      </div>
    </div>
  );
}
