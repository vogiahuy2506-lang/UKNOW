import founderaiLogo from '../../../assets/icons/founderai-logo.png';
import { useI18n } from '../../../i18n';

// ── Sparkline SVG ────────────────────────────────────────────────────────────

function Sparkline({ data, color = '#ee7518', height = 22 }) {
  const w = 56;
  const h = height;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const pts = data.map((v, i) => {
    const x = (i / (data.length - 1)) * w;
    const y = h - ((v - min) / (max - min || 1)) * (h - 4) - 2;
    return `${x},${y}`;
  });
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="overflow-visible shrink-0">
      <polyline
        points={pts.join(' ')}
        fill="none"
        stroke={color}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

// ── Mini bar chart ────────────────────────────────────────────────────────────

function MiniBarChart({ data, color = '#ee7518' }) {
  const max = Math.max(...data.map((d) => d.value));
  return (
    <div className="flex items-end gap-1.5 h-20 pt-2">
      {data.map((d, i) => (
        <div key={i} className="flex flex-col items-center gap-1 flex-1">
          <div
            className="w-full rounded-t-sm transition-all"
            style={{
              height: `${(d.value / max) * 56}px`,
              backgroundColor: i === data.length - 1 ? color : `${color}38`,
            }}
          />
          <span className="text-[8px] text-slate-400 dark:text-dk-muted">{d.label}</span>
        </div>
      ))}
    </div>
  );
}

// ── Clean SaaS Stat Card ──────────────────────────────────────────────────────

function StatCard({ label, value, sub, trend, trendUp, sparkData, sparkColor = '#ee7518', accentDot = 'bg-orange-500' }) {
  return (
    <div className="bg-white dark:bg-dk-surface rounded-xl border border-slate-200/80 dark:border-dk-border p-3 flex flex-col justify-between shadow-2xs">
      <div className="flex items-center justify-between gap-1 mb-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${accentDot}`} />
          <span className="text-[9px] font-semibold text-slate-500 dark:text-dk-text2 uppercase tracking-wider truncate">
            {label}
          </span>
        </div>
        {trend && (
          <span
            className={`text-[8px] font-semibold px-1.5 py-0.5 rounded-full shrink-0 ${
              trendUp
                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400'
                : 'bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400'
            }`}
          >
            {trendUp ? '↑' : '↓'} {trend}
          </span>
        )}
      </div>

      <div className="flex items-end justify-between gap-2 my-1">
        <div className="text-[19px] font-bold text-slate-900 dark:text-dk-text leading-none tracking-tight tabular-nums">
          {value}
        </div>
        {sparkData && <Sparkline data={sparkData} color={sparkColor} />}
      </div>

      <div className="text-[8.5px] text-slate-500 dark:text-dk-muted leading-snug text-left truncate mt-1">
        {sub}
      </div>
    </div>
  );
}

// ── Sidebar ───────────────────────────────────────────────────────────────────

const NAV = [
  { label: 'Dashboard', active: true },
  { label: 'Thiết lập', sub: ['Kênh gửi', 'Mẫu tin nhắn'] },
  { label: 'Landing page', sub: ['Trang HTML', 'Danh sách khách'] },
  { label: 'Chiến dịch', sub: ['Quản lý', 'Tạo mới', 'Chạy'] },
  { label: 'Khách hàng' },
];

function MockSidebar() {
  return (
    <div className="hidden sm:flex w-36 shrink-0 bg-white dark:bg-dk-surface border-r border-slate-200/80 dark:border-dk-border flex-col h-full">
      {/* Logo */}
      <div className="px-3 py-2.5 border-b border-slate-100 dark:border-dk-border flex items-center gap-2">
        <img src={founderaiLogo} alt="logo" className="w-6 h-6 object-contain" />
        <div className="text-left">
          <div className="text-[10px] font-bold text-slate-900 dark:text-dk-text leading-tight">FounderAI</div>
          <div className="text-[8px] text-slate-400 dark:text-dk-muted leading-tight">Workspace</div>
        </div>
      </div>
      {/* User */}
      <div className="px-3 py-2 border-b border-slate-100 dark:border-dk-border flex items-center gap-2">
        <div className="w-5 h-5 rounded-full bg-orange-500 flex items-center justify-center shrink-0">
          <span className="text-white text-[8px] font-bold">N</span>
        </div>
        <div className="text-left">
          <div className="text-[9px] font-semibold text-slate-800 dark:text-dk-text leading-tight">Nhật Minh</div>
          <div className="text-[8px] text-slate-400 dark:text-dk-muted leading-tight">Cá nhân</div>
        </div>
      </div>
      {/* Nav */}
      <nav className="flex-1 px-2 py-2 flex flex-col gap-0.5 overflow-hidden text-left">
        {NAV.map((item) => (
          <div key={item.label}>
            <div
              className={`px-2 py-1.5 rounded-lg text-[9px] font-semibold flex items-center gap-1.5 ${
                item.active
                  ? 'bg-orange-50 dark:bg-orange-950/40 text-orange-600 dark:text-orange-400'
                  : 'text-slate-600 dark:text-dk-text2'
              }`}
            >
              <span
                className="w-1.5 h-1.5 rounded-full shrink-0"
                style={{ backgroundColor: item.active ? '#ee7518' : '#cbd5e1' }}
              />
              {item.label}
            </div>
            {item.sub && (
              <div className="ml-4 flex flex-col gap-0.5 mt-0.5">
                {item.sub.map((s) => (
                  <div key={s} className="text-[8.5px] text-slate-400 dark:text-dk-muted px-2 py-0.5">
                    {s}
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </nav>
    </div>
  );
}

// ── Main ─────────────────────────────────────────────────────────────────────

const EMAIL_DATA = [
  { label: 'T3', value: 420 }, { label: 'T4', value: 680 }, { label: 'T5', value: 540 },
  { label: 'T6', value: 810 }, { label: 'T7', value: 720 }, { label: 'T8', value: 950 },
  { label: 'T9', value: 1180 }, { label: 'T10', value: 1040 }, { label: 'T11', value: 1320 },
];

const SPARK_CAMPAIGNS = [12, 18, 14, 22, 19, 24, 20, 28, 24];
const SPARK_SENT = [2400, 3100, 2800, 4200, 3800, 5100, 4600, 6200, 5840];
const SPARK_OPEN = [28, 34, 31, 38, 36, 41, 38, 44, 39];
const SPARK_PENDING = [28, 35, 32, 41, 38, 45, 42, 49, 47];
const SPARK_REVENUE = [12, 22, 18, 31, 27, 38, 34, 45, 42];

const CAMPAIGNS = [
  { name: 'Flash Sale Tháng 5', type: 'Email', status: 'Đang chạy', sent: '3,240' },
  { name: 'Zalo CSKH Hè 2026', type: 'Zalo', status: 'Đã xong', sent: '1,820' },
  { name: 'Webinar Marketing AI', type: 'Email', status: 'Đang chạy', sent: '2,100' },
  { name: 'Re-engage Q2', type: 'Zalo', status: 'Nháp', sent: '—' },
];

function StatusBadge({ status }) {
  const map = {
    'Đang chạy': 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400',
    'Đã xong': 'bg-sky-50 dark:bg-sky-950/40 text-sky-600 dark:text-sky-400',
    'Nháp': 'bg-slate-100 dark:bg-dk-raised text-slate-500 dark:text-dk-muted',
  };
  return <span className={`text-[8px] font-medium px-1.5 py-0.5 rounded-full shrink-0 ${map[status]}`}>{status}</span>;
}

export default function HeroDashboardMock() {
  const { t } = useI18n();
  return (
    <div className="w-full max-w-[880px] mx-auto px-2 sm:px-4">
      <div className="rounded-2xl overflow-hidden border border-slate-200/90 dark:border-dk-border shadow-2xl bg-white dark:bg-dk-surface">
        {/* Browser chrome */}
        <div className="bg-slate-900 dark:bg-dk-inset px-3.5 py-2 flex items-center gap-2 border-b border-slate-800 dark:border-dk-border">
          <div className="flex gap-1.5">
            <div className="w-2.5 h-2.5 rounded-full bg-rose-400/90" />
            <div className="w-2.5 h-2.5 rounded-full bg-amber-400/90" />
            <div className="w-2.5 h-2.5 rounded-full bg-emerald-400/90" />
          </div>
          <div className="flex-1 bg-slate-800 dark:bg-dk-surface rounded-md px-3 py-1 text-[9.5px] font-mono text-slate-400 dark:text-dk-muted mx-2 text-center">
            founderai.biz/app/dashboard
          </div>
          <span
            data-testid="hero-dashboard-mock-sample-badge"
            className="shrink-0 px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[9px] font-semibold"
          >
            {t('heroPage.campaignFlow.sampleData')}
          </span>
        </div>

        {/* App content */}
        <div className="flex bg-slate-50/80 dark:bg-dk-inset">
          <MockSidebar />

          {/* Main content */}
          <div className="flex-1 flex flex-col min-w-0">
            {/* Top bar */}
            <div className="bg-white dark:bg-dk-surface border-b border-slate-200/70 dark:border-dk-border px-4 py-2.5 flex items-center justify-between">
              <div className="text-left">
                <div className="text-[12px] font-bold text-slate-900 dark:text-dk-text">Campaign Dashboard</div>
                <div className="text-[8.5px] text-slate-400 dark:text-dk-muted">01/03/2026 — 15/05/2026</div>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[8.5px] text-slate-600 dark:text-dk-text2 border border-slate-200 dark:border-dk-border rounded-md px-2 py-1 bg-white dark:bg-dk-raised">
                  Bộ lọc
                </span>
                <span className="text-[8.5px] text-white bg-orange-500 rounded-md px-2.5 py-1 font-semibold shadow-2xs">
                  ⚡ Phân tích
                </span>
              </div>
            </div>

            {/* Body */}
            <div className="p-3 space-y-2.5">
              {/* 6 uniform Stat Cards */}
              <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                <StatCard
                  label="Tổng chiến dịch"
                  value="24"
                  sub="8 lượt chạy • 3 đang chạy"
                  trend="12.5%"
                  trendUp
                  sparkData={SPARK_CAMPAIGNS}
                  sparkColor="#3b82f6"
                  accentDot="bg-blue-500"
                />
                <StatCard
                  label="Tổng gửi"
                  value="12,840"
                  sub="Email: 8.2K • Zalo: 3.1K • Group: 1.5K"
                  trend="23.4%"
                  trendUp
                  sparkData={SPARK_SENT}
                  sparkColor="#6366f1"
                  accentDot="bg-indigo-500"
                />
                <StatCard
                  label="Email Open Rate"
                  value="38.5%"
                  sub="3,157 lượt mở"
                  trend="4.2%"
                  trendUp
                  sparkData={SPARK_OPEN}
                  sparkColor="#0ea5e9"
                  accentDot="bg-sky-500"
                />
                <StatCard
                  label="Click Rate"
                  value="12.3%"
                  sub="Email: 8.1% • Zalo: 18.5%"
                  trend="2.1%"
                  trendUp={false}
                  sparkData={[8, 11, 9, 13, 11, 14, 12, 15, 13]}
                  sparkColor="#8b5cf6"
                  accentDot="bg-violet-500"
                />
                <StatCard
                  label="Đơn chờ"
                  value="47"
                  sub="Email: 23 • Zalo: 18 • Group: 6"
                  trend="8 hôm nay"
                  trendUp
                  sparkData={SPARK_PENDING}
                  sparkColor="#ee7518"
                  accentDot="bg-orange-500"
                />
                <StatCard
                  label="Đã mua"
                  value="189"
                  sub="Doanh thu: 54.5 triệu"
                  trend="31.2%"
                  trendUp
                  sparkData={SPARK_REVENUE}
                  sparkColor="#10b981"
                  accentDot="bg-emerald-500"
                />
              </div>

              {/* Chart + table row */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                <div className="bg-white dark:bg-dk-surface rounded-xl p-3 border border-slate-200/80 dark:border-dk-border text-left">
                  <div className="text-[9.5px] font-semibold text-slate-800 dark:text-dk-text">Đơn hàng theo thời gian</div>
                  <div className="text-[8px] text-slate-400 dark:text-dk-muted mb-1">Tổng hợp tất cả kênh</div>
                  <MiniBarChart data={EMAIL_DATA} color="#ee7518" />
                </div>
                <div className="bg-white dark:bg-dk-surface rounded-xl p-3 border border-slate-200/80 dark:border-dk-border text-left">
                  <div className="text-[9.5px] font-semibold text-slate-800 dark:text-dk-text mb-2">Chiến dịch gần đây</div>
                  <div className="flex flex-col gap-1.5">
                    {CAMPAIGNS.map((c) => (
                      <div key={c.name} className="flex items-center justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="text-[8.5px] font-medium text-slate-800 dark:text-dk-text truncate">{c.name}</div>
                          <div className="text-[7.5px] text-slate-400 dark:text-dk-muted">
                            {c.type} • {c.sent} gửi
                          </div>
                        </div>
                        <StatusBadge status={c.status} />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
