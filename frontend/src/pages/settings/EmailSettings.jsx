import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { useI18n } from '../../i18n';
import PageHeader from '../../components/common/PageHeader';
import NumberInput from '../../components/common/NumberInput';
import { HeaderActions, PrimaryActionButton, RefreshButton } from '../../components/common/HeaderActionButtons';
import emailSettingsApiService from '../../features/settings/services/emailSettingsApi.service';
import { resolveActionIdempotencyKey } from '../../utils/idempotency.util';
import {
  HiOutlineMail,
  HiOutlinePlus,
  HiOutlineTrash,
  HiOutlineCheckCircle,
  HiOutlineReply,
  HiOutlineSparkles,
  HiOutlineLockClosed,
  HiOutlineQuestionMarkCircle,
  HiOutlineChevronDown,
  HiOutlineChevronRight,
  HiOutlineTerminal,
  HiOutlineUser,
  HiOutlineDesktopComputer,
  HiOutlineInformationCircle,
  HiOutlineShieldCheck,
  HiOutlineGlobe,
  HiOutlineChartBar,
} from 'react-icons/hi';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const EMAIL_MODES = {
  smtp: {
    labelKey: 'emailSettings.modeSmtp',
    descKey: 'emailSettings.modeSmtpDesc',
    Icon: HiOutlineLockClosed,
    badgeCls: 'border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300',
    cardCls: 'border-amber-500 bg-amber-50/60 dark:bg-amber-950/40',
    recommended: false,
    tabColor: 'amber',
  },
};

// ── SectionCard ───────────────────────────────────────────────────────────────
const SectionCard = ({ icon: Icon, title, subtitle, children, accent = 'orange' }) => {
  const [isOpen, setIsOpen] = useState(true);
  const colors = {
    orange: 'bg-orange-50 dark:bg-orange-950/40 text-orange-500 dark:text-orange-400',
    blue: 'bg-blue-50 dark:bg-blue-950/40 text-blue-500 dark:text-blue-400',
    green: 'bg-green-50 dark:bg-green-950/40 text-green-600 dark:text-green-400',
    purple: 'bg-purple-50 dark:bg-purple-950/40 text-purple-500 dark:text-purple-400',
    slate: 'bg-slate-100 dark:bg-dk-raised text-slate-500 dark:text-dk-text2',
  };

  return (
    <div className="bg-white dark:bg-dk-surface border border-slate-200 dark:border-dk-border rounded-2xl overflow-hidden">
      <div
        className="flex items-center gap-3 px-5 py-4 border-b border-slate-100 dark:border-dk-border/80 cursor-pointer hover:bg-slate-50 dark:hover:bg-dk-raised/60 transition"
        onClick={() => setIsOpen(!isOpen)}
      >
        <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${colors[accent]}`}>
          <Icon className="w-4 h-4" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-700 dark:text-dk-text">{title}</p>
          {subtitle && <p className="text-xs text-slate-400 dark:text-dk-text2 truncate">{subtitle}</p>}
        </div>
        <button
          type="button"
          className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-dk-raised text-slate-400 dark:text-dk-muted transition"
        >
          {isOpen ? (
            <HiOutlineChevronDown className="w-4 h-4" />
          ) : (
            <HiOutlineChevronRight className="w-4 h-4" />
          )}
        </button>
      </div>
      {isOpen && <div className="p-5">{children}</div>}
    </div>
  );
};

// ── SMTP Guide Accordion ─────────────────────────────────────────────────────
const SmtpGuideAccordion = ({ t }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [activeProvider, setActiveProvider] = useState('gmail');

  const providers = [
    { key: 'gmail', labelKey: 'emailSettings.smtpGuideGmail', Icon: HiOutlineDesktopComputer },
    { key: 'outlook', labelKey: 'emailSettings.smtpGuideOutlook', Icon: HiOutlineDesktopComputer },
    { key: 'other', labelKey: 'emailSettings.smtpGuideOther', Icon: HiOutlineTerminal },
  ];

  const providerSteps = {
    gmail: [
      'emailSettings.smtpGuideGmailStep1',
      'emailSettings.smtpGuideGmailStep2',
      'emailSettings.smtpGuideGmailStep3',
    ],
    outlook: [
      'emailSettings.smtpGuideOutlookStep1',
      'emailSettings.smtpGuideOutlookStep2',
      'emailSettings.smtpGuideOutlookStep3',
    ],
    other: [
      'emailSettings.smtpGuideOtherStep1',
      'emailSettings.smtpGuideOtherStep2',
      'emailSettings.smtpGuideOtherStep3',
    ],
  };

  const providerNotes = {
    gmail: 'emailSettings.smtpGuideGmailNote',
    outlook: 'emailSettings.smtpGuideOutlookNote',
    other: 'emailSettings.smtpGuideOtherNote',
  };

  return (
    <div className="rounded-xl border border-slate-200 dark:border-dk-border bg-slate-50 dark:bg-dk-bg overflow-hidden">
      <button
        type="button"
        className="w-full flex items-center gap-3 px-4 py-3 hover:bg-slate-100 dark:hover:bg-dk-surface transition"
        onClick={() => setIsOpen(!isOpen)}
      >
        <HiOutlineQuestionMarkCircle className="w-5 h-5 text-orange-500 dark:text-orange-400" />
        <span className="flex-1 text-left text-sm font-medium text-slate-700 dark:text-dk-text">
          {t('emailSettings.smtpGuideAccordionTitle')}
        </span>
        {isOpen ? (
          <HiOutlineChevronDown className="w-4 h-4 text-slate-400 dark:text-dk-muted" />
        ) : (
          <HiOutlineChevronRight className="w-4 h-4 text-slate-400 dark:text-dk-muted" />
        )}
      </button>

      {isOpen && (
        <div className="px-4 pb-4 space-y-4">
          {/* Quick Reference */}
          <div className="flex flex-wrap gap-3 p-3 bg-blue-50 dark:bg-blue-950/30 rounded-lg border border-blue-100 dark:border-blue-900/40">
            <div className="flex items-start gap-2 text-xs text-blue-700 dark:text-blue-300">
              <HiOutlineGlobe className="w-4 h-4 mt-0.5 shrink-0" />
              <span><strong>{t('emailSettings.smtpGuideQuickRef')}:</strong> {t('emailSettings.smtpGuidePortList')}</span>
            </div>
          </div>

          {/* Provider Tabs */}
          <div className="flex gap-2">
            {providers.map((p) => (
              <button
                key={p.key}
                type="button"
                onClick={() => setActiveProvider(p.key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                  activeProvider === p.key
                    ? 'bg-orange-100 dark:bg-orange-950/40 text-orange-700 dark:text-orange-300 border border-orange-200 dark:border-orange-800'
                    : 'bg-white dark:bg-dk-surface text-slate-600 dark:text-dk-text border border-slate-200 dark:border-dk-border hover:bg-slate-50 dark:hover:bg-dk-raised'
                }`}
              >
                {t(p.labelKey)}
              </button>
            ))}
          </div>

          {/* Steps */}
          <ol className="space-y-3 text-xs text-slate-600 dark:text-dk-text">
            {providerSteps[activeProvider].map((stepKey, idx) => (
              <li key={idx} className="flex gap-3">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-orange-100 dark:bg-orange-950/40 text-center text-[10px] font-bold text-orange-600 dark:text-orange-400">
                  {idx + 1}
                </span>
                <span className="flex-1 leading-relaxed">{t(stepKey)}</span>
              </li>
            ))}
          </ol>

          {activeProvider === 'gmail' && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#ECE6DC] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-surface px-3.5 py-2.5 text-xs">
              <span className="text-[#57514A] dark:text-dk-text2">
                Gmail báo đăng xuất? Tạo mật khẩu ứng dụng 16 ký tự rồi dán vào ô Mật khẩu bên dưới:
              </span>
              <a
                href="https://myaccount.google.com/apppasswords"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center rounded-full bg-[#E85A1B] hover:bg-[#D14C12] px-3 py-1.5 text-[11px] font-semibold text-white transition-colors shrink-0"
              >
                Mở trang Mật khẩu ứng dụng Google →
              </a>
            </div>
          )}

          {/* Note */}
          {providerNotes[activeProvider] && (
            <div className="flex items-start gap-2 p-3 bg-amber-50 dark:bg-amber-950/30 rounded-lg border border-amber-100 dark:border-amber-900/40 text-xs text-amber-700 dark:text-amber-300">
              <HiOutlineInformationCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{t(providerNotes[activeProvider])}</span>
            </div>
          )}

          {/* Security Warning */}
          <div className="flex items-start gap-2 p-3 bg-red-50 dark:bg-red-950/30 rounded-lg border border-red-100 dark:border-red-900/40 text-xs text-red-700 dark:text-red-300">
            <HiOutlineShieldCheck className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{t('emailSettings.smtpGuideSecurityNote')}</span>
          </div>
        </div>
      )}
    </div>
  );
};

// ── Test Email Modal ──────────────────────────────────────────────────────────
export const TestEmailModal = ({ isOpen, onClose, onSend, isSending, t }) => {
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [content, setContent] = useState('');
  const [error, setError] = useState('');
  const [isPreparing, setIsPreparing] = useState(false);
  const actionKeyRef = useRef({ key: null, signature: null });
  const actionPreparationRef = useRef(false);
  const actionGenerationRef = useRef(0);

  useEffect(() => {
    // Invalidate an unfinished binary-hash operation when this modal lifecycle
    // changes, so a stale completion cannot send after close/reopen.
    actionGenerationRef.current += 1;
    actionPreparationRef.current = false;
    setIsPreparing(false);
    if (isOpen) {
      setEmail('');
      setSubject(t('emailSettings.testEmailSubjectDefault'));
      setContent(t('emailSettings.testEmailContentDefault'));
      setError('');
      actionKeyRef.current = { key: null, signature: null };
    }
  }, [isOpen, t]);

  const handleSubmit = async () => {
    // resolveActionIdempotencyKey is async for binary payloads. A ref closes
    // the gap before React can render the disabled state after a rapid double
    // click, preserving one idempotency key per logical action.
    if (isSending || actionPreparationRef.current) return;
    if (!email.trim()) {
      setError(t('emailSettings.enterTestEmail'));
      return;
    }
    if (!EMAIL_REGEX.test(email.trim())) {
      setError(t('emailSettings.invalidTestEmail'));
      return;
    }
    setError('');

    const payload = {
      to: email.trim(),
      subject: subject.trim(),
      content: content.trim(),
    };

    const actionGeneration = actionGenerationRef.current;
    actionPreparationRef.current = true;
    setIsPreparing(true);

    try {
      // Retain key if retrying same payload, rotate key if payload edited.
      const nextActionKey = await resolveActionIdempotencyKey(actionKeyRef.current, payload);
      if (actionGeneration !== actionGenerationRef.current) return;
      actionKeyRef.current = nextActionKey;

      await onSend(
        payload,
        { idempotencyKey: actionKeyRef.current.key }
      );
    } catch {
      // Parent handles provider/API notifications; this covers a preparation
      // failure such as an unreadable binary attachment.
      setError(t('emailSettings.sendTestFailed'));
    } finally {
      if (actionGeneration === actionGenerationRef.current) {
        actionPreparationRef.current = false;
        setIsPreparing(false);
      }
    }
  };

  const handleClose = () => {
    actionGenerationRef.current += 1;
    actionPreparationRef.current = false;
    setIsPreparing(false);
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="bg-white dark:bg-dk-surface border border-transparent dark:border-dk-border rounded-2xl shadow-xl w-full max-w-md mx-4 overflow-hidden">
        <div className="flex items-center gap-3 px-5 py-4 border-b border-slate-100 dark:border-dk-border/80">
          <div className="w-10 h-10 rounded-full bg-orange-100 dark:bg-orange-950/40 flex items-center justify-center">
            <HiOutlineMail className="w-5 h-5 text-orange-600 dark:text-orange-400" />
          </div>
          <div>
            <h3 className="text-base font-semibold text-slate-800 dark:text-dk-text">{t('emailSettings.sendTestEmail')}</h3>
            <p className="text-xs text-slate-500 dark:text-dk-text2">{t('emailSettings.testEmailPlaceholder')}</p>
          </div>
        </div>
        <div className="p-5 space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-dk-text mb-1.5">
              {t('emailSettings.replyTo')}
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t('emailSettings.testEmailPlaceholder')}
              className={`w-full border rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition ${
                error ? 'border-red-400 bg-red-50/40 dark:bg-red-950/20 text-red-900 dark:text-red-200' : 'border-slate-200 dark:border-dk-border bg-white dark:bg-dk-inset text-slate-900 dark:text-dk-text placeholder:text-slate-400 dark:placeholder:text-dk-muted'
              }`}
            />
            {error && <p className="text-xs text-red-600 dark:text-red-400 mt-1">{error}</p>}
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-dk-text mb-1.5">
              {t('emailSettings.testEmailSubject')}
            </label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full border border-slate-200 dark:border-dk-border bg-white dark:bg-dk-inset text-slate-900 dark:text-dk-text rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-dk-text mb-1.5">
              {t('emailSettings.testEmailContent')}
            </label>
            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              rows={3}
              className="w-full border border-slate-200 dark:border-dk-border bg-white dark:bg-dk-inset text-slate-900 dark:text-dk-text rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition resize-none"
            />
          </div>
        </div>
        <div className="flex items-center justify-end gap-3 px-5 py-4 border-t border-slate-100 dark:border-dk-border/80 bg-slate-50 dark:bg-dk-bg">
          <button
            type="button"
            onClick={handleClose}
            disabled={isSending || isPreparing}
            className="px-4 py-2 rounded-lg border border-slate-200 dark:border-dk-border bg-white dark:bg-dk-surface text-sm font-medium text-slate-700 dark:text-dk-text hover:bg-slate-50 dark:hover:bg-dk-raised transition disabled:opacity-50"
          >
            {t('common.cancel')}
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={isSending || isPreparing}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-orange-600 text-sm font-semibold text-white hover:bg-orange-700 transition disabled:opacity-50"
          >
            {isSending ? (
              <>
                <span className="h-4 w-4 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                {t('emailSettings.sendingTestEmail')}
              </>
            ) : (
              <>
                <HiOutlineMail className="h-4 w-4" />
                {t('emailSettings.sendTestEmail')}
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};

function normalizeItem(raw) {
  const item = raw?.data?.data || raw?.data || raw || {};
  return {
    id: item.id,
    name: item.name || '',
    email: item.email || '',
    replyTo: item.replyTo || item.reply_to || '',
    dailySentCount: item.dailySentCount ?? item.daily_sent_count ?? 0,
    totalSentCount: item.totalSentCount ?? item.total_sent_count ?? 0,
    isVerified: item.isVerified ?? item.is_verified ?? false,
    status: item.status || 'active',
    creatorName: item.creatorName || item.creator_name || null,
    createdBy: item.creator_name ? { name: item.creator_name } : null,
    createdAt: item.createdAt || item.created_at || null,
    updatedAt: item.updatedAt || item.updated_at || null,
    emailMode: item.emailMode || item.email_mode || 'smtp',
    smtpHost: item.smtpHost || item.smtp_host || '',
    smtpPort: item.smtpPort || item.smtp_port || '',
    smtpUsername: item.smtpUsername || item.smtp_username || '',
    smtpPassword: item.smtpPassword || item.smtp_password || '',
    userDailySendLimit: item.userDailySendLimit ?? item.user_daily_send_limit ?? null,
  };
}

const EmailSettings = () => {
  const { t } = useI18n();
  const initializedRef = useRef(false);

  const [emailSettings, setEmailSettings] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedEmailId, setSelectedEmailId] = useState(null);
  const [isAddingNew, setIsAddingNew] = useState(false);

  // Modal state
  const [showTestEmailModal, setShowTestEmailModal] = useState(false);
  const [isSendingTest, setIsSendingTest] = useState(false);
  const [isTestingConnection, setIsTestingConnection] = useState(false);

  const emptyForm = {
    name: '',
    replyTo: '',
    emailMode: 'smtp',
    platformPrefix: '',
    smtpHost: '',
    smtpPort: '',
    smtpUsername: '',
    smtpPassword: '',
    userDailySendLimit: '',
  };

  const [formData, setFormData] = useState(emptyForm);
  const [formErrors, setFormErrors] = useState({});
  const [isSaving, setIsSaving] = useState(false);
  const [isDeletingId, setIsDeletingId] = useState(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const isSmtpMode = true;
  const isValidForm = useMemo(() => {
    const nameOk = String(formData.name || '').trim().length > 0;
    const replyOk = EMAIL_REGEX.test(String(formData.replyTo || '').trim());
    const hostOk = String(formData.smtpHost || '').trim().length > 0;
    const portOk = String(formData.smtpPort || '').trim().length > 0;
    const usernameOk = String(formData.smtpUsername || '').trim().length > 0;
    const passwordOk = String(formData.smtpPassword || '').trim().length > 0;
    return nameOk && replyOk && hostOk && portOk && usernameOk && passwordOk;
  }, [formData]);

  const fetchEmailSettings = useCallback(async () => {
    try {
      const response = await emailSettingsApiService.listEmailSettings();
      const items = Array.isArray(response?.data?.data?.items) ? response.data.data.items : [];
      setEmailSettings(items.map((raw) => normalizeItem(raw)));
    } catch (error) {
      setEmailSettings([]);
      toast.error(t('emailSettings.loadFailed'));
    } finally {
      setIsLoading(false);
    }
  }, [t]);

  const refresh = async () => {
    setIsRefreshing(true);
    await fetchEmailSettings();
    setIsRefreshing(false);
  };

  useEffect(() => {
    if (!initializedRef.current) {
      initializedRef.current = true;
      fetchEmailSettings();
    }
  }, [fetchEmailSettings]);

  useEffect(() => {
    if (!selectedEmailId) {
      setIsAddingNew(false);
    }
  }, [selectedEmailId]);

  const resetForm = () => {
    setFormData(emptyForm);
    setFormErrors({});
  };

  const openNew = () => {
    setIsAddingNew(true);
    setSelectedEmailId(null);
    resetForm();
  };

  const handleSelectEmail = async (item) => {
    try {
      const response = await emailSettingsApiService.getEmailSetting(item.id);
      const normalized = normalizeItem(response);
      setEmailSettings((prev) => prev.map((entry) => (entry.id === item.id ? { ...entry, ...normalized } : entry)));
      setSelectedEmailId(normalized.id);
      setIsAddingNew(false);
      setFormData({
        name: normalized.name || '',
        replyTo: normalized.replyTo || normalized.reply_to || '',
        emailMode: normalized.emailMode || 'smtp',
        platformPrefix: '',
        smtpHost: normalized.smtpHost || '',
        smtpPort: normalized.smtpPort || '',
        smtpUsername: normalized.smtpUsername || '',
        smtpPassword: normalized.smtpPassword || '',
        // BẪY (PLAN_GIOI_HAN_GUI_THEO_NGAY_2026-09-23, PR-4): payload gửi lên PUT luôn mang field
        // này (`{...formData}`), và backend coi "có mặt trong body" = ghi đè. Thiếu dòng này thì
        // form luôn nạp '' → mỗi lần khách sửa bất kỳ thứ gì khác, giới hạn họ đã đặt bị XOÁ SẠCH
        // im lặng, vẫn báo "Lưu thành công".
        userDailySendLimit: normalized.userDailySendLimit != null ? String(normalized.userDailySendLimit) : '',
      });
      setFormErrors({});
    } catch (error) {
      toast.error(t('emailSettings.loadDetailFailed'));
    }
  };

  const validateForm = () => {
    const errors = {};
    const name = String(formData.name || '').trim();
    const replyTo = String(formData.replyTo || '').trim();

    if (!name) errors.name = t('emailSettings.nameRequired');
    if (!replyTo) errors.replyTo = t('emailSettings.replyToRequired');
    else if (!EMAIL_REGEX.test(replyTo)) errors.replyTo = t('emailSettings.invalidReplyTo');

    if (isSmtpMode) {
      if (!String(formData.smtpHost || '').trim()) errors.smtpHost = t('emailSettings.smtpHostRequired');
      if (!String(formData.smtpPort || '').trim()) errors.smtpPort = t('emailSettings.smtpPortRequired');
      if (!String(formData.smtpUsername || '').trim()) errors.smtpUsername = t('emailSettings.smtpUsernameRequired');
      if (!String(formData.smtpPassword || '').trim()) errors.smtpPassword = t('emailSettings.smtpPasswordRequired');
    }

    const rawLimit = String(formData.userDailySendLimit ?? '').trim();
    if (rawLimit) {
      const parsedLimit = Number(rawLimit);
      // 0, số âm, số thập phân, chữ đều chặn ở đây — đừng để backend trả 400 (validator
      // isInt({min:1,max:100000}) của PUT /api/email-settings/:id).
      if (!Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > 100000) {
        errors.userDailySendLimit = t('emailSettings.dailySendLimitInvalid');
      }
    }

    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!validateForm()) {
      toast.error(t('emailSettings.invalidForm'));
      return;
    }
    setIsSaving(true);
    try {
      const rawLimit = String(formData.userDailySendLimit ?? '').trim();
      const payload = {
        ...formData,
        // '' phải thành null tường minh — validator PUT là isInt({min:1,max:100000}), '' sẽ trượt
        // 400. null tường minh = xoá trắng ô = bỏ giới hạn (CASE WHEN $hasField phía backend).
        userDailySendLimit: rawLimit ? Number(rawLimit) : null,
      };

      if (selectedEmailId && !isAddingNew) {
        await emailSettingsApiService.updateEmailSetting(selectedEmailId, payload);
        toast.success(t('emailSettings.updateSuccess'));
        setEmailSettings((prev) => prev.map((entry) => (entry.id === selectedEmailId ? { ...entry, ...formData } : entry)));
      } else {
        const response = await emailSettingsApiService.createEmailSetting(payload);
        const created = normalizeItem(response);
        setEmailSettings((prev) => [created, ...prev]);
        setSelectedEmailId(created.id);
        setIsAddingNew(false);
        toast.success(t('emailSettings.addSuccess'));
      }
      resetForm();
    } catch (error) {
      const message = error?.response?.data?.message || error?.message || t('emailSettings.error');
      toast.error(message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm(t('emailSettings.confirmDelete'))) return;
    setIsDeletingId(id);
    try {
      await emailSettingsApiService.deleteEmailSetting(id);
      toast.success(t('emailSettings.deleted'));
      setEmailSettings((prev) => prev.filter((entry) => entry.id !== id));
      if (selectedEmailId === id) {
        setSelectedEmailId(null);
        setIsAddingNew(false);
        resetForm();
      }
    } catch (error) {
      toast.error(t('emailSettings.deleteFailed'));
    } finally {
      setIsDeletingId(null);
    }
  };

  const handleTestConnection = async () => {
    if (!isSmtpMode) return;
    if (!formData.smtpHost || !formData.smtpPort || !formData.smtpUsername || !formData.smtpPassword) {
      toast.error(t('emailSettings.invalidForm'));
      return;
    }

    setIsTestingConnection(true);
    try {
      await emailSettingsApiService.testConnection({
        smtpHost: formData.smtpHost.trim(),
        smtpPort: String(formData.smtpPort).trim(),
        smtpUsername: formData.smtpUsername.trim(),
        smtpPassword: formData.smtpPassword,
      });
      toast.success(t('emailSettings.testConnectionSuccess'));
    } catch (error) {
      const message = error?.response?.data?.message || error?.message || t('emailSettings.testConnectionFailed');
      toast.error(message);
    } finally {
      setIsTestingConnection(false);
    }
  };

  const handleSendTestEmail = async (payload, options = {}) => {
    if (!selectedEmailId) {
      toast.error(t('emailSettings.editEmailHint'));
      return;
    }
    setIsSendingTest(true);
    try {
      await emailSettingsApiService.sendTestEmail(selectedEmailId, payload, options);
      toast.success(t('emailSettings.sendTestSuccess'));
      setShowTestEmailModal(false);
    } catch (error) {
      const message = error?.response?.data?.message || error?.message || t('emailSettings.sendTestFailed');
      toast.error(message);
    } finally {
      setIsSendingTest(false);
    }
  };

  const renderList = () => {
    if (isLoading) {
      return (
        <div className="flex items-center justify-center py-10">
          <span className="h-6 w-6 rounded-full border-2 border-orange-500 border-t-transparent animate-spin" />
        </div>
      );
    }
    if (!emailSettings.length) {
      return <div className="px-4 pb-6 text-center text-sm text-slate-500 dark:text-dk-text2">{t('emailSettings.noEmails')}</div>;
    }
    return (
      <div className="max-h-[540px] overflow-y-auto">
        <div className="divide-y divide-slate-100 dark:divide-dk-border/80">
          {emailSettings.map((item) => {
            const isActive = selectedEmailId === item.id && !isAddingNew;
            const modeCfg = EMAIL_MODES[item.emailMode] || EMAIL_MODES.smtp;
            return (
              <div
                key={item.id}
                role="button"
                tabIndex={0}
                onClick={() => handleSelectEmail(item)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleSelectEmail(item); } }}
                className={`flex w-full items-start gap-3 px-4 py-3 text-left transition cursor-pointer ${
                  isActive ? 'border-l-4 border-orange-500 bg-orange-50/60 dark:bg-orange-950/30' : 'border-l-4 border-transparent hover:bg-slate-50 dark:hover:bg-dk-raised/60'
                }`}
              >
                <div
                  className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border ${
                    isActive ? 'border-orange-200 dark:border-orange-900/60 bg-orange-100 dark:bg-orange-950/50 text-orange-700 dark:text-orange-300' : 'border-slate-200 dark:border-dk-border bg-slate-50 dark:bg-dk-bg text-slate-500 dark:text-dk-text2'
                  }`}
                >
                  <modeCfg.Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate text-sm font-semibold text-slate-900 dark:text-dk-text">{item.name || t('emailSettings.noName')}</p>
                    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium ${modeCfg.badgeCls}`}>
                      <modeCfg.Icon className="h-3 w-3" />
                      {t(modeCfg.labelKey)}
                    </span>
                  </div>
                  <p className="mt-1 flex items-center gap-1 truncate text-xs text-slate-500 dark:text-dk-text2">
                    <HiOutlineReply className="h-3 w-3" />
                    {item.replyTo || t('emailSettings.noReplyTo')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    handleDelete(item.id);
                  }}
                  disabled={isDeletingId === item.id}
                  className={`rounded-lg p-2 transition ${
                    isActive ? 'text-slate-500 dark:text-dk-text2 hover:bg-red-50 dark:hover:bg-red-950/30 hover:text-red-600 dark:hover:text-red-400' : 'text-slate-400 dark:text-dk-muted hover:bg-red-50 dark:hover:bg-red-950/30 hover:text-red-600 dark:hover:text-red-400'
                  }`}
                  title={t('emailSettings.delete')}
                >
                  {isDeletingId === item.id ? (
                    <span className="inline-block h-4 w-4 rounded-full border-2 border-red-300 dark:border-red-700 border-t-transparent animate-spin" />
                  ) : (
                    <HiOutlineTrash className="h-4 w-4" />
                  )}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const renderFromPreview = () => {
    const modeCfg = EMAIL_MODES[formData.emailMode] || EMAIL_MODES.smtp;
    const Icon = modeCfg.Icon;
    const previewEmail = String(formData.replyTo || '').trim();
    return (
      <div className="flex items-center justify-between rounded-lg border border-slate-100 dark:border-dk-border bg-slate-50 dark:bg-dk-bg px-4 py-3 text-xs text-slate-600 dark:text-dk-text">
        <span className="inline-flex items-center gap-2 text-slate-700 dark:text-dk-text">
          <Icon className="h-4 w-4 text-orange-500 dark:text-orange-400" />
          <span>
            {t('emailSettings.previewLabel')}{' '}
            <span className="font-semibold text-slate-900 dark:text-dk-text">{previewEmail || '—'}</span>
          </span>
        </span>
        <span className="hidden text-slate-400 dark:text-dk-muted md:inline">{t('emailSettings.previewHint')}</span>
      </div>
    );
  };

  const renderForm = () => {
    const title = isAddingNew ? t('emailSettings.addNewEmail') : t('emailSettings.editEmail');
    const hint = isAddingNew ? t('emailSettings.addNewEmailHint') : t('emailSettings.editEmailHint');
    const modeCfg = EMAIL_MODES[formData.emailMode] || EMAIL_MODES.smtp;
    const ModeIcon = modeCfg.Icon;

    return (
      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-100 dark:border-dk-border/80">
          <div>
            <div className="flex items-center gap-2">
              <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${modeCfg.badgeCls}`}>
                <ModeIcon className="mr-1 h-3.5 w-3.5" />
                {t(modeCfg.labelKey)}
              </span>
            </div>
            <p className="mt-1 text-base font-semibold text-slate-900 dark:text-dk-text">{title}</p>
            <p className="mt-1 text-xs text-slate-500 dark:text-dk-text2">{hint}</p>
          </div>
          {selectedEmailId && !isAddingNew ? (
            <button
              type="button"
              onClick={() => handleDelete(selectedEmailId)}
              disabled={isDeletingId === selectedEmailId}
              className="inline-flex items-center gap-2 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-3 py-2 text-xs font-medium text-red-700 dark:text-red-300 transition hover:border-red-300 dark:hover:border-red-700 hover:bg-red-100 dark:hover:bg-red-900/50 disabled:opacity-70"
            >
              {isDeletingId === selectedEmailId ? (
                <span className="inline-block h-3.5 w-3.5 rounded-full border-2 border-red-300 dark:border-red-700 border-t-transparent animate-spin" />
              ) : (
                <HiOutlineTrash className="h-4 w-4" />
              )}
              {t('emailSettings.delete')}
            </button>
          ) : null}
        </div>

        {/* SMTP Mode Badge */}
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center rounded-full border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 px-2.5 py-1 text-xs font-medium text-amber-700 dark:text-amber-300">
            <HiOutlineLockClosed className="mr-1 h-3.5 w-3.5" />
            {t('emailSettings.modeSmtp')}
          </span>
        </div>

        {/* Section 1: Thong tin nguoi gui */}
        <SectionCard
          icon={HiOutlineUser}
          title={t('emailSettings.senderInfo') || 'Thông tin người gửi'}
          subtitle={t('emailSettings.senderInfoSubtitle') || 'Tên hiển thị và email reply-to'}
          accent="orange"
        >
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-slate-700 dark:text-dk-text">{t('emailSettings.displayName')}</label>
              <input
                type="text"
                value={formData.name}
                onChange={(event) => setFormData((prev) => ({ ...prev, name: event.target.value }))}
                className={`w-full border rounded-lg px-3 py-2 text-sm outline-none transition focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 ${
                  formErrors.name ? 'border-red-400 bg-red-50/40 dark:bg-red-950/20 text-slate-900 dark:text-dk-text' : 'border-slate-200 dark:border-dk-border bg-white dark:bg-dk-inset text-slate-900 dark:text-dk-text placeholder:text-slate-400 dark:placeholder:text-dk-muted'
                }`}
                placeholder={t('emailSettings.displayNamePlaceholder')}
              />
              {formErrors.name && <p className="text-xs text-red-600 dark:text-red-400">{formErrors.name}</p>}
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-slate-700 dark:text-dk-text">{t('emailSettings.replyTo')}</label>
              <input
                type="email"
                value={formData.replyTo}
                onChange={(event) => setFormData((prev) => ({ ...prev, replyTo: event.target.value }))}
                className={`w-full border rounded-lg px-3 py-2 text-sm outline-none transition focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 ${
                  formErrors.replyTo ? 'border-red-400 bg-red-50/40 dark:bg-red-950/20 text-slate-900 dark:text-dk-text' : 'border-slate-200 dark:border-dk-border bg-white dark:bg-dk-inset text-slate-900 dark:text-dk-text placeholder:text-slate-400 dark:placeholder:text-dk-muted'
                }`}
                placeholder={t('emailSettings.replyToPlaceholder')}
              />
              {formErrors.replyTo && <p className="text-xs text-red-600 dark:text-red-400">{formErrors.replyTo}</p>}
            </div>
          </div>
        </SectionCard>

        {/* Section 2: Cau hinh SMTP (chi khi mode SMTP) */}
        {isSmtpMode && (
          <SectionCard
            icon={HiOutlineTerminal}
            title={t('emailSettings.smtpConfig') || 'Cấu hình SMTP'}
            subtitle={t('emailSettings.smtpConfigSubtitle') || 'Thông tin server SMTP riêng'}
            accent="amber"
          >
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-slate-700 dark:text-dk-text">{t('emailSettings.smtpHost')}</label>
                <input
                  type="text"
                  value={formData.smtpHost}
                  onChange={(event) => setFormData((prev) => ({ ...prev, smtpHost: event.target.value }))}
                  className={`w-full border rounded-lg px-3 py-2 text-sm outline-none transition focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 ${
                    formErrors.smtpHost ? 'border-red-400 bg-red-50/40 dark:bg-red-950/20 text-slate-900 dark:text-dk-text' : 'border-slate-200 dark:border-dk-border bg-white dark:bg-dk-inset text-slate-900 dark:text-dk-text placeholder:text-slate-400 dark:placeholder:text-dk-muted'
                  }`}
                  placeholder="smtp.gmail.com"
                />
                {formErrors.smtpHost && <p className="text-xs text-red-600 dark:text-red-400">{formErrors.smtpHost}</p>}
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-slate-700 dark:text-dk-text">{t('emailSettings.smtpPort')}</label>
                <input
                  type="text"
                  value={formData.smtpPort}
                  onChange={(event) => setFormData((prev) => ({ ...prev, smtpPort: event.target.value }))}
                  className={`w-full border rounded-lg px-3 py-2 text-sm outline-none transition focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 ${
                    formErrors.smtpPort ? 'border-red-400 bg-red-50/40 dark:bg-red-950/20 text-slate-900 dark:text-dk-text' : 'border-slate-200 dark:border-dk-border bg-white dark:bg-dk-inset text-slate-900 dark:text-dk-text placeholder:text-slate-400 dark:placeholder:text-dk-muted'
                  }`}
                  placeholder="587"
                />
                {formErrors.smtpPort && <p className="text-xs text-red-600 dark:text-red-400">{formErrors.smtpPort}</p>}
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-slate-700 dark:text-dk-text">{t('emailSettings.smtpUsername')}</label>
                <input
                  type="text"
                  value={formData.smtpUsername}
                  onChange={(event) => setFormData((prev) => ({ ...prev, smtpUsername: event.target.value }))}
                  className={`w-full border rounded-lg px-3 py-2 text-sm outline-none transition focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 ${
                    formErrors.smtpUsername ? 'border-red-400 bg-red-50/40 dark:bg-red-950/20 text-slate-900 dark:text-dk-text' : 'border-slate-200 dark:border-dk-border bg-white dark:bg-dk-inset text-slate-900 dark:text-dk-text placeholder:text-slate-400 dark:placeholder:text-dk-muted'
                  }`}
                  placeholder="your@email.com"
                />
                {formErrors.smtpUsername && <p className="text-xs text-red-600 dark:text-red-400">{formErrors.smtpUsername}</p>}
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-slate-700 dark:text-dk-text">{t('emailSettings.smtpPassword')}</label>
                <input
                  type="password"
                  value={formData.smtpPassword}
                  onChange={(event) => setFormData((prev) => ({ ...prev, smtpPassword: event.target.value }))}
                  className={`w-full border rounded-lg px-3 py-2 text-sm outline-none transition focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 ${
                    formErrors.smtpPassword ? 'border-red-400 bg-red-50/40 dark:bg-red-950/20 text-slate-900 dark:text-dk-text' : 'border-slate-200 dark:border-dk-border bg-white dark:bg-dk-inset text-slate-900 dark:text-dk-text placeholder:text-slate-400 dark:placeholder:text-dk-muted'
                  }`}
                  placeholder="••••••••"
                />
                {formErrors.smtpPassword && <p className="text-xs text-red-600 dark:text-red-400">{formErrors.smtpPassword}</p>}
              </div>
            </div>
          </SectionCard>
        )}

        {/* Section: Gioi han gui/ngay (PLAN_GIOI_HAN_GUI_THEO_NGAY_2026-09-22/23, PR-4) */}
        <SectionCard
          icon={HiOutlineChartBar}
          title={t('emailSettings.dailySendLimit')}
          subtitle={t('emailSettings.dailySendLimitSubtitle')}
          accent="amber"
        >
          <div className="space-y-1.5 md:w-1/2">
            <NumberInput
              min={1}
              max={100000}
              value={formData.userDailySendLimit}
              onChange={(v) => setFormData((prev) => ({ ...prev, userDailySendLimit: String(v) }))}
              className={`w-full border rounded-lg px-3 py-2 text-sm outline-none transition focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 ${
                formErrors.userDailySendLimit ? 'border-red-400 bg-red-50/40 dark:bg-red-950/20 text-slate-900 dark:text-dk-text' : 'border-slate-200 dark:border-dk-border bg-white dark:bg-dk-inset text-slate-900 dark:text-dk-text placeholder:text-slate-400 dark:placeholder:text-dk-muted'
              }`}
              placeholder={t('emailSettings.dailySendLimitPlaceholder')}
            />
            {formErrors.userDailySendLimit && (
              <p className="text-xs text-red-600 dark:text-red-400">{formErrors.userDailySendLimit}</p>
            )}
            {/* Nguong 2.000 = daily_email_limit cua goi tra tien cao nhat (Pro). Duoi muc do la
                con so co the dat duoc tren mot goi nao do; tren do chi Enterprise/Custom (khong gioi
                han) moi cham toi. Khac Zalo — ben do 100 la so an toan chong khoa nick, doc lap voi goi. */}
            {!formErrors.userDailySendLimit && Number(formData.userDailySendLimit) > 2000 && (
              <p className="text-xs text-amber-600 dark:text-amber-400">{t('emailSettings.dailySendLimitHighWarning')}</p>
            )}
            <p className="text-xs text-slate-500 dark:text-dk-text2">{t('emailSettings.dailySendLimitEmptyHint')}</p>
          </div>
        </SectionCard>

        {/* Section 3: Huong dan SMTP (chi khi mode SMTP) */}
        {isSmtpMode && (
          <SmtpGuideAccordion t={t} />
        )}

        {/* Preview */}
        {renderFromPreview()}

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-dk-border/80">
          <div className="flex flex-wrap items-center gap-2">
            {isSmtpMode && (
              <button
                type="button"
                onClick={handleTestConnection}
                disabled={isTestingConnection || !formData.smtpHost || !formData.smtpPort || !formData.smtpUsername || !formData.smtpPassword}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-dk-border bg-white dark:bg-dk-surface px-4 py-2 text-sm font-medium text-slate-700 dark:text-dk-text transition hover:bg-slate-50 dark:hover:bg-dk-raised disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isTestingConnection ? (
                  <>
                    <span className="h-4 w-4 rounded-full border-2 border-slate-300 dark:border-dk-border-strong border-t-slate-600 animate-spin" />
                    {t('emailSettings.testingConnection')}
                  </>
                ) : (
                  <>
                    <HiOutlineCheckCircle className="h-4 w-4" />
                    {t('emailSettings.testConnection')}
                  </>
                )}
              </button>
            )}
            {selectedEmailId && !isAddingNew && (
              <button
                type="button"
                onClick={() => setShowTestEmailModal(true)}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-dk-border bg-white dark:bg-dk-surface px-4 py-2 text-sm font-medium text-slate-700 dark:text-dk-text transition hover:bg-slate-50 dark:hover:bg-dk-raised"
              >
                <HiOutlineMail className="h-4 w-4" />
                {t('emailSettings.sendTestEmail')}
              </button>
            )}
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                setSelectedEmailId(null);
                setIsAddingNew(false);
                resetForm();
              }}
              className="rounded-lg border border-slate-300 dark:border-dk-border bg-white dark:bg-dk-surface px-4 py-2 text-sm font-medium text-slate-700 dark:text-dk-text transition hover:bg-slate-50 dark:hover:bg-dk-raised"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={isSaving || !isValidForm}
              className="inline-flex items-center gap-2 rounded-lg bg-orange-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-orange-700 disabled:cursor-not-allowed disabled:opacity-70"
            >
              {isSaving ? (
                <>
                  <span className="h-4 w-4 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                  {t('common.saving') || 'Đang lưu...'}
                </>
              ) : (
                <>
                  <HiOutlineCheckCircle className="h-4 w-4" />
                  {isAddingNew ? t('emailSettings.addEmail') : t('common.save')}
                </>
              )}
            </button>
          </div>
        </div>
      </form>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <PageHeader
        icon={HiOutlineMail}
        title={t('emailSettings.title')}
        subtitle={t('emailSettings.subtitle')}
        actions={
          <HeaderActions>
            <RefreshButton onClick={refresh} loading={isRefreshing} />
            <PrimaryActionButton icon={HiOutlinePlus} onClick={openNew}>
              {t('emailSettings.addNewEmail')}
            </PrimaryActionButton>
          </HeaderActions>
        }
      />

      {/* Main Content */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Left: Email List */}
        <div className="lg:col-span-1">
          <div className="bg-white dark:bg-dk-surface border border-slate-200 dark:border-dk-border rounded-2xl overflow-hidden">
            <div className="flex items-center gap-2 px-4 py-3 border-b border-slate-100 dark:border-dk-border/80">
              <HiOutlineMail className="h-4 w-4 text-orange-500 dark:text-orange-400" />
              <p className="text-sm font-semibold text-slate-900 dark:text-dk-text">{t('emailSettings.listTitle')}</p>
            </div>
            {renderList()}
          </div>
        </div>

        {/* Right: Form */}
        <div className="lg:col-span-2">
          {!selectedEmailId && !isAddingNew ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 dark:border-dk-border bg-slate-50 dark:bg-dk-bg px-6 py-16 text-center">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-orange-100 dark:bg-orange-950/40 text-orange-600 dark:text-orange-400">
                <HiOutlineSparkles className="h-7 w-7" />
              </div>
              <p className="text-base font-semibold text-slate-900 dark:text-dk-text">{t('emailSettings.selectEmailToView')}</p>
              <p className="mt-1 max-w-xs text-sm text-slate-500 dark:text-dk-text2">{t('emailSettings.selectEmailToEditTip')}</p>
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-200 dark:border-dk-border bg-white dark:bg-dk-surface p-5 shadow-sm">
              {renderForm()}
            </div>
          )}
        </div>
      </div>

      {/* Test Email Modal */}
      <TestEmailModal
        isOpen={showTestEmailModal}
        onClose={() => setShowTestEmailModal(false)}
        onSend={handleSendTestEmail}
        isSending={isSendingTest}
        t={t}
      />
    </div>
  );
};

export default EmailSettings;
