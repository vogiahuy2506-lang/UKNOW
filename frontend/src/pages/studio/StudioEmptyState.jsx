/**
 * Empty state for the playground when no chatbot is selected.
 *
 * Kept separate from studio.util.js so Fast Refresh can reload this
 * component without re-running the pure helpers.
 *
 * Giao diện phẳng Warm Editorial thân thiện người dùng low-tech: không dùng icon lấp lánh hay vòng sáng mờ AI slop.
 */
import { HiOutlineChatAlt2 } from 'react-icons/hi';
import { useI18n } from '../../i18n';

export function StudioEmptyState() {
  const { t, locale } = useI18n();

  return (
    <div className="flex-1 flex flex-col items-center justify-center p-8 bg-[#FBF8F3] dark:bg-dk-bg">
      <div className="flex flex-col items-center max-w-md text-center rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface px-7 py-8 shadow-sm">
        <div className="w-14 h-14 rounded-2xl bg-[#FEF3C7] dark:bg-orange-950/50 border border-[#FDE68A] dark:border-orange-800/60 text-[#E85A1B] dark:text-orange-300 flex items-center justify-center mb-5">
          <HiOutlineChatAlt2 className="w-7 h-7" aria-hidden="true" />
        </div>
        <p className="text-sm sm:text-base font-medium text-[#181614] dark:text-dk-text leading-relaxed">
          {t('chatbot.studio.emptySelectBot')}
        </p>
        <p className="mt-2 text-xs text-[#6B645C] dark:text-dk-text2 leading-relaxed">
          {locale === 'en'
            ? 'Select an assistant on the left to test chat, or create a new one to reply automatically on Zalo and Website.'
            : 'Chọn một trợ lý ở cột bên trái để trò chuyện thử hoặc bấm tạo trợ lý mới để tự động trả lời khách trên Zalo và Website.'}
        </p>
      </div>
    </div>
  );
}
