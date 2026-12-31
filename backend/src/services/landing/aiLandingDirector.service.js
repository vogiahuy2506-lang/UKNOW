import { generateGeminiText } from '../../utils/geminiClient.util.js';
import {
  detectIndustryFromBrief,
  getIndustryRule,
} from './industryDesignRules.js';
import { generateIndustryImage } from './landingImageGenerator.service.js';
import {
  renderCustomAiMultiPageSite,
  renderIndustryMultiPageSite,
} from './industryLandingRenderer.service.js';

function slugifyVietnamese(raw = '') {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || `trang-${Date.now().toString().slice(-5)}`;
}

function extractBrandNameHeuristic(brief, fallbackLabel) {
  const raw = String(brief || '').trim();
  const explicit = raw.match(/(?:tên thương hiệu|thương hiệu|tên là|gọi là|tên công ty|tên)\s*(?:là|:)?\s*([^,.;\n]{2,50})/i);
  if (explicit && explicit[1]) {
    return explicit[1].trim();
  }
  const stripped = raw
    .replace(/^(tôi|mình|chúng tôi)\s+(muốn|cần)\s+(làm|tạo|dựng|thiết kế)\s+(một\s+)?(trang|web|website|landing page)\s*(quảng cáo|bán hàng|giới thiệu)?\s*(về|cho)?\s*/i, '')
    .trim();
  return (stripped.split(/[,.–-]/)[0] || '').trim().slice(0, 48) || fallbackLabel;
}

function buildFallbackPageData(brief, rule) {
  const cleanBrief = String(brief || '').trim();
  const shortName = extractBrandNameHeuristic(cleanBrief, rule.label);
  return {
    brandName: shortName,
    siteTitle: `${shortName} — ${rule.label}`,
    promoBanner: 'Ưu đãi đặc biệt dành cho khách hàng đăng ký trong tuần này',
    heroBadge: rule.label,
    heroHeadline: `${shortName} — Giải pháp chất lượng & tận tâm cho bạn`,
    heroSubheadline: cleanBrief.slice(0, 180) || 'Trải nghiệm dịch vụ chuẩn mực, quy trình rõ ràng và chi phí minh bạch.',
    primaryCta: 'Đăng ký tư vấn ngay',
    trustStats: [
      { value: '1.200+', label: 'Khách hàng tin chọn' },
      { value: '4.9/5', label: 'Đánh giá hài lòng' },
      { value: '15 phút', label: 'Phản hồi nhanh' },
    ],
    features: [
      { title: 'Chất lượng vượt trội', description: 'Quy trình chuẩn hóa giúp bạn yên tâm tuyệt đối từ lần đầu trải nghiệm.' },
      { title: 'Chi phí minh bạch', description: 'Báo giá trọn gói rõ ràng, cam kết không phát sinh chi phí ẩn.' },
      { title: 'Hỗ trợ tận tâm 1-1', description: 'Đội ngũ luôn đồng hành giải đáp nhanh qua Zalo & Điện thoại.' },
    ],
    offerings: [
      {
        name: 'Gói Cơ Bản',
        price: '990.000đ',
        summary: 'Phù hợp cho khách hàng muốn trải nghiệm nhanh với chi phí tối ưu.',
        highlights: ['Tư vấn chi tiết 1-1', 'Triển khai gọn gàng', 'Hỗ trợ trực tiếp qua Zalo'],
        featured: false,
      },
      {
        name: 'Gói Chuyên Sâu',
        price: '1.990.000đ',
        summary: 'Lựa chọn phổ biến nhất mang lại hiệu quả toàn diện và lâu dài.',
        highlights: ['Đầy đủ quyền lợi ưu tiên', 'Tặng kèm ưu đãi đặc biệt', 'Chăm sóc & bảo hành dài hạn'],
        featured: true,
      },
    ],
    storyHeadline: `Câu chuyện của ${shortName}`,
    storyBody: `${shortName} ra đời với mong muốn mang đến dịch vụ chân thành, hiệu quả thực chất và trải nghiệm dễ chịu nhất cho khách hàng.`,
    contactInfo: 'Hỗ trợ tư vấn trực tiếp từ 08:30 – 20:00 mỗi ngày.',
    testimonials: [
      { quote: 'Dịch vụ rất chỉn chu, tư vấn dễ hiểu và kết quả tốt hơn mong đợi.', author: 'Chị Minh Anh · TP.HCM' },
      { quote: 'Chi phí rõ ràng, đội ngũ nhiệt tình. Chắc chắn sẽ tiếp tục ủng hộ lâu dài.', author: 'Anh Quốc Bảo · Hà Nội' },
    ],
    faqs: [
      { q: 'Tôi cần chuẩn bị gì trước khi đăng ký?', a: 'Chỉ cần để lại họ tên và số điện thoại, chúng tôi sẽ liên hệ tư vấn miễn phí trong 15 phút.' },
      { q: 'Có phát sinh thêm chi phí ngoài báo giá không?', a: 'Hoàn toàn không. Mọi chi phí đều được thống nhất minh bạch ngay từ đầu.' },
    ],
    ctaHeadline: `Sẵn sàng trải nghiệm ${shortName} hôm nay?`,
    heroImagePrompt: `${shortName}, ${rule.photoStyle}`,
    storyImagePrompt: `authentic workspace and customer experience of ${shortName}, ${rule.photoStyle}`,
  };
}

function parseAiJsonSafely(text) {
  const raw = String(text || '').trim();
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    return JSON.parse(match[0]);
  } catch {
    return null;
  }
}

/**
 * AI Creative Director V2:
 * 1. Nhận diện ngành nghề (1 trong 8 Industry Design Systems)
 * 2. AI sinh Structured JSON nội dung bán hàng chuẩn tiếng Việt (KHÔNG HTML thô, KHÔNG từ "shop")
 * 3. AI tự tạo 2 ảnh thật bằng Gemini Image Generation (lưu /lp-assets/)
 * 4. Lắp ráp trọn bộ Website đa trang liên kết (/, /dich-vu|/lieu-trinh|/thuc-don|/khoa-hoc, /gioi-thieu, /cam-on)
 */
export async function generateMultiPageSiteWithAiDirector({
  brief = '',
  industryOverride = null,
  existingPageData = null,
  existingImages = null,
  ownerUserId = 0,
}) {
  const cleanBrief = String(brief || '').trim();
  if (!cleanBrief) {
    const err = new Error('Hãy mô tả ngắn về sản phẩm hoặc dịch vụ của bạn');
    err.statusCode = 400;
    throw err;
  }

  let industryKey = industryOverride || detectIndustryFromBrief(cleanBrief);
  let rule = getIndustryRule(industryKey);
  let fallback = buildFallbackPageData(cleanBrief, rule);

  let pageData = fallback;

  if (process.env.GEMINI_API_KEY && process.env.NODE_ENV !== 'test') {
    try {
      const fullPrompt = `Bạn là Giám đốc Sáng tạo & Kiến trúc sư Thiết kế Web chuyên nghiệp cho doanh nghiệp Việt Nam.
Nhiệm vụ tối thượng: THIẾT KẾ 100% THEO ĐÚNG YÊU CẦU RIÊNG CỦA KHÁCH HÀNG — TUYỆT ĐỐI KHÔNG ÁP KHUÔN CỨNG MÁY MÓC!

NGUYÊN TẮC BẮT BUỘC:
1. Trích xuất CHÍNH XÁC tên thương hiệu từ câu yêu cầu (KHÔNG bao giờ chép nguyên câu "Mình muốn làm web..." làm tên thương hiệu).
2. Chọn "industryKey" phù hợp nhất trong 8 mã: "spa_wellness", "fnb_restaurant", "education_course", "ecommerce_retail", "saas_b2b" (gồm dịch thuật, công chứng, luật, kế toán, phần mềm, agency, dịch vụ B2B), "real_estate_interior", "healthcare_clinic", "event_workshop".
3. SỐ LƯỢNG TRANG PHẢI LINH HOẠT THEO NHU CẦU THẬT CỦA KHÁCH (từ 1 đến 6 trang — KHÔNG ép buộc lúc nào cũng đúng 4 trang!):
   - Nếu khách chỉ cần 1 trang bán hàng tập trung / trang sự kiện / trang bio / trang thu lead đơn → tạo ĐÚNG 1 trang (path: "") hoặc thêm trang "cam-on" nếu có form.
   - Nếu khách cần website giới thiệu doanh nghiệp / dịch vụ đầy đủ → tự chọn các trang con hợp lý nhất với ngành đó (VD: 2, 3, 4 hoặc 5 trang như "bang-gia", "quy-trinh", "thuc-don", "du-an", "dat-lich", "gioi-thieu", "cam-on" — chỉ tạo những trang thực sự có ích cho khách!).
4. BỐ CỤC TỰ DO SÁNG TẠO & PHÙ HỢP TỪNG LOẠI TRANG (đã nạp sẵn Tailwind CSS + biến màu chuẩn ngành):
   - Mỗi ngành/yêu cầu có bố cục khác nhau hoàn toàn (Hero toàn màn hình, Hero 2 cột, Bảng giá theo ngôn ngữ/gói, Quy trình từng bước, Thư viện ảnh, So sánh Trước/Sau, Link-in-Bio dọc...).
   - Sử dụng Tailwind CSS kết hợp biến màu chuẩn của hệ thống: var(--bg), var(--surface), var(--surface-alt), var(--ink), var(--muted), var(--accent), var(--accent-soft), var(--border) và các class chuẩn (.wrap, .section, .section-alt, .card, .btn-primary, .btn-secondary, .badge, .pricing-table, .step-num).
   - TUYỆT ĐỐI KHÔNG tự bịa nền đen hay màu tím/hồng neon trừ khi khách yêu cầu rõ giao diện tối.
5. BIỂU MẪU THU KHÁCH (LEAD FORM) ĐÚNG NGÀNH:
   - Khi trang cần thu thông tin khách, đặt lịch hẹn, nhận báo giá hoặc đăng ký → thiết kế ngay <section id="dang-ky"> chứa <form data-founderai-form="true" action="/cam-on" method="get"> với ĐÚNG các trường thực tế của ngành đó (VD: dịch thuật có Ngôn ngữ cần dịch & Loại tài liệu; spa có Dịch vụ & Khung giờ; khóa học có Trình độ hiện tại...).
6. ẢNH THẬT TRÊN TRANG:
   - Chèn ảnh đúng vị trí hợp lý bằng {{HERO_IMAGE}} (data-fai-slot="hero") và {{STORY_IMAGE}} (data-fai-slot="story").
   - "heroImagePrompt" & "storyImagePrompt" bằng tiếng Anh (15-25 từ) mô tả ảnh nhiếp ảnh thực tế đúng lĩnh vực khách nêu, ánh sáng tự nhiên, không có chữ trong ảnh.
7. Tiếng Việt tự nhiên, chuyên nghiệp, đúng thuật ngữ ngành, KHÔNG dùng từ "shop".

Trả về DUY NHẤT 1 JSON hợp lệ (không markdown, không thẻ <script> trong bodyHtml):
{
  "industryKey": "${industryKey}",
  "brandName": "Tên thương hiệu chính xác",
  "siteTitle": "Tiêu đề SEO",
  "promoBanner": "1 dòng ưu đãi/cam kết ngắn (hoặc chuỗi rỗng nếu không cần)",
  "heroImagePrompt": "English photography prompt matching this exact business",
  "storyImagePrompt": "English photography prompt for second visual",
  "pages": [
    { "path": "", "title": "Trang chủ", "bodyHtml": "<section ...>...</section>" }
  ]
}

${
  existingPageData
    ? `Thiết kế Website hiện tại (JSON):\n${JSON.stringify(existingPageData).slice(0, 12000)}\n\nYêu cầu chỉnh sửa của khách hàng:\n${cleanBrief}\n\nHãy cập nhật JSON trên theo đúng yêu cầu của khách hàng (có thể thêm/bớt/sửa khối hoặc trang con tùy ý khách).`
    : `Yêu cầu chi tiết của khách hàng:\n${cleanBrief}`
}`;

      const aiResp = await generateGeminiText({
        prompt: fullPrompt,
        jsonMode: true,
        temperature: 0.7,
        maxOutputTokens: 8192,
        feature: 'landing_v2_director',
        ownerUserId,
      });

      const parsed = parseAiJsonSafely(aiResp?.text || aiResp);
      if (parsed && typeof parsed === 'object') {
        if (!industryOverride && parsed.industryKey) {
          industryKey = parsed.industryKey;
          rule = getIndustryRule(industryKey);
          fallback = buildFallbackPageData(cleanBrief, rule);
        }
        pageData = { ...fallback, ...parsed };
      }
    } catch (err) {
      console.warn('[AiLandingDirector] Gemini text fallback:', err?.message || err);
    }
  }

  // Tạo 2 ảnh thật song song (nếu chưa có existingImages)
  let images = existingImages && existingImages.hero ? existingImages : null;
  if (!images) {
    const [heroImgRes, storyImgRes] = await Promise.all([
      generateIndustryImage({
        prompt: pageData.heroImagePrompt || fallback.heroImagePrompt,
        industryKey,
        slot: 'hero',
        ownerUserId,
      }),
      generateIndustryImage({
        prompt: pageData.storyImagePrompt || fallback.storyImagePrompt,
        industryKey,
        slot: 'story',
        ownerUserId,
      }),
    ]);
    images = {
      hero: heroImgRes.url,
      heroSource: heroImgRes.source,
      story: storyImgRes.url,
      storySource: storyImgRes.source,
    };
  }

  const hasCustomPages = Array.isArray(pageData.pages) && pageData.pages.length > 0;
  const rendered = hasCustomPages
    ? renderCustomAiMultiPageSite({
        brandName: pageData.brandName || fallback.brandName,
        siteTitle: pageData.siteTitle || pageData.brandName,
        promoBanner: pageData.promoBanner || '',
        industryKey,
        images,
        customPages: pageData.pages,
      })
    : renderIndustryMultiPageSite({
        pageData,
        industryKey,
        images,
      });

  return {
    industry: rendered.industry,
    industryLabel: rendered.industryLabel,
    title: pageData.siteTitle || pageData.brandName || rule.label,
    slugSuggestion: slugifyVietnamese(pageData.brandName || cleanBrief),
    pageData,
    images,
    htmlContent: rendered.htmlContent,
    subpages: rendered.subpages,
  };
}
