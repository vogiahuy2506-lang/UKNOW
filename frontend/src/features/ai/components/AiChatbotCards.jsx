import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'react-hot-toast';
import {
  HiOutlineSparkles, HiOutlineX, HiOutlinePlay,
  HiOutlineTerminal, HiOutlinePencilAlt, HiOutlineCheck, HiOutlineQuestionMarkCircle,
  HiOutlineMail, HiOutlineChat, HiOutlineFolderOpen, HiOutlineGlobeAlt, HiOutlinePaperClip,
  HiOutlineDocumentText, HiOutlineSearch, HiOutlineExclamationCircle,
} from 'react-icons/hi';
import api from '../../../services/api';
import aiApi from '../../../services/aiApi';
import templateLabelApiService from '../../templates/services/templateLabelApi.service';
import { getSafeLinkUrl } from '../../../utils/safeUrl.util';
import { foldDiacritics } from '../utils/foldDiacritics.js';
import { describeAudienceFilter, describeLandingAudience, describeConversationAudience } from '../utils/audienceFilter.js';
import CampaignEstimatePanel from '../../campaigns/components/CampaignEstimatePanel';
import { isValidGoogleSheetUrl } from '../utils/googleSheetUrl.js';
import {
  isOtherProductDescriptionValid,
  isOtherProductNameValid,
} from '../utils/landingBrief.js';
import {
  isCampaignBriefAnswersValid,
  isProductDescriptionValid,
  isProductNameValid,
  isTopicTextValid,
  PRODUCT_DESC_MAX,
  PRODUCT_NAME_MAX,
  TOPIC_MAX,
  buildCampaignBriefSummaryLine,
} from '../utils/campaignBrief.js';

// Đổi ký hiệu LaTeX model hay chèn (vd "$\rightarrow$") thành mũi tên thường.
function deLatexArrows(s) {
  return String(s)
    .replace(/\$\s*\\(?:rightarrow|longrightarrow|to|Rightarrow|mapsto)\s*\$/g, '→')
    .replace(/\\(?:rightarrow|longrightarrow)\b/g, '→')
    .replace(/\\to\b/g, '→');
}

// Model đôi khi bịa tên miền (vd founder.ai) cho link hướng dẫn — ép về path tương đối chuẩn.
function normalizeHref(href) {
  const guide = href.match(/huong-dan\/[A-Za-z0-9-]+/);
  if (guide) return `/${guide[0]}`;
  const app = href.match(/\/app\/[A-Za-z0-9/-]+/);
  if (app) return app[0];
  return href;
}

// Link tô xanh, LUÔN mở tab mới để không mất đoạn chat trợ lý. URL do AI sinh: chỉ thành link
// khi scheme an toàn (http/https/mailto/tel hoặc đường dẫn nội bộ), còn lại hiện nhãn dạng chữ.
function InlineLink({ href, children }) {
  const safeHref = getSafeLinkUrl(normalizeHref(href), window.location.href);
  if (!safeHref) return <span>{children}</span>;
  return (
    <a
      href={safeHref}
      target="_blank"
      rel="noopener noreferrer"
      className="text-blue-600 dark:text-blue-400 underline hover:text-blue-700 dark:hover:text-blue-300 break-words"
    >
      {children}
    </a>
  );
}

// Tách một đoạn thành **đậm**, *nghiêng*, `code`, [nhãn](url), email@domain và text thường.
const INLINE_RE = /(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`\n]+`|\[[^\]]+\]\([^)]+\))/g;

// Email regex - detect plain email addresses not already in markdown link format
const EMAIL_RE = /(?<![a-zA-Z0-9@.])([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})(?![a-zA-Z0-9@])/g;

// Render AI message content — convert markdown cleanly (bold, italic, inline code, blockquote, hr, headings, lists, links)
export function AiContent({ text }) {
  if (!text) return null;
  const lines = deLatexArrows(text).split('\n');
  const renderInline = (str, baseKey) =>
    str.split(INLINE_RE).map((part, j) => {
      const key = `${baseKey}-${j}`;
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        return <strong key={key} className="font-semibold text-[#1F1C19] dark:text-dk-text">{part.slice(2, -2)}</strong>;
      }
      if (part.startsWith('*') && part.endsWith('*') && !part.startsWith('**') && part.length > 2) {
        return <em key={key} className="italic">{part.slice(1, -1)}</em>;
      }
      if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
        return (
          <code key={key} className="px-1.5 py-0.5 rounded-md bg-[#F0EAE0] dark:bg-dk-raised text-[0.88em] font-mono text-[#2C2825] dark:text-dk-text">
            {part.slice(1, -1)}
          </code>
        );
      }
      const link = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (link) {
        return <InlineLink key={key} href={link[2]}>{link[1]}</InlineLink>;
      }
      // Convert plain email addresses to mailto links
      const segments = part.split(EMAIL_RE);
      if (segments.length > 1) {
        return segments.map((seg, k) => {
          if (seg.match(/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/)) {
            return (
              <a
                key={`${key}-email-${k}`}
                href={`mailto:${seg}`}
                className="text-blue-600 dark:text-blue-400 underline hover:text-blue-700 dark:hover:text-blue-300 break-words"
              >
                {seg}
              </a>
            );
          }
          return seg;
        });
      }
      return part;
    });

  return (
    <div className="text-[15px] leading-[1.72] text-[#2C2825] dark:text-dk-text space-y-1.5 break-words">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} className="h-1.5" />;
        // Horizontal rule: --- or ***
        if (/^([-*_])\1{2,}$/.test(trimmed)) {
          return <hr key={i} className="my-3 border-[#E7DFD3] dark:border-dk-border" />;
        }
        // Blockquote: > ...
        if (/^>\s?/.test(trimmed)) {
          const quoteBody = trimmed.replace(/^>\s?/, '');
          if (!quoteBody) return <div key={i} className="h-1 border-l-2 border-[#E85A1B]/45 pl-3.5" />;
          return (
            <div
              key={i}
              className="border-l-2 border-[#E85A1B]/55 pl-3.5 py-0.5 text-[#3F3A35] dark:text-dk-text2 bg-[#F5EFE6]/55 dark:bg-dk-raised/40 rounded-r-lg"
            >
              {renderInline(quoteBody, i)}
            </div>
          );
        }
        // Headings: ### / ## / #
        const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
        if (headingMatch) {
          return (
            <p key={i} className="font-semibold text-[#1F1C19] dark:text-dk-text pt-1">
              {renderInline(headingMatch[2], i)}
            </p>
          );
        }
        // Bullet: lines starting with - or *
        if (/^[-*]\s+/.test(trimmed)) {
          const content = trimmed.replace(/^[-*]\s+/, '');
          return (
            <div key={i} className="flex gap-2">
              <span className="text-[#E85A1B] shrink-0 mt-0.5">•</span>
              <span>{renderInline(content, i)}</span>
            </div>
          );
        }
        return <p key={i}>{renderInline(line, i)}</p>;
      })}
    </div>
  );
}
// Fallback khi user chưa tạo nhãn nào
const DEFAULT_CATEGORIES = (t) => [
  { id: 'marketing', name: '📢 Marketing', color: '#3b82f6' },
  { id: 'notification', name: t('aiChatbot.notificationCategory'), color: '#f59e0b' },
];

// Category picker overlay — lấy danh mục (nhãn template) thực tế của user
const CategoryPicker = ({ onSelect, onCancel, t }) => {
  const [labels, setLabels] = useState(null); // null = đang tải
  const [showNewCategoryInput, setShowNewCategoryInput] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [creatingCategory, setCreatingCategory] = useState(false);

  useEffect(() => {
    templateLabelApiService.getLabels()
      .then((res) => setLabels(res.data?.data ?? []))
      .catch(() => setLabels([]));
  }, []);

  const categories = labels && labels.length > 0
    ? labels.map((l) => ({ id: l.name, name: l.name, color: l.color }))
    : DEFAULT_CATEGORIES(t);

  const handleCreateCategory = async () => {
    const name = newCategoryName.trim();
    if (!name) {
      toast.error(t('aiChatbot.newCategoryEmpty') || 'Bạn nhập tên danh mục trước nhé.');
      return;
    }
    setCreatingCategory(true);
    try {
      await templateLabelApiService.createLabel({ name });
      onSelect(name);
    } catch (e) {
      if (e.response?.status === 409) {
        // Nhãn đã tồn tại — dùng luôn để lưu template
        onSelect(name);
      } else {
        toast.error(e.response?.data?.message || t('aiChatbot.createCategoryFailed') || 'Không tạo được danh mục.');
      }
    } finally {
      setCreatingCategory(false);
    }
  };

  return (
    <div className="mt-3 p-3 bg-orange-50 dark:bg-orange-950/40 rounded-xl border border-orange-100 dark:border-orange-800">
      <p className="text-xs font-bold text-orange-700 dark:text-orange-300 mb-2">📂 {t('aiChatbot.saveToCategory')}</p>
      {labels === null ? (
        <p className="text-xs text-slate-400 dark:text-dk-muted">{t('common.loading')}</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {categories.map((cat) => (
            <button
              key={cat.id}
              onClick={() => onSelect(cat.id)}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-full border transition-all hover:opacity-75"
              style={{
                borderColor: cat.color + '60',
                backgroundColor: cat.color + '18',
                color: cat.color,
              }}
            >
              <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ backgroundColor: cat.color }} />
              {cat.name}
            </button>
          ))}
          {!showNewCategoryInput && (
            <button
              onClick={() => setShowNewCategoryInput(true)}
              className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-full border border-dashed border-orange-300 dark:border-orange-700 text-orange-600 dark:text-orange-400 bg-white dark:bg-dk-surface transition-all hover:bg-orange-100 dark:hover:bg-orange-950/60"
            >
              ＋ {t('aiChatbot.createNewCategory') || 'Tạo danh mục mới'}
            </button>
          )}
        </div>
      )}
      {showNewCategoryInput && (
        <div className="mt-2 flex items-center gap-2">
          <input
            type="text"
            value={newCategoryName}
            onChange={(e) => setNewCategoryName(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleCreateCategory(); } }}
            placeholder={t('aiChatbot.newCategoryPlaceholder') || 'Tên danh mục mới...'}
            autoFocus
            className="min-w-0 flex-1 rounded-lg border border-orange-200 dark:border-orange-800 bg-white dark:bg-dk-inset px-2.5 py-1.5 text-xs text-slate-700 dark:text-dk-text dark:placeholder-dk-muted focus:border-orange-400 focus:outline-none"
          />
          <button
            onClick={handleCreateCategory}
            disabled={creatingCategory}
            className="rounded-lg bg-orange-500 px-3 py-1.5 text-xs font-bold text-white transition-all hover:bg-orange-600 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {creatingCategory
              ? (t('aiChatbot.saving') || 'Đang lưu...')
              : (t('aiChatbot.createCategoryAndSave') || 'Tạo & lưu')}
          </button>
        </div>
      )}
      <button onClick={onCancel} className="w-full mt-2 text-xs text-slate-400 dark:text-dk-muted hover:text-slate-600 dark:hover:text-dk-text2">{t('aiChatbot.cancel')}</button>
    </div>
  );
};

// Khung xem trước HTML email trong thẻ nháp: cao tối đa như khung cũ (max-h-40), vượt thì cuộn.
const DRAFT_HTML_PREVIEW_MAX_HEIGHT = 160;
const DRAFT_HTML_PREVIEW_MIN_HEIGHT = 32;

// Tài liệu xem trước giữ kiểu chữ của khung cũ (text-xs, slate-600, nền gray-50). CSP chặn script
// là lớp thứ hai sau sandbox.
const buildDraftHtmlSrcDoc = (html) => `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta http-equiv="Content-Security-Policy" content="script-src 'none'; object-src 'none'" />
    <style>
      html, body { margin: 0; }
      body { padding: 8px; font-family: ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; font-size: 12px; line-height: 1.625; color: #475569; background: #f9fafb; overflow-wrap: anywhere; }
      img { max-width: 100%; height: auto; }
    </style>
  </head>
  <body>${html || ''}</body>
</html>`;

/**
 * HTML email nháp (AI sinh hoặc lấy từ thư viện template) hiện trong iframe
 * `sandbox="allow-same-origin"` — không allow-scripts nên không script/handler nào chạy, và HTML
 * không bao giờ vào DOM của app. allow-same-origin chỉ để đo chiều cao nội dung.
 */
const TemplateDraftHtmlPreview = ({ html, title }) => {
  const iframeRef = useRef(null);
  const [height, setHeight] = useState(DRAFT_HTML_PREVIEW_MAX_HEIGHT);
  const srcDoc = useMemo(() => buildDraftHtmlSrcDoc(html), [html]);

  const handleLoad = () => {
    try {
      // body.scrollHeight (chuẩn, có doctype) theo nội dung, không theo khung iframe hiện tại.
      const contentHeight = iframeRef.current?.contentDocument?.body?.scrollHeight || 0;
      if (!contentHeight) return;
      setHeight(Math.min(DRAFT_HTML_PREVIEW_MAX_HEIGHT, Math.max(DRAFT_HTML_PREVIEW_MIN_HEIGHT, contentHeight)));
    } catch {
      // Không đo được thì giữ chiều cao mặc định.
    }
  };

  return (
    <iframe
      ref={iframeRef}
      title={title}
      sandbox="allow-same-origin"
      srcDoc={srcDoc}
      onLoad={handleLoad}
      className="block w-full border border-slate-100 dark:border-dk-border rounded-lg bg-gray-50 dark:bg-dk-raised"
      style={{ height }}
    />
  );
};

// Template preview card
export const TemplateDraftCard = ({ draft, onSave, onEdit, onUseExisting, t, autoSaveCategory = null, fromLibrary = false, externallySaved = false, canSave = true }) => {
  const [showCategoryPicker, setShowCategoryPicker] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const isSaved = saved || externallySaved;

  useEffect(() => {
    setSaved(false);
    setShowCategoryPicker(false);
  }, [draft?.templateName, draft?.subject, draft?.bodyHtml, draft?.bodyText, draft?.channel, draft?._planSlotKey]);

  const isLibraryTemplate = fromLibrary || Boolean(draft?._fromLibrary);
  const libraryTemplateId = draft?._libraryTemplateId;

  const handleSave = async (category) => {
    if (isLibraryTemplate && libraryTemplateId) {
      setSaved(true);
      onSave?.({
        id: libraryTemplateId,
        templateName: draft.templateName,
        subject: draft.subject || '',
        bodyHtml: draft.bodyHtml || '',
        bodyText: draft.bodyText || '',
      });
      toast.success(t('aiChatbot.templateLinked') || 'Đã gắn template vào kế hoạch.');
      return;
    }
    setSaving(true);
    setShowCategoryPicker(false);
    try {
      const endpoint = draft.channel === 'email' ? '/email-templates' : '/zalo-templates';
      const response = await api.post(endpoint, {
        templateName: draft.templateName,
        subject: draft.subject || '',
        bodyHtml: draft.bodyHtml || '',
        bodyText: draft.bodyText || '',
        category,
        variables: [],
      });
      const savedTemplate = response?.data?.data || null;
      setSaved(true);
      toast.success(t('aiChatbot.templateSaved'));
      onSave?.(savedTemplate);
    } catch (e) {
      toast.error(e.response?.data?.message || t('aiChatbot.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mt-4 bg-white dark:bg-dk-surface rounded-2xl border border-slate-200 dark:border-dk-border shadow-sm overflow-hidden">
      <div className="flex items-center gap-2 px-4 py-2.5 bg-[#FBF8F3] dark:bg-orange-950/40 border-b border-[#ECE6DC] dark:border-dk-border">
        {draft.channel === 'email'
          ? <HiOutlineMail className="w-4 h-4 text-orange-500 dark:text-orange-400" />
          : <HiOutlineChat className="w-4 h-4 text-blue-500 dark:text-blue-400" />}
        <span className="text-[11px] font-black uppercase tracking-widest text-slate-500 dark:text-dk-text2">
          {draft.channel === 'email' ? t('aiChatbot.emailTemplate') : t('aiChatbot.zaloTemplate')}
        </span>
      </div>

      <div className="p-4 space-y-3">
        <div>
          <p className="text-[10px] text-slate-400 dark:text-dk-muted font-medium uppercase tracking-wider">{t('aiChatbot.templateName')}</p>
          <p className="text-sm font-bold text-slate-800 dark:text-dk-text">{draft.templateName}</p>
        </div>

        {draft.subject && (
          <div>
            <p className="text-[10px] text-slate-400 dark:text-dk-muted font-medium uppercase tracking-wider">{t('aiChatbot.subject')}</p>
            <p className="text-sm text-slate-700 dark:text-dk-text">{draft.subject}</p>
          </div>
        )}

        <div>
          <p className="text-[10px] text-slate-400 dark:text-dk-muted font-medium uppercase tracking-wider mb-1">{t('aiChatbot.content')}</p>
          {draft.channel === 'email' && draft.bodyHtml ? (
            <TemplateDraftHtmlPreview html={draft.bodyHtml} title={t('aiChatbot.content')} />
          ) : (
            <p className="text-xs text-slate-600 dark:text-dk-text2 leading-relaxed whitespace-pre-wrap max-h-40 overflow-y-auto">
              {draft.bodyText}
            </p>
          )}
        </div>

        {showCategoryPicker ? (
          <CategoryPicker onSelect={handleSave} onCancel={() => setShowCategoryPicker(false)} t={t} />
        ) : (
          <div className="flex flex-col gap-2 pt-1">
            {!canSave && (
              <p className="text-xs text-slate-500 dark:text-dk-text2 bg-slate-50 dark:bg-dk-raised border border-slate-200 dark:border-dk-border rounded-xl px-3 py-2.5">
                {t('aiChatbot.noPermissionSaveTemplate')}
              </p>
            )}
            <div className="flex gap-2">
              {canSave && (
                <button
                  onClick={() => {
                    if (isSaved) return;
                    if (isLibraryTemplate) {
                      handleSave();
                      return;
                    }
                    if (autoSaveCategory) {
                      handleSave(autoSaveCategory);
                    } else {
                      setShowCategoryPicker(true);
                    }
                  }}
                  disabled={saving || isSaved}
                  className={`flex-1 py-2.5 text-xs font-black rounded-xl flex items-center justify-center gap-1.5 transition-all disabled:cursor-default ${
                    isSaved
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                      : 'bg-orange-500 text-white hover:bg-orange-600 disabled:opacity-60'
                  }`}
                >
                  <HiOutlineCheck className="w-4 h-4" />
                  {isSaved
                    ? (t('aiChatbot.savedToLibrary') || 'Đã lưu')
                    : (saving
                      ? (t('aiChatbot.saving') || 'Đang lưu...')
                      : (isLibraryTemplate
                        ? (t('aiChatbot.confirmUseTemplate') || 'Xác nhận dùng template này')
                        : (t('aiChatbot.saveToLibrary') || 'Lưu vào thư viện')))}
                </button>
              )}
              <button
                onClick={() => onEdit?.(draft)}
                className="flex-1 py-2.5 bg-slate-50 dark:bg-dk-raised border border-slate-200 dark:border-dk-border text-slate-700 dark:text-dk-text text-xs font-black rounded-xl hover:bg-slate-100 dark:hover:bg-dk-strong flex items-center justify-center gap-1.5 transition-all"
              >
                <HiOutlinePencilAlt className="w-4 h-4 text-orange-500 dark:text-orange-400" />
                {t('aiChatbot.edit')}
              </button>
            </div>
            {typeof onUseExisting === 'function' && !isSaved && (
              <button
                type="button"
                onClick={() => onUseExisting(draft)}
                className="w-full rounded-xl border border-slate-300 dark:border-dk-border-strong bg-white dark:bg-dk-surface py-2.5 text-xs font-black text-slate-700 dark:text-dk-text transition-all hover:border-orange-300 dark:hover:border-orange-700 hover:bg-orange-50 dark:hover:bg-orange-950/60"
              >
                {t('aiChatbot.useExistingTemplate') || 'Dùng mẫu có sẵn'}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export const ContentPlanCard = ({ data, workflow, approvalMode = false, t }) => {
  const days = Array.isArray(data?.days) ? data.days : [];
  const totalDays = data?.totalDays || days.length;
  if (!days.length) return null;

  const channelIcon = (channel) => (
    channel === 'email'
      ? <HiOutlineMail className="w-4 h-4 text-orange-500 dark:text-orange-400" />
      : <HiOutlineChat className="w-4 h-4 text-blue-500 dark:text-blue-400" />
  );

  const channelLabel = (channel) => {
    if (approvalMode) {
      if (channel === 'email') return t('aiChatbot.channelEmail') || 'Email';
      if (channel === 'zalo_group') return t('aiChatbot.channelZaloGroup') || 'Zalo nhóm';
      return t('aiChatbot.channelZaloPersonal') || 'Zalo cá nhân';
    }
    return channel === 'email' ? t('aiChatbot.emailTemplate') : t('aiChatbot.zaloTemplate');
  };

  const isDayCompleted = (day) => workflow?.completedDays?.includes(day);
  const getSavedCount = (day) => Number(workflow?.savedCountByDay?.[String(day)] || 0);
  const getDraftCount = (day) => (
    (workflow?.draftTemplates || []).filter((item) => Number(item._planDay) === Number(day)).length
  );
  const pendingDay = workflow?.pendingDay ?? null;
  const failedDay = workflow?.failedDay ?? null;
  const generatingDay = workflow?.generatingDay ?? null;

  return (
    <div className="mt-4 bg-white dark:bg-dk-surface rounded-2xl border border-slate-200 dark:border-dk-border shadow-sm overflow-hidden">
      <div className="flex items-center gap-2 px-4 py-3 bg-[#FBF8F3] dark:bg-blue-950/40 border-b border-[#ECE6DC] dark:border-dk-border">
        <HiOutlineSparkles className="w-5 h-5 text-blue-500 dark:text-blue-400" />
        <div className="min-w-0">
          <span className="text-[11px] font-black uppercase tracking-widest text-blue-600 dark:text-blue-400">
            {t('aiChatbot.contentPlanTitle', { count: totalDays })}
          </span>
          {approvalMode && (
            <p className="mt-0.5 text-[11px] font-medium text-blue-700/80 dark:text-blue-300">
              {t('aiChatbot.contentPlanApprovalSubtitle')}
            </p>
          )}
        </div>
      </div>

      <div className="p-4 space-y-3">
        {days.map((dayItem) => {
          const day = Number(dayItem.day) || dayItem.day;
          const loading = generatingDay === day;
          const completed = isDayCompleted(day);
          const draftCount = getDraftCount(day);
          const savedCount = getSavedCount(day);
          const waitingForSave = draftCount > savedCount && !completed;
          const actionable = pendingDay === day && !loading && !waitingForSave;
          const waiting = !completed && !actionable && !loading;
          const isRetry = failedDay === day;
          const slots = Array.isArray(dayItem.slots) ? dayItem.slots : [];
          return (
            <div key={`${dayItem.day}-${dayItem.channel}-${dayItem.goal}`} className="rounded-xl border border-slate-100 dark:border-dk-border bg-slate-50 dark:bg-dk-raised p-3">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 flex-1">
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-white dark:bg-dk-surface px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-dk-text2 border border-slate-200 dark:border-dk-border">
                      {t('aiChatbot.dayLabel', { day })}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-white dark:bg-dk-surface px-2.5 py-1 text-[10px] font-bold text-slate-500 dark:text-dk-text2 border border-slate-200 dark:border-dk-border">
                      {channelIcon(dayItem.channel)}
                      {channelLabel(dayItem.channel)}
                    </span>
                  </div>
                  <p className="text-sm font-bold text-slate-800 dark:text-dk-text">{dayItem.goal}</p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-dk-text2">{dayItem.summary}</p>
                  {slots.length > 0 && (
                    <div className="mt-2 space-y-1">
                      {slots.map((slot, idx) => (
                        <p key={`${day}-slot-${slot.slotId || idx}`} className="text-[11px] text-slate-500 dark:text-dk-text2">
                          #{slot.slotIndex || idx + 1}
                          {slot.sendTime ? ` • ${slot.sendTime}` : ''}
                          {slot.summary ? ` • ${slot.summary}` : ''}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
                {!approvalMode && (
                <span className={`shrink-0 inline-flex items-center rounded-xl px-3 py-2 text-xs font-black ${
                  completed
                    ? 'bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                    : loading
                      ? 'bg-blue-100 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                      : isRetry
                        ? 'bg-rose-100 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                        : actionable
                          ? 'bg-orange-100 dark:bg-orange-950/40 text-orange-700 dark:text-orange-300'
                          : 'bg-slate-200 dark:bg-dk-strong text-slate-500 dark:text-dk-text2'
                }`}
                >
                  {completed
                    ? `Đã lưu ${savedCount} template`
                    : loading
                      ? t('aiChatbot.generatingTemplate')
                      : isRetry
                        ? 'Cần thử lại'
                        : waitingForSave
                          ? `Chờ lưu ${draftCount - savedCount} template`
                        : actionable
                          ? 'Sẵn sàng'
                          : 'Chờ'}
                </span>
                )}
              </div>
              {!approvalMode && waiting && (
                <p className="mt-2 text-[11px] text-slate-400 dark:text-dk-muted">
                  Hãy hoàn tất Ngày {pendingDay} trước.
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const ContentPlanActionsCard = ({
  data,
  workflow,
  approvalMode = false,
  onApprove,
  onRevise,
  onGenerateAll,
  onUseExisting,
  t,
}) => {
  const [reviseOpen, setReviseOpen] = useState(false);
  const [reviseText, setReviseText] = useState('');
  const [submittingRevise, setSubmittingRevise] = useState(false);
  const firstDay = Number(data?.firstDay || workflow?.pendingDay);
  const busy = workflow?.generatingDay !== null || Boolean(workflow?.isGeneratingAll) || submittingRevise;

  const handleReviseSubmit = async () => {
    const trimmed = reviseText.trim();
    if (!trimmed) {
      toast.error(t('aiChatbot.planReviseEmpty') || 'Bạn ghi góp ý cần chỉnh trước nhé.');
      return;
    }
    setSubmittingRevise(true);
    try {
      await onRevise(trimmed);
      setReviseOpen(false);
      setReviseText('');
    } finally {
      setSubmittingRevise(false);
    }
  };

  return (
    <div className="mt-3 space-y-3">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={onApprove}
          disabled={busy || !firstDay}
          className="rounded-xl bg-orange-500 px-3 py-2 text-xs font-black text-white transition-all hover:bg-orange-600 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {approvalMode
            ? (t('aiChatbot.planApproveButton') || 'Đồng ý — soạn từng ngày một')
            : (t('aiChatbot.planApproveStartDay') || 'Đồng ý — tạo template Ngày 1')}
        </button>
        <button
          type="button"
          onClick={() => setReviseOpen((open) => !open)}
          disabled={busy}
          className="rounded-xl border-2 border-slate-300 dark:border-dk-border-strong bg-white dark:bg-dk-surface px-3 py-2 text-xs font-black text-slate-700 dark:text-dk-text transition-all hover:border-orange-300 dark:hover:border-orange-700 hover:bg-orange-50 dark:hover:bg-orange-950/60 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {t('aiChatbot.planReviseButton') || 'Chỉnh lại kế hoạch'}
        </button>
        {!approvalMode && (
        <button
          type="button"
          onClick={onUseExisting}
          disabled={busy || !firstDay || typeof onUseExisting !== 'function'}
          className="rounded-xl border border-slate-300 dark:border-dk-border-strong bg-white dark:bg-dk-surface px-3 py-2 text-xs font-black text-slate-700 dark:text-dk-text transition-all hover:border-orange-300 dark:hover:border-orange-700 hover:bg-orange-50 dark:hover:bg-orange-950/60 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {t('aiChatbot.useExistingTemplate') || 'Dùng mẫu có sẵn'}
        </button>
        )}
        <button
          type="button"
          onClick={onGenerateAll}
          disabled={busy}
          className="rounded-xl border border-orange-200 dark:border-orange-800 bg-orange-50 dark:bg-orange-950/40 px-3 py-2 text-xs font-black text-orange-700 dark:text-orange-300 transition-all hover:bg-orange-100 dark:hover:bg-orange-950/60 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {workflow?.isGeneratingAll
            ? (t('aiChatbot.planGeneratingAll') || 'Đang tạo tất cả...')
            : (approvalMode
              ? (t('aiChatbot.planApproveGenerateAll') || 'Đồng ý — soạn tất cả các ngày 1 lượt')
              : (t('aiChatbot.planGenerateAllDays') || 'Tạo 1 lúc tất cả các ngày'))}
        </button>
      </div>

      {!reviseOpen && (
        <p className="text-[11px] text-slate-500 dark:text-dk-text2">
          {approvalMode
            ? (t('aiChatbot.planApprovalNextStep') || 'Cả 2 nút «Đồng ý» đều duyệt kế hoạch — khác nhau ở cách soạn template: soạn lần lượt từng ngày để bạn duyệt từng tin, hoặc soạn sẵn tất cả các ngày trong 1 lượt.')
            : (t('aiChatbot.planReviseTeaser') || 'Kế hoạch chưa ổn? Bấm «Chỉnh lại kế hoạch» để ghi góp ý.')}
        </p>
      )}

      {reviseOpen && (
        <div className="rounded-xl border border-slate-200 dark:border-dk-border bg-white dark:bg-dk-surface p-3">
          <p className="mb-2 text-xs font-semibold text-slate-600 dark:text-dk-text2">
            {t('aiChatbot.planReviseHint') || 'Ghi ngắn gọn phần cần đổi (ngày nào, giờ gửi, nội dung, số tin...):'}
          </p>
          <textarea
            value={reviseText}
            onChange={(event) => setReviseText(event.target.value)}
            rows={3}
            placeholder={t('aiChatbot.planRevisePlaceholder') || 'Ví dụ: Ngày 2 gửi 9h thay vì 8h, Ngày 4 nhắc ưu đãi thay vì chào hỏi...'}
            className="w-full rounded-xl border border-slate-200 dark:border-dk-border dark:bg-dk-inset px-3 py-2 text-sm text-slate-700 dark:text-dk-text dark:placeholder-dk-muted focus:border-orange-400 focus:outline-none"
          />
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleReviseSubmit}
              disabled={busy}
              className="rounded-xl bg-slate-800 dark:bg-dk-strong px-3 py-2 text-xs font-black text-white transition-all hover:bg-slate-900 dark:hover:bg-dk-border-strong disabled:cursor-not-allowed disabled:opacity-60"
            >
              {t('aiChatbot.planReviseSubmit') || 'Gửi góp ý chỉnh kế hoạch'}
            </button>
            <button
              type="button"
              onClick={() => { setReviseOpen(false); setReviseText(''); }}
              disabled={busy}
              className="rounded-xl border border-slate-200 dark:border-dk-border bg-white dark:bg-dk-surface px-3 py-2 text-xs font-black text-slate-600 dark:text-dk-text2 transition-all hover:bg-slate-50 dark:hover:bg-dk-raised"
            >
              {t('common.cancel') || 'Hủy'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

// Ask-more card
export const AskMoreCard = ({ missingFields, t }) => (
  <div className="mt-3 flex items-start gap-2 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl p-3">
    <HiOutlineQuestionMarkCircle className="w-4 h-4 text-amber-500 dark:text-amber-400 mt-0.5 shrink-0" />
    <div>
      <p className="text-xs font-bold text-amber-800 dark:text-amber-300 mb-1">{t('aiChatbot.needMoreInfo')}</p>
      <ul className="space-y-0.5">
        {missingFields.map((f, i) => (
          <li key={i} className="text-xs text-amber-700 dark:text-amber-300 flex items-center gap-1">
            <span className="w-1 h-1 bg-amber-500 rounded-full shrink-0" />{f}
          </li>
        ))}
      </ul>
    </div>
  </div>
);

// Ask campaign details - hỏi gộp tất cả câu hỏi cần thiết trong 1 lần
export const AskCampaignDetailsCard = ({
  data,
  onSubmit,
  onDismiss,
  onAttachClick,
  uploadedFiles = [],
  onRemoveFile,
  onShowingFilesChange,
  isActive = true,
  t,
}) => {
  const [answers, setAnswers] = useState(() => {
    const preferred = data?.preferredContentMode;
    return preferred ? { campaignBrief: preferred } : {};
  });
  const [emailChoice, setEmailChoice] = useState(null); // 'new' | 'existing'
  const [emailTemplateName, setEmailTemplateName] = useState('');
  const [manualRecipients, setManualRecipients] = useState('');
  const [productName, setProductName] = useState(data.defaults?.productName || '');
  const [productDescription, setProductDescription] = useState(data.defaults?.productDescription || '');
  const [topicText, setTopicText] = useState(data.defaults?.topicText || '');
  const [sheetUrl, setSheetUrl] = useState(data.defaults?.sheetUrl || answers.sheetUrl || '');
  const [productSearchQuery, setProductSearchQuery] = useState('');
  const [extractedRecipients, setExtractedRecipients] = useState(null);
  const [isExtractingRecipients, setIsExtractingRecipients] = useState(false);
  const [extractError, setExtractError] = useState(null);
  const [showSampleRows, setShowSampleRows] = useState(false);
  const [selectedProductIds, setSelectedProductIds] = useState(() => {
    if (Array.isArray(answers.campaignProductIds) && answers.campaignProductIds.length > 0) {
      return answers.campaignProductIds;
    }
    if (answers.campaignProduct && answers.campaignProduct !== 'other') {
      return [answers.campaignProduct];
    }
    return [];
  });

  useEffect(() => {
    const spreadsheetFile = (uploadedFiles || []).find((f) => {
      const name = String(f.name || f.originalName || '').toLowerCase();
      return name.endsWith('.xlsx') || name.endsWith('.xls') || name.endsWith('.csv');
    });

    if (answers.dataSource === 'sheet') {
      if (spreadsheetFile && spreadsheetFile.tempId) {
        setIsExtractingRecipients(true);
        setExtractError(null);
        aiApi.extractRecipients({
          tempId: spreadsheetFile.tempId,
          originalName: spreadsheetFile.name || spreadsheetFile.originalName,
          contentType: spreadsheetFile.contentType,
        })
          .then((res) => {
            if (res?.data) {
              setExtractedRecipients(res.data);
            }
          })
          .catch((err) => {
            setExtractError(err.response?.data?.message || err.message || 'Không thể đọc danh sách người nhận từ tệp');
          })
          .finally(() => {
            setIsExtractingRecipients(false);
          });
      } else if (isValidGoogleSheetUrl(sheetUrl)) {
        const timer = setTimeout(() => {
          setIsExtractingRecipients(true);
          setExtractError(null);
          aiApi.extractRecipients({
            sheetUrl: sheetUrl.trim(),
          })
            .then((res) => {
              if (res?.data) {
                setExtractedRecipients(res.data);
              }
            })
            .catch((err) => {
              setExtractError(err.response?.data?.message || err.message || 'Không thể đọc danh sách người nhận từ Google Sheet');
            })
            .finally(() => {
              setIsExtractingRecipients(false);
            });
        }, 500);
        return () => clearTimeout(timer);
      } else {
        setExtractedRecipients(null);
        setExtractError(null);
      }
    } else {
      setExtractedRecipients(null);
      setExtractError(null);
    }
  }, [uploadedFiles, answers.dataSource, sheetUrl]);

  const questions = data?.questions || [];
  const isWizardQuestion = questions.some((q) => q.wizardGate);
  const effectiveChannel = data?.channel || answers.channel || data?.wizardState?.channel || 'zalo';
  const isEmailChannel = effectiveChannel === 'email';
  const isZaloChannel = effectiveChannel === 'zalo' || effectiveChannel === 'zalo_personal' || effectiveChannel === 'zalo_group';
  const emailChoiceRequired = isEmailChannel && !isWizardQuestion;
  const emailTemplateRequired = isEmailChannel && emailChoice === 'existing';
  const manualRecipientsRequired = answers.dataSource === 'manual';
  const briefQuestion = questions.find((q) => q.inputType === 'campaign_brief' || q.wizardGate === 'campaignBrief');

  const isScheduleQuestion = (question) => question.wizardGate === 'schedule' || question.inputType === 'schedule';
  const isBriefQuestion = (question) => question.inputType === 'campaign_brief' || question.wizardGate === 'campaignBrief';

  const briefAnswers = {
    ...answers,
    sheetUrl,
    campaignProductIds: selectedProductIds,
    productName,
    productDescription,
    topicText,
  };

  let recipientChannelMismatch = false;
  let mismatchWarning = '';

  if (extractedRecipients && answers.dataSource === 'sheet') {
    const spreadsheetFile = (uploadedFiles || []).find((f) => {
      const name = String(f.name || f.originalName || '').toLowerCase();
      return name.endsWith('.xlsx') || name.endsWith('.xls') || name.endsWith('.csv');
    });
    const sourceName = spreadsheetFile ? `Tệp ${spreadsheetFile.name || spreadsheetFile.originalName}` : 'Google Sheet';

    if (isZaloChannel && (!extractedRecipients.phones || extractedRecipients.phones.length === 0)) {
      recipientChannelMismatch = true;
      mismatchWarning = `${sourceName} có ${extractedRecipients.rowCount} dòng nhưng không có cột số điện thoại. Chiến dịch Zalo cần SĐT để gửi. Bạn vui lòng tải tệp/sheet khác có cột SĐT, hoặc đổi kênh sang Email (${sourceName} có ${extractedRecipients.emails?.length || 0} email).`;
    } else if (isEmailChannel && (!extractedRecipients.emails || extractedRecipients.emails.length === 0)) {
      recipientChannelMismatch = true;
      mismatchWarning = `${sourceName} có ${extractedRecipients.rowCount} dòng nhưng không có cột email. Chiến dịch Email cần địa chỉ email để gửi. Bạn vui lòng tải tệp/sheet khác có cột email, hoặc đổi kênh sang Zalo (${sourceName} có ${extractedRecipients.phones?.length || 0} SĐT).`;
    }
  }

  let manualRecipientsError = null;
  if (manualRecipientsRequired && manualRecipients.trim().length > 0) {
    const rawItems = manualRecipients.split(/[\s,;\n]+/).map((s) => s.trim()).filter(Boolean);
    if (rawItems.length === 0) {
      manualRecipientsError = 'Vui lòng nhập ít nhất một người nhận.';
    } else {
      for (const item of rawItems) {
        if (isZaloChannel) {
          if (item.includes('@')) {
            manualRecipientsError = `Kênh Zalo cần số điện thoại. '${item}' là địa chỉ email.`;
            break;
          }
          const cleaned = item.replace(/[\s().-]/g, '');
          // Kiểm tra thiếu số 0 đầu: 9 chữ số bắt đầu bằng 3, 5, 7, 8, 9
          if (/^[35789]\d{8}$/.test(cleaned)) {
            manualRecipientsError = `Số ${item} thiếu số 0 đầu — ý bạn là 0${item}?`;
            break;
          }
          // Kiểm tra đầu số di động không hợp lệ
          if (/^0[0-246]\d{7,8}$/.test(cleaned)) {
            manualRecipientsError = `Số điện thoại '${item}' không hợp lệ (cần là số di động 10 chữ số đầu 03, 05, 07, 08, 09).`;
            break;
          }
          // Kiểm tra định dạng số di động Việt Nam hợp lệ
          if (!/^(?:\+?84|0)[35789]\d{8}$/.test(cleaned)) {
            manualRecipientsError = `Số điện thoại '${item}' không hợp lệ.`;
            break;
          }
        } else if (isEmailChannel) {
          const cleaned = item.replace(/[\s().-]/g, '');
          if (/^(?:\+?84|0)\d{8,11}$/.test(cleaned)) {
            manualRecipientsError = `Kênh Email cần địa chỉ email. '${item}' là số điện thoại.`;
            break;
          }
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(item)) {
            manualRecipientsError = `Email '${item}' không đúng định dạng.`;
            break;
          }
        }
      }
    }
  }

  const isCardActuallyShowingFiles = Boolean(
    isActive
    && uploadedFiles.length > 0
    && (
      (questions.some(isBriefQuestion) && answers.campaignBrief === 'attached_file')
      || (questions.some((q) => q.id === 'dataSource') && answers.dataSource === 'sheet')
    )
  );

  useEffect(() => {
    if (isActive && onShowingFilesChange) {
      onShowingFilesChange(isCardActuallyShowingFiles);
    }
    return () => {
      if (isActive && onShowingFilesChange) {
        onShowingFilesChange(false);
      }
    };
  }, [isActive, isCardActuallyShowingFiles, onShowingFilesChange]);

  if (!questions.length) return null;

  const isQuestionAnswered = (question) => {
    if (isScheduleQuestion(question)) {
      if (!answers[question.id]) return false;
      if (answers[question.id] === 'drip') {
        const days = Number(answers.scheduleDays);
        const slotsPerDay = Number(answers.scheduleSlotsPerDay);
        return days >= 1 && days <= 30 && slotsPerDay >= 1 && slotsPerDay <= 5;
      }
      return true;
    }
    if (isBriefQuestion(question)) {
      return isCampaignBriefAnswersValid(briefAnswers, question);
    }
    if (question.id === 'dataSource') {
      if (answers.dataSource === 'sheet') {
        return isValidGoogleSheetUrl(sheetUrl) || (uploadedFiles && uploadedFiles.length > 0);
      }
      if (answers.dataSource === 'manual') {
        return manualRecipients.trim().length > 0 && !manualRecipientsError;
      }
    }
    return Boolean(answers[question.id]);
  };

  /**
   * "Dùng dữ liệu từ file đính kèm": bắt buộc có tệp đính kèm.
   * "File Excel / Google Sheet": có thể dán link Google Sheet hợp lệ HOẶC tải tệp đính kèm.
   */
  const attachedFileRequired = questions.some(isBriefQuestion)
    && answers.campaignBrief === 'attached_file';

  const sheetSourceRequired = answers.dataSource === 'sheet';
  const hasValidSheetUrl = isValidGoogleSheetUrl(sheetUrl);
  const hasUploadedFile = uploadedFiles && uploadedFiles.length > 0;
  const sheetSourceValid = !sheetSourceRequired || hasValidSheetUrl || hasUploadedFile;

  const allAnswered =
    data.questions.every(isQuestionAnswered) &&
    (!emailChoiceRequired || emailChoice !== null) &&
    (!emailTemplateRequired || emailTemplateName.trim().length > 0) &&
    (!manualRecipientsRequired || (manualRecipients.trim().length > 0 && !manualRecipientsError)) &&
    (!attachedFileRequired || hasUploadedFile) &&
    sheetSourceValid &&
    !recipientChannelMismatch &&
    !manualRecipientsError &&
    !extractError;

  const toggleProduct = (productId) => {
    if (productId === 'other') {
      setSelectedProductIds([]);
      pick('campaignProduct', 'other');
      return;
    }
    if (answers.campaignProduct === 'other') {
      setProductName('');
      setProductDescription('');
    }
    setSelectedProductIds((prev) => {
      const exists = prev.includes(productId);
      const next = exists ? prev.filter((id) => id !== productId) : [...prev, productId];
      setAnswers((a) => ({
        ...a,
        campaignProductIds: next,
        campaignProduct: next.length === 1 ? next[0] : (next.length > 1 ? next[0] : undefined),
      }));
      return next;
    });
  };

  const pick = (qId, val) => setAnswers((prev) => {
    const next = { ...prev, [qId]: val };
    if (qId === 'schedule' && val === 'drip') {
      const scheduleQuestion = data.questions.find((question) => question.id === 'schedule');
      next.scheduleDays = prev.scheduleDays || String(scheduleQuestion?.defaults?.days || 3);
      next.scheduleSlotsPerDay = prev.scheduleSlotsPerDay || String(scheduleQuestion?.defaults?.slotsPerDay || 1);
    }
    if (qId === 'campaignBrief') {
      delete next.campaignProduct;
      delete next.campaignProductIds;
      setSelectedProductIds([]);
      setProductSearchQuery('');
      setProductName('');
      setProductDescription('');
      setTopicText('');
    }
    if (qId === 'campaignProduct' && val !== 'other') {
      setProductName('');
      setProductDescription('');
    }
    return next;
  });

  const scheduleQuestion = data.questions.find((q) => isScheduleQuestion(q));
  const dripDays = Number(answers.scheduleDays);
  const dripSlotsPerDay = Number(answers.scheduleSlotsPerDay);
  const isDripSchedule = scheduleQuestion && answers[scheduleQuestion.id] === 'drip';
  const otherNameInvalid = answers.campaignProduct === 'other' && !isProductNameValid(productName);
  const otherDescInvalid = answers.campaignProduct === 'other' && !isProductDescriptionValid(productDescription);
  const topicInvalid = answers.campaignBrief === 'custom_topic' && topicText.trim().length > 0 && !isTopicTextValid(topicText);

  const submitLabel = (() => {
    if (!allAnswered) {
      if (briefQuestion && answers.campaignBrief === 'single_product' && answers.campaignProduct === 'other' && otherNameInvalid) {
        return productName.trim().length === 0
          ? (t('aiChatbot.otherProductNameRequired') || 'Nhập tên sản phẩm')
          : (t('aiChatbot.otherProductNameLength') || 'Tên sản phẩm 2–160 ký tự');
      }
      if (briefQuestion && answers.campaignBrief === 'custom_topic' && !isTopicTextValid(topicText)) {
        return t('aiChatbot.campaignTopicRequired') || 'Nhập chủ đề / mục đích (2–500 ký tự)';
      }
      if (attachedFileRequired && uploadedFiles.length === 0) {
        return t('aiChatbot.attachFileRequired') || 'Đính kèm file để tiếp tục';
      }
      return t('aiChatbot.selectAllAbove');
    }
    if (isDripSchedule && dripDays >= 1 && dripSlotsPerDay >= 1) {
      return t('aiChatbot.wizardScheduleContinueDrip', {
        days: dripDays,
        slots: dripSlotsPerDay,
      }) || `Tiếp tục — ${dripDays} ngày, ${dripSlotsPerDay} tin/ngày`;
    }
    if (scheduleQuestion && answers[scheduleQuestion.id] === 'once') {
      return t('aiChatbot.wizardScheduleContinueOnce') || 'Tiếp tục — Gửi một lần';
    }
    if (briefQuestion) {
      return t('aiChatbot.campaignBriefContinue') || 'Tiếp tục';
    }
    return t('aiChatbot.createCampaignWithOptions');
  })();

  const handleSubmit = () => {
    if (!allAnswered) return;
    const lines = data.questions.map((q) => {
      if (isScheduleQuestion(q)) {
        if (answers[q.id] === 'once') return `${q.label}: Gửi một lần`;
        return `${q.label}: ${answers.scheduleDays} ngày, mỗi ngày ${answers.scheduleSlotsPerDay} tin`;
      }
      if (isBriefQuestion(q)) {
        return buildCampaignBriefSummaryLine(briefAnswers, q, t);
      }
      const opt = q.options.find((o) => o.value === answers[q.id]);
      return q.id === 'dataSource' && answers[q.id] === 'manual'
        ? `${q.label} ${opt?.label || answers[q.id]}`
        : `${q.label} ${opt?.label || answers[q.id]}`;
    });
    if (isEmailChannel) {
      if (emailChoice === 'existing') {
        lines.push(`Nội dung email: Dùng mẫu email có sẵn tên "${emailTemplateName.trim()}"`);
      } else {
        lines.push('Nội dung email: Tạo nội dung mới bằng AI');
      }
    }
    onSubmit(lines.join('\n'), {
      ...briefAnswers,
      emailChoice,
      emailTemplateName: emailTemplateName.trim(),
      directRecipients: manualRecipients.trim(),
      extractedRecipients,
    });
  };

  return (
    <div className={`mt-3 bg-white dark:bg-dk-surface border border-[#ECE6DC] dark:border-dk-border rounded-3xl p-5 shadow-sm space-y-4 ${isActive ? '' : 'opacity-60 pointer-events-none'}`}>
      <div className="flex items-center gap-2">
        <span className="w-2 h-2 rounded-full bg-[#E85A1B] shrink-0" aria-hidden="true" />
        <span className="font-semibold text-[11px] uppercase tracking-[0.12em] text-[#E85A1B] dark:text-orange-400">
          {t('aiChatbot.designCampaign')}
        </span>
      </div>

      {data.campaignName && (
        <p className="font-editorial text-lg font-semibold text-[#2C2825] dark:text-dk-text">{data.campaignName}</p>
      )}

      {data.questions.map((q) => (
        <div key={q.id}>
          <p className="text-xs font-semibold text-[#57514A] dark:text-dk-text2 mb-2">{q.label}</p>
          <div className="flex flex-wrap gap-2">
            {q.options.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => pick(q.id, opt.value)}
                className={`max-w-full px-4 py-2 rounded-full text-left text-xs font-semibold border transition-all ${
                  answers[q.id] === opt.value
                    ? 'bg-[#E85A1B] text-white border-[#E85A1B] shadow-sm'
                    : 'bg-[#FBF8F3] dark:bg-dk-raised text-[#2C2825] dark:text-dk-text border-[#ECE6DC] dark:border-dk-border hover:border-[#F5CBB6] hover:text-[#E85A1B]'
                }`}
              >
                <span className="font-semibold">{opt.label}</span>
                {opt.description && (
                  <span className={`mt-0.5 block text-[10px] leading-snug ${
                    answers[q.id] === opt.value ? 'text-orange-50' : 'text-slate-500 dark:text-dk-text2'
                  }`}
                  >
                    {opt.description}
                  </span>
                )}
              </button>
            ))}
          </div>
          {isBriefQuestion(q) && answers.campaignBrief === 'single_product' && (
            <div className="mt-3 space-y-2 rounded-xl border border-orange-200 dark:border-orange-800 bg-white dark:bg-dk-surface p-3">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-semibold text-orange-800 dark:text-orange-300">
                  {t('aiChatbot.campaignPickProduct') || 'Chọn sản phẩm / khóa học:'}
                </p>
                {selectedProductIds.length > 0 && (
                  <span className="text-[10px] font-medium bg-orange-100 dark:bg-orange-950/40 text-orange-700 dark:text-orange-300 px-2 py-0.5 rounded-full">
                    Đã chọn {selectedProductIds.length}
                  </span>
                )}
              </div>

              {/* Search bar */}
              {(q.courseOptions || []).length > 3 && (
                <div className="relative">
                  <HiOutlineSearch className="absolute left-2.5 top-2.5 w-3.5 h-3.5 text-slate-400 dark:text-dk-muted" />
                  <input
                    type="text"
                    value={productSearchQuery}
                    onChange={(e) => setProductSearchQuery(e.target.value)}
                    placeholder="Tìm kiếm sản phẩm..."
                    className="w-full text-xs rounded-xl border border-slate-200 dark:border-dk-border bg-slate-50 dark:bg-dk-inset pl-8 pr-3 py-1.5 text-slate-700 dark:text-dk-text placeholder-slate-400 dark:placeholder-dk-muted focus:bg-white dark:focus:bg-dk-raised focus:outline-none focus:ring-2 focus:ring-orange-300 dark:focus:ring-orange-700"
                  />
                  {productSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setProductSearchQuery('')}
                      className="absolute right-2.5 top-2 text-slate-400 dark:text-dk-muted hover:text-slate-600 dark:hover:text-dk-text2 text-xs"
                    >
                      ✕
                    </button>
                  )}
                </div>
              )}

              {/* Product list */}
              <div className="max-h-60 overflow-y-auto space-y-1.5 pr-1">
                {(() => {
                  const filtered = (q.courseOptions || []).filter((opt) => {
                    if (opt.value === 'other') return true;
                    if (!productSearchQuery.trim()) return true;
                    return foldDiacritics(opt.label).includes(foldDiacritics(productSearchQuery));
                  });

                  const catalogFiltered = filtered.filter((opt) => opt.value !== 'other');
                  const otherOption = (q.courseOptions || []).find((opt) => opt.value === 'other');

                  if (productSearchQuery.trim() && catalogFiltered.length === 0) {
                    return (
                      <div className="text-center py-3 text-xs text-slate-500 dark:text-dk-text2">
                        Không khớp «{productSearchQuery}».{' '}
                        <button
                          type="button"
                          onClick={() => setProductSearchQuery('')}
                          className="text-orange-600 dark:text-orange-400 hover:underline font-medium"
                        >
                          Xóa tìm kiếm
                        </button>
                      </div>
                    );
                  }

                  return (
                    <>
                      <div className="flex flex-wrap gap-2">
                        {catalogFiltered.map((opt) => {
                          const isSelected = selectedProductIds.includes(opt.value);
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() => toggleProduct(opt.value)}
                              className={`px-3 py-2 rounded-xl text-xs font-medium border transition-all flex items-center gap-1.5 ${
                                isSelected
                                  ? 'bg-orange-500 text-white border-orange-500 shadow-sm'
                                  : 'bg-white dark:bg-dk-surface text-slate-600 dark:text-dk-text2 border-slate-200 dark:border-dk-border hover:border-orange-300 dark:hover:border-orange-700 hover:bg-orange-50 dark:hover:bg-orange-950/60'
                              }`}
                            >
                              {isSelected && <HiOutlineCheck className="w-3.5 h-3.5 shrink-0" />}
                              <span>{opt.label}</span>
                            </button>
                          );
                        })}
                      </div>

                      {otherOption && (
                        <div className="pt-2 border-t border-slate-100 dark:border-dk-border">
                          <button
                            type="button"
                            onClick={() => toggleProduct('other')}
                            className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-all ${
                              answers.campaignProduct === 'other'
                                ? 'bg-orange-500 text-white border-orange-500 shadow-sm'
                                : 'bg-white dark:bg-dk-surface text-slate-600 dark:text-dk-text2 border-slate-200 dark:border-dk-border hover:border-orange-300 dark:hover:border-orange-700 hover:bg-orange-50 dark:hover:bg-orange-950/60'
                            }`}
                          >
                            {otherOption.label || 'Khác'}
                          </button>
                        </div>
                      )}
                    </>
                  );
                })()}
              </div>

              {answers.campaignProduct === 'other' && (
                <div className="space-y-2 pt-2 border-t border-orange-100 dark:border-orange-800">
                  <input
                    type="text"
                    value={productName}
                    onChange={(e) => setProductName(e.target.value)}
                    placeholder={t('aiChatbot.otherProductNamePlaceholder')}
                    maxLength={PRODUCT_NAME_MAX}
                    className="w-full text-xs rounded-xl border border-orange-200 dark:border-orange-800 bg-white dark:bg-dk-inset px-3 py-2 text-slate-700 dark:text-dk-text placeholder-slate-400 dark:placeholder-dk-muted focus:outline-none focus:ring-2 focus:ring-orange-300 dark:focus:ring-orange-700"
                  />
                  {otherNameInvalid && (
                    <p className="text-[10px] text-amber-600 dark:text-amber-400">
                      {productName.trim().length === 0
                        ? t('aiChatbot.otherProductNameRequired')
                        : t('aiChatbot.otherProductNameLength')}
                    </p>
                  )}
                  <textarea
                    value={productDescription}
                    onChange={(e) => setProductDescription(e.target.value)}
                    placeholder={t('aiChatbot.otherProductDescPlaceholder')}
                    rows={2}
                    maxLength={PRODUCT_DESC_MAX}
                    className="w-full text-xs rounded-xl border border-orange-200 dark:border-orange-800 bg-white dark:bg-dk-inset px-3 py-2 text-slate-700 dark:text-dk-text placeholder-slate-400 dark:placeholder-dk-muted resize-none focus:outline-none focus:ring-2 focus:ring-orange-300 dark:focus:ring-orange-700"
                  />
                  {otherDescInvalid && (
                    <p className="text-[10px] text-amber-600 dark:text-amber-400">{t('aiChatbot.otherProductDescLength')}</p>
                  )}
                </div>
              )}
            </div>
          )}
          {isBriefQuestion(q) && answers.campaignBrief === 'custom_topic' && (
            <div className="mt-3 rounded-xl border border-orange-200 dark:border-orange-800 bg-white dark:bg-dk-surface p-3">
              <textarea
                value={topicText}
                onChange={(e) => setTopicText(e.target.value)}
                placeholder={t('aiChatbot.campaignTopicPlaceholder') || 'Ví dụ: Email cảm ơn sau mua hàng, thông báo nghỉ lễ…'}
                rows={3}
                maxLength={TOPIC_MAX}
                className="w-full text-xs rounded-xl border border-orange-200 dark:border-orange-800 bg-white dark:bg-dk-inset px-3 py-2 text-slate-700 dark:text-dk-text placeholder-slate-400 dark:placeholder-dk-muted resize-none focus:outline-none focus:ring-2 focus:ring-orange-300 dark:focus:ring-orange-700"
              />
              {topicInvalid && (
                <p className="mt-1 text-[10px] text-amber-600 dark:text-amber-400">
                  {t('aiChatbot.campaignTopicLength') || 'Chủ đề cần từ 2 đến 500 ký tự'}
                </p>
              )}
            </div>
          )}
          {isBriefQuestion(q) && answers.campaignBrief === 'multiple_products' && (
            <p className="mt-2 text-[11px] text-slate-500 dark:text-dk-text2">
              {t('aiChatbot.campaignMultipleHint') || 'Sẽ dùng danh sách sản phẩm hiện có trong tài khoản để soạn nội dung.'}
            </p>
          )}
          {isBriefQuestion(q) && answers.campaignBrief === 'attached_file' && (
            <div className="mt-3 rounded-xl border border-orange-200 dark:border-orange-800 bg-orange-50 dark:bg-orange-950/40 p-4 flex flex-col items-center justify-center text-center">
              <p className="text-xs text-orange-800 dark:text-orange-300 leading-relaxed mb-3">
                Bạn có thể bấm nút bên dưới để chọn file (Excel, Word, PDF...) chứa danh sách sản phẩm hoặc nội dung chiến dịch.
              </p>
              <button
                type="button"
                onClick={onAttachClick}
                className="flex items-center gap-2 px-4 py-2 bg-orange-100 dark:bg-orange-900/30 hover:bg-orange-200 dark:hover:bg-orange-900/50 text-orange-800 dark:text-orange-300 text-sm font-medium rounded-lg transition-colors border border-orange-300 dark:border-orange-700 shadow-sm"
              >
                <HiOutlinePaperClip className="w-4 h-4" />
                Chọn file đính kèm
              </button>
              {uploadedFiles && uploadedFiles.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2 justify-center">
                  {uploadedFiles.map((f, i) => (
                    <div key={i} className="flex items-center gap-1.5 px-2.5 py-1 bg-white dark:bg-dk-surface border border-orange-200 dark:border-orange-800 rounded-lg text-xs text-orange-900 dark:text-orange-300 font-medium shadow-xs">
                      <HiOutlineDocumentText className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400 shrink-0" />
                      <span className="truncate max-w-[180px]">{f.name || f.originalName}</span>
                      {onRemoveFile && (
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); onRemoveFile(i); }}
                          className="text-orange-400 hover:text-red-500 dark:hover:text-red-400 ml-1 p-0.5 rounded transition-colors"
                          title="Gỡ file"
                        >
                          <HiOutlineX className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
          {q.id === 'dataSource' && answers[q.id] === 'sheet' && (
            <div className="mt-3 rounded-xl border border-orange-200 dark:border-orange-800 bg-orange-50 dark:bg-orange-950/40 p-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-orange-900 dark:text-orange-300 mb-1">
                  Dán link Google Sheet:
                </label>
                <input
                  type="url"
                  value={sheetUrl}
                  onChange={(e) => setSheetUrl(e.target.value)}
                  placeholder="https://docs.google.com/spreadsheets/d/..."
                  className="w-full text-xs rounded-xl border border-orange-200 dark:border-orange-800 bg-white dark:bg-dk-inset px-3 py-2 text-slate-700 dark:text-dk-text placeholder-slate-400 dark:placeholder-dk-muted focus:outline-none focus:ring-2 focus:ring-orange-300 dark:focus:ring-orange-700"
                />
                {sheetUrl.trim().length > 0 && !hasValidSheetUrl && (
                  <p className="mt-1 text-[10px] text-amber-600 dark:text-amber-400">
                    Link không đúng định dạng Google Sheet (cần có dạng https://docs.google.com/spreadsheets/...)
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2">
                <div className="h-px bg-orange-200 dark:bg-orange-900/40 flex-1" />
                <span className="text-[10px] font-semibold text-orange-600 dark:text-orange-400 uppercase">HOẶC</span>
                <div className="h-px bg-orange-200 dark:bg-orange-900/40 flex-1" />
              </div>
              <div className="flex flex-col items-center justify-center text-center">
                <p className="text-xs text-orange-800 dark:text-orange-300 leading-relaxed mb-2">
                  Tải lên tệp bảng tính (.xlsx, .xls, .csv) chứa danh sách người nhận:
                </p>
                <button
                  type="button"
                  onClick={onAttachClick}
                  className="flex items-center gap-2 px-4 py-2 bg-orange-100 dark:bg-orange-900/30 hover:bg-orange-200 dark:hover:bg-orange-900/50 text-orange-800 dark:text-orange-300 text-sm font-medium rounded-lg transition-colors border border-orange-300 dark:border-orange-700 shadow-sm"
                >
                  <HiOutlinePaperClip className="w-4 h-4" />
                  Chọn file đính kèm
                </button>
                <p className="text-xs text-gray-500 dark:text-dk-text2 mt-2 max-w-sm leading-relaxed">
                  {t('aiChatbot.uploadFreezesList')}
                </p>
                {uploadedFiles && uploadedFiles.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2 justify-center">
                    {uploadedFiles.map((f, i) => (
                      <div key={i} className="flex items-center gap-1.5 px-2.5 py-1 bg-white dark:bg-dk-surface border border-orange-200 dark:border-orange-800 rounded-lg text-xs text-orange-900 dark:text-orange-300 font-medium shadow-xs">
                        <HiOutlineDocumentText className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400 shrink-0" />
                        <span className="truncate max-w-[180px]">{f.name || f.originalName}</span>
                        {onRemoveFile && (
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); onRemoveFile(i); }}
                            className="text-orange-400 hover:text-red-500 dark:hover:text-red-400 ml-1 p-0.5 rounded transition-colors"
                            title="Gỡ file"
                          >
                            <HiOutlineX className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
                {isExtractingRecipients && (
                  <p className="mt-2 text-xs text-orange-700 dark:text-orange-300 animate-pulse">
                    Đang đọc danh sách người nhận từ tệp / Google Sheet...
                  </p>
                )}
                {extractError && (
                  <p className="mt-2 text-xs text-red-600 dark:text-red-400 font-medium bg-red-50 dark:bg-red-950/40 p-2 rounded-lg border border-red-200 dark:border-red-800">
                    {extractError}
                  </p>
                )}
                {recipientChannelMismatch && (
                  <div className="mt-2 p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 rounded-xl text-left text-xs text-amber-900 dark:text-amber-300 flex items-start gap-2">
                    <HiOutlineExclamationCircle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold">{t('aiChatbot.recipientColumnMismatchTitle') || 'Thiếu cột dữ liệu cần thiết cho kênh gửi'}</p>
                      <p className="mt-1 text-[11px] leading-relaxed">{mismatchWarning}</p>
                    </div>
                  </div>
                )}
                {extractedRecipients && !recipientChannelMismatch && (
                  <div className="mt-3 p-3 bg-white dark:bg-dk-surface border border-orange-200 dark:border-orange-800 rounded-xl text-left w-full space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-green-700 dark:text-green-300 flex items-center gap-1.5">
                        <HiOutlineCheck className="w-4 h-4 text-green-600 dark:text-green-400" />
                        Đã đọc {extractedRecipients.rowCount} người nhận ({extractedRecipients.emails?.length || 0} email, {extractedRecipients.phones?.length || 0} SĐT)
                      </span>
                      {extractedRecipients.sampleRows?.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setShowSampleRows((v) => !v)}
                          className="text-[11px] text-orange-600 dark:text-orange-400 hover:underline font-medium"
                        >
                          {showSampleRows ? 'Ẩn' : `Xem trước ${Math.min(5, extractedRecipients.sampleRows.length)} dòng`}
                        </button>
                      )}
                    </div>
                    {showSampleRows && extractedRecipients.sampleRows?.length > 0 && (
                      <div className="border border-slate-200 dark:border-dk-border rounded-lg overflow-x-auto text-[11px] bg-slate-50 dark:bg-dk-raised p-1.5 space-y-1">
                        {extractedRecipients.sampleRows.map((row, idx) => (
                          <div key={idx} className="flex gap-2 text-slate-700 dark:text-dk-text">
                            <span className="font-mono text-slate-400 dark:text-dk-muted">{idx + 1}.</span>
                            {row.name && <span className="font-medium">{row.name}</span>}
                            {row.email && <span className="text-blue-600 dark:text-blue-400">{row.email}</span>}
                            {row.phone && <span className="text-green-600 dark:text-green-400">{row.phone}</span>}
                          </div>
                        ))}
                      </div>
                    )}
                    {/*
                      Dòng bị loại phải nói thành lời. Trước đây chỉ hiện số đọc ĐƯỢC, nên một ô
                      gõ nhầm dấu phẩy làm mất người nhận mà không ai biết — người dùng tưởng bộ
                      đọc tệp hỏng. Bug thật 25/08/2026.
                    */}
                    {extractedRecipients.skipped > 0 && (
                      <div className="rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 px-2.5 py-2 text-[11px] text-amber-900 dark:text-amber-300">
                        <p className="font-semibold">
                          Bỏ qua {extractedRecipients.skipped} dòng không dùng được
                        </p>
                        {extractedRecipients.skippedSamples?.length > 0 && (
                          <ul className="mt-1 space-y-0.5">
                            {extractedRecipients.skippedSamples.map((item, idx) => (
                              <li key={idx} className="flex gap-1.5">
                                <span className="text-amber-500 dark:text-amber-400">•</span>
                                <span className="break-all">
                                  {item.row ? `Dòng ${item.row}: ` : ''}
                                  {item.value ? (
                                    <code className="rounded bg-amber-100 dark:bg-amber-950/40 px-1 font-mono">{item.value}</code>
                                  ) : (
                                    'không có email/SĐT'
                                  )}
                                  {item.reason === 'email_invalid' && ' — email sai định dạng'}
                                  {item.reason === 'phone_invalid' && ' — SĐT sai định dạng'}
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                        {extractedRecipients.skipped > (extractedRecipients.skippedSamples?.length || 0) && (
                          <p className="mt-1 text-amber-700 dark:text-amber-300">
                            …và {extractedRecipients.skipped - (extractedRecipients.skippedSamples?.length || 0)} dòng khác.
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
          {isScheduleQuestion(q) && answers[q.id] === 'drip' && (
            <div className="mt-3 rounded-xl border border-orange-200 dark:border-orange-800 bg-white dark:bg-dk-surface p-3">
              <p className="mb-2 text-xs font-semibold text-orange-800 dark:text-orange-300">
                {t('aiChatbot.wizardScheduleDripHint') || 'Chọn số ngày và số tin mỗi ngày cho chuỗi gửi:'}
              </p>
              <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-dk-text2">
                  {t('aiChatbot.wizardScheduleDays') || 'Số ngày'}
                </span>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={answers.scheduleDays || ''}
                  onChange={(event) => setAnswers((prev) => ({ ...prev, scheduleDays: event.target.value }))}
                  className="w-full rounded-xl border border-slate-200 dark:border-dk-border bg-white dark:bg-dk-inset px-3 py-2 text-sm text-slate-700 dark:text-dk-text dark:placeholder-dk-muted focus:border-orange-400 focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-dk-text2">
                  {t('aiChatbot.wizardScheduleSlotsPerDay') || 'Số tin mỗi ngày'}
                </span>
                <input
                  type="number"
                  min={1}
                  max={5}
                  value={answers.scheduleSlotsPerDay || ''}
                  onChange={(event) => setAnswers((prev) => ({ ...prev, scheduleSlotsPerDay: event.target.value }))}
                  className="w-full rounded-xl border border-slate-200 dark:border-dk-border bg-white dark:bg-dk-inset px-3 py-2 text-sm text-slate-700 dark:text-dk-text dark:placeholder-dk-muted focus:border-orange-400 focus:outline-none"
                />
              </label>
              </div>
            </div>
          )}
          {q.id === 'dataSource' && answers[q.id] === 'manual' && (
            <div className="mt-3 rounded-xl border border-orange-200 dark:border-orange-800 bg-white dark:bg-dk-surface p-3">
              <label className="block text-xs font-semibold text-slate-700 dark:text-dk-text">
                {t('aiChatbot.manualRecipientsLabel') || 'Email hoặc số điện thoại người nhận'}
                <textarea
                  value={manualRecipients}
                  onChange={(event) => setManualRecipients(event.target.value)}
                  rows={4}
                  placeholder={t('aiChatbot.manualRecipientsPlaceholder') || 'Dán mỗi email hoặc số điện thoại trên một dòng'}
                  className="mt-2 w-full resize-none rounded-lg border border-slate-200 dark:border-dk-border dark:bg-dk-inset px-3 py-2 text-xs font-normal text-slate-700 dark:text-dk-text dark:placeholder-dk-muted focus:border-orange-400 focus:outline-none"
                />
              </label>
              {manualRecipientsError && (
                <p className="mt-2 text-xs text-red-600 dark:text-red-400 font-medium bg-red-50 dark:bg-red-950/40 p-2 rounded-lg border border-red-200 dark:border-red-800">
                  {manualRecipientsError}
                </p>
              )}
            </div>
          )}
        </div>
      ))}

      {isEmailChannel && !isWizardQuestion && (
        <div>
          <p className="text-xs font-semibold text-slate-600 dark:text-dk-text2 mb-2">{t('aiChatbot.emailContent')}</p>
          <div className="flex flex-wrap gap-2">
            {[
              { value: 'new', label: t('aiChatbot.createNewContent') },
              { value: 'existing', label: t('aiChatbot.useExistingTemplate') },
            ].map(opt => (
              <button
                key={opt.value}
                onClick={() => setEmailChoice(opt.value)}
                className={`px-3 py-2 rounded-xl text-xs font-medium border transition-all ${
                  emailChoice === opt.value
                    ? 'bg-orange-500 text-white border-orange-500 shadow-sm'
                    : 'bg-white dark:bg-dk-surface text-slate-600 dark:text-dk-text2 border-slate-200 dark:border-dk-border hover:border-orange-300 dark:hover:border-orange-700 hover:bg-orange-50 dark:hover:bg-orange-950/60'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          {emailChoice === 'existing' && (
            <input
              type="text"
              placeholder={t('aiChatbot.enterEmailTemplateName')}
              value={emailTemplateName}
              onChange={e => setEmailTemplateName(e.target.value)}
              className="mt-2 w-full px-3 py-2 text-xs border border-orange-200 dark:border-orange-800 rounded-xl bg-white dark:bg-dk-inset dark:text-dk-text focus:outline-none focus:border-orange-400 placeholder-slate-400 dark:placeholder-dk-muted"
            />
          )}
        </div>
      )}

      <button
        onClick={handleSubmit}
        disabled={!allAnswered}
        className="w-full py-2.5 rounded-full text-sm font-semibold transition-all disabled:bg-[#F3EFE8] dark:disabled:bg-dk-raised disabled:text-[#A39B91] dark:disabled:text-dk-muted disabled:cursor-not-allowed bg-[#E85A1B] hover:bg-[#D14C12] text-white shadow-sm disabled:shadow-none"
      >
        {allAnswered ? `✓ ${submitLabel}` : submitLabel}
      </button>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="mt-2 w-full text-center text-xs text-slate-500 dark:text-dk-text2 hover:text-slate-700 dark:hover:text-dk-text py-1 transition-colors"
        >
          {t('aiChatbot.wizardDismiss') || 'Không phải, tôi chỉ hỏi thôi'}
        </button>
      )}
    </div>
  );
};

// Ask landing details card - hỏi gộp thông tin để tạo landing page
export const AskLandingDetailsCard = ({ data, onSubmit, isActive = true, t }) => {
  // formFields mặc định 'basic' — không bắt buộc thay đổi
  const [answers, setAnswers] = useState({ formFields: 'basic' });
  const [customFieldsText, setCustomFieldsText] = useState('');
  const [productName, setProductName] = useState('');
  const [productDescription, setProductDescription] = useState('');
  if (!data?.questions?.length) return null;

  const allAnswered = data.questions.every(q => answers[q.id]);
  const otherName = productName.trim();
  const otherDesc = productDescription.trim();
  const otherNameInvalid = answers.product === 'other' && !isOtherProductNameValid(otherName);
  const otherDescInvalid = answers.product === 'other' && !isOtherProductDescriptionValid(otherDesc);
  const canSubmit = allAnswered
    && (answers.formFields !== 'custom' || customFieldsText.trim().length > 0)
    && !otherNameInvalid
    && !otherDescInvalid;

  const pick = (qId, val) => {
    setAnswers((prev) => ({ ...prev, [qId]: val }));
    if (qId === 'product' && val !== 'other') {
      setProductName('');
      setProductDescription('');
    }
  };

  const handleSubmit = () => {
    if (!canSubmit) return;
    const lines = data.questions.map(q => {
      const opt = q.options.find(o => o.value === answers[q.id]);
      if (q.id === 'product' && answers.product === 'other') {
        const desc = productDescription.trim();
        return `${q.label} ${productName.trim()}${desc ? ` — ${desc}` : ''}`;
      }
      return `${q.label} ${opt?.label || answers[q.id]}`;
    });
    if (answers.formFields === 'extended') {
      lines.push('Form thu thập thêm: Nghề nghiệp (occupation) và Lĩnh vực quan tâm (interestArea)');
    } else if (answers.formFields === 'custom' && customFieldsText.trim()) {
      lines.push(`Form thu thập thêm các trường tùy chỉnh: ${customFieldsText.trim()}`);
    }
    onSubmit(lines.join('\n'), {
      ...answers,
      customFields: customFieldsText.trim(),
      productName: answers.product === 'other' ? productName.trim() : undefined,
      productDescription: answers.product === 'other' ? (productDescription.trim() || undefined) : undefined,
    });
  };

  return (
    <div className={`mt-4 bg-[#FBF8F3] dark:bg-indigo-950/30 border border-[#ECE6DC] dark:border-indigo-800 rounded-2xl p-4 space-y-4 ${isActive ? '' : 'opacity-60 pointer-events-none'}`}>
      <div className="flex items-center gap-2">
        <HiOutlineGlobeAlt className="w-5 h-5 text-indigo-500 dark:text-indigo-400" />
        <span className="font-black text-[10px] uppercase tracking-[0.2em] text-indigo-600 dark:text-indigo-400">
          {t('aiChatbot.designLandingPage')}
        </span>
      </div>

      {data.pageTitle && (
        <p className="text-sm font-bold text-slate-800 dark:text-dk-text">{data.pageTitle}</p>
      )}

      {data.questions.map(q => (
        <div key={q.id}>
          <p className="text-xs font-semibold text-slate-600 dark:text-dk-text2 mb-2">{q.label}</p>
          <div className="flex flex-wrap gap-2">
            {q.options.map(opt => (
              <button
                key={opt.value}
                onClick={() => pick(q.id, opt.value)}
                className={`px-3 py-2 rounded-xl text-xs font-medium border transition-all ${
                  answers[q.id] === opt.value
                    ? 'bg-indigo-500 text-white border-indigo-500 shadow-sm'
                    : 'bg-white dark:bg-dk-surface text-slate-600 dark:text-dk-text2 border-slate-200 dark:border-dk-border hover:border-indigo-300 dark:hover:border-indigo-700 hover:bg-indigo-50 dark:hover:bg-indigo-950/60'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          {q.id === 'product' && answers.product === 'other' && (
            <div className="mt-2 space-y-2">
              <div>
                <input
                  type="text"
                  value={productName}
                  onChange={(e) => setProductName(e.target.value)}
                  placeholder={t('aiChatbot.otherProductNamePlaceholder')}
                  maxLength={160}
                  className="w-full text-xs rounded-xl border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-dk-inset px-3 py-2 text-slate-700 dark:text-dk-text placeholder-slate-400 dark:placeholder-dk-muted focus:outline-none focus:ring-2 focus:ring-indigo-300 dark:focus:ring-indigo-700"
                />
                {otherNameInvalid && (
                  <p className="text-[10px] text-amber-600 dark:text-amber-400 mt-1">
                    {otherName.length === 0
                      ? t('aiChatbot.otherProductNameRequired')
                      : t('aiChatbot.otherProductNameLength')}
                  </p>
                )}
              </div>
              <textarea
                value={productDescription}
                onChange={(e) => setProductDescription(e.target.value)}
                placeholder={t('aiChatbot.otherProductDescPlaceholder')}
                rows={2}
                maxLength={2000}
                className="w-full text-xs rounded-xl border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-dk-inset px-3 py-2 text-slate-700 dark:text-dk-text placeholder-slate-400 dark:placeholder-dk-muted resize-none focus:outline-none focus:ring-2 focus:ring-indigo-300 dark:focus:ring-indigo-700"
              />
              {otherDescInvalid && (
                <p className="text-[10px] text-amber-600 dark:text-amber-400">{t('aiChatbot.otherProductDescLength')}</p>
              )}
            </div>
          )}
        </div>
      ))}

      {/* Câu hỏi cố định: form fields — luôn hiển thị */}
      <div className="pt-1 border-t border-indigo-100 dark:border-indigo-800">
        <p className="text-xs font-semibold text-slate-600 dark:text-dk-text2 mb-1">{t('aiChatbot.formFieldsLabel')}</p>
        <p className="text-[10px] text-slate-400 dark:text-dk-muted mb-2">{t('aiChatbot.formFieldsDefault')}</p>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => pick('formFields', 'basic')}
            className={`px-3 py-2 rounded-xl text-xs font-medium border transition-all ${
              answers.formFields === 'basic'
                ? 'bg-indigo-500 text-white border-indigo-500 shadow-sm'
                : 'bg-white dark:bg-dk-surface text-slate-600 dark:text-dk-text2 border-slate-200 dark:border-dk-border hover:border-indigo-300 dark:hover:border-indigo-700 hover:bg-indigo-50 dark:hover:bg-indigo-950/60'
            }`}
          >
            {t('aiChatbot.formFieldsBasic')}
          </button>
          <button
            onClick={() => pick('formFields', 'extended')}
            className={`px-3 py-2 rounded-xl text-xs font-medium border transition-all ${
              answers.formFields === 'extended'
                ? 'bg-indigo-500 text-white border-indigo-500 shadow-sm'
                : 'bg-white dark:bg-dk-surface text-slate-600 dark:text-dk-text2 border-slate-200 dark:border-dk-border hover:border-indigo-300 dark:hover:border-indigo-700 hover:bg-indigo-50 dark:hover:bg-indigo-950/60'
            }`}
          >
            {t('aiChatbot.formFieldsExtended')}
          </button>
          <button
            onClick={() => pick('formFields', 'custom')}
            className={`px-3 py-2 rounded-xl text-xs font-medium border transition-all ${
              answers.formFields === 'custom'
                ? 'bg-indigo-500 text-white border-indigo-500 shadow-sm'
                : 'bg-white dark:bg-dk-surface text-slate-600 dark:text-dk-text2 border-slate-200 dark:border-dk-border hover:border-indigo-300 dark:hover:border-indigo-700 hover:bg-indigo-50 dark:hover:bg-indigo-950/60'
            }`}
          >
            {t('aiChatbot.formFieldsCustom')}
          </button>
        </div>
        {answers.formFields === 'custom' && (
          <div className="mt-2">
            <textarea
              value={customFieldsText}
              onChange={e => setCustomFieldsText(e.target.value)}
              placeholder={t('aiChatbot.customFieldsPlaceholder')}
              rows={2}
              className="w-full text-xs rounded-xl border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-dk-inset px-3 py-2 text-slate-700 dark:text-dk-text placeholder-slate-400 dark:placeholder-dk-muted resize-none focus:outline-none focus:ring-2 focus:ring-indigo-300 dark:focus:ring-indigo-700"
            />
            <p className="text-[10px] text-slate-400 dark:text-dk-muted mt-1">{t('aiChatbot.customFieldsHint')}</p>
          </div>
        )}
      </div>

      <button
        onClick={handleSubmit}
        disabled={!canSubmit}
        className="w-full py-2.5 rounded-xl text-sm font-bold transition-all disabled:opacity-40 disabled:cursor-not-allowed bg-indigo-500 hover:bg-indigo-600 text-white"
      >
        {canSubmit
          ? `✓ ${t('aiChatbot.createLandingWithOptions')}`
          : otherNameInvalid
            ? (otherName.length === 0
              ? t('aiChatbot.otherProductNameRequired')
              : t('aiChatbot.otherProductNameLength'))
            : otherDescInvalid
              ? t('aiChatbot.otherProductDescLength')
              : answers.formFields === 'custom'
                ? t('aiChatbot.enterFieldNameToContinue')
                : t('aiChatbot.selectAllAbove')}
      </button>

      {isActive && (
        <p className="text-[11px] text-indigo-600/80 dark:text-indigo-400 text-center leading-relaxed">
          📎 {t('aiChatbot.landingAttachHint')}
        </p>
      )}
    </div>
  );
};

// Campaign Draft Editor - Chỉnh sửa draft ngay trong chatbot
export const CampaignDraftEditor = ({ script, onSave, onCancel, t }) => {
  // AI có thể trả về nodes hoặc summary.steps
  const rawNodes = script?.nodes || [];
  const rawSteps = script?.summary?.steps || [];
  
  const [editedScript, setEditedScript] = useState({
    campaignName: script?.campaignName || '',
    description: script?.description || '',
    nodes: rawNodes,
    connections: script?.connections || [],
    // Lưu steps để hiển thị
    steps: rawSteps,
  });
  const [activeTab, setActiveTab] = useState('basic'); // 'basic' | 'nodes'

  // Get action nodes (non-trigger) - mở rộng điều kiện lọc
  const actionNodes = editedScript.nodes.filter(n => {
    if (!n) return false;
    const type = n.nodeType || '';
    const subtype = n.nodeSubtype || n.subtype || '';
    return type === 'action' || type === 'send_email' || type === 'send_zalo_personal' || 
           type === 'send_zalo_group' || subtype.includes('send_') || 
           subtype.includes('email') || subtype.includes('zalo');
  });

  // Nếu không có nodes thì dùng steps
  const displayItems = actionNodes.length > 0 ? actionNodes : editedScript.steps;

  const handleNodeConfigChange = (tempId, field, value) => {
    setEditedScript(prev => ({
      ...prev,
      nodes: prev.nodes.map(node => 
        node.tempId === tempId || node.id === tempId
          ? { ...node, config: { ...node.config, [field]: value } }
          : node
      )
    }));
  };

  const handleNodeNameChange = (tempId, name) => {
    setEditedScript(prev => ({
      ...prev,
      nodes: prev.nodes.map(node => 
        node.tempId === tempId || node.id === tempId
          ? { ...node, nodeName: name }
          : node
      )
    }));
  };

  const getNodeIcon = (node) => {
    const subtype = node.nodeSubtype || node.subtype || '';
    if (subtype.includes('email')) return '📧';
    if (subtype.includes('zalo_personal') || subtype === 'zalo') return '💬';
    if (subtype.includes('zalo_group') || subtype === 'zalo_group') return '👥';
    return '⚡';
  };

  const handleSave = () => {
    onSave(editedScript);
  };

  return (
    <div className="mt-4 bg-[#FBF8F3] dark:bg-orange-950/30 border border-[#ECE6DC] dark:border-orange-800 rounded-2xl overflow-hidden">
      {/* Header */}
      <div className="p-4 bg-orange-500 text-white">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <HiOutlinePencilAlt className="w-5 h-5" />
            <span className="font-black text-[10px] uppercase tracking-[0.2em]">{t('aiChatbot.editDraft')}</span>
          </div>
          <button onClick={onCancel} className="p-1 hover:bg-orange-400 rounded-lg">
            <HiOutlineX className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-orange-100 dark:border-orange-800">
        <button
          onClick={() => setActiveTab('basic')}
          className={`flex-1 py-2 text-xs font-bold uppercase tracking-wider transition-colors ${
            activeTab === 'basic' ? 'text-orange-600 dark:text-orange-400 border-b-2 border-orange-500' : 'text-slate-400 dark:text-dk-muted'
          }`}
        >
          📝 {t('aiChatbot.basic')}
        </button>
        <button
          onClick={() => setActiveTab('nodes')}
          className={`flex-1 py-2 text-xs font-bold uppercase tracking-wider transition-colors ${
            activeTab === 'nodes' ? 'text-orange-600 dark:text-orange-400 border-b-2 border-orange-500' : 'text-slate-400 dark:text-dk-muted'
          }`}
        >
          📋 {t('aiChatbot.nodes')} ({displayItems.length})
        </button>
      </div>

      {/* Content */}
      <div className="p-4">
        {activeTab === 'basic' && (
          <div className="space-y-3">
            <div>
              <label className="text-[10px] font-bold text-slate-500 dark:text-dk-text2 uppercase tracking-wider block mb-1">
                {t('aiChatbot.campaignName')}
              </label>
              <input
                type="text"
                value={editedScript.campaignName}
                onChange={(e) => setEditedScript(prev => ({ ...prev, campaignName: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-200 dark:border-dk-border dark:bg-dk-inset dark:text-dk-text dark:placeholder-dk-muted rounded-lg text-sm focus:border-orange-400 focus:ring-1 focus:ring-orange-400/20 outline-none"
                placeholder={t('aiChatbot.enterCampaignName')}
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-slate-500 dark:text-dk-text2 uppercase tracking-wider block mb-1">
                {t('aiChatbot.description')}
              </label>
              <textarea
                value={editedScript.description}
                onChange={(e) => setEditedScript(prev => ({ ...prev, description: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-200 dark:border-dk-border dark:bg-dk-inset dark:text-dk-text dark:placeholder-dk-muted rounded-lg text-sm focus:border-orange-400 focus:ring-1 focus:ring-orange-400/20 outline-none resize-none"
                rows={3}
                placeholder={t('aiChatbot.enterDescription')}
              />
            </div>
          </div>
        )}

        {activeTab === 'nodes' && (
          <div className="space-y-3 max-h-80 overflow-y-auto">
            {displayItems.length > 0 ? displayItems.map((item, i) => {
              const isStep = item.step !== undefined; // Là step hay node
              const nodeId = item.tempId || item.id || i;
              return (
                <div key={nodeId} className="bg-white dark:bg-dk-surface rounded-lg p-3 border border-slate-100 dark:border-dk-border">
                  <div className="flex items-center gap-2 mb-2">
                    <span className="text-lg">{isStep ? '📝' : getNodeIcon(item)}</span>
                    <span className="text-xs font-bold text-slate-600 dark:text-dk-text2">{t('aiChatbot.step')} {item.step || i + 1}</span>
                    <span className="text-[10px] text-slate-400 dark:text-dk-muted">
                      {isStep ? (item.action || '') : (item.nodeSubtype || item.subtype || 'action')}
                    </span>
                  </div>
                  {isStep ? (
                    // Hiển thị step (text-only)
                    <div className="space-y-1">
                      <p className="text-xs text-slate-700 dark:text-dk-text">{item.action || item.description || ''}</p>
                      <p className="text-[10px] text-slate-400 dark:text-dk-muted">{item.timing || ''}</p>
                    </div>
                  ) : (
                    // Hiển thị node
                    <>
                      <input
                        type="text"
                        value={item.nodeName || ''}
                        onChange={(e) => handleNodeNameChange(nodeId, e.target.value)}
                        className="w-full px-2 py-1.5 border border-slate-200 dark:border-dk-border dark:bg-dk-inset dark:text-dk-text dark:placeholder-dk-muted rounded text-xs mb-2 focus:border-orange-400 outline-none"
                        placeholder={t('aiChatbot.nodeName')}
                      />
                      {/* Email config */}
                      {(item.nodeSubtype || item.subtype || '').includes('email') && (
                        <div className="space-y-1">
                          <input
                            type="text"
                            value={item.config?.emailSubject || ''}
                            onChange={(e) => handleNodeConfigChange(nodeId, 'emailSubject', e.target.value)}
                            className="w-full px-2 py-1.5 border border-slate-200 dark:border-dk-border dark:bg-dk-inset dark:text-dk-text dark:placeholder-dk-muted rounded text-xs focus:border-orange-400 outline-none"
                            placeholder={t('aiChatbot.emailSubject')}
                          />
                        </div>
                      )}
                      {/* Zalo config */}
                      {(item.nodeSubtype || item.subtype || '').includes('zalo') && (
                        <textarea
                          value={item.config?.message || ''}
                          onChange={(e) => handleNodeConfigChange(nodeId, 'message', e.target.value)}
                          className="w-full px-2 py-1.5 border border-slate-200 dark:border-dk-border dark:bg-dk-inset dark:text-dk-text dark:placeholder-dk-muted rounded text-xs resize-none focus:border-orange-400 outline-none"
                          rows={3}
                          placeholder={t('aiChatbot.zaloMessage')}
                        />
                      )}
                    </>
                  )}
                </div>
              );
            }) : (
              <p className="text-xs text-slate-400 dark:text-dk-muted text-center py-4">{t('aiChatbot.noNodesToEdit')}</p>
            )}
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="p-4 bg-white/50 dark:bg-dk-surface/50 border-t border-orange-100 dark:border-orange-800 flex gap-2">
        <button
          onClick={onCancel}
          className="flex-1 py-2 bg-slate-100 dark:bg-dk-raised text-slate-600 dark:text-dk-text2 font-bold text-xs uppercase tracking-wider rounded-lg hover:bg-slate-200 dark:hover:bg-dk-strong transition-colors"
        >
          {t('aiChatbot.cancelAction')}
        </button>
        <button
          onClick={handleSave}
          className="flex-1 py-2 bg-orange-500 text-white font-bold text-xs uppercase tracking-wider rounded-lg hover:bg-orange-600 transition-colors"
        >
          {t('aiChatbot.saveChanges')}
        </button>
      </div>
    </div>
  );
};

const formatPreviewTiming = (timing, locale) => {
  const value = Number(timing?.value || 0);
  if (!value) return locale === 'en' ? 'Send immediately' : 'Gửi ngay';
  const units = locale === 'en'
    ? { minutes: 'minute', hours: 'hour', days: 'day', weeks: 'week' }
    : { minutes: 'phút', hours: 'giờ', days: 'ngày', weeks: 'tuần' };
  const unit = units[timing?.unit] || timing?.unit || (locale === 'en' ? 'day' : 'ngày');
  const label = locale === 'en' && value !== 1 ? `${unit}s` : unit;
  const anchor = timing?.anchor === 'prev'
    ? (locale === 'en' ? ' from the previous step' : ' từ bước trước')
    : (locale === 'en' ? ' from the start' : ' từ lúc bắt đầu');
  return locale === 'en' ? `After ${value} ${label}${anchor}` : `Sau ${value} ${label}${anchor}`;
};

const previewChannelLabel = (channel, locale) => {
  if (channel === 'email') return 'Email';
  if (channel === 'zalo_group') return locale === 'en' ? 'Zalo group' : 'Zalo nhóm';
  if (channel === 'telegram') return 'Telegram';
  if (channel === 'whatsapp') return 'WhatsApp';
  return locale === 'en' ? 'Zalo personal' : 'Zalo cá nhân';
};

// The server supplies this semantic view. Model-provided summary.steps is intentionally never rendered here.
export const ConfirmCreateCard = ({ confirmationView, onConfirm, onConfirmAndRun, showCreateAndRun = false, onEdit, onCancel, onRetry, isPreparing, prepareError, isActive = true, canCreateCampaign = true, canRunCampaign = true, t, locale = 'vi' }) => {
  const [expandedSteps, setExpandedSteps] = useState(new Set());
  const steps = confirmationView?.steps || [];
  const blockingIssues = confirmationView?.blockingIssues || [];
  const canCreate = isActive && !isPreparing && !prepareError && confirmationView?.readyToCreate && canCreateCampaign;
  const toggleStep = (key) => setExpandedSteps((current) => {
    const next = new Set(current);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    return next;
  });

  // Bản nháp "gửi một lần": đúng 1 bước gửi, người nhận nhập tay, gửi ngay. Trước 23/10/2026 loại bản nháp này có nút
  // "Gửi nhanh (1 lần)" riêng (đã bỏ — mọi lần gửi đi qua chiến dịch). Backend LUÔN hạ `create_and_run` về `confirm_create`
  // khi người nhận nhập tay (`_guardManualRecipientsNoAutoRun`), nên cờ `showCreateAndRun` không bao giờ bật cho đúng ca này —
  // thẻ tự bật nút "Tạo và chạy" ở đây để người dùng vẫn gửi được bằng một cú bấm (vẫn qua thẻ xem trước, vẫn tạo chiến dịch
  // có lịch sử lượt chạy). Giữ NGUYÊN các điều kiện cũ của nút Gửi nhanh (kênh email/zalo_personal/zalo_group; zalo_personal
  // chỉ nhận phone/uid; mọi type lạ fail-closed). zalo_group không có recipients.type (luôn null) nên tự đúng.
  const ALLOWED_ZALO_PERSONAL_RECIPIENT_TYPES = new Set(['phone', 'uid']);
  const singleStep = steps.length === 1 ? steps[0] : null;
  const isOnceTiming = singleStep?.timing
    ? (singleStep.timing.anchor === 'start' && Number(singleStep.timing.value || 0) === 0)
    : true;
  const isManualRecipient = singleStep?.recipients?.mode === 'manual';
  const isAllowedChannel = singleStep && ['email', 'zalo_personal', 'zalo_group'].includes(singleStep.channel);
  const isAllowedRecipientType = singleStep?.channel !== 'zalo_personal'
    || ALLOWED_ZALO_PERSONAL_RECIPIENT_TYPES.has(singleStep?.recipients?.type || 'phone');
  const isOneTimeManualDraft = Boolean(
    isAllowedChannel &&
    isAllowedRecipientType &&
    isManualRecipient &&
    isOnceTiming
  );
  const showCreateAndRunButton = Boolean(
    (showCreateAndRun || isOneTimeManualDraft) &&
    canCreateCampaign &&
    canRunCampaign &&
    onConfirmAndRun
  );

  return (
    <div className="mt-4 bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-2xl overflow-hidden">
      {/* Header */}
      <div className="p-4 bg-emerald-500 text-white">
        <div className="flex items-center gap-2 mb-2">
          <HiOutlineSparkles className="w-5 h-5" />
          <span className="font-black text-[10px] uppercase tracking-[0.2em]">{t('aiChatbot.confirmCreateCampaign')}</span>
        </div>
        <h4 className="font-bold text-lg">{confirmationView?.campaign?.name || (locale === 'en' ? 'Campaign preview' : 'Xem trước chiến dịch')}</h4>
        {confirmationView?.campaign?.description && (
          <p className="text-xs text-emerald-100 mt-1">{confirmationView.campaign.description}</p>
        )}
      </div>
      <div className="p-4 space-y-3">
        {isPreparing && <p className="text-sm text-emerald-700 dark:text-emerald-300">{locale === 'en' ? 'Preparing the delivery preview...' : 'Đang chuẩn bị bản xem trước gửi tin...'}</p>}
        {prepareError && <div className="rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-700 dark:text-rose-300"><p>{prepareError}</p>{isActive && <button onClick={onRetry} className="mt-2 font-bold underline">{locale === 'en' ? 'Retry' : 'Thử lại'}</button>}</div>}
        {!isPreparing && !prepareError && confirmationView && <>
          {blockingIssues.length > 0 && (
            <div className="rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-3 text-xs text-amber-800 dark:text-amber-300">
              <p className="font-bold">{locale === 'en' ? 'Fix these items before creating:' : 'Cần sửa trước khi tạo:'}</p>
              <ul className="mt-1 list-disc pl-4">
                {blockingIssues.map((issue, index) => {
                  const fallback = locale === 'en'
                    ? 'A send step is incomplete or unavailable.'
                    : 'Một bước gửi chưa đủ nội dung, mẫu tin hoặc tài khoản gửi.';
                  const resolvedText = issue.messageKey && t(issue.messageKey) !== issue.messageKey
                    ? t(issue.messageKey)
                    : (issue.code && t(`aiChatbot.confirmation.${issue.code}`) !== `aiChatbot.confirmation.${issue.code}`
                      ? t(`aiChatbot.confirmation.${issue.code}`)
                      : fallback);
                  return <li key={`${issue.code}-${index}`}>{resolvedText}</li>;
                })}
              </ul>
            </div>
          )}
          <div className="space-y-2 max-h-80 overflow-y-auto">
            {steps.map((step, index) => {
              const expanded = expandedSteps.has(step.key);
              return <div key={step.key} className="rounded-lg border border-emerald-100 dark:border-emerald-800 bg-white/75 dark:bg-dk-surface/75 p-3"><div className="flex items-start gap-2"><div className="w-5 h-5 rounded-full bg-emerald-100 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center text-[10px] font-bold shrink-0">{index + 1}</div><div className="min-w-0 flex-1"><p className="text-xs font-bold text-slate-800 dark:text-dk-text break-words">{step.title}</p><p className="text-[10px] text-slate-500 dark:text-dk-text2">{previewChannelLabel(step.channel, locale)} · {formatPreviewTiming(step.timing, locale)}</p>{step.sender?.label && <p className="text-[10px] text-slate-500 dark:text-dk-text2">{locale === 'en' ? 'Sender' : 'Tài khoản gửi'}: {step.sender.label}</p>}{step.recipients?.sourceLabel && <p className="text-[10px] text-slate-500 dark:text-dk-text2">{locale === 'en' ? 'Recipients' : 'Người nhận'}: {step.recipients.sourceLabel}</p>}{step.recipients?.filters && describeAudienceFilter(step.recipients.filters, t) && <p className="text-[10px] font-semibold text-amber-700 dark:text-amber-300 break-words">{t('aiChatbot.confirmation.audienceFilterLabel')}: {describeAudienceFilter(step.recipients.filters, t)}</p>}{step.recipients?.conversations && <p className="text-[10px] font-semibold text-amber-700 dark:text-amber-300 break-words">{locale === 'en' ? 'Recipients' : 'Người nhận'}: {describeConversationAudience(step.recipients.conversations, t)}</p>}{step.recipients?.landing && describeLandingAudience(step.recipients.landing, t) && <p className="text-[10px] font-semibold text-amber-700 dark:text-amber-300 break-words">{t('aiChatbot.confirmation.landingAudienceLabel')}: {describeLandingAudience(step.recipients.landing, t)}</p>}{step.content?.subject && <p className="mt-2 text-xs font-semibold text-slate-700 dark:text-dk-text break-words">{step.content.subject}</p>}<p className={`mt-1 whitespace-pre-wrap break-words text-xs text-slate-600 dark:text-dk-text2 ${expanded ? '' : 'line-clamp-3'}`}>{step.content?.bodyText || (locale === 'en' ? 'No message body' : 'Chưa có nội dung tin')}</p>{step.content?.bodyText && <button onClick={() => toggleStep(step.key)} className="mt-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">{expanded ? (locale === 'en' ? 'Collapse' : 'Thu gọn') : (locale === 'en' ? 'Show more' : 'Xem thêm')}</button>}{step.content?.attachments?.length > 0 && <p className="mt-1 text-[10px] text-slate-500 dark:text-dk-text2">{locale === 'en' ? 'Attachments' : 'Tệp đính kèm'}: {step.content.attachments.map((file) => file.name || file.contentType).filter(Boolean).join(', ')}</p>}</div></div></div>;
            })}
          </div>
          {/* Ước tính thời gian gửi do server tính (PR-2); thiếu / null / lỗi → không hiện gì, thẻ không vỡ. */}
          {confirmationView.estimate && typeof confirmationView.estimate === 'object' && (
            <CampaignEstimatePanel status="ready" estimate={confirmationView.estimate} t={t} />
          )}
        </>}
        {!isActive && <p className="text-xs text-slate-500 dark:text-dk-text2">{locale === 'en' ? 'This is an earlier confirmation and is read-only.' : 'Đây là bản xác nhận cũ, chỉ để xem.'}</p>}
      </div>

      <div className="p-4 bg-white/50 dark:bg-dk-surface/50 border-t border-emerald-100 dark:border-emerald-800">
        {isActive && <div className="space-y-2">
          {/* "Tạo và chạy": hiện khi người dùng ĐÃ nói rõ muốn chạy ngay (cổng BE) hoặc là bản nháp gửi một lần (xem trên), và có quyền chạy. Chiến dịch chỉ chạy khi bấm nút này. */}
          {showCreateAndRunButton && (
            <>
              <button
                type="button"
                onClick={onConfirmAndRun}
                disabled={!canCreate}
                className="w-full py-3 bg-orange-500 text-white font-black text-sm uppercase tracking-widest rounded-xl hover:bg-orange-600 disabled:cursor-not-allowed disabled:opacity-50 flex items-center justify-center gap-2 shadow-lg shadow-orange-500/30"
              >
                <HiOutlinePlay className="w-5 h-5" />
                {t('aiChatbot.createAndRunBtn')}
              </button>
              <p className="text-[11px] leading-snug text-slate-500 dark:text-dk-text2 text-center">{t('aiChatbot.createAndRunNotice')}</p>
            </>
          )}
          {canCreateCampaign ? (
            <button
              onClick={onConfirm}
              disabled={!canCreate}
              className="w-full py-3 bg-emerald-500 text-white font-black text-sm uppercase tracking-widest rounded-xl hover:bg-emerald-600 disabled:cursor-not-allowed disabled:opacity-50 flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/30"
            >
              <HiOutlineCheck className="w-5 h-5" />
              {t('aiChatbot.createCampaignBtn')}
            </button>
          ) : (
            <p className="text-xs text-slate-500 dark:text-dk-text2 bg-slate-50 dark:bg-dk-raised border border-slate-200 dark:border-dk-border rounded-xl px-3 py-2.5">
              {t('aiChatbot.noPermissionCreateCampaign')}
            </p>
          )}
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={onEdit}
              className="py-2.5 bg-white dark:bg-dk-surface border border-slate-200 dark:border-dk-border text-slate-700 dark:text-dk-text font-black text-xs uppercase tracking-widest rounded-xl hover:bg-slate-50 dark:hover:bg-dk-raised flex items-center justify-center gap-1.5"
            >
              <HiOutlinePencilAlt className="w-4 h-4 text-orange-500 dark:text-orange-400" />
              {t('aiChatbot.editCampaign')}
            </button>
            <button
              onClick={onCancel}
              className="py-2.5 bg-slate-50 dark:bg-dk-raised border border-slate-200 dark:border-dk-border text-slate-500 dark:text-dk-text2 font-black text-xs uppercase tracking-widest rounded-xl hover:bg-slate-100 dark:hover:bg-dk-strong flex items-center justify-center gap-1.5"
            >
              {t('aiChatbot.cancelAction')}
            </button>
          </div>
        </div>}
      </div>
    </div>
  );
};

// Success card after auto-creating campaign
export const AutoCreatedSuccessCard = ({ result, onView, t }) => (
  <div className="mt-3 bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-2xl p-4">
    <div className="flex items-center gap-3 mb-3">
      <div className="w-10 h-10 bg-green-500 rounded-xl flex items-center justify-center">
        <HiOutlineCheck className="w-5 h-5 text-white" />
      </div>
      <div>
        <p className="text-sm font-bold text-green-800 dark:text-green-300">{t('aiChatbot.campaignRunning')}</p>
        <p className="text-xs text-green-600 dark:text-green-400">{result.campaignName}</p>
      </div>
    </div>
    <div className="grid grid-cols-2 gap-2 mb-3">
      <div className="bg-white/60 dark:bg-dk-surface/60 rounded-lg p-2">
        <p className="text-[10px] text-green-600 dark:text-green-400 uppercase tracking-wider">{t('aiChatbot.campaignId')}</p>
        <p className="text-sm font-bold text-green-800 dark:text-green-300">#{result.campaignId}</p>
      </div>
      {result.runId && (
        <div className="bg-white/60 dark:bg-dk-surface/60 rounded-lg p-2">
          <p className="text-[10px] text-green-600 dark:text-green-400 uppercase tracking-wider">{t('aiChatbot.runId')}</p>
          <p className="text-sm font-bold text-green-800 dark:text-green-300">#{result.runId}</p>
        </div>
      )}
    </div>
    <div className="flex items-center gap-2 text-xs text-green-700 dark:text-green-300 mb-3">
      <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
      <span>{t('aiChatbot.sendingMessages')}</span>
    </div>
    {onView && (
      <button
        onClick={onView}
        className="w-full py-2.5 bg-white dark:bg-dk-surface border border-green-300 dark:border-green-700 text-green-700 dark:text-green-300 font-black text-xs uppercase tracking-widest rounded-xl hover:bg-green-50 dark:hover:bg-green-950/60 flex items-center justify-center gap-2"
      >
        <HiOutlineTerminal className="w-4 h-4" />
        {t('aiChatbot.viewCampaign')}
      </button>
    )}
  </div>
);

// Template library picker for content-plan days
export const TemplatePickerModal = ({ isOpen, onClose, onSelect, channel = 'zalo', slotLabel = '', t }) => {
  const [templates, setTemplates] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [loadingTemplates, setLoadingTemplates] = useState(false);
  const templateChannel = channel === 'email' ? 'email' : 'zalo';
  const endpoint = templateChannel === 'email' ? '/email-templates' : '/zalo-templates';

  useEffect(() => {
    if (!isOpen) return;
    setLoadingTemplates(true);
    api.get(endpoint, { params: { limit: 100 } })
      .then((res) => setTemplates(res.data?.data?.items || res.data?.data || []))
      .catch(() => setTemplates([]))
      .finally(() => setLoadingTemplates(false));
  }, [isOpen, endpoint]);

  const filtered = templates.filter((item) => {
    const name = String(item.templateName || item.name || '').toLowerCase();
    return name.includes(searchTerm.toLowerCase());
  });

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="flex max-h-[70vh] w-full max-w-md flex-col rounded-2xl bg-white dark:bg-dk-surface shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-dk-border p-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <HiOutlineFolderOpen className="h-5 w-5 shrink-0 text-orange-500 dark:text-orange-400" />
              <h3 className="font-bold text-slate-800 dark:text-dk-text">{t('aiChatbot.selectTemplate') || 'Chọn template'}</h3>
            </div>
            {slotLabel && (
              <p className="mt-1 truncate text-[11px] text-slate-500 dark:text-dk-text2">{slotLabel}</p>
            )}
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-2 hover:bg-slate-50 dark:hover:bg-dk-raised">
            <HiOutlineX className="h-5 w-5 text-slate-400 dark:text-dk-muted" />
          </button>
        </div>
        <div className="border-b border-slate-100 dark:border-dk-border p-4">
          <input
            type="text"
            placeholder={t('aiChatbot.searchTemplatePlaceholder') || 'Tìm theo tên template...'}
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
            className="w-full rounded-xl border border-slate-200 dark:border-dk-border bg-slate-50 dark:bg-dk-inset dark:text-dk-text dark:placeholder-dk-muted px-4 py-2.5 text-sm outline-none focus:border-orange-400"
          />
        </div>
        <div className="flex-1 overflow-y-auto p-2">
          {loadingTemplates ? (
            <div className="flex justify-center py-8">
              <div className="h-6 w-6 animate-spin rounded-full border-2 border-orange-500/30 border-t-orange-500" />
            </div>
          ) : filtered.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-400 dark:text-dk-muted">{t('aiChatbot.noTemplates') || 'Chưa có template nào.'}</p>
          ) : (
            <div className="space-y-1">
              {filtered.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelect(item)}
                  className="flex w-full items-center gap-3 rounded-xl p-3 text-left transition-colors hover:bg-slate-50 dark:hover:bg-dk-raised"
                >
                  <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold ${
                    templateChannel === 'email' ? 'bg-orange-100 dark:bg-orange-950/40 text-orange-600 dark:text-orange-400' : 'bg-blue-100 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400'
                  }`}
                  >
                    {templateChannel === 'email' ? 'E' : 'Z'}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-slate-800 dark:text-dk-text">{item.templateName || item.name}</p>
                    {item.subject && (
                      <p className="truncate text-[10px] text-slate-400 dark:text-dk-muted">{item.subject}</p>
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
