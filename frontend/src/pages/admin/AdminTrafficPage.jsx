import { useCallback, useEffect, useState } from 'react';
import {
  HiOutlineTrendingUp,
  HiOutlineUsers,
  HiOutlineCursorClick,
  HiOutlineDocumentAdd,
  HiOutlineRefresh,
  HiOutlineGlobeAlt,
  HiOutlineDeviceMobile,
  HiOutlineDesktopComputer,
} from 'react-icons/hi';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import PageContainer from '../../components/common/PageContainer';
import { Tabs, TabsList, TabsTrigger } from '../../components/animate-ui/primitives/Tabs';
import { AdminKpiCard } from '../../features/admin/components/kit';
import adminStatsApiService from '../../features/admin/services/adminStatsApi.service';

const DAY_OPTIONS = [
  { value: '1', label: '24 giờ' },
  { value: '7', label: '7 ngày' },
  { value: '30', label: '30 ngày' },
  { value: '90', label: '90 ngày' },
];

const SLUG_LABELS = {
  l: 'Trang chủ (founderai.biz)',
  'site-home': 'Trang chủ',
  'site-pricing': 'Bảng giá (/pricing)',
  'site-news': 'Tin tức (/news)',
  'site-contact': 'Liên hệ (/contact)',
  'site-register': 'Đăng ký (/register)',
};

const fmt = (n) => Number(n || 0).toLocaleString('vi-VN');

export default function AdminTrafficPage() {
  const [days, setDays] = useState('30');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async (targetDays) => {
    setLoading(true);
    setError('');
    try {
      const res = await adminStatsApiService.getTraffic(Number(targetDays));
      setData(res.data?.data || null);
    } catch (err) {
      setError(err?.response?.data?.message || 'Không thể tải dữ liệu traffic website');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(days);
  }, [days, load]);

  const summary = data?.summary || {};
  const dailySeries = data?.dailySeries || [];
  const topPages = data?.topPages || [];
  const topSources = data?.topSources || [];
  const topReferrers = data?.topReferrers || [];
  const devices = data?.devices || [];
  const totalDeviceViews = devices.reduce((sum, d) => sum + Number(d.views || 0), 0);

  return (
    <PageContainer
      title="Traffic Website"
      subtitle="Theo dõi lượt truy cập công khai, nguồn UTM, referrer, thiết bị và tỷ lệ bấm CTA"
      icon={HiOutlineTrendingUp}
      actions={
        <div className="flex items-center gap-2 flex-wrap">
          <Tabs value={days} onValueChange={setDays} className="w-auto">
            <TabsList>
              {DAY_OPTIONS.map((opt) => (
                <TabsTrigger key={opt.value} value={opt.value}>
                  {opt.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
          <button
            type="button"
            onClick={() => load(days)}
            disabled={loading}
            className="btn-secondary flex items-center gap-1.5 text-sm"
          >
            <HiOutlineRefresh className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Làm mới
          </button>
        </div>
      }
    >
      {error && (
        <div className="card p-4 border-red-200 dark:border-red-900/50 bg-red-50/70 dark:bg-red-950/30 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <AdminKpiCard
          icon={HiOutlineGlobeAlt}
          label="Tổng lượt xem (Pageviews)"
          numericValue={summary.views || 0}
          delta={summary.viewsDelta}
          deltaLabel="so với kỳ trước"
          color="text-primary-600 dark:text-primary-400"
          bg="bg-primary-50 dark:bg-primary-950/40"
        />
        <AdminKpiCard
          icon={HiOutlineUsers}
          label="Khách truy cập duy nhất"
          numericValue={summary.uniqueVisitors || 0}
          delta={summary.uniqueVisitorsDelta}
          deltaLabel="so với kỳ trước"
          color="text-blue-600 dark:text-blue-400"
          bg="bg-blue-50 dark:bg-blue-950/40"
        />
        <AdminKpiCard
          icon={HiOutlineCursorClick}
          label="Lượt bấm CTA"
          numericValue={summary.clicks || 0}
          delta={summary.clicksDelta}
          deltaLabel={`CTR ${summary.ctr || 0}%`}
          color="text-emerald-600 dark:text-emerald-400"
          bg="bg-emerald-50 dark:bg-emerald-950/40"
        />
        <AdminKpiCard
          icon={HiOutlineDocumentAdd}
          label="Gửi Form / Lead"
          numericValue={summary.submits || 0}
          sub="Từ các landing page & form công khai"
          color="text-amber-600 dark:text-amber-400"
          bg="bg-amber-50 dark:bg-amber-950/40"
        />
      </div>

      {/* Daily Trend Chart + Device Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="card p-6 lg:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-bold text-gray-900 dark:text-dk-text">Xu hướng lượt truy cập</h2>
              <p className="text-xs text-gray-500 dark:text-dk-text2 mt-0.5">
                Pageviews và Unique Visitors trong {days} ngày gần nhất
              </p>
            </div>
          </div>

          {dailySeries.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-sm text-gray-400 dark:text-dk-muted">
              {loading ? 'Đang tải biểu đồ...' : 'Chưa có dữ liệu truy cập trong khoảng thời gian này.'}
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={260}>
              <AreaChart data={dailySeries} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="trafficViewsFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#ee7518" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#ee7518" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="trafficVisitorsFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.24} />
                    <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#6b7280' }} />
                <YAxis tick={{ fontSize: 11, fill: '#6b7280' }} />
                <Tooltip
                  formatter={(v, name) => [
                    fmt(v),
                    name === 'views' ? 'Pageviews' : name === 'uniqueVisitors' ? 'Unique Visitors' : 'Clicks',
                  ]}
                />
                <Area
                  type="monotone"
                  dataKey="views"
                  stroke="#ee7518"
                  strokeWidth={2}
                  fill="url(#trafficViewsFill)"
                />
                <Area
                  type="monotone"
                  dataKey="uniqueVisitors"
                  stroke="#3b82f6"
                  strokeWidth={2}
                  fill="url(#trafficVisitorsFill)"
                />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* Device & Referrers */}
        <div className="card p-6 space-y-5">
          <div>
            <h2 className="font-bold text-gray-900 dark:text-dk-text">Thiết bị truy cập</h2>
            <p className="text-xs text-gray-500 dark:text-dk-text2 mt-0.5">Phân loại theo User-Agent</p>
            <div className="mt-4 space-y-3">
              {devices.length === 0 ? (
                <p className="text-sm text-gray-400 dark:text-dk-muted">Chưa có dữ liệu.</p>
              ) : (
                devices.map((d) => {
                  const pct = totalDeviceViews > 0 ? Math.round((d.views / totalDeviceViews) * 100) : 0;
                  const Icon =
                    d.device === 'mobile'
                      ? HiOutlineDeviceMobile
                      : d.device === 'desktop'
                      ? HiOutlineDesktopComputer
                      : HiOutlineGlobeAlt;
                  const label =
                    d.device === 'mobile' ? 'Mobile' : d.device === 'desktop' ? 'Desktop' : 'Khác / Chưa rõ';
                  return (
                    <div key={d.device} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="flex items-center gap-1.5 font-medium text-gray-700 dark:text-dk-text">
                          <Icon className="w-4 h-4 text-gray-400" />
                          {label}
                        </span>
                        <span className="text-gray-500 dark:text-dk-text2 tabular-nums">
                          {fmt(d.views)} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-gray-100 dark:bg-dk-raised overflow-hidden">
                        <div
                          className="h-full rounded-full bg-primary-500 transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="pt-4 border-t border-gray-100 dark:border-dk-border">
            <h3 className="font-semibold text-sm text-gray-900 dark:text-dk-text mb-2.5">Top Referrer</h3>
            <div className="space-y-2">
              {topReferrers.length === 0 ? (
                <p className="text-xs text-gray-400 dark:text-dk-muted">Chưa có referrer.</p>
              ) : (
                topReferrers.slice(0, 5).map((r) => (
                  <div key={r.referrer} className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate text-gray-600 dark:text-dk-text2" title={r.referrer}>
                      {r.referrer}
                    </span>
                    <span className="font-semibold text-gray-900 dark:text-dk-text tabular-nums shrink-0">
                      {fmt(r.views)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Top Pages & Top UTM Sources */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card p-6">
          <h2 className="font-bold text-gray-900 dark:text-dk-text mb-4">Top trang được xem nhiều</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-100 dark:border-dk-border text-xs text-gray-500 dark:text-dk-text2 text-left">
                  <th className="pb-2.5 font-medium">Trang / Slug</th>
                  <th className="pb-2.5 font-medium text-right">Lượt xem</th>
                  <th className="pb-2.5 font-medium text-right">Visitors</th>
                  <th className="pb-2.5 font-medium text-right">Clicks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50 dark:divide-dk-border/60">
                {topPages.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-6 text-center text-gray-400 dark:text-dk-muted">
                      Chưa có dữ liệu.
                    </td>
                  </tr>
                ) : (
                  topPages.map((p) => (
                    <tr key={p.slug}>
                      <td className="py-2.5 pr-3 font-medium text-gray-900 dark:text-dk-text">
                        {SLUG_LABELS[p.slug] || `/${p.slug}`}
                      </td>
                      <td className="py-2.5 text-right tabular-nums text-gray-700 dark:text-dk-text">
                        {fmt(p.views)}
                      </td>
                      <td className="py-2.5 text-right tabular-nums text-gray-500 dark:text-dk-text2">
                        {fmt(p.uniqueVisitors)}
                      </td>
                      <td className="py-2.5 text-right tabular-nums text-emerald-600 dark:text-emerald-400">
                        {fmt(p.clicks)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card p-6">
          <h2 className="font-bold text-gray-900 dark:text-dk-text mb-4">Nguồn truy cập (UTM)</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-100 dark:border-dk-border text-xs text-gray-500 dark:text-dk-text2 text-left">
                  <th className="pb-2.5 font-medium">Source</th>
                  <th className="pb-2.5 font-medium">Medium</th>
                  <th className="pb-2.5 font-medium">Campaign</th>
                  <th className="pb-2.5 font-medium text-right">Lượt xem</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50 dark:divide-dk-border/60">
                {topSources.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-6 text-center text-gray-400 dark:text-dk-muted">
                      Chưa có dữ liệu UTM.
                    </td>
                  </tr>
                ) : (
                  topSources.map((s, idx) => (
                    <tr key={`${s.source}-${s.medium}-${s.campaign}-${idx}`}>
                      <td className="py-2.5 pr-2 font-medium text-gray-900 dark:text-dk-text">
                        {s.source}
                      </td>
                      <td className="py-2.5 pr-2 text-gray-500 dark:text-dk-text2">{s.medium}</td>
                      <td className="py-2.5 pr-2 text-gray-500 dark:text-dk-text2 truncate max-w-[160px]" title={s.campaign}>
                        {s.campaign}
                      </td>
                      <td className="py-2.5 text-right tabular-nums font-medium text-gray-800 dark:text-dk-text">
                        {fmt(s.views)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </PageContainer>
  );
}
