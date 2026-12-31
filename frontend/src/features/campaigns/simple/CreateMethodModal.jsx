import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { HiOutlinePaperAirplane, HiOutlineSparkles, HiOutlineTemplate, HiOutlineX } from 'react-icons/hi';
import { useI18n } from '../../../i18n';
import SimpleChoiceCard from './SimpleChoiceCard';

/**
 * Hộp "Bạn muốn tạo chiến dịch theo cách nào?" mở từ nút "Tạo" ở trang Chiến dịch (header + trạng thái rỗng).
 * Ba lựa chọn rõ ràng:
 * 1. "Nhờ Trợ lý AI tạo trong 30 giây" (Nhanh nhất) → mở Trợ lý AI kèm gợi ý tạo chiến dịch.
 * 2. "Từng bước" (Dễ — khuyên dùng) → trang `/campaigns/simple`.
 * 3. "Sơ đồ nâng cao" → modal chọn loại chi tiết.
 *
 * @param {object} props
 * @param {boolean} props.open
 * @param {() => void} props.onClose
 * @param {() => void} [props.onAskAi]
 * @param {() => void} props.onStepByStep
 * @param {() => void} props.onBlocks
 */
export default function CreateMethodModal({ open, onClose, onAskAi, onStepByStep, onBlocks }) {
  const { t } = useI18n();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') onCloseRef.current?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#141413]/45 p-4 backdrop-blur-sm" data-testid="create-method-modal">
      <div className="absolute inset-0" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-method-title"
        className="relative max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-3xl border border-[#ECE6DC] bg-white shadow-[0_24px_64px_-20px_rgba(20,20,19,0.28)] modal-content-animate dark:border-dk-border dark:bg-dk-surface"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#F0EAE0] px-6 py-5 dark:border-dk-border">
          <div>
            <h3 id="create-method-title" className="font-editorial text-xl font-semibold text-[#141413] dark:text-dk-text">{t('simpleCampaign.entry.title')}</h3>
            <p className="mt-0.5 text-sm text-[#66625B] dark:text-dk-text2">{t('simpleCampaign.entry.subtitle')}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-2 text-[#78726A] transition-colors hover:bg-[#F4EFE6] hover:text-[#141413] dark:hover:bg-dk-raised dark:hover:text-dk-text"
            aria-label={t('common.close')}
          >
            <HiOutlineX className="h-4 w-4" />
          </button>
        </div>
        <div className={`grid grid-cols-1 gap-3.5 p-6 bg-[#FBF8F3]/50 dark:bg-dk-bg/40 ${onAskAi ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
          {onAskAi && (
            <SimpleChoiceCard
              testId="create-method-ai"
              icon={HiOutlineSparkles}
              tone="orange"
              title="Nhờ Trợ lý AI tạo"
              badge="30 giây"
              description="Chỉ cần nói mục tiêu gửi tin, Trợ lý AI tự viết nội dung, chọn kênh và dựng sẵn lịch gửi để bạn duyệt."
              onClick={onAskAi}
              autoFocus
            />
          )}
          <SimpleChoiceCard
            testId="create-method-step"
            icon={HiOutlinePaperAirplane}
            tone="orange"
            title={t('simpleCampaign.entry.step.title')}
            badge={t('simpleCampaign.entry.step.badge')}
            description={t('simpleCampaign.entry.step.desc')}
            onClick={onStepByStep}
            autoFocus={!onAskAi}
          />
          <SimpleChoiceCard
            testId="create-method-blocks"
            icon={HiOutlineTemplate}
            tone="slate"
            title={t('simpleCampaign.entry.blocks.title')}
            badge={t('simpleCampaign.entry.blocks.badge')}
            badgeTone="slate"
            description={t('simpleCampaign.entry.blocks.desc')}
            onClick={onBlocks}
          />
        </div>
      </div>
    </div>,
    document.body
  );
}
