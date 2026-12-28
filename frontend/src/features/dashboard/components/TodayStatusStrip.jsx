import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  HiOutlineChat,
  HiOutlineChevronDown,
  HiOutlineChevronUp,
  HiOutlineClock,
  HiOutlineInbox,
  HiOutlinePaperAirplane,
} from 'react-icons/hi';
import zaloSettingsApiService from '../../settings/services/zaloSettingsApi.service';
import chatbotApi from '../../chatbot/services/chatbotApi.service';
import userDeliveryMonitorApiService from '../../campaign/services/userDeliveryMonitorApi.service';
import { appPath } from '../../../utils/hostMode';

const COLLAPSED_KEY = 'founder_ai_today_strip_collapsed';

/**
 * Bàn làm việc Hôm nay (Today Hub) — hiển thị ngay trên Trang chủ người dùng:
 * 3 thẻ dữ liệu thật (Zalo / Hộp thư chưa đọc / Tiến độ gửi tin hôm nay) để chủ shop
 * nắm toàn bộ tình trạng shop trong 3 giây mà không phải nhảy qua 3 trang khác nhau.
 */
export default function TodayStatusStrip() {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(COLLAPSED_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [stats, setStats] = useState({
    loaded: false,
    zaloConnected: 0,
    zaloTotal: 0,
    zaloNeedsReauth: 0,
    unreadCount: 0,
    sentToday: 0,
    failedToday: 0,
    followUps: [],
  });

  useEffect(() => {
    let alive = true;
    (async () => {
      const [zaloRes, unreadRes, monitorRes, followUpRes] = await Promise.allSettled([
        zaloSettingsApiService.listAccounts(),
        chatbotApi.getUnreadCount(),
        userDeliveryMonitorApiService.getOverview(),
        typeof chatbotApi.getInboxFollowUps === 'function'
          ? chatbotApi.getInboxFollowUps()
          : Promise.resolve(null),
      ]);

      if (!alive) return;

      const accounts = zaloRes.status === 'fulfilled'
        ? (zaloRes.value?.data?.data?.items || zaloRes.value?.data?.data || [])
        : [];
      const zaloList = Array.isArray(accounts) ? accounts : [];
      const zaloConnected = zaloList.filter((a) => a.status === 'connected' && a.isActive !== false).length;
      const zaloNeedsReauth = zaloList.filter((a) => a.status === 'needs_reauth' || a.status === 'disconnected').length;

      const unreadCount = unreadRes.status === 'fulfilled'
        ? Number(unreadRes.value?.data?.data?.count ?? unreadRes.value?.data?.count ?? 0)
        : 0;

      const today = monitorRes.status === 'fulfilled'
        ? (monitorRes.value?.data?.data?.today || {})
        : {};

      const followUpsRaw = followUpRes.status === 'fulfilled' ? followUpRes.value?.data : [];
      const followUps = Array.isArray(followUpsRaw) ? followUpsRaw.slice(0, 3) : [];

      setStats({
        loaded: true,
        zaloConnected,
        zaloTotal: zaloList.length,
        zaloNeedsReauth,
        unreadCount: Number.isFinite(unreadCount) ? unreadCount : 0,
        sentToday: Number(today.sent || 0),
        failedToday: Number(today.failed || 0),
        followUps,
      });
    })();

    return () => {
      alive = false;
    };
  }, []);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(COLLAPSED_KEY, next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  };

  const zaloHealthy = stats.zaloConnected > 0 && stats.zaloNeedsReauth === 0;
  const zaloLabel = !stats.loaded
    ? 'Đang kiểm tra...'
    : stats.zaloNeedsReauth > 0
      ? `${stats.zaloNeedsReauth} nick cần quét lại QR`
      : stats.zaloConnected > 0
        ? `${stats.zaloConnected} tài khoản đang kết nối`
        : 'Chưa kết nối Zalo';

  return (
    <section
      data-testid="today-status-strip"
      className="shrink-0 px-3 sm:px-5 pt-2.5 pb-1 bg-[#FBF8F3] dark:bg-dk-surface"
    >
      <div className="max-w-4xl mx-auto">
        <div className="flex items-center justify-between gap-2 mb-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6B645C] dark:text-dk-text2">
            Tình trạng hôm nay
          </span>
          <button
            type="button"
            onClick={toggleCollapsed}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#6B645C] dark:text-dk-text2 hover:text-[#181614] dark:hover:text-dk-text"
          >
            {collapsed ? 'Hiện tổng quan' : 'Thu gọn'}
            {collapsed ? <HiOutlineChevronDown className="h-3.5 w-3.5" /> : <HiOutlineChevronUp className="h-3.5 w-3.5" />}
          </button>
        </div>

        {!collapsed && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {/* 1. Kênh Zalo */}
            <Link
              to={appPath('/settings/channels#zalo')}
              className="flex items-center justify-between gap-3 rounded-xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-raised px-3.5 py-2.5 hover:border-[#E85A1B]/50 transition-colors"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#6B645C] dark:text-dk-text2">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      zaloHealthy
                        ? 'bg-emerald-500'
                        : stats.zaloNeedsReauth > 0
                          ? 'bg-rose-500'
                          : 'bg-amber-400'
                    }`}
                    aria-hidden="true"
                  />
                  <span>Kênh gửi Zalo</span>
                </div>
                <p className="mt-0.5 text-xs sm:text-sm font-semibold text-[#181614] dark:text-dk-text truncate">
                  {zaloLabel}
                </p>
              </div>
              <div className="p-2 rounded-lg bg-[#FBF8F3] dark:bg-dk-surface text-[#E85A1B] shrink-0">
                <HiOutlineChat className="h-4 w-4" aria-hidden="true" />
              </div>
            </Link>

            {/* 2. Hộp thư chờ trả lời */}
            <Link
              to={appPath('/settings/inbox')}
              className="flex items-center justify-between gap-3 rounded-xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-raised px-3.5 py-2.5 hover:border-[#E85A1B]/50 transition-colors"
            >
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-[#6B645C] dark:text-dk-text2">Hộp thư khách hàng</p>
                <p className="mt-0.5 text-xs sm:text-sm font-semibold text-[#181614] dark:text-dk-text truncate">
                  {stats.unreadCount > 0 ? `${stats.unreadCount} tin chưa đọc` : 'Đã trả lời hết'}
                </p>
              </div>
              <div className="p-2 rounded-lg bg-[#FBF8F3] dark:bg-dk-surface text-[#E85A1B] shrink-0">
                <HiOutlineInbox className="h-4 w-4" aria-hidden="true" />
              </div>
            </Link>

            {/* 3. Tiến độ gửi tin hôm nay */}
            <Link
              to={appPath('/delivery-monitor')}
              className="flex items-center justify-between gap-3 rounded-xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-raised px-3.5 py-2.5 hover:border-[#E85A1B]/50 transition-colors"
            >
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-[#6B645C] dark:text-dk-text2">Gửi tin hôm nay</p>
                <p className="mt-0.5 text-xs sm:text-sm font-semibold text-[#181614] dark:text-dk-text truncate">
                  Đã gửi {stats.sentToday.toLocaleString('vi-VN')}
                  {stats.failedToday > 0 && (
                    <span className="text-rose-600 dark:text-rose-400"> · {stats.failedToday} lỗi</span>
                  )}
                </p>
              </div>
              <div className="p-2 rounded-lg bg-[#FBF8F3] dark:bg-dk-surface text-[#E85A1B] shrink-0">
                <HiOutlinePaperAirplane className="h-4 w-4 rotate-45" aria-hidden="true" />
              </div>
            </Link>
          </div>
        )}

        {!collapsed && stats.followUps.length > 0 && (
          <div className="mt-2.5 rounded-xl border border-[#FDE68A] dark:border-amber-800/50 bg-[#FEF3C7]/60 dark:bg-amber-950/30 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <HiOutlineClock className="w-4 h-4 text-[#E85A1B] shrink-0" aria-hidden="true" />
              <span className="text-xs font-semibold text-[#9A3412] dark:text-amber-300">
                Khách cần nhắn lại ({stats.followUps.length}):
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {stats.followUps.map((f) => (
                  <Link
                    key={`${f.conversationType}-${f.conversationId}`}
                    to={appPath(`/settings/inbox?conversation=${f.conversationId}&type=${encodeURIComponent(f.conversationType)}`)}
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white dark:bg-dk-surface border border-[#FDE68A] dark:border-amber-800/50 text-[11px] font-medium text-[#181614] dark:text-dk-text hover:border-[#E85A1B]"
                  >
                    <span className="truncate max-w-[150px]">{f.followUpNote || `Hội thoại #${f.conversationId}`}</span>
                    <span className="text-[#E85A1B]">→</span>
                  </Link>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
