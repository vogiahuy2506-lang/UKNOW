import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { HiOutlineExclamationCircle, HiOutlineX } from 'react-icons/hi';
import { useAuthStore } from '../../stores/authStore';
import zaloSettingsApiService from '../../features/settings/services/zaloSettingsApi.service';

const DISCONNECTED_STATUSES = new Set(['needs_reauth', 'disconnected']);

const isAdminUser = (user) => {
  const role = String(user?.roleCode || user?.role || '').trim().toLowerCase();
  return role === 'admin';
};

const todayKey = () => new Date().toISOString().slice(0, 10);
const dismissKey = (signature) => `founder_ai_channel_disconnect_dismissed:${todayKey()}:${signature}`;

const isDismissedToday = (signature) => {
  try {
    return window.localStorage.getItem(dismissKey(signature)) === '1';
  } catch {
    return false;
  }
};

const rememberDismissedToday = (signature) => {
  try {
    window.localStorage.setItem(dismissKey(signature), '1');
  } catch {
    /* ignore storage errors */
  }
};

/**
 * Dải cảnh báo chủ động khi có tài khoản Zalo đang hoạt động bị mất kết nối / cần quét QR đăng nhập lại.
 * Không hiện với tài khoản đã chủ động đăng xuất (`logged_out`), không hiện với admin/nhân viên,
 * và tự ẩn khi người dùng đang đứng sẵn ở trang Quản lý kênh gửi.
 */
const ChannelDisconnectBanner = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const user = useAuthStore((state) => state.user);
  const activeContext = useAuthStore((state) => state.activeContext);
  const isEmployeeCtx = activeContext?.type === 'employee';
  const shouldSkip = !user || isAdminUser(user) || isEmployeeCtx;

  const [disconnectedAccounts, setDisconnectedAccounts] = useState([]);
  const [dismissedSig, setDismissedSig] = useState(null);

  useEffect(() => {
    if (shouldSkip) return undefined;
    let cancelled = false;
    zaloSettingsApiService
      .listAccounts()
      .then((res) => {
        if (cancelled) return;
        const items = Array.isArray(res?.data?.data?.items) ? res.data.data.items : [];
        const broken = items.filter((acc) => {
          if (acc?.isActive === false) return false;
          return DISCONNECTED_STATUSES.has(String(acc?.status || '').toLowerCase());
        });
        setDisconnectedAccounts(broken);
      })
      .catch(() => {
        if (!cancelled) setDisconnectedAccounts([]);
      });
    return () => {
      cancelled = true;
    };
  }, [shouldSkip]);

  if (shouldSkip || disconnectedAccounts.length === 0) return null;
  if (location.pathname.startsWith('/app/settings/channels')) return null;

  const signature = disconnectedAccounts
    .map((acc) => String(acc.id || acc.displayName || ''))
    .sort()
    .join(',');

  if (dismissedSig === signature || isDismissedToday(signature)) return null;

  const names = disconnectedAccounts
    .slice(0, 2)
    .map((acc) => acc.displayName || acc.zaloName || acc.name || 'Zalo')
    .join(', ');
  const extraCount = disconnectedAccounts.length - 2;
  const label = extraCount > 0 ? `${names} và ${extraCount} tài khoản khác` : names;

  const handleDismiss = () => {
    rememberDismissedToday(signature);
    setDismissedSig(signature);
  };

  return (
    <div
      role="alert"
      data-testid="channel-disconnect-banner"
      className="mb-2 flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-900 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-200"
    >
      <div className="flex min-w-0 items-center gap-2">
        <HiOutlineExclamationCircle className="h-5 w-5 shrink-0 text-rose-500 dark:text-rose-400" />
        <span className="min-w-0">
          Tài khoản Zalo <strong className="font-semibold">{label}</strong> đang mất kết nối hoặc cần đăng nhập lại — chiến dịch Zalo sẽ không thể gửi.{' '}
          <button
            type="button"
            onClick={() => navigate('/app/settings/channels#zalo')}
            className="font-semibold text-rose-800 underline hover:text-rose-950 dark:text-rose-200 dark:hover:text-rose-100"
          >
            Kết nối lại ngay →
          </button>
        </span>
      </div>
      <button
        type="button"
        onClick={handleDismiss}
        className="shrink-0 rounded p-1 text-rose-700 transition-colors hover:bg-rose-100 hover:text-rose-900 dark:text-rose-300 dark:hover:bg-rose-900/50"
        aria-label="Ẩn cảnh báo kết nối Zalo hôm nay"
      >
        <HiOutlineX className="h-4 w-4" />
      </button>
    </div>
  );
};

export default ChannelDisconnectBanner;
