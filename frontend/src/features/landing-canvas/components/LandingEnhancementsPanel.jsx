import { useEffect, useState } from 'react';
import { HiOutlineSparkles } from 'react-icons/hi';
import campaignApiService from '../../campaigns/services/campaignApi.service.js';

const INPUT_CLS =
  'w-full rounded-xl border border-[#E5DDD0] bg-white px-3 py-2 text-xs text-[#2C2825] placeholder:text-[#8A8177] focus:border-[#E85A1B] focus:outline-none focus:ring-2 focus:ring-[#E85A1B]/15 dark:border-dk-border dark:bg-dk-inset dark:text-dk-text dark:placeholder:text-dk-muted';

/**
 * Bảng cài đặt mở rộng cho Landing Page (Phase 2 + Phase 3):
 * - SEO & Ảnh chia sẻ Zalo / Facebook (kèm khung xem trước thẻ link)
 * - Mã theo dõi Pixel (Facebook / TikTok / GA4) chỉ cần dán ID số
 * - Thanh liên hệ nổi di động (Gọi ngay / Nhắn Zalo)
 * - Tự động gửi tin chăm sóc khi có khách đăng ký từ trang này
 */
export default function LandingEnhancementsPanel({ form, setForm, displayDomain }) {
  const enh = form?.pageEnhancements || {};
  const seo = enh.seo || {};
  const pixels = enh.pixels || {};
  const cta = enh.floatingCta || {};
  const promoBar = enh.promoBar || {};
  const socialProof = enh.socialProof || {};

  const [campaigns, setCampaigns] = useState([]);

  useEffect(() => {
    let active = true;
    const req = campaignApiService?.getCampaigns?.({ limit: 50 });
    if (!req || typeof req.then !== 'function') return undefined;
    req
      .then((res) => {
        if (!active) return;
        const list = res?.data?.data?.campaigns || res?.data?.data || [];
        setCampaigns(Array.isArray(list) ? list : []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const patchEnhancements = (section, patch) => {
    setForm((prev) => {
      const current = prev.pageEnhancements || {};
      if (section === 'root') {
        return { ...prev, pageEnhancements: { ...current, ...patch } };
      }
      return {
        ...prev,
        pageEnhancements: {
          ...current,
          [section]: { ...(current[section] || {}), ...patch },
        },
      };
    });
  };

  const previewTitle = seo.title || form?.title || 'Tiêu đề trang của bạn';
  const previewDesc = seo.description || 'Mô tả ngắn hấp dẫn hiển thị khi bạn gửi đường link này qua Zalo hoặc Facebook.';

  return (
    <div className="space-y-5">
      {/* 1. SEO & Zalo/Facebook Share Card Preview */}
      <div className="space-y-3">
        <p className="text-xs font-bold uppercase tracking-wide text-[#78726A] dark:text-dk-text2">
          Hiển thị khi gửi link qua Zalo / Facebook
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-[#2C2825] dark:text-dk-text">Tiêu đề chia sẻ</label>
            <input
              type="text"
              maxLength={120}
              value={seo.title || ''}
              onChange={(e) => patchEnhancements('seo', { title: e.target.value })}
              placeholder={form?.title || 'VD: Ưu đãi đặc biệt tháng này'}
              className={`mt-1 ${INPUT_CLS}`}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#2C2825] dark:text-dk-text">Đường dẫn ảnh bìa (OG Image)</label>
            <input
              type="text"
              value={seo.ogImage || ''}
              onChange={(e) => patchEnhancements('seo', { ogImage: e.target.value })}
              placeholder="https://... hoặc /lp-assets/..."
              className={`mt-1 ${INPUT_CLS}`}
            />
          </div>
        </div>
        <div>
          <label className="block text-xs font-semibold text-[#2C2825] dark:text-dk-text">Mô tả ngắn</label>
          <textarea
            rows={2}
            maxLength={240}
            value={seo.description || ''}
            onChange={(e) => patchEnhancements('seo', { description: e.target.value })}
            placeholder="Mô tả 1-2 câu ngắn gọn giúp khách muốn bấm vào link..."
            className={`mt-1 resize-none ${INPUT_CLS}`}
          />
        </div>

        {/* Live Zalo / Facebook Card Preview */}
        <div className="overflow-hidden rounded-2xl border border-[#ECE6DC] bg-[#FBF8F3] dark:border-dk-border dark:bg-dk-inset">
          {seo.ogImage ? (
            <img src={seo.ogImage} alt="Xem trước ảnh chia sẻ" className="h-32 w-full object-cover" />
          ) : (
            <div className="flex h-20 items-center justify-center bg-[#F3EFE8] text-[11px] text-[#8A8177] dark:bg-dk-raised dark:text-dk-muted">
              Chưa có ảnh bìa chia sẻ
            </div>
          )}
          <div className="p-3">
            <p className="text-[10px] font-medium uppercase tracking-wide text-[#8A8177] dark:text-dk-muted">
              {displayDomain || 'founderai.biz'}
            </p>
            <p className="mt-0.5 text-xs font-bold text-[#2C2825] dark:text-dk-text line-clamp-1">{previewTitle}</p>
            <p className="mt-0.5 text-[11px] text-[#66625B] dark:text-dk-text2 line-clamp-2">{previewDesc}</p>
          </div>
        </div>
      </div>

      {/* 2. Floating CTA Bar (Hotline & Zalo) */}
      <div className="space-y-3 border-t border-[#F0EAE0] pt-4 dark:border-dk-border">
        <label className="flex cursor-pointer items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold text-[#2C2825] dark:text-dk-text">Thanh liên hệ nổi 1 chạm (Gọi ngay · Nhắn Zalo)</p>
            <p className="text-[11px] text-[#66625B] dark:text-dk-text2">Hiển thị nút nổi gọn đẹp ở góc trang giúp khách di động liên hệ ngay.</p>
          </div>
          <input
            type="checkbox"
            checked={Boolean(cta.enabled)}
            onChange={(e) => patchEnhancements('floatingCta', { enabled: e.target.checked })}
            className="h-4 w-4 rounded border-[#D8CEC0] text-[#E85A1B] focus:ring-[#E85A1B]"
          />
        </label>
        {cta.enabled && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-[#2C2825] dark:text-dk-text">Số điện thoại Hotline</label>
              <input
                type="tel"
                value={cta.hotline || ''}
                onChange={(e) => patchEnhancements('floatingCta', { hotline: e.target.value })}
                placeholder="VD: 0912345678"
                className={`mt-1 ${INPUT_CLS}`}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#2C2825] dark:text-dk-text">Số Zalo hoặc link zalo.me</label>
              <input
                type="text"
                value={cta.zaloUrl || ''}
                onChange={(e) => patchEnhancements('floatingCta', { zaloUrl: e.target.value })}
                placeholder="VD: 0912345678 hoặc https://zalo.me/..."
                className={`mt-1 ${INPUT_CLS}`}
              />
            </div>
          </div>
        )}
      </div>

      {/* 2b. Tiện ích Tăng chuyển đổi: Thanh ưu đãi & Social Proof */}
      <div className="space-y-3 border-t border-[#F0EAE0] pt-4 dark:border-dk-border">
        <label className="flex cursor-pointer items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold text-[#2C2825] dark:text-dk-text">Thanh thông báo ưu đãi đầu trang</p>
            <p className="text-[11px] text-[#66625B] dark:text-dk-text2">Hiển thị dải cam đất nổi bật trên cùng nhắc khách ưu đãi đang diễn ra.</p>
          </div>
          <input
            type="checkbox"
            checked={Boolean(promoBar.enabled)}
            onChange={(e) => patchEnhancements('promoBar', { enabled: e.target.checked })}
            className="h-4 w-4 rounded border-[#D8CEC0] text-[#E85A1B] focus:ring-[#E85A1B]"
          />
        </label>
        {promoBar.enabled && (
          <input
            type="text"
            maxLength={140}
            value={promoBar.text || ''}
            onChange={(e) => patchEnhancements('promoBar', { text: e.target.value })}
            placeholder="VD: Ưu đãi giảm 20% cho 15 khách đăng ký trong hôm nay!"
            className={INPUT_CLS}
          />
        )}

        <label className="flex cursor-pointer items-center justify-between gap-3 pt-1">
          <div>
            <p className="text-xs font-bold text-[#2C2825] dark:text-dk-text">Thông báo khách vừa đăng ký (Social Proof)</p>
            <p className="text-[11px] text-[#66625B] dark:text-dk-text2">Hiển thị thẻ nhỏ góc trái dưới giúp tăng độ tin cậy với khách mới.</p>
          </div>
          <input
            type="checkbox"
            checked={Boolean(socialProof.enabled)}
            onChange={(e) => patchEnhancements('socialProof', { enabled: e.target.checked })}
            className="h-4 w-4 rounded border-[#D8CEC0] text-[#E85A1B] focus:ring-[#E85A1B]"
          />
        </label>
        {socialProof.enabled && (
          <input
            type="text"
            maxLength={120}
            value={socialProof.text || ''}
            onChange={(e) => patchEnhancements('socialProof', { text: e.target.value })}
            placeholder="VD: Chị Minh Anh vừa đăng ký nhận tư vấn cách đây 3 phút"
            className={INPUT_CLS}
          />
        )}
      </div>

      {/* 3. Tracking Pixels (No-code IDs) */}
      <div className="space-y-3 border-t border-[#F0EAE0] pt-4 dark:border-dk-border">
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-[#78726A] dark:text-dk-text2">
            Mã theo dõi quảng cáo (chỉ cần dán ID, không cần dán code)
          </p>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label className="block text-[11px] font-semibold text-[#2C2825] dark:text-dk-text">Facebook Pixel ID</label>
            <input
              type="text"
              value={pixels.facebookPixelId || ''}
              onChange={(e) => patchEnhancements('pixels', { facebookPixelId: e.target.value })}
              placeholder="VD: 123456789012"
              className={`mt-1 ${INPUT_CLS}`}
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[#2C2825] dark:text-dk-text">TikTok Pixel ID</label>
            <input
              type="text"
              value={pixels.tiktokPixelId || ''}
              onChange={(e) => patchEnhancements('pixels', { tiktokPixelId: e.target.value })}
              placeholder="VD: C9ABC12345"
              className={`mt-1 ${INPUT_CLS}`}
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[#2C2825] dark:text-dk-text">Google Analytics (GA4)</label>
            <input
              type="text"
              value={pixels.gaMeasurementId || ''}
              onChange={(e) => patchEnhancements('pixels', { gaMeasurementId: e.target.value })}
              placeholder="VD: G-XXXXXXXXXX"
              className={`mt-1 ${INPUT_CLS}`}
            />
          </div>
        </div>
      </div>

      {/* 4. Phase 3: Auto-Followup Campaign Binding */}
      <div className="space-y-2 border-t border-[#F0EAE0] pt-4 dark:border-dk-border">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-bold text-[#2C2825] dark:text-dk-text">
              Tự động gửi tin chăm sóc khi có khách đăng ký
            </p>
            <p className="text-[11px] text-[#66625B] dark:text-dk-text2">
              Nối thẳng trang này với một chiến dịch Zalo/Email để gửi tin cảm ơn ngay lập tức.
            </p>
          </div>
          <a
            href="/assistant"
            className="inline-flex items-center gap-1 rounded-full border border-[#F5CBB6] bg-[#FFF4EE] px-3 py-1 text-[11px] font-semibold text-[#E85A1B] hover:bg-[#FFE9DC] dark:border-orange-800/60 dark:bg-orange-950/30 dark:text-orange-300"
          >
            <HiOutlineSparkles className="h-3 w-3" />
            <span>Nhờ AI tạo tin cảm ơn</span>
          </a>
        </div>
        <select
          value={enh.autoFollowupCampaignId || ''}
          onChange={(e) => patchEnhancements('root', { autoFollowupCampaignId: e.target.value ? Number(e.target.value) : null })}
          className={INPUT_CLS}
        >
          <option value="">— Chưa gắn chiến dịch tự động —</option>
          {campaigns.map((c) => (
            <option key={c.id} value={c.id}>
              {c.campaignName} ({c.campaignType})
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
