/* eslint-disable no-unused-vars, react-hooks/exhaustive-deps */
import { useEffect, useMemo, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import toast from 'react-hot-toast';
import { useI18n } from '../../i18n';
import PageHeader from '../../components/common/PageHeader';
import NumberInput from '../../components/common/NumberInput';
import { HeaderActions, PrimaryActionButton, RefreshButton } from '../../components/common/HeaderActionButtons';
import {
  HiOutlineChatAlt2,
  HiOutlineCheckCircle,
  HiOutlineClipboardCopy,
  HiOutlineExclamationCircle,
  HiOutlineLogout,
  HiOutlineQrcode,
  HiOutlineRefresh,
  HiOutlineTrash,
  HiOutlineXCircle,
  HiOutlineQuestionMarkCircle,
} from 'react-icons/hi';
import { formatCampaignDateTime } from '../../features/campaigns/utils/campaignDateTime.helpers';
import zaloSettingsApiService from '../../features/settings/services/zaloSettingsApi.service';
import { useAuthStore } from '../../stores/authStore';
import ConfirmModal from '../../components/common/ConfirmModal';
import { AccountListSkeleton } from '../../components/common/Skeleton';

/**
 * Chuẩn hóa dữ liệu tài khoản Zalo trả về từ API
 * để UI luôn dùng cùng một shape.
 *
 * @param {Record<string, any>} account dữ liệu account thô
 * @returns {{
 *  id: string;
 *  displayName: string;
 *  zaloUserId: string;
 *  zaloName: string;
 *  zaloPhone: string;
 *  status: string;
 *  isActive: boolean;
 *  isDefault: boolean;
 *  loginMethod: string;
 *  notes: string;
 *  creatorName: string;
 *  createdBy: { name: string } | null;
 *  updatedAt: string | null;
 * }}
 */
function normalizeAccount(account = {}) {
  return {
    id: String(account.id || crypto.randomUUID()),
    displayName: account.displayName || account.name || 'Zalo Account',
    zaloUserId: String(account.zaloUserId || account.oaId || account.accountId || ''),
    zaloName: String(account.zaloName || account.fullName || ''),
    zaloPhone: String(account.zaloPhone || account.phoneNumber || ''),
    status: account.status || 'disconnected',
    isActive: account.isActive ?? true,
    isDefault: account.isDefault ?? false,
    lastRestoreAttemptAt: account.lastRestoreAttemptAt || null,
    restoreFailCount: Number(account.restoreFailCount || 0),
    loginMethod: account.loginMethod || 'qr',
    notes: account.notes || '',
    creatorName: String(account.creatorName || account.createdBy?.name || ''),
    createdBy: account?.createdBy?.name
      ? { name: String(account.createdBy.name) }
      : (account.creatorName ? { name: String(account.creatorName) } : null),
    assignedEmployeeCount: Number.isFinite(Number(account.assignedEmployeeCount)) && account.assignedEmployeeCount !== null
      ? Number(account.assignedEmployeeCount)
      : null,
    updatedAt: account.updatedAt || account.lastSyncAt || null,
    userDailySendLimit: account.userDailySendLimit ?? account.user_daily_send_limit ?? null,
    sendSpeed: account.sendSpeed || 'safe',
    autoAcceptFriendRequests: account.autoAcceptFriendRequests === true,
  };
}

// Trạng thái cho phép bấm "Đăng xuất" (tài khoản còn nối được hoặc phiên đã hết hạn). `logged_out` thì không còn gì để đăng xuất.
const LOGOUT_ELIGIBLE_STATUSES = new Set(['connected', 'needs_reauth', 'disconnected']);

// P12 — `readOnly`: gói không có kênh Zalo -> chỉ xem/đặt mặc định/xoá tài khoản cũ, KHÔNG có nút tạo QR/quét lại/khôi phục phiên.
const ZaloSettings = ({ readOnly = false } = {}) => {
  const { t } = useI18n();
  const activeContext = useAuthStore((state) => state.activeContext);
  const isEmployeeContext = activeContext?.type === 'employee';
  const [accountToDelete, setAccountToDelete] = useState(null);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [accountToLogout, setAccountToLogout] = useState(null);
  const [isLoggingOutAccount, setIsLoggingOutAccount] = useState(false);
  const [accounts, setAccounts] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isCreatingQr, setIsCreatingQr] = useState(false);
  const [restoringAccountIds, setRestoringAccountIds] = useState([]);
  const [retryingAccountIds, setRetryingAccountIds] = useState([]);
  // Ô nhập giới hạn gửi/ngày sửa tại chỗ trên từng dòng tài khoản (PLAN_GIOI_HAN_GUI_THEO_NGAY
  // 2026-09-22/23, PR-4). Nháp riêng theo accountId — chưa lưu thì không đụng vào `accounts` gốc.
  const [sendLimitDrafts, setSendLimitDrafts] = useState({});
  const [savingSendLimitIds, setSavingSendLimitIds] = useState([]);
  const [sendSpeedDrafts, setSendSpeedDrafts] = useState({});
  const [savingSendSpeedIds, setSavingSendSpeedIds] = useState([]);
  // Công tắc "tự động đồng ý lời mời kết bạn": lưu NGAY khi bấm (không có nút Lưu), khoá công tắc của nick đang lưu.
  const [savingAutoAcceptIds, setSavingAutoAcceptIds] = useState([]);
  const [cooldownMinutesInput, setCooldownMinutesInput] = useState('');
  const [savedCooldownMinutes, setSavedCooldownMinutes] = useState(null);
  const [mutexTimeoutMinutes, setMutexTimeoutMinutes] = useState(5);
  const [savingCooldown, setSavingCooldown] = useState(false);
  const [isBackendReady, setIsBackendReady] = useState(true);
  const [backendModeMessage, setBackendModeMessage] = useState('');
  const [showHelp, setShowHelp] = useState(false);
  const [qrPreview, setQrPreview] = useState({
    isOpen: false,
    image: '',
    path: '',
    sessionKey: '',
  });

  const sortedAccounts = useMemo(() => {
    return [...accounts].sort((a, b) => {
      if (a.isDefault && !b.isDefault) return -1;
      if (!a.isDefault && b.isDefault) return 1;
      return a.displayName.localeCompare(b.displayName, 'vi');
    });
  }, [accounts]);

  /**
   * Tải danh sách account từ backend.
   */
  const fetchAccounts = useCallback(async () => {
    try {
      const response = await zaloSettingsApiService.listAccounts();
      const apiItems = response.data?.data?.items;
      const normalized = Array.isArray(apiItems) ? apiItems.map(normalizeAccount) : [];
      setAccounts(normalized);
      setIsBackendReady(true);
      setBackendModeMessage('');
    } catch (error) {
      setAccounts([]);
      setIsBackendReady(false);
      const status = error?.response?.status;
      const code = error?.response?.data?.code;
      if (status === 404) {
        setBackendModeMessage(t('zaloSettings.backendRouteMissing'));
      } else if (code === 'ZALO_SETTINGS_TABLE_MISSING') {
        setBackendModeMessage(t('zaloSettings.backendTableMissing'));
      } else {
        setBackendModeMessage(t('zaloSettings.backendConnectionFailed'));
      }
    } finally {
      setIsLoading(false);
    }
  }, [t]);

  useEffect(() => {
    fetchAccounts();
    if (typeof zaloSettingsApiService.getCooldownConfig === 'function') {
      zaloSettingsApiService.getCooldownConfig()
        .then((res) => {
          const cfg = res?.data?.data;
          if (!cfg) return;
          const mins = cfg.phoneLookupCooldownMinutes ?? null;
          setSavedCooldownMinutes(mins);
          setCooldownMinutesInput(mins ? String(mins) : '');
          if (Number.isFinite(Number(cfg.mutexTimeoutMinutes)) && Number(cfg.mutexTimeoutMinutes) > 0) {
            setMutexTimeoutMinutes(Number(cfg.mutexTimeoutMinutes));
          }
        })
        .catch(() => {});
    }
  }, []);

  const handleSaveCooldownConfig = async () => {
    const trimmed = String(cooldownMinutesInput ?? '').trim();
    const payload = trimmed === '' || Number(trimmed) === 0 ? null : Number(trimmed);
    if (payload !== null && (!Number.isInteger(payload) || payload < 1 || payload > 1440)) {
      toast.error('Thời gian tạm nghỉ phải là số nguyên từ 1 đến 1440 phút (hoặc để trống)');
      return;
    }
    setSavingCooldown(true);
    try {
      const res = await zaloSettingsApiService.updateCooldownConfig(payload);
      const mins = res?.data?.data?.phoneLookupCooldownMinutes ?? null;
      setSavedCooldownMinutes(mins);
      setCooldownMinutesInput(mins ? String(mins) : '');
      toast.success(
        res?.data?.message
          || (mins
            ? `Đã lưu thời gian tạm nghỉ: ${mins} phút`
            : 'Đã đưa thời gian tạm nghỉ về mặc định (tới 00:00 giờ VN)')
      );
    } catch (error) {
      toast.error(error?.response?.data?.message || 'Không thể lưu thời gian tạm nghỉ');
    } finally {
      setSavingCooldown(false);
    }
  };

  // Auto-refresh when page regains focus (e.g., after tab switch or server restart)
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        fetchAccounts();
      }
    };

    const handleFocus = () => {
      fetchAccounts();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleFocus);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleFocus);
    };
  }, [fetchAccounts]);

  const copyText = async (value, successMsg) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(successMsg);
    } catch (_error) {
      toast.error(t('zaloSettings.copyFailed'));
    }
  };

  const handleRefreshStatus = async () => {
    setIsRefreshing(true);
    await fetchAccounts();
    setIsRefreshing(false);
    toast.success(t('zaloSettings.refreshSuccess'));
  };

  const promptDeleteAccount = (account) => {
    setAccountToDelete(account);
  };

  const handleConfirmDelete = async () => {
    if (!accountToDelete) return;

    if (!isBackendReady) {
      toast.error(t('zaloSettings.backendNotReady'));
      return;
    }

    setIsDeletingAccount(true);
    try {
      await zaloSettingsApiService.deleteAccount(accountToDelete.id);
      await fetchAccounts();
      toast.success(t('zaloSettings.deleteSuccess'));
      setAccountToDelete(null);
    } catch (error) {
      toast.error(error.response?.data?.message || t('zaloSettings.deleteFailed'));
    } finally {
      setIsDeletingAccount(false);
    }
  };

  const promptLogoutAccount = (account) => {
    setAccountToLogout(account);
  };

  /**
   * Đăng xuất Zalo: hội thoại + tin nhắn của tài khoản ẩn khỏi Hộp thư cho tới khi chính tài khoản Zalo này quét QR lại.
   * Không xoá dữ liệu.
   */
  const handleConfirmLogout = async () => {
    if (!accountToLogout) return;

    if (!isBackendReady) {
      toast.error(t('zaloSettings.backendNotReady'));
      return;
    }

    setIsLoggingOutAccount(true);
    try {
      await zaloSettingsApiService.logoutAccount(accountToLogout.id);
      await fetchAccounts();
      toast.success(t('zaloSettings.logoutSuccess'));
      setAccountToLogout(null);
    } catch (error) {
      toast.error(error.response?.data?.message || t('zaloSettings.logoutFailed'));
    } finally {
      setIsLoggingOutAccount(false);
    }
  };

  const handleSetDefault = async (accountId) => {
    if (!isBackendReady) {
      toast.error(t('zaloSettings.backendNotReady'));
      return;
    }

    try {
      await zaloSettingsApiService.setDefaultAccount(accountId);
      await fetchAccounts();
      toast.success(t('zaloSettings.setDefaultSuccess'));
    } catch (error) {
      toast.error(error.response?.data?.message || t('zaloSettings.setDefaultFailed'));
    }
  };

  /** Giá trị đang hiện trên ô nhập — ưu tiên nháp chưa lưu, không thì giá trị đã lưu. */
  const getSendLimitDraft = (account) => {
    if (Object.prototype.hasOwnProperty.call(sendLimitDrafts, account.id)) {
      return sendLimitDrafts[account.id];
    }
    return account.userDailySendLimit != null ? String(account.userDailySendLimit) : '';
  };

  const handleSaveSendLimit = async (account) => {
    if (!isBackendReady) {
      toast.error(t('zaloSettings.backendNotReady'));
      return;
    }

    const raw = getSendLimitDraft(account).trim();
    if (raw) {
      const parsed = Number(raw);
      // 0, số âm, số thập phân đều chặn ở đây — đừng để backend trả 400
      // (validator isInt({min:1,max:100000}) của PATCH .../send-limit).
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 100000) {
        toast.error(t('zaloSettings.dailySendLimitInvalid'));
        return;
      }
    }

    setSavingSendLimitIds((prev) => [...prev, account.id]);
    try {
      // Body PHẢI luôn có field này, ô trống = gửi null tường minh để bỏ giới hạn — KHÔNG được
      // gửi body rỗng (backend trả 400, xem zaloSettingsApi.service.js).
      await zaloSettingsApiService.updateSendLimit(account.id, raw ? Number(raw) : null);
      await fetchAccounts();
      setSendLimitDrafts((prev) => {
        const next = { ...prev };
        delete next[account.id];
        return next;
      });
      toast.success(t('zaloSettings.dailySendLimitSaveSuccess'));
    } catch (error) {
      toast.error(error.response?.data?.message || t('zaloSettings.dailySendLimitSaveFailed'));
    } finally {
      setSavingSendLimitIds((prev) => prev.filter((id) => id !== account.id));
    }
  };

  /** Tốc độ gửi đang chọn (ưu tiên nháp chưa lưu, fallback về account.sendSpeed hoặc 'safe'). */
  const getSendSpeedDraft = (account) => {
    if (Object.prototype.hasOwnProperty.call(sendSpeedDrafts, account.id)) {
      return sendSpeedDrafts[account.id];
    }
    return account.sendSpeed || 'safe';
  };

  const handleSaveSendSpeed = async (account) => {
    if (!isBackendReady) {
      toast.error(t('zaloSettings.backendNotReady'));
      return;
    }

    const speed = getSendSpeedDraft(account);
    if (!['safe', 'fast'].includes(speed)) {
      return;
    }

    setSavingSendSpeedIds((prev) => [...prev, account.id]);
    try {
      await zaloSettingsApiService.updateSendSpeed(account.id, speed);
      await fetchAccounts();
      setSendSpeedDrafts((prev) => {
        const next = { ...prev };
        delete next[account.id];
        return next;
      });
      toast.success(t('zaloSettings.sendSpeedSaveSuccess'));
    } catch (error) {
      toast.error(error.response?.data?.message || t('zaloSettings.sendSpeedSaveFailed'));
    } finally {
      setSavingSendSpeedIds((prev) => prev.filter((id) => id !== account.id));
    }
  };

  const handleToggleAutoAccept = async (account) => {
    if (!isBackendReady) {
      toast.error(t('zaloSettings.backendNotReady'));
      return;
    }

    const next = !account.autoAcceptFriendRequests;
    setSavingAutoAcceptIds((prev) => [...prev, account.id]);
    try {
      await zaloSettingsApiService.updateAutoAcceptFriends(account.id, next);
      await fetchAccounts();
      toast.success(t(next ? 'zaloSettings.autoAcceptFriendsEnabledSuccess' : 'zaloSettings.autoAcceptFriendsDisabledSuccess'));
    } catch (error) {
      toast.error(error.response?.data?.message || t('zaloSettings.autoAcceptFriendsSaveFailed'));
    } finally {
      setSavingAutoAcceptIds((prev) => prev.filter((id) => id !== account.id));
    }
  };

  const handleConnectByQr = async () => {
    if (!isBackendReady) {
      toast.error(backendModeMessage || t('zaloSettings.backendNotReady'));
      return;
    }

    try {
      setIsCreatingQr(true);
      const response = await zaloSettingsApiService.createLoginQr();
      const qrPath = response.data?.data?.qrPath;
      const qrImage = response.data?.data?.qrImage;
      const sessionKey = response.data?.data?.sessionKey;
      if (qrPath) {
        await copyText(qrPath, t('zaloSettings.copiedQrPath'));
      }
      if (qrImage && sessionKey) {
        setQrPreview({
          isOpen: true,
          image: qrImage,
          path: qrPath || '',
          sessionKey,
        });
        toast.success(t('zaloSettings.qrSuccess'));
      } else {
        toast.error(t('zaloSettings.qrDataMissing'));
      }
    } catch (error) {
      toast.error(error.response?.data?.message || t('zaloSettings.qrFailed'));
    } finally {
      setIsCreatingQr(false);
    }
  };

  /**
   * Trigger QR login flow again for disconnected account.
   *
   * @param {{displayName?: string}} account
   * @returns {Promise<void>}
   */
  const handleReconnectByQr = async (account) => {
    const displayName = String(account?.displayName || '').trim();
    if (displayName) {
      toast(t('zaloSettings.reconnectQrHint'), {
        icon: 'ℹ️',
      });
    }
    await handleConnectByQr();
  };

  /**
   * Re-enable automatic restore after needs_reauth (does not login).
   *
   * @param {{ id: string }} account
   * @returns {Promise<void>}
   */
  const handleRetryRestore = async (account) => {
    const accountId = account?.id;
    if (!accountId) return;
    setRetryingAccountIds((prev) => [...prev, accountId]);
    try {
      await zaloSettingsApiService.retryRestore(accountId);
      toast.success(t('zaloSettings.retryRestoreSuccess'));
      await fetchAccounts();
    } catch (error) {
      toast.error(error?.response?.data?.message || t('zaloSettings.retryRestoreFailed'));
    } finally {
      setRetryingAccountIds((prev) => prev.filter((id) => id !== accountId));
    }
  };

  /**
   * Khôi phục session Zalo từ cookie đã lưu cho một account.
   *
   * @param {{ id: string; displayName?: string }} account
   * @returns {Promise<void>}
   */
  const handleRestoreSession = async (account) => {
    const accountId = String(account?.id || '').trim();
    if (!accountId) {
      toast.error(t('zaloSettings.missingAccountId'));
      return;
    }
    if (!isBackendReady) {
      toast.error(backendModeMessage || t('zaloSettings.backendNotReady'));
      return;
    }

    setRestoringAccountIds((prev) => (prev.includes(accountId) ? prev : [...prev, accountId]));
    try {
      await zaloSettingsApiService.restoreSession(accountId);
      await fetchAccounts();
      toast.success(t('zaloSettings.restoreSuccess', { accountName: account?.displayName || 'Zalo Account' }));
    } catch (error) {
      const status = error?.response?.status;
      if (status === 404) {
        toast.error(t('zaloSettings.restoreNotSupported'));
      } else {
        toast.error(error?.response?.data?.message || t('zaloSettings.restoreFailed'));
      }
    } finally {
      setRestoringAccountIds((prev) => prev.filter((id) => id !== accountId));
    }
  };

  const closeQrPreview = () => {
    setQrPreview({
      isOpen: false,
      image: '',
      path: '',
      sessionKey: '',
    });
  };

  useEffect(() => {
    if (!qrPreview.isOpen || !qrPreview.sessionKey) return undefined;

    let disposed = false;
    let timerId = null;

    const pollStatus = async () => {
      if (disposed) return;
      try {
        const response = await zaloSettingsApiService.getLoginQrStatus(qrPreview.sessionKey);
        const status = response.data?.data?.status;
        const message = response.data?.data?.message;
        const account = response.data?.data?.account;

        if (status === 'connected') {
          toast.success(message || t('zaloSettings.loginSuccess'));
          if (account?.displayName) {
            toast.success(`${t('zaloSettings.loginSuccessSaved')} ${account.displayName}`);
          }
          await fetchAccounts();
          closeQrPreview();
          return;
        }

        if (status === 'failed') {
          toast.error(message || t('zaloSettings.loginFailed'));
          closeQrPreview();
        }
      } catch (error) {
        if (error?.response?.status === 404) {
          toast.error(t('zaloSettings.qrExpired'));
          closeQrPreview();
        }
      }
    };

    pollStatus();
    timerId = window.setInterval(pollStatus, 3000);

    return () => {
      disposed = true;
      if (timerId) {
        window.clearInterval(timerId);
      }
    };

  }, [qrPreview.isOpen, qrPreview.sessionKey]);

  return (
    <div className="space-y-6">
      <PageHeader
        icon={HiOutlineChatAlt2}
        title={t('zaloSettings.title')}
        subtitle={t('zaloSettings.description')}
        actions={
          <HeaderActions>
            <RefreshButton onClick={handleRefreshStatus} loading={isRefreshing} />
            {/* Cùng handler với nút "Tạo QR đăng nhập" trong thẻ bên dưới; cùng điều kiện hiện (gói có kênh Zalo). */}
            {!readOnly && (
              <PrimaryActionButton icon={HiOutlineQrcode} onClick={handleConnectByQr} disabled={isCreatingQr}>
                {isCreatingQr ? t('zaloSettings.creatingQr') : t('zaloSettings.scanQr')}
              </PrimaryActionButton>
            )}
          </HeaderActions>
        }
      />

      {!isBackendReady && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-amber-900 dark:text-amber-300 shadow-2xs">
          <div className="flex items-start gap-2">
            <HiOutlineExclamationCircle className="w-5 h-5 mt-0.5 text-amber-600 dark:text-amber-400" />
            <div className="text-sm">
              <p className="font-semibold">{t('zaloSettings.backendNotReadyTitle')}</p>
              <p className="mt-1">
                {backendModeMessage || t('zaloSettings.backendNotReadyNote')}
              </p>
            </div>
          </div>
        </div>
      )}

      {!readOnly && (
        <div className="rounded-2xl border border-slate-200/90 dark:border-dk-border bg-white dark:bg-dk-surface p-6 shadow-2xs space-y-4">
          <div className="flex items-center gap-2 text-slate-900 dark:text-dk-text">
            <HiOutlineQrcode className="w-5 h-5 text-orange-500 dark:text-orange-400" />
            <h2 className="text-base sm:text-lg font-bold">{t('zaloSettings.loginByQr')}</h2>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleConnectByQr}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white text-xs sm:text-sm font-bold shadow-sm hover:shadow transition-all duration-150 disabled:opacity-50"
              disabled={isCreatingQr}
            >
              <HiOutlineQrcode className="w-4 h-4" />
              {isCreatingQr ? t('zaloSettings.creatingQr') : t('zaloSettings.createQrLogin')}
            </button>
          </div>
        </div>
      )}

      <div className="rounded-2xl border border-slate-200/90 dark:border-dk-border bg-white dark:bg-dk-surface p-6 shadow-2xs">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-dk-text">{t('zaloSettings.accounts')}</h2>
          <span className="text-xs sm:text-sm font-medium text-slate-500 dark:text-dk-text2">{t('zaloSettings.totalAccounts')}: {sortedAccounts.length}</span>
        </div>

        {isLoading ? (
          <AccountListSkeleton count={2} />
        ) : sortedAccounts.length === 0 ? (
          readOnly ? (
            <div className="text-center py-12 text-slate-400 dark:text-dk-muted">
              <HiOutlineChatAlt2 className="w-12 h-12 mx-auto mb-3 text-slate-300 dark:text-dk-muted" />
              <p className="text-sm font-medium">{t('zaloSettings.noAccounts')}</p>
            </div>
          ) : (
            // Lần đầu nối Zalo (27/10/2026): người mới rơi nhiều nhất ở bước này — 7/39 người đăng nhập thêm được nick.
            // Nút dưới đây là nút "Thêm tài khoản Zalo đầu tiên" mà bài hướng dẫn `zalo-account` đã tả; nó gọi ĐÚNG
            // `handleConnectByQr` như nút "Tạo QR đăng nhập" ở thẻ trên (không đổi hành vi nút đó).
            <div className="py-8 sm:py-10 max-w-xl mx-auto" data-testid="zalo-first-connect">
              <div className="text-center text-slate-400 dark:text-dk-muted">
                <HiOutlineChatAlt2 className="w-12 h-12 mx-auto mb-3 text-slate-300 dark:text-dk-muted" />
                <p className="text-sm font-semibold text-slate-700 dark:text-dk-text">{t('zaloSettings.noAccounts')}</p>
              </div>
              <ol className="mt-5 space-y-2.5">
                {[
                  t('zaloSettings.firstConnectStep1'),
                  t('zaloSettings.firstConnectStep2'),
                  t('zaloSettings.firstConnectStep3'),
                  t('zaloSettings.firstConnectStep4'),
                ].map((text, index) => (
                  <li key={index} className="flex items-start gap-3 text-sm text-slate-600 dark:text-dk-text2">
                    <span className="mt-0.5 inline-flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-orange-50 dark:bg-orange-950/40 text-xs font-bold text-orange-600 dark:text-orange-300 border border-orange-200/80 dark:border-orange-800">
                      {index + 1}
                    </span>
                    <span>{text}</span>
                  </li>
                ))}
              </ol>
              <div className="mt-6 flex justify-center">
                <button
                  type="button"
                  onClick={handleConnectByQr}
                  className="inline-flex items-center gap-1.5 px-5 py-3 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white text-sm font-bold shadow-sm hover:shadow transition-all duration-150 disabled:opacity-50"
                  disabled={isCreatingQr}
                >
                  <HiOutlineQrcode className="w-5 h-5" />
                  {isCreatingQr ? t('zaloSettings.creatingQr') : t('zaloSettings.addFirstAccount')}
                </button>
              </div>
            </div>
          )
        ) : (
          <div className="space-y-3">
            <div
              className="rounded-xl border border-amber-200/80 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/25 p-4"
              data-testid="zalo-cooldown-config-card"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-dk-text">
                    Thời gian tạm nghỉ &amp; tự mở khoá kết nối Zalo
                  </h4>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-dk-text2">
                    Khi chạm giới hạn tra SĐT, tài khoản sẽ tạm nghỉ theo số phút này (để trống = nghỉ tới 00:00 giờ VN).
                    {' '}
                    Nếu kết nối Zalo bị treo, hệ thống tự mở khoá sau <strong>{mutexTimeoutMinutes} phút</strong>.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <label htmlFor="zalo-cooldown-minutes" className="text-xs font-medium text-slate-700 dark:text-dk-text">
                    Tạm nghỉ (phút):
                  </label>
                  <div className="w-28">
                    <NumberInput
                      id="zalo-cooldown-minutes"
                      min={1}
                      max={1440}
                      value={cooldownMinutesInput}
                      onChange={(v) => setCooldownMinutesInput(String(v ?? ''))}
                      className="input py-1 text-sm"
                      placeholder="Mặc định"
                      disabled={readOnly || savingCooldown}
                    />
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary text-xs"
                    onClick={handleSaveCooldownConfig}
                    disabled={readOnly || savingCooldown}
                  >
                    {savingCooldown ? t('common.saving') : t('common.save')}
                  </button>
                </div>
              </div>
              {savedCooldownMinutes && (
                <p className="mt-2 text-xs text-amber-800 dark:text-amber-300">
                  Đang áp dụng: tạm nghỉ <strong>{savedCooldownMinutes} phút</strong> sau khi chạm ngưỡng tra SĐT.
                </p>
              )}
            </div>
            {sortedAccounts.map((account) => (
              <div key={account.id} className="rounded-xl border border-slate-200/90 dark:border-dk-border bg-slate-50/40 dark:bg-dk-raised hover:bg-slate-50/70 dark:hover:bg-dk-strong p-4 transition-colors">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center flex-wrap gap-2">
                      <h3 className="font-semibold text-slate-900 dark:text-dk-text">{account.displayName}</h3>
                      {account.isDefault && (
                        <span className="inline-flex items-center text-xs px-2.5 py-0.5 rounded-full font-semibold bg-orange-50 dark:bg-orange-950/40 text-orange-700 dark:text-orange-300 border border-orange-200/80 dark:border-orange-800 shadow-2xs">
                          {t('zaloSettings.default')}
                        </span>
                      )}
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-0.5 rounded-full font-semibold border shadow-2xs ${
                          account.status === 'connected' && account.isActive
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-800'
                            : account.status === 'needs_reauth'
                              ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200/80 dark:border-amber-800'
                              : account.status === 'logged_out'
                                ? 'bg-slate-100 dark:bg-dk-raised text-slate-600 dark:text-dk-text2 border-slate-200/80 dark:border-dk-border'
                                : 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border-red-200/80 dark:border-red-800'
                        }`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${
                          account.status === 'connected' && account.isActive
                            ? 'bg-emerald-500'
                            : account.status === 'needs_reauth'
                              ? 'bg-amber-500'
                              : account.status === 'logged_out'
                                ? 'bg-slate-400'
                                : 'bg-red-500'
                        }`} />
                        {account.status === 'connected' && account.isActive
                          ? t('zaloSettings.connected')
                          : account.status === 'needs_reauth'
                            ? t('zaloSettings.needsReauth')
                            : account.status === 'logged_out'
                              ? t('zaloSettings.loggedOut')
                              : t('zaloSettings.disconnected')}
                      </span>
                      {account.phoneLookupCooldownUntil && new Date(account.phoneLookupCooldownUntil).getTime() > Date.now() && (
                        <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                          {t('zaloSettings.phoneLookupCooldownBadge', {
                            until: formatCampaignDateTime(account.phoneLookupCooldownUntil),
                          })}
                        </span>
                      )}
                    </div>
                    {account.status === 'needs_reauth' && (
                      <p className="text-sm text-amber-800 dark:text-amber-300 mt-2">
                        {t('zaloSettings.needsReauthHint')}
                        {account.lastRestoreAttemptAt
                          ? ` ${t('zaloSettings.lastRestoreAttempt')}: ${formatCampaignDateTime(account.lastRestoreAttemptAt)}`
                          : ''}
                      </p>
                    )}
                    {account.status === 'logged_out' && (
                      <p className="text-sm text-slate-600 dark:text-dk-text2 mt-2">
                        {t('zaloSettings.loggedOutHint')}
                      </p>
                    )}
                    <p className="text-sm text-gray-600 dark:text-dk-text mt-1">
                      {t('zaloSettings.zaloId')}: {account.zaloUserId || t('zaloSettings.notConfigured')}
                    </p>
                    <p className="text-sm text-gray-600 dark:text-dk-text mt-1">
                      {t('zaloSettings.zaloName')}: {account.zaloName || account.displayName || t('zaloSettings.unknown')}
                    </p>
                    <p className="text-sm text-gray-600 dark:text-dk-text mt-1">
                      {t('zaloSettings.phone')}: {account.zaloPhone || t('zaloSettings.unknown')}
                    </p>
                    {account.assignedEmployeeCount !== null && (
                      <p className="text-sm text-gray-600 dark:text-dk-text mt-1">
                        {t('zaloSettings.assignedEmployees', { count: account.assignedEmployeeCount })}
                      </p>
                    )}
                    <p className="text-xs text-gray-500 dark:text-dk-text2 mt-1">
                      {t('zaloSettings.lastSync')}: {account.updatedAt ? formatCampaignDateTime(account.updatedAt) : 'N/A'}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <label htmlFor={`send-limit-${account.id}`} className="text-sm text-gray-600 dark:text-dk-text">
                        {t('zaloSettings.dailySendLimit')}:
                      </label>
                      {/* Bề rộng phải đặt Ở ĐÂY, không phải trên <input>: lớp `.input` dùng
                            `@apply w-full` và nằm ngoài `@layer` nên nó thắng mọi utility w-* đặt
                            trực tiếp trên ô. w-28 (112px) làm placeholder "Để trống = không giới hạn"
                            bị cắt còn "Để trống = kh". */}
                      <div className="w-44">
                        <NumberInput
                          id={`send-limit-${account.id}`}
                          min={1}
                          max={100000}
                          value={getSendLimitDraft(account)}
                          onChange={(v) => setSendLimitDrafts((prev) => ({ ...prev, [account.id]: String(v) }))}
                          className="input py-1 text-sm"
                          placeholder={t('zaloSettings.dailySendLimitPlaceholder')}
                        />
                      </div>
                      <button
                        type="button"
                        className="btn btn-secondary text-xs"
                        onClick={() => handleSaveSendLimit(account)}
                        disabled={savingSendLimitIds.includes(account.id)}
                      >
                        {savingSendLimitIds.includes(account.id) ? t('common.saving') : t('common.save')}
                      </button>
                      {Number(getSendLimitDraft(account)) > 100 && (
                        <span className="text-xs text-amber-600 dark:text-amber-400">{t('zaloSettings.dailySendLimitHighWarning')}</span>
                      )}
                    </div>
                    <div className="mt-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <label htmlFor={`send-speed-${account.id}`} className="text-sm text-gray-600 dark:text-dk-text">
                          {t('zaloSettings.sendSpeed')}:
                        </label>
                        <div className="w-64">
                          <select
                            id={`send-speed-${account.id}`}
                            value={getSendSpeedDraft(account)}
                            onChange={(e) => setSendSpeedDrafts((prev) => ({ ...prev, [account.id]: e.target.value }))}
                            className="input py-1 text-sm"
                          >
                            {account.sendSpeed === 'custom' && !Object.prototype.hasOwnProperty.call(sendSpeedDrafts, account.id) && (
                              <option value="custom" disabled>
                                {t('zaloSettings.sendSpeedCustom')}
                              </option>
                            )}
                            <option value="safe">
                              {t('zaloSettings.sendSpeedSafe')}
                            </option>
                            <option value="fast">
                              {t('zaloSettings.sendSpeedFast')}
                            </option>
                          </select>
                        </div>
                        <button
                          type="button"
                          className="btn btn-secondary text-xs"
                          onClick={() => handleSaveSendSpeed(account)}
                          disabled={
                            savingSendSpeedIds.includes(account.id)
                            || getSendSpeedDraft(account) === 'custom'
                          }
                        >
                          {savingSendSpeedIds.includes(account.id) ? t('common.saving') : t('common.save')}
                        </button>
                        {getSendSpeedDraft(account) === 'fast' && (
                          <span className="text-xs text-amber-600 dark:text-amber-400">
                            {t('zaloSettings.sendSpeedFastWarning')}
                          </span>
                        )}
                      </div>
                      {account.sendSpeed === 'custom' && (
                        <p className="text-xs text-gray-500 dark:text-dk-text2 mt-1 italic">
                          {t('zaloSettings.sendSpeedCustom')}
                        </p>
                      )}
                      <p className="text-xs text-gray-400 dark:text-dk-text2 mt-0.5">
                        {t('zaloSettings.sendSpeedAppliedNextRunHint')}
                      </p>
                    </div>
                    <div className="mt-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          role="switch"
                          aria-checked={account.autoAcceptFriendRequests}
                          aria-labelledby={`auto-accept-friends-label-${account.id}`}
                          disabled={readOnly || savingAutoAcceptIds.includes(account.id)}
                          onClick={() => handleToggleAutoAccept(account)}
                          className={`relative inline-flex h-6 w-11 flex-shrink-0 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-primary-500 focus:ring-offset-2 ${
                            readOnly || savingAutoAcceptIds.includes(account.id) ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
                          } ${account.autoAcceptFriendRequests ? 'bg-primary-500' : 'bg-gray-300 dark:bg-dk-muted'}`}
                        >
                          <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                              account.autoAcceptFriendRequests ? 'translate-x-6' : 'translate-x-1'
                            }`}
                          />
                        </button>
                        <span
                          id={`auto-accept-friends-label-${account.id}`}
                          className="text-sm text-gray-600 dark:text-dk-text select-none"
                        >
                          {t('zaloSettings.autoAcceptFriends')}
                        </span>
                      </div>
                      <p className="text-xs text-gray-400 dark:text-dk-text2 mt-0.5">
                        {t('zaloSettings.autoAcceptFriendsHint')}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {!readOnly && !(account.status === 'connected' && account.isActive) && (
                      <>
                        {(account.status === 'needs_reauth' || account.status === 'disconnected') && (
                          <button
                            type="button"
                            className="btn btn-secondary text-xs"
                            onClick={() => handleRetryRestore(account)}
                            disabled={retryingAccountIds.includes(account.id)}
                          >
                            <HiOutlineRefresh className="w-4 h-4 mr-1" />
                            {retryingAccountIds.includes(account.id)
                              ? t('zaloSettings.restoring')
                              : t('zaloSettings.retryRestore')}
                          </button>
                        )}
                        {account.status !== 'logged_out' && (
                          <button
                            type="button"
                            className="btn btn-secondary text-xs"
                            onClick={() => handleRestoreSession(account)}
                            disabled={restoringAccountIds.includes(account.id)}
                          >
                            <HiOutlineRefresh className="w-4 h-4 mr-1" />
                            {restoringAccountIds.includes(account.id)
                              ? t('zaloSettings.restoring')
                              : t('zaloSettings.restoreSession')}
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-primary text-xs"
                          onClick={() => handleReconnectByQr(account)}
                          disabled={isCreatingQr}
                        >
                          <HiOutlineQrcode className="w-4 h-4 mr-1" />
                          {t('zaloSettings.reconnectQr')}
                        </button>
                      </>
                    )}
                    {!readOnly && LOGOUT_ELIGIBLE_STATUSES.has(account.status) && (
                      <button
                        type="button"
                        className="btn btn-secondary text-xs"
                        onClick={() => promptLogoutAccount(account)}
                        disabled={isLoggingOutAccount}
                      >
                        <HiOutlineLogout className="w-4 h-4 mr-1" />
                        {t('zaloSettings.logout')}
                      </button>
                    )}
                    {!account.isDefault && !isEmployeeContext && (
                      <button
                        type="button"
                        className="btn btn-secondary text-xs"
                        onClick={() => handleSetDefault(account.id)}
                      >
                        <HiOutlineCheckCircle className="w-4 h-4 mr-1" />
                        {t('zaloSettings.setDefault')}
                      </button>
                    )}
                    <button
                      type="button"
                      className="p-2 rounded-md hover:bg-red-50 dark:hover:bg-red-950/60 text-gray-500 dark:text-dk-text2 hover:text-red-600 dark:hover:text-red-400"
                      onClick={() => promptDeleteAccount(account)}
                      title={t('zaloSettings.delete')}
                    >
                      <HiOutlineTrash className="w-5 h-5" />
                    </button>
                  </div>
                </div>
                {account.notes && <p className="text-sm text-gray-700 dark:text-dk-text mt-3">{account.notes}</p>}
              </div>
            ))}
          </div>
        )}
      </div>

      {qrPreview.isOpen &&
        createPortal(
          // Render ra document.body để overlay luôn phủ full viewport,
          // tránh bị giới hạn bởi layout cha có overflow/transform.
          <div className="fixed inset-0 z-[9999] bg-black/60 backdrop-blur-sm flex items-center justify-center px-4">
            <div className="bg-white dark:bg-dk-surface border border-gray-200 dark:border-dk-border rounded-xl shadow-xl w-full max-w-sm">
              <div className="px-4 py-3 border-b border-gray-200 dark:border-dk-border flex items-center justify-between">
                <h3 className="font-semibold text-gray-900 dark:text-dk-text">{t('zaloSettings.qrModalTitle')}</h3>
                <button
                  type="button"
                  className="p-2 rounded-md hover:bg-gray-100 dark:hover:bg-dk-raised text-gray-500 dark:text-dk-text2"
                  onClick={closeQrPreview}
                  aria-label={t('zaloSettings.close')}
                >
                  <HiOutlineXCircle className="w-5 h-5" />
                </button>
              </div>
              <div className="p-4 space-y-3">
                <div className="rounded-lg border border-gray-200 dark:border-dk-border bg-white dark:bg-dk-surface p-3 flex items-center justify-center">
                  <img src={qrPreview.image} alt={t('zaloSettings.qrAlt')} className="w-64 h-64 object-contain" />
                </div>
                <p className="text-sm text-gray-600 dark:text-dk-text text-center">
                  {t('zaloSettings.qrScanInstruction')}
                </p>
                {qrPreview.path && (
                  <button
                    type="button"
                    onClick={() => copyText(qrPreview.path, t('zaloSettings.copiedQrPath'))}
                    className="btn btn-secondary w-full"
                  >
                    <HiOutlineClipboardCopy className="w-4 h-4 mr-2" />
                    {t('zaloSettings.copyQrPath')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={closeQrPreview}
                  className="btn btn-primary w-full"
                >
                  {t('zaloSettings.close')}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Custom Domain Guide Modal */}
      {showHelp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-dk-surface border border-slate-100 dark:border-dk-border rounded-2xl shadow-2xl max-w-2xl w-full max-h-[85vh] overflow-auto">
            <div className="sticky top-0 bg-white dark:bg-dk-bg border-b border-slate-100 dark:border-dk-border/80 p-6 pb-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-500 to-indigo-600 flex items-center justify-center text-white">
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 01-9 9m9-9a9 9 0 00-9-9m9 9H3m9 9a9 9 0 01-9-9m9 9c1.657 0 3-4.03 3-9s-1.343-9-3-9m0 18c-1.657 0-3-4.03-3-9s1.343-9 3-9m-9 9a9 9 0 019-9" />
                    </svg>
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-gray-900 dark:text-dk-text">Kết nối tên miền riêng</h3>
                    <p className="text-xs text-slate-500 dark:text-dk-text2">Sử dụng domain của bạn cho chatbot</p>
                  </div>
                </div>
                <button
                  onClick={() => setShowHelp(false)}
                  className="w-8 h-8 rounded-lg hover:bg-slate-100 dark:hover:bg-dk-raised flex items-center justify-center text-slate-400 dark:text-dk-muted hover:text-slate-600 dark:hover:text-dk-text transition-colors"
                >
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                </button>
              </div>
            </div>

            <div className="p-6 space-y-6">
              {/* What is custom domain */}
              <div className="bg-gradient-to-r from-violet-50 to-indigo-50 dark:from-violet-950/30 dark:to-indigo-950/30 border border-violet-100 dark:border-violet-900/40 rounded-xl p-4">
                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-lg bg-violet-100 dark:bg-violet-900/50 flex items-center justify-center text-violet-600 dark:text-violet-300 flex-shrink-0 mt-0.5">
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                  </div>
                  <div>
                    <p className="font-semibold text-violet-900 dark:text-violet-200 mb-1">Tên miền riêng là gì?</p>
                    <p className="text-sm text-violet-700 dark:text-violet-300">Thay vì dùng link mặc định <code className="bg-violet-100 dark:bg-violet-900/50 text-violet-900 dark:text-violet-200 px-1.5 py-0.5 rounded text-xs">app.founderai.biz/chat/&#123;id&#125;</code>, bạn có thể dùng domain riêng như <code className="bg-violet-100 dark:bg-violet-900/50 text-violet-900 dark:text-violet-200 px-1.5 py-0.5 rounded text-xs">senna.founderai.biz</code> để tạo thương hiệu chuyên nghiệp hơn.</p>
                  </div>
                </div>
              </div>

              {/* Steps */}
              <div className="space-y-4">
                <h4 className="font-semibold text-gray-900 dark:text-dk-text flex items-center gap-2">
                  <span className="w-6 h-6 rounded-full bg-violet-600 text-white text-xs flex items-center justify-center font-bold">1</span>
                  Thêm DNS Records
                </h4>
                <p className="text-sm text-slate-600 dark:text-dk-text pl-8">Đăng nhập vào dashboard nhà cung cấp domain (GoDaddy, Namecheap, VNPT...) và thêm 2 records sau:</p>

                {/* DNS Records */}
                <div className="bg-slate-900 dark:bg-dk-inset border border-slate-800 rounded-xl p-4 space-y-3 pl-8">
                  {/* Example */}
                  <div className="text-xs text-slate-500 mb-3 flex items-center gap-2">
                    <span>Ví dụ:</span>
                    <code className="text-emerald-400">senna.founderai.biz</code>
                    <span>→</span>
                    <code className="text-blue-400">founderai.biz</code>
                  </div>

                  {/* CNAME */}
                  <div>
                    <div className="flex items-center gap-2 mb-2">
                      <span className="px-2 py-0.5 bg-amber-500/20 text-amber-400 text-xs font-mono rounded">CNAME</span>
                      <span className="text-slate-400 text-xs">Record #1 - Điều hướng subdomain</span>
                    </div>
                    <div className="space-y-1.5 font-mono text-sm">
                      <div className="flex items-center gap-2">
                        <span className="text-slate-500 w-16">Host:</span>
                        <span className="text-emerald-400">senna</span>
                        <span className="text-slate-500 text-xs">(tên subdomain)</span>
                        <button
                          onClick={() => copyText('senna', 'Đã copy Host')}
                          className="ml-1 text-slate-400 hover:text-white transition-colors"
                        >
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" /></svg>
                        </button>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-slate-500 w-16">Value:</span>
                        <span className="text-emerald-400">founderai.biz</span>
                        <button
                          onClick={() => copyText('founderai.biz', 'Đã copy Value')}
                          className="ml-1 text-slate-400 hover:text-white transition-colors"
                        >
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" /></svg>
                        </button>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-slate-500 w-16">TTL:</span>
                        <span className="text-slate-400">3600 (hoặc Auto)</span>
                      </div>
                    </div>
                  </div>

                  {/* Divider */}
                  <div className="border-t border-slate-700 my-3"></div>

                  {/* TXT */}
                  <div>
                    <div className="flex items-center gap-2 mb-2">
                      <span className="px-2 py-0.5 bg-blue-500/20 text-blue-400 text-xs font-mono rounded">TXT</span>
                      <span className="text-slate-400 text-xs">Record #2 - Xác minh quyền sở hữu</span>
                    </div>
                    <div className="space-y-1.5 font-mono text-sm">
                      <div className="flex items-center gap-2">
                        <span className="text-slate-500 w-16">Host:</span>
                        <span className="text-emerald-400">_uknow-verification</span>
                        <button
                          onClick={() => copyText('_uknow-verification', 'Đã copy Host')}
                          className="ml-1 text-slate-400 hover:text-white transition-colors"
                        >
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" /></svg>
                        </button>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-slate-500 w-16">Value:</span>
                        <span className="text-blue-400 text-xs break-all">uknow-verify=&#123;token&#125;...</span>
                        <span className="text-slate-500 text-xs">(copy từ hệ thống)</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-slate-500 w-16">TTL:</span>
                        <span className="text-slate-400">3600 (hoặc Auto)</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Step 2 */}
                <h4 className="font-semibold text-gray-900 dark:text-dk-text flex items-center gap-2 pt-2">
                  <span className="w-6 h-6 rounded-full bg-violet-600 text-white text-xs flex items-center justify-center font-bold">2</span>
                  Thêm domain trong hệ thống
                </h4>
                <p className="text-sm text-slate-600 dark:text-dk-text pl-8">Sau khi thêm DNS records, vào <strong>Cài đặt &gt; Tên miền</strong> và nhấn <strong>"Thêm tên miền"</strong>. Nhập domain của bạn (vd: <code className="bg-slate-100 dark:bg-dk-raised text-slate-800 dark:text-dk-text px-1.5 py-0.5 rounded text-xs">senna.founderai.biz</code>).</p>

                {/* Step 3 */}
                <h4 className="font-semibold text-gray-900 dark:text-dk-text flex items-center gap-2">
                  <span className="w-6 h-6 rounded-full bg-violet-600 text-white text-xs flex items-center justify-center font-bold">3</span>
                  Chờ xác minh
                </h4>
                <p className="text-sm text-slate-600 dark:text-dk-text pl-8">DNS propagation có thể mất <strong>5-30 phút</strong>. Nhấn <strong>"Xác minh"</strong> để kiểm tra trạng thái. SSL sẽ được cấp tự động sau khi domain được xác nhận.</p>
              </div>

              {/* Tips */}
              <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 rounded-xl p-4">
                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-lg bg-amber-100 dark:bg-amber-900/50 flex items-center justify-center text-amber-600 dark:text-amber-400 flex-shrink-0">
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>
                  </div>
                  <div>
                    <p className="font-semibold text-amber-900 dark:text-amber-200 mb-1">Lưu ý</p>
                    <ul className="text-sm text-amber-700 dark:text-amber-300 space-y-1 list-disc list-inside">
                      <li>Với <code className="bg-amber-100 dark:bg-amber-900/50 text-amber-900 dark:text-amber-200 px-1 py-0.5 rounded text-xs">senna.founderai.biz</code>: Host là <code className="bg-amber-100 dark:bg-amber-900/50 text-amber-900 dark:text-amber-200 px-1 py-0.5 rounded text-xs">senna</code>, không phải <code className="bg-amber-100 dark:bg-amber-900/50 text-amber-900 dark:text-amber-200 px-1 py-0.5 rounded text-xs">@</code></li>
                      <li>Liên hệ support nếu gặp lỗi xác minh sau 24h</li>
                    </ul>
                  </div>
                </div>
              </div>
            </div>

            <div className="sticky bottom-0 bg-white dark:bg-dk-bg border-t border-slate-100 dark:border-dk-border/80 p-4">
              <button
                onClick={() => setShowHelp(false)}
                className="w-full py-2.5 bg-gradient-to-r from-violet-600 to-indigo-600 text-white font-semibold rounded-xl hover:from-violet-700 hover:to-indigo-700 transition-all shadow-lg shadow-violet-500/25"
              >
                Đã hiểu, bắt đầu thiết lập
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Xác nhận đăng xuất Zalo: ẩn hội thoại khỏi Hộp thư, KHÔNG xoá dữ liệu */}
      <ConfirmModal
        isOpen={Boolean(accountToLogout)}
        title={
          accountToLogout
            ? t('zaloSettings.logoutConfirmTitle', {
                name: accountToLogout.displayName || accountToLogout.zaloName || accountToLogout.id,
              })
            : ''
        }
        message={t('zaloSettings.logoutConfirmBody')}
        confirmText={t('zaloSettings.logout')}
        cancelText={t('common.cancel') || 'Hủy'}
        variant="warning"
        isLoading={isLoggingOutAccount}
        onConfirm={handleConfirmLogout}
        onCancel={() => !isLoggingOutAccount && setAccountToLogout(null)}
      />

      {/* Modal xác nhận xóa tài khoản chuẩn hóa */}
      <ConfirmModal
        isOpen={Boolean(accountToDelete)}
        title={t('zaloSettings.confirmDelete')}
        message={
          accountToDelete
            ? `Tài khoản: ${accountToDelete.displayName || accountToDelete.zaloName || accountToDelete.id}`
            : ''
        }
        confirmText={t('common.delete') || 'Xóa tài khoản'}
        cancelText={t('common.cancel') || 'Hủy'}
        variant="danger"
        isLoading={isDeletingAccount}
        onConfirm={handleConfirmDelete}
        onCancel={() => !isDeletingAccount && setAccountToDelete(null)}
      />
    </div>
  );
};

export default ZaloSettings;
