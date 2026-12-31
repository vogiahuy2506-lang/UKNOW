import { useEffect, useState } from 'react';
import {
  HiOutlineArrowRight,
  HiOutlineSparkles,
} from 'react-icons/hi';
import api from '../../../services/api';
import { appPath } from '../../../utils/hostMode';

/**
 * Giám đốc Marketing AI Chủ Động (Proactive AI CMO) gắn trong Tab Tổng quan của /reports.
 */
export default function ProactiveAiCmoCard({ onSelectTab }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve(api.get('/marketing/cmo-recommendations'))
      .then((res) => {
        if (!cancelled && Array.isArray(res?.data?.data)) setItems(res.data.data);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading || items.length === 0) return null;

  return (
    <section
      className="rounded-2xl border border-[#F5CBB6] dark:border-orange-900/50 bg-[#FFF9F5] dark:bg-dk-surface p-4 sm:p-5 space-y-3.5"
      data-testid="proactive-ai-cmo-card"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#E85A1B] text-white shadow-xs">
          <HiOutlineSparkles className="w-5 h-5" />
        </span>
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-[#2C2825] dark:text-dk-text">
            Giám đốc Marketing AI đề xuất hôm nay
          </h2>
          <p className="text-xs text-[#66625B] dark:text-dk-text2">
            Tự động phân tích dữ liệu thật để gợi ý 3 việc ưu tiên nhất giúp tăng khách &amp; chốt đơn.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {items.map((rec) => {
          const tabMatch = String(rec.actionUrl || '').match(/^\/(?:reports|marketing)\?tab=([a-z]+)$/i);
          return (
            <div
              key={rec.id}
              className="flex flex-col justify-between rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-inset p-3.5 space-y-3"
            >
              <div className="space-y-1.5">
                <span className="inline-block rounded-full bg-[#FFF4EE] px-2.5 py-0.5 text-[10px] font-bold text-[#B84312]">
                  {rec.badge}
                </span>
                <h3 className="text-xs sm:text-[13px] font-bold text-[#2C2825] dark:text-dk-text leading-snug">
                  {rec.title}
                </h3>
                <p className="text-[11px] text-[#66625B] dark:text-dk-text2 leading-relaxed">
                  {rec.reason}
                </p>
              </div>
              {tabMatch && onSelectTab ? (
                <button
                  type="button"
                  onClick={() => onSelectTab(tabMatch[1])}
                  className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] px-3 py-1.5 text-xs font-semibold text-white transition-colors"
                >
                  <span>{rec.actionLabel}</span>
                  <HiOutlineArrowRight className="w-3.5 h-3.5" />
                </button>
              ) : (
                <a
                  href={appPath(rec.actionUrl)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] px-3 py-1.5 text-xs font-semibold text-white transition-colors"
                >
                  <span>{rec.actionLabel}</span>
                  <HiOutlineArrowRight className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
