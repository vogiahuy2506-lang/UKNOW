import { useEffect, useRef, useState } from 'react';
import {
  HiOutlineArrowRight,
  HiOutlineCalendar,
  HiOutlineCash,
  HiOutlineChatAlt2,
  HiOutlineCheck,
  HiOutlineChevronLeft,
  HiOutlineClipboardList,
  HiOutlineDocument,
  HiOutlinePlus,
} from 'react-icons/hi';
import { useI18n } from '../../../i18n';
import CreationModeChooser from '../../../components/common/CreationModeChooser';
import AiProgressChecklist from '../../../components/common/AiProgressChecklist';
import { aiDraftForm } from '../services/formAdminApi.service';
import { getAiDraftErrorMessage } from '../utils/aiDraftError.util';

const MAX_AI_DESCRIPTION_LENGTH = 1000;

const FORM_AI_EXAMPLES = [
  {
    label: 'Đặt lịch Spa',
    text: 'Biểu mẫu đặt lịch Spa gồm: Họ tên, SĐT, Dịch vụ muốn làm (Chăm sóc da / Gội đầu dưỡng sinh / Massage), Khung giờ mong muốn và Ghi chú dị ứng nếu có.',
  },
  {
    label: 'Đăng ký tư vấn',
    text: 'Biểu mẫu đăng ký tư vấn dịch vụ gồm: Họ tên, Số điện thoại/Zalo, Email, Nhu cầu quan tâm và Thời gian thuận tiện để gọi lại.',
  },
  {
    label: 'Đặt hàng / Cọc VietQR',
    text: 'Biểu mẫu đặt mua gói sản phẩm gồm: Họ tên, SĐT, Địa chỉ nhận hàng, Chọn gói sản phẩm, Số lượng và Ghi chú giao hàng.',
  },
  {
    label: 'Khảo sát hài lòng',
    text: 'Biểu mẫu khảo sát khách hàng sau khi sử dụng dịch vụ gồm: Họ tên, Đánh giá mức độ hài lòng (1-5 sao), Điểm ấn tượng nhất và Góp ý cải thiện.',
  },
];

const FORM_AI_STEPS = [
  {
    title: 'Đọc hiểu yêu cầu thu thập thông tin',
    detail: 'Xác định mục tiêu biểu mẫu và nhóm khách hàng sẽ điền.',
  },
  {
    title: 'Thiết kế danh sách câu hỏi & kiểu nhập',
    detail: 'Tạo từng trường nhập liệu, lựa chọn và quy tắc kiểm tra hợp lệ.',
  },
  {
    title: 'Áp dụng giao diện & lời cảm ơn',
    detail: 'Hoàn thiện tiêu đề, nút gửi và thông báo phản hồi sau khi khách gửi.',
  },
  {
    title: 'Đưa vào trình chỉnh sửa',
    detail: 'Mở Form Studio để bạn xem trước, tuỳ chỉnh và chia sẻ link.',
  },
];

const MANUAL_FORM_TYPES = [
  {
    id: 'consult',
    label: 'Đăng ký tư vấn',
    desc: 'Thu thông tin khách hàng tiềm năng để gọi lại / nhắn Zalo.',
    icon: HiOutlineChatAlt2,
    defaultTitle: 'Đăng ký nhận tư vấn miễn phí',
    defaultDesc: 'Để lại thông tin để đội ngũ của chúng tôi liên hệ hỗ trợ nhanh nhất.',
    defaultFields: ['name', 'phone', 'service', 'note'],
    submitText: 'Gửi đăng ký tư vấn',
    booking: false,
    payment: false,
  },
  {
    id: 'booking',
    label: 'Đặt lịch hẹn',
    desc: 'Cho khách tự chọn ngày giờ rảnh — không lo trùng lịch.',
    icon: HiOutlineCalendar,
    defaultTitle: 'Đặt lịch hẹn trực tuyến',
    defaultDesc: 'Chọn khung giờ phù hợp để chúng tôi chuẩn bị tiếp đón bạn chu đáo.',
    defaultFields: ['name', 'phone', 'service', 'note'],
    submitText: 'Xác nhận đặt lịch',
    booking: true,
    payment: false,
  },
  {
    id: 'payment',
    label: 'Thu tiền / đặt cọc',
    desc: 'Thu thông tin đặt mua và hiện mã VietQR chuyển khoản ngay.',
    icon: HiOutlineCash,
    ownerOnly: true,
    defaultTitle: 'Đặt hàng nhanh',
    defaultDesc: 'Điền thông tin nhận hàng và thanh toán thuận tiện qua VietQR.',
    defaultFields: ['name', 'phone', 'address', 'note'],
    submitText: 'Xác nhận đặt hàng',
    booking: false,
    payment: true,
  },
  {
    id: 'survey',
    label: 'Khảo sát / Đánh giá',
    desc: 'Lấy ý kiến phản hồi của khách hàng sau khi mua hoặc trải nghiệm.',
    icon: HiOutlineClipboardList,
    defaultTitle: 'Khảo sát trải nghiệm khách hàng',
    defaultDesc: 'Ý kiến của bạn giúp chúng tôi phục vụ ngày càng tốt hơn.',
    defaultFields: ['name', 'rating', 'note'],
    submitText: 'Gửi đánh giá',
    booking: false,
    payment: false,
  },
  {
    id: 'blank',
    label: 'Biểu mẫu trống',
    desc: 'Tự chọn câu hỏi từ đầu theo đúng nhu cầu riêng của bạn.',
    icon: HiOutlineDocument,
    defaultTitle: 'Biểu mẫu mới',
    defaultDesc: '',
    defaultFields: ['name', 'phone'],
    submitText: 'Gửi thông tin',
    booking: false,
    payment: false,
  },
];

const COMMON_MANUAL_FIELDS = [
  { id: 'name', label: 'Họ và tên', type: 'short_text', role: 'name', required: true, placeholder: 'Nguyễn Văn A' },
  { id: 'phone', label: 'Số điện thoại / Zalo', type: 'phone', role: 'phone', required: true, placeholder: '09xx xxx xxx' },
  { id: 'email', label: 'Email', type: 'email', role: 'email', required: false, placeholder: 'ban@example.com' },
  { id: 'service', label: 'Sản phẩm / Dịch vụ quan tâm', type: 'dropdown', role: '', required: false, options: ['Tư vấn gói cơ bản', 'Tư vấn gói nâng cao', 'Khác'] },
  { id: 'address', label: 'Địa chỉ nhận hàng / Khu vực', type: 'short_text', role: '', required: false, placeholder: 'Số nhà, đường, quận/huyện...' },
  { id: 'rating', label: 'Mức độ hài lòng', type: 'radio', role: '', required: true, options: ['Rất hài lòng', 'Hài lòng', 'Bình thường', 'Cần cải thiện'] },
  { id: 'note', label: 'Ghi chú / Yêu cầu thêm', type: 'long_text', role: '', required: false, placeholder: 'Nhập thêm yêu cầu của bạn...' },
];

const FORM_THEME_PRESETS = [
  { id: 'editorial', label: 'Cam ấm Editorial', primaryColor: '#E85A1B', backgroundColor: '#FBF8F3' },
  { id: 'trust', label: 'Xanh tin cậy', primaryColor: '#2563EB', backgroundColor: '#F8FAFC' },
  { id: 'nature', label: 'Xanh lá dịu', primaryColor: '#059669', backgroundColor: '#F2FBF7' },
  { id: 'minimal', label: 'Tối giản ấm', primaryColor: '#2C2825', backgroundColor: '#FAF8F5' },
  { id: 'spa', label: 'Hồng Spa', primaryColor: '#BE185D', backgroundColor: '#FFF5F8' },
];

const MANUAL_STEPS = [
  { id: 1, label: 'Loại & Tiêu đề' },
  { id: 2, label: 'Chọn câu hỏi' },
  { id: 3, label: 'Giao diện & Tạo' },
];

/**
 * Quy trình tạo Biểu mẫu mới (/forms/new):
 *  - Màn hình đầu: Chọn 1 trong 2 lối đi độc lập (Thủ công 3 bước vs AI 1 Prompt + Live Checklist)
 *  - Thủ công: Stepper 3 bước rõ ràng (Loại & Tên → Câu hỏi → Giao diện & Cài đặt) → đổ thẳng vào FormEditorPage
 *  - AI: 1 ô nhập yêu cầu duy nhất → Live Checklist 4 bước đang làm gì
 */
export default function FormTemplatePicker({
  onSelect,
  onAiDraft,
  onBack,
  isEmployee = false,
  initialPrompt = '',
}) {
  const { t, locale } = useI18n();

  // Nếu có initialPrompt từ nơi khác truyền sang → mở thẳng màn hình AI
  const [mode, setMode] = useState(initialPrompt ? 'ai' : null); // null | 'manual' | 'ai'
  const [manualStep, setManualStep] = useState(1);

  // State Thủ công 3 bước
  const [formTypeId, setFormTypeId] = useState('consult');
  const [manualTitle, setManualTitle] = useState('Đăng ký nhận tư vấn miễn phí');
  const [manualDesc, setManualDesc] = useState('Để lại thông tin để đội ngũ của chúng tôi liên hệ hỗ trợ nhanh nhất.');
  const [selectedFields, setSelectedFields] = useState(() =>
    COMMON_MANUAL_FIELDS.filter((f) => ['name', 'phone', 'service', 'note'].includes(f.id))
  );
  const [customQuestion, setCustomQuestion] = useState('');
  const [themeId, setThemeId] = useState('editorial');
  const [enableBooking, setEnableBooking] = useState(false);
  const [enablePayment, setEnablePayment] = useState(false);
  const [submitText, setSubmitText] = useState('Gửi đăng ký tư vấn');
  const [successMsg, setSuccessMsg] = useState('Cảm ơn bạn đã gửi thông tin! Chúng tôi sẽ liên hệ lại sớm nhất.');

  // State AI 1 Prompt + Live Checklist
  const [description, setDescription] = useState(initialPrompt || '');
  const [submittedPrompt, setSubmittedPrompt] = useState('');
  const [isDrafting, setIsDrafting] = useState(false);
  const [aiStep, setAiStep] = useState(0);
  const [error, setError] = useState('');

  const inFlightRef = useRef(false);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const visibleFormTypes = MANUAL_FORM_TYPES.filter((ft) => !(ft.ownerOnly && isEmployee));

  const handleSelectManualType = (ft) => {
    setFormTypeId(ft.id);
    setManualTitle(ft.defaultTitle);
    setManualDesc(ft.defaultDesc);
    setSelectedFields(COMMON_MANUAL_FIELDS.filter((f) => ft.defaultFields.includes(f.id)));
    setSubmitText(ft.submitText);
    setEnableBooking(Boolean(ft.booking));
    setEnablePayment(Boolean(ft.payment) && !isEmployee);
  };

  const toggleCommonField = (field) => {
    setSelectedFields((prev) =>
      prev.some((f) => f.id === field.id)
        ? prev.filter((f) => f.id !== field.id)
        : [...prev, { ...field }]
    );
  };

  const toggleFieldRequired = (fieldId) => {
    setSelectedFields((prev) =>
      prev.map((f) => (f.id === fieldId ? { ...f, required: !f.required } : f))
    );
  };

  const handleAddCustomField = () => {
    const label = customQuestion.trim();
    if (!label) return;
    setSelectedFields((prev) => [
      ...prev,
      {
        id: `custom_${Date.now()}`,
        label,
        type: 'short_text',
        role: '',
        required: false,
        placeholder: 'Nhập câu trả lời...',
      },
    ]);
    setCustomQuestion('');
  };

  const handleManualFinish = () => {
    const chosenTheme = FORM_THEME_PRESETS.find((th) => th.id === themeId) || FORM_THEME_PRESETS[0];
    const finalFields =
      selectedFields.length > 0
        ? selectedFields
        : [COMMON_MANUAL_FIELDS[0], COMMON_MANUAL_FIELDS[1]];

    if (onAiDraft) {
      onAiDraft({
        title: manualTitle.trim() || 'Biểu mẫu mới',
        description: manualDesc.trim(),
        fields: finalFields.map((f) => ({
          label: f.label,
          type: f.type,
          role: f.role || '',
          required: Boolean(f.required),
          placeholder: f.placeholder || '',
          options: Array.isArray(f.options) ? f.options : [],
        })),
        theme: {
          primaryColor: chosenTheme.primaryColor,
          backgroundColor: chosenTheme.backgroundColor,
        },
        settings: {
          submitButtonText: submitText.trim() || 'Gửi thông tin',
          successMessage: successMsg.trim() || 'Cảm ơn bạn đã gửi thông tin!',
        },
        bookingConfig: enableBooking ? { enabled: true } : null,
        needsAttention: [
          ...(enableBooking ? ['booking'] : []),
          ...(enablePayment && !isEmployee ? ['payment'] : []),
        ],
      });
    } else {
      onSelect?.(formTypeId);
    }
  };

  const handleDraftWithAi = async (e) => {
    e?.preventDefault?.();
    if (inFlightRef.current || !onAiDraft) return;
    const trimmed = description.trim();
    if (!trimmed) {
      setError(t('forms.editorPage.ai.picker.descriptionRequired') || 'Vui lòng mô tả ngắn gọn biểu mẫu bạn cần.');
      return;
    }
    if (trimmed.length > MAX_AI_DESCRIPTION_LENGTH) {
      setError(t('forms.editorPage.ai.picker.descriptionTooLong', { max: MAX_AI_DESCRIPTION_LENGTH }));
      return;
    }

    setError('');
    setSubmittedPrompt(trimmed);
    setAiStep(0);
    inFlightRef.current = true;
    setIsDrafting(true);

    const timers = [
      setTimeout(() => mountedRef.current && setAiStep(1), 1200),
      setTimeout(() => mountedRef.current && setAiStep(2), 2800),
      setTimeout(() => mountedRef.current && setAiStep(3), 5000),
    ];

    try {
      const draft = await aiDraftForm({
        mode: 'create',
        description: trimmed,
        locale: locale === 'en' ? 'en' : 'vi',
      });
      if (!mountedRef.current) return;
      if (!draft || !Array.isArray(draft.fields) || draft.fields.length === 0) {
        setError(t('forms.editorPage.ai.picker.emptyResult') || 'AI chưa tạo được câu hỏi nào. Bạn hãy thử mô tả rõ hơn nhé.');
        return;
      }
      onAiDraft(draft);
    } catch (err) {
      if (mountedRef.current) {
        setError(getAiDraftErrorMessage(err, t, t('forms.editorPage.ai.picker.failed')));
      }
    } finally {
      timers.forEach(clearTimeout);
      inFlightRef.current = false;
      if (mountedRef.current) setIsDrafting(false);
    }
  };

  // Màn hình 0: Chọn chế độ
  if (!mode && !isDrafting) {
    return (
      <div data-testid="form-template-picker" className="min-h-full bg-[#FBF8F3] dark:bg-dk-inset overflow-auto">
        <CreationModeChooser
          title="Tạo Biểu mẫu mới"
          subtitle="Chọn tự tạo từng bước theo ý muốn hoặc nhập 1 câu mô tả để Trợ lý AI dựng sẵn danh sách câu hỏi."
          manualTitle="Tạo thủ công từng bước"
          manualDesc="Tự chọn loại biểu mẫu, tích chọn câu hỏi cần thu thập và chọn màu sắc qua 3 bước rõ ràng."
          manualBullets={[
            '3 bước trực quan: Loại biểu mẫu → Câu hỏi → Giao diện',
            'Hỗ trợ đặt lịch hẹn & thu tiền VietQR',
            'Miễn phí hoàn toàn, không tốn lượt AI',
          ]}
          aiTitle="Tạo nhanh bằng AI"
          aiDesc="Chỉ cần nhập 1 câu mô tả thông tin muốn thu từ khách. AI tự thiết kế câu hỏi và giao diện."
          aiBullets={[
            'Chỉ nhập 1 prompt tiếng Việt tự nhiên',
            'Hiển thị danh sách từng bước AI đang thực hiện',
            'Xem lại & chỉnh sửa từng câu hỏi trước khi chia sẻ',
          ]}
          onChooseManual={() => {
            setMode('manual');
            setManualStep(1);
          }}
          onChooseAi={() => setMode('ai')}
          onBack={onBack}
          backLabel="Quay về danh sách Biểu mẫu"
        />
        {onSelect && (
          <div className="max-w-4xl mx-auto px-4 pb-10 space-y-2 text-center">
            <div className="flex flex-wrap items-center justify-center gap-2">
              <span className="text-xs text-[#7D756D] dark:text-dk-muted mr-1">Hoặc mở nhanh mẫu:</span>
              {MANUAL_FORM_TYPES.map((ft) => {
                const lockedForEmployee = Boolean(ft.ownerOnly && isEmployee);
                return (
                  <button
                    key={ft.id}
                    type="button"
                    disabled={lockedForEmployee}
                    data-testid={`form-template-${ft.id}`}
                    onClick={() => onSelect(ft.id)}
                    title={lockedForEmployee ? 'Chỉ chủ tài khoản đổi được thông tin nhận tiền' : undefined}
                    className="rounded-full border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface hover:border-[#E85A1B] hover:text-[#E85A1B] dark:hover:text-orange-400 px-3 py-1 text-xs font-medium text-[#57514A] dark:text-dk-text2 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                  >
                    {ft.label}
                  </button>
                );
              })}
            </div>
            {isEmployee && (
              <p className="text-[11px] text-[#8A8177] dark:text-dk-muted">
                Chỉ chủ tài khoản đổi được thông tin nhận tiền.
              </p>
            )}
          </div>
        )}
      </div>
    );
  }

  // Màn hình AI đang chạy hoặc gặp lỗi → Live Checklist 4 bước
  if (isDrafting || (mode === 'ai' && error)) {
    return (
      <div className="min-h-full bg-[#FBF8F3] dark:bg-dk-inset flex flex-col items-center justify-center px-4 py-10 overflow-auto">
        <AiProgressChecklist
          title="Trợ lý AI đang dựng Biểu mẫu cho bạn"
          promptPreview={submittedPrompt || description}
          steps={FORM_AI_STEPS}
          activeStep={aiStep}
          errorMessage={error}
          onRetry={() => handleDraftWithAi()}
          onSwitchManual={() => {
            setError('');
            if (description.trim()) {
              setManualTitle(description.trim().slice(0, 80));
            }
            setMode('manual');
            setManualStep(1);
          }}
        />
      </div>
    );
  }

  // Lối đi 1: Tạo thủ công từng bước (3-Step Wizard)
  if (mode === 'manual') {
    const chosenTheme = FORM_THEME_PRESETS.find((th) => th.id === themeId) || FORM_THEME_PRESETS[0];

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
                    Chọn mục đích &amp; đặt tên biểu mẫu
                  </h2>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {visibleFormTypes.map((ft) => {
                    const Icon = ft.icon;
                    const active = formTypeId === ft.id;
                    return (
                      <button
                        key={ft.id}
                        type="button"
                        onClick={() => handleSelectManualType(ft)}
                        className={`rounded-2xl border p-3.5 text-left transition-all space-y-1.5 ${
                          active
                            ? 'border-[#E85A1B] bg-[#FFF4EE] dark:bg-orange-950/40'
                            : 'border-[#ECE6DC] dark:border-dk-border bg-[#FBF8F3]/60 dark:bg-dk-raised hover:border-[#D5C9BA]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <Icon className={`w-4 h-4 ${active ? 'text-[#E85A1B] dark:text-orange-400' : 'text-[#7D756D] dark:text-dk-text2'}`} />
                          {active && (
                            <span className="w-4 h-4 rounded-full bg-[#E85A1B] text-white flex items-center justify-center">
                              <HiOutlineCheck className="w-3 h-3" />
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-bold text-[#2C2825] dark:text-dk-text">{ft.label}</p>
                        <p className="text-[11px] text-[#6B645C] dark:text-dk-text2 leading-snug">{ft.desc}</p>
                      </button>
                    );
                  })}
                </div>

                <div className="space-y-3 pt-2 border-t border-[#F0EAE0] dark:border-dk-border">
                  <div className="space-y-1">
                    <label className="block text-xs font-bold text-[#2C2825] dark:text-dk-text">
                      Tên biểu mẫu (khách sẽ nhìn thấy)
                    </label>
                    <input
                      type="text"
                      value={manualTitle}
                      onChange={(e) => setManualTitle(e.target.value)}
                      placeholder="VD: Đăng ký nhận tư vấn liệu trình trị mụn"
                      className="w-full rounded-2xl border border-[#E5DDD0] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-inset px-4 py-2.5 text-sm text-[#2C2825] dark:text-dk-text focus:border-[#E85A1B] focus:bg-white dark:focus:bg-dk-surface focus:outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-bold text-[#2C2825] dark:text-dk-text">
                      Mô tả ngắn (tuỳ chọn)
                    </label>
                    <input
                      type="text"
                      value={manualDesc}
                      onChange={(e) => setManualDesc(e.target.value)}
                      placeholder="VD: Điền thông tin bên dưới, nhân viên sẽ gọi xác nhận trong 15 phút."
                      className="w-full rounded-2xl border border-[#E5DDD0] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-inset px-4 py-2.5 text-xs sm:text-sm text-[#2C2825] dark:text-dk-text focus:border-[#E85A1B] focus:bg-white dark:focus:bg-dk-surface focus:outline-none"
                    />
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
                    Chọn các câu hỏi cần thu thập ({selectedFields.length})
                  </h2>
                  <p className="text-xs text-[#6B645C] dark:text-dk-text2 mt-1">
                    Tích chọn thông tin bạn muốn khách điền, hoặc thêm câu hỏi riêng của bạn bên dưới.
                  </p>
                </div>

                {/* Danh sách trường phổ biến */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {COMMON_MANUAL_FIELDS.map((field) => {
                    const existing = selectedFields.find((f) => f.id === field.id);
                    const checked = Boolean(existing);
                    return (
                      <div
                        key={field.id}
                        className={`flex items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 transition-colors ${
                          checked
                            ? 'border-[#E85A1B] bg-[#FFF4EE] dark:bg-orange-950/30'
                            : 'border-[#ECE6DC] dark:border-dk-border bg-[#FBF8F3]/60 dark:bg-dk-raised'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => toggleCommonField(field)}
                          className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                        >
                          <span
                            className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                              checked
                                ? 'bg-[#E85A1B] border-[#E85A1B] text-white'
                                : 'border-[#D5C9BA] dark:border-dk-border-strong bg-white dark:bg-dk-surface'
                            }`}
                          >
                            {checked && <HiOutlineCheck className="w-3 h-3" />}
                          </span>
                          <span className="text-xs font-semibold text-[#2C2825] dark:text-dk-text truncate">
                            {field.label}
                          </span>
                        </button>
                        {checked && (
                          <button
                            type="button"
                            onClick={() => toggleFieldRequired(field.id)}
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold shrink-0 transition-colors ${
                              existing.required
                                ? 'bg-[#E85A1B] text-white'
                                : 'bg-white dark:bg-dk-surface border border-[#E5DDD0] dark:border-dk-border text-[#7D756D] dark:text-dk-text2'
                            }`}
                          >
                            {existing.required ? 'Bắt buộc *' : 'Tuỳ chọn'}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Câu hỏi tuỳ chỉnh đã thêm */}
                {selectedFields.some((f) => String(f.id).startsWith('custom_')) && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-bold text-[#7D756D] dark:text-dk-muted">Câu hỏi tự thêm:</p>
                    <div className="flex flex-wrap gap-2">
                      {selectedFields
                        .filter((f) => String(f.id).startsWith('custom_'))
                        .map((f) => (
                          <span
                            key={f.id}
                            className="inline-flex items-center gap-1.5 rounded-full border border-[#F5CBB6] dark:border-orange-800/60 bg-[#FFF4EE] dark:bg-orange-950/40 px-3 py-1 text-xs font-semibold text-[#B84312] dark:text-orange-300"
                          >
                            <span>{f.label}</span>
                            <button
                              type="button"
                              onClick={() => setSelectedFields((prev) => prev.filter((item) => item.id !== f.id))}
                              className="hover:text-rose-600"
                              aria-label="Xoá câu hỏi"
                            >
                              ×
                            </button>
                          </span>
                        ))}
                    </div>
                  </div>
                )}

                {/* Ô thêm câu hỏi tuỳ chỉnh */}
                <div className="flex items-center gap-2 pt-2 border-t border-[#F0EAE0] dark:border-dk-border">
                  <input
                    type="text"
                    value={customQuestion}
                    onChange={(e) => setCustomQuestion(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddCustomField();
                      }
                    }}
                    placeholder="Thêm câu hỏi riêng (VD: Bạn biết đến chúng tôi từ đâu?)..."
                    className="flex-1 min-w-0 rounded-full border border-[#E5DDD0] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-inset px-4 py-2 text-xs text-[#2C2825] dark:text-dk-text focus:border-[#E85A1B] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomField}
                    disabled={!customQuestion.trim()}
                    className="inline-flex items-center gap-1 rounded-full border border-[#F5CBB6] dark:border-orange-800/60 bg-[#FFF4EE] dark:bg-orange-950/40 hover:bg-[#FFE6D9] dark:hover:bg-orange-950/70 px-3.5 py-2 text-xs font-semibold text-[#B84312] dark:text-orange-300 disabled:opacity-50 shrink-0"
                  >
                    <HiOutlinePlus className="w-3.5 h-3.5" />
                    <span>Thêm câu</span>
                  </button>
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
                    Chọn tông màu &amp; cài đặt sau khi gửi
                  </h2>
                </div>

                {/* Chọn tông màu */}
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-[#2C2825] dark:text-dk-text">
                    Tông màu biểu mẫu
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {FORM_THEME_PRESETS.map((preset) => {
                      const active = themeId === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => setThemeId(preset.id)}
                          className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-all ${
                            active
                              ? 'border-[#E85A1B] bg-[#FFF4EE] dark:bg-orange-950/40 text-[#B84312] dark:text-orange-300'
                              : 'border-[#ECE6DC] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-raised text-[#57514A] dark:text-dk-text2'
                          }`}
                        >
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-black/10"
                            style={{ backgroundColor: preset.primaryColor }}
                          />
                          <span>{preset.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Bật/tắt tính năng nâng cao */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="flex items-center justify-between gap-3 rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-[#FBF8F3]/70 dark:bg-dk-raised px-4 py-3 cursor-pointer">
                    <div>
                      <p className="text-xs font-bold text-[#2C2825] dark:text-dk-text">Cho khách chọn lịch hẹn</p>
                      <p className="text-[11px] text-[#7D756D] dark:text-dk-text2">Hiển thị khung giờ rảnh để khách đặt</p>
                    </div>
                    <input
                      type="checkbox"
                      checked={enableBooking}
                      onChange={(e) => setEnableBooking(e.target.checked)}
                      className="h-4 w-4 rounded text-[#E85A1B] focus:ring-[#E85A1B]"
                    />
                  </label>
                  {!isEmployee && (
                    <label className="flex items-center justify-between gap-3 rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-[#FBF8F3]/70 dark:bg-dk-raised px-4 py-3 cursor-pointer">
                      <div>
                        <p className="text-xs font-bold text-[#2C2825] dark:text-dk-text">Thu tiền / Cọc VietQR</p>
                        <p className="text-[11px] text-[#7D756D] dark:text-dk-text2">Hiện mã QR chuyển khoản sau khi gửi</p>
                      </div>
                      <input
                        type="checkbox"
                        checked={enablePayment}
                        onChange={(e) => setEnablePayment(e.target.checked)}
                        className="h-4 w-4 rounded text-[#E85A1B] focus:ring-[#E85A1B]"
                      />
                    </label>
                  )}
                </div>

                {/* Nút gửi & Lời cảm ơn */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block text-xs font-bold text-[#2C2825] dark:text-dk-text">
                      Chữ trên nút gửi
                    </label>
                    <input
                      type="text"
                      value={submitText}
                      onChange={(e) => setSubmitText(e.target.value)}
                      className="w-full rounded-xl border border-[#E5DDD0] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-inset px-3 py-2 text-xs text-[#2C2825] dark:text-dk-text focus:border-[#E85A1B] focus:outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-bold text-[#2C2825] dark:text-dk-text">
                      Lời cảm ơn sau khi gửi
                    </label>
                    <input
                      type="text"
                      value={successMsg}
                      onChange={(e) => setSuccessMsg(e.target.value)}
                      className="w-full rounded-xl border border-[#E5DDD0] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-inset px-3 py-2 text-xs text-[#2C2825] dark:text-dk-text focus:border-[#E85A1B] focus:outline-none"
                    />
                  </div>
                </div>

                {/* Tóm tắt */}
                <div className="rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-inset p-4 text-xs space-y-1">
                  <p className="font-bold text-[#2C2825] dark:text-dk-text">Tóm tắt Biểu mẫu sắp tạo:</p>
                  <p className="text-[#57514A] dark:text-dk-text2">
                    • Tên: <strong>{manualTitle.trim() || 'Biểu mẫu mới'}</strong> · <strong>{selectedFields.length} câu hỏi</strong> · Màu: <strong>{chosenTheme.label}</strong>
                  </p>
                </div>
              </div>
            )}

            {/* Thanh điều hướng bước */}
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
                  <span>Tạo biểu mẫu &amp; mở trình sửa</span>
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
        <div>
          <button
            type="button"
            onClick={() => {
              setError('');
              setMode(null);
            }}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface hover:border-[#D5C9BA] px-3.5 py-1.5 text-xs font-semibold text-[#57514A] dark:text-dk-text2 hover:text-[#2C2825] dark:hover:text-dk-text transition-colors"
          >
            <HiOutlineChevronLeft className="w-4 h-4" />
            <span>Đổi cách tạo</span>
          </button>
        </div>

        <form
          onSubmit={handleDraftWithAi}
          className="rounded-3xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface p-6 sm:p-7 shadow-[0_8px_28px_-16px_rgba(44,40,37,0.12)] space-y-5"
        >
          <div className="space-y-1.5">
            <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#2C2825] dark:text-dk-text tracking-tight">
              Mô tả Biểu mẫu bạn muốn tạo
            </h1>
            <p className="text-xs sm:text-sm text-[#6B645C] dark:text-dk-text2 leading-relaxed">
              Chỉ cần viết 1–2 câu về thông tin bạn muốn thu từ khách — Trợ lý AI sẽ tự thiết kế câu hỏi, giao diện và hiển thị từng bước đang làm.
            </p>
          </div>

          <textarea
            data-testid="form-ai-description"
            rows={5}
            value={description}
            onChange={(e) => {
              setDescription(e.target.value);
              if (error) setError('');
            }}
            maxLength={MAX_AI_DESCRIPTION_LENGTH}
            placeholder="VD: Biểu mẫu đặt lịch khám nha khoa gồm Họ tên, SĐT, Dịch vụ (Cạo vôi / Tẩy trắng / Niềng răng), Ngày giờ mong muốn và Ghi chú..."
            className="w-full rounded-2xl border border-[#E5DDD0] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-inset p-4 text-sm text-[#2C2825] dark:text-dk-text placeholder:text-[#8A8177] dark:placeholder:text-dk-muted focus:border-[#E85A1B] focus:bg-white dark:focus:bg-dk-surface focus:outline-none resize-none leading-relaxed"
          />

          <div className="space-y-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#8A8177] dark:text-dk-muted">
              Hoặc bấm chọn ví dụ mẫu
            </p>
            <div className="flex flex-wrap gap-2">
              {FORM_AI_EXAMPLES.map((ex) => (
                <button
                  key={ex.label}
                  type="button"
                  onClick={() => setDescription(ex.text)}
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
              data-testid="form-ai-draft-submit"
              disabled={!description.trim() || isDrafting}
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
