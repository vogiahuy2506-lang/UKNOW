import { useState } from 'react';
import toast from 'react-hot-toast';
import {
  HiOutlineArrowRight,
  HiOutlineCheck,
  HiOutlineChevronLeft,
  HiOutlineOfficeBuilding,
} from 'react-icons/hi';
import api from '../../../services/api';
import CreationModeChooser from '../../../components/common/CreationModeChooser';
import AiProgressChecklist from '../../../components/common/AiProgressChecklist';
import {
  MANUAL_INDUSTRY_PALETTES,
  MANUAL_STARTER_LAYOUTS,
  MANUAL_SUBPAGE_OPTIONS,
  buildManualSite,
  slugifyManualTitle,
} from '../utils/manualSectionTemplates';

const AI_EXAMPLES = [
  {
    label: 'Spa & Trị mụn',
    text: 'An Tâm Spa tại Quận 1 chuyên trị mụn chuẩn y khoa và trẻ hóa da. Gói trải nghiệm 1,5 triệu đang giảm còn 990k cho khách đặt lịch tuần này, bảo hành hiệu quả rõ rệt.',
  },
  {
    label: 'Khóa học Tiếng Anh',
    text: 'Trung tâm TalkPro dạy tiếng Anh giao tiếp 1-1 cho người đi làm bận rộn, cam kết nói tự tin sau 3 tháng. Học phí từ 2,9 triệu/khóa, tặng 1 buổi test trình độ miễn phí.',
  },
  {
    label: 'Quán Cà phê & Bánh',
    text: 'Mộc Roastery — quán cà phê rang xay đặc sản và bánh ngọt thủ công tại Đà Lạt. Không gian yên tĩnh nhiều cây xanh, mở cửa 7h-22h, nhận đặt bàn nhóm.',
  },
  {
    label: 'Thiết kế Nội thất',
    text: 'Kiến Trúc An Gia chuyên thiết kế & thi công nội thất căn hộ chung cư trọn gói phong cách tối giản ấm áp. Miễn phí 100% bản vẽ 3D khi thi công, bảo hành 5 năm.',
  },
];

const LANDING_AI_STEPS = [
  {
    title: 'Phân tích yêu cầu & ngành nghề',
    detail: 'Xác định mục tiêu bán hàng, đối tượng khách và bộ quy tắc thiết kế phù hợp.',
  },
  {
    title: 'Lên sơ đồ trang & viết nội dung',
    detail: 'Soạn tiêu đề chính, lợi ích nổi bật, câu hỏi thường gặp và lời kêu gọi hành động.',
  },
  {
    title: 'Tạo bộ hình ảnh minh hoạ',
    detail: 'Tự tạo ảnh phù hợp lĩnh vực và phong cách thương hiệu của bạn.',
  },
  {
    title: 'Dựng giao diện hoàn chỉnh',
    detail: 'Lắp ráp các trang con liên kết và tối ưu hiển thị trên Máy tính & Điện thoại.',
  },
  {
    title: 'Hoàn tất & mở trình chỉnh sửa',
    detail: 'Đưa toàn bộ Website vào Landing Page Studio để bạn tinh chỉnh và xuất bản.',
  },
];

const MANUAL_STEPS = [
  { id: 1, label: 'Thông tin & Màu' },
  { id: 2, label: 'Chọn bố cục' },
  { id: 3, label: 'Trang con & Tạo' },
];

/**
 * Quy trình tạo Landing Page mới (/landing/new):
 *  - Màn hình đầu: chọn 1 trong 2 lối đi độc lập (Thủ công 3 bước vs AI 1 Prompt + Live Checklist)
 *  - Thủ công: Stepper 3 bước rõ ràng, không tốn lượt AI
 *  - AI: 1 ô nhập yêu cầu duy nhất → Live Checklist hiển thị từng việc đang chạy
 */
export default function LandingCreateV2View({
  onGenerate,
  onCreateManual,
  onBack,
  errorMessage = '',
  generating = false,
  activeStep = 0,
}) {
  // null = chọn cách tạo | 'manual' = wizard 3 bước | 'ai' = 1 prompt + checklist
  const [mode, setMode] = useState(null);
  const [manualStep, setManualStep] = useState(1);

  // State Thủ công
  const [brandName, setBrandName] = useState('');
  const [industryKey, setIndustryKey] = useState('ecommerce_retail');
  const [layoutId, setLayoutId] = useState('service_quote');
  const [subpagePaths, setSubpagePaths] = useState(['bang-gia', 'gioi-thieu', 'cam-on']);

  // State AI
  const [brief, setBrief] = useState('');
  const [submittedPrompt, setSubmittedPrompt] = useState('');
  const [loadingBiz, setLoadingBiz] = useState(false);

  const selectedPalette =
    MANUAL_INDUSTRY_PALETTES.find((p) => p.key === industryKey) || MANUAL_INDUSTRY_PALETTES[0];
  const selectedLayout =
    MANUAL_STARTER_LAYOUTS.find((l) => l.id === layoutId) || MANUAL_STARTER_LAYOUTS[0];

  const handleSelectLayout = (nextLayout) => {
    setLayoutId(nextLayout.id);
    setSubpagePaths(nextLayout.defaultSubpages || []);
  };

  const toggleSubpage = (path) => {
    setSubpagePaths((prev) =>
      prev.includes(path) ? prev.filter((p) => p !== path) : [...prev, path]
    );
  };

  const handleManualFinish = () => {
    const cleanBrand = brandName.trim() || 'Website mới của tôi';
    const site = buildManualSite({
      brandName: cleanBrand,
      industryKey,
      layoutId,
      subpagePaths,
    });
    onCreateManual?.(site);
  };

  const handleAiSubmit = (e) => {
    e?.preventDefault?.();
    const trimmed = brief.trim();
    if (!trimmed || generating) return;
    setSubmittedPrompt(trimmed);
    onGenerate?.(trimmed);
  };

  const handleLoadBusiness = async () => {
    setLoadingBiz(true);
    try {
      const [profRes, prodRes] = await Promise.all([
        api.get('/users/business-profile').catch(() => ({ data: null })),
        api.get('/products', { params: { limit: 3 } }).catch(() => ({ data: null })),
      ]);
      const prof = profRes?.data?.data || profRes?.data?.profile || profRes?.data || {};
      const prods = Array.isArray(prodRes?.data?.data)
        ? prodRes.data.data
        : Array.isArray(prodRes?.data?.products)
          ? prodRes.data.products
          : [];
      const brand = prof.businessName || prof.companyName || prof.name || '';
      const desc = prof.description || '';
      const phone = prof.phone || prof.hotline || '';
      const prodSummary = prods
        .slice(0, 3)
        .map((p) => {
          const price = p.priceAmount ? ` (${Number(p.priceAmount).toLocaleString('vi-VN')}đ)` : '';
          return `${p.name || p.title}${price}`;
        })
        .join(', ');

      const composed = [
        brand ? `Thương hiệu ${brand}.` : '',
        desc,
        prodSummary ? `Sản phẩm / dịch vụ nổi bật: ${prodSummary}.` : '',
        phone ? `Liên hệ tư vấn qua Zalo/Hotline: ${phone}.` : '',
      ]
        .filter(Boolean)
        .join(' ')
        .trim();

      if (!composed) {
        toast('Bạn chưa điền Hồ sơ doanh nghiệp — hãy mô tả ngắn gọn ngay vào ô bên dưới nhé.', { icon: '💡' });
        return;
      }
      setBrief(composed);
      toast.success('Đã điền sẵn thông tin từ Hồ sơ doanh nghiệp!');
    } catch {
      toast.error('Không tải được Hồ sơ doanh nghiệp lúc này');
    } finally {
      setLoadingBiz(false);
    }
  };

  // Màn hình 0: Chọn chế độ (trừ khi AI đang chạy / báo lỗi)
  if (!mode && !generating && !errorMessage) {
    return (
      <div className="min-h-full bg-[#FBF8F3] dark:bg-dk-inset overflow-auto">
        <CreationModeChooser
          title="Tạo Landing Page mới"
          subtitle="Chọn tự tạo từng bước theo ý muốn hoặc nhập 1 câu mô tả để Trợ lý AI dựng trọn bộ website."
          manualTitle="Tạo thủ công từng bước"
          manualDesc="Tự đặt tên, chọn tông màu, bố cục và các trang con qua 3 bước rõ ràng."
          manualBullets={[
            '3 bước trực quan: Thông tin → Bố cục → Trang con',
            'Tự lắp ráp & sửa chữ, ảnh trực tiếp trên trang',
            'Miễn phí hoàn toàn, không tốn lượt AI',
          ]}
          aiTitle="Tạo nhanh bằng AI"
          aiDesc="Chỉ cần nhập 1 câu mô tả sản phẩm/dịch vụ. AI tự viết nội dung, tạo ảnh và dựng đa trang."
          aiBullets={[
            'Chỉ nhập 1 prompt tiếng Việt tự nhiên',
            'Hiển thị danh sách từng bước AI đang thực hiện',
            'Dễ dàng sửa lại bằng tay hoặc AI sau khi xong',
          ]}
          onChooseManual={() => {
            setMode('manual');
            setManualStep(1);
          }}
          onChooseAi={() => setMode('ai')}
          onBack={onBack}
          backLabel="Quay về danh sách Landing Page"
        />
      </div>
    );
  }

  // Màn hình AI đang chạy hoặc có lỗi -> Live Checklist
  if (generating || (mode === 'ai' && errorMessage)) {
    return (
      <div className="min-h-full bg-[#FBF8F3] dark:bg-dk-inset flex flex-col items-center justify-center px-4 py-10 overflow-auto">
        <AiProgressChecklist
          title="Trợ lý AI đang dựng Website cho bạn"
          promptPreview={submittedPrompt || brief}
          steps={LANDING_AI_STEPS}
          activeStep={activeStep}
          errorMessage={errorMessage}
          onRetry={() => handleAiSubmit()}
          onSwitchManual={() => {
            if (!brandName && brief.trim()) {
              setBrandName(brief.trim().slice(0, 50));
            }
            setMode('manual');
            setManualStep(1);
          }}
        />
      </div>
    );
  }

  // Lối đi 1: Tạo thủ công từng bước (3-step Wizard)
  if (mode === 'manual') {
    const slugPreview = slugifyManualTitle(brandName || 'website-cua-ban');

    return (
      <div className="min-h-full bg-[#FBF8F3] dark:bg-dk-inset overflow-auto px-4 py-6 sm:py-10">
        <div className="max-w-3xl mx-auto space-y-6">
          {/* Top navigation + Stepper */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setMode(null)}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface hover:border-[#D5C9BA] px-3.5 py-1.5 text-xs font-semibold text-[#57514A] dark:text-dk-text2 hover:text-[#2C2825] dark:hover:text-dk-text transition-colors"
            >
              <HiOutlineChevronLeft className="w-4 h-4" />
              <span>Đổi cách tạo</span>
            </button>

            <ol className="flex items-center gap-2">
              {MANUAL_STEPS.map((st) => {
                const done = manualStep > st.id;
                const active = manualStep === st.id;
                return (
                  <li key={st.id} className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setManualStep(st.id)}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                        active
                          ? 'bg-[#E85A1B] text-white'
                          : done
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60'
                            : 'bg-white dark:bg-dk-surface text-[#7D756D] dark:text-dk-text2 border border-[#ECE6DC] dark:border-dk-border'
                      }`}
                    >
                      <span className="w-4 h-4 rounded-full flex items-center justify-center text-[10px] font-bold bg-black/10">
                        {done ? <HiOutlineCheck className="w-3 h-3" /> : st.id}
                      </span>
                      <span className="hidden sm:inline">{st.label}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>

          {/* Nội dung từng bước */}
          <div className="rounded-3xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface p-6 sm:p-7 shadow-[0_8px_28px_-16px_rgba(44,40,37,0.12)] space-y-6">
            {manualStep === 1 && (
              <div className="space-y-5">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#E85A1B] dark:text-orange-400">
                    Bước 1 / 3
                  </p>
                  <h2 className="font-editorial text-xl sm:text-2xl font-semibold text-[#2C2825] dark:text-dk-text mt-1">
                    Đặt tên &amp; chọn tông màu cho trang
                  </h2>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-[#2C2825] dark:text-dk-text">
                    Tên thương hiệu hoặc tiêu đề trang
                  </label>
                  <input
                    type="text"
                    value={brandName}
                    onChange={(e) => setBrandName(e.target.value)}
                    placeholder="VD: An Tâm Spa Quận 1, Cà phê Mộc, Khoá học TalkPro..."
                    className="w-full rounded-2xl border border-[#E5DDD0] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-inset px-4 py-3 text-sm text-[#2C2825] dark:text-dk-text placeholder:text-[#8A8177] dark:placeholder:text-dk-muted focus:border-[#E85A1B] focus:bg-white dark:focus:bg-dk-surface focus:outline-none"
                  />
                  <p className="text-[11px] text-[#7D756D] dark:text-dk-muted">
                    Đường dẫn dự kiến: <code className="font-mono text-[#E85A1B] dark:text-orange-400">{slugPreview}.founderai.biz</code>
                  </p>
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-bold text-[#2C2825] dark:text-dk-text">
                    Chọn bảng màu phù hợp ngành của bạn
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {MANUAL_INDUSTRY_PALETTES.map((pal) => {
                      const active = industryKey === pal.key;
                      return (
                        <button
                          key={pal.key}
                          type="button"
                          onClick={() => setIndustryKey(pal.key)}
                          className={`rounded-2xl border p-3 text-left transition-all ${
                            active
                              ? 'border-[#E85A1B] bg-[#FFF4EE] dark:bg-orange-950/40'
                              : 'border-[#ECE6DC] dark:border-dk-border bg-[#FBF8F3]/60 dark:bg-dk-raised hover:border-[#D5C9BA]'
                          }`}
                        >
                          <div className="flex items-center gap-1 mb-2">
                            {[pal.bg, pal.accent, pal.ink].map((hex) => (
                              <span
                                key={hex}
                                className="w-4 h-4 rounded-full border border-black/10"
                                style={{ backgroundColor: hex }}
                              />
                            ))}
                          </div>
                          <p className="text-xs font-semibold text-[#2C2825] dark:text-dk-text leading-tight">
                            {pal.label}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {manualStep === 2 && (
              <div className="space-y-5">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#E85A1B] dark:text-orange-400">
                    Bước 2 / 3
                  </p>
                  <h2 className="font-editorial text-xl sm:text-2xl font-semibold text-[#2C2825] dark:text-dk-text mt-1">
                    Chọn bố cục khởi đầu
                  </h2>
                  <p className="text-xs text-[#6B645C] dark:text-dk-text2 mt-1">
                    Bạn vẫn có thể thêm, xoá hoặc sắp xếp lại mọi khối sau khi mở trình chỉnh sửa.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {MANUAL_STARTER_LAYOUTS.map((layout) => {
                    const active = layoutId === layout.id;
                    return (
                      <button
                        key={layout.id}
                        type="button"
                        onClick={() => handleSelectLayout(layout)}
                        className={`rounded-2xl border p-4 text-left transition-all space-y-1.5 ${
                          active
                            ? 'border-[#E85A1B] bg-[#FFF4EE] dark:bg-orange-950/40'
                            : 'border-[#ECE6DC] dark:border-dk-border bg-[#FBF8F3]/60 dark:bg-dk-raised hover:border-[#D5C9BA]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-bold text-[#2C2825] dark:text-dk-text">
                            {layout.name}
                          </span>
                          {active && (
                            <span className="w-5 h-5 rounded-full bg-[#E85A1B] text-white flex items-center justify-center shrink-0">
                              <HiOutlineCheck className="w-3.5 h-3.5" />
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#6B645C] dark:text-dk-text2 leading-relaxed">
                          {layout.desc}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {manualStep === 3 && (
              <div className="space-y-5">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#E85A1B] dark:text-orange-400">
                    Bước 3 / 3
                  </p>
                  <h2 className="font-editorial text-xl sm:text-2xl font-semibold text-[#2C2825] dark:text-dk-text mt-1">
                    Chọn các trang con đi kèm
                  </h2>
                  <p className="text-xs text-[#6B645C] dark:text-dk-text2 mt-1">
                    Các trang con sẽ được tự động gắn sẵn vào thanh menu đầu trang.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {MANUAL_SUBPAGE_OPTIONS.map((opt) => {
                    const checked = subpagePaths.includes(opt.path);
                    return (
                      <button
                        key={opt.path}
                        type="button"
                        onClick={() => toggleSubpage(opt.path)}
                        className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left transition-colors ${
                          checked
                            ? 'border-[#E85A1B] bg-[#FFF4EE] dark:bg-orange-950/40'
                            : 'border-[#ECE6DC] dark:border-dk-border bg-[#FBF8F3]/60 dark:bg-dk-raised hover:border-[#D5C9BA]'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[#2C2825] dark:text-dk-text">{opt.title}</p>
                          <p className="text-[11px] font-mono text-[#7D756D] dark:text-dk-muted">/{opt.path}</p>
                        </div>
                        <span
                          className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                            checked
                              ? 'bg-[#E85A1B] border-[#E85A1B] text-white'
                              : 'border-[#D5C9BA] dark:border-dk-border-strong bg-white dark:bg-dk-surface'
                          }`}
                        >
                          {checked && <HiOutlineCheck className="w-3.5 h-3.5" />}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Hộp tóm tắt trước khi mở Studio */}
                <div className="rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-inset p-4 text-xs space-y-1.5">
                  <p className="font-bold text-[#2C2825] dark:text-dk-text">Tóm tắt Website sắp tạo:</p>
                  <p className="text-[#57514A] dark:text-dk-text2">
                    • Tên trang: <strong>{brandName.trim() || 'Website mới của tôi'}</strong>
                  </p>
                  <p className="text-[#57514A] dark:text-dk-text2">
                    • Phong cách: <strong>{selectedPalette.label}</strong> · Bố cục: <strong>{selectedLayout.name}</strong>
                  </p>
                  <p className="text-[#57514A] dark:text-dk-text2">
                    • Số trang: <strong>Trang chủ + {subpagePaths.length} trang con</strong>
                  </p>
                </div>
              </div>
            )}

            {/* Thanh nút điều hướng bước */}
            <div className="flex items-center justify-between gap-3 pt-4 border-t border-[#F0EAE0] dark:border-dk-border">
              <button
                type="button"
                onClick={() => (manualStep > 1 ? setManualStep((s) => s - 1) : setMode(null))}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#ECE6DC] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-raised hover:border-[#D5C9BA] px-4 py-2 text-xs font-semibold text-[#57514A] dark:text-dk-text2 transition-colors"
              >
                <HiOutlineChevronLeft className="w-4 h-4" />
                <span>{manualStep > 1 ? 'Bước trước' : 'Đổi cách tạo'}</span>
              </button>

              {manualStep < 3 ? (
                <button
                  type="button"
                  onClick={() => setManualStep((s) => s + 1)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] px-5 py-2.5 text-xs font-semibold text-white transition-colors"
                >
                  <span>Tiếp tục</span>
                  <HiOutlineArrowRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleManualFinish}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] px-5 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-sm transition-colors"
                >
                  <span>Tạo trang &amp; vào chỉnh sửa</span>
                  <HiOutlineArrowRight className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Lối đi 2: Tạo bằng AI (chỉ 1 ô Prompt duy nhất)
  return (
    <div className="min-h-full bg-[#FBF8F3] dark:bg-dk-inset overflow-auto px-4 py-6 sm:py-10">
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setMode(null)}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface hover:border-[#D5C9BA] px-3.5 py-1.5 text-xs font-semibold text-[#57514A] dark:text-dk-text2 hover:text-[#2C2825] dark:hover:text-dk-text transition-colors"
          >
            <HiOutlineChevronLeft className="w-4 h-4" />
            <span>Đổi cách tạo</span>
          </button>

          <button
            type="button"
            disabled={loadingBiz}
            onClick={handleLoadBusiness}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface hover:border-[#E85A1B] px-3.5 py-1.5 text-xs font-semibold text-[#2C2825] dark:text-dk-text transition-colors disabled:opacity-60"
          >
            <HiOutlineOfficeBuilding className="w-3.5 h-3.5 text-[#E85A1B]" />
            <span>{loadingBiz ? 'Đang tải...' : 'Điền từ Hồ sơ doanh nghiệp'}</span>
          </button>
        </div>

        <form
          onSubmit={handleAiSubmit}
          className="rounded-3xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface p-6 sm:p-7 shadow-[0_8px_28px_-16px_rgba(44,40,37,0.12)] space-y-5"
        >
          <div className="space-y-1.5">
            <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#2C2825] dark:text-dk-text tracking-tight">
              Mô tả Website bạn muốn tạo
            </h1>
            <p className="text-xs sm:text-sm text-[#6B645C] dark:text-dk-text2 leading-relaxed">
              Chỉ cần viết 1–2 câu tự nhiên về sản phẩm, dịch vụ, ưu đãi hoặc tên thương hiệu — Trợ lý AI sẽ tự động dựng trọn bộ và hiển thị từng bước đang làm.
            </p>
          </div>

          <textarea
            rows={5}
            value={brief}
            onChange={(e) => setBrief(e.target.value)}
            placeholder="VD: An Tâm Spa tại Quận 1 chuyên trị mụn chuẩn y khoa, gói trải nghiệm giảm còn 990k tuần này, muốn có trang bảng giá và biểu mẫu đặt lịch..."
            className="w-full rounded-2xl border border-[#E5DDD0] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-inset p-4 text-sm text-[#2C2825] dark:text-dk-text placeholder:text-[#8A8177] dark:placeholder:text-dk-muted focus:border-[#E85A1B] focus:bg-white dark:focus:bg-dk-surface focus:outline-none resize-none leading-relaxed"
          />

          <div className="space-y-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#8A8177] dark:text-dk-muted">
              Hoặc bấm chọn ví dụ mẫu
            </p>
            <div className="flex flex-wrap gap-2">
              {AI_EXAMPLES.map((ex) => (
                <button
                  key={ex.label}
                  type="button"
                  onClick={() => setBrief(ex.text)}
                  className="rounded-full border border-[#ECE6DC] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-raised hover:border-[#E85A1B] hover:text-[#E85A1B] px-3 py-1 text-xs font-medium text-[#57514A] dark:text-dk-text2 transition-colors"
                >
                  {ex.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-end pt-2">
            <button
              type="submit"
              disabled={!brief.trim() || generating}
              className="inline-flex items-center gap-2 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] px-6 py-3 text-sm font-semibold text-white shadow-sm disabled:opacity-50 transition-colors"
            >
              <span>Bắt đầu tạo bằng AI</span>
              <HiOutlineArrowRight className="w-4 h-4" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
