import { useState, useEffect, useRef } from 'react';
import {
  HiOutlineX,
  HiOutlineSave,
  HiOutlineRefresh,
  HiOutlineAdjustments,
  HiOutlineChatAlt2,
  HiOutlineQuestionMarkCircle,
  HiOutlineShieldCheck,
  HiOutlinePlus,
  HiOutlineChevronDown,
  HiOutlineBookOpen,
} from 'react-icons/hi';
import toast from 'react-hot-toast';
import chatbotApi from '../../features/chatbot/services/chatbotApi.service';
import ChatbotReplyLimitsCard from '../../features/chatbot/components/ChatbotReplyLimitsCard';
import ChatbotActiveHoursCard from '../../features/chatbot/components/ChatbotActiveHoursCard';
import AiHandoffAutoResumeCard from '../../features/billing/AiHandoffAutoResumeCard';
import ImageUrlInput from '../../features/chatbot/components/AvatarUploader';
import KnowledgeTab from './KnowledgeTab';
import { getMyProfile } from '../../features/auth/services/authApi.service';
import {
  SectionCard,
  FieldRow,
  TextInput,
  Textarea,
  Toggle,
  AIConfig,
} from '../../features/chatbot/components/ChatbotSettingsComponents';
import { useI18n } from '../../i18n';

const ANCHOR_SECTIONS = [
  { id: 'basic',     labelKey: 'chatbot.studio.secBasic',  icon: HiOutlineChatAlt2 },
  { id: 'ai',        labelKey: 'chatbot.studio.secAi',      icon: HiOutlineAdjustments },
  { id: 'knowledge', labelKey: 'chatbot.studio.secKnowledge',          icon: HiOutlineBookOpen },
  { id: 'questions', labelKey: 'chatbot.studio.secQuestions',     icon: HiOutlineQuestionMarkCircle },
  { id: 'limits',    labelKey: 'chatbot.studio.secLimits',          icon: HiOutlineShieldCheck },
];

export default function ChatbotConfigModal({ open, chatbot, onClose, onUpdate, initialSection = null }) {
  const { t } = useI18n();
  const [activeAnchor, setActiveAnchor] = useState('basic');
  const [saving, setSaving] = useState(false);
  const [activeHoursError, setActiveHoursError] = useState('');
  const [hydrated, setHydrated] = useState(false);
  const [initialSnapshot, setInitialSnapshot] = useState(null);
  const [newQuestion, setNewQuestion] = useState('');
  const [profileData, setProfileData] = useState(null);
  const contentRef = useRef(null);

  const [form, setForm] = useState({
    name: '',
    description: '',
    avatar_url: '',
    system_instruction: '',
    ai_model: 'gemini-2.5-flash',
    temperature: 0.7,
    max_tokens: 2048,
    response_style: 'friendly',
    welcome_message: '',
    replies_enabled: true,
    allow_attachments: false,
    suggested_questions: [],
    reply_limit_config: null,
    active_hours: null,
  });

  useEffect(() => {
    if (!open || !chatbot?.id) return;
    (async () => {
      try {
        const response = await getMyProfile();
        setProfileData(response?.data || null);
      } catch {
        setProfileData(null);
      }
    })();
  }, [open, chatbot?.id]);

  useEffect(() => {
    if (!open || !chatbot?.id) return;
    // custom_chatbots co cot truc tiep suggested_questions TEXT[] (migration 040/041)
    // nen doc truc tiep tu chatbot.suggested_questions. Khong dung widget_settings
    // (vi widget_settings chi la JSON nested chua primary_color, ... khong co
    // suggested_questions -> truoc day luon fallback [] lam mat data user da luu).
    const loadedForm = {
      name: chatbot.name || '',
      description: chatbot.description || '',
      avatar_url: chatbot.avatar_url || chatbot.logo_url || '',
      system_instruction: chatbot.system_instruction || '',
      ai_model: chatbot.ai_model || 'gemini-2.5-flash',
      temperature: chatbot.temperature ?? 0.7,
      max_tokens: chatbot.max_tokens || 2048,
      response_style: chatbot.response_style || 'friendly',
      welcome_message: chatbot.welcome_message || chatbot.greeting_msg || '',
      // Công tắc trả lời của TỪNG chatbot (custom_chatbots.replies_enabled). KHÔNG dùng is_active = cờ xoá mềm.
      replies_enabled: chatbot.replies_enabled !== false,
      allow_attachments: chatbot.allow_attachments === true,
      suggested_questions: chatbot.suggested_questions || [],
      reply_limit_config: chatbot.reply_limit_config || null,
      active_hours: chatbot.active_hours || null,
    };
    setForm(loadedForm);
    setInitialSnapshot(loadedForm);
    setHydrated(true);
  }, [open, chatbot]);

  // Mở thẳng một mục (vd. nút "Thêm tài liệu" ở khung chat thử mở mục Kiến thức — S-06).
  useEffect(() => {
    if (!open || !initialSection) return undefined;
    setActiveAnchor(initialSection);
    const frame = requestAnimationFrame(() => {
      const el = document.getElementById(`config-anchor-${initialSection}`);
      if (el && contentRef.current) contentRef.current.scrollTo?.({ top: el.offsetTop - 16 });
    });
    return () => cancelAnimationFrame(frame);
  }, [open, initialSection]);

  if (!open || !chatbot) return null;

  const update = (patch) => setForm((prev) => ({ ...prev, ...patch }));

  const handleSave = async () => {
    // Bot lấy từ bản đệm offline (API danh sách lỗi) thiếu system_instruction: lưu sẽ ghi đè hướng dẫn thật bằng rỗng.
    if (chatbot._offlineCache) {
      toast.error(t('chatbot.studio.offlineCacheNoSave'));
      return;
    }
    if (!form.name.trim()) {
      toast.error(t('chatbot.studio.nameRequired'));
      return;
    }
    if (activeHoursError) {
      toast.error(activeHoursError);
      return;
    }
    setSaving(true);
    try {
      const updateData = {
        name: form.name,
        description: form.description,
        avatar_url: form.avatar_url || null,
        system_instruction: form.system_instruction,
        ai_model: form.ai_model,
        temperature: form.temperature,
        max_tokens: form.max_tokens,
        response_style: form.response_style,
        welcome_message: form.welcome_message,
        replies_enabled: form.replies_enabled !== false,
        allow_attachments: form.allow_attachments === true,
        widget_key: chatbot.widget_key || form.widget_key,
        suggested_questions: form.suggested_questions || [],
        reply_limit_config: form.reply_limit_config,
        active_hours: form.active_hours,
      };

      // Lưu chatbot thất bại thì báo lỗi và GIỮ modal mở. Bản trước (76aa2be4, thời chatbot còn lưu
      // localStorage) nuốt lỗi API, cập nhật UI bằng dữ liệu form rồi báo "Đã lưu cấu hình" — mọi lỗi
      // 400 (active_hours / reply_limit_config / response_style sai...) đều bị che, chủ shop tưởng đã lưu.
      let updatedBot;
      try {
        const res = await chatbotApi.updateChatbot(chatbot.id, updateData);
        if (!res?.success || !res?.data) {
          throw new Error(res?.message || t('chatbot.studio.saveFailed'));
        }
        updatedBot = { ...chatbot, ...res.data, suggested_questions: form.suggested_questions || [] };
      } catch (apiError) {
        toast.error(apiError?.response?.data?.message || apiError?.message || t('chatbot.studio.saveFailed'));
        return;
      }

      // Không còn ghi cài đặt AI sang dòng chatbot_settings theo kênh: các kênh đọc thẳng cấu hình
      // chatbot được gán (custom_chatbots); dòng kênh cũ chỉ là dự phòng.

      onUpdate?.(updatedBot);
      setInitialSnapshot(form);
      toast.success(t('common.success'));
      onClose?.();
    } catch (err) {
      toast.error(err.message || t('chatbot.studio.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    if (initialSnapshot) setForm(initialSnapshot);
    onClose?.();
  };

  const addSuggestedQuestion = () => {
    if (!newQuestion.trim()) return;
    if ((form.suggested_questions || []).length >= 5) {
      toast.error(t('chatbot.studio.maxSuggested'));
      return;
    }
    update({ suggested_questions: [...(form.suggested_questions || []), newQuestion.trim()] });
    setNewQuestion('');
  };

  const removeSuggestedQuestion = (index) => {
    update({ suggested_questions: form.suggested_questions.filter((_, i) => i !== index) });
  };

  const scrollToAnchor = (id) => {
    setActiveAnchor(id);
    const el = document.getElementById(`config-anchor-${id}`);
    if (el && contentRef.current) {
      contentRef.current.scrollTo({ top: el.offsetTop - 16, behavior: 'smooth' });
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-2 md:p-4">
      <div className="bg-white dark:bg-dk-surface rounded-3xl shadow-[0_24px_64px_-20px_rgba(20,20,19,0.28)] w-full h-full md:h-[90vh] md:w-[90vw] max-w-[1400px] overflow-hidden flex flex-col border border-[#ECE6DC] dark:border-dk-border modal-content-animate">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-[#F0EAE0] dark:border-dk-border shrink-0 bg-white dark:bg-dk-surface">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-full bg-[#FEF3C7] dark:bg-orange-950/50 border border-[#FDE68A] dark:border-orange-800/60 flex items-center justify-center text-[#451A03] dark:text-orange-200 text-base font-semibold shrink-0">
              {chatbot.name?.[0]?.toUpperCase() || '?'}
            </div>
            <div className="min-w-0">
              <h2 className="font-editorial text-lg md:text-xl font-semibold text-[#2C2825] dark:text-dk-text truncate">
                {t('chatbot.studio.configModalTitle')}
              </h2>
              <p className="text-xs text-[#78726A] dark:text-dk-text2 truncate">{chatbot.name}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleCancel}
            className="p-2 rounded-full text-[#78726A] hover:text-[#2C2825] dark:hover:text-dk-text hover:bg-[#F4EFE6] dark:hover:bg-dk-raised transition-colors"
            title={t('chatbot.studio.close')}
          >
            <HiOutlineX className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex flex-1 min-h-0">
          <nav className="hidden md:flex flex-col w-60 lg:w-64 border-r border-[#F0EAE0] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-bg px-3 py-4 gap-1 overflow-y-auto shrink-0">
            <p className="text-[10px] font-mono font-semibold uppercase tracking-wider text-[#8A847A] dark:text-dk-muted px-3 mb-2">
              {t('chatbot.studio.configNavLabel')}
            </p>
            {ANCHOR_SECTIONS.map((section) => {
              const Icon = section.icon;
              const isActive = activeAnchor === section.id;
              return (
                <button
                  key={section.id}
                  type="button"
                  onClick={() => scrollToAnchor(section.id)}
                  className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium transition-colors text-left ${
                    isActive
                      ? 'bg-white dark:bg-dk-raised text-[#2C2825] dark:text-dk-text border border-[#E5DDD0] dark:border-dk-border'
                      : 'text-[#66625B] dark:text-dk-text2 hover:bg-white/70 dark:hover:bg-dk-raised hover:text-[#2C2825] dark:hover:text-dk-text'
                  }`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#E85A1B] dark:text-orange-400' : 'text-[#8A847A]'}`} />
                  <span className="truncate">{t(section.labelKey)}</span>
                </button>
              );
            })}
          </nav>

          <div className="md:hidden border-b border-slate-100 dark:border-dk-border bg-white dark:bg-dk-surface px-4 py-2 shrink-0">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-dk-muted mb-1">
              {t('chatbot.studio.configNavLabel')}
            </label>
            <div className="relative">
              <select
                value={activeAnchor}
                onChange={(e) => scrollToAnchor(e.target.value)}
                className="w-full appearance-none bg-slate-50 dark:bg-dk-raised border border-slate-200 dark:border-dk-border rounded-lg pl-3 pr-9 py-2 text-sm font-medium text-slate-700 dark:text-dk-text focus:outline-none focus:ring-2 focus:ring-primary-200 focus:border-primary-400"
                aria-label={t('chatbot.studio.configJumpAria')}
              >
                {ANCHOR_SECTIONS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {t(s.labelKey)}
                  </option>
                ))}
              </select>
              <HiOutlineChevronDown className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>

          <div ref={contentRef} className="flex-1 overflow-y-auto overscroll-contain [scrollbar-gutter:stable]">
            <div className="p-6 md:p-8 space-y-5">
              {/* Thông tin cơ bản */}
              <section id="config-anchor-basic">
                <SectionCard
                  icon={HiOutlineChatAlt2}
                  title={t('chatbot.studio.secBasic')}
                  subtitle={t('chatbot.studio.basicSubtitle')}
                  accent="purple"
                >
                  <div className="space-y-4">
                    <div className="flex items-start gap-5 pb-4 border-b border-slate-100 dark:border-dk-border">
                      <div className="shrink-0">
                        <ImageUrlInput
                          value={form.avatar_url}
                          onChange={(url) => update({ avatar_url: url })}
                          label={t('chatbot.studio.avatarLabel')}
                          placeholder="https://example.com/avatar.png"
                          help={t('chatbot.studio.avatarHelp')}
                        />
                      </div>
                      <div className="flex-1 min-w-0 space-y-3">
                        <FieldRow label={t('chatbot.studio.botName')} hint={t('chatbot.studio.botNameFieldHint')}>
                          <TextInput
                            value={form.name}
                            onChange={(e) => update({ name: e.target.value })}
                            placeholder={t('chatbot.studio.botNameExampleAi')}
                          />
                        </FieldRow>
                      </div>
                    </div>
                    <FieldRow label={t('chatbot.studio.descriptionLabel')} hint={t('chatbot.studio.descriptionHint')}>
                      <Textarea
                        value={form.description}
                        onChange={(e) => update({ description: e.target.value })}
                        placeholder={t('chatbot.studio.descriptionExample')}
                        rows={2}
                      />
                    </FieldRow>
                    <div className="flex items-center justify-between py-2">
                      <div>
                        <p className="text-sm font-medium text-slate-700 dark:text-dk-text">{t('chatbot.studio.activeStatusTitle')}</p>
                        <p className="text-xs text-slate-400 dark:text-dk-text2">{t('chatbot.studio.activeStatusHelp')}</p>
                      </div>
                      <Toggle
                        checked={form.replies_enabled !== false}
                        onChange={(val) => update({ replies_enabled: val })}
                      />
                    </div>
                    <div className="flex items-center justify-between py-2">
                      <div>
                        <p className="text-sm font-medium text-slate-700 dark:text-dk-text">{t('chatbot.studio.allowAttachmentsTitle')}</p>
                        <p className="text-xs text-slate-400 dark:text-dk-text2">{t('chatbot.studio.allowAttachmentsHelp')}</p>
                      </div>
                      <Toggle
                        checked={form.allow_attachments === true}
                        onChange={(val) => update({ allow_attachments: val })}
                      />
                    </div>
                  </div>
                </SectionCard>
              </section>

              {/* Hướng dẫn AI */}
              <section id="config-anchor-ai">
                <SectionCard
                  icon={HiOutlineAdjustments}
                  title={t('chatbot.studio.secAi')}
                  subtitle={t('chatbot.studio.aiSubtitle')}
                  accent="blue"
                >
                  <AIConfig
                    config={{
                      ai_model: form.ai_model,
                      temperature: form.temperature,
                      max_tokens: form.max_tokens,
                      response_style: form.response_style,
                      welcome_message: form.welcome_message,
                      system_instruction: form.system_instruction,
                    }}
                    onChange={(updated) => update(updated)}
                    showSystemInstruction={true}
                  />
                </SectionCard>
              </section>

              {/* Kiến thức */}
              <section id="config-anchor-knowledge">
                <SectionCard
                  icon={HiOutlineBookOpen}
                  title={t('chatbot.studio.knowledgeCardTitle')}
                  subtitle={t('chatbot.studio.knowledgeCardSubtitle')}
                  accent="green"
                >
                  {/* KnowledgeTab tự tải danh sách tài liệu — MỘT nguồn duy nhất (trước đây hộp này tải thêm một lần
                      rồi truyền xuống, mỗi lần mở Cấu hình gọi API 2–3 lần: S-22). */}
                  <KnowledgeTab chatbot={chatbot} />
                </SectionCard>
              </section>

              {/* Câu hỏi gợi ý */}
              <section id="config-anchor-questions">
                <SectionCard
                  icon={HiOutlineQuestionMarkCircle}
                  title={t('chatbot.studio.secQuestions')}
                  subtitle={t('chatbot.studio.questionsSubtitle')}
                  accent="purple"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between mb-1">
                      <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${
                        (form.suggested_questions || []).length >= 5
                          ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400'
                          : 'bg-violet-100 dark:bg-violet-950/60 text-violet-600 dark:text-violet-400'
                      }`}>
                        {(form.suggested_questions || []).length}/5
                      </span>
                      {(form.suggested_questions || []).length > 0 && (
                        <button
                          type="button"
                          onClick={() => update({ suggested_questions: [] })}
                          className="text-xs text-slate-500 dark:text-dk-text2 hover:text-slate-700 dark:hover:text-dk-text"
                        >
                          Reset
                        </button>
                      )}
                    </div>

                    <div className="flex gap-2">
                      <TextInput
                        value={newQuestion}
                        onChange={(e) => setNewQuestion(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') { e.preventDefault(); addSuggestedQuestion(); }
                          if (e.key === 'Escape') { setNewQuestion(''); }
                        }}
                        placeholder={t('chatbot.studio.questionInputPlaceholder')}
                        disabled={(form.suggested_questions || []).length >= 5}
                        className="flex-1"
                      />
                      <button
                        type="button"
                        onClick={addSuggestedQuestion}
                        disabled={(form.suggested_questions || []).length >= 5}
                        className="btn btn-secondary shrink-0 disabled:opacity-50"
                      >
                        <HiOutlinePlus className="w-4 h-4" />
                      </button>
                    </div>

                    {(form.suggested_questions || []).length > 0 ? (
                      <div className="space-y-1.5">
                        {form.suggested_questions.map((q, i) => (
                          <div
                            key={i}
                            className="flex items-center gap-2 bg-white dark:bg-dk-raised rounded-lg px-3 py-2 border border-slate-200 dark:border-dk-border group hover:border-slate-300 dark:hover:border-dk-border transition-colors"
                          >
                            <span className="w-5 h-5 rounded-full bg-violet-100 dark:bg-violet-950/60 text-violet-600 dark:text-violet-400 text-[10px] font-bold flex items-center justify-center shrink-0">
                              {i + 1}
                            </span>
                            <span className="flex-1 text-sm text-slate-700 dark:text-dk-text truncate">{q}</span>
                            <button
                              type="button"
                              onClick={() => removeSuggestedQuestion(i)}
                              className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-red-50 dark:hover:bg-red-950/40 text-slate-400 hover:text-red-500 transition-all"
                            >
                              <HiOutlineX className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-center py-6 text-slate-400">
                        <HiOutlineQuestionMarkCircle className="w-8 h-8 mx-auto mb-2 opacity-50" />
                        <p className="text-xs">{t('chatbot.studio.questionsEmpty')}</p>
                      </div>
                    )}
                  </div>
                </SectionCard>
              </section>

              {/* Giới hạn & Khung giờ */}
              <section id="config-anchor-limits" className="space-y-4">
                {hydrated && (
                  <ChatbotActiveHoursCard
                    value={form.active_hours}
                    onChange={(newActiveHours) => update({ active_hours: newActiveHours })}
                    onValidityChange={setActiveHoursError}
                  />
                )}
                {hydrated && (
                  <ChatbotReplyLimitsCard
                    value={form.reply_limit_config}
                    onChange={(newConfig) => update({ reply_limit_config: newConfig })}
                  />
                )}
                {profileData && (
                  <div className="mt-5">
                    <AiHandoffAutoResumeCard
                      data={profileData}
                      t={t}
                      onSaved={(next) => {
                        setProfileData((prev) =>
                          prev ? { ...prev, aiHandoffAutoResumeMinutes: next } : prev
                        );
                      }}
                    />
                  </div>
                )}
              </section>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 px-6 py-4 border-t border-slate-200 dark:border-dk-border bg-slate-50 dark:bg-dk-bg shrink-0">
          <p className="text-xs text-slate-500 dark:text-dk-text2 hidden md:block">
            {t('chatbot.studio.saveHint')}
          </p>
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={handleCancel}
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-dk-text hover:bg-slate-200 dark:hover:bg-dk-raised rounded-lg transition-colors disabled:opacity-50"
            >
              {t('chatbot.studio.cancel')}
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-50"
            >
              {saving ? (
                <>
                  <HiOutlineRefresh className="w-4 h-4 animate-spin" />
                  {t('chatbot.studio.saving')}
                </>
              ) : (
                <>
                  <HiOutlineSave className="w-4 h-4" />
                  {t('chatbot.studio.saveConfig')}
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}