import { useState } from 'react';
import toast from 'react-hot-toast';
import {
  HiOutlineClipboardCopy,
  HiOutlineSparkles,
  HiOutlineTrash,
} from 'react-icons/hi';
import api from '../../../services/api';
import { appPath } from '../../../utils/hostMode';

const SOURCE_OPTIONS = [
  { value: 'facebook', label: 'Facebook' },
  { value: 'tiktok', label: 'TikTok' },
  { value: 'zalo', label: 'Zalo' },
  { value: 'google', label: 'Google' },
  { value: 'offline_qr', label: 'Mã QR tại cửa hàng' },
];

/**
 * 3 Tab công cụ Marketing hợp nhất bên trong /reports:
 * - Tab "automations": 6 kịch bản Tự động hóa 1 chạm
 * - Tab "links": Link UTM & Mã QR
 * - Tab "calendar": Lịch Marketing hợp nhất + AI lập kế hoạch tuần
 */
export default function MarketingHubTabsSection({
  activeTab,
  utmLinks = [],
  setUtmLinks,
  automations = [],
  setAutomations,
  calendarItems = [],
}) {
  const [linkTitle, setLinkTitle] = useState('');
  const [targetUrl, setTargetUrl] = useState('');
  const [utmSource, setUtmSource] = useState('facebook');
  const [creatingLink, setCreatingLink] = useState(false);

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://app.founderai.biz';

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
      });
      if (data?.data) {
        setUtmLinks?.((prev) => [data.data, ...prev]);
        setLinkTitle('');
        setTargetUrl('');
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
      setUtmLinks?.((prev) => prev.filter((item) => item.id !== id));
      toast.success('Đã xoá đường dẫn');
    } catch {
      toast.error('Không thể xoá lúc này');
    }
  };

  const handleToggleAutomation = async (recipe) => {
    const nextState = !recipe.isActive;
    try {
      await api.post(`/marketing/automations/${recipe.key}/toggle`, { isActive: nextState });
      setAutomations?.((prev) =>
        prev.map((item) => (item.key === recipe.key ? { ...item, isActive: nextState } : item))
      );
      toast.success(nextState ? `Đã bật "${recipe.title}"` : `Đã tạm tắt "${recipe.title}"`);
    } catch {
      toast.error('Không thể cập nhật trạng thái kịch bản');
    }
  };

  if (activeTab === 'automations') {
    return (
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
                <span className="rounded-full bg-[#FBF8F3] dark:bg-dk-raised border border-[#ECE6DC] dark:border-dk-border px-2.5 py-0.5 text-[10px] font-bold text-[#57514A] dark:text-dk-text2">
                  {recipe.channel}
                </span>
                <button
                  type="button"
                  onClick={() => handleToggleAutomation(recipe)}
                  className={`rounded-full px-3 py-1 text-[11px] font-bold transition-colors ${
                    recipe.isActive
                      ? 'bg-[#E85A1B] text-white'
                      : 'border border-[#E5DDD0] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-raised text-[#57514A] dark:text-dk-text2 hover:border-[#E85A1B]'
                  }`}
                >
                  {recipe.isActive ? 'Đang bật ✓' : 'Bật ngay'}
                </button>
              </div>
              <h3 className="text-sm font-bold text-[#2C2825] dark:text-dk-text">{recipe.title}</h3>
              <p className="text-xs text-[#66625B] dark:text-dk-text2 leading-relaxed">{recipe.description}</p>
              <p className="text-[11px] font-semibold text-[#E85A1B] dark:text-orange-400">{recipe.triggerLabel}</p>
            </div>
            <a
              href={appPath(`/assistant?prompt=${encodeURIComponent(recipe.aiPrompt)}`)}
              className="inline-flex items-center justify-center gap-1.5 rounded-full border border-[#F5CBB6] dark:border-orange-800/60 bg-white dark:bg-dk-raised hover:bg-[#FFF4EE] dark:hover:bg-dk-strong py-1.5 text-xs font-semibold text-[#B84312] dark:text-orange-300 transition-colors"
            >
              <HiOutlineSparkles className="w-3.5 h-3.5" />
              <span>Nhờ AI tinh chỉnh nội dung</span>
            </a>
          </div>
        ))}
      </div>
    );
  }

  if (activeTab === 'links') {
    return (
      <div className="space-y-4">
        <form
          onSubmit={handleCreateUtmLink}
          className="rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
        >
          <div className="md:col-span-3 space-y-1">
            <label className="text-[11px] font-bold text-[#57514A] dark:text-dk-text2">Tên gợi nhớ</label>
            <input
              type="text"
              value={linkTitle}
              onChange={(e) => setLinkTitle(e.target.value)}
              placeholder="VD: Bio TikTok tháng này"
              className="w-full rounded-xl border border-[#E5DDD0] bg-[#FBF8F3] px-3 py-2 text-xs text-[#2C2825] focus:border-[#E85A1B] focus:outline-none dark:border-dk-border dark:bg-dk-inset dark:text-dk-text"
            />
          </div>
          <div className="md:col-span-4 space-y-1">
            <label className="text-[11px] font-bold text-[#57514A] dark:text-dk-text2">Link trang đích *</label>
            <input
              type="url"
              required
              value={targetUrl}
              onChange={(e) => setTargetUrl(e.target.value)}
              placeholder="https://tenban.founderai.biz"
              className="w-full rounded-xl border border-[#E5DDD0] bg-[#FBF8F3] px-3 py-2 text-xs text-[#2C2825] focus:border-[#E85A1B] focus:outline-none dark:border-dk-border dark:bg-dk-inset dark:text-dk-text"
            />
          </div>
          <div className="md:col-span-2 space-y-1">
            <label className="text-[11px] font-bold text-[#57514A] dark:text-dk-text2">Kênh chia sẻ</label>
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
                  className="h-20 w-20 rounded-xl border border-[#ECE6DC] dark:border-dk-border bg-white p-1 shrink-0"
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-[#2C2825] dark:text-dk-text truncate">{item.title}</p>
                    <span className="rounded-full bg-[#FFF4EE] dark:bg-orange-950/40 px-2 py-0.5 text-[10px] font-bold text-[#E85A1B] dark:text-orange-300 shrink-0">
                      {item.clickCount} lượt bấm
                    </span>
                  </div>
                  <p className="text-[11px] font-mono text-[#66625B] dark:text-dk-text2 truncate">{shortUrl}</p>
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(shortUrl);
                        toast.success('Đã sao chép link rút gọn!');
                      }}
                      className="inline-flex items-center gap-1 rounded-full border border-[#F5CBB6] dark:border-orange-800/60 bg-[#FFF4EE] dark:bg-orange-950/40 px-2.5 py-1 text-[11px] font-semibold text-[#B84312] dark:text-orange-300"
                    >
                      <HiOutlineClipboardCopy className="w-3.5 h-3.5" />
                      <span>Chép link</span>
                    </button>
                    <a
                      href={qrUrl}
                      download={`qr-${item.code}.png`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-full border border-[#ECE6DC] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-raised px-2.5 py-1 text-[11px] font-semibold text-[#57514A] dark:text-dk-text2"
                    >
                      Tải mã QR
                    </a>
                    <button
                      type="button"
                      onClick={() => handleDeleteLink(item.id)}
                      className="ml-auto p-1 text-[#8A8177] dark:text-dk-muted hover:text-red-600 dark:hover:text-red-400"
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
    );
  }

  if (activeTab === 'calendar') {
    return (
      <div className="space-y-4">
        <div className="rounded-2xl border border-[#F5CBB6] dark:border-orange-800/60 bg-[#FFF4EE] dark:bg-orange-950/30 p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[#2C2825] dark:text-dk-text">AI lập kế hoạch nội dung cả tuần</h3>
            <p className="text-xs text-[#66625B] dark:text-dk-text2">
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
            <p className="p-8 text-center text-xs text-[#8A8177] dark:text-dk-muted">
              Chưa có hoạt động nào trên lịch. Hãy tạo chiến dịch hoặc bấm &ldquo;Lập lịch tuần này với AI&rdquo; ở trên!
            </p>
          ) : (
            calendarItems.map((item) => (
              <a
                key={item.id}
                href={appPath(item.link)}
                className="p-3.5 flex items-center justify-between gap-3 hover:bg-[#FBF8F3] dark:hover:bg-dk-raised transition-colors"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="rounded-full bg-[#FFF4EE] dark:bg-orange-950/40 text-[#B84312] dark:text-orange-300 px-2 py-0.5 text-[10px] font-bold uppercase shrink-0">
                    {item.channel}
                  </span>
                  <p className="text-xs font-bold text-[#2C2825] dark:text-dk-text truncate">{item.title}</p>
                </div>
                <span className="text-[11px] text-[#66625B] dark:text-dk-text2 shrink-0">
                  {item.date ? new Date(item.date).toLocaleDateString('vi-VN') : ''}
                </span>
              </a>
            ))
          )}
        </div>
      </div>
    );
  }

  return null;
}
