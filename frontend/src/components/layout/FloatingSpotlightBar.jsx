import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { HiOutlineArrowRight, HiOutlineChatAlt2 } from 'react-icons/hi';
import { appPath } from '../../utils/hostMode';
import { useAuthStore } from '../../stores/authStore';
import { isEmployeeWithoutAiAssistant, isEmployeeWithoutPermissions } from '../../utils/workspacePermissions.util';

const HIDDEN_PATH_PATTERNS = [
  /^(\/app)?\/assistant(\/|$)/,
  /^(\/app)?\/landing\/(new|\d+)/,
  /^(\/app)?\/settings\/landing-pages\/(new|\d+)/,
  /^(\/app)?\/campaigns\/.+/,
  /^(\/app)?\/forms\/(new|\d+\/edit)/,
  /^(\/app)?\/settings\/inbox/,
  /^(\/app)?\/chatbot-studio/,
  /^\/admin(\/|$)/,
];

/**
 * Thanh Spotlight Trợ lý nổi gọn gàng ở đáy màn hình (Desktop User Workspace).
 * - Cho phép gõ yêu cầu từ bất kỳ trang nào và nhấn Enter để mở thẳng Trợ lý thực hiện ngay.
 * - Tự ẩn trên các trang editor toàn màn hình, trang Trợ lý và Hộp thư để không che thao tác.
 */
export default function FloatingSpotlightBar() {
  const location = useLocation();
  const navigate = useNavigate();
  const activeContext = useAuthStore((s) => s.activeContext);
  const [prompt, setPrompt] = useState('');
  const [focused, setFocused] = useState(false);

  if (isEmployeeWithoutPermissions(activeContext) || isEmployeeWithoutAiAssistant(activeContext)) {
    return null;
  }

  const pathname = location.pathname || '/';
  if (HIDDEN_PATH_PATTERNS.some((re) => re.test(pathname))) {
    return null;
  }

  const handleSubmit = (e) => {
    e.preventDefault();
    const trimmed = prompt.trim();
    setPrompt('');
    navigate(appPath('/assistant'), {
      state: {
        initialPrompt: trimmed,
        autoSend: Boolean(trimmed),
      },
    });
  };

  return (
    <div className="pointer-events-none fixed bottom-4 inset-x-0 z-30 flex justify-center px-4">
      <form
        onSubmit={handleSubmit}
        className={`pointer-events-auto flex items-center gap-2 w-full transition-all duration-200 rounded-full bg-white/95 dark:bg-dk-surface/95 backdrop-blur-md border px-2 py-1.5 shadow-[0_12px_32px_-12px_rgba(44,40,37,0.22)] ${
          focused
            ? 'max-w-xl border-[#E85A1B]/70'
            : 'max-w-md border-[#E5DDD0] dark:border-dk-border hover:border-[#D5C9BA] dark:hover:border-dk-strong'
        }`}
      >
        <button
          type="button"
          onClick={() => navigate(appPath('/assistant'))}
          title="Mở Trợ lý công việc"
          className="w-8 h-8 rounded-full bg-[#FBF8F3] dark:bg-dk-raised border border-[#ECE6DC] dark:border-dk-border text-[#E85A1B] flex items-center justify-center shrink-0 hover:bg-[#FFF4EE] transition-colors"
        >
          <HiOutlineChatAlt2 className="w-4 h-4" />
        </button>

        <input
          type="text"
          value={prompt}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Hỏi Trợ lý hoặc nhờ làm việc..."
          aria-label="Hỏi Trợ lý hoặc nhờ làm việc"
          className="flex-1 min-w-0 bg-transparent text-xs sm:text-sm text-[#2C2825] dark:text-dk-text placeholder:text-[#8A8177] dark:placeholder:text-dk-muted focus:outline-none px-1"
        />

        <button
          type="submit"
          className="inline-flex items-center gap-1 h-8 px-3.5 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] text-white text-xs font-semibold transition-colors shrink-0"
        >
          <span>{prompt.trim() ? 'Gửi' : 'Mở'}</span>
          <HiOutlineArrowRight className="w-3.5 h-3.5" />
        </button>
      </form>
    </div>
  );
}
