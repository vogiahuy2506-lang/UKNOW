import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import toast from 'react-hot-toast';
import { HiOutlineExclamationCircle, HiOutlinePaperAirplane } from 'react-icons/hi';
import CampaignEstimatePanel from '../components/CampaignEstimatePanel';
import { useAuthStore } from '../../../stores/authStore';
import campaignApiService from '../services/campaignApi.service';
import { describeIssue } from './simpleCampaign.helpers';
import { buildReviewSummary } from './simpleCampaign.summary';
import { RecurringWarning } from './WhenStep';

/** Ghép chuỗi có `**in đậm**` thành các phần tử — không dùng dangerouslySetInnerHTML vì có tên do người dùng đặt. */
function RichSummary({ text }) {
  return (
    <>
      {String(text).split('**').map((part, index) => (
        index % 2 === 1
          ? <strong key={index} className="font-bold text-slate-900 dark:text-dk-text">{part}</strong>
          : <span key={index}>{part}</span>
      ))}
    </>
  );
}

/**
 * Bước 5 — "Xem lại": một câu tóm tắt, rồi kết quả kiểm tra của server (`preview`: lỗi cần sửa, ước tính, số người nhận),
 * ô tên chiến dịch. Nút "Bắt đầu gửi" nằm ở chân trang (SimpleCampaignWizard) và bị khoá khi server nói `readyToCreate=false`.
 *
 * @param {object} props
 * @param {object} props.wizard kết quả `useSimpleCampaignWizard`
 * @param {(key: string, params?: object) => string} props.t
 * @param {string} props.locale
 */
export default function ReviewStep({ wizard, t, locale }) {
  const { state, preview, submitState, loadPreview, invalidatePreview, setCampaignName } = wizard;
  const location = useLocation();
  const campaignsListPath = location.pathname.startsWith('/app/') ? '/app/campaigns' : '/campaigns';
  const user = useAuthStore((s) => s.user);
  const canTestSend = state.channel === 'email' || state.channel === 'zalo';
  const [showTestBox, setShowTestBox] = useState(false);
  const [testRecipient, setTestRecipient] = useState(state.channel === 'zalo' ? (user?.phone || '') : (user?.email || ''));
  const [sendingTest, setSendingTest] = useState(false);

  const handleQuickTestSend = async () => {
    if (!testRecipient.trim()) {
      toast.error(state.channel === 'zalo' ? 'Vui lòng nhập số điện thoại Zalo của bạn.' : 'Vui lòng nhập địa chỉ Email của bạn.');
      return;
    }
    const firstStep = Array.isArray(state.content?.steps) ? state.content.steps[0] : null;
    const rawMsg = firstStep?.customText || state.content?.customText || `Tin gửi thử từ chiến dịch "${state.campaignName || 'Mới'}"`;
    const rawSubject = firstStep?.customSubject || state.content?.customSubject || `[Gửi thử] ${state.campaignName || 'Chiến dịch mới'}`;
    try {
      setSendingTest(true);
      await campaignApiService.testSendQuickMessage({
        channel: state.channel,
        recipient: testRecipient.trim(),
        message: rawMsg.replace(/\{\{\s*(ten_khach|full_name|name)\s*\}\}/gi, 'Nguyễn Minh Anh'),
        subject: rawSubject,
        accountId: state.senderId || undefined,
      });
      toast.success(`Đã gửi thử thành công tới ${testRecipient.trim()}`);
      setShowTestBox(false);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Không thể gửi tin thử lúc này.');
    } finally {
      setSendingTest(false);
    }
  };

  useEffect(() => {
    loadPreview();
    return () => invalidatePreview();
  }, [loadPreview, invalidatePreview]);

  const data = preview.status === 'ready' ? preview.data : null;
  // Server gắn `severity` cho từng issue ('blocking' | 'warning'); issue không có nhãn coi là chặn khi chiến dịch chưa gửi được.
  const isWarning = (issue) => typeof issue === 'object' && issue?.severity === 'warning';
  const blockingIssues = data && !data.readyToCreate ? data.issues.filter((issue) => !isWarning(issue)) : [];
  const warnings = data ? data.issues.filter((issue) => (data.readyToCreate ? true : isWarning(issue))) : [];
  const summary = buildReviewSummary({ state, preview: data, t, locale });
  // Hết hạn mức tạo chiến dịch: "quay lại sửa" không giải quyết được — gợi ý xoá bớt chiến dịch cũ hoặc nâng cấp gói.
  const limitReached = blockingIssues.some((issue) => issue?.code === 'campaign_limit_reached');

  return (
    <div>
      <h2 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-dk-text sm:text-2xl">{t('simpleCampaign.review.title')}</h2>

      <p className="mt-4 rounded-2xl border border-orange-200 bg-orange-50/70 p-4 text-base leading-relaxed text-slate-700 dark:border-orange-500/30 dark:bg-orange-950/30 dark:text-dk-text" data-testid="simple-summary">
        <RichSummary text={summary} />
      </p>

      {state.schedule?.type === 'recurring' && (
        <div className="mt-3">
          <RecurringWarning t={t} channel={state.channel} />
        </div>
      )}

      <div className="mt-4 space-y-3" aria-live="polite">
        {preview.status === 'loading' && (
          <p className="text-sm text-slate-500 dark:text-dk-text2" role="status" data-testid="simple-preview-loading">{t('simpleCampaign.review.checking')}</p>
        )}

        {preview.status === 'error' && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-200" role="alert" data-testid="simple-preview-error">
            <p className="flex items-start gap-2 font-semibold">
              <HiOutlineExclamationCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              <span>{preview.message || t('simpleCampaign.review.checkFailed')}</span>
            </p>
            <button type="button" onClick={loadPreview} className="mt-2 font-semibold underline">{t('simpleCampaign.review.checkAgain')}</button>
          </div>
        )}

        {data && !data.readyToCreate && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-200" role="alert" data-testid="simple-preview-blocked">
            <p className="font-semibold">{t('simpleCampaign.review.cannotSend')}</p>
            <ul className="mt-1 list-disc space-y-1 pl-5">
              {blockingIssues.length > 0
                ? blockingIssues.map((issue, index) => <li key={index}>{describeIssue(issue, t)}</li>)
                : <li>{t('simpleCampaign.review.notReady')}</li>}
            </ul>
            {limitReached ? (
              <p className="mt-2 text-xs" data-testid="simple-limit-hint">
                {t('simpleCampaign.review.limitHint')}{' '}
                <Link to={campaignsListPath} className="font-semibold underline">{t('simpleCampaign.review.openCampaignList')}</Link>
              </p>
            ) : (
              <p className="mt-2 text-xs">{t('simpleCampaign.review.fixHint')}</p>
            )}
          </div>
        )}

        {warnings.length > 0 && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200" data-testid="simple-preview-warnings">
            <p className="font-semibold">{t('simpleCampaign.review.notes')}</p>
            <ul className="mt-1 list-disc space-y-1 pl-5">
              {warnings.map((issue, index) => (
                <li key={index}>{describeIssue(issue, t)}</li>
              ))}
            </ul>
          </div>
        )}

        {data && data.readyToCreate && data.recipientCount === 0 && (
          <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200" data-testid="simple-preview-empty">
            {t('simpleCampaign.review.emptyList')}
          </p>
        )}

        {data?.estimate && <CampaignEstimatePanel status="ready" estimate={data.estimate} t={t} />}
      </div>

      <div className="mt-5">
        <label htmlFor="simple-campaign-name" className="block text-sm font-semibold text-slate-800 dark:text-dk-text">
          {t('simpleCampaign.review.nameLabel')}
        </label>
        <input
          id="simple-campaign-name"
          type="text"
          maxLength={200}
          value={state.campaignName}
          onChange={(event) => setCampaignName(event.target.value)}
          className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 hover:bg-white focus:border-orange-500 focus:bg-white focus:outline-none focus:ring-4 focus:ring-orange-500/10 dark:border-dk-border dark:bg-dk-inset dark:text-dk-text dark:placeholder:text-dk-muted dark:hover:bg-dk-surface dark:focus:bg-dk-inset"
        />
      </div>

      {canTestSend && (
        <div className="mt-5 rounded-2xl border border-[#ECE6DC] bg-[#FBF8F3]/70 p-4 dark:border-dk-border dark:bg-dk-inset/50">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-semibold text-[#2C2825] dark:text-dk-text">Gửi thử về máy của bạn trước khi chạy thật</p>
              <p className="text-xs text-[#66625B] dark:text-dk-text2">Kiểm tra trước hiển thị tin nhắn với tên khách mẫu Nguyễn Minh Anh.</p>
            </div>
            <button
              type="button"
              onClick={() => setShowTestBox((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#F5CBB6] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#E85A1B] transition-colors hover:bg-[#FFF4EE] dark:border-orange-800/60 dark:bg-dk-surface dark:text-orange-400 dark:hover:bg-orange-950/30"
              data-testid="simple-test-send-toggle"
            >
              <HiOutlinePaperAirplane className="h-3.5 w-3.5 rotate-45" />
              <span>{showTestBox ? 'Đóng' : 'Gửi thử cho tôi'}</span>
            </button>
          </div>
          {showTestBox && (
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <input
                type={state.channel === 'zalo' ? 'tel' : 'email'}
                value={testRecipient}
                onChange={(e) => setTestRecipient(e.target.value)}
                placeholder={state.channel === 'zalo' ? 'Nhập SĐT Zalo của bạn...' : 'Nhập Email của bạn...'}
                className="flex-1 rounded-xl border border-[#E5DDD0] bg-white px-3.5 py-2 text-sm text-[#2C2825] focus:border-[#E85A1B] focus:outline-none dark:border-dk-border dark:bg-dk-surface dark:text-dk-text"
              />
              <button
                type="button"
                onClick={handleQuickTestSend}
                disabled={sendingTest}
                className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#E85A1B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#D14C12] disabled:opacity-60"
              >
                <span>{sendingTest ? 'Đang gửi...' : 'Gửi thử ngay'}</span>
              </button>
            </div>
          )}
        </div>
      )}

      {submitState.status === 'error' && (
        <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-200" role="alert" data-testid="simple-submit-error">
          <p className="flex items-start gap-2 font-semibold">
            <HiOutlineExclamationCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <span>{submitState.message}</span>
          </p>
          {submitState.stage === 'schedule' && Array.isArray(submitState.suggestions) && submitState.suggestions.length > 0 && (
            <ul className="mt-2 list-disc space-y-1 pl-5 font-normal" data-testid="simple-overlap-suggestions">
              {submitState.suggestions.map((suggestion, index) => <li key={index}>{suggestion}</li>)}
            </ul>
          )}
          {(submitState.stage === 'run' || submitState.stage === 'schedule') && (
            <p className="mt-2 text-xs">{t(submitState.stage === 'run' ? 'simpleCampaign.review.runHint' : 'simpleCampaign.review.scheduleHint')}</p>
          )}
        </div>
      )}
    </div>
  );
}
