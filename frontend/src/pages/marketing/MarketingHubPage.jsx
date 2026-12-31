import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  HiOutlineCalendar,
  HiOutlineChartBar,
  HiOutlineClipboardCopy,
  HiOutlineLightningBolt,
  HiOutlineLink,
  HiOutlineSparkles,
  HiOutlineTrash,
} from 'react-icons/hi';
import PageContainer from '../../components/common/PageContainer';
import api from '../../services/api';
import { appPath } from '../../utils/hostMode';

const HUB_TABS = [
  { key: 'analytics', label: 'Báo cáo & Phễu', icon: HiOutlineChartBar },
  { key: 'links', label: 'Link UTM & Mã QR', icon: HiOutlineLink },
  { key: 'automations', label: 'Tự động hóa 1 chạm', icon: HiOutlineLightningBolt },
  { key: 'calendar', label: 'Lịch Marketing', icon: HiOutlineCalendar },
];

const SOURCE_OPTIONS = [
  { value: 'facebook', label: 'Facebook' },
  { value: 'tiktok', label: 'TikTok' },
  { value: 'zalo', label: 'Zalo' },
  { value: 'google', label: 'Google' },
  { value: 'offline_qr', label: 'Mã QR tại cửa hàng' },
];

function formatVnd(amount) {
  const n = Number(amount) || 0;
  return `${n.toLocaleString('vi-VN')}đ`;
}

export default function MarketingHubPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = HUB_TABS.some((t) => t.key === searchParams.get('tab'))
    ? searchParams.get('tab')
    : 'analytics';

  const setTab = (key) => setSearchParams(key === 'analytics' ? {} : { tab: key }, { replace: true });

  const [days, setDays] = useState(30);
  const [analytics, setAnalytics] = useState(null);
  const [utmLinks, setUtmLinks] = useState([]);
  const [automations, setAutomations] = useState([]);
  const [calendarItems, setCalendarItems] = useState([]);
  const [loading, setLoading] = useState(true);

  // Form tạo Link UTM & QR
  const [linkTitle, setLinkTitle] = useState('');
  const [targetUrl, setTargetUrl] = useState('');
  const [utmSource, setUtmSource] = useState('facebook');
  const [utmCampaign, setUtmCampaign] = useState('');
  const [creatingLink, setCreatingLink] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [anRes, linkRes, autoRes, calRes] = await Promise.all([
        api.get('/marketing/analytics/overview', { params: { days } }).catch(() => ({ data: null })),
        api.get('/marketing/utm-links').catch(() => ({ data: null })),
        api.get('/marketing/automations').catch(() => ({ data: null })),
        api.get('/marketing/calendar').catch(() => ({ data: null })),
      ]);
      if (anRes?.data?.data) setAnalytics(anRes.data.data);
      if (Array.isArray(linkRes?.data?.data)) setUtmLinks(linkRes.data.data);
      if (Array.isArray(autoRes?.data?.data)) setAutomations(autoRes.data.data);
      if (Array.isArray(calRes?.data?.data)) setCalendarItems(calRes.data.data);
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreateUtmLink = async (e) => {
    e.preventDefault();
    if (!targetUrl.trim()) return;
    setCreatingLink(true);
    try {
      const { data } = await api.post('/marketing/utm-links', {
        title: linkTitle.trim() || `Chiến dịch ${utmSource}`,
        targetUrl: targetUrl.trim(),
        utmSource,
        utmMedium: utmSource === 'offline_qr' ? 'qr' : 'social',
        utmCampaign: utmCampaign.trim(),
      });
      if (data?.data) {
        setUtmLinks((prev) => [data.data, ...prev]);
        setLinkTitle('');
        setTargetUrl('');
        setUtmCampaign('');
        toast.success('Đã tạo Link rút gọn & Mã QR thành công!');
      }
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Link đích cần bắt đầu bằng https://');
    } finally {
      setCreatingLink(false);
    }
  };

  const handleDeleteLink = async (id) => {
    try {
      await api.delete(`/marketing/utm-links/${id}`);
      setUtmLinks((prev) => prev.filter((item) => item.id !== id));
      toast.success('Đã xoá đường dẫn');
    } catch {
      toast.error('Không thể xoá lúc này');
    }
  };

  const handleToggleAutomation = async (recipe) => {
    const nextState = !recipe.isActive;
    try {
      await api.post(`/marketing/automations/${recipe.key}/toggle`, { isActive: nextState });
      setAutomations((prev) =>
        prev.map((item) => (item.key === recipe.key ? { ...item, isActive: nextState } : item))
      );
      toast.success(nextState ? `Đã bật "${recipe.title}"` : `Đã tạm tắt "${recipe.title}"`);
    } catch {
      toast.error('Không thể cập nhật trạng thái kịch bản');
    }
  };

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://app.founderai.biz';
  const maxFunnel = Math.max(1, ...(analytics?.funnel || []).map((f) => f.count || 0));

  return (
    <PageContainer
      icon={HiOutlineChartBar}
      title="Trung tâm Marketing"
      subtitle="Đo lường phễu chuyển đổi, tạo Link UTM & Mã QR, bật Tự động hóa 1 chạm và quản lý Lịch nội dung."
      actions={
        <a
          href={appPath(
            `/assistant?prompt=${encodeURIComponent(
              'Hãy phân tích hiệu quả Marketing 30 ngày gần nhất của tôi và lập kế hoạch hành động ưu tiên cho tuần tới.'
            )}`
          )}
          className="inline-flex items-center gap-1.5 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] px-4 py-2 text-xs sm:text-sm font-semibold text-white shadow-sm transition-colors"
        >
          <HiOutlineSparkles className="w-4 h-4" />
          <span>Hỏi Giám đốc Marketing AI</span>
        </a>
      }
    >
      {/* Thanh Tab Warm Editorial */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-full bg-[#F3EFE8] dark:bg-dk-raised border border-[#ECE6DC] dark:border-dk-border">
          {HUB_TABS.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-semibold transition-all ${
                  active
                    ? 'bg-white dark:bg-dk-surface text-[#E85A1B] dark:text-orange-400 border border-[#F5CBB6] dark:border-orange-800/60 shadow-sm'
                    : 'text-[#57514A] dark:text-dk-text2 hover:text-[#2C2825] dark:hover:text-dk-text'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {activeTab === 'analytics' && (
          <select
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            className="rounded-full border border-[#ECE6DC] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#2C2825] dark:border-dk-border dark:bg-dk-surface dark:text-dk-text"
          >
            <option value={7}>7 ngày qua</option>
            <option value={30}>30 ngày qua</option>
            <option value={90}>90 ngày qua</option>
          </select>
        )}
      </div>

      {loading && !analytics ? (
        <div className="rounded-2xl border border-[#ECE6DC] bg-white p-10 text-center text-sm text-[#8A8177]">
          Đang tải dữ liệu Trung tâm Marketing...
        </div>
      ) : null}

      {/* TAB 1: BÁO CÁO & PHỄU CHUYỂN ĐỔI */}
      {activeTab === 'analytics' && analytics && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface p-4">
              <p className="text-xs font-semibold text-[#8A8177]">Giá trị cơ hội đang theo dõi</p>
              <p className="text-2xl font-extrabold text-[#2C2825] dark:text-dk-text mt-1 tabular-nums">
                {formatVnd(analytics.revenue?.pipelineValue)}
              </p>
            </div>
            <div className="rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface p-4">
              <p className="text-xs font-semibold text-[#8A8177]">Doanh thu đã chốt ({days} ngày)</p>
              <p className="text-2xl font-extrabold text-emerald-700 dark:text-emerald-400 mt-1 tabular-nums">
                {formatVnd(analytics.revenue?.wonValue)}
              </p>
            </div>
            <div className="rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface p-4">
              <p className="text-xs font-semibold text-[#8A8177]">Tỷ lệ chuyển đổi Xem → Khách</p>
              <p className="text-2xl font-extrabold text-[#E85A1B] mt-1 tabular-nums">
                {analytics.revenue?.conversionRate || 0}%
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Phễu chuyển đổi */}
            <div className="rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface p-5 space-y-3">
              <h3 className="text-sm font-bold text-[#2C2825] dark:text-dk-text">
                Phễu chuyển đổi toàn hành trình
              </h3>
              <div className="space-y-2.5">
                {(analytics.funnel || []).map((step) => {
                  const pct = Math.max(4, Math.round(((step.count || 0) / maxFunnel) * 100));
                  return (
                    <div key={step.key} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-[#2C2825] dark:text-dk-text">{step.label}</span>
                        <span className="font-bold text-[#E85A1B] tabular-nums">{step.count}</span>
                      </div>
                      <div className="h-2.5 w-full rounded-full bg-[#FBF8F3] dark:bg-dk-inset overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#E85A1B] transition-all duration-300"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Bảng quy kết nguồn UTM */}
            <div className="rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface p-5 space-y-3">
              <h3 className="text-sm font-bold text-[#2C2825] dark:text-dk-text">
                Hiệu quả theo nguồn truy cập (UTM)
              </h3>
              {(analytics.attribution || []).length === 0 ? (
                <p className="text-xs text-[#8A8177] py-6 text-center">
                  Chưa có dữ liệu nguồn UTM. Hãy tạo Link UTM ở tab bên cạnh và chia sẻ lên Facebook / TikTok / Zalo!
                </p>
              ) : (
                <div className="divide-y divide-[#F3EDE4] dark:divide-dk-border">
                  {analytics.attribution.map((row) => (
                    <div key={row.source} className="py-2.5 flex items-center justify-between text-xs">
                      <span className="font-bold capitalize text-[#2C2825] dark:text-dk-text">{row.source}</span>
                      <div className="flex items-center gap-4 tabular-nums">
                        <span className="text-[#66625B]">{row.views} xem</span>
                        <span className="text-[#66625B]">{row.clicks} bấm</span>
                        <span className="font-bold text-[#E85A1B]">{row.ctr}% CTR</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: LINK UTM & MÃ QR */}
      {activeTab === 'links' && (
        <div className="space-y-4">
          <form
            onSubmit={handleCreateUtmLink}
            className="rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
          >
            <div className="md:col-span-3 space-y-1">
              <label className="text-[11px] font-bold text-[#57514A]">Tên gợi nhớ</label>
              <input
                type="text"
                value={linkTitle}
                onChange={(e) => setLinkTitle(e.target.value)}
                placeholder="VD: Bio TikTok tháng này"
                className="w-full rounded-xl border border-[#E5DDD0] bg-[#FBF8F3] px-3 py-2 text-xs text-[#2C2825] focus:border-[#E85A1B] focus:outline-none dark:border-dk-border dark:bg-dk-inset dark:text-dk-text"
              />
            </div>
            <div className="md:col-span-4 space-y-1">
              <label className="text-[11px] font-bold text-[#57514A]">Link trang đích *</label>
              <input
                type="url"
                required
                value={targetUrl}
                onChange={(e) => setTargetUrl(e.target.value)}
                placeholder="https://tenban.founderai.biz/bang-gia"
                className="w-full rounded-xl border border-[#E5DDD0] bg-[#FBF8F3] px-3 py-2 text-xs text-[#2C2825] focus:border-[#E85A1B] focus:outline-none dark:border-dk-border dark:bg-dk-inset dark:text-dk-text"
              />
            </div>
            <div className="md:col-span-2 space-y-1">
              <label className="text-[11px] font-bold text-[#57514A]">Kênh chia sẻ</label>
              <select
                value={utmSource}
                onChange={(e) => setUtmSource(e.target.value)}
                className="w-full rounded-xl border border-[#E5DDD0] bg-[#FBF8F3] px-2.5 py-2 text-xs text-[#2C2825] dark:border-dk-border dark:bg-dk-inset dark:text-dk-text"
              >
                {SOURCE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-3">
              <button
                type="submit"
                disabled={creatingLink}
                className="w-full rounded-full bg-[#E85A1B] hover:bg-[#D14C12] py-2 text-xs font-semibold text-white disabled:opacity-50 transition-colors"
              >
                {creatingLink ? 'Đang tạo...' : '+ Tạo Link ngắn & Mã QR'}
              </button>
            </div>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {utmLinks.map((item) => {
              const shortUrl = `${origin}/api/marketing/go/${item.code}`;
              const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=${encodeURIComponent(shortUrl)}`;
              return (
                <div
                  key={item.id}
                  className="rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface p-4 flex items-center gap-4"
                >
                  <img
                    src={qrUrl}
                    alt={`QR ${item.title}`}
                    className="h-20 w-20 rounded-xl border border-[#ECE6DC] bg-white p-1 shrink-0"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-[#2C2825] dark:text-dk-text truncate">{item.title}</p>
                      <span className="rounded-full bg-[#FFF4EE] px-2 py-0.5 text-[10px] font-bold text-[#E85A1B] shrink-0">
                        {item.clickCount} lượt bấm
                      </span>
                    </div>
                    <p className="text-[11px] font-mono text-[#66625B] truncate">{shortUrl}</p>
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(shortUrl);
                          toast.success('Đã sao chép link rút gọn!');
                        }}
                        className="inline-flex items-center gap-1 rounded-full border border-[#F5CBB6] bg-[#FFF4EE] px-2.5 py-1 text-[11px] font-semibold text-[#B84312]"
                      >
                        <HiOutlineClipboardCopy className="w-3.5 h-3.5" />
                        <span>Chép link</span>
                      </button>
                      <a
                        href={qrUrl}
                        download={`qr-${item.code}.png`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rounded-full border border-[#ECE6DC] bg-[#FBF8F3] px-2.5 py-1 text-[11px] font-semibold text-[#57514A]"
                      >
                        Tải mã QR
                      </a>
                      <button
                        type="button"
                        onClick={() => handleDeleteLink(item.id)}
                        className="ml-auto p-1 text-[#8A8177] hover:text-red-600"
                        title="Xoá"
                      >
                        <HiOutlineTrash className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: TỰ ĐỘNG HÓA 1 CHẠM (AUTOMATION HUB) */}
      {activeTab === 'automations' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {automations.map((recipe) => (
            <div
              key={recipe.key}
              className={`flex flex-col justify-between rounded-2xl border p-4 transition-colors space-y-3 ${
                recipe.isActive
                  ? 'border-[#E85A1B] bg-[#FFF9F5] dark:border-orange-700 dark:bg-orange-950/20'
                  : 'border-[#ECE6DC] bg-white dark:border-dk-border dark:bg-dk-surface'
              }`}
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-full bg-[#FBF8F3] border border-[#ECE6DC] px-2.5 py-0.5 text-[10px] font-bold text-[#57514A]">
                    {recipe.channel}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleToggleAutomation(recipe)}
                    className={`rounded-full px-3 py-1 text-[11px] font-bold transition-colors ${
                      recipe.isActive
                        ? 'bg-[#E85A1B] text-white'
                        : 'border border-[#E5DDD0] bg-[#FBF8F3] text-[#57514A] hover:border-[#E85A1B]'
                    }`}
                  >
                    {recipe.isActive ? 'Đang bật ✓' : 'Bật ngay'}
                  </button>
                </div>
                <h3 className="text-sm font-bold text-[#2C2825] dark:text-dk-text">{recipe.title}</h3>
                <p className="text-xs text-[#66625B] dark:text-dk-text2 leading-relaxed">{recipe.description}</p>
                <p className="text-[11px] font-semibold text-[#E85A1B]">{recipe.triggerLabel}</p>
              </div>
              <a
                href={appPath(`/assistant?prompt=${encodeURIComponent(recipe.aiPrompt)}`)}
                className="inline-flex items-center justify-center gap-1.5 rounded-full border border-[#F5CBB6] bg-white hover:bg-[#FFF4EE] py-1.5 text-xs font-semibold text-[#B84312] transition-colors"
              >
                <HiOutlineSparkles className="w-3.5 h-3.5" />
                <span>Nhờ AI tinh chỉnh nội dung</span>
              </a>
            </div>
          ))}
        </div>
      )}

      {/* TAB 4: LỊCH MARKETING HỢP NHẤT */}
      {activeTab === 'calendar' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#F5CBB6] bg-[#FFF4EE] p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-[#2C2825]">AI lập kế hoạch nội dung cả tuần</h3>
              <p className="text-xs text-[#66625B]">
                Chỉ cần 1 bấm, Trợ lý AI sẽ viết sẵn 7 ngày nội dung Zalo, Email &amp; bài đăng mạng xã hội đúng ngành của bạn.
              </p>
            </div>
            <a
              href={appPath(
                `/assistant?prompt=${encodeURIComponent(
                  'Hãy lập cho tôi Lịch nội dung Marketing 7 ngày tới theo hồ sơ doanh nghiệp: 3 bài đăng Facebook/TikTok, 2 tin nhắn Zalo chăm sóc khách và 1 email ưu đãi cuối tuần.'
                )}`
              )}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] px-4 py-2 text-xs font-semibold text-white"
            >
              <HiOutlineSparkles className="w-4 h-4" />
              <span>Lập lịch tuần này với AI</span>
            </a>
          </div>

          <div className="rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface divide-y divide-[#F3EDE4] dark:divide-dk-border">
            {calendarItems.length === 0 ? (
              <p className="p-8 text-center text-xs text-[#8A8177]">
                Chưa có hoạt động nào trên lịch. Hãy tạo chiến dịch hoặc bấm &ldquo;Lập lịch tuần này với AI&rdquo; ở trên!
              </p>
            ) : (
              calendarItems.map((item) => (
                <a
                  key={item.id}
                  href={appPath(item.link)}
                  className="p-3.5 flex items-center justify-between gap-3 hover:bg-[#FBF8F3] dark:hover:bg-dk-raised transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="rounded-full bg-[#FFF4EE] text-[#B84312] px-2 py-0.5 text-[10px] font-bold uppercase">
                        {item.channel}
                      </span>
                      <p className="text-xs font-bold text-[#2C2825] dark:text-dk-text truncate">{item.title}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 text-[11px] text-[#66625B]">
                    <span>{item.date ? new Date(item.date).toLocaleDateString('vi-VN') : ''}</span>
                  </div>
                </a>
              ))
            )}
          </div>
        </div>
      )}
    </PageContainer>
  );
}
