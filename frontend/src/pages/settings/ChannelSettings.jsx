import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { HiOutlineMail, HiOutlineChat } from 'react-icons/hi';
import { FaFacebookF, FaTelegramPlane, FaWhatsapp } from 'react-icons/fa';
import { FaTiktok } from 'react-icons/fa6';
import EmailSettings from './EmailSettings';
import ZaloSettings from './ZaloSettings';
import WhatsAppSettings from './WhatsAppSettings';
import TelegramSettings from './TelegramSettings';
import FacebookSettings from './FacebookSettings';
import TiktokBusinessSettings from './TiktokBusinessSettings';
import ChannelNotInPlanNotice from '../../features/settings/components/ChannelNotInPlanNotice';
import { useChannelEntitlements } from '../../hooks/queries/useChannelEntitlements';

const TABS = [
  { key: 'email', label: 'Email', icon: HiOutlineMail, color: 'text-blue-600 dark:text-blue-400', bg: 'bg-blue-50 dark:bg-blue-950/40 border-blue-100 dark:border-blue-800' },
  { key: 'facebook', label: 'Facebook', icon: FaFacebookF, color: 'text-blue-600 dark:text-blue-400', bg: 'bg-blue-50 dark:bg-blue-950/40 border-blue-100 dark:border-blue-800' },
  { key: 'zalo', label: 'Zalo', icon: HiOutlineChat, color: 'text-sky-600 dark:text-sky-400', bg: 'bg-sky-50 dark:bg-sky-950/40 border-sky-100 dark:border-sky-800' },
  { key: 'whatsapp', label: 'WhatsApp', icon: FaWhatsapp, color: 'text-emerald-600 dark:text-emerald-400', bg: 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-100 dark:border-emerald-800' },
  { key: 'telegram', label: 'Telegram', icon: FaTelegramPlane, color: 'text-sky-500 dark:text-sky-400', bg: 'bg-sky-50 dark:bg-sky-950/40 border-sky-100 dark:border-sky-800' },
  // PR-4 của plan tiktok-business-messaging-integration.md: tab TikTok thứ 6.
  { key: 'tiktok', label: 'TikTok', icon: FaTiktok, color: 'text-pink-600 dark:text-pink-400', bg: 'bg-pink-50 dark:bg-pink-950/40 border-pink-100 dark:border-pink-800' },
];

const ChannelSettings = () => {
  const location = useLocation();
  // P9 — gói không có Telegram/WhatsApp/Zalo (trần 0): tab vẫn hiện nhưng nội dung là thông báo + nút mua, không có nút kết nối/quét QR.
  const entitlements = useChannelEntitlements();
  // Allow opening directly on a tab via /app/settings/channels#tab (used by the
  // OAuth callback redirect after Embedded Signup and quick action links).
  const [active, setActive] = useState(() => {
    const rawHash = location.hash || (typeof window !== 'undefined' ? window.location.hash : '');
    const tab = rawHash.replace(/^#/, '');
    if (TABS.some((t) => t.key === tab)) return tab;
    return 'email';
  });

  useEffect(() => {
    const tab = (location.hash || '').replace(/^#/, '');
    if (tab && TABS.some((t) => t.key === tab)) {
      setActive(tab);
    }
  }, [location.hash]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onHashChange = () => {
      const tab = window.location.hash.replace(/^#/, '');
      if (TABS.some((t) => t.key === tab)) {
        setActive(tab);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const activeHint = {
    email: 'Kết nối Gmail hoặc máy chủ SMTP để gửi chiến dịch email. Nếu Gmail báo đăng xuất, hãy tạo lại mật khẩu ứng dụng và lưu lại.',
    zalo: 'Quét mã QR để kết nối tài khoản Zalo gửi tin. Kéo xuống cuối trang để cài "Thời gian tạm nghỉ & tự mở khoá kết nối Zalo".',
    facebook: 'Kết nối Fanpage Facebook để nhận và trả lời tin nhắn khách hàng ngay trong Hộp thư đa kênh.',
    whatsapp: 'Quét mã QR để kết nối WhatsApp Business và chăm sóc khách hàng tập trung.',
    telegram: 'Kết nối tài khoản Telegram để gửi thông báo và quản lý hội thoại cùng một nơi.',
    tiktok: 'Kết nối TikTok Business để đồng bộ tin nhắn khách hàng.',
  }[active];

  const handleJumpToZaloSafety = () => {
    const el = document.querySelector('[data-testid="zalo-cooldown-config-card"]');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  return (
    <div className="space-y-5">
      {/* Tab switcher */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-nowrap sm:flex-wrap overflow-x-auto max-w-full sm:w-fit gap-1 p-1 bg-[#F3EFE8] dark:bg-dk-inset rounded-full border border-[#ECE6DC] dark:border-dk-border">
          {TABS.map(({ key, label, icon: Icon, color, bg }) => {
            const isActive = active === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setActive(key);
                  if (typeof window !== 'undefined') {
                    window.location.hash = `#${key}`;
                  }
                }}
                className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-semibold transition-all ${
                  isActive
                    ? 'bg-white dark:bg-dk-surface text-[#E85A1B] dark:text-orange-400 border border-[#F5CBB6] dark:border-orange-800/60 shadow-sm'
                    : 'text-[#57514A] dark:text-dk-text2 hover:text-[#2C2825] dark:hover:text-dk-text hover:bg-white/70 dark:hover:bg-dk-raised'
                }`}
              >
                <span
                  className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 border transition-colors ${
                    isActive ? 'bg-white/15 text-white border-white/20' : `${bg} ${color}`
                  }`}
                  aria-hidden="true"
                >
                  <Icon className="w-3 h-3" />
                </span>
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        <a
          href="/app/delivery-monitor"
          className="inline-flex items-center gap-1.5 rounded-full border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface px-3.5 py-1.5 text-xs font-semibold text-[#E85A1B] dark:text-orange-400 hover:border-[#E85A1B]/50 transition-colors w-fit shrink-0"
        >
          Vừa kết nối lại? Gửi tiếp tin bị gián đoạn →
        </a>
      </div>

      {/* Low-tech quick hint strip */}
      {activeHint && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface px-4 py-3 text-xs sm:text-sm text-[#57514A] dark:text-dk-text2">
          <span>{activeHint}</span>
          {active === 'zalo' && (
            <button
              type="button"
              onClick={handleJumpToZaloSafety}
              className="shrink-0 w-fit text-xs font-semibold text-orange-600 dark:text-orange-400 hover:underline"
            >
              Cài đặt tạm nghỉ ↓
            </button>
          )}
        </div>
      )}

      {active === 'email' && <EmailSettings />}
      {active === 'facebook' && <FacebookSettings />}
      {active === 'zalo' && (entitlements.isLoading ? null : (
        <>
          {!entitlements.zalo && <ChannelNotInPlanNotice channel="zalo" />}
          <ZaloSettings readOnly={!entitlements.zalo} />
        </>
      ))}
      {active === 'whatsapp' && (entitlements.isLoading ? null : (
        <>
          {!entitlements.whatsapp && <ChannelNotInPlanNotice channel="whatsapp" />}
          <WhatsAppSettings readOnly={!entitlements.whatsapp} />
        </>
      ))}
      {active === 'telegram' && (entitlements.isLoading ? null : (
        <>
          {!entitlements.telegram && <ChannelNotInPlanNotice channel="telegram" />}
          <TelegramSettings readOnly={!entitlements.telegram} />
        </>
      ))}
      {active === 'tiktok' && (entitlements.isLoading ? null : (
        <>
          {!entitlements.tiktok && <ChannelNotInPlanNotice channel="tiktok" />}
          <TiktokBusinessSettings />
        </>
      ))}
    </div>
  );
};

export default ChannelSettings;
