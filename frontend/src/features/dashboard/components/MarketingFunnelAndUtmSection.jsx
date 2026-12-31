import { HiOutlineArrowRight, HiOutlineLink } from 'react-icons/hi';
import { appPath } from '../../../utils/hostMode';

const STEP_LINKS = {
  views: '/landing',
  clicks: '/landing',
  leads: '/customers?tab=pipeline',
  consulting: '/customers?tab=pipeline',
  won: '/customers?tab=pipeline',
};

/**
 * Phễu chuyển đổi toàn hành trình (bấm từng bước sang đúng màn hình hành động)
 * đặt song song với Bảng hiệu quả theo nguồn truy cập UTM.
 */
export default function MarketingFunnelAndUtmSection({ analytics, onOpenLinksTab }) {
  if (!analytics) return null;

  const funnel = Array.isArray(analytics.funnel) ? analytics.funnel : [];
  const attribution = Array.isArray(analytics.attribution) ? analytics.attribution : [];
  const maxCount = Math.max(1, ...funnel.map((f) => Number(f.count) || 0));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {/* Phễu chuyển đổi toàn hành trình — bấm trực tiếp sang trang xử lý */}
      <div className="rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#2C2825] dark:text-dk-text">
              Phễu chuyển đổi toàn hành trình ({analytics.days || 30} ngày)
            </h3>
            <p className="text-[11px] text-[#8A8177] dark:text-dk-muted">
              Bấm vào từng bước để mở thẳng trang xử lý tương ứng
            </p>
          </div>
          <span className="rounded-full bg-[#FFF4EE] dark:bg-orange-950/40 border border-[#F5CBB6] dark:border-orange-800/60 px-2.5 py-0.5 text-[11px] font-bold text-[#B84312] dark:text-orange-300">
            Chuyển đổi {analytics.revenue?.conversionRate || 0}%
          </span>
        </div>

        <div className="space-y-2.5">
          {funnel.map((step) => {
            const pct = Math.max(4, Math.round(((Number(step.count) || 0) / maxCount) * 100));
            const targetHref = appPath(STEP_LINKS[step.key] || '/customers');
            return (
              <a
                key={step.key}
                href={targetHref}
                className="block group rounded-xl p-1.5 -mx-1.5 hover:bg-[#FBF8F3] dark:hover:bg-dk-raised transition-colors"
              >
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-semibold text-[#2C2825] dark:text-dk-text group-hover:text-[#E85A1B] inline-flex items-center gap-1 transition-colors">
                    <span>{step.label}</span>
                    <HiOutlineArrowRight className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity" />
                  </span>
                  <span className="font-bold text-[#E85A1B] tabular-nums">
                    {Number(step.count || 0).toLocaleString('vi-VN')}
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-[#F3EFE8] dark:bg-dk-inset overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#E85A1B] transition-all duration-300"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </a>
            );
          })}
        </div>
      </div>

      {/* Hiệu quả theo nguồn truy cập (UTM Attribution) */}
      <div className="rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface p-5 flex flex-col justify-between space-y-3">
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#2C2825] dark:text-dk-text">
                Hiệu quả theo nguồn truy cập (UTM)
              </h3>
              <p className="text-[11px] text-[#8A8177] dark:text-dk-muted">
                Biết rõ Facebook, TikTok, Zalo hay QR đang mang về nhiều khách nhất
              </p>
            </div>
            {onOpenLinksTab && (
              <button
                type="button"
                onClick={onOpenLinksTab}
                className="inline-flex items-center gap-1 rounded-full border border-[#F5CBB6] dark:border-orange-800/60 bg-[#FFF4EE] dark:bg-orange-950/40 hover:bg-[#FFE6D9] dark:hover:bg-orange-950/70 px-2.5 py-1 text-[11px] font-semibold text-[#B84312] dark:text-orange-300 shrink-0"
              >
                <HiOutlineLink className="w-3.5 h-3.5" />
                <span>Tạo link UTM</span>
              </button>
            )}
          </div>

          {attribution.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#E5DDD0] dark:border-dk-border bg-[#FBF8F3]/60 dark:bg-dk-inset p-6 text-center space-y-2">
              <p className="text-xs text-[#66625B] dark:text-dk-text2">
                Chưa có dữ liệu nguồn UTM trong kỳ này.
              </p>
              {onOpenLinksTab && (
                <button
                  type="button"
                  onClick={onOpenLinksTab}
                  className="inline-flex items-center gap-1 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] px-3.5 py-1.5 text-xs font-semibold text-white"
                >
                  Tạo Link UTM &amp; Mã QR ngay
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-[#F3EDE4] dark:divide-dk-border">
              {attribution.map((row) => (
                <div key={row.source} className="py-2.5 flex items-center justify-between text-xs">
                  <span className="font-bold capitalize text-[#2C2825] dark:text-dk-text">{row.source}</span>
                  <div className="flex items-center gap-4 tabular-nums">
                    <span className="text-[#66625B] dark:text-dk-text2">{row.views} xem</span>
                    <span className="text-[#66625B] dark:text-dk-text2">{row.clicks} bấm</span>
                    <span className="font-bold text-[#E85A1B]">{row.ctr}% CTR</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
