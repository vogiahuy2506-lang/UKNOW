import { useEffect, useState } from 'react';
import { HiOutlineDeviceMobile, HiOutlineDownload, HiOutlineX } from 'react-icons/hi';

const DISMISS_KEY = 'founderai_pwa_install_dismissed_at';
const DISMISS_DAYS = 14;

function isDismissedRecently() {
  try {
    const raw = localStorage.getItem(DISMISS_KEY);
    if (!raw) return false;
    const elapsedMs = Date.now() - Number(raw);
    return Number.isFinite(elapsedMs) && elapsedMs < DISMISS_DAYS * 24 * 60 * 60 * 1000;
  } catch {
    return false;
  }
}

function isStandaloneMode() {
  if (typeof window === 'undefined') return true;
  if (window.Capacitor?.isNativePlatform?.()) return true;
  if (window.matchMedia?.('(display-mode: standalone)')?.matches) return true;
  if (window.navigator?.standalone === true) return true;
  return false;
}

function isIosSafari() {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator?.userAgent || '';
  const isIos = /iPad|iPhone|iPod/.test(ua);
  const isSafari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
  return isIos && isSafari;
}

/**
 * Thanh gợi ý cài FounderAI lên màn hình điện thoại (chỉ hiện trên mobile khi chưa cài).
 * - Android / Chrome: nút bấm 1 chạm cài ngay qua beforeinstallprompt.
 * - iPhone Safari: hướng dẫn 1 dòng dễ hiểu cho người dùng low-tech.
 */
export default function PwaInstallBanner() {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [showIosGuide, setShowIosGuide] = useState(false);
  const [dismissed, setDismissed] = useState(() => isStandaloneMode() || isDismissedRecently());

  useEffect(() => {
    if (dismissed) return undefined;

    if (isIosSafari()) {
      setShowIosGuide(true);
    }

    const onBeforeInstall = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };

    const onInstalled = () => {
      setDeferredPrompt(null);
      setDismissed(true);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, [dismissed]);

  if (dismissed || (!deferredPrompt && !showIosGuide)) return null;

  const handleDismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // ignore
    }
    setDismissed(true);
  };

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    try {
      const choice = await deferredPrompt.userChoice;
      if (choice?.outcome === 'accepted') {
        setDismissed(true);
      }
    } catch {
      // ignore
    }
    setDeferredPrompt(null);
  };

  return (
    <div
      data-testid="pwa-install-banner"
      className="lg:hidden mx-3 mt-2 mb-1 rounded-2xl border border-[#F5D6C3] dark:border-orange-800/60 bg-[#FFF7ED] dark:bg-orange-950/30 px-3.5 py-2.5 flex items-center gap-3"
    >
      <div className="w-9 h-9 rounded-xl bg-[#FFF3EC] dark:bg-orange-950/60 border border-[#F5D6C3] dark:border-orange-800/60 text-[#E85A1B] dark:text-orange-400 flex items-center justify-center shrink-0">
        <HiOutlineDeviceMobile className="w-5 h-5" />
      </div>

      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold text-[#2C2825] dark:text-dk-text leading-snug">
          Cài FounderAI lên màn hình điện thoại
        </p>
        <p className="text-[11px] text-[#66625B] dark:text-dk-text2 leading-snug mt-0.5">
          {deferredPrompt
            ? 'Mở nhanh 1 chạm như ứng dụng, tự cập nhật khi có tính năng mới.'
            : 'Bấm nút Chia sẻ (↑) ở thanh dưới rồi chọn "Thêm vào MH chính".'}
        </p>
      </div>

      {deferredPrompt && (
        <button
          type="button"
          onClick={handleInstall}
          className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] text-white text-xs font-semibold transition-colors"
        >
          <HiOutlineDownload className="w-3.5 h-3.5" />
          <span>Cài ngay</span>
        </button>
      )}

      <button
        type="button"
        onClick={handleDismiss}
        aria-label="Ẩn gợi ý cài ứng dụng"
        className="shrink-0 p-1 rounded-full text-[#8A847A] hover:text-[#2C2825] dark:hover:text-dk-text transition-colors"
      >
        <HiOutlineX className="w-4 h-4" />
      </button>
    </div>
  );
}
