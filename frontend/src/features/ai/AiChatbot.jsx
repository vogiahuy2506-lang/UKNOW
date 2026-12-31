import { useState, useRef, useEffect, useMemo } from 'react';
import useIsMobile from '../../hooks/useIsMobile';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { useI18n } from '../../i18n';
import { useAuthStore } from '../../stores/authStore';
import { getHelpArticle } from '../../services/help.service';
import {
  HiOutlineChatAlt2, HiOutlinePaperClip, HiOutlineX,
  HiOutlineChevronRight, HiOutlineChevronDown, HiOutlineArrowRight,
  HiOutlineMail, HiOutlineGlobeAlt, HiOutlinePlus,
  HiOutlineClipboardList, HiOutlineChat, HiOutlineLink, HiOutlineClock,
  HiOutlineExclamation,
} from 'react-icons/hi';
import { writeCampaignDraft } from '../../utils/campaignDraftStorage';
import { toast } from 'react-hot-toast';
import aiApi from '../../services/aiApi';
import api from '../../services/api';
import LandingPageCard from './components/LandingPageCard';
import VoiceDictationButton from './components/VoiceDictationButton';
import CopilotActionCard from './components/CopilotActionCard';
import ScenarioCanvasDrawer from './components/ScenarioCanvasDrawer';
import CopilotPlaybooks from './components/CopilotPlaybooks';
import CopilotMemoryModal from './components/CopilotMemoryModal';
import useCopilotActions from './hooks/useCopilotActions';
import {
  AiContent, TemplateDraftCard, ContentPlanCard, ContentPlanActionsCard, AskMoreCard, AskCampaignDetailsCard,
  AskLandingDetailsCard, CampaignDraftEditor, ConfirmCreateCard,
  AutoCreatedSuccessCard, TemplatePickerModal,
} from './components/AiChatbotCards';
import {
  AskSenderAccountCard,
  EmailSetupGuideCard,
  ZaloGroupPickerCard,
  ZaloFriendPickerCard,
  LandingLeadsPickerCard,
  ZaloQrLoginCard,
} from './components/AiChatbotWizardCards';
import ConfirmModal from '../inbox/ConfirmModal';
import CreditWarningBanner from '../../components/layout/CreditWarningBanner';
import { Popover, PopoverContent, PopoverTrigger } from '../../components/animate-ui/primitives/Popover';
import { getAiQuotaErrorMessage, shouldShowAiUpgradeCta } from '../../utils/aiLimitError.util';
import { getAiBillingBlockState } from '../../utils/subscriptionStatus.util.js';
import zaloSettingsApiService from '../settings/services/zaloSettingsApi.service';
import useStorageQuota from '../storage/useStorageQuota';
import { validateFilesBeforeUpload, getUploadValidationErrorMessage } from '../storage/validateUpload';
import { notifyStorageQuotaRefresh } from '../storage/storageEvents';
import {
  buildLandingBriefFromAnswers,
} from './utils/landingBrief.js';
import { buildCampaignBriefMarker } from './utils/campaignBrief.js';
import { isInternalAssistantPrompt } from './utils/internalPrompts.js';
import {
  WIZARD_ASSISTANT_TYPES,
  findLastWizardCardIndex,
  shouldKeepWizardCard,
} from './utils/wizardCardHistory.js';
import { enrichTemplateDraftFromDb, buildCampaignDescription } from './utils/planWorkflowReconstitution.js';
import {
  IS_NEW_LANDING_REQ_RE,
  getLastLandingPageMessageIndex,
  isRecentLandingPageContext,
} from './utils/landingEditContext.js';
import { useLandingLayoutAutoFix } from './hooks/useLandingLayoutAutoFix.js';
import { buildFullLandingHtml, runLayoutAudit } from './utils/layoutAudit.js';
import {
  looksLikeLayoutComplaint,
  applyLayoutResultToMessages,
  setLayoutStatusOnMessages,
  patchLandingMessageData,
  layoutCardKey,
} from './utils/landingLayoutFlow.js';
import {
  normalizeChannel,
  parseWizardMarker,
  deriveWizardContext,
  contextFromServerGates,
  countUserMessages,
  acceptServerWizardState,
  extractServerWizardState,
  resolveWizardContext,
  applyWizardSelectionsToScript,
  findLatestInteractiveIndex,
  normalizeFormId,
} from './utils/wizardContext.js';
import { isValidGoogleSheetUrl } from './utils/googleSheetUrl.js';
import {
  looksLikeHtmlDocument,
  splitHtmlPaste,
  buildLandingPasteMarker,
} from './utils/landingPaste.js';
import {
  createLandingPageAdmin,
  updateLandingPageAdmin,
  fetchLandingPageAdminById,
} from '../landing-pages/services/landingPagesAdminApi.service.js';
import { applyAiFormDrafts, buildFormDraftsPayload } from '../landing-canvas/utils/landingFormDrafts.js';

const PLAN_SUPPORTED_CHANNELS = new Set(['email', 'zalo', 'zalo_group']);
// Các `stage` server báo trên luồng sinh / sửa landing (khoá i18n aiChatbot.landingStage_<stage>); stage lạ thì không hiện chữ.
const LANDING_STAGES = ['generating', 'fixing', 'checking'];
const DAY_CONFIRM_REGEX = /^(co|có|ok|oke|yes|y|dong y|đồng ý)$/i;
const PLAN_APPROVE_REGEX =
  /^\s*(đồng ý|dong y|duyệt|duyet|ok|okay|oke|tạo đi|tao di|tạo luôn|tao luon|chốt|chot|yes|approve|go)\s*$/i;
const PLAN_CANCEL_REGEX =
  /^\s*(huỷ|hủy|huy|cancel|dừng|dung|thôi|thoi|stop)\s*$/i;

const parseScheduleValue = (value, answers = {}) => {
  const raw = String(value || '').trim();
  if (!raw || raw === 'once') return { mode: 'once' };
  if (raw === 'drip' || raw.startsWith('drip_')) {
    const days = raw.startsWith('drip_')
      ? Number(raw.replace('drip_', '')) || 3
      : Number(answers.scheduleDays) || 3;
    const slotsPerDay = Number(answers.scheduleSlotsPerDay) || 1;
    return {
      mode: 'drip',
      days: Math.min(30, Math.max(1, days)),
      slotsPerDay: Math.min(5, Math.max(1, slotsPerDay)),
    };
  }
  if (raw.startsWith('recurring_')) return { mode: 'recurring', days: Number(raw.replace('recurring_', '')) || 7 };
  return { mode: raw || 'once' };
};

// Danh sách loại thẻ cổng + luật "chỉ giữ thẻ cuối" dùng chung cho cả lúc chạy live
// (stripWizardCards bên dưới) lẫn lúc dựng lại từ DB — xem wizardCardHistory.js.


const stripWizardCards = (items = []) => {
  const next = [...items];
  while (next.length > 0) {
    const last = next[next.length - 1];
    if (last?.role === 'assistant' && WIZARD_ASSISTANT_TYPES.has(last.type)) {
      next.pop();
      continue;
    }
    break;
  }
  return next;
};

const isSilentWizardUserMessage = (message) => (
  message?.role === 'user' && (message?.silent || Boolean(parseWizardMarker(message?.content)))
);

const appendWizardAssistantMessage = (items, message) => (
  [...stripWizardCards(items), message]
);

const buildWizardMarkerText = (payload, readableText) => `[wizard]${JSON.stringify(payload)}\n${readableText}`;

const WIZARD_CHANNEL_LABELS = {
  email: { vi: 'Email', en: 'Email' },
  zalo: { vi: 'Zalo cá nhân', en: 'Zalo personal' },
  zalo_group: { vi: 'Zalo nhóm', en: 'Zalo groups' },
};

const WIZARD_DATA_SOURCE_LABELS = {
  landing: { vi: 'Đăng ký từ Landing Page', en: 'Landing page sign-ups' },
  form: { vi: 'Người điền Biểu mẫu', en: 'Form respondents' },
  sheet: { vi: 'File Excel / Google Sheet', en: 'Excel / Google Sheet' },
  db: { vi: 'Danh sách khách hàng', en: 'Saved customer list' },
};

const formatUserMessageForDisplay = (content = '', t, locale = 'vi') => {
  // Hide system injected prompts masquerading as user messages
  if (/^(?:Hãy trả về content_plan JSON|Return content_plan JSON only)/i.test(String(content || '').trim()) || String(content || '').includes('=== CAMPAIGN_BRIEF DATA')) {
    return '';
  }

  const marker = parseWizardMarker(content);
  if (!marker) return content;

  const lang = locale === 'en' ? 'en' : 'vi';
  const channelKey = normalizeChannel(marker.channel || marker.value) || marker.channel || marker.value;
  const channelLabel = WIZARD_CHANNEL_LABELS[channelKey]?.[lang] || channelKey || '';

  switch (marker.gate) {
    case 'channel':
      return t('aiChatbot.wizardDisplayPickedChannel', { channel: channelLabel })
        || `Đã chọn kênh ${channelLabel}.`;
    case 'senderAccount':
      if (marker.other) {
        return marker.channel === 'email'
          ? (t('aiChatbot.wizardDisplayOtherEmail') || 'Tôi muốn thêm email sender khác.')
          : (t('aiChatbot.wizardDisplayOtherZalo') || 'Tôi muốn kết nối tài khoản Zalo khác.');
      }
      {
        const name = marker.accountName || `#${marker.accountId}`;
        if (marker.viaQr) {
          return t('aiChatbot.wizardDisplayLoggedInZalo', { name })
            || `Đã đăng nhập bằng tài khoản Zalo «${name}».`;
        }
        if (marker.channel === 'email') {
          return t('aiChatbot.wizardDisplayPickedEmailSender', { name })
            || `Đã chọn email sender «${name}».`;
        }
        if (marker.channel === 'telegram' || marker.channel === 'whatsapp') {
          return t(marker.channel === 'telegram' ? 'aiChatbot.wizardDisplayPickedTelegramAccount' : 'aiChatbot.wizardDisplayPickedWhatsAppAccount', { name });
        }
        return t('aiChatbot.wizardDisplayPickedZaloAccount', { name })
          || `Đã chọn tài khoản Zalo «${name}».`;
      }
    case 'dataSource': {
      const sourceKey = marker.value || marker.dataSource;
      const sourceLabel = WIZARD_DATA_SOURCE_LABELS[sourceKey]?.[lang] || sourceKey;
      return t('aiChatbot.wizardDisplayPickedDataSource', { source: sourceLabel })
        || `Đã chọn nguồn khách: ${sourceLabel}.`;
    }
    case 'schedule': {
      const mode = marker.mode || marker.value || 'once';
      const days = Number(marker.days);
      const slotsPerDay = Number(marker.slotsPerDay) || 1;
      if (mode === 'drip' && days > 0) {
        if (slotsPerDay > 1) {
          return t('aiChatbot.wizardDisplayPickedDripScheduleDetail', { days, slots: slotsPerDay })
            || `Đã chọn chuỗi ${days} ngày, mỗi ngày ${slotsPerDay} tin.`;
        }
        return t('aiChatbot.wizardDisplayPickedDripSchedule', { days })
          || `Đã chọn chuỗi gửi ${days} ngày.`;
      }
      return t('aiChatbot.wizardDisplayPickedOnceSchedule')
        || 'Đã chọn gửi một lần.';
    }
    case 'zaloGroups':
      return t('aiChatbot.wizardDisplayPickedGroups', { count: marker.groupIds?.length || 0 })
        || `Đã chọn ${marker.groupIds?.length || 0} nhóm Zalo.`;
    case 'landingLeads': {
      if (marker.all === true) {
        return t('aiChatbot.wizardDisplayPickedAllLandings') || 'Đã chọn tất cả landing.';
      }
      const slugs = Array.isArray(marker.slugs) ? marker.slugs : [];
      return t('aiChatbot.wizardDisplayPickedLandings', { count: slugs.length, names: slugs.join(', ') })
        || `Đã chọn ${slugs.length} landing: ${slugs.join(', ')}.`;
    }
    case 'formId': {
      const formName = marker.formTitle || `#${marker.formId ?? marker.value}`;
      return t('aiChatbot.wizardDisplayPickedForm', { name: formName })
        || `Đã chọn biểu mẫu ${formName}.`;
    }
    case 'zaloFriends':
      return t('aiChatbot.wizardDisplayPickedFriends', { count: marker.friendCount || marker.friendIds?.length || marker.friendUids?.length || 0 })
        || `Đã chọn ${marker.friendCount || marker.friendIds?.length || marker.friendUids?.length || 0} bạn bè từ danh bạ Zalo.`;
    case 'planApproved':
      return t('aiChatbot.wizardDisplayPlanApproved') || 'Đã đồng ý với kế hoạch này.';
    case 'campaignBrief': {
      if (marker.contentMode === 'custom_topic') {
        return t('aiChatbot.wizardDisplayCampaignTopic', { topic: marker.topicText || '' })
          || `Chủ đề: ${marker.topicText || ''}`;
      }
      if (marker.contentMode === 'multiple_products') {
        return t('aiChatbot.wizardDisplayCampaignMultiple')
          || 'Đã chọn nhiều sản phẩm trong tài khoản.';
      }
      if (marker.productMode === 'other' || (marker.contentMode === 'single_product' && !marker.productId)) {
        return t('aiChatbot.wizardDisplayCampaignOtherProduct', { name: marker.productName || '' })
          || `Sản phẩm: ${marker.productName || ''}`;
      }
      return t('aiChatbot.wizardDisplayCampaignCatalogProduct', { id: marker.productId })
        || `Đã chọn sản phẩm #${marker.productId}.`;
    }
    default: {
      const readable = String(content).split('\n').slice(1).join('\n').trim();
      return readable || '';
    }
  }
};

// deriveWizardContext, mergeClientWizardContext, applyWizardSelectionsToScript,
// normalizeChannel, parseWizardMarker, GOOGLE_SHEET_URL_RE: tách sang
// features/ai/utils/wizardContext.js (PLAN_WIZARD_VONG_DOI_2026-09-07 PR-1) — import ở đầu file.

const parseHourFromSendTime = (sendTime) => {
  if (!sendTime) return null;
  const match = String(sendTime).match(/(\d{1,2})(?::(\d{1,2}))?/);
  if (!match) return null;
  const hour = Number.parseInt(match[1], 10);
  if (!Number.isFinite(hour) || hour < 0 || hour > 23) return null;
  const minute = Number.parseInt(match[2] || '0', 10);
  if (!Number.isFinite(minute) || minute < 0 || minute > 59) return null;
  return hour + minute / 60;
};

const normalizeContentPlanData = (rawData) => {
  const daysRaw = Array.isArray(rawData?.days) ? rawData.days : [];
  const grouped = new Map();

  const pushSlot = (dayNumber, seed = {}, fallbackChannel = 'zalo', slotIndex = null) => {
    const day = Number(dayNumber);
    if (!Number.isFinite(day) || day <= 0) return;

    const channel = normalizeChannel(seed.channel || fallbackChannel || 'zalo');
    const group = grouped.get(day) || {
      day,
      channel,
      goal: seed.goal || `Nội dung ngày ${day}`,
      summary: seed.summary || '',
      slots: [],
    };
    if (!group.channel && channel) group.channel = channel;
    if (!group.goal && seed.goal) group.goal = seed.goal;
    if (!group.summary && seed.summary) group.summary = seed.summary;

    const nextSlotIndex = slotIndex || group.slots.length + 1;
    group.slots.push({
      slotId: seed.slotId || `d${day}-s${nextSlotIndex}`,
      slotIndex: nextSlotIndex,
      channel,
      sendTime: seed.sendTime || null,
      goal: seed.goal || group.goal || '',
      summary: seed.summary || group.summary || '',
      delayValue: Number.isFinite(Number(seed.delayValue)) ? Number(seed.delayValue) : null,
      delayUnit: seed.delayUnit || null,
    });
    grouped.set(day, group);
  };

  daysRaw.forEach((dayItem, idx) => {
    const day = Number(dayItem?.day);
    if (!Number.isFinite(day) || day <= 0) return;

    if (Array.isArray(dayItem?.slots) && dayItem.slots.length > 0) {
      dayItem.slots.forEach((slot, slotIdx) => {
        pushSlot(
          day,
          {
            ...slot,
            goal: slot?.goal || dayItem.goal,
            summary: slot?.summary || dayItem.summary,
            channel: slot?.channel || dayItem.channel,
          },
          dayItem.channel,
          Number(slot?.slotIndex) || slotIdx + 1
        );
      });
      return;
    }

    // Legacy fallback: one item per day or flat items.
    pushSlot(
      day,
      {
        ...dayItem,
        slotId: dayItem.slotId || `legacy-${idx + 1}`,
      },
      dayItem.channel
    );
  });

  const normalizedDays = [...grouped.values()]
    .sort((a, b) => a.day - b.day)
    .map((dayItem) => ({
      ...dayItem,
      channel: normalizeChannel(dayItem.channel || dayItem.slots[0]?.channel || 'zalo'),
      slots: [...dayItem.slots]
        .sort((a, b) => Number(a.slotIndex || 0) - Number(b.slotIndex || 0))
        .map((slot, idx) => ({
          ...slot,
          slotIndex: Number(slot.slotIndex) || idx + 1,
          channel: normalizeChannel(slot.channel || dayItem.channel || 'zalo'),
        })),
    }));

  return {
    totalDays: Number(rawData?.totalDays) || normalizedDays.length,
    days: normalizedDays,
    description: typeof rawData?.description === 'string' ? rawData.description.trim() : '',
  };
};

const AiChatbot = ({
  isOpen,
  onToggle,
  panelWidth = 420,
  onWidthChange,
  onResizeStart,
  onResizeEnd,
  variant = 'panel',
  backTo = null,
  initialPrompt = '',
  autoSendInitialPrompt = false,
  initialPendingLandingPrompt = null,
}) => {
  const { t, locale } = useI18n();
  const { usage: storageQuota } = useStorageQuota();
  const { user, fetchAiCredits, aiCredits, billingStatus, addons, activeContext } = useAuthStore();
  const isSuperAdmin = user?.role === 'admin';
  const isEmployeeCtx = activeContext?.type === 'employee';
  // Self context luôn được (mẫu PermissionRoute, App.jsx:172-180) — AiChatbot.jsx chưa có cổng
  // quyền chi tiết nào để soi theo (chỉ có isEmployeeCtx thô), nên lấy đúng mẫu từ đó.
  const canManageLandingPages = !isEmployeeCtx || activeContext?.permissions?.landing_pages === true;
  // PR-3 (LENH_GIAO_TRO_LY_AI_PR3_2026-09-28) Việc 2d — cùng công thức, cho nút tạo chiến dịch/mẫu tin.
  const canCreateCampaigns = !isEmployeeCtx || activeContext?.permissions?.campaigns_create === true;
  const canRunCampaigns = !isEmployeeCtx || activeContext?.permissions?.campaigns_run === true;
  const canSaveEmailTemplates = !isEmployeeCtx || activeContext?.permissions?.email_templates === true;
  const canSaveZaloTemplates = !isEmployeeCtx || activeContext?.permissions?.zalo_templates === true;

  const aiBillingBlock = useMemo(
    () => getAiBillingBlockState({
      isAdmin: isSuperAdmin,
      billingStatus,
      aiCredits,
      walletRemaining: Number(addons?.aiCredits?.remaining) || 0,
    }),
    [addons, aiCredits, billingStatus, isSuperAdmin],
  );

  const [messages, setMessages] = useState([]);
  const [inputText, setInputText] = useState(initialPrompt || '');
  const [isTyping, setIsTyping] = useState(false);
  // PR-9 (B-4): tiến độ lượt sinh / sửa landing do server báo trên luồng ('generating' | 'fixing' | 'checking') — chỉ để hiện chữ
  // dưới dấu chấm "đang gõ"; null = không có lượt landing nào đang chạy.
  const [landingStage, setLandingStage] = useState(null);
  const [uploadedFiles, setUploadedFiles] = useState([]);
  const [isUploading, setIsUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [currentScript, setCurrentScript] = useState(null);
  const [directRecipients, setDirectRecipients] = useState(null);
  const [campaignConfirmation, setCampaignConfirmation] = useState(null);
  const [hasProfile, setHasProfile] = useState(true);
  const [templatePickerContext, setTemplatePickerContext] = useState(null);
  const [pendingLandingPrompt, setPendingLandingPrompt] = useState(initialPendingLandingPrompt || null);
  const [pendingLandingData, setPendingLandingData] = useState(null);

  useEffect(() => {
    if (initialPrompt) {
      setInputText(initialPrompt);
    }
    if (initialPendingLandingPrompt) {
      setPendingLandingPrompt(initialPendingLandingPrompt);
    }
  }, [initialPrompt, initialPendingLandingPrompt]);
  const [editingLandingPageIndex, setEditingLandingPageIndex] = useState(null);
  const [_creatingCampaign, setCreatingCampaign] = useState(false);
  const createAndRunInFlightRef = useRef(false);
  const [generatingDay, setGeneratingDay] = useState(null);
  const [contentPlanWorkflow, setContentPlanWorkflow] = useState(null);
  const [wizardContext, setWizardContext] = useState(() => deriveWizardContext([]));

  // Trạng thái cho thẻ ask_campaign_details (không qua cổng wizard): prompt gốc + dữ liệu thẻ → confirm → tạo
  const [quickActionsOpen, setQuickActionsOpen] = useState(false);
  const [pendingCampaignPrompt, setPendingCampaignPrompt] = useState(null); // Prompt gốc của user
  const [pendingCampaignData, setPendingCampaignData] = useState(null); // Data từ AI khi hỏi campaign type
  const [isEditingDraft, setIsEditingDraft] = useState(false); // Đang chỉnh sửa draft trong chatbot
  const [activeCanvasScenario, setActiveCanvasScenario] = useState(null);
  const [latestCopilotScenario, setLatestCopilotScenario] = useState(null);
  const [copilotBusyAction, setCopilotBusyAction] = useState(null);
  const [memoryModalOpen, setMemoryModalOpen] = useState(false);
  const { handleQuickTestSend, extractRecentImageAttachments } = useCopilotActions();
  const [sessionSearch, setSessionSearch] = useState('');
  const copilotAbortRef = useRef(null);
  const autoSentInitialRef = useRef(false);
  const [watchingRunSessionId, setWatchingRunSessionId] = useState(null);

  const [sessions, setSessions] = useState([]);
  const [currentSessionId, setCurrentSessionId] = useState(null);
  const [sessionToDelete, setSessionToDelete] = useState(null);
  const [isSavingAllTemplates, setIsSavingAllTemplates] = useState(false);
  const [cardShowingFiles, setCardShowingFiles] = useState(false);

  const isMobile = useIsMobile();
  const [isResizingPanel, setIsResizingPanel] = useState(false);
  const panelDragStartXRef = useRef(0);
  const panelDragStartWidthRef = useRef(panelWidth);

  const messagesEndRef = useRef(null);
  const isSendingRef = useRef(false);
  const fileInputRef = useRef(null);
  const hasInitializedRef = useRef(false);
  const tabsScrollRef = useRef(null);
  const tabsDragRef = useRef({ dragging: false, startX: 0, scrollLeft: 0, moved: false });
  const currentSessionIdRef = useRef(null);
  const sessionMessagesCache = useRef(new Map()); // sessionId → messages[] (for background generation)
  const { runAutoFix } = useLandingLayoutAutoFix();
  const layoutRunSeqRef = useRef(0);
  const layoutRunByCardRef = useRef(new Map()); // layoutCardKey → token của lượt kiểm MỚI NHẤT (lượt cũ bị thay thế thì bỏ kết quả)
  // api.js huỷ request CŨ HƠN khi trùng METHOD:url, mà lượt tự sửa nền và lượt sửa tay đều là
  // POST /ai/edit-landing-html. Hai chốt (review PR-3): (1) đang có lượt sửa TAY nào chạy thì lượt nền
  // của MỌI thẻ không được bắn request — nếu không, lượt nền của thẻ A huỷ mất lượt sửa đã trả credit
  // của thẻ B; (2) các lượt nền xếp hàng chạy lần lượt để không huỷ lẫn nhau.
  const manualLandingEditsInFlightRef = useRef(0);
  const layoutCheckQueueRef = useRef(Promise.resolve());
  const campaignConfirmationRequestRef = useRef(0);
  const directRecipientsRef = useRef(null);
  const sessionWizardStateCache = useRef(new Map()); // sessionId → wizard_state từ server (restore khi tab-switch)
  const wizardPatchQueueRef = useRef(Promise.resolve()); // serialize PATCH wizard-state (tránh interleave khi "Lưu tất cả")
  const [serverWizardGates, setServerWizardGates] = useState(null); // gates persist trên server của session hiện tại
  // PR-C2: gates server nhận được kèm MỖI phản hồi /ai/chat và PATCH — { gates, userCount } (userCount = số tin user lúc nhận).
  const [turnGatesMark, setTurnGatesMark] = useState(null);
  const wizardStateStampRef = useRef(null); // meta.updatedAt mới nhất đã nhận — phản hồi cũ đến muộn không được đè phản hồi mới
  const userCountRef = useRef(0);
  const pendingTabIdRef = useRef(new Set()); // non-rendering check
  const [pendingTabIds, setPendingTabIds] = useState(new Set()); // for tab dot indicator
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const getAiRequestErrorMessage = (error) => getAiQuotaErrorMessage(error, t);

  const refreshAiCredits = () => {
    if (isSuperAdmin) return;
    fetchAiCredits?.().catch(() => {});
  };

  const notifyAiRequestError = (error) => {
    const message = getAiRequestErrorMessage(error);
    if (shouldShowAiUpgradeCta(error)) {
      toast((toastInstance) => (
        <div className="flex flex-col gap-2 text-sm">
          <span>{message}</span>
          <button
            type="button"
            className="self-start font-semibold text-orange-600 dark:text-orange-400 underline"
            onClick={() => {
              toast.dismiss(toastInstance.id);
              navigate('/pricing');
            }}
          >
            {t('aiChatbot.upgradePlan')}
          </button>
        </div>
      ), { duration: 8000 });
      return;
    }
    toast.error(message);
  };

  useEffect(() => {
    if (!isResizingPanel) return;

    const handleMouseMove = (e) => {
      const delta = panelDragStartXRef.current - e.clientX;
      const nextWidth = Math.min(700, Math.max(320, panelDragStartWidthRef.current + delta));
      onWidthChange?.(nextWidth);
    };

    const handleMouseUp = () => {
      setIsResizingPanel(false);
      onResizeEnd?.();
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isResizingPanel, onWidthChange, onResizeEnd]);

  const handlePanelResizeStart = (e) => {
    e.preventDefault();
    setIsResizingPanel(true);
    panelDragStartXRef.current = e.clientX;
    panelDragStartWidthRef.current = panelWidth;
    onResizeStart?.();
  };

  // Keep currentSessionIdRef in sync so async closures can check the current session
  useEffect(() => {
    currentSessionIdRef.current = currentSessionId;
  }, [currentSessionId]);

  const markTabPending = (sessionId) => {
    if (!sessionId) return;
    pendingTabIdRef.current.add(sessionId);
    setPendingTabIds(new Set(pendingTabIdRef.current));
  };
  const clearTabPending = (sessionId) => {
    if (!sessionId) return;
    pendingTabIdRef.current.delete(sessionId);
    setPendingTabIds(new Set(pendingTabIdRef.current));
  };
  // Creates a session-aware setMessages wrapper. Updates cache always; updates display only if user is still on this session.
  const makeUpdater = (sessionId, baseMessages) => {
    let snapshot = baseMessages;
    return (updater) => {
      snapshot = typeof updater === 'function' ? updater(snapshot) : updater;
      if (sessionId) {
        sessionMessagesCache.current.set(sessionId, snapshot);
        if (currentSessionIdRef.current === sessionId) setMessages(updater);
      } else {
        setMessages(updater); // new session (no ID yet): use normal update
      }
    };
  };

  // Ghi vào tin của một phiên cho lượt chạy NỀN — vòng tự kiểm hiển thị chạy SAU khi handler sinh/sửa
  // đã trả về nên không dùng được snapshot của makeUpdater (đã cũ). Phiên đang mở: setMessages dạng
  // hàm (luôn thấy state mới nhất) và giữ cache khớp; phiên khác: sửa bản cache nếu có (không có thì
  // thôi — mở lại phiên sẽ đọc từ server, nơi lượt tự sửa đã lưu html mới).
  const updateSessionMessages = (sessionId, updater) => {
    if (!sessionId || currentSessionIdRef.current === sessionId) {
      setMessages((prev) => {
        const next = updater(prev);
        if (sessionId && next !== prev) sessionMessagesCache.current.set(sessionId, next);
        return next;
      });
      return;
    }
    const cached = sessionMessagesCache.current.get(sessionId);
    if (cached) sessionMessagesCache.current.set(sessionId, updater(cached));
  };

  // Vòng tự kiểm → tự sửa hiển thị (plan landing tự kiểm, PR-3). KHÔNG await ở chỗ gọi: thẻ hiện
  // ngay với dải "Đang kiểm tra hiển thị…", kết quả ghi vào thẻ khi xong. Chưa kiểm được → im lặng.
  const cancelLandingLayoutRun = (sessionId, messageId) => {
    layoutRunByCardRef.current.set(layoutCardKey(sessionId, messageId), ++layoutRunSeqRef.current);
  };

  const runLandingLayoutCheck = ({ sessionId, messageId = null, page, allowAutoFix = true }) => {
    const baseHtml = page?.html;
    if (typeof baseHtml !== 'string' || !baseHtml.trim()) return Promise.resolve();

    const cardKey = layoutCardKey(sessionId, messageId);
    const token = ++layoutRunSeqRef.current;
    layoutRunByCardRef.current.set(cardKey, token);
    const isCurrent = () => layoutRunByCardRef.current.get(cardKey) === token;
    const finish = (result) => {
      const ackContent = result.changeSummary
        ? t('aiChatbot.layoutAutoFixed', { summary: result.changeSummary })
        : t('aiChatbot.layoutAutoFixedPlain');
      updateSessionMessages(sessionId, (prev) => applyLayoutResultToMessages(prev, {
        messageId, baseHtml, result, ackContent,
      }));
    };

    updateSessionMessages(sessionId, (prev) => setLayoutStatusOnMessages(prev, {
      messageId, html: baseHtml, status: 'checking',
    }));
    const isCancelled = () => !isCurrent() || manualLandingEditsInFlightRef.current > 0;
    const run = () => {
      if (!isCurrent()) return undefined; // bị lượt mới hơn thay thế trong lúc xếp hàng
      return runAutoFix({ page, sessionId, messageId, locale, isCancelled, allowAutoFix })
        .then((result) => {
          if (isCurrent()) finish(result);
        })
        .catch(() => {
          // Không bao giờ để thẻ kẹt ở "Đang kiểm tra…"
          if (isCurrent()) finish({ status: 'unknown', page, findings: [] });
        });
    };
    const queued = layoutCheckQueueRef.current.then(run, run);
    layoutCheckQueueRef.current = queued.catch(() => {});
    return queued;
  };

  // Every confirm_create path flows through this one read-only preview request.
  // The response is deliberately held only in component state, never appended to chat history.
  // `runAfterCreate`: model trả `create_and_run` (BE đã kiểm người dùng GÕ rõ "tạo và chạy") — thẻ hiện thêm nút "Tạo và chạy".
  // Vẫn là thẻ xác nhận: chiến dịch chỉ được tạo/chạy khi người dùng bấm.
  const prepareAndShowCampaignConfirmation = async (rawScript, { sessionId = currentSessionIdRef.current, update, content, appendMessage = true, recipients = directRecipientsRef.current, runAfterCreate = false } = {}) => {
    const requestId = ++campaignConfirmationRequestRef.current;
    const confirmationId = `campaign-confirmation-${requestId}`;
    const message = { role: 'assistant', content, type: 'confirm_create', data: rawScript, confirmationId };
    if (appendMessage && update) update((previous) => [...previous, message]);
    setCurrentScript(rawScript);
    setIsEditingDraft(false);
    // Rà soát C P2-7 — nguồn landing mà người dùng chưa chọn landing nào: KHÔNG chuẩn bị/tạo (tránh gửi nhầm người). Bình thường backend đã
    // chặn bằng thẻ chọn landing trước khi tới đây; đây là lưới cuối cho phiên cũ / trạng thái lệch.
    if (rawScript?.landingSelectionMissing) {
      setCampaignConfirmation({ confirmationId, rawScript, status: 'error', confirmationView: null, error: t('aiChatbot.landingSelectionMissing'), runAfterCreate });
      return;
    }
    setCampaignConfirmation({ confirmationId, rawScript, status: 'loading', confirmationView: null, error: null, runAfterCreate });
    try {
      const response = await aiApi.prepareCampaign(rawScript, recipients);
      if (requestId !== campaignConfirmationRequestRef.current) return;
      if (sessionId && currentSessionIdRef.current && currentSessionIdRef.current !== sessionId) return;
      if (!response.success || !response.data?.confirmationView || !response.data?.preparedScript) throw new Error(response.message || 'Không thể chuẩn bị bản xem trước');
      const preparedScript = response.data.preparedScript;
      setCurrentScript(preparedScript);
      setCampaignConfirmation({ confirmationId, rawScript: preparedScript, status: 'ready', confirmationView: response.data.confirmationView, error: null, runAfterCreate });
    } catch (error) {
      if (requestId !== campaignConfirmationRequestRef.current) return;
      setCampaignConfirmation({ confirmationId, rawScript, status: 'error', confirmationView: null, error: error.response?.data?.message || error.message || 'Không thể chuẩn bị bản xem trước', runAfterCreate });
    }
  };

  // Fire-and-forget PATCH wizard-state, serialize qua promise queue để "Lưu tất cả"
  // không gửi interleave. Chỉ gọi khi session đã tồn tại trên server.
  // Nhận `wizardState` từ server (phản hồi chat hoặc PATCH): cập nhật gates + dấu để wizardContext dựng từ server.
  // Trả gates đã nhận (hoặc null nếu thiếu/không hợp lệ/đã cũ hơn bản đang giữ).
  const applyServerWizardState = (wizardState, userCount) => {
    const parsed = acceptServerWizardState(wizardState, wizardStateStampRef.current);
    if (!parsed) return null;
    if (parsed.updatedAt) wizardStateStampRef.current = parsed.updatedAt;
    setServerWizardGates(parsed.gates);
    setTurnGatesMark({ gates: parsed.gates, userCount });
    return parsed.gates;
  };

  const enqueueWizardPatch = (action, payload = {}) => {
    const sessionId = currentSessionIdRef.current;
    if (!sessionId) return;
    wizardPatchQueueRef.current = wizardPatchQueueRef.current
      .then(() => aiApi.patchWizardState(sessionId, action, payload))
      .then((res) => {
        // Phản hồi PATCH mang state mới nhất (vd approve_plan, mark_campaign_created → gates rỗng).
        if (currentSessionIdRef.current === sessionId) applyServerWizardState(res?.data?.wizardState, userCountRef.current);
      })
      .catch(() => {});
  };

  // Ranh giới "chiến dịch đã tạo xong" — gọi ở ĐỦ 4 nhánh tạo chiến dịch thành công
  // (PLAN_WIZARD_VONG_DOI_2026-09-07 PR-1). Đẩy mark_campaign_created lên server (reset
  // wizard_state.gates + ghi tin ranh giới sống qua reload) và dọn state cục bộ
  // (serverWizardGates, contentPlanWorkflow) — chiến dịch tiếp theo trong CÙNG hội thoại
  // không kế thừa sender/nhóm/nguồn của chiến dịch vừa tạo.
  const closeWizardAfterCreate = ({ campaignId, content, type = 'campaign_created', data, appendMessage = setMessages }) => {
    setTurnGatesMark(null);
    wizardStateStampRef.current = null;
    enqueueWizardPatch('mark_campaign_created', { campaignId: campaignId ?? null, content });
    setServerWizardGates(null);
    setContentPlanWorkflow(null);
    appendMessage((prev) => [...prev, { role: 'assistant', content, type, data: data ?? { campaignId: campaignId ?? null } }]);
  };

  // Ranh giới "chiến dịch đã bỏ dở" — cùng cơ chế closeWizardAfterCreate
  // (PLAN_WIZARD_VONG_DOI_2026-09-07 PR-2). Gọi ở CẢ HAI nơi bấm/gõ huỷ luồng tạo chiến dịch
  // (KHÔNG áp dụng cho handleCancelPlanByText — nhánh đó huỷ kế hoạch nội dung, đi đường
  // reset_plan, ngoài phạm vi). Trước đây 2 nơi này chỉ append tin "Đã dừng…" KHÔNG có `type`
  // → deriveWizardContext ở local không thấy ranh giới cho tới khi tải lại trang.
  const closeWizardAfterAbandon = ({ content, messageCount, extraUserMessage, appendMessage = setMessages }) => {
    setTurnGatesMark(null);
    wizardStateStampRef.current = null;
    enqueueWizardPatch('abandon_campaign_flow', { messageCount, content });
    setServerWizardGates(null);
    setContentPlanWorkflow(null);
    setPendingCampaignData(null);
    setPendingCampaignPrompt(null);
    appendMessage((prev) => [
      ...prev,
      ...(extraUserMessage ? [{ role: 'user', content: extraUserMessage }] : []),
      { role: 'assistant', type: 'campaign_abandoned', content },
    ]);
  };

  // Rebuild contentPlanWorkflow + serverWizardGates từ wizard_state server trả về.
  // Return true nếu đã set workflow (caller bỏ qua fallback lossy từ messages).
  const restoreFromServerWizardState = (wizardState, draftTemplates = []) => {
    const gates = wizardState?.v === 1 ? wizardState.gates : null;
    const planSection = wizardState?.v === 1 ? wizardState.plan : null;
    setServerWizardGates(gates || null);
    setTurnGatesMark(null);
    wizardStateStampRef.current = null;

    if (!planSection?.snapshot || planSection.status === 'completed') return false;
    const normalizedPlan = normalizeContentPlanData(planSection.snapshot);
    if (!normalizedPlan.days.length) return false;

    const savedTemplates = Array.isArray(planSection.savedTemplates) ? planSection.savedTemplates : [];
    const completedDays = getCompletedDaysFromSaved(normalizedPlan.days, savedTemplates);
    const pendingDay = getNextPendingDay(normalizedPlan.days, completedDays);
    const savedCountByDay = buildSavedCountByDay(savedTemplates);
    const allDone = !pendingDay && savedTemplates.length > 0;

    setContentPlanWorkflow({
      sourcePrompt: planSection.sourcePrompt || '',
      description: planSection.description || normalizedPlan.description || '',
      plan: normalizedPlan,
      pendingDay,
      completedDays,
      savedTemplates,
      draftTemplates: Array.isArray(draftTemplates) ? draftTemplates : [],
      savedCountByDay,
      generatingDay: null,
      failedDay: null,
      awaitingDayConfirm: Boolean(pendingDay),
      awaitingCampaignConfirm: allDone,
      isCreatingCampaign: false,
      isGeneratingAll: false,
      allDraftsRequested: false,
      requiresApproval: planSection.requiresApproval !== false,
      planApproved: Boolean(gates?.planApproved),
      status: allDone
        ? 'waiting_campaign_confirm'
        : (savedTemplates.length > 0 || (draftTemplates && draftTemplates.length > 0) ? 'waiting_template_save' : 'waiting_day_confirm'),
    });
    return true;
  };

  const loadSession = async (sessionId) => {
    // Direct recipients are intentionally volatile: never restore PII from a chat session.
    directRecipientsRef.current = null;
    setDirectRecipients(null);
    // If this session has cached messages (background generation in-progress or just completed), load from cache
    if (sessionMessagesCache.current.has(sessionId)) {
      currentSessionIdRef.current = sessionId;
      setCurrentSessionId(sessionId);
      const cachedMessages = sessionMessagesCache.current.get(sessionId);
      setMessages(cachedMessages);
      const cachedConfirmation = [...cachedMessages].reverse().find((message) => message.type === 'confirm_create' && message.data);
      if (cachedConfirmation) {
        await prepareAndShowCampaignConfirmation(cachedConfirmation.data, { sessionId, content: cachedConfirmation.content, appendMessage: false });
      } else {
        campaignConfirmationRequestRef.current += 1;
        setCampaignConfirmation(null);
      }
      setIsTyping(pendingTabIdRef.current.has(sessionId));
      // Cache path không hit server — restore wizard state từ cache; không clobber
      // workflow đang sống (có thể chứa draft chưa lưu)
      const cachedState = sessionWizardStateCache.current.get(sessionId);
      if (cachedState) {
        if (!contentPlanWorkflow) {
          restoreFromServerWizardState(cachedState);
        } else {
          setServerWizardGates(cachedState?.v === 1 ? cachedState.gates : null);
          setTurnGatesMark(null);
          wizardStateStampRef.current = null;
        }
      } else {
        setServerWizardGates(null);
        setTurnGatesMark(null);
        wizardStateStampRef.current = null;
      }
      return;
    }
    try {
      const res = await aiApi.getSessionMessages(sessionId);
      const dbMessages = res.data || [];
      const serverWizardState = res.wizardState || null;
      if (serverWizardState) {
        sessionWizardStateCache.current.set(sessionId, serverWizardState);
      }

      // Tìm assistant message cuối cùng có type tương tác
      let lastAssistantIdx = -1;
      for (let i = dbMessages.length - 1; i >= 0; i--) {
        if (dbMessages[i].role === 'assistant') { lastAssistantIdx = i; break; }
      }
      const lastAssistant = lastAssistantIdx >= 0 ? dbMessages[lastAssistantIdx] : null;
      const interactiveTypes = ['ask_landing_details', 'ask_campaign_details', 'ask_sender_account', 'email_setup_guide', 'zalo_qr_login', 'zalo_group_picker', 'zalo_friend_picker', 'landing_picker', 'suggest_content_plan', 'confirm_create', 'landing_page', 'template_draft', 'content_plan', 'content_plan_actions', 'auto_created_success'];

      // Chỉ cổng CUỐI CÙNG còn hiện. Cổng đã trả lời bị BỎ HẲN — cả câu hỏi lẫn thẻ — đúng như
      // stripWizardCards làm lúc chạy live (`next.pop()` bỏ nguyên tin nhắn). Giữ lại câu chữ là
      // sai: câu trả lời của người dùng là marker ẩn, nên chỉ còn một chồng câu hỏi trơ không ai
      // trả lời — khó hiểu hơn cả lúc còn thẻ. Xem wizardCardHistory.js.
      const lastWizardCardIdx = findLastWizardCardIndex(dbMessages);

      const mappedMessages = dbMessages.map((m, idx) => {
        if (m.role === 'assistant' && interactiveTypes.includes(m.type)) {
          if (!shouldKeepWizardCard(m, idx, lastWizardCardIdx)) return null;
          let data = m.data;
          if (m.type === 'template_draft' && data) {
            data = enrichTemplateDraftFromDb(data, serverWizardState?.plan?.savedTemplates);
          }
          // Giữ `id` tin: thẻ landing cần nó làm messageId (sửa đúng thẻ, server đếm trần lượt tự
          // sửa theo tin). getSessionMessages đã trả id nhưng mapper này từng vứt đi.
          return { role: m.role, content: m.content, type: m.type, data, ...(m.id != null ? { id: m.id } : {}) };
        }
        // Ẩn cả marker [wizard] LẪN prompt máy sinh. Cờ `silentUser` lúc gửi chỉ nằm
        // trong state trình duyệt, không được lưu xuống DB — nên dựng lại phải tự nhận
        // ra, nếu không người dùng thấy prompt nội bộ như tin nhắn của chính mình.
        if (m.role === 'user' && (parseWizardMarker(m.content) || isInternalAssistantPrompt(m.content))) {
          return { role: m.role, content: m.content, silent: true };
        }
        return {
          role: m.role,
          content: m.content,
          ...(m.role === 'user' && Array.isArray(m.data?.files) ? { files: m.data.files } : {}),
        };
      }).filter(Boolean);

      const reconstructedDrafts = mappedMessages
        .filter((m) => m.role === 'assistant' && m.type === 'template_draft' && m.data?._planTemplate)
        .map((m) => m.data);

      currentSessionIdRef.current = sessionId;
      setMessages(mappedMessages);
      setCurrentSessionId(sessionId);

      // Khôi phục kịch bản Copilot gần nhất trong phiên để user quay lại vẫn nhắn sửa cục bộ được ngay.
      let restoredScenario = null;
      for (let i = mappedMessages.length - 1; i >= 0; i -= 1) {
        const cards = mappedMessages[i]?.data?.actionCards;
        if (!Array.isArray(cards)) continue;
        const found = [...cards].reverse().find((c) => c?.kind === 'scenario_draft' && c?.scenario);
        if (found?.scenario) {
          restoredScenario = found.scenario;
          break;
        }
      }
      setLatestCopilotScenario(restoredScenario);
      setActiveCanvasScenario(null);

      // Restore workflow từ wizard_state server (nguồn chuẩn); fallback lossy từ
      // messages chỉ khi server chưa có state (session cũ trước migration)
      let workflowRestored = false;
      if (serverWizardState) {
        workflowRestored = restoreFromServerWizardState(serverWizardState, reconstructedDrafts);
      } else {
        setServerWizardGates(null);
        setTurnGatesMark(null);
        wizardStateStampRef.current = null;
      }

      // Restore pending state cho card tương tác cuối cùng
      const lastUserMsg = lastAssistantIdx > 0
        ? [...dbMessages].slice(0, lastAssistantIdx).reverse().find(m => m.role === 'user')
        : null;

      if (lastAssistant?.type === 'ask_landing_details') {
        setPendingLandingPrompt(lastUserMsg?.content || '');
        setPendingLandingData(lastAssistant.data);
        setPendingCampaignPrompt(null); setPendingCampaignData(null); setCurrentScript(null);
      } else if (lastAssistant?.type === 'ask_campaign_details') {
        setPendingCampaignPrompt(lastUserMsg?.content || '');
        setPendingCampaignData(lastAssistant.data);
        setPendingLandingPrompt(null); setPendingLandingData(null); setCurrentScript(null);
      } else if (lastAssistant?.type === 'confirm_create') {
        await prepareAndShowCampaignConfirmation(lastAssistant.data, {
          sessionId,
          content: lastAssistant.content,
          appendMessage: false,
        });
        setPendingCampaignPrompt(null); setPendingCampaignData(null);
        setPendingLandingPrompt(null); setPendingLandingData(null);
        if (!workflowRestored) setContentPlanWorkflow(null);
      } else if (['content_plan', 'content_plan_actions'].includes(lastAssistant?.type)) {
        if (!workflowRestored) {
          const contentPlanMsg = [...dbMessages].reverse().find((m) => m.type === 'content_plan' && m.data);
          if (contentPlanMsg?.data) {
            const normalizedPlan = normalizeContentPlanData(contentPlanMsg.data);
            setContentPlanWorkflow({
              sourcePrompt: lastUserMsg?.content || '',
              description: contentPlanMsg.data?.description || normalizedPlan.description || '',
              plan: normalizedPlan,
              pendingDay: normalizedPlan.days[0]?.day || null,
              completedDays: [],
              savedTemplates: [],
              draftTemplates: [],
              savedCountByDay: {},
              generatingDay: null,
              failedDay: null,
              awaitingDayConfirm: true,
              awaitingCampaignConfirm: false,
              isCreatingCampaign: false,
              isGeneratingAll: false,
              allDraftsRequested: false,
              requiresApproval: contentPlanMsg.data.requiresApproval !== false,
              planApproved: false,
              status: 'waiting_day_confirm',
            });
          } else {
            setContentPlanWorkflow(null);
          }
        }
        setPendingCampaignPrompt(null); setPendingCampaignData(null);
        setPendingLandingPrompt(null); setPendingLandingData(null); setCurrentScript(null);
      } else {
        setPendingCampaignPrompt(null); setPendingCampaignData(null);
        setPendingLandingPrompt(null); setPendingLandingData(null); setCurrentScript(null);
        if (!workflowRestored) setContentPlanWorkflow(null);
      }
    } catch { /* silent */ }
  };

  const startNewChat = () => {
    campaignConfirmationRequestRef.current += 1;
    setCurrentSessionId(null);
    setMessages([]);
    setPendingCampaignPrompt(null);
    setPendingCampaignData(null);
    setPendingLandingPrompt(null);
    setPendingLandingData(null);
    setCurrentScript(null);
    directRecipientsRef.current = null;
    setDirectRecipients(null);
    setCampaignConfirmation(null);
    setContentPlanWorkflow(null);
    setWizardContext(deriveWizardContext([]));
    setServerWizardGates(null);
    setTurnGatesMark(null);
    wizardStateStampRef.current = null;
    setGeneratingDay(null);
  };

  const requestDeleteSession = (sessionId, e) => {
    e.stopPropagation();
    setSessionToDelete(sessionId);
  };

  const confirmDeleteSession = async () => {
    const sessionId = sessionToDelete;
    if (!sessionId) return;
    setSessionToDelete(null);
    try {
      await aiApi.deleteSession(sessionId);
      sessionMessagesCache.current.delete(sessionId);
      clearTabPending(sessionId);
      const updated = sessions.filter(s => s.id !== sessionId);
      setSessions(updated);
      if (currentSessionId === sessionId) {
        if (updated.length > 0) {
          await loadSession(updated[0].id);
        } else {
          startNewChat();
        }
      }
    } catch { /* silent */ }
  };

  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      if (!isSuperAdmin) {
        aiApi.getBusinessProfile()
          .then(res => setHasProfile(!!res.data))
          .catch(() => setHasProfile(true));
      }
      // Load sessions một lần khi panel mở lần đầu — chỉ để hiện danh sách tabs.
      // KHÔNG tự động load phiên gần nhất: mỗi lần mở panel đều bắt đầu ở
      // phiên chat mới (welcome message). Người dùng có thể click tab session
      // cũ trong sidebar để quay lại context trước.
      // State khởi tạo đã là phiên mới nên KHÔNG gọi startNewChat() khi danh sách về: người dùng gõ
      // ngay lúc mở (hay bấm gợi ý) thì danh sách về SAU lượt chat, startNewChat() xoá trắng hội thoại.
      // Cùng lý do, GỘP với danh sách hiện có — phiên lượt chat vừa tạo có thể chưa nằm trong kết quả.
      if (!hasInitializedRef.current) {
        hasInitializedRef.current = true;
        aiApi.getSessions()
          .then(res => {
            const fromServer = res.data || [];
            const serverIds = new Set(fromServer.map((s) => String(s.id)));
            setSessions((prev) => [...prev.filter((s) => !serverIds.has(String(s.id))), ...fromServer]);
          })
          .catch(() => {});
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // Nút "Hỏi trợ lý về mục này" ở trang hướng dẫn (/huong-dan/:slug) điều hướng tới
  // /app?ask=<slug> — khi panel mở, tự điền câu hỏi gợi ý rồi xoá query param.
  // Auto-send khi chuyển từ Trang chủ Home sang `/assistant` (không bắt người dùng bấm Enter lần 2)
  useEffect(() => {
    if (!autoSendInitialPrompt || !initialPrompt || autoSentInitialRef.current || !isOpen) return;
    if (isSendingRef.current) return;
    autoSentInitialRef.current = true;
    setInputText('');
    sendChatMessage(initialPrompt);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoSendInitialPrompt, initialPrompt, isOpen]);

  // Tự đồng bộ nhẹ tin nhắn báo cáo kết quả chạy chiến dịch (không cần F5 sau khi bấm "Đồng ý gửi ngay")
  useEffect(() => {
    if (!watchingRunSessionId) return undefined;
    let ticks = 0;
    const timer = setInterval(async () => {
      ticks += 1;
      if (ticks > 10 || currentSessionIdRef.current !== watchingRunSessionId) {
        clearInterval(timer);
        setWatchingRunSessionId(null);
        return;
      }
      try {
        const res = await aiApi.getSessionMessages(watchingRunSessionId);
        const rows = res?.data?.messages || [];
        const hasCompletedReport = rows.some(
          (m) => m?.role === 'assistant'
            && m?.type === 'copilot'
            && Array.isArray(m?.data?.actionCards)
            && m.data.actionCards.some((c) => c?.kind === 'campaign_run_report' && String(c?.title || '').startsWith('Hoàn tất:'))
        );
        if (hasCompletedReport) {
          setMessages(rows);
          clearInterval(timer);
          setWatchingRunSessionId(null);
        }
      } catch {
        // ignore transient poll error
      }
    }, 12000);
    return () => clearInterval(timer);
  }, [watchingRunSessionId]);

  // Đồng bộ ?session=<id> trên URL ở chế độ toàn màn hình để khi user bấm link sang trang khác rồi bấm Back quay lại KHÔNG bị mất phiên chat.
  const restoredFromUrlRef = useRef(false);
  useEffect(() => {
    if (variant !== 'fullscreen' || !isOpen) return;
    if (restoredFromUrlRef.current) return;
    const rawSession = searchParams.get('session');
    const sid = Number(rawSession);
    if (Number.isInteger(sid) && sid > 0 && !currentSessionId) {
      restoredFromUrlRef.current = true;
      loadSession(sid);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [variant, isOpen]);

  useEffect(() => {
    if (variant !== 'fullscreen') return;
    const curParam = searchParams.get('session');
    if (currentSessionId && String(currentSessionId) !== curParam) {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        next.set('session', String(currentSessionId));
        return next;
      }, { replace: true });
    } else if (!currentSessionId && curParam && restoredFromUrlRef.current) {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        next.delete('session');
        return next;
      }, { replace: true });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [variant, currentSessionId]);

  useEffect(() => {
    const askSlug = searchParams.get('ask');
    if (!isOpen || !askSlug) return;

    let mounted = true;
    getHelpArticle(askSlug, locale)
      .then((res) => {
        if (!mounted) return;
        const title = res.data?.result?.title;
        setInputText(title ? t('aiChatbot.askAboutArticle', { title }) : t('aiChatbot.askAboutSlug', { slug: askSlug }));
      })
      .catch(() => {
        if (mounted) setInputText(t('aiChatbot.askAboutSlug', { slug: askSlug }));
      });

    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete('ask');
      return next;
    }, { replace: true });

    return () => { mounted = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, searchParams, locale]);

  useEffect(() => {
    if (isOpen) messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chỉ scroll khi messages đổi; isOpen chỉ là guard
  }, [messages]);

  useEffect(() => {
    userCountRef.current = countUserMessages(messages);
    setWizardContext(resolveWizardContext({ messages, serverGates: serverWizardGates, turnMark: turnGatesMark }));
  }, [messages, serverWizardGates, turnGatesMark]);

  const uploadFiles = async (files) => {
    if (!files.length) return;
    const validation = validateFilesBeforeUpload(files, storageQuota);
    if (!validation.ok) {
      toast.error(getUploadValidationErrorMessage(validation, t, locale));
      return;
    }
    setIsUploading(true);
    try {
      const results = await Promise.all(files.map(async (file) => {
        const previewUrl = file.type.startsWith('image/') ? URL.createObjectURL(file) : null;
        const fd = new FormData();
        fd.append('file', file);
        const res = await api.post('/uploads/temp', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
        // Giữ File gốc để tải-về-ngay tin vừa gửi (chưa có url server) — không cần F5.
        return { ...res.data.data, previewUrl, localFile: file };
      }));
      setUploadedFiles(prev => [...prev, ...results]);
      toast.success(`Đã tải lên ${results.length} tệp`);
      notifyStorageQuotaRefresh();
    } catch {
      toast.error('Tải tệp lên thất bại');
    } finally {
      setIsUploading(false);
    }
  };

  const handleFileUpload = (e) => uploadFiles(Array.from(e.target.files));

  const fileChipMeta = (f) => {
    const ext = (f.originalName || '').split('.').pop().toLowerCase();
    if (f.previewUrl || ['jpg','jpeg','png','webp','gif'].includes(ext))
      return { label: 'Ảnh', icon: null, bg: 'bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800', text: 'text-blue-600 dark:text-blue-400' };
    if (['xlsx','xls','csv'].includes(ext))
      return { label: 'Excel', icon: null, bg: 'bg-green-50 dark:bg-green-950/40 border-green-200 dark:border-green-800', text: 'text-green-600 dark:text-green-400' };
    if (ext === 'pdf')
      return { label: 'PDF', icon: null, bg: 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800', text: 'text-red-500 dark:text-red-400' };
    if (['doc','docx'].includes(ext))
      return { label: 'Word', icon: null, bg: 'bg-sky-50 dark:bg-sky-950/40 border-sky-200 dark:border-sky-800', text: 'text-sky-600 dark:text-sky-400' };
    if (['pptx','ppt'].includes(ext))
      return { label: 'PPTX', icon: null, bg: 'bg-orange-50 dark:bg-orange-950/40 border-orange-200 dark:border-orange-800', text: 'text-orange-600 dark:text-orange-400' };
    return { label: 'File', icon: null, bg: 'bg-slate-100 dark:bg-dk-raised border-slate-200 dark:border-dk-border', text: 'text-slate-500 dark:text-dk-text2' };
  };

  // URL tải file về (ép attachment, như Zalo/Messenger). Chỉ có khi tin đã lưu:
  // f.url dạng /file/<token> (viewer tài liệu) → +/download; ảnh /file/<token>/download?preview=true → bỏ query.
  // File vừa upload (temp) chưa có url → trả null (không cho tải, người dùng đang giữ bản gốc).
  const fileDownloadHref = (f) => {
    const raw = f?.url;
    if (!raw) return null;
    const base = String(raw).split('?')[0];
    return base.endsWith('/download') ? base : `${base}/download`;
  };

  // Tải file VỪA GỬI (chưa có url server) ngay từ bộ nhớ trình duyệt — không cần F5.
  const downloadLocalFile = (file, name) => {
    if (!(file instanceof Blob)) return;
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = name || file.name || 'download';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleDragOver = (e) => { e.preventDefault(); setIsDragging(true); };
  const handleDragEnter = (e) => { e.preventDefault(); setIsDragging(true); };
  const handleDragLeave = (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setIsDragging(false); };
  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length) uploadFiles(files);
  };

  const buildSavedCountByDay = (savedTemplates) => savedTemplates.reduce((acc, item) => {
    const key = String(item.day);
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});

  const getNextPendingDay = (planDays, completedDays) => {
    const completed = new Set(completedDays);
    const next = planDays.find((d) => !completed.has(d.day));
    return next?.day ?? null;
  };

  const getPlanSlotKey = (day, slot, index = 0) => (
    String(slot?.slotId || `d${day}-s${Number(slot?.slotIndex) || index + 1}`)
  );

  const getCompletedDaysFromSaved = (planDays, savedTemplates) => {
    const savedKeys = new Set((savedTemplates || []).map((item) => String(item.slotId)));
    return (planDays || [])
      .filter((dayItem) => {
        const day = Number(dayItem.day);
        const slots = Array.isArray(dayItem.slots) ? dayItem.slots : [];
        return slots.length > 0 && slots.every((slot, index) => savedKeys.has(getPlanSlotKey(day, slot, index)));
      })
      .map((dayItem) => dayItem.day);
  };

  const getPendingPlanSlotsForDay = (dayItem) => {
    if (!dayItem || !contentPlanWorkflow?.plan) return [];
    const day = Number(dayItem.day);
    if (!Number.isFinite(day)) return [];
    const slots = Array.isArray(dayItem.slots) ? dayItem.slots : [];
    const savedKeys = new Set((contentPlanWorkflow.savedTemplates || []).map((item) => String(item.slotId)));
    const draftedKeys = new Set((contentPlanWorkflow.draftTemplates || []).map((item) => String(item._planSlotKey)));
    return slots
      .map((slot, index) => {
        const slotOrder = Number(slot.slotIndex) || index + 1;
        const slotKey = getPlanSlotKey(day, slot, index);
        return { slot, index, slotOrder, slotKey };
      })
      .filter(({ slotKey }) => !savedKeys.has(slotKey) && !draftedKeys.has(slotKey));
  };

  const openTemplatePickerForDay = (dayItem) => {
    if (!dayItem || generatingDay !== null) return;
    const pendingSlots = getPendingPlanSlotsForDay(dayItem);
    if (!pendingSlots.length) {
      toast(t('aiChatbot.planDayTemplatesReady') || 'Ngày này đã có đủ template.');
      return;
    }
    setTemplatePickerContext({ mode: 'pick', dayItem, slots: pendingSlots });
  };

  const openTemplatePickerForDraft = (draft) => {
    if (!draft?._planSlotKey || generatingDay !== null) return;
    setTemplatePickerContext({ mode: 'replace', draft });
  };

  const buildLibraryDraftFromTemplate = (tpl, draftMeta, apiChannel) => ({
    templateName: tpl.templateName || tpl.name || `Template #${tpl.id}`,
    subject: tpl.subject || '',
    bodyHtml: tpl.bodyHtml || '',
    bodyText: tpl.bodyText || tpl.message || '',
    channel: draftMeta.channel || apiChannel,
    planSlotKey: draftMeta.planSlotKey || draftMeta._planSlotKey,
    _planTemplate: draftMeta._planTemplate,
    _planDay: draftMeta._planDay,
    _planSlotId: draftMeta._planSlotId,
    _planSlotKey: draftMeta._planSlotKey,
    _planSlotIndex: draftMeta._planSlotIndex,
    _planSendTime: draftMeta._planSendTime,
    _planSummary: draftMeta._planSummary,
    _fromLibrary: true,
    _libraryTemplateId: tpl.id,
  });

  const handleTemplatePickerClose = () => {
    setTemplatePickerContext(null);
  };

  const handleTemplatePickerSelect = async (templateSummary) => {
    const context = templatePickerContext;
    if (!templateSummary?.id) return;

    if (context?.mode === 'replace' && context.draft) {
      const draftMeta = context.draft;
      const draftChannel = normalizeChannel(draftMeta.channel);
      const apiChannel = draftChannel === 'email' ? 'email' : 'zalo';
      const endpoint = apiChannel === 'email' ? '/email-templates' : '/zalo-templates';

      try {
        const detailRes = await api.get(`${endpoint}/${templateSummary.id}`);
        const tpl = detailRes.data?.data;
        if (!tpl) throw new Error('Template not found');

        const draftData = buildLibraryDraftFromTemplate(tpl, draftMeta, apiChannel);
        const slotKey = String(draftMeta._planSlotKey);

        setMessages((prev) => prev.map((msg) => (
          msg.type === 'template_draft' && String(msg.data?._planSlotKey) === slotKey
            ? {
              ...msg,
              content: t('aiChatbot.existingTemplateFilled', {
                name: draftData.templateName,
              }) || `Đã điền template «${draftData.templateName}» vào nháp bên dưới.`,
              data: draftData,
            }
            : msg
        )));

        setContentPlanWorkflow((prev) => {
          if (!prev) return prev;
          const draftTemplates = prev.draftTemplates.some((item) => String(item._planSlotKey) === slotKey)
            ? prev.draftTemplates.map((item) => (
              String(item._planSlotKey) === slotKey ? draftData : item
            ))
            : [...prev.draftTemplates, draftData];
          return {
            ...prev,
            draftTemplates,
            status: 'waiting_template_save',
          };
        });

        setTemplatePickerContext(null);
      } catch (err) {
        toast.error(err.response?.data?.message || err.message || t('aiChatbot.templateLoadFailed') || 'Không tải được template.');
      }
      return;
    }

    if (!context?.slots?.length) return;

    const { dayItem, slots } = context;
    const { slot, slotOrder, slotKey } = slots[0];
    const day = Number(dayItem.day);
    const draftChannel = normalizeChannel(dayItem.channel || slot.channel);
    const apiChannel = draftChannel === 'email' ? 'email' : 'zalo';
    const endpoint = apiChannel === 'email' ? '/email-templates' : '/zalo-templates';

    try {
      const detailRes = await api.get(`${endpoint}/${templateSummary.id}`);
      const tpl = detailRes.data?.data;
      if (!tpl) throw new Error('Template not found');

      const draftData = buildLibraryDraftFromTemplate(tpl, {
        channel: apiChannel,
        planSlotKey: slotKey,
        _planTemplate: true,
        _planDay: day,
        _planSlotId: slotKey,
        _planSlotKey: slotKey,
        _planSlotIndex: slotOrder,
        _planSendTime: slot.sendTime || null,
        _planSummary: slot.summary || dayItem.summary || '',
      }, apiChannel);

      const assistantMsg = {
        role: 'assistant',
        content: t('aiChatbot.existingTemplatePicked', {
          name: draftData.templateName,
          day,
        }) || `Đã chọn template «${draftData.templateName}» cho Ngày ${day}. Xác nhận để tiếp tục.`,
        type: 'template_draft',
        data: draftData,
      };

      setMessages((prev) => [...prev, assistantMsg]);
      setContentPlanWorkflow((prev) => {
        if (!prev) return prev;
        const exists = prev.draftTemplates.some((item) => String(item._planSlotKey) === String(slotKey));
        return {
          ...prev,
          draftTemplates: exists ? prev.draftTemplates : [...prev.draftTemplates, draftData],
          generatingDay: null,
          failedDay: null,
          awaitingDayConfirm: false,
          status: 'waiting_template_save',
        };
      });

      const remainingSlots = slots.slice(1);
      if (remainingSlots.length > 0) {
        setTemplatePickerContext({ mode: 'pick', dayItem, slots: remainingSlots });
      } else {
        setTemplatePickerContext(null);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || err.message || t('aiChatbot.templateLoadFailed') || 'Không tải được template.');
    }
  };

  const getSlotDelayHours = (slot, day, slotIndex, baseHour) => {
    const parsed = parseHourFromSendTime(slot.sendTime);
    if (parsed !== null) {
      const absoluteHour = (day - 1) * 24 + parsed;
      return Math.max(0, Math.round(absoluteHour - baseHour));
    }

    if (Number.isFinite(Number(slot.delayValue)) && slot.delayUnit) {
      const rawDelay = Number(slot.delayValue);
      const unit = String(slot.delayUnit).toLowerCase();
      if (unit === 'hours') return rawDelay;
      if (unit === 'days') return rawDelay * 24;
      if (unit === 'minutes') return Math.max(0, Math.round(rawDelay / 60));
    }

    const fallbackHour = (day - 1) * 24 + ((slotIndex - 1) * 11);
    return Math.max(0, Math.round(fallbackHour - baseHour));
  };

  const buildCampaignScriptFromSavedTemplates = (workflow) => {
    const plan = workflow?.plan;
    const saved = Array.isArray(workflow?.savedTemplates) ? workflow.savedTemplates : [];
    if (!plan || saved.length === 0) return null;

    const ordered = [...saved].sort((a, b) => {
      if (a.day !== b.day) return a.day - b.day;
      return a.slotIndex - b.slotIndex;
    });

    const firstSlot = ordered[0];
    const firstParsedHour = parseHourFromSendTime(firstSlot?.sendTime);
    const baseHour = firstParsedHour !== null
      ? ((firstSlot.day - 1) * 24 + firstParsedHour)
      : ((firstSlot.day - 1) * 24);

    const channel = normalizeChannel(plan.days?.[0]?.channel || ordered[0]?.channel || 'zalo');
    const campaignName = channel === 'email'
      ? `Email Auto Plan ${new Date().toLocaleDateString('vi-VN')}`
      : channel === 'zalo_group'
        ? `Zalo nhóm Auto Plan ${new Date().toLocaleDateString('vi-VN')}`
        : `Zalo Auto Plan ${new Date().toLocaleDateString('vi-VN')}`;
    const description = buildCampaignDescription(workflow);

    if (channel === 'email') {
      const emailSteps = ordered.map((slot, idx) => ({
        templateId: Number(slot.templateId),
        emailSubject: slot.subject || slot.templateName || `Email ${idx + 1}`,
        emailBody: slot.bodyHtml || '',
        delayValue: getSlotDelayHours(slot, slot.day, slot.slotIndex, baseHour),
        delayUnit: 'hours',
        delayFrom: 'start',
        enableLinkTracking: true,
        templateMappings: [],
      }));

      return {
        campaignName,
        description,
        campaignType: 'email',
        isAiDraft: true,
        metadata: workflow?.sourcePrompt ? { sourcePrompt: workflow.sourcePrompt } : undefined,
        nodes: [
          { tempId: 'n1', nodeType: 'trigger', nodeSubtype: 'manual', nodeName: 'Bắt đầu', nodeDescription: '', positionX: 100, positionY: 200, config: {} },
          { tempId: 'n2', nodeType: 'data', nodeSubtype: 'interested_customers', nodeName: 'Danh sách khách', nodeDescription: 'Khách từ database', positionX: 350, positionY: 200, config: { interestedCustomerType: 'both', interestedLimit: 1000 } },
          {
            tempId: 'n3',
            nodeType: 'action',
            nodeSubtype: 'send_email',
            nodeName: 'Chuỗi Email theo ngày',
            nodeDescription: `Tự động tạo từ content plan ${ordered.length} template`,
            positionX: 650,
            positionY: 200,
            config: {
              fromEmailId: null,
              sendMode: 'schedule',
              recipientSource: 'node',
              recipientNodeId: 'n2',
              recipientField: 'email',
              saveMessageLog: true,
              emailSteps,
            },
          },
          { tempId: 'n4', nodeType: 'end', nodeSubtype: 'end', nodeName: 'Kết thúc', nodeDescription: '', positionX: 920, positionY: 200, config: {} },
        ],
        connections: [
          { sourceNodeId: 'n1', targetNodeId: 'n2' },
          { sourceNodeId: 'n2', targetNodeId: 'n3' },
          { sourceNodeId: 'n3', targetNodeId: 'n4' },
        ],
      };
    }

    if (channel === 'zalo_group') {
      const zaloGroupTemplateSteps = ordered.map((slot, idx) => ({
        templateId: Number(slot.templateId),
        message: slot.bodyText || slot.summary || `Tin nhắn nhóm ${idx + 1}`,
        delayValue: getSlotDelayHours(slot, slot.day, slot.slotIndex, baseHour),
        delayUnit: 'hours',
        delayFrom: 'start',
        enableLinkTracking: true,
        templateMappings: [],
      }));

      return {
        campaignName,
        description,
        campaignType: 'zalo_group',
        isAiDraft: true,
        metadata: workflow?.sourcePrompt ? { sourcePrompt: workflow.sourcePrompt } : undefined,
        nodes: [
          { tempId: 'n1', nodeType: 'trigger', nodeSubtype: 'manual', nodeName: 'Bắt đầu', nodeDescription: '', positionX: 100, positionY: 200, config: {} },
          { tempId: 'n2', nodeType: 'action', nodeSubtype: 'select_zalo_account', nodeName: 'Chọn tài khoản Zalo', nodeDescription: '', positionX: 300, positionY: 200, config: { zaloAccountId: null } },
          { tempId: 'n3', nodeType: 'data', nodeSubtype: 'get_all_groups', nodeName: 'Danh sách nhóm', nodeDescription: 'Lấy tất cả nhóm Zalo', positionX: 500, positionY: 200, config: { zaloGroupAccountNodeId: 'n2' } },
          {
            tempId: 'n4',
            nodeType: 'action',
            nodeSubtype: 'send_zalo_group',
            nodeName: 'Chuỗi Zalo nhóm theo ngày',
            nodeDescription: `Tự động tạo từ content plan ${ordered.length} template`,
            positionX: 750,
            positionY: 200,
            config: {
              zaloAccountId: null,
              zaloGroupSource: 'node',
              zaloGroupNodeId: 'n3',
              zaloGroupField: 'groupId',
              zaloGroupSendMode: 'schedule',
              saveMessageLog: true,
              zaloGroupTemplateSteps,
            },
          },
          { tempId: 'n5', nodeType: 'end', nodeSubtype: 'end', nodeName: 'Kết thúc', nodeDescription: '', positionX: 1000, positionY: 200, config: {} },
        ],
        connections: [
          { sourceNodeId: 'n1', targetNodeId: 'n2' },
          { sourceNodeId: 'n2', targetNodeId: 'n3' },
          { sourceNodeId: 'n3', targetNodeId: 'n4' },
          { sourceNodeId: 'n4', targetNodeId: 'n5' },
        ],
      };
    }

    const zaloPersonalTemplateSteps = ordered.map((slot, idx) => ({
      templateId: Number(slot.templateId),
      message: slot.bodyText || slot.summary || `Tin nhắn ${idx + 1}`,
      delayValue: getSlotDelayHours(slot, slot.day, slot.slotIndex, baseHour),
      delayUnit: 'hours',
      delayFrom: 'start',
      enableLinkTracking: true,
      templateMappings: [],
    }));

    return {
      campaignName,
      description,
      campaignType: 'zalo',
      isAiDraft: true,
      metadata: workflow?.sourcePrompt ? { sourcePrompt: workflow.sourcePrompt } : undefined,
      nodes: [
        { tempId: 'n1', nodeType: 'trigger', nodeSubtype: 'manual', nodeName: 'Bắt đầu', nodeDescription: '', positionX: 100, positionY: 200, config: {} },
        { tempId: 'n2', nodeType: 'data', nodeSubtype: 'interested_customers', nodeName: 'Danh sách khách', nodeDescription: 'Khách từ database', positionX: 350, positionY: 200, config: { interestedCustomerType: 'both', interestedLimit: 1000 } },
        {
          tempId: 'n3',
          nodeType: 'action',
          nodeSubtype: 'send_zalo_personal',
          nodeName: 'Chuỗi Zalo theo ngày',
          nodeDescription: `Tự động tạo từ content plan ${ordered.length} template`,
          positionX: 650,
          positionY: 200,
          config: {
            zaloAccountId: null,
            zaloRecipientSource: 'node',
            zaloRecipientNodeId: 'n2',
            zaloRecipientField: 'phone',
            zaloRecipientType: 'phone',
            zaloPersonalSendMode: 'schedule',
            saveMessageLog: true,
            zaloPersonalTemplateSteps,
          },
        },
        { tempId: 'n4', nodeType: 'end', nodeSubtype: 'end', nodeName: 'Kết thúc', nodeDescription: '', positionX: 920, positionY: 200, config: {} },
      ],
      connections: [
        { sourceNodeId: 'n1', targetNodeId: 'n2' },
        { sourceNodeId: 'n2', targetNodeId: 'n3' },
        { sourceNodeId: 'n3', targetNodeId: 'n4' },
      ],
    };
  };

  const createCampaignDraftFromPlan = async () => {
    if (!contentPlanWorkflow?.awaitingCampaignConfirm || contentPlanWorkflow?.isCreatingCampaign) return;

    const script = applyWizardSelectionsToScript(buildCampaignScriptFromSavedTemplates(contentPlanWorkflow), wizardContext);
    if (!script) {
      toast.error('Chưa có template đã lưu để tạo chiến dịch.');
      return;
    }
    // Rà soát C P2-7 — nguồn landing chưa chọn landing nào: không tạo (đừng để người nhận lặng lẽ thành khách DB / mọi lead).
    if (script.landingSelectionMissing) {
      toast.error(t('aiChatbot.landingSelectionMissing'));
      return;
    }

    setContentPlanWorkflow((prev) => (prev ? { ...prev, isCreatingCampaign: true } : prev));
    const loadingToast = toast.loading('Đang tạo campaign draft từ các template đã lưu...');
    try {
      const res = await aiApi.createCampaignFromDraft(script, [], directRecipients);
      if (res.success) {
        toast.success('Đã tạo campaign draft thành công!', { id: loadingToast });
        closeWizardAfterCreate({
          campaignId: res.campaignId ?? null,
          content: `🎉 Đã tạo chiến dịch draft "${script.campaignName}". Mình mở Campaign Builder để bạn review trước khi chạy.`,
        });
        if (res.campaignId) {
          navigate(`/app/campaigns/${res.campaignId}`);
          onToggle?.();
        }
      } else {
        toast.error(res.message || 'Không thể tạo campaign draft.', { id: loadingToast });
        setContentPlanWorkflow((prev) => (prev ? { ...prev, isCreatingCampaign: false } : prev));
      }
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Không thể tạo campaign draft.', { id: loadingToast });
      setContentPlanWorkflow((prev) => (prev ? { ...prev, isCreatingCampaign: false } : prev));
    }
  };

  const shouldHandlePlanConfirmationByText = (text) => {
    if (!text || !contentPlanWorkflow) return false;
    // Khi đang chờ duyệt plan — không dùng nhánh day-confirm (thiếu approve_plan).
    const waitingPlanApproval = contentPlanWorkflow.requiresApproval !== false
      && !contentPlanWorkflow.planApproved
      && contentPlanWorkflow.status === 'waiting_day_confirm';
    if (waitingPlanApproval) return false;
    if (!DAY_CONFIRM_REGEX.test(text.trim())) return false;
    return contentPlanWorkflow.awaitingDayConfirm || contentPlanWorkflow.awaitingCampaignConfirm;
  };

  const handleCancelPlanByText = async () => {
    enqueueWizardPatch('reset_plan');
    setContentPlanWorkflow(null);
    setPendingCampaignData(null);
    setPendingCampaignPrompt(null);
    setMessages((prev) => [...prev, {
      role: 'user',
      content: locale === 'en' ? 'cancel' : 'huỷ',
    }, {
      role: 'assistant',
      content: locale === 'en'
        ? 'Stopped. The content plan was cleared. Tell me if you want to start a new campaign.'
        : 'Đã dừng. Kế hoạch nội dung đã được xoá. Bạn muốn tạo chiến dịch mới thì nói mình nhé.',
    }]);
  };

  const handleDismissWizardCard = () => {
    closeWizardAfterAbandon({
      messageCount: messages.length,
      content: locale === 'en'
        ? 'Understood, stopped. Tell me if you want to create a campaign or send messages later.'
        : 'Mình hiểu rồi, đã dừng. Khi nào bạn cần tạo chiến dịch hoặc gửi tin thì cứ nói mình nhé.',
    });
  };

  const handlePlanConfirmationByText = async () => {
    if (!contentPlanWorkflow) return;
    if (contentPlanWorkflow.awaitingCampaignConfirm) {
      await createCampaignDraftFromPlan();
      return;
    }
    if (!contentPlanWorkflow.awaitingDayConfirm || !contentPlanWorkflow.pendingDay) return;
    const dayItem = contentPlanWorkflow.plan.days.find((d) => d.day === contentPlanWorkflow.pendingDay);
    if (!dayItem) return;
    await handleGenerateDayTemplate(dayItem);
  };

  const sendChatMessage = async (trimmedInput, messageFiles = [], options = {}) => {
    const { silentUser = false, historyBase = null, intent = null } = options;
    if (isSendingRef.current) return;
    if (aiBillingBlock) {
      notifyAiRequestError({
        response: {
          data: {
            code: 'RESOURCE_LIMIT_EXCEEDED',
            resource: aiBillingBlock.type === 'expired' ? 'ai_credit' : 'ai_credit',
            upgradeRequired: true,
            message: aiBillingBlock.type === 'expired'
              ? t('aiChatbot.planExpired')
              : t('aiChatbot.aiCreditExceeded'),
          },
        },
      });
      return;
    }
    if (!trimmedInput && !messageFiles.length) return;

    isSendingRef.current = true;

    let mySessionId = currentSessionId;
    const baseMessages = historyBase ?? messages;
    const update = makeUpdater(mySessionId, [...baseMessages]);
    if (mySessionId) markTabPending(mySessionId);

    const wizardMarker = parseWizardMarker(trimmedInput);
    const userMsg = {
      role: 'user',
      content: trimmedInput,
      files: [...messageFiles],
      silent: silentUser || Boolean(wizardMarker),
    };
    const newHistory = [...(wizardMarker ? stripWizardCards(baseMessages) : baseMessages), userMsg];
    update(newHistory);
    setIsTyping(true);

    // Founder AI Copilot (Streaming NDJSON + Native Tool Calling):
    // Bật mặc định ở dev/production cho lượt chat tự nhiên (không đính tệp, không trong wizard cũ, không gọi sinh landing riêng).
    // Trong môi trường Vitest, chỉ chạy nhánh Copilot khi spec mock `aiApi.copilotStream` để giữ nguyên 100% spec wizard cũ.
    const isTestEnv = Boolean(
      import.meta.env?.MODE === 'test'
      || import.meta.env?.VITEST
      || Boolean(aiApi.chat?.mock)
    );
    const copilotMockedInTest = Boolean(aiApi.copilotStream?.__copilotEnabledInTest);
    const useCopilotStream = (
      !isSuperAdmin
      && typeof aiApi.copilotStream === 'function'
      && (!isTestEnv || copilotMockedInTest)
      && !wizardMarker
      && !intent
      && !contentPlanWorkflow
      && !IS_NEW_LANDING_REQ_RE.test(trimmedInput)
    );

    if (useCopilotStream) {
      const streamPlaceholderId = `copilot_stream_${Date.now()}`;
      const abortController = new AbortController();
      copilotAbortRef.current = abortController;
      update((prev) => [
        ...prev,
        {
          id: streamPlaceholderId,
          role: 'assistant',
          type: 'copilot',
          content: '',
          streaming: true,
          data: { toolCalls: [], actionCards: [], quickReplies: [] },
        },
      ]);

      const patchStreamMessage = (updaterFn) => {
        update((prev) => prev.map((m) => (m.id === streamPlaceholderId ? updaterFn(m) : m)));
      };

      try {
        const terminal = await aiApi.copilotStream(
          {
            history: newHistory,
            files: userMsg.files,
            sessionId: currentSessionId,
            latestScenario: activeCanvasScenario || latestCopilotScenario,
            locale,
          },
          {
            signal: abortController.signal,
            onEvent: (event) => {
              if (!event || typeof event !== 'object') return;
              if (event.type === 'tool_start') {
                patchStreamMessage((m) => ({
                  ...m,
                  data: {
                    ...(m.data || {}),
                    toolCalls: [
                      ...(m.data?.toolCalls || []),
                      { tool: event.tool, label: event.label, status: 'running' },
                    ],
                  },
                }));
              } else if (event.type === 'tool_done') {
                patchStreamMessage((m) => ({
                  ...m,
                  data: {
                    ...(m.data || {}),
                    toolCalls: (m.data?.toolCalls || []).map((tc) => (
                      tc.tool === event.tool && tc.status === 'running'
                        ? { ...tc, status: event.ok ? 'done' : 'error', ok: event.ok }
                        : tc
                    )),
                  },
                }));
              } else if (event.type === 'delta' && event.text) {
                patchStreamMessage((m) => ({
                  ...m,
                  content: `${m.content || ''}${event.text}`.replace(/\n?\[quick_replies:[\s\S]*$/i, ''),
                }));
              } else if (event.type === 'action_card' && event.card) {
                if (event.card.kind === 'scenario_draft' && event.card.scenario) {
                  setLatestCopilotScenario(event.card.scenario);
                  setActiveCanvasScenario((cur) => (cur ? event.card.scenario : cur));
                }
                patchStreamMessage((m) => ({
                  ...m,
                  data: {
                    ...(m.data || {}),
                    actionCards: [...(m.data?.actionCards || []), event.card],
                  },
                }));
              }
            },
          }
        );

        const resData = terminal?.data || {};
        refreshAiCredits();
        const returnedSessionId = resData.sessionId;
        if (returnedSessionId && !currentSessionId) {
          mySessionId = returnedSessionId;
          markTabPending(mySessionId);
          setCurrentSessionId(returnedSessionId);
          currentSessionIdRef.current = returnedSessionId;
          setSessions((prev) => [
            {
              id: returnedSessionId,
              title: resData.sessionTitle || trimmedInput.slice(0, 60),
              updated_at: new Date().toISOString(),
              created_at: new Date().toISOString(),
            },
            ...prev,
          ]);
        } else if (returnedSessionId) {
          setSessions((prev) => prev.map((s) => (
            s.id === returnedSessionId ? { ...s, updated_at: new Date().toISOString() } : s
          )));
        }

        if (resData.latestScenario) {
          setLatestCopilotScenario(resData.latestScenario);
        }

        patchStreamMessage((m) => ({
          ...m,
          id: resData.messageId || m.id,
          content: resData.message || m.content || 'Mình đã xử lý xong yêu cầu của bạn rồi nhé!',
          streaming: false,
          data: {
            ...(m.data || {}),
            quickReplies: Array.isArray(resData.quickReplies) ? resData.quickReplies : [],
            actionCards: Array.isArray(resData.actionCards) && resData.actionCards.length > 0
              ? resData.actionCards
              : (m.data?.actionCards || []),
            toolCalls: Array.isArray(resData.toolCalls) && resData.toolCalls.length > 0
              ? resData.toolCalls.map((tc) => ({ ...tc, status: tc.ok === false ? 'error' : 'done' }))
              : (m.data?.toolCalls || []),
          },
        }));
      } catch (err) {
        if (abortController.signal.aborted || err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') {
          patchStreamMessage((m) => ({
            ...m,
            streaming: false,
            content: m.content || 'Đã dừng trả lời.',
          }));
        } else {
          const errMsg = getAiQuotaErrorMessage(err) || err.response?.data?.message || err.message || 'Trợ lý AI đang bận, bạn thử gửi lại nhé.';
          patchStreamMessage((m) => ({
            ...m,
            streaming: false,
            content: m.content ? `${m.content}\n\n⚠️ ${errMsg}` : `⚠️ ${errMsg}`,
          }));
          toast.error(errMsg);
        }
      } finally {
        if (copilotAbortRef.current === abortController) copilotAbortRef.current = null;
        setIsTyping(false);
        isSendingRef.current = false;
        clearTabPending(mySessionId);
      }
      return;
    }

    try {
      const response = await aiApi.chat(newHistory, userMsg.files, currentSessionId, locale, intent);
      if (response.success) {
        refreshAiCredits();
        const {
          type,
          content,
          data,
          missing_fields,
          sessionId: returnedSessionId,
          sessionTitle,
          messageId = null,
        } = response.data;
        // PR-C2: gates SAU lượt do server trả (BE cũ / đường help không có → null → rơi về suy từ lịch sử).
        const turnWizardGates = extractServerWizardState(response.data.wizardState)?.gates || null;
        applyServerWizardState(response.data.wizardState, countUserMessages(newHistory));
        const wizardContextAfterTurn = () => (turnWizardGates ? contextFromServerGates(turnWizardGates) : deriveWizardContext(newHistory));
        if (returnedSessionId && !currentSessionId) {
          mySessionId = returnedSessionId;
          markTabPending(mySessionId);
          setCurrentSessionId(returnedSessionId);
          // Đồng bộ ref NGAY (effect chỉ chạy sau render) như đường dán HTML, để lượt ghi nền gọi ngay
          // trong hàm này (vòng kiểm landing ở dưới) thấy đúng phiên. CHỈ ở nhánh phiên mới: phiên đã có
          // mà người dùng mở phiên khác trong lúc chờ thì ref phải giữ phiên ĐANG MỞ — gán ở đây cho mọi
          // phiên làm trả lời của phiên này hiện sang phiên kia (test 9, 10).
          currentSessionIdRef.current = returnedSessionId;
          setSessions(prev => [{ id: returnedSessionId, title: sessionTitle || trimmedInput.slice(0, 60), updated_at: new Date().toISOString(), created_at: new Date().toISOString() }, ...prev]);
        } else if (returnedSessionId) {
          setSessions(prev => prev.map(s => s.id === returnedSessionId ? { ...s, updated_at: new Date().toISOString() } : s));
        }

        if (type === 'ask_campaign_details' && data) {
          setPendingCampaignPrompt(trimmedInput);
          setPendingCampaignData(data);
          update(prev => appendWizardAssistantMessage(prev, { role: 'assistant', content, type, data }));
          return;
        }

        if (type === 'ask_landing_details' && data) {
          setPendingLandingPrompt(trimmedInput);
          setPendingLandingData(data);
          update(prev => [...prev, { role: 'assistant', content, type, data }]);
          return;
        }

        if (['ask_sender_account', 'email_setup_guide', 'zalo_qr_login', 'zalo_group_picker'].includes(type)) {
          setPendingCampaignPrompt(null);
          setPendingCampaignData(null);
          update(prev => appendWizardAssistantMessage(prev, { role: 'assistant', content, type, data: data || {} }));
          return;
        }

        if (type === 'content_plan' && data) {
          const normalizedPlan = normalizeContentPlanData(data);
          // Plan rỗng (AI trả 0 ngày) — message riêng, đừng báo nhầm "chỉ hỗ trợ 1 kênh"
          if (!normalizedPlan.days.length) {
            update((prev) => [...prev, {
              role: 'assistant',
              content: t('aiChatbot.contentPlanEmpty')
                || 'Kế hoạch AI trả về chưa có ngày nào. Bạn mô tả lại số ngày và nội dung muốn gửi giúp mình nhé (ví dụ: "5 email trong 5 ngày ra mắt sản phẩm").',
            }]);
            return;
          }
          const channels = new Set(
            normalizedPlan.days.flatMap((dayItem) => dayItem.slots.map((slot) => normalizeChannel(slot.channel || dayItem.channel)))
          );
          if (channels.size !== 1 || !PLAN_SUPPORTED_CHANNELS.has([...channels][0])) {
            update((prev) => [...prev, {
              role: 'assistant',
              content: t('aiChatbot.contentPlanUnsupportedChannel'),
            }]);
            return;
          }

          setContentPlanWorkflow({
            sourcePrompt: trimmedInput,
            description: data?.description || normalizedPlan.description || '',
            plan: normalizedPlan,
            pendingDay: normalizedPlan.days[0]?.day || null,
            completedDays: [],
            savedTemplates: [],
            draftTemplates: [],
            savedCountByDay: {},
            generatingDay: null,
            failedDay: null,
            awaitingDayConfirm: true,
            awaitingCampaignConfirm: false,
            isCreatingCampaign: false,
            isGeneratingAll: false,
            allDraftsRequested: false,
            requiresApproval: data.requiresApproval !== false,
            status: 'waiting_day_confirm',
          });
          setPendingCampaignPrompt(null);
          setPendingCampaignData(null);
          setCurrentScript(null);
          update((prev) => [...prev, {
            role: 'assistant',
            content: content || `Mình đã lên kế hoạch ${normalizedPlan.totalDays} ngày.`,
            type,
            data: normalizedPlan,
          }, {
            role: 'assistant',
            type: 'content_plan_actions',
            data: { firstDay: normalizedPlan.days[0]?.day || null },
            content: data.requiresApproval === false
              ? (t('aiChatbot.planStartDayHint') || 'Bạn muốn bắt đầu tạo nháp Ngày 1?')
              : (t('aiChatbot.planApprovalHint') || 'Xem kế hoạch bên trên. Nếu ổn bấm Đồng ý; nếu cần sửa bấm Chỉnh lại kế hoạch.'),
          }]);
          return;
        }

        if (type === 'suggest_content_plan' && data) {
          setPendingCampaignPrompt(null);
          setPendingCampaignData(null);
          update(prev => appendWizardAssistantMessage(prev, { role: 'assistant', content, type, data }));
          return;
        }

        if (type === 'confirm_create' && data) {
          // Derive từ newHistory (thay vì wizardContext state) để không bỏ sót
          // tin nhắn vừa gửi trong lượt này (ví dụ link Google Sheet vừa dán)
          const mergedScript = applyWizardSelectionsToScript(data, wizardContextAfterTurn());
          await prepareAndShowCampaignConfirmation(mergedScript, { sessionId: mySessionId, update, content });
          return;
        }

        if (type === 'create_and_run' && data) {
          // Rà soát C P1-4: KHÔNG tạo + chạy thẳng từ câu trả lời của model nữa. BE chỉ giữ `create_and_run` khi người dùng GÕ rõ
          // "tạo và chạy"; dù vậy vẫn đi qua thẻ xác nhận (xem trước nội dung, người nhận, tài khoản gửi) và chỉ chạy khi họ bấm
          // nút "Tạo và chạy" (handleConfirmCreateAndRun).
          const mergedScript = applyWizardSelectionsToScript(data, wizardContextAfterTurn());
          await prepareAndShowCampaignConfirmation(mergedScript, { sessionId: mySessionId, update, content, runAfterCreate: true });
          return;
        }

        if (type === 'confirm_create' && data) {
          await prepareAndShowCampaignConfirmation(data, { sessionId: mySessionId, update, content });
          return;
        }

        // Lượt chat tự tạo trang (AI thấy đủ thông tin, không qua bảng hỏi): cùng vòng kiểm + tự sửa
        // như đường sinh trang chuẩn. Server đã cấp ngân sách tự sửa cho tin này và trả id của nó.
        if (type === 'landing_page' && typeof data?.html === 'string' && data.html.trim()) {
          update(prev => [...prev, {
            role: 'assistant', content, type,
            ...(messageId ? { id: messageId } : {}),
            data: { ...data, layoutStatus: 'checking' },
          }]);
          // Không await: thẻ hiện ngay, đo + tự sửa chạy nền rồi ghi kết quả vào thẻ.
          runLandingLayoutCheck({ sessionId: mySessionId, messageId, page: data });
          return;
        }

        // PR-9 (C P2-5 / B-5): backend mới chỉ trả Ý ĐỊNH sinh trang (prompt đã chuẩn bị + tệp của lượt), KHÔNG sinh trong lượt chat nữa
        // (trước đây chat + sinh nối tiếp trong một request → 524, và logo/ảnh khách vừa gửi không tới được trang). Tự gọi route sinh
        // (luồng NDJSON, có tự kiểm hiển thị) ngay trong lượt này: ô nhập vẫn khoá và chấm "đang gõ" vẫn hiện tới khi trang về.
        if (type === 'landing_page' && data?.needsGeneration === true && typeof data.prompt === 'string' && data.prompt.trim()) {
          await generateLandingFromChatIntent({ data, content, sessionId: mySessionId, update });
          return;
        }

        update(prev => [...prev, {
          role: 'assistant', content, type, data,
          missing_fields: missing_fields || [],
        }]);
      }
    } catch (error) {
      update(prev => [...prev, {
        role: 'assistant',
        content: `⚠️ Lỗi: ${getAiRequestErrorMessage(error)}`
      }]);
    } finally {
      setIsTyping(false);
      setLandingStage(null);
      isSendingRef.current = false;
      clearTabPending(mySessionId);
    }
  };

  /**
   * Hiện thẻ landing vừa sinh (chung cho đường bảng hỏi và đường ý định từ chat): cập nhật credit, báo nếu chưa lưu được vào phiên
   * (B-18), thêm thẻ mang id tin server đã lưu, rồi đo + tự sửa hiển thị chạy nền.
   */
  const showGeneratedLandingCard = (resData, { update, sessionId }) => {
    refreshAiCredits();
    const { title, html, css, leadFormDraft, leadFormConfig, formDrafts, messageId: newMessageId = null } = resData;
    // B-18: sinh xong (đã trừ credit) mà không ghi được vào phiên → báo thật, và không tự sửa (không có tin để sửa).
    const savedToSession = resData.saved !== false;
    if (!savedToSession) toast(t('aiChatbot.landingNotSavedToSession'), { icon: '⚠️', duration: 8000 });
    update(prev => [...prev, {
      role: 'assistant',
      content: `Đã tạo landing page "${title}" cho bạn! Bạn có thể xem trước và lưu vào thư viện.`,
      type: 'landing_page',
      // id tin đã lưu ở server (data.messageId): vòng tự sửa cần nó để server đếm trần lượt theo tin.
      ...(newMessageId ? { id: newMessageId } : {}),
      data: {
        title, html, css,
        ...(leadFormDraft ? { leadFormDraft, leadFormConfig } : {}),
        // PR-7a: nháp biểu mẫu AI theo chỗ trống có loại (chỉ khi AI_LANDING_FORM_MODE=form) — gửi kèm lúc "Lưu & xuất bản".
        ...(Array.isArray(formDrafts) && formDrafts.length > 0 ? { formDrafts } : {}),
        layoutStatus: 'checking',
      },
    }]);
    // Không await: thẻ hiện ngay, đo + tự sửa chạy nền rồi ghi kết quả vào thẻ.
    runLandingLayoutCheck({ sessionId, messageId: newMessageId, page: { title, html, css }, allowAutoFix: savedToSession });
  };

  /**
   * Lượt chat trả ý định `landing_page` (PR-9): hiện câu dẫn của trợ lý rồi gọi route sinh với `sessionId` + tệp của lượt. Server đã lưu tin
   * user (kèm tệp) ở lượt chat nên truyền `skipUserMessage` để chỉ thêm thẻ landing_page; route sinh trừ 1 credit khi khách nhận được trang.
   */
  const generateLandingFromChatIntent = async ({ data, content, sessionId, update }) => {
    if (content) update(prev => [...prev, { role: 'assistant', content }]);
    try {
      const response = await aiApi.generateLandingPage(
        data.prompt,
        null,
        Array.isArray(data.files) ? data.files : [],
        sessionId,
        null,
        null,
        { onStage: setLandingStage, locale: data.contentLocale, skipUserMessage: true },
      );
      if (response?.success && response.data) {
        showGeneratedLandingCard(response.data, { update, sessionId });
      }
    } catch (err) {
      update(prev => [...prev, {
        role: 'assistant',
        content: `Có lỗi khi tạo landing page: ${getAiRequestErrorMessage(err)}`,
      }]);
    }
  };

  const emitWizardAnswer = async (payload, readableText) => {
    const filesToSend = [...uploadedFiles];
    setUploadedFiles([]);
    await sendChatMessage(buildWizardMarkerText(payload, readableText), filesToSend);
  };

  const handleWizardSenderSelect = async (account, channel = null, options = {}) => {
    const { viaQr = false } = options;
    const selectedChannel = channel || wizardContext.channel || 'zalo';
    await emitWizardAnswer(
      {
        gate: 'senderAccount',
        channel: selectedChannel,
        accountId: account.id,
        accountName: account.name || account.displayName || account.email || `#${account.id}`,
        ...(viaQr ? { viaQr: true } : {}),
      },
      selectedChannel === 'email'
        ? `Tôi chọn email sender "${account.name || account.email || account.id}".`
        : selectedChannel === 'telegram' || selectedChannel === 'whatsapp'
          ? `Tôi chọn tài khoản ${selectedChannel === 'telegram' ? 'Telegram' : 'WhatsApp'} "${account.name || account.id}".`
          : `Tôi chọn tài khoản Zalo "${account.name || account.displayName || account.id}".`
    );
  };

  const handleWizardSenderOther = async (channel) => {
    const selectedChannel = channel || wizardContext.channel || 'zalo';
    const marker = buildWizardMarkerText(
      { gate: 'senderAccount', channel: selectedChannel, other: true },
      selectedChannel === 'email' ? 'Tôi muốn dùng email sender khác.' : 'Tôi muốn kết nối tài khoản Zalo khác.'
    );
    if (selectedChannel === 'email') {
      await sendChatMessage(marker);
      return;
    }
    setMessages((prev) => [
      ...stripWizardCards(prev),
      { role: 'user', content: marker, silent: true },
      {
        role: 'assistant',
        type: 'zalo_qr_login',
        content: t('aiChatbot.wizardZaloQrPrompt') || 'Quét QR để kết nối tài khoản Zalo rồi mình sẽ tiếp tục.',
        data: { channel: selectedChannel },
      },
    ]);
  };

  const mapZaloAccountsForPicker = (rawAccounts = []) => {
    const list = Array.isArray(rawAccounts) ? rawAccounts : [];
    return list.map((account) => ({
      id: account.id,
      name: account.displayName || account.display_name || account.zaloName || account.zalo_name || `Zalo #${account.id}`,
      email: null,
      status: account.status || 'unknown',
      isDefault: Boolean(account.isDefault ?? account.is_default),
      usable: account.status === 'connected'
        && account.isActive !== false
        && account.is_active !== false,
    }));
  };

  const handleWizardZaloBackToAccounts = async (channel) => {
    const selectedChannel = channel || wizardContext.channel || 'zalo';
    try {
      const response = await zaloSettingsApiService.listAccounts();
      const payload = response?.data?.data ?? response?.data ?? [];
      const rawList = Array.isArray(payload) ? payload : (payload.items || []);
      const accounts = mapZaloAccountsForPicker(rawList);
      const usableCount = accounts.filter((account) => account.usable).length;

      setMessages((prev) => [
        ...stripWizardCards(prev),
        {
          role: 'assistant',
          content: t('aiChatbot.wizardChooseZaloAccount') || 'Bạn chọn tài khoản Zalo sẽ dùng cho chiến dịch nhé.',
          type: 'ask_sender_account',
          data: {
            channel: selectedChannel,
            accounts,
            allowOther: true,
            noUsableAccount: usableCount === 0,
          },
        },
      ]);
    } catch (error) {
      toast.error(error?.response?.data?.message || t('aiChatbot.wizardZaloAccountLoadFailed') || 'Không tải được danh sách tài khoản Zalo.');
    }
  };

  const handleWizardGroupsSubmit = async (groupIds, groups = []) => {
    const labels = groups
      .filter((group) => groupIds.includes(group.groupId || group.group_id || group.id))
      .map((group) => group.groupName || group.group_name || group.name)
      .filter(Boolean);
    await emitWizardAnswer(
      { gate: 'zaloGroups', accountId: wizardContext.senderAccountId, groupIds },
      `Tôi chọn ${groupIds.length} nhóm Zalo${labels.length ? `: ${labels.join(', ')}` : ''}.`
    );
  };

  // Rà soát C P2-7 — cổng chọn landing: marker mang slug (hoặc all:true tường minh). Tên landing đi kèm dòng chữ cho dễ đọc; slug mới là
  // nguồn sự thật (backend đọc từ marker, không đọc từ chữ).
  const handleWizardLandingSubmit = async ({ slugs = [], all = false, landings = [] } = {}) => {
    if (all) {
      await emitWizardAnswer({ gate: 'landingLeads', all: true }, 'Tôi chọn tất cả landing.');
      return;
    }
    const names = landings
      .filter((landing) => slugs.includes(landing.slug))
      .map((landing) => landing.title || landing.slug);
    await emitWizardAnswer(
      { gate: 'landingLeads', slugs },
      `Tôi chọn ${slugs.length} landing${names.length ? `: ${names.join(', ')}` : ''}.`
    );
  };

  // Rà soát C P3-4 — marker chỉ mang SỐ LƯỢNG (và câu chữ không còn tên bạn bè): danh sách UID đi vào prompt Gemini MỌI lượt sau đó (tới 50.000 UID
  // + ≤5 tên). UID nằm ở `wizard_state` trên server: ghi bằng action `set_zalo_friends` và CHỜ xong rồi mới gửi marker — nếu ghi lỗi thì dừng
  // (không quay lại nhét UID vào marker, không để backend nhận marker mà thiếu danh sách rồi hỏi lại im lặng).
  const handleWizardFriendsSubmit = async (friendIds, friends = []) => {
    const sessionId = currentSessionIdRef.current;
    if (!sessionId) {
      toast.error(t('aiChatbot.wizardFriendsSaveFailed'));
      return;
    }
    try {
      await aiApi.patchWizardState(sessionId, 'set_zalo_friends', { friendIds });
    } catch (error) {
      toast.error(error?.response?.data?.message || t('aiChatbot.wizardFriendsSaveFailed'));
      return;
    }
    directRecipientsRef.current = { uids: friendIds, friends };
    setDirectRecipients({ uids: friendIds, friends });
    await emitWizardAnswer(
      { gate: 'zaloFriends', accountId: wizardContext.senderAccountId, friendCount: friendIds.length },
      `Tôi chọn ${friendIds.length} bạn bè từ danh bạ Zalo.`
    );
  };

  const requestContentPlan = async (userPrompt, historyBase = null) => {
    const text = locale === 'en'
      ? `Return content_plan JSON only (day-by-day overview, no full message bodies) for: ${userPrompt}`
      : `Hãy trả về content_plan JSON (kế hoạch từng ngày, không viết full nội dung tin) cho: ${userPrompt}`;
    await sendChatMessage(text, [], { silentUser: true, historyBase, intent: 'content_plan_request' });
  };

  /**
   * Dán nguyên trang HTML có sẵn vào ô chat (Việc 2.1) — gọi aiApi.landingFromHtml, KHÔNG qua
   * aiApi.chat. Tin user trong state cũng chỉ là marker (Bẫy 1 áp cho cả client, không riêng
   * DB) — nên phải CHỜ backend trả `message.data.title` (đã áp fallback "Landing dán vào lúc
   * HH:mm" nếu không có tiêu đề) rồi mới dựng marker, thay vì tự đoán tiêu đề ở đây và có thể
   * lệch với bản backend lưu.
   */
  const handleLandingHtmlPaste = async (rawText) => {
    const { html, instruction } = splitHtmlPaste(rawText);
    if (!html) {
      await sendChatMessage(rawText, []);
      return;
    }

    let mySessionId = currentSessionId;
    const baseMessages = messages;
    const update = makeUpdater(mySessionId, [...baseMessages]);
    if (mySessionId) markTabPending(mySessionId);
    setIsTyping(true);

    try {
      const response = await aiApi.landingFromHtml({ sessionId: mySessionId, html });
      if (!response?.success || !response?.data?.message) {
        throw new Error(response?.message || 'Không nhận được phản hồi');
      }
      const { sessionId: returnedSessionId, sessionTitle, message } = response.data;
      if (returnedSessionId && !currentSessionId) {
        mySessionId = returnedSessionId;
        markTabPending(mySessionId);
        setCurrentSessionId(returnedSessionId);
        // Đồng bộ ref NGAY (effect đồng bộ currentSessionIdRef chỉ chạy sau render): vòng kiểm gọi ở cuối hàm
        // này ghi vào phiên qua updateSessionMessages, hàm đó so với ref — ref còn null thì dải
        // "Đang kiểm tra hiển thị…" rơi vào nhánh "phiên khác" và mất.
        currentSessionIdRef.current = returnedSessionId;
        setSessions((prev) => [{
          id: returnedSessionId,
          title: sessionTitle || message.data?.title || 'Landing',
          updated_at: new Date().toISOString(),
          created_at: new Date().toISOString(),
        }, ...prev]);
      } else if (returnedSessionId) {
        setSessions((prev) => prev.map((s) => (s.id === returnedSessionId ? { ...s, updated_at: new Date().toISOString() } : s)));
      }

      // KHÔNG đánh dấu silent: true — isSilentWizardUserMessage() (:117-119) ẩn hẳn khỏi UI mọi
      // tin user có cờ này, dùng cho tin giao thức nội bộ ([wizard]{...}). Marker ở đây phải HIỆN
      // RA cho người dùng thấy (thay chỗ cho HTML thật), không phải bị giấu đi.
      const markerText = buildLandingPasteMarker(message.data?.title, html.length);
      const withPasteMessages = [
        ...baseMessages,
        { role: 'user', content: markerText },
        { role: 'assistant', content: message.content, type: message.type, data: message.data },
      ];
      update(() => withPasteMessages);

      // Phần chữ ngoài HTML (nếu có, ví dụ "dùng trang này, đổi màu nút sang xanh") → sửa ngay
      // sau khi thẻ hiện, tốn 1 credit như sửa thường (Việc 2.1). Truyền sessionId/historyBase
      // tay vì state currentSessionId/messages của render này chưa kịp cập nhật (setState bất
      // đồng bộ) khi phiên vừa được tạo ở lượt gọi ngay trên.
      if (instruction) {
        const targetIndex = withPasteMessages.length - 1;
        await handleEditLandingPageWithAi(message.data, instruction, targetIndex, {
          historyBase: withPasteMessages,
          sessionId: mySessionId,
        });
        // handleEditLandingPageWithAi tự chạy vòng kiểm hiển thị cho trang đã sửa — không đo thêm bản dán.
      } else {
        // Trang dán cũng phải được kiểm hiển thị (plan landing tự kiểm §13 N7 — nghiệm thu production
        // 25/09 bắt được đường này bị bỏ sót). CHỈ ĐO: tin dán không có lượt tự sửa miễn phí (server
        // trả 429 — chống dán liên tục lấy lượt AI miễn phí), nên có lỗi thì thẻ hiện câu tiếng người
        // + nút "Trình bày lại phần này · dùng 1 lượt AI". Không await: thẻ hiện ngay.
        runLandingLayoutCheck({ sessionId: mySessionId, page: message.data, allowAutoFix: false });
      }
    } catch (error) {
      update((prev) => [...prev, {
        role: 'assistant',
        content: `⚠️ Lỗi: ${getAiRequestErrorMessage(error)}`,
      }]);
    } finally {
      setIsTyping(false);
      clearTabPending(mySessionId);
    }
  };

  const handleSend = async () => {
    if (isSendingRef.current) return;
    const trimmedInput = inputText.trim();
    if (!trimmedInput && !uploadedFiles.length) return;

    // Huỷ plan/wizard bằng free-text — chỉ khi đang trong wizard hoặc có content plan.
    const lastAssistantMessage = [...messages].reverse().find((m) => m.role === 'assistant');
    const isWaitingOnWizardCard = Boolean(
      lastAssistantMessage && [
        'ask_landing_details',
        'ask_campaign_details',
        'ask_sender_account',
        'email_setup_guide',
        'zalo_qr_login',
        'zalo_group_picker',
        'zalo_friend_picker',
        'landing_picker',
        'suggest_content_plan',
        'content_plan_actions',
      ].includes(lastAssistantMessage.type)
    );
    const hasActiveWizard = Boolean(contentPlanWorkflow || isWaitingOnWizardCard);

    if (
      trimmedInput
      && uploadedFiles.length === 0
      && hasActiveWizard
      && PLAN_CANCEL_REGEX.test(trimmedInput)
    ) {
      isSendingRef.current = true;
      setInputText('');
      try {
        if (contentPlanWorkflow) {
          await handleCancelPlanByText();
        } else {
          closeWizardAfterAbandon({
            messageCount: messages.length,
            extraUserMessage: trimmedInput,
            content: locale === 'en'
              ? 'Stopped. Tell me if you want to create a campaign or send messages later.'
              : 'Đã dừng. Khi nào bạn muốn tạo chiến dịch hoặc gửi tin thì cứ nói mình nhé.',
          });
        }
      } finally {
        isSendingRef.current = false;
      }
      return;
    }

    // Duyệt kế hoạch: mirror nút Đồng ý (approve_plan + generate day 1).
    const waitingPlanApproval = Boolean(
      contentPlanWorkflow
      && contentPlanWorkflow.requiresApproval !== false
      && !contentPlanWorkflow.planApproved
      && contentPlanWorkflow.status === 'waiting_day_confirm'
    );
    if (
      trimmedInput
      && uploadedFiles.length === 0
      && waitingPlanApproval
      && PLAN_APPROVE_REGEX.test(trimmedInput)
    ) {
      isSendingRef.current = true;
      setInputText('');
      try {
        await handleApproveContentPlan();
      } finally {
        isSendingRef.current = false;
      }
      return;
    }

    if (trimmedInput && uploadedFiles.length === 0 && shouldHandlePlanConfirmationByText(trimmedInput)) {
      isSendingRef.current = true;
      setInputText('');
      setMessages((prev) => [...prev, { role: 'user', content: trimmedInput }]);
      try {
        await handlePlanConfirmationByText();
      } finally {
        isSendingRef.current = false;
      }
      return;
    }

    // Dán nguyên trang HTML có sẵn — không qua AI, không tốn credit (Việc 2.1). Chỉ bắt khi
    // KHÔNG có file đính kèm: hợp đồng POST /ai/landing-from-html (PR-1, đã chốt) không nhận
    // files, có file thì để rơi xuống luồng chat thường (aiApi.chat) như trước giờ.
    if (
      trimmedInput
      && uploadedFiles.length === 0
      && !hasActiveWizard
      && looksLikeHtmlDocument(trimmedInput)
    ) {
      isSendingRef.current = true;
      setInputText('');
      try {
        await handleLandingHtmlPaste(trimmedInput);
      } finally {
        isSendingRef.current = false;
      }
      return;
    }

    // Tự động điều hướng sang luồng sửa landing page nếu ngữ cảnh gần nhất là landing page
    const recentLanding = isRecentLandingPageContext(messages);
    if (
      trimmedInput
      && recentLanding
      && !hasActiveWizard
      && !IS_NEW_LANDING_REQ_RE.test(trimmedInput)
    ) {
      isSendingRef.current = true;
      const files = [...uploadedFiles];
      setInputText('');
      setUploadedFiles([]);
      const userMsg = {
        role: 'user',
        content: trimmedInput,
        ...(files.length > 0 ? { files } : {}),
      };
      const baseWithUser = [...messages, userMsg];
      setMessages(baseWithUser);
      try {
        await handleEditLandingPageWithAi(recentLanding.message.data, trimmedInput, recentLanding.index, { historyBase: baseWithUser, files });
      } finally {
        isSendingRef.current = false;
      }
      return;
    }

    const files = [...uploadedFiles];
    setInputText('');
    setUploadedFiles([]);
    await sendChatMessage(trimmedInput, files);
  };

  const handleEditTemplate = (draft) => {
    const currentPath = location.pathname + location.search;
    navigate('/app/settings/templates', {
      state: {
        aiDraft: draft,
        fromAiAssistant: true,
        returnPath: currentPath,
      },
    });
    onToggle?.();
  };

  const handlePlanTemplateSaved = (draft, savedTemplate) => {
    if (!draft?._planTemplate || !savedTemplate?.id) {
      console.warn('[AI Assistant] handlePlanTemplateSaved ignored:', {
        hasPlanTemplate: Boolean(draft?._planTemplate),
        savedTemplateId: savedTemplate?.id,
        slotKey: draft?._planSlotKey || draft?.planSlotKey,
        draft,
      });
      return;
    }

    const day = Number(draft._planDay);
    const slotIndex = Number(draft._planSlotIndex) || 1;
    const slotId = draft._planSlotId || draft._planSlotKey || draft?.planSlotKey || `d${day}-s${slotIndex}`;
    if (!Number.isFinite(day)) {
      console.warn('[AI Assistant] handlePlanTemplateSaved: invalid day in draft', { day, draft });
      return;
    }

    const record = {
      day,
      slotIndex,
      slotId,
      channel: normalizeChannel(draft.channel || 'zalo'),
      sendTime: draft._planSendTime || null,
      summary: draft._planSummary || '',
      templateId: Number(savedTemplate.id),
      templateName: savedTemplate.templateName || draft.templateName,
      subject: draft.subject || '',
      bodyHtml: draft.bodyHtml || '',
      bodyText: draft.bodyText || '',
    };

    // Persist tiến độ lên server để F5 không mất (server dedupe theo slotId)
    enqueueWizardPatch('record_template_saved', { records: [record] });

    setContentPlanWorkflow((prev) => {
      if (!prev) return prev;
      if (prev.savedTemplates.some((item) => String(item.slotId) === String(slotId))) return prev;

      const mergedSaved = [...prev.savedTemplates, record];
      const completedDays = getCompletedDaysFromSaved(prev.plan.days, mergedSaved);
      const dayJustCompleted = completedDays.includes(day) && !prev.completedDays.includes(day);
      const nextPendingDay = getNextPendingDay(prev.plan.days, completedDays);
      const allDone = !nextPendingDay;
      const savedCountByDay = buildSavedCountByDay(mergedSaved);

      if (dayJustCompleted) {
        setMessages((current) => {
          const next = [...current, {
            role: 'assistant',
            content: `✅ Đã lưu đủ ${savedCountByDay[String(day)] || 0} template cho Ngày ${day}.`,
          }];

          if (allDone) {
            next.push({
              role: 'assistant',
              type: 'confirm_plan_campaign',
              content: 'Đã hoàn tất toàn bộ kế hoạch. Bạn muốn tạo campaign draft từ các template này không?',
            });
          } else if (!prev.allDraftsRequested) {
            next.push({
              role: 'assistant',
              type: 'confirm_next_day',
              data: { day: nextPendingDay },
              content: `Tiếp tục tạo template cho Ngày ${nextPendingDay} nhé?`,
            });
          }

          return next;
        });
      }

      return {
        ...prev,
        savedTemplates: mergedSaved,
        completedDays,
        savedCountByDay,
        pendingDay: nextPendingDay,
        failedDay: null,
        awaitingDayConfirm: Boolean(nextPendingDay) && !prev.allDraftsRequested,
        awaitingCampaignConfirm: allDone,
        status: allDone ? 'waiting_campaign_confirm' : 'waiting_template_save',
      };
    });
  };

  const getUnsavedPlanDrafts = () => {
    if (!contentPlanWorkflow) return [];
    const savedKeys = new Set((contentPlanWorkflow.savedTemplates || []).map((item) => String(item.slotId)));
    return (contentPlanWorkflow.draftTemplates || []).filter((draft) => !savedKeys.has(String(draft._planSlotKey)));
  };

  const handleSaveAllPlanTemplates = async () => {
    if (isSavingAllTemplates) return;
    const drafts = getUnsavedPlanDrafts();
    if (!drafts.length) return;

    setIsSavingAllTemplates(true);
    let savedCount = 0;
    let failedCount = 0;
    try {
      for (const draft of drafts) {
        try {
          if (draft._fromLibrary && draft._libraryTemplateId) {
            handlePlanTemplateSaved(draft, { id: draft._libraryTemplateId, templateName: draft.templateName });
            savedCount += 1;
            continue;
          }
          const endpoint = draft.channel === 'email' ? '/email-templates' : '/zalo-templates';
          const response = await api.post(endpoint, {
            templateName: draft.templateName,
            subject: draft.subject || '',
            bodyHtml: draft.bodyHtml || '',
            bodyText: draft.bodyText || '',
            category: 'AI Generated',
            variables: [],
          });
          const savedTemplate = response?.data?.data || null;
          if (!savedTemplate?.id) throw new Error('missing saved template id');
          handlePlanTemplateSaved(draft, savedTemplate);
          savedCount += 1;
        } catch {
          failedCount += 1;
        }
      }
    } finally {
      setIsSavingAllTemplates(false);
    }

    if (failedCount > 0) {
      toast.error(t('aiChatbot.planSaveAllPartial', { saved: savedCount, failed: failedCount })
        || `Đã lưu ${savedCount} template, ${failedCount} template lỗi. Bạn bấm Lưu ở từng template còn lại nhé.`);
    } else {
      toast.success(t('aiChatbot.planSaveAllDone', { count: savedCount })
        || `Đã lưu ${savedCount} template vào thư viện.`);
    }
  };

  const handleGenerateDayTemplate = async (dayItem, options = {}) => {
    const { allMode = false, silentDone = false } = options;
    if (!dayItem || generatingDay !== null || !contentPlanWorkflow?.plan) return;

    const day = Number(dayItem.day);
    if (!Number.isFinite(day)) return;
    if (!allMode && contentPlanWorkflow.pendingDay !== day) return;

    const slots = Array.isArray(dayItem.slots) ? dayItem.slots : [];
    if (!slots.length) {
      toast.error(`Ngày ${day} không có slot để tạo template.`);
      return false;
    }

    const savedKeys = new Set((contentPlanWorkflow.savedTemplates || []).map((item) => String(item.slotId)));
    const draftedKeys = new Set((contentPlanWorkflow.draftTemplates || []).map((item) => String(item._planSlotKey)));
    const slotItems = slots.map((slot, index) => {
      const slotOrder = Number(slot.slotIndex) || index + 1;
      const slotKey = getPlanSlotKey(day, slot, index);
      return { slot, index, slotOrder, slotKey };
    });
    const slotsToProcess = slotItems.filter(({ slotKey }) => !savedKeys.has(slotKey) && !draftedKeys.has(slotKey));
    const hasUnsavedDrafts = slotItems.some(({ slotKey }) => draftedKeys.has(slotKey) && !savedKeys.has(slotKey));

    if (!slotsToProcess.length) {
      if (!silentDone) {
        setMessages((prev) => [...prev, {
          role: 'assistant',
          content: hasUnsavedDrafts
            ? `Template nháp Ngày ${day} đã được tạo bên dưới. Bạn xem nội dung rồi bấm Lưu từng template để tiếp tục.`
            : `Ngày ${day} đã có đủ template lưu trước đó.`,
        }]);
      }
      return true;
    }

    setGeneratingDay(day);
    setIsTyping(true);
    setContentPlanWorkflow((prev) => (prev ? {
      ...prev,
      generatingDay: day,
      failedDay: null,
      awaitingDayConfirm: false,
      isGeneratingAll: allMode ? true : prev.isGeneratingAll,
      allDraftsRequested: allMode ? true : prev.allDraftsRequested,
      status: allMode ? 'generating_all' : 'generating_day',
    } : prev));

    let mySessionId = currentSessionId;
    if (mySessionId) markTabPending(mySessionId);
    let workingHistory = [...messages];
    const generatedDrafts = [];

    try {
      for (let index = 0; index < slotsToProcess.length; index += 1) {
        const { slot, slotOrder, slotKey } = slotsToProcess[index];
        const channelLabel = slot.channel === 'email'
          ? 'Email'
          : slot.channel === 'zalo_group'
            ? 'Zalo nhóm'
            : 'Zalo cá nhân';
        const slotPromptParts = [
          `Tạo chi tiết template cho ngày ${day}, slot ${slotOrder} (${channelLabel}).`,
          `Mục tiêu ngày: ${dayItem.goal || slot.goal || ''}`,
          `Tóm tắt ngày: ${dayItem.summary || ''}`,
          `Tóm tắt slot: ${slot.summary || ''}`,
        ];
        if (slot.sendTime) slotPromptParts.push(`Khung giờ gửi: ${slot.sendTime}`);
        const slotPrompt = slotPromptParts.filter(Boolean).join(' ');

        const slotUserMsg = { role: 'user', content: slotPrompt, data: { internalPrompt: 'plan_template', planSlotKey: slotKey } };
        workingHistory = [...workingHistory, slotUserMsg];
        // Gửi slotKey TƯỜNG MINH. Trước đây backend regex lại `slotPrompt` để lần ra
        // "ngày N, slot M" — biến câu chữ trên thành thứ gánh dữ liệu, sửa lời văn là
        // gãy im lặng. Ở đây ta đã biết chính xác slotKey rồi.
        const response = await aiApi.chat(workingHistory, [], mySessionId, locale, null, slotKey);
        if (!response?.success) {
          throw new Error('AI không trả về kết quả hợp lệ');
        }
        refreshAiCredits();

        const { type, data, content, sessionId: returnedSessionId, sessionTitle } = response.data;
        if (returnedSessionId && !mySessionId) {
          mySessionId = returnedSessionId;
          markTabPending(mySessionId);
          setCurrentSessionId(returnedSessionId);
          setSessions((prev) => [{
            id: returnedSessionId,
            title: sessionTitle || `Content plan ngày ${day}`,
            updated_at: new Date().toISOString(),
            created_at: new Date().toISOString(),
          }, ...prev]);
        } else if (returnedSessionId) {
          setSessions((prev) => prev.map((s) => (s.id === returnedSessionId ? { ...s, updated_at: new Date().toISOString() } : s)));
        }

        if (type !== 'template_draft' || !data) {
          throw new Error(content || 'AI không trả về template_draft cho slot này.');
        }
        const draftChannel = normalizeChannel(data.channel || dayItem.channel || slot.channel);
        if (!PLAN_SUPPORTED_CHANNELS.has(draftChannel)) {
          throw new Error(t('aiChatbot.contentPlanUnsupportedChannel'));
        }

        const draftData = {
          ...data,
          channel: draftChannel,
          planSlotKey: slotKey,
          _planTemplate: true,
          _planDay: day,
          _planSlotId: slotKey,
          _planSlotKey: slotKey,
          _planSlotIndex: slotOrder,
          _planSendTime: slot.sendTime || null,
          _planSummary: slot.summary || dayItem.summary || '',
        };

        const assistantMsg = {
          role: 'assistant',
          content: content || t('aiChatbot.templateCreated'),
          type,
          data: draftData,
        };
        workingHistory = [...workingHistory, assistantMsg];
        generatedDrafts.push(draftData);
        setMessages((current) => [...current, assistantMsg]);
        setContentPlanWorkflow((prev) => {
          if (!prev) return prev;
          const exists = prev.draftTemplates.some((item) => String(item._planSlotKey) === String(draftData._planSlotKey));
          if (exists) return prev;
          return {
            ...prev,
            draftTemplates: [...prev.draftTemplates, draftData],
          };
        });
      }

      if (!silentDone) {
        setMessages((current) => [...current, {
          role: 'assistant',
          content: `✅ Đã tạo ${generatedDrafts.length} template nháp cho Ngày ${day}. Bạn xem nội dung rồi bấm Lưu từng template để tiếp tục.`,
        }]);
      }

      setContentPlanWorkflow((prev) => (prev ? {
        ...prev,
        generatingDay: null,
        failedDay: null,
        awaitingDayConfirm: false,
        status: 'waiting_template_save',
      } : prev));
      return true;
    } catch (err) {
      const message = getAiRequestErrorMessage(err);
      notifyAiRequestError(err);
      if (generatedDrafts.length > 0) {
        setContentPlanWorkflow((prev) => {
          if (!prev) return prev;
          const mergedDrafts = [...prev.draftTemplates];
          generatedDrafts.forEach((draft) => {
            if (!mergedDrafts.some((item) => String(item._planSlotKey) === String(draft._planSlotKey))) {
              mergedDrafts.push(draft);
            }
          });
          return {
            ...prev,
            draftTemplates: mergedDrafts,
          };
        });
      }
      setContentPlanWorkflow((prev) => (prev ? {
        ...prev,
        generatingDay: null,
        failedDay: day,
        awaitingDayConfirm: true,
        status: 'waiting_day_confirm',
      } : prev));
      setMessages((prev) => [...prev, {
        role: 'assistant',
        type: 'confirm_next_day',
        data: { day, retry: true },
        content: `⚠️ Tạo template Ngày ${day} bị lỗi: ${message}. Bạn bấm "Thử lại Ngày ${day}" hoặc gõ "có" để thử lại.`,
      }]);
      return false;
    } finally {
      setIsTyping(false);
      setGeneratingDay(null);
      if (mySessionId) clearTabPending(mySessionId);
    }
  };

  const handleApproveContentPlan = async () => {
    if (!contentPlanWorkflow?.plan) return;
    const day = Number(contentPlanWorkflow.pendingDay || contentPlanWorkflow.plan.days?.[0]?.day);
    const dayItem = contentPlanWorkflow.plan.days?.find((item) => Number(item.day) === day);
    if (!dayItem) return;
    const marker = buildWizardMarkerText({ gate: 'planApproved', value: true }, 'Đồng ý với kế hoạch này.');
    setMessages((prev) => [...prev, { role: 'user', content: marker, silent: true }]);
    setContentPlanWorkflow((prev) => (prev ? { ...prev, planApproved: true } : prev));
    enqueueWizardPatch('approve_plan');
    await handleGenerateDayTemplate(dayItem);
  };

  const handleReviseContentPlan = async (feedback) => {
    const trimmed = String(feedback || '').trim();
    if (!trimmed) return;
    // Reset plan trên server trước (backend merge cũng reset qua revision text — belt & braces)
    enqueueWizardPatch('reset_plan');
    const basePrompt = contentPlanWorkflow?.sourcePrompt || '';
    const filtered = messages.filter((msg) => !['content_plan', 'content_plan_actions'].includes(msg.type));
    const feedbackContent = t('aiChatbot.planReviseUserMessage', { feedback: trimmed })
      || `Góp ý chỉnh kế hoạch: ${trimmed}`;
    const visibleUserMsg = { role: 'user', content: feedbackContent };
    const historyWithFeedback = [...filtered, visibleUserMsg];

    setMessages(historyWithFeedback);
    setContentPlanWorkflow(null);
    setPendingCampaignData(null);
    setPendingCampaignPrompt(null);

    const revisionPrompt = basePrompt
      ? `${basePrompt}\n\nGóp ý chỉnh kế hoạch: ${trimmed}`
      : `Hãy chỉnh lại content_plan theo góp ý: ${trimmed}`;
    await requestContentPlan(revisionPrompt, historyWithFeedback);
  };

  const handleWizardPlanApproved = async () => {
    await handleApproveContentPlan();
  };

  const handleGenerateAllPlanTemplates = async () => {
    if (!contentPlanWorkflow?.plan || generatingDay !== null || contentPlanWorkflow?.isGeneratingAll) return;

    setContentPlanWorkflow((prev) => (prev ? {
      ...prev,
      awaitingDayConfirm: false,
      isGeneratingAll: true,
      allDraftsRequested: true,
      status: 'generating_all',
    } : prev));

    const days = contentPlanWorkflow.plan.days || [];
    let generatedAll = true;
    for (const dayItem of days) {
      const ok = await handleGenerateDayTemplate(dayItem, { allMode: true, silentDone: true });
      if (!ok) {
        generatedAll = false;
        break;
      }
    }

    setContentPlanWorkflow((prev) => (prev ? {
      ...prev,
      isGeneratingAll: false,
      generatingDay: null,
      status: generatedAll ? 'waiting_template_save' : prev.status,
    } : prev));

    if (generatedAll) {
      setMessages((prev) => [...prev, {
        role: 'assistant',
        type: 'save_all_templates',
        content: t('aiChatbot.planAllDraftsReady')
          || '✅ Đã tạo nháp tất cả template trong kế hoạch. Bạn có thể xem lại và Lưu từng template, hoặc bấm nút bên dưới để lưu tất cả 1 lượt; khi lưu đủ mình sẽ tạo campaign draft cho bạn.',
      }]);
    }
  };

  // Write AI campaign script to sessionStorage draft so CampaignBuilder loads it directly
  const _handleEditCampaign = (script) => {
    console.log('[AI Chatbot] handleEditCampaign called with script:', JSON.stringify(script, null, 2));
    const draftData = {
      campaignName: script.campaignName || '',
      campaignDescription: script.description || '',
      campaignType: script.campaignType || 'mixed',
      // Store raw script nodes/connections for buildFlowFromCampaign (legacy format)
      _aiScript: script,
      updatedAt: new Date().toISOString(),
    };
    console.log('[AI Chatbot] Saving draftData:', JSON.stringify(draftData, null, 2));
    writeCampaignDraft(draftData);
    console.log('[AI Chatbot] Draft saved, navigating to builder');
    // Force reload to ensure CampaignBuilder remounts and reads the new draft
    // Use a query param to force React Router to recognize a new navigation
    const timestamp = Date.now();
    navigate(`/app/campaigns/new/builder?t=${timestamp}`, { replace: true });
    onToggle?.();
  };

  /**
   * "Lưu & xuất bản" (Việc 2.2) — gọi createLandingPageAdmin/updateLandingPageAdmin đã có sẵn
   * (LandingCanvasEditor.jsx:87-116 là mẫu), quyết định tạo mới hay cập nhật bằng page.landingPageId
   * (Bẫy 5: thẻ đã lưu mà lưu lại thì phải là cập nhật, không tạo trang thứ hai).
   *
   * Review "Trạng thái PR-2" (PLAN_TRO_LY_CHINH_LANDING_TRON_GOI_2026-09-13.md) bắt đúng: mọi
   * đường UPDATE (toggle publish / "Cập nhật trang đã lưu") trước đây gửi thẳng `domainType:'system'`
   * + `htmlContent` CŨ của thẻ chat — nếu người dùng đã gắn tên miền riêng hoặc sửa thêm ở trang
   * soạn, bấm "Ẩn trang" từ chat sẽ ÂM THẦM trả về subdomain hệ thống và đè mất bản sửa (backend
   * ghi đè thẳng, không COALESCE — landingPageAdmin.service.js:230,254; domainType đổi ngay khi
   * body có khoá đó — :237-240). Sửa: mọi đường update đọc lại bản THẬT trên server
   * (fetchLandingPageAdminById) trước, không bao giờ gửi domainType/domainSubtype/customDomain*
   * (chỉ create mới cấp domainType:'system' cho trang hoàn toàn mới).
   */
  const handleSaveAndPublishLandingPage = async ({ page, formValues, fullHtml, messageIndex, messageId, mode }) => {
    const existingId = page?.landingPageId;
    let current = null;
    let body;

    if (!existingId) {
      body = {
        slug: formValues.slug || null,
        title: formValues.title,
        htmlContent: fullHtml,
        isPublished: Boolean(formValues.isPublished),
        domainType: 'system',
        ...(page?.leadFormConfig ? { leadFormConfig: page.leadFormConfig } : {}),
        // PR-7a: nháp biểu mẫu AI theo chỗ trống (chỉ nháp còn khớp một chỗ trống có loại trong HTML sắp lưu).
        ...buildFormDraftsPayload({ htmlContent: fullHtml, formDrafts: page?.formDrafts }),
      };
    } else {
      current = await fetchLandingPageAdminById(existingId);
      // 'update' ("Cập nhật trang đã lưu") = đúng ý người bấm: đẩy html/title hiện tại của thẻ
      // lên. 'toggle' (Xuất bản/Ẩn) chỉ đổi isPublished — html/title giữ NGUYÊN bản trên server,
      // không phải bản (có thể đã cũ) của thẻ chat.
      const useCardHtml = mode === 'update';
      body = {
        slug: current.slug,
        title: useCardHtml ? formValues.title : current.title,
        htmlContent: useCardHtml ? fullHtml : current.htmlContent,
        isPublished: useCardHtml ? current.isPublished : Boolean(formValues.isPublished),
        leadFormConfig: current.leadFormConfig,
        // PR-7a: chỉ khi đẩy HTML của thẻ lên (mode 'update') mới có chỗ trống mới cần nháp; 'toggle' giữ HTML trên server nên không kèm.
        ...(useCardHtml ? buildFormDraftsPayload({ htmlContent: fullHtml, formDrafts: page?.formDrafts }) : {}),
      };
    }

    const saved = existingId
      ? await updateLandingPageAdmin(existingId, body)
      : await createLandingPageAdmin(body);

    const patch = {
      landingPageId: saved.id,
      slug: saved.slug || '',
      isPublished: Boolean(saved.isPublished),
    };

    // Toggle không đẩy html của thẻ lên — nếu bản trên server đã khác bản thẻ đang giữ (sửa ở
    // trang soạn sau khi lưu từ chat), đồng bộ lại thẻ theo server ngay, kẻo lần "Cập nhật trang
    // đã lưu" SAU (cùng phiên, trước khi F5) lại vô tình đè mất bản sửa đó.
    const localPatch = { ...patch };
    // PR-7a: nháp biểu mẫu AI đã dùng xong khi lưu (backend đã tạo biểu mẫu thật) — xoá khỏi thẻ, đúng như "xoá sau khi lưu thành công".
    if (Array.isArray(page?.formDrafts) && page.formDrafts.length > 0 && (!existingId || mode === 'update')) {
      localPatch.formDrafts = [];
    }
    const htmlDrifted = mode === 'toggle' && current && current.htmlContent !== fullHtml;
    if (htmlDrifted) {
      localPatch.html = current.htmlContent;
    }

    const mySessionId = currentSessionId;
    const update = makeUpdater(mySessionId, [...messages]);
    update((prev) => prev.map((msg, i) => (
      i === messageIndex ? { ...msg, data: { ...msg.data, ...localPatch } } : msg
    )));

    if (htmlDrifted) {
      toast(
        t('aiChatbot.landingHtmlSyncedFromEditor') || 'Trang đã được sửa ở trang soạn, thẻ đã cập nhật theo',
        { icon: '⚠️', duration: 6000 }
      );
    }

    if (mySessionId) {
      try {
        // Chỉ 3 khoá landingPageId/slug/isPublished được backend nhận (whitelist Việc 1.2) — html
        // ở trên chỉ đồng bộ local, không cần/không thể gửi qua endpoint này.
        await aiApi.patchLandingMessage(mySessionId, patch, messageId || undefined);
      } catch (patchErr) {
        // Trang đã lưu/cập nhật thành công ở /admin/landing-pages — lỗi ở đây chỉ nghĩa là
        // bản ghi trong phiên chat chưa đồng bộ (F5 có thể tạm chưa thấy trạng thái mới nhất),
        // không phải lưu thất bại — không throw để không hiện nhầm báo lỗi cho người dùng.
        console.warn('patchLandingMessage thất bại (trang vẫn đã lưu):', patchErr);
      }
    }

    return saved;
  };

  /**
   * Xử lý khi user submit câu trả lời từ AskCampaignDetailsCard
   * summaryText: chuỗi mô tả lựa chọn, answers: { channel, productCount, sendingStyle, audienceCount }
   */
  const handleCampaignDetailsSubmit = async (summaryText, answers) => {
    const wizardQuestion = pendingCampaignData?.questions?.find((q) => q.wizardGate);
    if (wizardQuestion) {
      if (wizardQuestion.wizardGate === 'channel') {
        await emitWizardAnswer(
          { gate: 'channel', channel: answers.channel },
          summaryText
        );
        return;
      }
      if (wizardQuestion.wizardGate === 'dataSource') {
        if (answers.dataSource === 'manual') {
          const channel = wizardContext.channel || pendingCampaignData?.channel || null;
          const list = String(answers.directRecipients || '').trim();
          const values = list.split(/[\s,;\n]+/).filter(Boolean);
          const recipientPayload = channel === 'email' ? { emails: values } : { phones: values };
          directRecipientsRef.current = recipientPayload;
          setDirectRecipients(recipientPayload);
          await emitWizardAnswer(
            { gate: 'dataSource', value: 'manual', recipientCount: values.length },
            summaryText,
          );
          return;
        }
        if (answers.dataSource === 'sheet') {
          const sheetUrl = answers.sheetUrl?.trim();
          // Dán LINK: luôn giữ link. extractedRecipients chỉ để xem trước + cảnh báo lệch cột,
          // KHÔNG được dùng làm danh sách gửi — nhúng danh sách là đóng băng, sheet cập nhật
          // sau đó sẽ không tới được ai.
          if (isValidGoogleSheetUrl(sheetUrl)) {
            await emitWizardAnswer({ gate: 'dataSource', value: 'sheet', sheetUrl }, summaryText);
            return;
          }
          // Chỉ TẢI TỆP LÊN (.xlsx/.xls/.csv) mới đi đường manual — tệp không có link để đọc lại.
          if (answers.extractedRecipients && answers.extractedRecipients.rowCount > 0) {
            const { emails = [], phones = [], rowCount } = answers.extractedRecipients;
            const channel = wizardContext.channel || pendingCampaignData?.channel || null;
            const recipientPayload = (channel === 'zalo' || channel === 'zalo_group')
              ? { phones }
              : (channel === 'email' ? { emails } : { emails, phones });

            directRecipientsRef.current = recipientPayload;
            setDirectRecipients(recipientPayload);

            await emitWizardAnswer(
              { gate: 'dataSource', value: 'manual', recipientCount: rowCount, source: 'file' },
              summaryText
            );
            return;
          }

          await emitWizardAnswer(
            {
              gate: 'dataSource',
              value: 'sheet',
              ...(sheetUrl ? { sheetUrl } : {}),
            },
            summaryText
          );
          return;
        }
        await emitWizardAnswer(
          { gate: 'dataSource', value: answers.dataSource },
          summaryText
        );
        return;
      }
      if (wizardQuestion.wizardGate === 'formId') {
        // Thẻ chọn biểu mẫu (backend buildFormPickerQuestion): option.value = id biểu mẫu dạng chuỗi.
        const formId = normalizeFormId(answers.formId);
        if (formId == null) {
          toast.error(t('aiChatbot.selectAllAbove') || 'Vui lòng chọn đầy đủ thông tin');
          return;
        }
        const formTitle = wizardQuestion.options?.find((option) => option.value === String(formId))?.label || '';
        await emitWizardAnswer({ gate: 'formId', formId, ...(formTitle ? { formTitle } : {}) }, summaryText);
        return;
      }
      if (wizardQuestion.wizardGate === 'schedule') {
        const schedule = parseScheduleValue(answers.schedule, answers);
        await emitWizardAnswer(
          {
            gate: 'schedule',
            value: schedule.mode,
            mode: schedule.mode,
            days: schedule.days,
            slotsPerDay: schedule.slotsPerDay,
          },
          summaryText
        );
        return;
      }
      if (wizardQuestion.wizardGate === 'planApproved') {
        // Ghi thẳng state lên server trước (idempotent với marker phía sau)
        enqueueWizardPatch('approve_plan');
        if (contentPlanWorkflow?.plan) {
          await handleWizardPlanApproved();
        } else {
          // Không còn plan workflow ở client (session reload / plan đã hoàn tất) —
          // gửi marker duyệt kế hoạch cho backend để wizard đi tiếp thay vì kẹt im lặng
          await emitWizardAnswer({ gate: 'planApproved', value: true }, 'Đồng ý với kế hoạch này.');
        }
        return;
      }
      if (wizardQuestion.wizardGate === 'fileUsage') {
        // PLAN_VA_TRO_LY_AI_2026-09-28 PR-2 mục 7 — gate này từng KHÔNG có nhánh marker nên rơi
        // xuống đường chữ thường bên dưới: history gửi lên kết thúc bằng câu đệm không có `type`
        // → backend isWizardAnswerTurn() = false → "Cách sử dụng tệp đính kèm? Cả hai" bị đưa cho
        // não trợ giúp (hình dạng câu hỏi) → trả bài hướng dẫn, wizard không nhận được lựa chọn
        // nên hỏi lại — production 09/2026 lặp 5 lượt. Backend đã nhận marker gate 'fileUsage'
        // (aiCampaignWizard.service.js, nhánh marker.gate === 'fileUsage').
        await emitWizardAnswer(
          { gate: 'fileUsage', value: answers.fileUsage },
          summaryText
        );
        return;
      }
      if (wizardQuestion.wizardGate === 'campaignBrief') {
        const marker = buildCampaignBriefMarker(answers);
        if (!marker) {
          toast.error(t('aiChatbot.selectAllAbove') || 'Vui lòng chọn đầy đủ thông tin');
          return;
        }
        await emitWizardAnswer(marker, summaryText);
        return;
      }
    }

    if (!pendingCampaignPrompt) return;
    setIsTyping(true);
    const mySessionId = currentSessionId;
    const update = makeUpdater(mySessionId, [...messages]);
    if (mySessionId) markTabPending(mySessionId);
    update(prev => [...prev, { role: 'user', content: summaryText }]);

    // Nếu user chọn dùng mẫu email có sẵn, fetch template content để nhúng vào prompt
    let emailTemplateContext = '';
    if (answers.emailChoice === 'existing' && answers.emailTemplateName) {
      try {
        const searchRes = await api.get('/email-templates', {
          params: { search: answers.emailTemplateName, limit: 1 },
        });
        const found = searchRes.data?.data?.items?.[0];
        if (found) {
          const detailRes = await api.get(`/email-templates/${found.id}`);
          const tpl = detailRes.data?.data;
          if (tpl) {
            emailTemplateContext = `\n\nSử dụng mẫu email có sẵn (KHÔNG tạo nội dung mới):\nTên mẫu: ${tpl.templateName}\nTiêu đề email: ${tpl.subject || ''}\nNội dung HTML:\n${tpl.bodyHtml || tpl.bodyText || ''}`;
            answers = { ...answers, emailTemplateId: found.id };
          }
        } else {
          toast(`⚠️ Không tìm thấy mẫu email "${answers.emailTemplateName}", AI sẽ tạo nội dung mới.`, { icon: '⚠️' });
        }
      } catch {
        // silently fall back to AI-generated content
      }
    }

    try {
      const filesToSend = [...uploadedFiles];
      setUploadedFiles([]);
      const enrichedHistory = [
        ...messages,
        { role: 'user', content: pendingCampaignPrompt },
        { role: 'assistant', content: 'Cho tôi hỏi vài điều để thiết kế chiến dịch phù hợp.' },
        { role: 'user', content: summaryText + emailTemplateContext },
      ];
      // C P2-4: gửi KÈM phiên đang mở — trước đây `null` làm mỗi lần bấm tạo một phiên mới, thẻ xác nhận nằm ở phiên khác.
      const response = await aiApi.chat(enrichedHistory, filesToSend, mySessionId, locale);
      if (response.success) {
        refreshAiCredits();
        const { type, content, data } = response.data;
        if (type === 'confirm_create' && data) {
          await prepareAndShowCampaignConfirmation({ ...data, ...answers }, { sessionId: currentSessionIdRef.current, update, content });
        } else if (type === 'landing_page' && data?.needsGeneration === true) {
          // Ý định sinh landing trong luồng chiến dịch: không có thẻ trang để hiện (trang chưa được sinh) — chỉ hiện câu của trợ lý.
          update(prev => [...prev, { role: 'assistant', content }]);
        } else {
          update(prev => [...prev, { role: 'assistant', content, type, data }]);
          if (type === 'campaign_script' && data) setCurrentScript({ ...data, ...answers });
        }
        setPendingCampaignPrompt(null);
        setPendingCampaignData(null);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Lỗi khi tạo chiến dịch');
    } finally {
      setIsTyping(false);
      clearTabPending(mySessionId);
    }
  };

  const handleLandingDetailsSubmit = async (summaryText, answers) => {
    if (!pendingLandingPrompt) return;
    setIsTyping(true);
    const mySessionId = currentSessionId;
    const update = makeUpdater(mySessionId, [...messages]);
    if (mySessionId) markTabPending(mySessionId);
    update(prev => [...prev, { role: 'user', content: summaryText }]);

    if (!hasProfile) {
      setMessages(prev => [...prev, {
        role: 'assistant',
        content: '⚠️ Bạn chưa có hồ sơ doanh nghiệp — AI sẽ tự suy luận nội dung từ mô tả của bạn. Để landing page chính xác hơn, hãy thiết lập hồ sơ tại Thiết lập → Hồ sơ AI.',
      }]);
    }

    const landingBrief = buildLandingBriefFromAnswers({
      answers,
      questions: pendingLandingData?.questions || [],
      contentLocale: pendingLandingData?.contentLocale,
      locale,
    });

    try {
      const filesToSend = [...uploadedFiles];
      setUploadedFiles([]);
      const response = await aiApi.generateLandingPage(
        pendingLandingPrompt,
        null,
        filesToSend,
        currentSessionId,
        summaryText,
        landingBrief,
        { onStage: setLandingStage },
      );
      if (response.success) {
        showGeneratedLandingCard(response.data, { update, sessionId: mySessionId });
        setPendingLandingPrompt(null);
        setPendingLandingData(null);
      }
    } catch (err) {
      update(prev => [...prev, {
        role: 'assistant',
        content: `Có lỗi khi tạo landing page: ${err.response?.data?.message || err.message}`,
      }]);
      // Keep pendingLandingPrompt/Data for retry on any generate error (validation or model/network).
    } finally {
      setIsTyping(false);
      setLandingStage(null);
      clearTabPending(mySessionId);
    }
  };

  /**
   * Xử lý khi user xác nhận tạo chiến dịch
   */
  const handleConfirmCreate = async () => {
    if (!currentScript) return;
    if (campaignConfirmation?.status !== 'ready' || !campaignConfirmation.confirmationView?.readyToCreate) {
      toast.error('Hãy sửa các mục trong bản xem trước trước khi tạo chiến dịch.');
      return;
    }
    await handleCreateCampaign();
  };

  /**
   * "Tạo và chạy" trên thẻ xác nhận — NƠI DUY NHẤT gọi createAndRunCampaign. Chỉ chạy sau khi người dùng đã thấy bản xem trước
   * (bắt buộc `readyToCreate`) và bấm nút (rà soát C P1-4). Lỗi thì giữ thẻ để thử lại.
   */
  const handleConfirmCreateAndRun = async () => {
    if (!currentScript || createAndRunInFlightRef.current) return;
    if (campaignConfirmation?.status !== 'ready' || !campaignConfirmation.confirmationView?.readyToCreate) {
      toast.error(t('aiChatbot.createAndRunPreviewNotReady'));
      return;
    }
    createAndRunInFlightRef.current = true;
    setCreatingCampaign(true);
    const toastId = toast.loading(t('aiChatbot.creatingAndRunningToast'));
    try {
      const createResult = await aiApi.createAndRunCampaign(
        { ...currentScript, isAiDraft: false, autoRun: true },
        directRecipients || directRecipientsRef.current,
      );
      if (createResult.success) {
        toast.dismiss(toastId);
        campaignConfirmationRequestRef.current += 1;
        setCampaignConfirmation(null);
        setCurrentScript(null);
        directRecipientsRef.current = null;
        setDirectRecipients(null);
        closeWizardAfterCreate({
          campaignId: createResult.data.campaignId,
          content: t('aiChatbot.createAndRunSuccess', {
            name: createResult.data.campaignName,
            runId: createResult.data.runId || 'N/A',
          }),
          type: 'auto_created_success',
          data: createResult.data,
        });
      } else {
        toast.error(createResult.message || t('aiChatbot.createAndRunFailed'), { id: toastId });
      }
    } catch (err) {
      toast.error(err.response?.data?.message || t('aiChatbot.createAndRunFailed'), { id: toastId });
    } finally {
      createAndRunInFlightRef.current = false;
      setCreatingCampaign(false);
    }
  };

  /**
   * Xử lý khi user hủy tạo chiến dịch
   */
  const handleCancelCreate = () => {
    campaignConfirmationRequestRef.current += 1;
    setCurrentScript(null);
    directRecipientsRef.current = null;
    setDirectRecipients(null);
    setCampaignConfirmation(null);
    setPendingCampaignPrompt(null);
    setPendingCampaignData(null);
    setIsEditingDraft(false);
    setMessages(prev => [...prev, {
      role: 'assistant',
      content: 'Đã hủy tạo chiến dịch. Bạn cần tôi giúp gì khác không?',
    }]);
  };

  /**
   * Create campaign from AI draft (NO auto-run).
   * User will go to builder to review and run manually.
   */
  const handleCreateCampaign = async () => {
    if (!currentScript) return;
    const t = toast.loading('Đang tạo chiến dịch...');
    try {
      const res = await aiApi.createCampaignFromDraft(
        currentScript,
        campaignConfirmation?.confirmationView?.resourceVersions || [],
        directRecipients || directRecipientsRef.current,
      );
      if (res.success) {
        toast.success('Đã tạo chiến dịch từ draft AI!', { id: t });
        campaignConfirmationRequestRef.current += 1;
        setCampaignConfirmation(null);
        setCurrentScript(null);
        directRecipientsRef.current = null;
        setDirectRecipients(null);
        closeWizardAfterCreate({
          campaignId: res.campaignId ?? null,
          content: `🎉 Chiến dịch "${currentScript.campaignName}" đã được tạo thành công!\n\nVào Campaign Builder để xem chi tiết và nhấn "Chạy" khi sẵn sàng.`,
        });
        // Navigate to the new campaign builder
        if (res.campaignId) {
          navigate(`/app/campaigns/${res.campaignId}`);
          onToggle?.();
        }
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Không thể tạo chiến dịch.', { id: t });
    }
  };

  const handleGenerateNewLandingPage = () => {
    setPendingLandingPrompt(null);
    setPendingLandingData(null);
    setMessages(prev => [...prev, {
      role: 'assistant',
      content: 'Bạn muốn tạo landing page mới về chủ đề gì? Hãy mô tả ngắn gọn sản phẩm/dịch vụ, đối tượng khách hàng và phong cách thiết kế bạn muốn nhé! 🎨',
    }]);
  };

  const handleEditLandingPageWithAi = async (pageData, instruction, messageIndex = null, options = {}) => {
    const {
      historyBase = null, messageId = null, files = [], sessionId: sessionIdOverride = null,
      // Lệnh "Trình bày lại" do máy tạo — đã tự nhắm đúng phần lỗi, không đo/nối findings lần nữa.
      skipLayoutAudit = false,
    } = options;
    const rawHtml = pageData?.html;
    const trimmedInstr = String(instruction || '').trim();
    if (!rawHtml || !trimmedInstr) {
      toast.error(t('aiChatbot.missingLandingSourceOrInstruction'));
      return false;
    }

    // sessionIdOverride: dùng khi phiên vừa được tạo trong CÙNG lượt gọi này (ví dụ ngay sau
    // handleLandingHtmlPaste) — state `currentSessionId` chưa kịp cập nhật (setState bất đồng
    // bộ, closure của hàm này vẫn thấy giá trị cũ) nên phải truyền tay để không tạo phiên thứ 2.
    const mySessionId = sessionIdOverride ?? currentSessionId;
    const baseMessages = historyBase ?? messages;
    const update = makeUpdater(mySessionId, [...baseMessages]);
    if (mySessionId) markTabPending(mySessionId);

    const targetIndex = messageIndex != null
      ? messageIndex
      : getLastLandingPageMessageIndex(baseMessages);

    const targetMessageId = messageId || (targetIndex != null && targetIndex >= 0 ? baseMessages[targetIndex]?.id : null) || null;

    setEditingLandingPageIndex(targetIndex);
    setIsTyping(true);

    // Người dùng chủ động sửa → lượt tự kiểm đang chạy nền cho thẻ này bị thay thế (kết quả của nó bị
    // bỏ, không gọi thêm request; api.js cũng huỷ request trùng URL nên không để hai lượt sửa đè nhau)
    // và dải "Đang kiểm tra…" tắt đi — nếu lượt sửa này lỗi thì thẻ không kẹt ở trạng thái đó.
    cancelLandingLayoutRun(mySessionId, targetMessageId);
    updateSessionMessages(mySessionId, (prev) => setLayoutStatusOnMessages(prev, {
      messageId: targetMessageId, html: rawHtml, status: 'unknown',
    }));

    // Từ đây tới `finally`: lượt nền của mọi thẻ không được bắn request (xem manualLandingEditsInFlightRef).
    manualLandingEditsInFlightRef.current += 1;
    try {
      // Người dùng than lỗi hiển thị ("bị đè", "mất chữ"…) hoặc gửi kèm ảnh chụp → ĐO trước, gửi kết
      // quả đo bằng trường RIÊNG `layoutFindings` để AI biết đúng chỗ (sự cố 20/09: AI không đo được
      // nên đoán rồi tự báo "đã sửa"). `instruction` luôn là NGUYÊN VĂN câu người dùng gõ: server lưu
      // nó làm tin của họ và lặp lại trong lời xác nhận, nên nối số đo (selector, pixel) vào đây là lộ
      // khi tải lại phiên. Chưa đo được / không có lỗi → gửi như cũ.
      let hintFindings = null;
      if (!skipLayoutAudit && (looksLikeLayoutComplaint(trimmedInstr) || (Array.isArray(files) && files.length > 0))) {
        try {
          // Bước này CHẶN lượt sửa nên hạ trần còn 4 giây (mặc định 6): kẹt mạng thì gửi như cũ.
          const audit = await runLayoutAudit(buildFullLandingHtml(pageData), { timeoutMs: 4000 });
          if (!audit.timedOut && audit.errors.length === 0 && audit.findings.length > 0) {
            hintFindings = audit.findings;
          }
        } catch {
          // gửi như cũ
        }
      }

      const response = await aiApi.editLandingHtml({
        instruction: trimmedInstr,
        ...(hintFindings ? { layoutFindings: hintFindings } : {}),
        currentHtml: rawHtml,
        locale,
        sessionId: mySessionId,
        messageId: targetMessageId,
        files,
        onStage: setLandingStage,
      });

      if (response?.success && response?.data) {
        refreshAiCredits();
        const { title, html, changeSummary } = response.data;
        // B-18: server đã trừ credit nhưng KHÔNG ghi được bản mới vào phiên → báo thật; và không tự sửa hiển thị (server sẽ đọc
        // bản cũ hơn bản đang hiện).
        const savedToSession = response.data.saved !== false;
        const updatedPage = {
          ...pageData,
          title: title || pageData.title,
          html,
          // Server báo có bản trước để Hoàn tác; và trang mới sắp được đo lại (dải "Đang kiểm tra…").
          ...(response.data.canRevert != null ? { canRevert: Boolean(response.data.canRevert) } : {}),
          layoutStatus: 'checking',
          layoutFindings: [],
        };
        // PR-7a: nháp biểu mẫu AI của thẻ = nháp cũ (đi theo chỗ trống của nó) + nháp của chỗ trống MỚI lượt này. Cờ tắt (server không trả mảng)
        // thì không đụng tới.
        const nextFormDrafts = applyAiFormDrafts({
          current: pageData?.formDrafts,
          incoming: response.data.formDrafts,
          previousHtml: rawHtml,
          nextHtml: html,
        });
        if (nextFormDrafts) updatedPage.formDrafts = nextFormDrafts;

        // Lọc theo mã máy `kind` do backend gắn (ai.controller editLandingHtml), không so chuỗi tiếng Việt.
        const refSkippedCount = Array.isArray(response.data.skippedAttachments)
          ? response.data.skippedAttachments.filter((item) => item?.kind === 'reference_image').length
          : 0;

        // AI trả câu tiếng người (changeSummary) thì dùng nó; không có thì giữ câu cũ.
        const editedSummary = String(changeSummary || '').trim();
        // B-13: AI xem trang rồi thấy không cần sửa (`noChange`) → nói thẳng thay vì "Đã sửa: Không cần thay đổi".
        let confirmMsg = response.data.noChange === true
          ? t('aiChatbot.landingEditNoChange')
          : editedSummary
          ? t('aiChatbot.editedSummary', { summary: editedSummary })
          : (locale === 'en'
            ? `I have updated the landing page "${title || pageData.title}" according to your request: "${trimmedInstr}". Check the preview above!`
            : `Mình đã cập nhật landing page "${title || pageData.title}" theo yêu cầu: "${trimmedInstr}". Bạn xem lại giao diện bên trên nhé!`);

        if (refSkippedCount > 0) {
          confirmMsg += ` ${t('aiChatbot.landingEditReferenceImages', { count: refSkippedCount })}`;
        }

        update((prev) => {
          const next = prev.map((msg, i) => {
            if (i === targetIndex) {
              return {
                ...msg,
                data: {
                  ...msg.data,
                  ...updatedPage,
                },
              };
            }
            return msg;
          });
          return [...next, {
            role: 'assistant',
            content: confirmMsg,
            type: 'landing_edit_ack',
          }];
        });

        toast.success(t('aiChatbot.landingUpdateSuccess'));
        if (!savedToSession) toast(t('aiChatbot.landingNotSavedToSession'), { icon: '⚠️', duration: 8000 });
        // Trang mới → đo lại + tự sửa nếu lỗi (server đã đặt lại bộ đếm sau lượt sửa trả phí). Không await.
        runLandingLayoutCheck({ sessionId: mySessionId, messageId: targetMessageId, page: updatedPage, allowAutoFix: savedToSession });
        return true;
      } else {
        throw new Error(response?.message || 'Không nhận được kết quả chỉnh sửa từ AI');
      }
    } catch (err) {
      console.error('Error editing landing page with AI:', err);
      const errMsg = getAiRequestErrorMessage(err);
      toast.error(errMsg, { duration: 5000 });
      // Lượt sửa lỗi thì trả lại câu "còn lỗi hiển thị + nút Trình bày lại" đã bị tắt lúc bắt đầu sửa,
      // để người dùng thử lại được (chỉ trạng thái đã ĐO THẬT; 'checking' thì không khôi phục — sẽ kẹt).
      if (pageData?.layoutStatus === 'still_broken') {
        updateSessionMessages(mySessionId, (prev) => patchLandingMessageData(prev, {
          messageId: targetMessageId, index: targetIndex, html: rawHtml,
        }, { layoutStatus: 'still_broken', layoutFindings: pageData.layoutFindings || [] }));
      }
      update((prev) => [...prev, {
        role: 'assistant',
        content: `⚠️ Có lỗi khi chỉnh sửa landing page: ${errMsg}`,
        type: 'error',
      }]);
      return false;
    } finally {
      manualLandingEditsInFlightRef.current = Math.max(0, manualLandingEditsInFlightRef.current - 1);
      setIsTyping(false);
      setLandingStage(null);
      setEditingLandingPageIndex(null);
      if (mySessionId) clearTabPending(mySessionId);
    }
  };

  // Nút "Hoàn tác" trên thẻ landing: SERVER hoán html ↔ previousHtml (client không đưa html nào lên).
  // 409 NOTHING_TO_REVERT → ẩn nút, im lặng. Lỗi khác (mạng…) mới báo vì đây là việc người dùng bấm.
  const handleRevertLandingPage = async (pageData, messageIndex = null, options = {}) => {
    const sessionId = currentSessionIdRef.current ?? currentSessionId;
    if (!sessionId) return false;
    const targetIndex = messageIndex != null ? messageIndex : getLastLandingPageMessageIndex(messages);
    const targetMessageId = options.messageId
      || (targetIndex != null && targetIndex >= 0 ? messages[targetIndex]?.id : null)
      || null;
    const locate = { messageId: targetMessageId, index: targetIndex, html: pageData?.html };
    // Bản trước sắp thay bản này: lượt tự kiểm đang chạy (nếu có) không được ghi đè lên sau đó.
    cancelLandingLayoutRun(sessionId, targetMessageId);
    try {
      const res = await aiApi.revertLandingMessage(sessionId, targetMessageId);
      if (!res?.success || typeof res.data?.html !== 'string') {
        throw new Error(res?.message || 'Không hoàn tác được');
      }
      updateSessionMessages(sessionId, (prev) => patchLandingMessageData(prev, locate, {
        title: res.data.title || pageData?.title,
        html: res.data.html,
        // Ẩn nút sau khi quay về bản trước (không có "làm lại"), và KHÔNG đo/tự sửa lại: người dùng vừa
        // chủ ý bỏ bản đã sửa, tự sửa lần nữa là làm ngược ý họ.
        canRevert: false,
        previousHtml: '',
        layoutStatus: null,
        layoutFindings: [],
      }));
      toast.success(t('landingPageCard.undone'));
      return true;
    } catch (err) {
      if (err?.response?.status === 409) {
        updateSessionMessages(sessionId, (prev) => patchLandingMessageData(prev, locate, { canRevert: false, previousHtml: '' }));
        return false;
      }
      toast.error(getAiRequestErrorMessage(err), { duration: 5000 });
      return false;
    }
  };

  const getLastContentPlanMessageIndex = () => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i]?.type === 'content_plan') return i;
    }
    return -1;
  };

  const shouldShowContentPlanActions = (messageIndex) => {
    if (getLastContentPlanMessageIndex() !== messageIndex) return false;
    if (!contentPlanWorkflow) return false;
    if (contentPlanWorkflow.requiresApproval === false) return false;
    if (!contentPlanWorkflow.awaitingDayConfirm) return false;
    if (contentPlanWorkflow.planApproved) return false;
    if (contentPlanWorkflow.isGeneratingAll) return false;
    if (generatingDay !== null) return false;
    return contentPlanWorkflow.status === 'waiting_day_confirm';
  };

  const isPlanApprovalMode = Boolean(
    contentPlanWorkflow
    && contentPlanWorkflow.requiresApproval !== false
    && !contentPlanWorkflow.planApproved
    && contentPlanWorkflow.status === 'waiting_day_confirm'
  );

  const openTemplatePickerForPendingDay = () => {
    const day = Number(contentPlanWorkflow?.pendingDay);
    const dayItem = contentPlanWorkflow?.plan?.days?.find((item) => Number(item.day) === day);
    if (dayItem) openTemplatePickerForDay(dayItem);
  };

  const templatePickerChannel = (() => {
    if (templatePickerContext?.mode === 'replace' && templatePickerContext.draft) {
      return templatePickerContext.draft.channel === 'email' ? 'email' : 'zalo';
    }
    const dayItem = templatePickerContext?.dayItem;
    if (!dayItem) return 'zalo';
    const channel = normalizeChannel(dayItem.channel || dayItem.slots?.[0]?.channel);
    return channel === 'email' ? 'email' : 'zalo';
  })();

  const templatePickerSlotLabel = (() => {
    if (templatePickerContext?.mode === 'replace' && templatePickerContext.draft) {
      const day = templatePickerContext.draft._planDay;
      const slot = templatePickerContext.draft._planSlotIndex;
      if (!day) return '';
      return t('aiChatbot.pickTemplateForDaySlot', {
        day,
        slot: slot || 1,
      }) || `Ngày ${day} • tin #${slot || 1}`;
    }
    const slot = templatePickerContext?.slots?.[0];
    const day = templatePickerContext?.dayItem?.day;
    if (!slot || !day) return '';
    return t('aiChatbot.pickTemplateForDaySlot', {
      day,
      slot: slot.slotOrder,
    }) || `Ngày ${day} • tin #${slot.slotOrder}`;
  })();

  const isFullscreen = variant === 'fullscreen';
  const showHomeHero = isFullscreen
    && messages.length === 0
    && !isTyping
    && !currentSessionId;

  const renderInputSection = ({ centered = false } = {}) => (
    <div className={centered ? 'w-full' : `flex-shrink-0 ${isFullscreen ? 'px-4 pb-5 pt-2 bg-gradient-to-t from-[#FBF8F3] via-[#FBF8F3]/95 to-transparent dark:from-dk-bg dark:via-dk-bg/95' : 'px-4 pt-3 pb-4 border-t border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface'}`}>
      <div className={isFullscreen ? 'max-w-3xl mx-auto w-full' : 'w-full'}>
        {isFullscreen && <CreditWarningBanner placement="composer" />}
        <div className={`rounded-[26px] border transition-all outline-none ${
          isDragging
            ? 'border-[#E85A1B] dark:border-orange-700 bg-[#FFF3EC]/60 dark:bg-orange-950/20 shadow-md'
            : 'border-[#E5DDD0] dark:border-dk-border bg-white dark:bg-dk-surface shadow-[0_4px_24px_rgba(44,40,37,0.06)] focus-within:border-[#E85A1B]/70 focus-within:ring-4 focus-within:ring-[#E85A1B]/10'
        }`}>
          {uploadedFiles.length > 0 && !cardShowingFiles && (
            <div className="flex flex-wrap gap-1.5 px-4 pt-3">
              {uploadedFiles.map(f => {
                const { bg, text } = fileChipMeta(f);
                return (
                  <div key={f.tempId} className={`flex items-center gap-1.5 ${bg} border rounded-xl overflow-hidden pr-1.5 py-1`}>
                    {f.previewUrl
                      ? <img src={f.previewUrl} alt="" className="w-7 h-7 object-cover rounded-lg shrink-0 ml-1" />
                      : <span className={`ml-2 text-[10px] font-bold uppercase ${text}`}>{fileChipMeta(f).label}</span>
                    }
                    <span className="truncate max-w-[100px] text-xs font-medium text-[#2C2825] dark:text-dk-text ml-1">{f.originalName}</span>
                    <button onClick={() => setUploadedFiles(p => p.filter(x => x.tempId !== f.tempId))}
                      className="p-0.5 ml-0.5 text-[#8A8177] dark:text-dk-muted hover:text-red-500 dark:hover:text-red-400 transition-colors shrink-0">
                      <HiOutlineX className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
          <textarea
            value={inputText}
            onChange={e => setInputText(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && !isTyping) { e.preventDefault(); handleSend(); } }}
            placeholder={aiBillingBlock
              ? t('aiChatbot.inputBlockedPlaceholder')
              : (isDragging ? t('aiChatbot.dropFilePlaceholder') : (centered ? t('aiChatbot.homeAskAnything') : t('aiChatbot.inputPlaceholder')))}
            rows={centered ? 2 : 1}
            disabled={Boolean(aiBillingBlock)}
            className={`w-full bg-transparent outline-none focus:outline-none focus:ring-0 resize-none text-[#2C2825] dark:text-dk-text placeholder-[#9A948A] dark:placeholder-dk-muted disabled:opacity-60 ${centered ? 'px-5 pt-4 pb-2 text-[15px] leading-relaxed' : 'px-5 pt-3.5 pb-1.5 text-[15px] leading-relaxed min-h-[48px] max-h-40'}`}
            style={{ WebkitAppearance: 'none', boxShadow: 'none' }}
          />
          <div className="flex items-center justify-between px-3.5 pb-3 pt-1">
            <div className="flex items-center gap-1.5">
              <button onClick={() => fileInputRef.current?.click()} disabled={isUploading || isTyping}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#6B645C] dark:text-dk-muted bg-[#FBF8F3] dark:bg-dk-raised border border-[#ECE6DC] dark:border-dk-border hover:text-[#E85A1B] dark:hover:text-orange-400 hover:border-[#F5CBB6] rounded-full transition-colors disabled:opacity-50">
                {isUploading
                  ? <div className="w-3.5 h-3.5 border-2 border-[#E85A1B]/30 border-t-[#E85A1B] rounded-full animate-spin" />
                  : <HiOutlinePaperClip className="w-3.5 h-3.5" />}
                <span>{t('aiChatbot.attach')}</span>
              </button>
              <VoiceDictationButton
                compact={false}
                disabled={Boolean(aiBillingBlock) || isTyping}
                onTranscript={(spoken) => setInputText((prev) => (prev ? `${prev} ${spoken}` : spoken))}
              />
            </div>
            <div className="flex items-center gap-2.5">
              {!centered && <span className="hidden sm:inline text-[11px] text-[#9A948A] dark:text-dk-muted">{isTyping ? t('aiChatbot.processingPrevious') : t('aiChatbot.enterToSend')}</span>}
              {isTyping && copilotAbortRef.current ? (
                <button
                  type="button"
                  onClick={() => copilotAbortRef.current?.abort()}
                  title="Dừng trả lời"
                  className="inline-flex items-center gap-1.5 px-3.5 h-9 bg-[#FFF0E8] hover:bg-[#FFE3D5] text-[#C84A12] border border-[#E85A1B]/40 rounded-full text-xs font-semibold transition-colors"
                >
                  <span className="w-2.5 h-2.5 rounded-[3px] bg-[#E85A1B]" aria-hidden="true" />
                  <span>Dừng</span>
                </button>
              ) : (
                <button onClick={handleSend} disabled={Boolean(aiBillingBlock) || isTyping || (!inputText.trim() && !uploadedFiles.length)}
                  title={isTyping ? t('aiChatbot.processingPreviousTitle') : undefined}
                  className={`flex items-center justify-center bg-[#E85A1B] hover:bg-[#D14C12] text-white rounded-full shadow-sm disabled:bg-[#F0EAE0] dark:disabled:bg-dk-raised disabled:text-[#A39B91] dark:disabled:text-dk-muted disabled:shadow-none transition-all ${centered ? 'w-10 h-10' : 'w-9 h-9'}`}>
                  {isTyping ? (
                    <div className="w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                  ) : (
                    <HiOutlineChevronRight className="w-4 h-4" />
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  const INTERACTIVE_TYPES = [
    'ask_campaign_details', 'ask_sender_account',
    'zalo_group_picker', 'zalo_friend_picker', 'landing_picker',
    'confirm_create', 'email_setup_guide', 'zalo_qr_login'
  ];

  // Thẻ đứng trước tin ranh giới (campaign_created / campaign_abandoned) không còn sống —
  // xem findLatestInteractiveIndex (wizardContext.js) và nghiệm thu 09/09 PLAN_WIZARD_VONG_DOI PR-2.
  const latestInteractiveIndex = findLatestInteractiveIndex(messages, INTERACTIVE_TYPES);
  return (
    <div
      className={
        isFullscreen
          ? 'relative w-full flex-1 min-h-0 bg-transparent dark:bg-dk-bg flex flex-col'
          : `fixed top-0 right-0 h-full bg-white dark:bg-dk-surface border-l border-slate-200 dark:border-dk-border shadow-2xl z-40 flex flex-col overflow-hidden ${isOpen ? 'translate-x-0' : 'translate-x-full pointer-events-none'}`
      }
      style={
        isFullscreen
          ? undefined
          : {
            width: isMobile ? '100%' : `${panelWidth}px`,
            transition: isResizingPanel ? 'none' : 'transform 0.3s ease-in-out',
          }
      }
      onDragOver={handleDragOver}
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Drag handle — chỉ trên desktop panel */}
      {!isFullscreen && !isMobile && isOpen && (
        <div
          className={`absolute left-0 top-0 h-full w-1.5 cursor-col-resize z-50 transition-colors ${isResizingPanel ? 'bg-orange-300' : 'hover:bg-orange-200 dark:hover:bg-orange-900/50'}`}
          onMouseDown={handlePanelResizeStart}
        />
      )}
      {isDragging && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-orange-50/90 dark:bg-orange-950/80 border-2 border-dashed border-orange-400 rounded pointer-events-none">
          <HiOutlinePaperClip className="w-10 h-10 text-orange-400" />
          <p className="text-sm font-semibold text-orange-600 dark:text-orange-400">{t('aiChatbot.dropFileToUpload')}</p>
          <p className="text-xs text-orange-400">{t('aiChatbot.supportedFormats')}</p>
        </div>
      )}
      {/* Header — chỉ hiển thị ở panel mode (fullscreen nằm gọn trong Today Command Center) */}
      {!isFullscreen && (
      <div className="flex-shrink-0 border-b border-slate-100 dark:border-dk-border flex items-center justify-between h-16 px-5 bg-white dark:bg-dk-surface">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-orange-500 flex items-center justify-center shadow-lg shadow-orange-500/20">
            <HiOutlineChatAlt2 className="w-5 h-5 text-white" />
          </div>
          <div>
            <h3 className="font-bold text-slate-800 dark:text-dk-text text-sm">{t('aiChatbot.title')}</h3>
            <div className="flex items-center gap-1">
              <span className="w-1.5 h-1.5 bg-green-500 rounded-full" />
              <span className="text-[10px] text-slate-400 dark:text-dk-muted font-bold uppercase tracking-wider">{t('aiChatbot.ready')}</span>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={onToggle} className="p-2 hover:bg-slate-50 dark:hover:bg-dk-raised rounded-xl text-slate-400 dark:text-dk-muted hover:text-slate-600 dark:hover:text-dk-text2">
            <HiOutlineArrowRight className="w-5 h-5" />
          </button>
        </div>
      </div>
      )}

      {/* Session bar: Fullscreen dùng 1 thanh sticky gọn duy nhất có viền mảnh dưới (không bao giờ che chữ tin nhắn) */}
      {isFullscreen ? (
        !showHomeHero && (
        <div className="flex-shrink-0 w-full border-b border-[#ECE6DC] dark:border-dk-border bg-[#FBF8F3]/95 dark:bg-dk-bg/95 backdrop-blur-sm">
          <div className="w-full max-w-4xl mx-auto flex items-center justify-between gap-2 px-4 sm:px-6 py-2.5">
            <div className="min-w-0 flex items-center gap-2.5">
              {backTo && (
                <Link
                  to={backTo}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-white dark:bg-dk-surface text-[#57514A] dark:text-dk-text2 border border-[#ECE6DC] dark:border-dk-border hover:text-[#E85A1B] hover:border-[#F5CBB6] transition-colors shrink-0"
                >
                  <span aria-hidden="true">←</span>
                  <span className="hidden sm:inline">Trang chủ</span>
                </Link>
              )}
              <div className="min-w-0 flex items-center gap-2 text-xs text-[#6B645C] dark:text-dk-text2">
                <span className="w-2 h-2 rounded-full bg-[#E85A1B] shrink-0" aria-hidden="true" />
                <span className="truncate font-semibold text-[#2C2825] dark:text-dk-text">
                  {currentSessionId
                    ? (sessions.find((s) => s.id === currentSessionId)?.title || t('aiChatbot.newConversation'))
                    : t('aiChatbot.newConversation')}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {!isSuperAdmin && (
                <button
                  type="button"
                  onClick={() => setMemoryModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium text-[#57514A] dark:text-dk-text2 bg-white dark:bg-dk-surface border border-[#ECE6DC] dark:border-dk-border hover:border-[#E85A1B]/50 hover:text-[#E85A1B] transition-colors"
                  title="Xem và quản lý những gì Trợ lý AI đã ghi nhớ"
                >
                  <span>Trí nhớ AI</span>
                </button>
              )}
              {!isSuperAdmin && !hasProfile && (
                <Link
                  to="/settings/ai-profile"
                  className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-[#FFF7ED] dark:bg-orange-950/40 text-[#C2410C] dark:text-orange-300 border border-[#F5CBB6] dark:border-orange-800/60 hover:bg-[#FFF3EC] transition-colors"
                  title={t('aiChatbot.noProfile')}
                >
                  <span>Thiết lập hồ sơ AI →</span>
                </Link>
              )}
            {sessions.length > 0 && (
              <Popover>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium text-[#2C2825] dark:text-dk-text bg-[#FBF8F3] dark:bg-dk-raised border border-[#ECE6DC] dark:border-dk-border hover:border-[#D5CEC2] dark:hover:border-dk-strong transition-colors"
                    title="Xem lịch sử trò chuyện"
                  >
                    <HiOutlineClock className="w-3.5 h-3.5 text-[#6B645C] dark:text-dk-text2" />
                    <span>Lịch sử ({sessions.length})</span>
                    <HiOutlineChevronDown className="w-3 h-3 text-[#6B645C] dark:text-dk-text2" />
                  </button>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-80 p-2 max-h-96 overflow-y-auto rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface shadow-lg">
                  <div className="px-1.5 pt-1 pb-2">
                    <p className="px-1 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#6B645C] dark:text-dk-muted">
                      Lịch sử trò chuyện ({sessions.length})
                    </p>
                    <input
                      type="text"
                      value={sessionSearch}
                      onChange={(e) => setSessionSearch(e.target.value)}
                      placeholder="Tìm nhanh cuộc trò chuyện…"
                      className="w-full rounded-xl border border-[#ECE6DC] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-inset px-3 py-1.5 text-xs text-[#2C2825] dark:text-dk-text placeholder-[#9A948A] focus:outline-none focus:border-[#E85A1B]/60"
                    />
                  </div>
                  <div className="space-y-0.5">
                    {sessions
                      .filter((s) => !sessionSearch.trim() || String(s.title || '').toLowerCase().includes(sessionSearch.trim().toLowerCase()))
                      .map((session) => (
                      <div
                        key={session.id}
                        className={`group flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-xs cursor-pointer transition-colors ${
                          currentSessionId === session.id
                            ? 'bg-[#FFF3EC] text-[#E85A1B] dark:bg-orange-950/40 dark:text-orange-300 font-semibold'
                            : 'text-[#2C2825] dark:text-dk-text hover:bg-[#FBF8F3] dark:hover:bg-dk-raised'
                        }`}
                        onClick={() => loadSession(session.id)}
                      >
                        <div className="flex items-center gap-1.5 min-w-0 flex-1">
                          {pendingTabIds.has(session.id) && currentSessionId !== session.id && (
                            <span className="shrink-0 w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" title="Đang xử lý ngầm..." />
                          )}
                          <span className="truncate">{session.title}</span>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            requestDeleteSession(session.id, e);
                          }}
                          className="p-1 rounded-full text-slate-400 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity"
                          aria-label="Xoá phiên chat"
                        >
                          <HiOutlineX className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </PopoverContent>
              </Popover>
            )}
            <button
              type="button"
              onClick={() => startNewChat()}
              title={t('aiChatbot.newConversation')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                !currentSessionId
                  ? 'bg-[#FFF3EC] text-[#E85A1B] border border-[#F5CBB6] dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-800/60'
                  : 'bg-[#E85A1B] text-white hover:bg-[#D14C12] dark:bg-dk-raised dark:text-dk-text dark:hover:bg-dk-strong'
              }`}
            >
              <HiOutlinePlus className="w-3.5 h-3.5 shrink-0" />
              <span>{t('aiChatbot.newChat')}</span>
            </button>
          </div>
          </div>
        </div>
        )
      ) : (
      <div className="flex-shrink-0 flex items-center gap-2 px-3 py-2 border-b border-slate-100 dark:border-dk-border">
        <div
          ref={tabsScrollRef}
          className="min-w-0 flex-1 flex items-center gap-1 overflow-x-auto select-none"
          style={{ scrollbarWidth: 'none', msOverflowStyle: 'none', cursor: 'grab' }}
          onMouseDown={(e) => {
            tabsDragRef.current = { dragging: true, startX: e.clientX, scrollLeft: tabsScrollRef.current.scrollLeft, moved: false };
            tabsScrollRef.current.style.cursor = 'grabbing';
          }}
          onMouseMove={(e) => {
            if (!tabsDragRef.current.dragging) return;
            const dx = e.clientX - tabsDragRef.current.startX;
            if (Math.abs(dx) > 4) tabsDragRef.current.moved = true;
            tabsScrollRef.current.scrollLeft = tabsDragRef.current.scrollLeft - dx;
          }}
          onMouseUp={() => { tabsDragRef.current.dragging = false; if (tabsScrollRef.current) tabsScrollRef.current.style.cursor = 'grab'; }}
          onMouseLeave={() => { tabsDragRef.current.dragging = false; if (tabsScrollRef.current) tabsScrollRef.current.style.cursor = 'grab'; }}
        >
          {sessions.slice(0, 4).map(session => (
            <div
              key={session.id}
              title={session.title}
              className={`shrink-0 group flex items-center gap-1 pl-3 pr-1.5 py-1 rounded-full text-[11px] font-semibold transition-all min-w-[70px] max-w-[175px] ${
                currentSessionId === session.id
                  ? 'bg-orange-500 text-white shadow-sm shadow-orange-500/30'
                  : 'text-slate-500 dark:text-dk-text2 hover:bg-slate-100 dark:hover:bg-dk-raised hover:text-slate-800 dark:hover:text-dk-text'
              }`}
            >
              {pendingTabIds.has(session.id) && currentSessionId !== session.id && (
                <span className="shrink-0 w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse mr-0.5" title="Đang xử lý ngầm..." />
              )}
              <span
                className="truncate flex-1 cursor-pointer"
                onMouseDown={(e) => e.stopPropagation()}
                onMouseUp={() => { if (!tabsDragRef.current.moved) loadSession(session.id); }}
              >
                {session.title}
              </span>
              <span
                onMouseDown={(e) => e.stopPropagation()}
                onMouseUp={(e) => { if (!tabsDragRef.current.moved) requestDeleteSession(session.id, e); }}
                className={`shrink-0 p-0.5 rounded-full opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer ${
                  currentSessionId === session.id ? 'hover:bg-orange-400' : 'hover:bg-slate-200 dark:hover:bg-dk-strong'
                }`}
              >
                <HiOutlineX className="w-3 h-3" />
              </span>
            </div>
          ))}
        </div>
        {sessions.length > 4 && (
          <Popover>
            <PopoverTrigger asChild>
              <button
                type="button"
                className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium text-slate-600 dark:text-dk-text2 bg-slate-100/80 dark:bg-dk-raised hover:bg-slate-200 dark:hover:bg-dk-strong transition-colors"
                title="Xem tất cả lịch sử trò chuyện"
              >
                <HiOutlineClock className="w-3.5 h-3.5" />
                <span>Lịch sử ({sessions.length})</span>
                <HiOutlineChevronDown className="w-3 h-3" />
              </button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-72 p-2 max-h-80 overflow-y-auto">
              <p className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-dk-muted">
                Tất cả cuộc trò chuyện ({sessions.length})
              </p>
              <div className="mt-1 space-y-0.5">
                {sessions.map((session) => (
                  <div
                    key={session.id}
                    className={`group flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs cursor-pointer transition-colors ${
                      currentSessionId === session.id
                        ? 'bg-orange-50 text-orange-700 dark:bg-orange-950/40 dark:text-orange-300 font-semibold'
                        : 'text-slate-700 dark:text-dk-text hover:bg-slate-100 dark:hover:bg-dk-raised'
                    }`}
                    onClick={() => loadSession(session.id)}
                  >
                    <span className="truncate flex-1">{session.title}</span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        requestDeleteSession(session.id, e);
                      }}
                      className="p-0.5 rounded text-slate-400 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity"
                      aria-label="Xoá phiên chat"
                    >
                      <HiOutlineX className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </PopoverContent>
          </Popover>
        )}
        <button
          onMouseUp={() => { if (!tabsDragRef.current.moved) startNewChat(); }}
          onMouseDown={(e) => {
            e.stopPropagation();
            tabsDragRef.current = { ...tabsDragRef.current, dragging: false, moved: false };
          }}
          title={t('aiChatbot.newConversation')}
          className={`shrink-0 flex items-center gap-1 px-3 py-1 rounded-full text-[11px] font-semibold transition-all ${
            !currentSessionId
              ? 'bg-orange-50 dark:bg-orange-950/40 text-orange-500 dark:text-orange-400 border border-orange-200 dark:border-orange-800/60'
              : 'text-slate-400 dark:text-dk-muted hover:bg-slate-100 dark:hover:bg-dk-raised hover:text-orange-500 dark:hover:text-orange-400'
          }`}
        >
          <HiOutlinePlus className="w-3 h-3 shrink-0" />
          {t('aiChatbot.newChat')}
        </button>
      </div>
      )}

      {/* Gói hết hạn / hết credit AI — ở fullscreen đã có banner ngay trên khung nhập */}
      {!isSuperAdmin && !isFullscreen && aiBillingBlock && (
        <div className="flex-shrink-0 mx-4 mt-3 flex items-start gap-2.5 rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5">
          <HiOutlineExclamation className="w-4 h-4 shrink-0 text-red-500 dark:text-red-400 mt-0.5" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-red-800 dark:text-red-300 leading-snug">
              {aiBillingBlock.type === 'expired'
                ? t('aiChatbot.planExpiredBanner')
                : t('aiChatbot.creditsEmptyBanner')}
            </p>
            <div className="mt-1.5 flex flex-wrap items-center gap-3">
              {aiBillingBlock.type !== 'expired' && !isEmployeeCtx && (
                <button
                  type="button"
                  onClick={() => navigate('/topup')}
                  className="text-xs font-semibold text-red-700 dark:text-red-300 underline hover:text-red-900 dark:hover:text-red-200"
                >
                  {t('creditBanner.buyTopup')}
                </button>
              )}
              <button
                type="button"
                onClick={() => navigate('/pricing')}
                className="text-xs font-semibold text-red-700 dark:text-red-300 underline hover:text-red-900 dark:hover:text-red-200"
              >
                {t('aiChatbot.upgradePlan')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Banner hồ sơ doanh nghiệp — ở panel mode giữ banner; ở fullscreen đã tích hợp gọn trên top bar */}
      {!isSuperAdmin && !isFullscreen && !showHomeHero && (
        <div className={`flex-shrink-0 ${isFullscreen ? 'w-full max-w-3xl mx-auto px-4 mt-1' : 'mx-4 mt-3'}`}>
          <div className={`flex items-center gap-2.5 rounded-2xl px-4 py-2.5 ${hasProfile ? 'bg-white/80 dark:bg-dk-raised border border-[#ECE6DC] dark:border-dk-border' : 'bg-[#FFF7ED] dark:bg-orange-950/30 border border-[#F5CBB6] dark:border-orange-900/50'}`}>
            <HiOutlineChatAlt2 className={`w-4 h-4 shrink-0 ${hasProfile ? 'text-[#8A8177] dark:text-dk-muted' : 'text-[#E85A1B] dark:text-orange-400'}`} />
            <p className={`flex-1 text-xs ${hasProfile ? 'text-[#6B645C] dark:text-dk-text2' : 'text-[#9A3412] dark:text-orange-300 font-medium'}`}>
              {hasProfile ? t('aiChatbot.usingBusinessProfile') : t('aiChatbot.noProfile')}
            </p>
            <Link
              to="/settings/ai-profile"
              onClick={() => { if (!isFullscreen) onToggle?.(); }}
              className={`shrink-0 text-xs font-semibold whitespace-nowrap ${hasProfile ? 'text-[#6B645C] dark:text-dk-text2 hover:text-[#E85A1B]' : 'text-[#E85A1B] dark:text-orange-400 hover:underline'}`}
            >
              {hasProfile ? t('aiChatbot.view') : t('aiChatbot.setup')}
            </Link>
          </div>
        </div>
      )}

      {/* Quick Actions — chỉ hiện ở panel mode */}
      {!isFullscreen && !isSuperAdmin && (
        <div className="flex-shrink-0 mx-4 mt-3">
          <button
            onClick={() => setQuickActionsOpen(o => !o)}
            className="flex items-center justify-between w-full group"
          >
            <p className="text-[10px] font-bold text-slate-400 dark:text-dk-muted uppercase tracking-wider group-hover:text-slate-500 dark:group-hover:text-dk-text2 transition-colors">{t('aiChatbot.quickActions')}</p>
            <HiOutlineChevronDown className={`w-3.5 h-3.5 text-slate-400 dark:text-dk-muted group-hover:text-slate-500 dark:group-hover:text-dk-text2 transition-all duration-200 ${quickActionsOpen ? 'rotate-180' : ''}`} />
          </button>
          {quickActionsOpen && (
            <div className="grid grid-cols-3 gap-1.5 mt-1.5">
              <button
                onClick={() => setInputText('Lập kịch bản chiến dịch marketing cho [tên sản phẩm/dịch vụ], gửi qua Email và Zalo')}
                className="flex flex-col items-center gap-1 p-2.5 bg-green-50 hover:bg-green-100 dark:bg-emerald-950/40 dark:hover:bg-emerald-900/50 rounded-xl text-green-700 dark:text-emerald-400 transition-all"
              >
                <HiOutlineClipboardList className="w-4 h-4 shrink-0" />
                <span className="text-[10px] font-semibold leading-tight text-center">{t('aiChatbot.scriptCampaign')}</span>
              </button>
              <button
                onClick={() => setInputText('Viết template email chào mừng khách hàng mới')}
                className="flex flex-col items-center gap-1 p-2.5 bg-orange-50 hover:bg-orange-100 dark:bg-orange-950/40 dark:hover:bg-orange-900/50 rounded-xl text-orange-700 dark:text-orange-400 transition-all"
              >
                <HiOutlineMail className="w-4 h-4 shrink-0" />
                <span className="text-[10px] font-semibold leading-tight text-center">{t('aiChatbot.emailTemplate')}</span>
              </button>
              <button
                onClick={() => setInputText('Viết template tin nhắn Zalo chăm sóc khách hàng sau mua hàng')}
                className="flex flex-col items-center gap-1 p-2.5 bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/40 dark:hover:bg-blue-900/50 rounded-xl text-blue-700 dark:text-blue-400 transition-all"
              >
                <HiOutlineChat className="w-4 h-4 shrink-0" />
                <span className="text-[10px] font-semibold leading-tight text-center">{t('aiChatbot.zaloTemplate')}</span>
              </button>
              <button
                onClick={() => { onToggle?.(); navigate('/app/settings/channels'); }}
                className="flex flex-col items-center gap-1 p-2.5 bg-cyan-50 hover:bg-cyan-100 dark:bg-cyan-950/40 dark:hover:bg-cyan-900/50 rounded-xl text-cyan-700 dark:text-cyan-400 transition-all"
              >
                <HiOutlineLink className="w-4 h-4 shrink-0" />
                <span className="text-[10px] font-semibold leading-tight text-center">{t('aiChatbot.connectZalo')}</span>
              </button>
              <button
                onClick={() => { onToggle?.(); navigate('/app/settings/channels'); }}
                className="flex flex-col items-center gap-1 p-2.5 bg-purple-50 hover:bg-purple-100 dark:bg-purple-950/40 dark:hover:bg-purple-900/50 rounded-xl text-purple-700 dark:text-purple-400 transition-all"
              >
                <HiOutlineClock className="w-4 h-4 shrink-0" />
                <span className="text-[10px] font-semibold leading-tight text-center">{t('aiChatbot.zaloTimeSlot')}</span>
              </button>
              <button
                onClick={() => {
                  setInputText('Tạo landing page thu thập lead cho sản phẩm [tên sản phẩm]');
                  setPendingLandingPrompt('Tạo landing page thu thập lead cho sản phẩm [tên sản phẩm]');
                }}
                className="flex flex-col items-center gap-1 p-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-dk-raised/80 dark:hover:bg-dk-strong rounded-xl text-slate-600 dark:text-dk-text transition-all"
              >
                <HiOutlineGlobeAlt className="w-4 h-4 shrink-0" />
                <span className="text-[10px] font-semibold leading-tight text-center">Landing Page</span>
              </button>
            </div>
          )}
        </div>
      )}

      {showHomeHero ? (
        <div className="flex-1 flex flex-col min-h-0 overflow-y-auto">
          {/* Clean top bar on empty state */}
          <div className="shrink-0 w-full max-w-4xl mx-auto px-4 sm:px-6 pt-4 pb-2 flex items-center justify-between gap-2">
            {backTo ? (
              <Link
                to={backTo}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold bg-white dark:bg-dk-surface text-[#57514A] dark:text-dk-text2 border border-[#ECE6DC] dark:border-dk-border hover:text-[#E85A1B] hover:border-[#F5CBB6] transition-colors"
              >
                <span aria-hidden="true">←</span>
                <span>Trang chủ</span>
              </Link>
            ) : <div />}
            <div className="flex items-center gap-2">
              {!isSuperAdmin && !hasProfile && (
                <Link
                  to="/app/settings/ai-profile"
                  className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-[#FFF7ED] dark:bg-orange-950/40 text-[#C2410C] dark:text-orange-300 border border-[#F5CBB6] dark:border-orange-800/60 hover:bg-[#FFF3EC] transition-colors"
                >
                  <span>Thiết lập hồ sơ AI →</span>
                </Link>
              )}
              {sessions.length > 0 && (
                <Popover>
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold text-[#2C2825] dark:text-dk-text bg-white dark:bg-dk-raised border border-[#ECE6DC] dark:border-dk-border hover:border-[#F5CBB6] hover:text-[#E85A1B] transition-colors"
                      title="Xem lịch sử trò chuyện"
                    >
                      <HiOutlineClock className="w-3.5 h-3.5 text-[#E85A1B]" />
                      <span>Lịch sử ({sessions.length})</span>
                      <HiOutlineChevronDown className="w-3 h-3 text-[#6B645C] dark:text-dk-text2" />
                    </button>
                  </PopoverTrigger>
                  <PopoverContent align="end" className="w-80 p-2 max-h-80 overflow-y-auto rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface shadow-lg">
                    <p className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#6B645C] dark:text-dk-muted">
                      Lịch sử trò chuyện ({sessions.length})
                    </p>
                    <div className="mt-1 space-y-0.5">
                      {sessions.map((session) => (
                        <div
                          key={session.id}
                          className={`group flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-xs cursor-pointer transition-colors ${
                            currentSessionId === session.id
                              ? 'bg-[#FFF3EC] text-[#E85A1B] dark:bg-orange-950/40 dark:text-orange-300 font-semibold'
                              : 'text-[#2C2825] dark:text-dk-text hover:bg-[#FBF8F3] dark:hover:bg-dk-raised'
                          }`}
                          onClick={() => loadSession(session.id)}
                        >
                          <span className="truncate flex-1">{session.title}</span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              requestDeleteSession(session.id, e);
                            }}
                            className="p-1 rounded-full text-slate-400 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity"
                            aria-label="Xoá phiên chat"
                          >
                            <HiOutlineX className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </PopoverContent>
                </Popover>
              )}
            </div>
          </div>

          {/* Breathable Claude-style Editorial Hero directly on #FBF8F3 canvas (NO box-in-a-box) */}
          <div className="flex-1 flex flex-col items-center justify-center w-full max-w-2xl mx-auto px-4 py-8 pb-14">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white dark:bg-dk-surface border border-[#ECE6DC] dark:border-dk-border text-[11px] font-semibold text-[#6B645C] dark:text-dk-text2 mb-4 shadow-2xs">
              <span className="w-1.5 h-1.5 rounded-full bg-[#E85A1B]" aria-hidden="true" />
              <span>Trợ lý Founder AI</span>
            </div>
            <h1 className="font-editorial text-3xl sm:text-[42px] font-semibold text-[#2C2825] dark:text-dk-text tracking-tight text-center leading-tight">
              {t('aiChatbot.homeHeadline')}
            </h1>
            <p className="text-sm text-[#6B645C] dark:text-dk-text2 text-center max-w-lg mt-2.5 mb-7 leading-relaxed">
              Viết tin nhắn Zalo/Email, lập kịch bản chăm khách hoặc dựng trang bán hàng chỉ trong vài giây.
            </p>

            <div className="w-full">
              {renderInputSection({ centered: true })}
            </div>

            {!isSuperAdmin && (
              <div className="mt-5 w-full" data-testid="ai-lowtech-need-cards">
                <CopilotPlaybooks
                  disabled={isTyping}
                  onSelectPrompt={(prompt) => sendChatMessage(prompt)}
                />
              </div>
            )}
            {!isSuperAdmin && (
              <p className="mt-4 text-center text-xs text-[#8A8177] dark:text-dk-muted">
                {t('aiChatbot.landingPasteHint')}
              </p>
            )}
          </div>
        </div>
      ) : (
        <>
      {/* Messages — Frameless Editorial ChatGPT/Claude layout */}
      <div className={`flex-1 overflow-y-auto chat-messages-scroll ${isFullscreen ? 'px-4 sm:px-6 pt-7 pb-10' : 'p-5 pb-8'}`}>
        <div className={isFullscreen ? 'max-w-3xl mx-auto w-full space-y-7' : 'space-y-6'}>
        {messages.map((msg, idx) => {
          if (isSilentWizardUserMessage(msg)) return null;
          const userDisplayText = msg.role === 'user'
            ? formatUserMessageForDisplay(msg.content, t, locale)
            : msg.content;
          if (msg.role === 'user' && !String(userDisplayText || '').trim()) return null;
          return (
          <div key={idx} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div
              className={`min-w-0 break-words ${
                msg.role === 'user'
                  ? 'max-w-[82%] bg-[#EFE8DC] dark:bg-dk-raised text-[#2C2825] dark:text-dk-text rounded-[22px] rounded-br-md px-4 py-2.5 text-[15px] leading-relaxed'
                  : 'w-full max-w-full text-[#2C2825] dark:text-dk-text text-[15px] leading-[1.72]'
              }`}
            >
              {msg.role === 'assistant' && (
                <div className="flex items-center gap-2 mb-2">
                  <div className="w-6 h-6 bg-[#FFF3EB] dark:bg-orange-950/50 border border-[#F5CBB6] dark:border-orange-800/50 rounded-full flex items-center justify-center shrink-0">
                    <HiOutlineChatAlt2 className="w-3.5 h-3.5 text-[#E85A1B] dark:text-orange-400" />
                  </div>
                  <span className="text-xs font-semibold text-[#6B645C] dark:text-dk-muted">Trợ lý Founder AI</span>
                </div>
              )}
              {msg.role === 'assistant' && msg.type === 'copilot' && Array.isArray(msg.data?.toolCalls) && msg.data.toolCalls.length > 0 && (
                <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
                  {msg.data.toolCalls.map((tc, tcIdx) => (
                    <span
                      key={`tc-${tcIdx}`}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#EAE2D6] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-raised px-2.5 py-1 text-[11px] text-[#6B645C] dark:text-dk-muted"
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${tc.status === 'running' ? 'bg-[#E85A1B] animate-pulse' : tc.status === 'error' ? 'bg-red-500' : 'bg-[#1F7A4D]'}`} />
                      <span>{tc.label}</span>
                    </span>
                  ))}
                </div>
              )}

              <AiContent text={userDisplayText} />

              {msg.role === 'assistant' && msg.streaming && (
                <span className="inline-block w-1.5 h-4 ml-1 bg-[#E85A1B] rounded-full animate-pulse align-middle" aria-hidden="true" />
              )}

              {msg.role === 'assistant' && msg.type === 'copilot' && Array.isArray(msg.data?.actionCards) && msg.data.actionCards.length > 0 && (
                <div className="space-y-2.5">
                  {msg.data.actionCards.map((card, cardIdx) => (
                    <CopilotActionCard
                      key={`ac-${idx}-${cardIdx}`}
                      card={card}
                      busyAction={copilotBusyAction}
                      onOpenCanvas={(scn) => setActiveCanvasScenario(scn)}
                      onQuickTestSend={handleQuickTestSend}
                      onQuickPrompt={(promptText) => handleSend(promptText)}
                      onTriggerLanding={async (landingCard) => {
                        if (!landingCard?.prompt || copilotBusyAction) return;
                        setCopilotBusyAction(`landing:${landingCard.title}`);
                        setIsTyping(true);
                        try {
                          const genRes = await api.post('/admin/landing-pages/v2/generate', {
                            brief: landingCard.prompt,
                          });
                          const generated = genRes?.data?.data || genRes?.data;
                          if (!generated?.htmlContent) {
                            throw new Error('Không nhận được nội dung website từ Landing Studio V2');
                          }
                          const createdRes = await api.post('/admin/landing-pages', {
                            slug: generated.slugSuggestion || null,
                            title: generated.title || landingCard.title || 'Website mới',
                            htmlContent: generated.htmlContent,
                            isPublished: false,
                            domainType: 'system',
                            pageEnhancements: {
                              v2Meta: {
                                industry: generated.industry,
                                industryLabel: generated.industryLabel,
                                pageData: generated.pageData,
                                images: generated.images,
                              },
                            },
                          });
                          const saved = createdRes?.data?.data || createdRes?.data;
                          const savedId = Number(saved?.id);
                          const savedSubs = [];
                          if (savedId && Array.isArray(generated.subpages)) {
                            for (const sp of generated.subpages) {
                              try {
                                const subRes = await api.post(`/admin/landing-pages/${savedId}/subpages`, {
                                  title: sp.title,
                                  path: sp.path,
                                  htmlContent: sp.htmlContent,
                                  isPublished: true,
                                });
                                const subData = subRes?.data?.data || subRes?.data;
                                savedSubs.push({
                                  id: subData?.id || null,
                                  path: subData?.path || sp.path,
                                  title: subData?.title || sp.title,
                                  htmlContent: sp.htmlContent,
                                });
                              } catch { /* ignore duplicate subpage */ }
                            }
                          }
                          const v2Card = {
                            kind: 'landing_v2_created',
                            landingPageId: savedId,
                            title: saved?.title || generated.title || landingCard.title,
                            slug: saved?.slug || generated.slugSuggestion,
                            industry: generated.industry,
                            industryLabel: generated.industryLabel,
                            isPublished: false,
                            studioLink: `/landing/${savedId}`,
                            publicUrl: `/lp/${saved?.slug || generated.slugSuggestion}`,
                            pages: [
                              { path: '', title: 'Trang chủ', htmlContent: generated.htmlContent },
                              ...savedSubs,
                            ],
                          };
                          setMessages((prev) => [
                            ...prev,
                            {
                              role: 'assistant',
                              content: `Mình đã thiết kế và lưu sẵn Website **${v2Card.title}** (${v2Card.pages.length} trang) đồng bộ với **Landing Studio**. Bạn có thể xem trước từng trang ngay bên dưới hoặc bấm **Mở trong Landing Studio** để chỉnh sửa tiếp nhé!`,
                              data: { actionCards: [v2Card] },
                            },
                          ]);
                          toast.success('Đã tạo Website đồng bộ với Landing Studio!');
                        } catch (e) {
                          toast.error(e?.response?.data?.message || e?.message || 'Không thể dựng trang lúc này.');
                        } finally {
                          setIsTyping(false);
                          setLandingStage(null);
                          setCopilotBusyAction(null);
                        }
                      }}
                      onSchedule={async (scn, isoDateTime) => {
                        if (!scn?.script || !isoDateTime || copilotBusyAction) return;
                        setCopilotBusyAction(`schedule:${scn.id}`);
                        try {
                          const dt = new Date(isoDateTime);
                          if (Number.isNaN(dt.getTime())) throw new Error('Thời gian hẹn giờ chưa hợp lệ.');
                          const created = await aiApi.createCampaignFromDraft(scn.script);
                          const createdId = created?.data?.id || created?.data?.campaign?.id;
                          if (!createdId) throw new Error('Không tạo được chiến dịch để hẹn giờ.');
                          const cronExpression = `${dt.getMinutes()} ${dt.getHours()} ${dt.getDate()} ${dt.getMonth() + 1} *`;
                          await aiApi.scheduleCampaignOnce({
                            campaignId: createdId,
                            scheduleName: `Hẹn gửi: ${scn.campaignName}`,
                            cronExpression,
                          });
                          const hh = String(dt.getHours()).padStart(2, '0');
                          const mm = String(dt.getMinutes()).padStart(2, '0');
                          const dd = String(dt.getDate()).padStart(2, '0');
                          const mo = String(dt.getMonth() + 1).padStart(2, '0');
                          toast.success(`Đã hẹn gửi "${scn.campaignName}" lúc ${hh}:${mm} ngày ${dd}/${mo}`);
                          setMessages((prev) => [
                            ...prev,
                            {
                              role: 'assistant',
                              type: 'copilot',
                              content: `⏰ Đã hẹn giờ gửi chuỗi **${scn.campaignName}** vào lúc **${hh}:${mm} ngày ${dd}/${mo}**! Hệ thống sẽ tự chạy đúng giờ và báo kết quả cho bạn.`,
                              data: { quickReplies: ['Xem tình hình hôm nay', 'Tạo kịch bản khác'] },
                            },
                          ]);
                          setActiveCanvasScenario(null);
                        } catch (e) {
                          toast.error(e?.response?.data?.message || e?.message || 'Không thể hẹn giờ gửi lúc này.');
                        } finally {
                          setCopilotBusyAction(null);
                        }
                      }}
                      onSaveDraft={async (scn) => {
                        if (!scn?.script || copilotBusyAction) return;
                        setCopilotBusyAction(`save:${scn.id}`);
                        try {
                          const res = await aiApi.createCampaignFromDraft(scn.script);
                          const createdId = res?.data?.id || res?.data?.campaign?.id;
                          toast.success(`Đã lưu bản nháp "${scn.campaignName}"`);
                          setMessages((prev) => [
                            ...prev,
                            {
                              role: 'assistant',
                              type: 'copilot',
                              content: `✅ Đã lưu bản nháp **${scn.campaignName}** vào danh sách chiến dịch${createdId ? ` (#${createdId})` : ''}. Bạn có thể mở xem lại hoặc bấm chạy bất cứ lúc nào nhé!`,
                              data: { quickReplies: ['Chạy ngay chuỗi vừa lưu', 'Tạo thêm kịch bản khác'] },
                            },
                          ]);
                          setActiveCanvasScenario(null);
                        } catch (e) {
                          toast.error(e?.response?.data?.message || 'Không thể lưu bản nháp lúc này.');
                        } finally {
                          setCopilotBusyAction(null);
                        }
                      }}
                      onRunNow={async (scn) => {
                        if (!scn?.script || copilotBusyAction) return;
                        setCopilotBusyAction(`run:${scn.id}`);
                        try {
                          const res = await aiApi.createAndRunCampaign(scn.script);
                          const createdId = res?.data?.id || res?.data?.campaign?.id;
                          if (currentSessionIdRef.current) setWatchingRunSessionId(currentSessionIdRef.current);
                          toast.success(`Đã kích hoạt "${scn.campaignName}"!`);
                          setMessages((prev) => [
                            ...prev,
                            {
                              role: 'assistant',
                              type: 'copilot',
                              content: `🚀 Đã kích hoạt chuỗi **${scn.campaignName}**! Hệ thống đang gửi tin tới khách hàng và sẽ báo cáo kết quả cho bạn ngay khi hoàn tất.`,
                              data: {
                                actionCards: createdId
                                  ? [{
                                      kind: 'campaign_run_report',
                                      title: `Đang chạy: ${scn.campaignName}`,
                                      campaignName: scn.campaignName,
                                      campaignId: createdId,
                                      sentCount: 0,
                                      failedCount: 0,
                                    }]
                                  : [],
                                quickReplies: ['Xem tình hình hôm nay', 'Tạo kịch bản khác'],
                              },
                            },
                          ]);
                          setActiveCanvasScenario(null);
                        } catch (e) {
                          toast.error(e?.response?.data?.message || 'Không thể chạy chiến dịch lúc này.');
                        } finally {
                          setCopilotBusyAction(null);
                        }
                      }}
                    />
                  ))}
                </div>
              )}

              {msg.role === 'assistant'
                && msg.type === 'copilot'
                && !msg.streaming
                && String(userDisplayText || '').trim().length > 0 && (
                <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px] text-[#8A847A] dark:text-dk-muted">
                  <button
                    type="button"
                    onClick={() => {
                      navigator?.clipboard?.writeText?.(String(userDisplayText || '')).then(
                        () => toast.success('Đã sao chép câu trả lời'),
                        () => toast.error('Không thể sao chép lúc này')
                      );
                    }}
                    className="hover:text-[#E85A1B] transition-colors"
                  >
                    Sao chép
                  </button>
                  {idx === messages.length - 1 && (
                    <>
                      <span>·</span>
                      <button
                        type="button"
                        disabled={isTyping}
                        onClick={() => {
                          const prevUser = [...messages.slice(0, idx)].reverse().find((m) => m.role === 'user' && String(m.content || '').trim());
                          if (prevUser) sendChatMessage(prevUser.content, prevUser.files || [], { historyBase: messages.slice(0, idx - 1) });
                        }}
                        className="hover:text-[#E85A1B] transition-colors disabled:opacity-50"
                      >
                        Thử trả lời lại
                      </button>
                    </>
                  )}
                </div>
              )}

              {msg.role === 'assistant'
                && msg.type === 'copilot'
                && !msg.streaming
                && idx === messages.length - 1
                && Array.isArray(msg.data?.quickReplies)
                && msg.data.quickReplies.length > 0 && (
                <div className="mt-3 flex flex-wrap items-center gap-1.5" data-testid="copilot-quick-replies">
                  {msg.data.quickReplies.map((qr, qrIdx) => (
                    <button
                      key={`qr-${qrIdx}`}
                      type="button"
                      disabled={isTyping}
                      onClick={() => sendChatMessage(qr)}
                      className="rounded-full border border-[#E7DFD3] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-raised px-3 py-1.5 text-xs font-medium text-[#2C2825] dark:text-dk-text hover:border-[#E85A1B]/60 hover:text-[#E85A1B] transition-colors disabled:opacity-50"
                    >
                      {qr}
                    </button>
                  ))}
                </div>
              )}

              {msg.role === 'assistant' && idx > 0 && !msg.type && !isSuperAdmin && String(userDisplayText || '').trim().length > 20 && (
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5" data-testid="ai-quick-refine-bar">
                  <button
                    type="button"
                    disabled={isTyping}
                    onClick={() => setInputText('Viết ngắn gọn lại khoảng một nửa để khách đọc nhanh trên Zalo')}
                    className="rounded-full border border-[#ECE6DC] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-raised px-2.5 py-1 text-[11px] font-medium text-[#57514A] dark:text-dk-text2 hover:border-[#E85A1B]/50 hover:text-[#E85A1B] transition-colors disabled:opacity-50"
                  >
                    Viết ngắn gọn hơn
                  </button>
                  <button
                    type="button"
                    disabled={isTyping}
                    onClick={() => setInputText('Đổi sang giọng văn gần gũi, thân thiện như đang nhắn cho khách quen')}
                    className="rounded-full border border-[#ECE6DC] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-raised px-2.5 py-1 text-[11px] font-medium text-[#57514A] dark:text-dk-text2 hover:border-[#E85A1B]/50 hover:text-[#E85A1B] transition-colors disabled:opacity-50"
                  >
                    Giọng thân thiện hơn
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (navigator?.clipboard?.writeText) {
                        navigator.clipboard.writeText(String(userDisplayText || '')).then(
                          () => toast.success('Đã sao chép nội dung'),
                          () => toast.error('Không thể sao chép lúc này')
                        );
                      }
                    }}
                    className="rounded-full border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface px-2.5 py-1 text-[11px] font-medium text-[#57514A] dark:text-dk-text2 hover:border-[#E85A1B]/50 hover:text-[#E85A1B] transition-colors"
                  >
                    Sao chép
                  </button>
                </div>
              )}

              {/* PR-B (LENH_GIAO_TRO_LY_AI_PR4_2026-09-29) Việc 3.1 — lối ra khi chưa có tài liệu
                  chính thức: backend đặt data.unanswered=true (helpAssistant.service.js), FE chỉ
                  hiển thị gợi ý, không gọi API mới. */}
              {msg.role === 'assistant' && msg.data?.unanswered === true && (
                <div className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-slate-400 dark:text-dk-muted">
                  <span>{t('aiChatbot.unansweredHint')}</span>
                  <Link
                    to="/huong-dan"
                    onClick={() => { if (!isFullscreen) onToggle?.(); }}
                    className="font-semibold text-slate-500 dark:text-dk-text2 hover:text-orange-500 dark:hover:text-orange-400"
                  >
                    {t('aiChatbot.unansweredHelpLink')}
                  </Link>
                  <span>·</span>
                  <Link
                    to="/contact"
                    onClick={() => { if (!isFullscreen) onToggle?.(); }}
                    className="font-semibold text-slate-500 dark:text-dk-text2 hover:text-orange-500 dark:hover:text-orange-400"
                  >
                    {t('aiChatbot.unansweredContactLink')}
                  </Link>
                </div>
              )}

              {/* Files */}
              {msg.files?.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {msg.files.map((f, i) => {
                    const { bg, text } = fileChipMeta(f);
                    const dl = fileDownloadHref(f);
                    const cls = `flex items-center gap-1.5 ${bg} border rounded-xl overflow-hidden pr-2 py-1`;
                    const inner = (
                      <>
                        {(f.previewUrl || (f.url && String(f.contentType || f.type || '').includes('image')))
                          ? <img src={f.previewUrl || f.url} alt="" className="w-7 h-7 object-cover rounded-lg shrink-0 ml-1" />
                          : <span className={`ml-2 text-[10px] font-bold uppercase ${text}`}>{fileChipMeta(f).label}</span>
                        }
                        <span className="truncate max-w-[100px] text-[11px] font-medium text-slate-700 dark:text-dk-text ml-0.5">{f.displayName || f.originalName}</span>
                      </>
                    );
                    if (dl) {
                      return (
                        <a
                          key={i}
                          href={dl}
                          download={f.displayName || f.originalName}
                          title="Tải xuống"
                          className={`${cls} cursor-pointer hover:brightness-95 transition`}
                        >
                          {inner}
                        </a>
                      );
                    }
                    if (f.localFile instanceof File) {
                      // Tin vừa gửi: tải ngay từ File trong bộ nhớ, không cần F5.
                      return (
                        <button
                          key={i}
                          type="button"
                          onClick={() => downloadLocalFile(f.localFile, f.displayName || f.originalName)}
                          title="Tải xuống"
                          className={`${cls} cursor-pointer hover:brightness-95 transition text-left`}
                        >
                          {inner}
                        </button>
                      );
                    }
                    return <div key={i} className={cls}>{inner}</div>;
                  })}
                </div>
              )}

              {/* Ask more */}
              {msg.type === 'ask_more' && msg.missing_fields?.length > 0 && (
                <AskMoreCard missingFields={msg.missing_fields} t={t} />
              )}

              {/* Ask campaign type - hỏi user chọn kênh */}
              {msg.type === 'ask_campaign_details' && msg.data && (
                <AskCampaignDetailsCard
                  data={msg.data}
                  onSubmit={handleCampaignDetailsSubmit}
                  onDismiss={handleDismissWizardCard}
                  onAttachClick={() => fileInputRef.current?.click()}
                  uploadedFiles={uploadedFiles}
                  onRemoveFile={(fileIndex) => setUploadedFiles((prev) => prev.filter((_, i) => i !== fileIndex))}
                  onShowingFilesChange={setCardShowingFiles}
                  isActive={idx === latestInteractiveIndex}
                  t={t}
                />
              )}

              {msg.type === 'ask_sender_account' && msg.data && (
                <AskSenderAccountCard
                  data={msg.data}
                  onSelect={(account) => handleWizardSenderSelect(account, msg.data.channel)}
                  onOther={() => handleWizardSenderOther(msg.data.channel)}
                  onDismiss={handleDismissWizardCard}
                  isActive={idx === latestInteractiveIndex}
                  t={t}
                />
              )}

              {msg.type === 'email_setup_guide' && msg.data && (
                <EmailSetupGuideCard
                  data={msg.data}
                  onSelectAccount={(account) => handleWizardSenderSelect(account, 'email')}
                  onAccountsFound={(accounts) => {
                    setMessages((prev) => [...prev, {
                      role: 'assistant',
                      content: t('aiChatbot.wizardChooseEmailSender') || 'Bạn chọn email sender sẽ dùng cho chiến dịch nhé.',
                      type: 'ask_sender_account',
                      data: { channel: 'email', accounts, allowOther: true, noUsableAccount: false },
                    }]);
                  }}
                  onDismiss={handleDismissWizardCard}
                  isActive={idx === latestInteractiveIndex}
                  t={t}
                />
              )}

              {msg.type === 'zalo_qr_login' && (
                <ZaloQrLoginCard
                  channel={msg.data?.channel || wizardContext.channel || 'zalo'}
                  onConnected={(account, channel) => handleWizardSenderSelect(account, channel, { viaQr: true })}
                  onBackToAccounts={handleWizardZaloBackToAccounts}
                  onDismiss={handleDismissWizardCard}
                  isActive={idx === latestInteractiveIndex}
                  t={t}
                />
              )}

              {msg.type === 'zalo_group_picker' && msg.data && (
                <ZaloGroupPickerCard
                  data={msg.data}
                  onSubmit={handleWizardGroupsSubmit}
                  onDismiss={handleDismissWizardCard}
                  isActive={idx === latestInteractiveIndex}
                  t={t}
                />
              )}

              {msg.type === 'zalo_friend_picker' && msg.data && (
                <ZaloFriendPickerCard
                  data={msg.data}
                  onSubmit={handleWizardFriendsSubmit}
                  onDismiss={handleDismissWizardCard}
                  isActive={idx === latestInteractiveIndex}
                  t={t}
                />
              )}

              {msg.type === 'landing_picker' && msg.data && (
                <LandingLeadsPickerCard
                  data={msg.data}
                  onSubmit={handleWizardLandingSubmit}
                  onDismiss={handleDismissWizardCard}
                  isActive={idx === latestInteractiveIndex}
                  t={t}
                />
              )}

              {msg.type === 'ask_landing_details' && msg.data && (
                <AskLandingDetailsCard
                  data={msg.data}
                  onSubmit={handleLandingDetailsSubmit}
                  t={t}
                />
              )}

              {/* Confirm create - xác nhận trước khi tạo */}
              {msg.type === 'confirm_create' && msg.data && !(isEditingDraft && idx === latestInteractiveIndex) && (
                <ConfirmCreateCard
                  confirmationView={idx === latestInteractiveIndex ? campaignConfirmation?.confirmationView : null}
                  isPreparing={idx === latestInteractiveIndex && campaignConfirmation?.status === 'loading'}
                  prepareError={idx === latestInteractiveIndex && campaignConfirmation?.status === 'error' ? campaignConfirmation.error : null}
                  isActive={idx === latestInteractiveIndex && Boolean(currentScript)}
                  onConfirm={handleConfirmCreate}
                  onConfirmAndRun={handleConfirmCreateAndRun}
                  showCreateAndRun={idx === latestInteractiveIndex && Boolean(campaignConfirmation?.runAfterCreate)}
                  onEdit={() => setIsEditingDraft(true)}
                  onCancel={handleCancelCreate}
                  onRetry={() => prepareAndShowCampaignConfirmation(currentScript, { sessionId: currentSessionIdRef.current, appendMessage: false })}
                  canCreateCampaign={canCreateCampaigns}
                  canRunCampaign={canRunCampaigns}
                  t={t}
                  locale={locale}
                />
              )}

              {/* Campaign Draft Editor - Chỉnh sửa trong chatbot */}
              {msg.type === 'confirm_create' && msg.data && isEditingDraft && idx === latestInteractiveIndex && (
                <CampaignDraftEditor
                  script={currentScript || msg.data}
                  onSave={async (editedScript) => {
                    const nextScript = { ...(currentScript || msg.data), ...editedScript };
                    await prepareAndShowCampaignConfirmation(nextScript, { sessionId: currentSessionIdRef.current, appendMessage: false });
                    setIsEditingDraft(false);
                    toast.success('Đã cập nhật draft!');
                  }}
                  onCancel={() => setIsEditingDraft(false)}
                  t={t}
                />
              )}

              {/* Content plan overview */}
              {msg.type === 'content_plan' && msg.data && (
                <>
                  <ContentPlanCard
                    data={msg.data}
                    workflow={contentPlanWorkflow}
                    approvalMode={isPlanApprovalMode}
                    t={t}
                  />
                  {shouldShowContentPlanActions(idx) && (
                    <div className="mt-3 rounded-xl border border-slate-200 dark:border-dk-border bg-slate-50 dark:bg-dk-raised px-3 py-3">
                      <p className="mb-3 text-xs leading-relaxed text-slate-600 dark:text-dk-text2">
                        {t('aiChatbot.planApprovalHint')}
                      </p>
                      <ContentPlanActionsCard
                        data={{ firstDay: msg.data?.days?.[0]?.day || contentPlanWorkflow?.pendingDay }}
                        workflow={contentPlanWorkflow}
                        approvalMode={isPlanApprovalMode}
                        onApprove={handleApproveContentPlan}
                        onRevise={handleReviseContentPlan}
                        onGenerateAll={handleGenerateAllPlanTemplates}
                        onUseExisting={openTemplatePickerForPendingDay}
                        t={t}
                      />
                    </div>
                  )}
                </>
              )}

              {msg.type === 'suggest_content_plan' && msg.data?.userPrompt && (
                <div className="mt-3 rounded-xl border border-orange-200 dark:border-orange-800 bg-orange-50 dark:bg-orange-950/40 px-3 py-3">
                  <p className="mb-2 text-xs leading-relaxed text-orange-800 dark:text-orange-300">
                    {t('aiChatbot.suggestContentPlanHint')}
                  </p>
                  <button
                    type="button"
                    onClick={() => requestContentPlan(msg.data.userPrompt)}
                    disabled={isTyping}
                    className="rounded-xl bg-orange-500 px-3 py-2 text-xs font-black text-white transition-all hover:bg-orange-600 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {t('aiChatbot.suggestContentPlanButton')}
                  </button>
                </div>
              )}

              {msg.type === 'content_plan_actions' && !shouldShowContentPlanActions(getLastContentPlanMessageIndex()) && (
                <ContentPlanActionsCard
                  data={msg.data}
                  workflow={contentPlanWorkflow}
                  onApprove={handleApproveContentPlan}
                  onRevise={handleReviseContentPlan}
                  onGenerateAll={handleGenerateAllPlanTemplates}
                  onUseExisting={openTemplatePickerForPendingDay}
                  t={t}
                />
              )}

              {msg.type === 'confirm_next_day' && (
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const day = Number(msg.data?.day || contentPlanWorkflow?.pendingDay);
                      if (!day) return;
                      const dayItem = contentPlanWorkflow?.plan?.days?.find((d) => d.day === day);
                      if (dayItem) handleGenerateDayTemplate(dayItem);
                    }}
                    disabled={generatingDay !== null}
                    className="rounded-xl bg-orange-500 px-3 py-2 text-xs font-black text-white transition-all hover:bg-orange-600 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {msg.data?.retry ? `Thử lại Ngày ${msg.data?.day}` : `Tạo template Ngày ${msg.data?.day}`}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const day = Number(msg.data?.day || contentPlanWorkflow?.pendingDay);
                      if (!day) return;
                      const dayItem = contentPlanWorkflow?.plan?.days?.find((d) => d.day === day);
                      if (dayItem) openTemplatePickerForDay(dayItem);
                    }}
                    disabled={generatingDay !== null}
                    className="rounded-xl border border-slate-300 dark:border-dk-border-strong bg-white dark:bg-dk-surface px-3 py-2 text-xs font-black text-slate-700 dark:text-dk-text transition-all hover:border-orange-300 dark:hover:border-orange-700 hover:bg-orange-50 dark:hover:bg-orange-950/60 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {t('aiChatbot.useExistingTemplate') || 'Dùng mẫu có sẵn'}
                  </button>
                </div>
              )}

              {msg.type === 'confirm_plan_campaign' && (
                <div className="mt-3">
                  <button
                    type="button"
                    onClick={createCampaignDraftFromPlan}
                    disabled={Boolean(contentPlanWorkflow?.isCreatingCampaign)}
                    className="rounded-xl bg-emerald-500 px-3 py-2 text-xs font-black text-white transition-all hover:bg-emerald-600 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {contentPlanWorkflow?.isCreatingCampaign ? 'Đang tạo campaign draft...' : 'Tạo chiến dịch draft'}
                  </button>
                </div>
              )}

              {/* Save all plan templates */}
              {msg.type === 'save_all_templates' && (
                <div className="mt-3">
                  <button
                    type="button"
                    onClick={handleSaveAllPlanTemplates}
                    disabled={isSavingAllTemplates || !getUnsavedPlanDrafts().length}
                    className={`rounded-xl px-3 py-2 text-xs font-black transition-all disabled:cursor-not-allowed ${
                      !isSavingAllTemplates && !getUnsavedPlanDrafts().length
                        ? 'border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                        : 'bg-orange-500 text-white hover:bg-orange-600 disabled:opacity-60'
                    }`}
                  >
                    {isSavingAllTemplates
                      ? (t('aiChatbot.planSavingAllTemplates') || 'Đang lưu tất cả...')
                      : (getUnsavedPlanDrafts().length
                        ? (t('aiChatbot.planSaveAllTemplates') || 'Lưu tất cả template vào thư viện')
                        : (t('aiChatbot.planAllTemplatesSaved') || 'Đã lưu tất cả template'))}
                  </button>
                </div>
              )}

              {/* Template draft */}
              {msg.type === 'template_draft' && msg.data && (
                <TemplateDraftCard
                  draft={msg.data}
                  onSave={(savedTemplate) => handlePlanTemplateSaved(msg.data, savedTemplate)}
                  onEdit={handleEditTemplate}
                  onUseExisting={msg.data?._planTemplate ? openTemplatePickerForDraft : undefined}
                  autoSaveCategory={msg.data?._planTemplate && !msg.data?._fromLibrary ? 'AI Generated' : null}
                  fromLibrary={Boolean(msg.data?._fromLibrary)}
                  externallySaved={Boolean(msg.data?._planSlotKey)
                    && (contentPlanWorkflow?.savedTemplates || []).some((item) => String(item.slotId) === String(msg.data._planSlotKey))}
                  canSave={msg.data?.channel === 'email' ? canSaveEmailTemplates : canSaveZaloTemplates}
                  t={t}
                />
              )}

              {/* Landing page */}
              {msg.type === 'landing_page' && msg.data && (
                <LandingPageCard
                  page={msg.data}
                  messageId={msg.id}
                  messageIndex={idx}
                  canSave={canManageLandingPages}
                  onSaveAndPublish={handleSaveAndPublishLandingPage}
                  onGenerateNew={handleGenerateNewLandingPage}
                  onEditWithAi={handleEditLandingPageWithAi}
                  onRevert={handleRevertLandingPage}
                  isEditing={editingLandingPageIndex === idx}
                />
              )}

              {/* Auto created success */}
              {msg.type === 'auto_created_success' && msg.data && (
                <AutoCreatedSuccessCard
                  result={msg.data}
                  onView={() => navigate(`/app/campaigns/${msg.data.campaignId}`)}
                  t={t}
                />
              )}
            </div>
          </div>
          );
        })}

        {isTyping && (
          <div className="flex justify-start">
            <div className="flex items-center gap-1.5 px-4 py-3 bg-slate-50 dark:bg-dk-raised rounded-2xl">
              <span className="w-1.5 h-1.5 bg-slate-300 dark:bg-dk-border-strong rounded-full animate-bounce" />
              <span className="w-1.5 h-1.5 bg-slate-300 dark:bg-dk-border-strong rounded-full animate-bounce [animation-delay:0.2s]" />
              <span className="w-1.5 h-1.5 bg-slate-300 dark:bg-dk-border-strong rounded-full animate-bounce [animation-delay:0.4s]" />
              {LANDING_STAGES.includes(landingStage) ? (
                <span className="ml-2 text-xs text-slate-500 dark:text-dk-text2" data-testid="landing-stage">{t(`aiChatbot.landingStage_${landingStage}`)}</span>
              ) : null}
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
        </div>
      </div>

      {renderInputSection()}
        </>
      )}

      <input type="file" ref={fileInputRef} onChange={handleFileUpload} multiple className="hidden"
        accept=".pdf,.doc,.docx,.pptx,.png,.jpg,.jpeg,.webp,.xlsx,.xls,.csv" />

      <TemplatePickerModal
        isOpen={Boolean(templatePickerContext)}
        onClose={handleTemplatePickerClose}
        onSelect={handleTemplatePickerSelect}
        channel={templatePickerChannel}
        slotLabel={templatePickerSlotLabel}
        t={t}
      />

      <ConfirmModal
        isOpen={sessionToDelete !== null}
        title={t('aiChatbot.confirmDeleteSessionTitle')}
        message={t('aiChatbot.confirmDeleteSessionMessage')}
        onConfirm={confirmDeleteSession}
        onCancel={() => setSessionToDelete(null)}
        confirmText={t('common.delete')}
        cancelText={t('common.cancel')}
        danger
      />

      <CopilotMemoryModal
        isOpen={memoryModalOpen}
        onClose={() => setMemoryModalOpen(false)}
      />

      {activeCanvasScenario && (
        <ScenarioCanvasDrawer
          scenario={activeCanvasScenario}
          busyAction={copilotBusyAction}
          onClose={() => setActiveCanvasScenario(null)}
          onChange={(updated) => {
            setActiveCanvasScenario(updated);
            setLatestCopilotScenario(updated);
          }}
          onQuickAiTweak={(prompt) => sendChatMessage(prompt)}
          onSchedule={async (scn, isoDateTime) => {
            if (!scn?.script || !isoDateTime || copilotBusyAction) return;
            setCopilotBusyAction(`schedule:${scn.id}`);
            try {
              const dt = new Date(isoDateTime);
              if (Number.isNaN(dt.getTime())) throw new Error('Thời gian hẹn giờ chưa hợp lệ.');
              const created = await aiApi.createCampaignFromDraft(scn.script);
              const createdId = created?.data?.id || created?.data?.campaign?.id;
              if (!createdId) throw new Error('Không tạo được chiến dịch để hẹn giờ.');
              const cronExpression = `${dt.getMinutes()} ${dt.getHours()} ${dt.getDate()} ${dt.getMonth() + 1} *`;
              await aiApi.scheduleCampaignOnce({
                campaignId: createdId,
                scheduleName: `Hẹn gửi: ${scn.campaignName}`,
                cronExpression,
              });
              const hh = String(dt.getHours()).padStart(2, '0');
              const mm = String(dt.getMinutes()).padStart(2, '0');
              const dd = String(dt.getDate()).padStart(2, '0');
              const mo = String(dt.getMonth() + 1).padStart(2, '0');
              toast.success(`Đã hẹn gửi "${scn.campaignName}" lúc ${hh}:${mm} ngày ${dd}/${mo}`);
              setMessages((prev) => [
                ...prev,
                {
                  role: 'assistant',
                  type: 'copilot',
                  content: `⏰ Đã hẹn giờ gửi chuỗi **${scn.campaignName}** vào lúc **${hh}:${mm} ngày ${dd}/${mo}**!`,
                  data: { quickReplies: ['Xem tình hình hôm nay', 'Tạo kịch bản khác'] },
                },
              ]);
              setActiveCanvasScenario(null);
            } catch (e) {
              toast.error(e?.response?.data?.message || e?.message || 'Không thể hẹn giờ gửi lúc này.');
            } finally {
              setCopilotBusyAction(null);
            }
          }}
          onSaveDraft={async (scn) => {
            if (!scn?.script || copilotBusyAction) return;
            setCopilotBusyAction(`save:${scn.id}`);
            try {
              const res = await aiApi.createCampaignFromDraft(scn.script);
              const createdId = res?.data?.id || res?.data?.campaign?.id;
              toast.success(`Đã lưu bản nháp "${scn.campaignName}"`);
              setMessages((prev) => [
                ...prev,
                {
                  role: 'assistant',
                  type: 'copilot',
                  content: `✅ Đã lưu bản nháp **${scn.campaignName}** vào danh sách chiến dịch${createdId ? ` (#${createdId})` : ''}.`,
                  data: { quickReplies: ['Xem tình hình hôm nay', 'Tạo thêm kịch bản khác'] },
                },
              ]);
              setActiveCanvasScenario(null);
            } catch (e) {
              toast.error(e?.response?.data?.message || 'Không thể lưu bản nháp lúc này.');
            } finally {
              setCopilotBusyAction(null);
            }
          }}
          onRunNow={async (scn) => {
            if (!scn?.script || copilotBusyAction) return;
            setCopilotBusyAction(`run:${scn.id}`);
            try {
              const res = await aiApi.createAndRunCampaign(scn.script);
              const createdId = res?.data?.id || res?.data?.campaign?.id;
              toast.success(`Đã kích hoạt "${scn.campaignName}"!`);
              setMessages((prev) => [
                ...prev,
                {
                  role: 'assistant',
                  type: 'copilot',
                  content: `🚀 Đã kích hoạt chuỗi **${scn.campaignName}**! Khi gửi xong mình sẽ báo kết quả cho bạn.`,
                  data: {
                    actionCards: createdId
                      ? [{
                          kind: 'campaign_run_report',
                          title: `Đang chạy: ${scn.campaignName}`,
                          campaignName: scn.campaignName,
                          campaignId: createdId,
                          sentCount: 0,
                          failedCount: 0,
                        }]
                      : [],
                  },
                },
              ]);
              setActiveCanvasScenario(null);
            } catch (e) {
              toast.error(e?.response?.data?.message || 'Không thể chạy chiến dịch lúc này.');
            } finally {
              setCopilotBusyAction(null);
            }
          }}
        />
      )}

    </div>
  );
};

export default AiChatbot;
