import aiCampaignService from '../services/ai/aiCampaign.service.js';
import { runCopilotTurn, buildSmartSessionTitle } from '../services/ai/aiCopilotAgent.service.js';
import aiLandingPageService from '../services/ai/aiLandingPage.service.js';
import aiCampaignDraftService from '../services/ai/aiCampaignDraft.service.js';
import campaignConfirmationService from '../services/ai/campaignConfirmation.service.js';
import businessProfileService from '../services/ai/businessProfile.service.js';
import customChatService from '../services/ai/customChat.service.js';
import chatbotStudioConversationService from '../services/chatbot/chatbotStudioConversation.service.js';
import chatbotRepository from '../repositories/ai/chatbot.repository.js';
import chatAttachmentService from '../services/chatbot/chatAttachment.service.js';
import { chargeAiCredit } from '../middleware/aiCredit.middleware.js';
import { tryHandleHelpChat, HELP_ROUTE_LABELS, answerWithDocs } from '../services/help/helpAssistant.service.js';
import { classifyUnsupportedSendRequest } from '../services/ai/assistantCapabilities.js';
import { searchHelpChunks } from '../services/help/helpCenter.service.js';
import * as helpRepo from '../repositories/help/helpArticle.repository.js';
import campaignController from './campaign.controller.js';
import campaignCrudService from '../services/campaign/campaignCrud.service.js';
import campaignNodeRegistryService from '../services/campaign/campaignNodeRegistry.service.js';
import * as aiSessionRepo from '../repositories/aiSession.repository.js';
import { buildBackfillStamp, diffChangedKeys, isWizardStateInSync, resolveWizardStateSource, toClientWizardState } from '../services/ai/wizardStateSource.service.js';
import { withKeyedLock, wizardSessionLockKey } from '../utils/keyedMutex.util.js';
import { applyAssistantResponseToGates, applyWizardStateAction, normalizeWizardState, isWizardAnswerTurn, isWizardMarkerMessage } from '../services/ai/aiCampaignWizard.service.js';
import auditService, { AUDIT_ACTIONS, AUDIT_ENTITY_TYPES } from '../services/audit.service.js';
import uploadController from './upload.controller.js';
import recipientExtractorService from '../services/ai/recipientExtractor.service.js';
import { MAX_AI_MANUAL_RECIPIENTS } from '../utils/manualRecipients.util.js';
import { applyDirectRecipients as applyDirectRecipientsToScript } from '../utils/directRecipients.util.js';
import {
  resolveLandingBrief,
  buildLandingBriefContext,
  resolveOwnerUserId,
} from '../services/ai/landingBrief.service.js';
import { buildLeadFormDraftFromBrief, applyLeadFormDraftToConfig, normalizePersistedLeadForm } from '../utils/landingLeadFormConfig.util.js';
import {
  normalizeAssistantLocale,
  resolveAssistantLocaleContext,
} from '../utils/assistantLocale.util.js';
import { resolveWorkspaceOwnerId, StorageQuotaExceededError } from '../services/storage/storageQuota.service.js';
import { getWorkspaceAuditContext } from '../utils/auditContext.util.js';
import { getNodeSubtype } from '../utils/nodeSubtype.util.js';
import { fillReadSheetFirstTabNames } from '../services/campaign/readSheetAutoName.service.js';
import { resolveCampaignVia } from '../utils/campaignVia.util.js';
import { ingestLandingAttachments } from '../services/landing/landingAsset.service.js';
import { listUserFilesSinceLastLanding } from '../repositories/aiSession.repository.js';
import landingPageRepository from '../repositories/landingPage.repository.js';
import { getWorkspaceScope } from '../utils/workspaceContext.util.js';
import { generateSystemInstruction as generateChatbotSystemInstruction } from '../services/ai/chatbotInstructionWriter.service.js';
import { writeMessage as writeAiMessage, validateWriteMessageInput } from '../services/ai/aiMessageWriter.service.js';
import {
  AUTO_LAYOUT_FIX_MAX_ROUNDS,
  MAX_AUTO_LAYOUT_FIX_HTML_CHARS,
  normalizeLayoutFindings,
  buildAutoLayoutFixInstruction,
  buildLayoutFindingsContext,
} from '../utils/landingLayoutFindings.util.js';
import { buildAiErrorPayload } from '../utils/aiErrorPayload.util.js';
import { runLandingAiTurn } from '../services/ai/aiLandingTurn.service.js';
import { recordAssistantTurnFailure, recordPlanSlotOutcome, recordAssistantParseFailure } from '../services/ai/assistantTurnFailure.service.js';
import { findLandingAiInputTooLong } from '../utils/landingAiInputLimits.util.js';
import { mergeFormDrafts, realignFormDrafts } from '../utils/landingFormDrafts.util.js';
import { checkUserResourceLimit } from '../utils/userResourceLimit.util.js';
import {
  EXTRA_CONTEXT_TOO_LONG_CODE,
  buildExtraContextTooLongMessage,
  isExtraContextTooLong,
} from '../utils/businessProfileLimits.util.js';

const SUPPORTED_SYSTEM_INSTRUCTION_LANGUAGES = ['vi', 'en'];

// PLAN_VA_TRO_LY_AI_2026-09-28 PR-2 — cùng regex "hình dạng câu hỏi" đo trên production
// (RA_SOAT_TRO_LY_AI_LUONG_2026-09-28.md, SQL (3)). Dùng cho cả mục 2 (lưới an toàn sau não
// chiến dịch) và mục 3 (câu hỏi thật giữa wizard vẫn được não trợ giúp trả lời).
const QUESTION_SHAPE_RE = /làm sao|cách|vì sao|tại sao|ở đâu|thế nào|được không|có .* không|\?/i;

// PLAN_TRO_LY_CHINH_LANDING_TRON_GOI_2026-09-13.md, Việc 1.2 — patchLandingMessage() chỉ nhận
// đúng 3 khoá này trong data, bỏ qua mọi khoá khác client gửi lên.
const LANDING_MESSAGE_PATCH_KEYS = ['landingPageId', 'slug', 'isPublished'];

// Lượt sửa tự động (không trừ credit) đang chạy, khoá `${userId}:${messageId}`. Trần 2 lượt/tin đếm
// ở DB chỉ tăng SAU khi AI trả kết quả → bắn song song N request cùng lúc đều thấy count cũ và đều
// được sửa miễn phí. Backend production chạy đúng 1 replica (CLAUDE.md) nên khoá trong bộ nhớ đủ.
const autoLayoutFixInFlight = new Set();

/**
 * C P3-3 — kiểm hạn mức tài nguyên (cùng `checkUserResourceLimit` mà các cổng TẠO dùng: `campaign.controller.create`,
 * `landingPageAdmin.create`) Ở LƯỢT MỞ LUỒNG của trợ lý, TRƯỚC khi tốn credit / gọi Gemini. Trước đây khách đi hết wizard (nhiều
 * lượt AI) hoặc sinh xong trang landing rồi mới bị 400 `limitReached` ở nút Tạo/Lưu — credit đã tiêu cho đường cụt.
 *
 * Chỉ là kiểm TRƯỚC (không khoá, không atomic): cổng tạo vẫn là chốt thật (`enforceResourceLimitTx`). Vì vậy FAIL-OPEN: lỗi hạ
 * tầng (DB…) thì ghi log và coi như còn suất — không để một lần kiểm hỏng chặn cả trợ lý.
 *
 * @returns {Promise<{allowed: boolean, limit: number|null, currentCount: number, message: string|null}|null>} null = không kiểm được
 */
async function peekResourceLimit({ userId, roleCode, resourceKey }) {
  try {
    return await checkUserResourceLimit({ userId, roleCode, resourceKey });
  } catch (error) {
    console.warn(`[AI] Không kiểm được hạn mức ${resourceKey} ở lượt mở luồng (bỏ qua, cổng tạo vẫn chặn):`, error.message);
    return null;
  }
}

// Chuyển sang utils/aiErrorPayload.util.js (G2.4) để Dashboard / Tóm tắt Hộp thư dùng chung; re-export giữ import cũ.
export { buildAiErrorPayload };

/**
 * Lỗi của lượt sinh / sửa landing → { status, body } (đúng thân + mã HTTP mà catch của hai route vẫn trả trước PR-9). Dùng cho cả
 * lỗi TRƯỚC khi mở luồng (→ JSON 4xx/5xx) lẫn lỗi trong luồng (→ dòng `error` mang cùng status + thân).
 */
function mapLandingAiError(error, logLabel, fallbackMessage) {
  console.error(logLabel, error);
  if (error instanceof StorageQuotaExceededError) {
    return {
      status: error.status || 413,
      body: {
        success: false,
        code: error.code || 'STORAGE_QUOTA_EXCEEDED',
        message: error.message,
        data: error.usage,
      },
    };
  }
  return { status: error.status || 500, body: buildAiErrorPayload(error, fallbackMessage) };
}

function employeeHasPermission(req, permission) {
  const context = req.user?.activeContext;
  return context?.type !== 'employee' || context.permissions?.[permission] === true;
}

export function mergeAndFilterLandingFiles(incomingFiles = [], sessionFiles = []) {
  const combined = [...incomingFiles, ...sessionFiles];
  const seen = new Set();
  const images = [];
  const docs = [];
  const skipped = [];

  for (const f of combined) {
    const key = f?.storageKey || f?.tempId;
    if (!key || seen.has(key)) continue;
    seen.add(key);

    const name = String(f?.originalName || '').toLowerCase();
    const type = String(f?.contentType || '').toLowerCase();
    const isImg = type.startsWith('image/') || /\.(png|jpe?g|webp|gif|heic|heif)$/i.test(name);

    if (isImg) {
      if (images.length < 3) {
        images.push(f);
      } else {
        skipped.push({
          originalName: f?.originalName || f?.name || 'Ảnh',
          reason: 'Mỗi lượt chỉ dùng tối đa 3 ảnh và 3 tài liệu',
        });
      }
    } else {
      if (docs.length < 3) {
        docs.push(f);
      } else {
        skipped.push({
          originalName: f?.originalName || f?.name || 'Tài liệu',
          reason: 'Mỗi lượt chỉ dùng tối đa 3 ảnh và 3 tài liệu',
        });
      }
    }
  }

  return { files: [...images, ...docs], skipped };
}


// Ranh giới vòng đời wizard (PLAN_WIZARD_VONG_DOI_2026-09-07 PR-1/PR-2) — action nào ghi tin
// ranh giới lên server sau khi applyWizardStateAction đổi state (changed:true). Gộp thành
// bảng thay vì hai `if` riêng vì cùng khuôn: content tuỳ chỉnh (cắt 500 ký tự) hoặc mặc định,
// type khớp FLOW_BOUNDARY_TYPES (aiCampaignWizard.service.js) để extractWizardState/
// deriveWizardContext nhận ra và reset gate cho phiên/hội thoại tiếp theo.
const BOUNDARY_MESSAGE_BY_ACTION = {
  mark_campaign_created: {
    type: 'campaign_created',
    defaultContent: '🎉 Chiến dịch đã được tạo.',
    data: (payload) => ({ campaignId: payload?.campaignId ?? null }),
  },
  abandon_campaign_flow: {
    type: 'campaign_abandoned',
    defaultContent: 'Đã dừng.',
    data: () => ({}),
  },
};

async function logWorkspaceMutation(req, action, entityType, entityId, details = {}) {
  const context = getWorkspaceAuditContext(req);
  await auditService.log({
    ...context,
    category: 'workspace',
    action,
    entityType,
    entityId,
    details,
  });
}

/**
 * Ghi wizard_state sau lượt chat: tuần tự theo phiên (cùng khoá với PATCH) và KHÔNG làm hỏng lượt khi lỗi — nhưng log
 * rõ. Lượt ghi hỏng để lại `foldedMessageCount` cũ nên lượt sau tự rơi về replay lịch sử (xem wizardStateSource.service.js).
 */
async function writeWizardStateGuarded(sessionId, userId, sections) {
  try {
    return await withKeyedLock(wizardSessionLockKey(sessionId), () => aiSessionRepo.updateWizardStateSections(sessionId, userId, sections));
  } catch (err) {
    console.error(`[AI][WizardState] Ghi wizard_state thất bại (phiên ${sessionId}, user ${userId}): ${err.message} — lượt sau sẽ rơi về replay lịch sử`);
    return null;
  }
}

class AiController {
  async prepareCampaign(req, res) {
    try {
      const { script, directRecipients } = req.body || {};
      if (!script || !Array.isArray(script.nodes)) {
        return res.status(400).json({ success: false, message: 'Kịch bản chiến dịch không hợp lệ' });
      }

      const preparedScript = await aiCampaignDraftService.prepareScript(script, req.user.id, {
        ownerUserId: resolveOwnerUserId(req.user),
      });
      if (directRecipients) this.applyDirectRecipients(preparedScript, directRecipients);
      else {
        if (preparedScript.wizardDataSource === 'manual' || preparedScript.wizardDataSource === 'zalo_contacts') this.markManualRecipientsRequired(preparedScript);
        // Telegram/WhatsApp nguồn nhập tay mà không có lớp phủ riêng tư: bỏ danh sách do model chép, thẻ báo thiếu người nhận (C P2-9).
        if (this.hasAdapterManualRecipientSource(preparedScript)) this.clearModelCopiedAdapterRecipients(preparedScript);
      }
      const confirmationView = await campaignConfirmationService.buildConfirmationView({
        script: preparedScript,
        userId: req.user.id,
        ownerUserId: resolveOwnerUserId(req.user),
        // Thẻ xác nhận người dùng thấy: kèm ước tính thời gian gửi (cảnh báo, không chặn).
        includeEstimate: true,
      });
      return res.json({ success: true, data: { preparedScript, confirmationView, maxRecipients: MAX_AI_MANUAL_RECIPIENTS } });
    } catch (error) {
      console.error('AI prepare campaign error:', error);
      return res.status(500).json(buildAiErrorPayload(error, 'Không thể chuẩn bị bản xem trước chiến dịch'));
    }
  }

  /**
   * Smart interactive chat.
   *
   * @param {import('express').Request} req
   * @param {import('express').Response} res
   */
  async chat(req, res) {
    // PR-10 (C P2-2): giai đoạn đang chạy + lượt đã được lưu vào phiên chưa — để nhánh lỗi ghi đúng dấu vết (AI_TURN_FAILED) và không lưu lặp tin.
    let stage = 'prepare';
    let turnPersisted = false;
    try {
      const { history, files, sessionId, locale, model, intent, planSlotKey } = req.body;
      // PR-9 (B-4 / B-5): client mới tự gọi route sinh landing → lượt chat chỉ trả ý định `landing_page`, không sinh trang trong request.
      const deferLandingGeneration = req.body?.clientGeneratesLanding === true;
      const sanitizedIntent = (typeof intent === 'string' && intent === 'content_plan_request') ? intent : null;
      // Định danh slot kế hoạch nội dung, dạng "d<ngày>-s<slot>". Chỉ nhận đúng khuôn —
      // giá trị này được lưu xuống ai_chat_messages.data và dùng để dựng lại luồng sau
      // khi tải lại trang, nên không cho client nhét chuỗi tuỳ ý vào.
      const sanitizedPlanSlotKey = (typeof planSlotKey === 'string' && /^d\d+-s\d+$/i.test(planSlotKey.trim()))
        ? planSlotKey.trim().toLowerCase()
        : null;

      if (!history || !history.length) {
        return res.status(400).json({
          success: false,
          message: 'Thiếu lịch sử trò chuyện',
        });
      }

      const uiLocale = normalizeAssistantLocale(locale, 'vi');

      // Load wizard state once before help routing (conversation locale + campaign reuse).
      let persistedWizardState = null;
      let persistedMessageCount = null;
      if (sessionId) {
        try {
          const row = await aiSessionRepo.getSessionWizardState(Number(sessionId), req.user.id);
          persistedWizardState = row?.wizard_state || null;
          persistedMessageCount = Number.isInteger(row?.message_count) ? row.message_count : null;
        } catch (stateErr) {
          console.warn('[AI] Không đọc được wizard state:', stateErr.message);
        }
      }
      const normalizedPersisted = normalizeWizardState(persistedWizardState);
      const wizardSourceMode = resolveWizardStateSource();
      const persistedMeta = normalizedPersisted.meta || {};
      const localeContext = resolveAssistantLocaleContext({
        history,
        uiLocale,
        persistedConversationLocale: persistedMeta.conversationLocale || null,
        // CampaignBrief contentLocale is artifact-scoped — apply inside processSmartChat only.
        briefContentLocale: null,
      });

      // Định tuyến mỏng: hỏi_đáp / ngoài_phạm_vi → help center;
      // làm_giúp / không_rõ → aiCampaign. Không nhét tài liệu vào prompt aiCampaign.
      // Có tệp đính kèm hoặc đang trả lời gate wizard → BỎ QUA help-router:
      // đính tệp / giữa flow là dấu hiệu muốn AI xử lý, không phải hỏi trợ giúp.
      //
      // PROMPT MÁY cũng phải bỏ qua. Hai prompt do frontend tự sinh — xin content_plan
      // (intent=content_plan_request) và xin template từng slot (planSlotKey) — mang theo
      // văn xuôi của kế hoạch làm payload: "Mục tiêu ngày: …", "Tóm tắt slot: …".
      //
      // Bug thật 25/08/2026: help-router nhận nhầm chúng là CÂU HỎI VỀ NĂNG LỰC rồi trả
      // câu kịch bản "Có, mình làm được tạo chiến dịch đa kênh qua Email và Zalo…", nên
      // frontend không nhận được template_draft và báo "Tạo template Ngày N bị lỗi".
      // Cơ chế: classifyCapabilityProbe cần (a) một dấu hiệu hỏi năng lực — mà "có thể"
      // hay cặp "có … không" cách nhau ≤120 ký tự là văn nói thường ngày, và (b) khớp
      // năng lực `campaign`, vốn chỉ cần chữ "email" hoặc "zalo" — mà prompt slot luôn có
      // "(Email)" / "(Zalo)". Vì thế lỗi phụ thuộc lời văn tóm tắt của từng ngày: ngày 1
      // chạy được, ngày 2 chết.
      //
      // Hai định danh này do CHÍNH controller lọc sạch ở trên, không phải chuỗi client
      // nhét tuỳ ý — nên dùng làm điều kiện bỏ qua là an toàn.
      const hasFiles = Array.isArray(files) && files.length > 0;
      const inWizard = isWizardAnswerTurn(history);
      const isMachinePrompt = Boolean(sanitizedPlanSlotKey) || sanitizedIntent === 'content_plan_request';
      const resourceOwnerUserId = resolveOwnerUserId(req.user);

      // PR-2 mục 3 (PLAN_VA_TRO_LY_AI_2026-09-28) — giữa wizard, một câu hỏi THẬT (gõ tự do khi
      // một gate card đang mở, KHÔNG phải marker [wizard] do bấm nút) vẫn được não trợ giúp thử
      // trả lời. tryHandleHelpChat() trả {handled:false, route} cho làm_giúp/không_rõ — nhánh
      // dưới tự rơi xuống processSmartChat như cũ nên gate không bị ép dừng bởi lỗi phân loại.
      // Khi help TRẢ LỜI ĐƯỢC (isHelpHandled), persist đi qua nhánh "Help path: meta-only" nên
      // gates/brief của wizard không đổi.
      const lastHistoryEntry = history[history.length - 1];
      const lastUserContentForRouting = lastHistoryEntry?.role === 'user'
        ? String(lastHistoryEntry.content || '')
        : '';
      const isWizardMarkerTurn = Boolean(lastUserContentForRouting)
        && isWizardMarkerMessage(lastUserContentForRouting);
      // PR-B (LENH_GIAO_TRO_LY_AI_PR4_2026-09-29) Việc 2 — một LỆNH gửi qua kênh lạ gõ giữa wizard
      // ("gửi tin telegram cho khách" khi thẻ chọn kênh còn mở) không có hình dạng câu hỏi
      // (QUESTION_SHAPE_RE không khớp) nhưng vẫn phải được não trợ giúp trả lời thay vì bị wizard
      // ép im — thẻ chọn kênh vẫn mở, người dùng chọn kênh tiếp bình thường.
      const wizardTypedQuestion = inWizard
        && !isWizardMarkerTurn
        && (QUESTION_SHAPE_RE.test(lastUserContentForRouting)
          || Boolean(classifyUnsupportedSendRequest(lastUserContentForRouting)));
      const skipHelpRouter = hasFiles || isMachinePrompt || (inWizard && !wizardTypedQuestion);
      stage = 'help_router';
      const helpResponse = skipHelpRouter
        ? null
        : await tryHandleHelpChat({
          history,
          userId: req.user.id,
          planOwnerUserId: resourceOwnerUserId,
          locale: localeContext.conversationLocale,
        });

      let response;
      let wizardShortCircuit;
      let parseFailed = false;
      // Lưới an toàn RAG thay lời xin lỗi (parseFailed) bằng câu trả lời bám tài liệu do Gemini TẠO RA → lượt đó được trừ.
      let answeredByDocsNet = false;
      let _wizard;
      let publicResponse;

      const isHelpHandled = Boolean(helpResponse && helpResponse.handled !== false && helpResponse.type);
      if (isHelpHandled) {
        publicResponse = helpResponse;
        // C P3-1: câu CỐ ĐỊNH của nhánh help (hỏi năng lực / gửi qua kênh chưa hỗ trợ — `fixedCapabilityReply`, đánh dấu
        // `data.capabilityProbe`) không gọi Gemini để tạo câu trả lời → không trừ credit, như các câu cố định của wizard. Các
        // nhánh help còn lại (trả lời theo tài liệu, tư vấn gói) do AI tạo ra nên vẫn trừ.
        wizardShortCircuit = helpResponse?.data?.capabilityProbe === true;
        _wizard = null;
      } else {
        const helpRoute = helpResponse?.route || null;
        const routeSaysActionRequest = helpRoute === HELP_ROUTE_LABELS?.làm_giúp || helpRoute === 'làm_giúp';
        stage = 'smart_chat';
        response = await aiCampaignService.processSmartChat({
          history,
          files: files || [],
          userId: req.user.id,
          resourceOwnerUserId,
          userRole: req.user.role,
          locale: uiLocale,
          localeContext,
          model,
          persistedWizardState,
          persistedMessageCount,
          wizardStateSource: wizardSourceMode,
          intent: sanitizedIntent,
          planSlotKey: sanitizedPlanSlotKey,
          helpRoute,
          routeSaysActionRequest,
          // PR-3 (LENH_GIAO_TRO_LY_AI_PR3_2026-09-28) Việc 2a — null = chủ/self (không chặn gì);
          // object = nhân viên, thiếu quyền khi permissions[key] !== true (đúng ngữ nghĩa employeeHasPermission `:104-107`).
          employeePermissions: req.user?.activeContext?.type === 'employee'
            ? (req.user.activeContext.permissions || {})
            : null,
          // C P3-3: kiểm suất chiến dịch ở lượt MỞ luồng (service chỉ gọi khi lượt này thật sự là yêu cầu tạo chiến dịch mới).
          campaignSlotCheck: () => peekResourceLimit({
            userId: resourceOwnerUserId,
            roleCode: req.user?.role,
            resourceKey: 'campaigns',
          }),
          deferLandingGeneration,
        });
        ({ wizardShortCircuit, _wizard, parseFailed = false, ...publicResponse } = response || {});
        // Gemini trả JSON hỏng (khách nhận câu xin lỗi soạn sẵn, không trừ credit): không ném lỗi nên không qua nhánh catch — đếm riêng.
        if (parseFailed) recordAssistantParseFailure({ req, ownerUserId: resourceOwnerUserId });
        // C-NO-P1-25-08: lượt xin template của một slot kế hoạch phải ra `template_draft`; không ra thì frontend báo "Tạo template Ngày N bị lỗi" mà
        // phía server không có số đếm nào. Ghi cả lượt đạt (ok) lẫn không đạt (error) để có tỉ lệ.
        if (sanitizedPlanSlotKey) {
          recordPlanSlotOutcome({ req, ownerUserId: resourceOwnerUserId, responseType: publicResponse?.type });
        }
      }

      // PR-2 mục 2 (PLAN_VA_TRO_LY_AI_2026-09-28) — lưới an toàn: processSmartChat (não chiến
      // dịch) không có RAG trong prompt của nó; một câu hỏi thật lọt qua (router phân loại sai
      // thành làm_giúp/không_rõ, hoặc đang giữa wizard) mà nó trả "text" dễ thành kiến thức bên
      // ngoài (RA_SOAT_TRO_LY_AI_LUONG_2026-09-28 mục 2). Thử RAG SAU processSmartChat: có đoạn
      // khớp ≥0.5 → thay bằng câu trả lời bám tài liệu; không có → giữ câu của não chiến dịch
      // nhưng ghi backlog kho bài + đánh dấu groundedBy='none' để SQL đếm được.
      if (
        !isHelpHandled
        && publicResponse?.type === 'text'
        && !inWizard
        && !hasFiles
        // C P3-5: câu server tự soạn (từ chối quyền, "Đã dừng…" — `wizardShortCircuit`) KHÔNG được thay bằng bài hướng dẫn: lưới
        // sẽ gọi embedding + Gemini mà lượt vốn đã được coi là không trừ, và khách mất câu giải thích đúng ngữ cảnh.
        && !wizardShortCircuit
        && !publicResponse?.data?.permissionDenied
        && QUESTION_SHAPE_RE.test(lastUserContentForRouting)
      ) {
        try {
          const { chunks, topSimilarity } = await searchHelpChunks(lastUserContentForRouting, {
            userId: req.user.id,
            locale: localeContext.conversationLocale,
            minSimilarity: 0.5,
          });
          // Review PR-2: searchHelpChunks tự rơi về dự phòng ILIKE (similarity ghi cứng 0.4) khi
          // vector không có đoạn ≥ minSimilarity — nên "có đoạn" KHÔNG đồng nghĩa "khớp ≥ 0.5".
          // Chỉ thay câu của não chiến dịch khi vector thật sự khớp; ILIKE vớt được vài đoạn thì
          // giữ câu cũ (nếu không, mọi câu có từ "email"/"zalo" đều bị đổi thành bài hướng dẫn).
          if (Number(topSimilarity) >= 0.5) {
            publicResponse = await answerWithDocs(
              lastUserContentForRouting,
              req.user.id,
              localeContext.conversationLocale
            );
            answeredByDocsNet = true;
          } else {
            await helpRepo.insertUnanswered({
              question: lastUserContentForRouting,
              userId: req.user.id,
              topSimilarity: chunks.length ? Number(topSimilarity) : null,
              reason: chunks.length ? 'low_similarity' : 'no_chunks',
            });
            publicResponse = {
              ...publicResponse,
              data: { ...(publicResponse.data || {}), groundedBy: 'none' },
            };
          }
        } catch (safetyNetErr) {
          console.warn('[AI] Lưới an toàn RAG (PR-2 mục 2) lỗi, giữ câu trả lời gốc:', safetyNetErr.message);
        }
      }

      // PR-9: lượt này chỉ trả Ý ĐỊNH sinh landing (client sẽ gọi route sinh, route đó mới trừ credit của việc sinh trang).
      const isLandingIntent = publicResponse?.type === 'landing_page' && publicResponse?.data?.needsGeneration === true;

      // Persist session + messages + wizard state (bỏ qua lỗi DB để không block chat)
      let finalSessionId = sessionId || null;
      // wizard_state SAU lượt này (đúng giá trị vừa ghi) cho client — null nếu ghi hỏng / không có phiên.
      let wizardStateForClient = null;
      let sessionTitle = null;
      let savedAssistantMessageId = null;
      try {
        const lastUserMsg = history[history.length - 1];
        const userContent = lastUserMsg?.content ?? '';
        // Tin máy sinh (soạn template theo slot) mang cờ tường minh xuống `data` của tin user: lần sau bộ lọc lịch sử đọc cờ thay vì dò chữ.
        const userMsgMeta = sanitizedPlanSlotKey
          ? { internalPrompt: 'plan_template', planSlotKey: sanitizedPlanSlotKey }
          : null;

        if (!finalSessionId) {
          const title = userContent.slice(0, 80).trim() || 'Cuộc trò chuyện mới';
          const session = await aiSessionRepo.createSession(req.user.id, title);
          finalSessionId = session.id;
          sessionTitle = session.title;
        }

        const rawFiles = Array.isArray(files)
          ? files
            .map((f) => ({
              tempId: f?.tempId,
              originalName: f?.originalName,
              contentType: f?.contentType,
              size: f?.size,
            }))
            .filter((f) => f.tempId)
          : [];

        // Phase 2: promote temp → uploads/<user>/chat/ + catalog row (source=ai_assistant)
        const safeFiles = [];
        for (const f of rawFiles) {
          try {
            const promoted = await chatAttachmentService.promoteAssistantTempFile({
              tempId: f.tempId,
              originalName: f.originalName,
              contentType: f.contentType,
              size: f.size,
              ownerUserId: resolveWorkspaceOwnerId(req.user),
              actorUserId: req.user.id,
            });
            safeFiles.push({
              storage_key: promoted.storage_key,
              originalName: promoted.originalName || f.originalName,
              contentType: promoted.contentType || f.contentType,
              size: promoted.size ?? f.size,
              url: promoted.url,
              type: promoted.type,
              displayName: promoted.displayName || f.originalName,
            });
          } catch (promoteErr) {
            console.warn('[AI] promote attachment failed:', promoteErr.message);
            // Keep temp metadata so chip still shows name after F5 (file may expire ~24h)
            safeFiles.push(f);
          }
        }

        const isLandingWithHtml =
          publicResponse.type === 'landing_page' &&
          typeof publicResponse.data?.html === 'string' &&
          publicResponse.data.html.trim().length > 0;

        // PR-9 (C P2-5 / B-5): ý định sinh landing (chưa có html) — trang sẽ do route sinh tạo và tự lưu tin `landing_page` của nó.
        // Tin ý định lưu như tin CHỮ thường: nếu lưu `type='landing_page'` thì (1) listUserFilesSinceLastLanding coi nó là mốc "landing gần
        // nhất" và bỏ qua tệp khách vừa gửi ở chính lượt này, (2) getLandingPageMessage / sửa tự động nhặt nhầm tin không có html.
        // Tệp của lượt đi kèm ý định (đã promote vào uploads/<chủ>/chat/) để client chuyển thẳng cho route sinh: logo / ảnh / PDF khách vừa
        // gửi tới được trang (B-5) và được coi là tệp CỦA LƯỢT, không phải ảnh tham khảo gom từ phiên.
        if (isLandingIntent) {
          const intentFiles = safeFiles
            .map((f) => (f.storage_key
              ? { storageKey: f.storage_key, originalName: f.originalName, contentType: f.contentType, size: f.size }
              : { tempId: f.tempId, originalName: f.originalName, contentType: f.contentType, size: f.size }))
            .filter((f) => f.storageKey || f.tempId);
          publicResponse = {
            ...publicResponse,
            data: { ...publicResponse.data, ...(intentFiles.length > 0 ? { files: intentFiles } : {}) },
          };
        }
        const responseToPersist = isLandingIntent ? { ...publicResponse, type: 'text', data: null } : publicResponse;

        if (isLandingWithHtml) {
          // Sinh trang qua lượt chat đã trừ credit (dòng 516-518) → cấp ngân sách 2 lượt tự sửa hiển thị miễn phí
          // cho tin này (editLandingHtml coi tin KHÔNG có bộ đếm là hết lượt — xem chú thích ở đó).
          publicResponse.data = {
            ...publicResponse.data,
            autoLayoutFixCount: 0,
          };
          const saved = await aiSessionRepo.saveMessagesReturningIds(
            finalSessionId,
            req.user.id,
            userContent,
            publicResponse,
            safeFiles,
            userMsgMeta
          );
          if (saved?.assistantMessageId) {
            savedAssistantMessageId = saved.assistantMessageId;
          }
          if (saved) turnPersisted = true;
          // Repo trả null khi phiên không thuộc người này (INSERT gác bằng WHERE EXISTS) — trước đây không ai kiểm nên tin mất
          // im lặng mà credit vẫn bị trừ (C P1-7). Phiên của actor thì không thể mất ở đây; nếu vẫn xảy ra (client gửi sessionId
          // của người khác/đã xoá) thì ít nhất log để thấy được.
          if (saved === null) {
            console.warn(`[AI] Không lưu được tin vào phiên ${finalSessionId}: phiên không tồn tại hoặc không thuộc user ${req.user.id}`);
          }
        } else {
          const savedOk = await aiSessionRepo.saveMessages(
            finalSessionId,
            req.user.id,
            userContent,
            responseToPersist,
            safeFiles,
            userMsgMeta
          );
          if (savedOk === false) {
            console.warn(`[AI] Không lưu được tin vào phiên ${finalSessionId}: phiên không tồn tại hoặc không thuộc user ${req.user.id}`);
          } else {
            turnPersisted = true;
          }
        }

        if (safeFiles.length > 0) {
          await chatAttachmentService.promoteChatAttachments(safeFiles).catch((promoteErr) => {
            console.warn('[AI] promoteChatAttachments failed:', promoteErr.message);
          });
        }

        const localeMetaPatch = {
          conversationLocale: localeContext.conversationLocale,
          conversationLocaleSource: localeContext.conversationLocaleSource,
        };

        if (_wizard) {
          // Dead-end: cùng 1 gate bị hỏi lần thứ 3 liên tiếp → log 1 lần cho mỗi streak
          if (_wizard.gateAsked && _wizard.meta.lastGateCount >= 2 && !_wizard.meta.deadEndLoggedAt) {
            _wizard.meta.deadEndLoggedAt = new Date().toISOString();
            auditService.log({
              userId: req.user.id,
              category: 'system',
              action: AUDIT_ACTIONS.WIZARD_DEAD_END,
              entityType: AUDIT_ENTITY_TYPES.AI_SESSION,
              entityId: finalSessionId,
              details: {
                sessionId: finalSessionId,
                gate: _wizard.gateAsked,
                count: _wizard.meta.lastGateCount,
                channel: _wizard.gates?.channel || null,
              },
            });
          }

          // Dấu "đã gấp hết lịch sử tới tin thứ N" (xem wizardStateSource.service.js) — lượt có wizard luôn được dựng từ
          // replay lịch sử đầy đủ (hoặc đường DB đã đủ điều kiện) nên đủ tư cách đánh dấu backfill. Chế độ `history` giữ
          // đúng hành vi cũ: không dấu, không áp tác động của phản hồi.
          const trackFold = wizardSourceMode !== 'history';
          const turnGates = trackFold ? applyAssistantResponseToGates(_wizard.gates, publicResponse) : _wizard.gates;
          wizardStateForClient = await writeWizardStateGuarded(finalSessionId, req.user.id, {
            // Chỉ ghi phần lượt này ĐỔI so với bản đọc đầu lượt, gộp vào bản đang nằm trong DB (PATCH xen giữa không bị đè).
            gatesDelta: diffChangedKeys(normalizedPersisted.gates, turnGates),
            ...(trackFold ? { stampFoldedCount: true } : {}),
            meta: {
              ...(_wizard.meta || {}),
              ...localeMetaPatch,
              ...(trackFold ? buildBackfillStamp(persistedMeta) : {}),
            },
            ...(_wizard.brief ? { brief: _wizard.brief, briefExpected: persistedWizardState?.brief ?? null } : {}),
            ...(_wizard.planChanged
              ? {
                planSnapshot: _wizard.planSnapshot ?? null,
                planSourcePrompt: _wizard.planSourcePrompt ?? '',
                planRequiresApproval: _wizard.planRequiresApproval !== false,
                planReset: Boolean(_wizard.planReset),
              }
              : {}),
          });
        } else {
          // Help path: meta-only — never touch gates/brief/plan.
          // Chỉ ĐẨY dấu tới số tin mới nếu bản đã lưu vốn đã khớp TRƯỚC lượt này (+ tin user và tin trợ lý của lượt help);
          // không bao giờ tự đặt historyBackfilledAt ở đây — lượt help không dựng lại gates nên không được tuyên bố "đã backfill".
          const wasInSync = wizardSourceMode !== 'history'
            && isWizardStateInSync(persistedWizardState, persistedMessageCount).ok;
          wizardStateForClient = await writeWizardStateGuarded(finalSessionId, req.user.id, {
            ...(wasInSync ? { stampFoldedCount: true } : {}),
            meta: {
              ...persistedMeta,
              ...localeMetaPatch,
            },
          });
        }
      } catch (dbErr) {
        console.warn('[AI] Không lưu được session:', dbErr.message);
      }

      // Trừ 1 credit khi AI TẠO RA câu trả lời. Không trừ: câu server soạn sẵn (wizardShortCircuit — gồm câu cố định của nhánh
      // help, C P3-1) và lượt JSON hỏng (parseFailed, C P3-1) — trừ khi lưới RAG đã thay lời xin lỗi bằng câu trả lời thật.
      // PR-9: lượt chỉ trả ý định sinh landing cũng KHÔNG trừ — việc tạo trang do route sinh (`/ai/generate-landing-html`) trừ đúng 1
      // credit khi khách nhận được trang. Trước PR-9 cả lượt (chat + sinh trang cùng request) cũng chỉ tốn 1 credit; trừ ở cả hai
      // nơi sẽ thành 2 credit cho cùng một trang.
      if (!wizardShortCircuit && !isLandingIntent && (!parseFailed || answeredByDocsNet)) {
        stage = 'charge';
        await chargeAiCredit(req);
      }

      return res.json({
        success: true,
        data: {
          ...publicResponse,
          ...(savedAssistantMessageId ? { messageId: savedAssistantMessageId } : {}),
          sessionId: finalSessionId,
          sessionTitle,
          // PR-C1: FE (PR-C2) dùng thay deriveWizardContext; FE cũ bỏ qua trường lạ. Không bump `v`.
          ...(toClientWizardState(wizardStateForClient) ? { wizardState: toClientWizardState(wizardStateForClient) } : {}),
        },
      });
    } catch (error) {
      console.error('AI chat error:', error);
      const errorPayload = buildAiErrorPayload(error, 'Lỗi khi xử lý trò chuyện AI');
      // C P2-2: lượt hỏng để lại dấu vết bền (audit AI_TURN_FAILED + sự kiện) và tin của người dùng + tin lỗi được lưu vào phiên — trước đây
      // chúng mất sạch sau F5. Best-effort, có trần thời gian: không bao giờ làm đổi hay trì hoãn câu trả lời lỗi.
      await recordAssistantTurnFailure({
        req,
        stage,
        error,
        errorMessage: errorPayload.message,
        ownerUserId: resolveOwnerUserId(req.user),
        turnPersisted,
        planSlotKey: req.body?.planSlotKey,
      });
      return res.status(error.status || 500).json(errorPayload);
    }
  }

  // QUY ƯỚC PHIÊN CHAT TRỢ LÝ (G3a.2, C P1-7): phiên + tin nhắn + wizard_state thuộc NGƯỜI THAO TÁC (actor, `req.user.id`),
  // không thuộc chủ workspace — `chat()` ghi bằng `req.user.id`, và `ai_chat_sessions.id_user`/mọi truy vấn của repo
  // đều khoá theo cột đó. Bốn endpoint dưới (list/đọc/PATCH wizard/xoá) từng dùng id CHỦ (`resolveWorkspaceOwnerId`,
  // từ f15fb05f 22/08) nên nhân viên thấy + mở + xoá được 30 phiên chat của chủ, còn phiên của chính họ thì 404 sau
  // F5 và PATCH ranh giới wizard không lưu. Chat riêng tư của từng người; tài nguyên (tệp, mẫu, tài khoản) mới theo chủ.
  async getSessions(req, res) {
    try {
      const userId = req.user.id;
      const sessions = await aiSessionRepo.getUserSessions(userId);
      return res.json({ success: true, data: sessions });
    } catch (error) {
      console.error('Get AI sessions error:', error);
      return res.status(500).json({ success: false, message: 'Lỗi khi lấy danh sách session' });
    }
  }

  async getSessionMessages(req, res) {
    try {
      const userId = req.user.id;
      const result = await aiSessionRepo.getSessionMessages(Number(req.params.id), userId);
      if (result === null) {
        return res.status(404).json({ success: false, message: 'Session không tồn tại' });
      }
      // data giữ nguyên là mảng messages (không breaking); wizardState là field mới bên cạnh
      return res.json({ success: true, data: result.messages, wizardState: result.wizardState });
    } catch (error) {
      console.error('Get session messages error:', error);
      return res.status(500).json({ success: false, message: 'Lỗi khi lấy tin nhắn' });
    }
  }

  /**
   * PATCH /ai/sessions/:id/wizard-state — nút bấm frontend ghi state trực tiếp
   * (approve_plan, record_template_saved, reset_plan, mark_campaign_created, set_sheet_url).
   * Không tính AI credit vì không gọi model.
   */
  async patchWizardState(req, res) {
    const sessionId = Number(req.params.id);
    if (!Number.isFinite(sessionId)) {
      return res.status(400).json({ success: false, message: 'Session id không hợp lệ' });
    }
    // Đọc → áp reducer → ghi là đoạn NGẮN nhưng không nguyên tử; cùng khoá với ghi sau lượt chat để hai bên không đè nhau.
    // Mutex trong tiến trình (một replica) — scale-out thì đổi sang advisory lock.
    return withKeyedLock(wizardSessionLockKey(sessionId), () => this._patchWizardStateLocked(req, res, sessionId));
  }

  async _patchWizardStateLocked(req, res, sessionId) {
    try {
      const { action, payload } = req.body || {};
      const userId = req.user.id;

      const row = await aiSessionRepo.getSessionWizardState(sessionId, userId);
      if (!row) {
        return res.status(404).json({ success: false, message: 'Session không tồn tại' });
      }

      const current = normalizeWizardState(row.wizard_state);
      let result;
      try {
        result = applyWizardStateAction(current, action, payload || {});
      } catch (actionErr) {
        return res.status(actionErr.status || 400).json({ success: false, message: actionErr.message });
      }

      if (!result.changed) {
        // "Nút bấm không có tác dụng" — tín hiệu dead-end phía client
        auditService.log({
          userId: req.user.id,
          category: 'system',
          action: AUDIT_ACTIONS.WIZARD_STATE_NOOP,
          entityType: AUDIT_ENTITY_TYPES.AI_SESSION,
          entityId: sessionId,
          details: { sessionId, action, payloadKeys: Object.keys(payload || {}) },
        });
        return res.json({ success: true, data: { wizardState: current, changed: false } });
      }

      result.state.meta.updatedAt = new Date().toISOString();
      const boundaryMessage = BOUNDARY_MESSAGE_BY_ACTION[action];
      // Bản đã lưu đang khớp số tin → tin ranh giới sắp ghi cũng là một tin đã được gấp vào state (reducer vừa đóng luồng),
      // nên đẩy dấu lên +1. Không khớp thì để nguyên: lượt chat kế sẽ rơi về replay rồi tự ghi lại dấu.
      if (boundaryMessage
        && resolveWizardStateSource() !== 'history'
        && isWizardStateInSync(row.wizard_state, Number.isInteger(row.message_count) ? row.message_count : null).ok) {
        result.state.meta.foldedMessageCount = row.message_count + 1;
      }
      const saved = await aiSessionRepo.writeWizardState(sessionId, userId, result.state);

      // Ranh giới "chiến dịch đã tạo xong / đã bỏ dở" phải SỐNG TRÊN SERVER (không chỉ local)
      // — tải lại trang là ai_chat_messages vẫn còn tin này, ba nơi suy trạng thái đều thấy được.
      if (boundaryMessage) {
        const content = String(payload?.content || '').trim().slice(0, 500) || boundaryMessage.defaultContent;
        await aiSessionRepo.saveAssistantMessage(sessionId, userId, {
          type: boundaryMessage.type,
          content,
          data: boundaryMessage.data(payload),
        });
      }

      return res.json({ success: true, data: { wizardState: saved, changed: true } });
    } catch (error) {
      console.error('Patch wizard state error:', error);
      return res.status(500).json({ success: false, message: 'Lỗi khi cập nhật wizard state' });
    }
  }

  async deleteSession(req, res) {
    try {
      const userId = req.user.id;
      const deleted = await aiSessionRepo.deleteSession(Number(req.params.id), userId);
      if (!deleted) return res.status(404).json({ success: false, message: 'Session không tồn tại' });
      return res.json({ success: true });
    } catch (error) {
      console.error('Delete session error:', error);
      return res.status(500).json({ success: false, message: 'Lỗi khi xóa session' });
    }
  }

  /**
   * POST /ai/landing-from-html — dán nguyên một trang HTML vào phiên chat, KHÔNG qua AI, KHÔNG
   * trừ credit (PLAN_TRO_LY_CHINH_LANDING_TRON_GOI_2026-09-13.md, Việc 1.1).
   *
   * Dùng req.user.id (không phải resolveWorkspaceOwnerId) cho session/message — cùng khuôn
   * generateLandingHtml():1371 (người tạo landing_page message gần nhất trong cùng luồng này),
   * để Việc 1.2 (patchLandingMessage) tìm đúng session vừa tạo ở đây khi người dùng đang ở
   * context nhân viên (resolveWorkspaceOwnerId sẽ trả ID khác req.user.id trong trường hợp đó).
   * Từ G3a.2 (03/10/2026) đây là quy ước CHUNG của mọi endpoint phiên (xem chú thích trên getSessions), không riêng luồng này.
   */
  async landingFromHtml(req, res) {
    try {
      const { sessionId, html, title } = req.body || {};
      const rawHtml = typeof html === 'string' ? html : '';
      if (!rawHtml.includes('<')) {
        return res.status(400).json({ success: false, message: 'Nội dung dán vào chưa phải HTML' });
      }
      if (rawHtml.length > 500000) {
        return res.status(400).json({ success: false, message: 'HTML quá dài (tối đa 500.000 ký tự)' });
      }

      const titleMatch = rawHtml.match(/<title[^>]*>([^<]*)<\/title>/i);
      const nowLabel = new Date().toLocaleTimeString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23', // h23 = 0–23; hour12:false từng render nửa đêm thành "24" (xem scheduler.js)
        timeZone: 'Asia/Ho_Chi_Minh',
      });
      const resolvedTitle = String(title || '').trim()
        || String(titleMatch?.[1] || '').trim()
        || `Landing dán vào lúc ${nowLabel}`;

      let sid = Number(sessionId);
      let sessionTitle = resolvedTitle;
      if (Number.isFinite(sid) && sid > 0) {
        const row = await aiSessionRepo.getSessionWizardState(sid, req.user.id);
        if (!row) {
          return res.status(404).json({ success: false, message: 'Session không tồn tại' });
        }
      } else {
        const session = await aiSessionRepo.createSession(req.user.id, resolvedTitle);
        sid = session.id;
        sessionTitle = session.title;
      }

      // Bẫy 1 của plan: KHÔNG lưu HTML vào tin user — lịch sử phiên được gửi nguyên cho Gemini
      // mỗi lượt chat sau đó, HTML nằm trong tin user sẽ đi kèm mọi câu hỏi kế tiếp.
      const userContent = `[Dán HTML có sẵn: "${resolvedTitle}", ${rawHtml.length} ký tự]`;
      const assistantMsg = {
        content: `Đã nhận trang HTML "${resolvedTitle}". Bạn có thể xem trước, nhờ mình sửa, hoặc lưu và xuất bản ngay tại đây.`,
        type: 'landing_page',
        data: { title: resolvedTitle, html: rawHtml, source: 'pasted' },
      };
      await aiSessionRepo.saveMessages(sid, req.user.id, userContent, assistantMsg);

      return res.json({ success: true, data: { sessionId: sid, sessionTitle, message: assistantMsg } });
    } catch (error) {
      console.error('Landing from HTML error:', error);
      return res.status(500).json({ success: false, message: 'Lỗi khi nhận trang HTML' });
    }
  }

  /**
   * PATCH /ai/sessions/:id/landing-message — cập nhật data của thẻ landing_page trong phiên sau
   * khi đã lưu/xuất bản qua POST /admin/landing-pages, KHÔNG qua AI, KHÔNG trừ credit
   * (PLAN_TRO_LY_CHINH_LANDING_TRON_GOI_2026-09-13.md, Việc 1.2). Whitelist ĐÚNG 3 khoá —
   * updateLandingPageMessage() đã merge bằng jsonb `||` (không ghi đè), không cần sửa gì ở đó.
   */
  async patchLandingMessage(req, res) {
    try {
      const sessionId = Number(req.params.id);
      if (!Number.isFinite(sessionId)) {
        return res.status(400).json({ success: false, message: 'Session id không hợp lệ' });
      }
      const { messageId, data } = req.body || {};
      if (!data || typeof data !== 'object' || Array.isArray(data)) {
        return res.status(400).json({ success: false, message: 'Thiếu data để cập nhật' });
      }

      // Hoàn tác lượt sửa AI: server TỰ hoán html ↔ previousHtml, title ↔ previousTitle. KHÔNG nhận
      // html/title từ client — endpoint này không qua AI nên không được thành cửa nhét HTML lạ.
      if (data.revert === true) {
        const owned = await aiSessionRepo.getSessionWizardState(sessionId, req.user.id);
        if (!owned) {
          return res.status(404).json({ success: false, message: 'Session không tồn tại' });
        }
        const message = await aiSessionRepo.getLandingPageMessage(sessionId, req.user.id, messageId);
        if (!message) {
          return res.status(404).json({ success: false, message: 'Không tìm thấy tin landing_page để hoàn tác' });
        }
        const stored = message.data || {};
        if (typeof stored.previousHtml !== 'string' || !stored.previousHtml.trim()) {
          return res.status(409).json({
            success: false,
            code: 'NOTHING_TO_REVERT',
            message: 'Chưa có bản trước để quay lại',
          });
        }
        const restoredTitle = typeof stored.previousTitle === 'string' && stored.previousTitle.trim()
          ? stored.previousTitle
          : stored.title;
        const swapped = {
          ...(restoredTitle ? { title: restoredTitle } : {}),
          html: stored.previousHtml,
          previousHtml: typeof stored.html === 'string' ? stored.html : '',
          ...(stored.title ? { previousTitle: stored.title } : {}),
        };
        const reverted = await aiSessionRepo.updateLandingPageMessage(sessionId, req.user.id, swapped, message.id);
        if (!reverted) {
          return res.status(404).json({ success: false, message: 'Không tìm thấy tin landing_page để hoàn tác' });
        }
        return res.json({
          success: true,
          data: { title: restoredTitle, html: swapped.html, canRevert: true },
        });
      }

      const patch = {};
      for (const key of LANDING_MESSAGE_PATCH_KEYS) {
        if (Object.prototype.hasOwnProperty.call(data, key)) {
          patch[key] = data[key];
        }
      }
      if (!Object.keys(patch).length) {
        return res.status(400).json({
          success: false,
          message: 'data phải có ít nhất một trong landingPageId/slug/isPublished',
        });
      }

      const row = await aiSessionRepo.getSessionWizardState(sessionId, req.user.id);
      if (!row) {
        return res.status(404).json({ success: false, message: 'Session không tồn tại' });
      }

      const updated = await aiSessionRepo.updateLandingPageMessage(sessionId, req.user.id, patch, messageId);
      if (!updated) {
        return res.status(404).json({ success: false, message: 'Không tìm thấy tin landing_page để cập nhật' });
      }

      return res.json({ success: true, data: patch });
    } catch (error) {
      console.error('Patch landing message error:', error);
      return res.status(500).json({ success: false, message: 'Lỗi khi cập nhật thông tin trang đã lưu' });
    }
  }

  /**
   * Create campaign from AI draft (NO auto-run).
   * User will review and run manually.
   *
   * @param {import('express').Request} req
   * @param {import('express').Response} res
   */
  async createCampaignFromDraft(req, res) {
    const createdTemplates = { emailTemplateIds: [], zaloTemplateIds: [] };
    let campaignCreated = false;
    try {
      const { script, resourceVersions = [], directRecipients } = req.body;

      if (!script || !script.nodes || !script.connections) {
        return res.status(400).json({
          success: false,
          message: 'Script không hợp lệ. Cần có nodes và connections.',
        });
      }

      const preparedScript = await aiCampaignDraftService.prepareScript(script, req.user.id, {
        ownerUserId: resolveOwnerUserId(req.user),
      });
      if (directRecipients) this.applyDirectRecipients(preparedScript, directRecipients);
      else if (preparedScript.wizardDataSource === 'manual' || this.hasAdapterManualRecipientSource(preparedScript)) {
        const error = new Error('Danh sách người nhận trực tiếp đã hết phiên. Vui lòng nhập lại.');
        error.code = 'MANUAL_RECIPIENTS_REQUIRED';
        error.statusCode = 400;
        throw error;
      }
      await campaignConfirmationService.assertResourceVersionsCurrent({
        resourceVersions,
        userId: req.user.id,
        // Mẫu tin thuộc CHỦ workspace — cùng id mà buildConfirmationView dùng khi chụp resourceVersions.
        ownerUserId: resolveOwnerUserId(req.user),
      });
      const normalizedNodes = preparedScript.nodes;
      const normalizedConnections = preparedScript.connections;
      const ownershipPreview = await campaignConfirmationService.buildConfirmationView({
        script: preparedScript,
        userId: req.user.id,
        ownerUserId: resolveOwnerUserId(req.user),
      });
      if (!ownershipPreview.readyToCreate) {
        return res.status(400).json({
          success: false,
          code: 'INVALID_DRAFT_RESOURCES',
          message: 'Kịch bản có tài khoản gửi, mẫu tin hoặc nội dung chưa hợp lệ.',
        });
      }
      // Tự nhận tên tab đầu tiên cho node read_sheet chưa có sheetName (timeout ngắn 8s,
      // lỗi → để trống như cũ, không chặn tạo chiến dịch). Xem readSheetAutoName.service.js.
      await fillReadSheetFirstTabNames(normalizedNodes);
      for (const node of normalizedNodes) {
        const subtype = getNodeSubtype(node);
        const validation = campaignNodeRegistryService.validateNodeConfig(subtype, node.config || {});
        if (!validation.valid) {
          return res.status(400).json({ success: false, code: 'INVALID_NODE_CONFIG', message: validation.errors.join(', ') });
        }
      }

      // Mẫu tin tự tạo từ nội dung nháp thuộc CHỦ workspace (như mẫu tạo ở trang Mẫu tin: emailTemplate/zaloTemplate.controller
      // dùng workspaceOwnerId) — dưới id nhân viên thì mẫu không hiện trong thư viện của chủ và nhân viên không sửa lại được.
      const draftOwnerUserId = resolveOwnerUserId(req.user);
      await aiCampaignDraftService.autoCreateEmailTemplates(normalizedNodes, draftOwnerUserId, createdTemplates);
      await aiCampaignDraftService.autoCreateZaloTemplates(normalizedNodes, draftOwnerUserId, createdTemplates);

      const createReq = {
        ...req,
        // Đánh dấu nguồn để audit CAMPAIGN_CREATED phân biệt được đường AI, Compiler và Builder.
        campaignVia: resolveCampaignVia(preparedScript),
        body: {
          campaignName: preparedScript.campaignName,
          description: preparedScript.description || '',
          campaignType: preparedScript.campaignType || 'mixed',
          nodes: normalizedNodes,
          connections: normalizedConnections,
        },
      };

      const createRes = await new Promise((resolve, reject) => {
        const mockRes = {
          status: (code) => ({
            json: (data) => resolve({ status: code, data }),
          }),
          json: (data) => resolve({ status: 200, data }),
        };
        campaignController.create(createReq, mockRes).catch(reject);
      });

      if (createRes.status >= 400) {
        await aiCampaignDraftService.cleanupAutoCreatedTemplates(createdTemplates, draftOwnerUserId);
        return res.status(createRes.status).json(createRes.data);
      }
      campaignCreated = true;

      return res.json({
        success: true,
        message: 'Đã tạo chiến dịch từ draft AI. Vào Campaign Builder để xem và chạy khi sẵn sàng.',
        campaignId: createRes.data.data?.id,
        campaignName: preparedScript.campaignName,
      });
    } catch (error) {
      if (!campaignCreated) {
        // Dọn theo đúng id đã dùng để tạo mẫu (chủ workspace) — repo xoá có lọc id_user.
        await aiCampaignDraftService.cleanupAutoCreatedTemplates(createdTemplates, resolveOwnerUserId(req.user));
      }
      console.error('AI create from draft error:', error);
      return res.status(error.statusCode || 500).json({
        success: false,
        ...(error.code ? { code: error.code } : {}),
        message: error.message || 'Lỗi khi tạo chiến dịch từ draft AI',
      });
    }
  }

  applyDirectRecipients(script, directRecipients) {
    // Thân hàm đã tách sang utils/directRecipients.util.js (dùng chung với trình tạo chiến dịch từng bước).
    applyDirectRecipientsToScript(script, directRecipients);
  }

  /**
   * Rà soát C P2-9 — kịch bản Telegram/WhatsApp có node nguồn NHẬP TAY (`recipientSource: 'manual'`). Danh sách chat id / SĐT trong node là do MODEL
   * chép từ câu người dùng (trái nguyên tắc M2: danh sách người nhận đi qua lớp phủ `directRecipients` riêng tư, không qua model). Model chép sai một
   * chữ số là tin tới một người lạ. Không có lớp phủ → xoá danh sách model chép và đòi nhập lại (thẻ xác nhận báo `manual_recipients_required`).
   */
  hasAdapterManualRecipientSource(script) {
    return (script?.nodes || []).some((node) => {
      const subtype = getNodeSubtype(node);
      return (subtype === 'send_telegram' || subtype === 'send_whatsapp')
        && (node.config || {}).recipientSource === 'manual';
    });
  }

  clearModelCopiedAdapterRecipients(script) {
    for (const node of script?.nodes || []) {
      const subtype = getNodeSubtype(node);
      if (subtype !== 'send_telegram' && subtype !== 'send_whatsapp') continue;
      const config = node.config || (node.config = {});
      if (config.recipientSource === 'manual') config.recipientKeys = [];
    }
  }

  markManualRecipientsRequired(script) {
    for (const node of script.nodes || []) {
      const subtype = getNodeSubtype(node);
      const config = node.config || (node.config = {});
      if (subtype === 'send_email') {
        config.recipientSource = 'manual';
        if (!Array.isArray(config.recipientEmails) || config.recipientEmails.length === 0) {
          config.recipientEmails = [];
        }
      } else if (subtype === 'send_zalo_personal') {
        config.zaloRecipientSource = 'manual';
        if (!Array.isArray(config.zaloRecipientPhones) || config.zaloRecipientPhones.length === 0) {
          config.zaloRecipientPhones = [];
        }
      }
    }
  }

  /**
   * POST /ai/create-and-run-campaign — Tạo VÀ CHẠY campaign tự động.
   * Không cần xác nhận từ user.
   *
   * @param {import('express').Request} req
   * @param {import('express').Response} res
   */
  async createAndRunCampaign(req, res) {
    const createdTemplates = { emailTemplateIds: [], zaloTemplateIds: [] };
    let campaignCreated = false;
    try {
      // Defense in depth because this controller is also called by tests/internal code.
      if (!employeeHasPermission(req, 'campaigns_create') || !employeeHasPermission(req, 'campaigns_run')) {
        return res.status(403).json({
          success: false,
          message: 'Bạn cần quyền tạo và chạy chiến dịch để thực hiện thao tác này',
          code: 'PERMISSION_DENIED',
        });
      }

      const { script, directRecipients } = req.body;

      if (!script || !Array.isArray(script.nodes) || script.nodes.length === 0 || !script.connections) {
        return res.status(400).json({
          success: false,
          code: 'EMPTY_CAMPAIGN_SCRIPT',
          message: 'Kịch bản không có node nào.',
        });
      }

      // M2 defense: manual recipients require private overlay — never silent auto-run with model-copied PII.
      const looksManual = script.wizardDataSource === 'manual'
        || script.wizardDataSource === 'zalo_contacts'
        || (script.nodes || []).some((node) => {
          const config = node?.config || {};
          return config.recipientSource === 'manual' || config.zaloRecipientSource === 'manual';
        });
      if (looksManual) {
        if (!directRecipients) {
          return res.status(400).json({
            success: false,
            code: 'MANUAL_RECIPIENTS_REQUIRED',
            message: 'Chiến dịch nhập người nhận trực tiếp cần xác nhận và danh sách người nhận. Vui lòng dùng bước xem trước.',
          });
        }
        this.applyDirectRecipients(script, directRecipients);
      }

      // Normalize AI nodes trước khi tạo campaign
      const normalizedNodes = aiCampaignDraftService.normalizeNodes(script.nodes);

      // Auto-fill fromEmailId / zaloAccountId với tài khoản mặc định của CHỦ workspace (nhân viên dùng chung tài khoản của
      // chủ — thẻ xác nhận ngay dưới tra tài khoản theo chủ, nên mặc định cũng phải lấy theo chủ cho khớp).
      const draftOwnerUserId = resolveOwnerUserId(req.user);
      await aiCampaignDraftService.autoFillEmailChannels(normalizedNodes, draftOwnerUserId);
      // PLAN_GIAO_TAI_KHOAN_ZALO_CHO_NHAN_VIEN PR-G3: nhân viên chỉ được điền tài khoản Zalo mặc định trong danh sách được giao.
      await aiCampaignDraftService.autoFillZaloAccounts(normalizedNodes, draftOwnerUserId, { actorUserId: req.user.id });

      // Sender/template ownership and inline content are read-only checks.
      // Run them before materializing any persistent template rows.
      const ownershipPreview = await campaignConfirmationService.buildConfirmationView({
        script: { ...script, nodes: normalizedNodes },
        userId: req.user.id,
        ownerUserId: resolveOwnerUserId(req.user),
      });
      if (!ownershipPreview.readyToCreate) {
        return res.status(400).json({
          success: false,
          code: 'INVALID_DRAFT_RESOURCES',
          message: 'Kịch bản có tài khoản gửi, mẫu tin hoặc nội dung chưa hợp lệ.',
        });
      }

      // Validate node config sau autofill và trước khi tạo campaign
      for (const node of normalizedNodes) {
        const subtype = getNodeSubtype(node);
        const validation = campaignNodeRegistryService.validateNodeConfig(subtype, node.config || {});
        if (!validation.valid) {
          return res.status(400).json({
            success: false,
            code: 'INVALID_NODE_CONFIG',
            message: validation.errors.join(', '),
          });
        }
      }

      await aiCampaignDraftService.autoCreateEmailTemplates(normalizedNodes, draftOwnerUserId, createdTemplates);
      await aiCampaignDraftService.autoCreateZaloTemplates(normalizedNodes, draftOwnerUserId, createdTemplates);

      // Bước 1: Tạo campaign
      const createReq = {
        ...req,
        // Đánh dấu nguồn để audit CAMPAIGN_CREATED phân biệt được đường AI, Compiler và Builder.
        campaignVia: resolveCampaignVia(script),
        body: {
          campaignName: script.campaignName,
          description: script.description || '',
          campaignType: script.campaignType || 'mixed',
          nodes: normalizedNodes,
          connections: script.connections,
        },
      };

      const createRes = await new Promise((resolve, reject) => {
        const mockRes = {
          status: (code) => ({
            json: (data) => resolve({ status: code, data }),
          }),
          json: (data) => resolve({ status: 200, data }),
        };
        campaignController.create(createReq, mockRes).catch(reject);
      });

      if (createRes.status >= 400) {
        await aiCampaignDraftService.cleanupAutoCreatedTemplates(createdTemplates, draftOwnerUserId);
        return res.status(createRes.status).json(createRes.data);
      }

      // The campaign owns these template IDs from this point onward. Publish
      // or run failures must preserve them for the draft campaign.
      campaignCreated = true;

      const campaignId = createRes.data.data?.id;
      if (!campaignId) {
        return res.status(500).json({
          success: false,
          message: 'Không lấy được ID chiến dịch sau khi tạo',
        });
      }

      // Bước 2: Kích hoạt campaign (set status = active)
      let publishedCampaign;
      try {
        publishedCampaign = await campaignCrudService.publishCampaign({
          authUser: req.user,
          campaignId,
        });
      } catch (publishError) {
        return res.status(publishError.statusCode || 500).json({
          success: false,
          code: publishError.code || 'CAMPAIGN_PUBLISH_FAILED',
          message: publishError.message || 'Không thể kích hoạt chiến dịch vừa tạo.',
          data: {
            campaignId,
            campaignName: script.campaignName,
            status: 'draft',
          },
        });
      }
      if (!publishedCampaign) {
        return res.status(409).json({
          success: false,
          code: 'CAMPAIGN_PUBLISH_FAILED',
          message: 'Không thể kích hoạt chiến dịch vừa tạo.',
          data: {
            campaignId,
            campaignName: script.campaignName,
            status: 'draft',
          },
        });
      }

      // Bước 3: Tạo run và thực thi
      const runReq = {
        ...req,
        campaignVia: resolveCampaignVia({}),
        params: { id: campaignId },
        body: {
          runName: `AI Auto Run - ${new Date().toLocaleString('vi-VN')}`,
          source: 'campaign_run',
        },
      };

      const runRes = await new Promise((resolve, reject) => {
        const mockRes = {
          status: (code) => ({
            json: (data) => resolve({ status: code, data }),
          }),
          json: (data) => resolve({ status: 200, data }),
        };
        campaignController.run(runReq, mockRes).catch(reject);
      });

      if (runRes.status >= 400) {
        return res.status(runRes.status).json({
          ...(runRes.data || {}),
          data: {
            ...(runRes.data?.data || {}),
            campaignId,
            campaignName: script.campaignName,
            status: 'active',
          },
        });
      }

      return res.json({
        success: true,
        message: `Đã tạo và kích hoạt chiến dịch "${script.campaignName}" thành công!`,
        data: {
          campaignId,
          campaignName: script.campaignName,
          runId: runRes.data?.data?.runId || null,
          runName: runRes.data?.data?.runName || null,
          status: 'running',
        },
      });
    } catch (error) {
      if (!campaignCreated) {
        await aiCampaignDraftService.cleanupAutoCreatedTemplates(createdTemplates, resolveOwnerUserId(req.user));
      }
      console.error('AI create and run campaign error:', error);
      return res.status(500).json({
        success: false,
        message: error.message || 'Lỗi khi tạo và chạy chiến dịch AI',
      });
    }
  }

  /**
   * GET /ai/business-profile — Lấy hồ sơ doanh nghiệp của user hiện tại.
   */
  async getBusinessProfile(req, res) {
    try {
      const profile = await businessProfileService.getProfile(req.user.id);
      return res.json({ success: true, data: profile });
    } catch (error) {
      console.error('Get business profile error:', error);
      return res.status(error.status || 500).json({ success: false, message: error.message });
    }
  }

  /**
   * POST /ai/generate-landing-html — Sinh HTML landing đầy đủ (Tailwind CDN), có context hồ sơ DN.
   */
  async generateLandingHtml(req, res) {
    const mapError = (error) => mapLandingAiError(error, 'AI generate landing HTML error:', 'Lỗi khi sinh landing HTML');
    try {
      const {
        prompt,
        title,
        sessionId,
        userSummary,
        homepagePage,
        locale,
        landingBrief,
        files: incomingFiles = [],
        landingPageId = null,
      } = req.body;
      // PR-9: lượt chat đã lưu tin user (kèm tệp) và trả ý định sinh landing → client gọi route này với skipUserMessage để KHÔNG lưu trùng
      // tin user; chỉ thêm thẻ landing_page. Chỉ nhận đúng boolean true.
      const skipUserMessage = req.body?.skipUserMessage === true;
      if (!String(prompt || '').trim()) {
        return res.status(400).json({
          success: false,
          message: 'Vui lòng nhập mô tả trang landing cho AI',
        });
      }
      // B-2: trần độ dài chữ khách gõ — chặn TRƯỚC khi đọc tệp / gọi Gemini / trừ credit (chưa tốn gì).
      const tooLong = findLandingAiInputTooLong({ prompt, title, userSummary }, locale);
      if (tooLong) {
        return res.status(400).json({
          success: false,
          code: tooLong.code,
          message: tooLong.message,
          limit: tooLong.limit,
          length: tooLong.length,
        });
      }

      const resolvedBrief = await resolveLandingBrief({ landingBrief, user: req.user });
      const ownerUserId = resolvedBrief?.ownerUserId
        ?? (req.user?.activeContext?.type === 'employee'
          ? req.user.activeContext.ownerId
          : req.user.id);
      const landingBriefContext = resolvedBrief
        ? buildLandingBriefContext(resolvedBrief)
        : null;
      const contentLocale = normalizeAssistantLocale(
        resolvedBrief?.normalizedBrief?.contentLocale || locale,
        'vi',
      );

      const enrichedPrompt = this._buildHomepageHtmlPrompt({
        prompt: String(prompt).trim(),
        homepagePage,
        locale: contentLocale,
      });

      // Xác thực landingPageId nếu có truyền lên
      let resolvedLandingPageId = null;
      if (landingPageId) {
        const scope = getWorkspaceScope(req.user);
        const lp = await landingPageRepository.findByIdInScope(landingPageId, scope).catch(() => null);
        if (lp) {
          resolvedLandingPageId = lp.id;
        }
      }

      // C P3-3: hết suất landing → báo NGAY, trước khi đọc tệp / gọi Gemini / trừ credit (trước đây sinh xong, tốn credit rồi mới
      // bị 400 limitReached ở nút Lưu). Sinh lại cho trang ĐÃ CÓ (landingPageId hợp lệ) không chiếm suất mới nên không kiểm. Khuôn
      // trả lời y hệt campaign.controller.create: 400 + limitReached (KHÔNG đặt `code: RESOURCE_LIMIT_EXCEEDED` — FE
      // getAiQuotaErrorMessage coi mã đó là hết token AI).
      if (!resolvedLandingPageId) {
        const landingSlot = await peekResourceLimit({
          userId: ownerUserId,
          roleCode: req.user?.role,
          resourceKey: 'landingPages',
        });
        if (landingSlot && !landingSlot.allowed) {
          return res.status(400).json({
            success: false,
            message: landingSlot.message,
            limitReached: true,
            resource: 'landingPages',
          });
        }
      }

      const sid = sessionId ? Number(sessionId) : null;
      const requestUserId = req.user.id;

      // PR-9 (B-4): phần NẶNG (đọc tệp, Gemini, ghi phiên, trừ credit) chạy dưới dạng phản hồi LUỒNG có nhịp giữ kết nối — xem
      // aiLandingTurn.service.js. Mọi kiểm tra ở TRÊN (thiếu prompt, quá dài, hết suất landing…) đã trả JSON 4xx như cũ.
      return await runLandingAiTurn({
        req,
        res,
        kind: 'generate',
        ownerUserId,
        mapError,
        charge: () => chargeAiCredit(req),
        work: async (turn) => {
          // Gom file từ chat session (nếu có sessionId)
          let sessionFiles = [];
          if (sid) {
            sessionFiles = await listUserFilesSinceLastLanding(sid, requestUserId, ownerUserId).catch(() => []);
          }

          const rawIncoming = Array.isArray(incomingFiles)
            ? incomingFiles.slice(0, 6).map((f) => ({
                tempId: f?.tempId,
                storageKey: f?.storageKey || f?.storage_key,
                originalName: f?.originalName || f?.name || f?.displayName,
                contentType: f?.contentType || f?.mimeType || f?.type,
                size: f?.size,
              })).filter((f) => f.tempId || f.storageKey)
            : [];

          const { files: mergedFiles, skipped: mergeSkipped } = mergeAndFilterLandingFiles(rawIncoming, sessionFiles);
          const { assets, documents, skipped: ingestSkipped } = await ingestLandingAttachments({
            files: mergedFiles,
            ownerUserId,
            actorUserId: requestUserId,
            landingPageId: resolvedLandingPageId,
          });
          const allSkipped = [...(mergeSkipped || []), ...(ingestSkipped || [])];

          // PLAN_FORM_LANDING_AI_GIU_FORM_2026-09-06.md PR-2b + PLAN_LEAD_FORM_TRUONG_THEM_2026-09-08.md
          // PR-2d-3 việc 1: dựng leadFormDraft RỒI áp dụng applyLeadFormDraftToConfig (khoá
          // cf_sugg_NN_text TẤT ĐỊNH) TRƯỚC khi gọi generate() — không phải sau. Review 09/09 tự
          // bắt: PR-2d-1 đã tính leadFormConfig nhưng vẫn tính SAU generate() và chỉ truyền
          // leadFormDraft thô (không có customFields, chỉ có suggestedCustomFieldLabels) vào
          // generate() — nghĩa là buildLeadFormExtraFieldsPromptBlock (PR-2d-3) không bao giờ thấy
          // được customFields/khoá thật, y hệt lỗi PR-2b từng sửa cho occupation/interestArea.
          const leadFormDraft = resolvedBrief
            ? buildLeadFormDraftFromBrief(resolvedBrief.normalizedBrief)
            : null;
          const leadFormConfig = leadFormDraft ? applyLeadFormDraftToConfig(leadFormDraft) : null;

          const data = await aiLandingPageService.generate({
            userId: ownerUserId,
            actorUserId: requestUserId,
            prompt: enrichedPrompt,
            titleHint: title != null ? String(title) : '',
            landingBriefContext,
            contentLocale,
            leadFormConfig,
            assets,
            documents,
            // PR-7a: câu chữ GỐC của người dùng (không kèm câu dặn của hệ thống) — mô tả cho nháp biểu mẫu của từng chỗ trống có loại.
            userRequest: String(prompt).trim(),
            // B-4 / B-20: hạn chót tổng của lượt + huỷ lời gọi Gemini khi người dùng đóng kết nối + báo tiến độ cho luồng.
            signal: turn.signal,
            deadlineAtMs: turn.deadlineAtMs,
            onStage: turn.setStage,
            streamed: turn.streamed,
          });

          if (leadFormDraft) {
            data.leadFormDraft = leadFormDraft;
            data.leadFormConfig = leadFormConfig;
          }

          // Khuôn skippedAttachments là { originalName, reason } (mergeAndFilterLandingFiles,
          // ingestLandingAttachments) — frontend useCanvasConversation.js đọc `originalName`;
          // `kind` là mã máy để frontend lọc, không so chuỗi tiếng Việt.
          if (Array.isArray(data.strippedImageUrls) && data.strippedImageUrls.length > 0) {
            for (const url of data.strippedImageUrls) {
              allSkipped.push({
                originalName: url,
                kind: 'fake_image_url',
                reason: 'AI tự bịa URL ảnh, đã gỡ khỏi trang',
              });
            }
          }

          if (allSkipped.length > 0) {
            data.skippedAttachments = allSkipped;
          }

          return {
            data,
            // Lưu vào session nếu có sessionId (actor, not owner). Chạy SAU khi kiểm còn kết nối và TRƯỚC khi trừ credit.
            persist: async () => {
              if (!(sid && data?.title)) return;
              const userContent = String(userSummary || prompt).trim();
              const assistantMsg = {
                content: `Đã tạo landing page "${data.title}" cho bạn! Bạn có thể xem trước và lưu vào thư viện.`,
                type: 'landing_page',
                data: {
                  title: data.title,
                  html: data.html || '',
                  // Sinh trang đã trừ credit → cấp ngân sách 2 lượt tự sửa hiển thị miễn phí cho tin này
                  // (editLandingHtml coi tin KHÔNG có bộ đếm là hết lượt — xem chú thích ở đó).
                  autoLayoutFixCount: 0,
                  ...(leadFormDraft ? { leadFormDraft, leadFormConfig: data.leadFormConfig } : {}),
                  // PR-7a: nháp biểu mẫu theo chỗ trống (chỉ có khi AI_LANDING_FORM_MODE=form) — tải lại phiên vẫn còn để Lưu dùng.
                  ...(Array.isArray(data.formDrafts) && data.formDrafts.length > 0 ? { formDrafts: data.formDrafts } : {}),
                },
              };
              const saveCard = skipUserMessage
                ? () => aiSessionRepo.saveAssistantMessageReturningId(sid, requestUserId, assistantMsg)
                : () => aiSessionRepo.saveMessagesReturningIds(sid, requestUserId, userContent, assistantMsg);
              const saved = await Promise.resolve()
                .then(saveCard)
                .catch((err) => {
                  console.warn('[AI.generateLandingHtml] Failed to save landing_page message:', err.message);
                  return null;
                });
              // Vòng tự sửa ở frontend cần id tin để server đếm trần lượt theo từng tin. Lưu hỏng thì
              // không có khoá này — không chặn response.
              if (saved?.assistantMessageId) {
                data.messageId = saved.assistantMessageId;
              } else {
                // B-18: lượt này vẫn bị trừ credit (ngay sau bước lưu) mà trang không vào được phiên → báo FE để nói thật với khách.
                data.saved = false;
              }
            },
          };
        },
      });
    } catch (error) {
      // Luồng đã mở rồi thì không còn gửi JSON được nữa (runLandingAiTurn tự bắt lỗi của phần nặng — tới đây chỉ là lỗi bất thường).
      if (res.headersSent) return undefined;
      const mapped = mapError(error);
      return res.status(mapped.status).json(mapped.body);
    }
  }

  /**
   * POST /ai/generate-system-instruction — "AI viết hộ" chỉ dẫn hệ thống cho chatbot.
   * PLAN_AI_VIET_HO_CHI_DAN_CHATBOT_2026-09-13.md, mục 3.3 — soi đầu vào ở đây (400, không phải
   * 500), cùng khuôn generateLandingHtml() ngay dưới (không dùng express-validator ở route, các
   * endpoint /api/ai/* khác trong file này đều validate inline trong controller).
   */
  async generateSystemInstruction(req, res) {
    try {
      const { hint, language = 'vi' } = req.body || {};
      const trimmedHint = String(hint || '').trim();
      if (!trimmedHint) {
        return res.status(400).json({ success: false, message: 'Vui lòng nhập gợi ý cho AI' });
      }
      if (trimmedHint.length > 500) {
        return res.status(400).json({ success: false, message: 'Gợi ý không được quá 500 ký tự' });
      }
      if (!SUPPORTED_SYSTEM_INSTRUCTION_LANGUAGES.includes(language)) {
        return res.status(400).json({ success: false, message: 'language chỉ nhận "vi" hoặc "en"' });
      }

      const data = await generateChatbotSystemInstruction({
        // D-23: chi phí + hồ sơ doanh nghiệp theo CHỦ workspace; người bấm (nhân viên) nằm ở actorUserId trong metadata sổ token.
        userId: resolveWorkspaceOwnerId(req.user),
        actorUserId: req.user.id,
        hint: trimmedHint,
        language,
      });

      await chargeAiCredit(req);

      return res.json({ success: true, data });
    } catch (error) {
      console.error('AI generate system instruction error:', error);
      return res.status(error.status || 500).json(buildAiErrorPayload(error, 'Không thể tạo chỉ dẫn hệ thống'));
    }
  }

  /**
   * POST /ai/write-message — "Viết bằng AI" cho mẫu tin / nội dung chiến dịch (PLAN_AI_VIET_MAU_TIN_2026-10-19.md).
   * Chỉ trừ credit khi AI TRẢ KẾT QUẢ DÙNG ĐƯỢC: từ chối (refused), layout_changed, quá dài, lỗi AI đều KHÔNG gọi chargeAiCredit.
   */
  async writeMessage(req, res) {
    try {
      let input;
      try {
        input = validateWriteMessageInput(req.body);
      } catch (validationError) {
        return res.status(validationError.status || 400).json({ success: false, message: validationError.message, code: validationError.code });
      }
      const data = await writeAiMessage({
        userId: resolveWorkspaceOwnerId(req.user),
        actorUserId: req.user.id,
        input,
      });
      if (data.refused) {
        return res.json({ success: true, data: { refused: true, refusedCategory: data.refusedCategory, message: data.message } });
      }
      await chargeAiCredit(req);
      return res.json({ success: true, data: { refused: false, subject: data.subject, body: data.body, warnings: data.warnings, missingVariables: data.missingVariables } });
    } catch (error) {
      console.error('AI write message error:', error?.code || error?.message);
      return res.status(error.status || 500).json(buildAiErrorPayload(error, 'Không thể viết nội dung bằng AI'));
    }
  }

  /**
   * POST /ai/edit-landing-html — Chỉnh sửa landing page HTML5 hiện tại theo yêu cầu.
   */
  async editLandingHtml(req, res) {
    let autoFixLockKey = null;
    const mapError = (error) => mapLandingAiError(error, 'AI edit landing HTML error:', 'Lỗi khi chỉnh sửa landing page bằng AI');
    try {
      const {
        currentHtml,
        instruction,
        locale = 'vi',
        sessionId = null,
        messageId = null,
        files: incomingFiles = [],
        landingPageId = null,
      } = req.body || {};
      // Lượt sửa TỰ ĐỘNG do bộ đo hiển thị của frontend (plan landing tự kiểm, mục 10.2): không
      // trừ credit (middleware bỏ pre-flight), nên client chỉ được đưa DỮ LIỆU (findings) — lệnh
      // sửa do server viết, `instruction` client gửi bị bỏ qua.
      const isAutoFix = req.body?.autoLayoutFix === true;

      if (!String(currentHtml || '').trim()) {
        return res.status(400).json({
          success: false,
          message: 'Thiếu nội dung HTML hiện tại để chỉnh sửa',
        });
      }

      let layoutFindings = [];
      if (isAutoFix) {
        layoutFindings = normalizeLayoutFindings(req.body.layoutFindings);
        if (!layoutFindings.length) {
          return res.status(400).json({
            success: false,
            code: 'LAYOUT_FINDINGS_REQUIRED',
            message: 'Thiếu dữ liệu đo hiển thị để sửa tự động',
          });
        }
      } else if (!String(instruction || '').trim()) {
        return res.status(400).json({
          success: false,
          message: 'Vui lòng nhập mô tả yêu cầu chỉnh sửa cho AI',
        });
      }
      // B-2: trần độ dài yêu cầu sửa. Lượt tự sửa bỏ qua `instruction` của client (server tự viết lệnh) nên không kiểm.
      if (!isAutoFix) {
        const tooLong = findLandingAiInputTooLong({ instruction }, locale);
        if (tooLong) {
          return res.status(400).json({
            success: false,
            code: tooLong.code,
            message: tooLong.message,
            limit: tooLong.limit,
            length: tooLong.length,
          });
        }
      }

      const sid = Number(sessionId);
      const hasSession = Number.isInteger(sid) && sid > 0;

      // Tin landing_page đang sửa: lấy id chính xác (messageId null → tin mới nhất, cùng luật với
      // updateLandingPageMessage), title trước đó (cho Hoàn tác) và số lượt tự sửa đã dùng.
      let landingMessage = null;
      if (hasSession) {
        try {
          landingMessage = await aiSessionRepo.getLandingPageMessage(sid, req.user.id, messageId);
        } catch (err) {
          if (isAutoFix) throw err; // sửa tự động phải đếm được trần, không đọc được thì không chạy
          console.warn('[AI.editLandingHtml] Failed to read landing_page message:', err.message);
        }
      }

      let autoFixUsed = 0;
      // B-3: HTML mà lượt tự sửa miễn phí đưa cho AI = HTML server ĐANG LƯU của tin, không bao giờ là chuỗi client gửi.
      let autoFixBaseHtml = null;
      if (isAutoFix) {
        if (!hasSession) {
          return res.status(400).json({
            success: false,
            code: 'AUTO_LAYOUT_FIX_SESSION_REQUIRED',
            message: 'Sửa tự động cần phiên chat hợp lệ',
          });
        }
        if (!landingMessage) {
          return res.status(404).json({
            success: false,
            code: 'LANDING_MESSAGE_NOT_FOUND',
            message: 'Không tìm thấy tin landing_page để sửa',
          });
        }
        // Lượt tự sửa miễn phí là NGÂN SÁCH do một hành động ĐÃ TRẢ CREDIT cấp: sinh trang và sửa
        // thường ghi `autoLayoutFixCount: 0`. Tin KHÔNG có bộ đếm = chưa từng được cấp → coi như hết
        // lượt. Review 21/09: bản đầu coi "thiếu" là 0, mà `/ai/landing-from-html` (dán HTML, không
        // tính credit) tạo tin landing_page mới không giới hạn → mỗi lần dán được 2 lượt AI miễn phí,
        // lặp vô hạn. Tin sinh trước bản này cũng thiếu bộ đếm: chờ lượt sửa trả phí đầu tiên.
        const storedCount = landingMessage.data?.autoLayoutFixCount;
        autoFixUsed = Number.isInteger(storedCount) && storedCount >= 0 ? storedCount : AUTO_LAYOUT_FIX_MAX_ROUNDS;
        const lockKey = `${req.user.id}:${landingMessage.id}`;
        if (autoFixUsed >= AUTO_LAYOUT_FIX_MAX_ROUNDS || autoLayoutFixInFlight.has(lockKey)) {
          return res.status(429).json({
            success: false,
            code: 'AUTO_LAYOUT_FIX_LIMIT',
            message: 'Trang này đã dùng hết lượt sửa hiển thị tự động',
          });
        }
        // B-3: lượt này KHÔNG trừ credit nên đầu vào AI phải là thứ khách đã trả tiền để có (trang server lưu), không phải
        // chuỗi client tuỳ ý (trước đây tới 500.000 ký tự, mỗi lượt ~170k token đầu vào). Client vẫn gửi `currentHtml` — chỉ
        // để ĐỐI CHIẾU: số đo (findings) đo trên trang client đang hiện, nên chỉ sửa khi trang server lưu giống hệt; lệch
        // (tin cũ hơn, lưu lượt trước hỏng, tin khác) thì dừng, không đoán.
        const storedHtml = typeof landingMessage.data?.html === 'string' ? landingMessage.data.html.trim() : '';
        if (!storedHtml) {
          return res.status(409).json({
            success: false,
            code: 'AUTO_LAYOUT_FIX_HTML_MISSING',
            message: 'Tin landing_page này chưa có bản HTML đã lưu để sửa tự động',
          });
        }
        if (storedHtml.length > MAX_AUTO_LAYOUT_FIX_HTML_CHARS) {
          return res.status(400).json({
            success: false,
            code: 'AUTO_LAYOUT_FIX_HTML_TOO_LARGE',
            message: `Trang quá dài (${storedHtml.length.toLocaleString('vi-VN')} ký tự, giới hạn ${MAX_AUTO_LAYOUT_FIX_HTML_CHARS.toLocaleString('vi-VN')}) để sửa hiển thị tự động`,
          });
        }
        if (String(currentHtml).trim() !== storedHtml) {
          return res.status(409).json({
            success: false,
            code: 'AUTO_LAYOUT_FIX_HTML_MISMATCH',
            message: 'Trang đang hiển thị khác bản đã lưu trong phiên, không sửa tự động',
          });
        }
        autoFixBaseHtml = storedHtml;
        autoLayoutFixInFlight.add(lockKey);
        autoFixLockKey = lockKey;
      }
      // Đường sửa THƯỜNG cũng nhận `layoutFindings` (frontend đo trước khi gửi khi người dùng than
      // "chữ bị đè" hay gắn ảnh chụp): nối vào lệnh ĐƯA CHO AI để nó biết đúng chỗ. Tin của người dùng
      // và lời xác nhận lưu bên dưới vẫn dùng `instruction` nguyên văn họ gõ — số đo (selector, pixel)
      // không bao giờ vào lịch sử phiên. Lượt này có trừ credit như mọi lượt sửa thường.
      const userInstruction = String(instruction || '').trim();
      const hintContext = isAutoFix ? '' : buildLayoutFindingsContext(req.body?.layoutFindings);
      const effectiveInstruction = isAutoFix
        ? buildAutoLayoutFixInstruction(layoutFindings)
        : (hintContext ? `${userInstruction}\n\n${hintContext}` : userInstruction);

      const ownerUserId = (req.user?.activeContext?.type === 'employee'
        ? req.user.activeContext.ownerId
        : req.user.id);
      const contentLocale = normalizeAssistantLocale(locale, 'vi');

      // Xác thực landingPageId nếu có truyền lên
      let resolvedLandingPageId = null;
      // Câu 3 sếp hỏi 14/09 — đường sửa trang trước đây không biết trang đang có customFields nào
      // đã khai báo (chỉ đường sinh trang mới biết), nên AI thêm ô mới tự đặt tên tuỳ ý, không
      // khớp khai báo → mất dữ liệu âm thầm lúc nhận bài nộp. `lp` (nếu resolve được) đã có sẵn
      // `customConfig`, tận dụng luôn — không query thêm lần nữa.
      let leadFormConfig = null;
      if (landingPageId) {
        const scope = getWorkspaceScope(req.user);
        const lp = await landingPageRepository.findByIdInScope(landingPageId, scope).catch(() => null);
        if (lp) {
          resolvedLandingPageId = lp.id;
          leadFormConfig = normalizePersistedLeadForm(lp.customConfig);
        }
      }

      // PR-9 (B-4): phần NẶNG (đọc tệp, Gemini, ghi phiên, trừ credit) chạy dưới dạng phản hồi LUỒNG có nhịp giữ kết nối — xem
      // aiLandingTurn.service.js. Mọi kiểm tra ở TRÊN (thiếu HTML, quá dài, lượt tự sửa hết trần, 404/409…) đã trả JSON 4xx như cũ.
      // Khoá lượt tự sửa (`autoFixLockKey`) giữ tới khi lượt kết thúc: `await` ở dưới đợi cả phần nặng rồi `finally` mới nhả.
      return await runLandingAiTurn({
        req,
        res,
        kind: 'edit',
        ownerUserId,
        mapError,
        charge: () => chargeAiCredit(req),
        work: async (turn) => {
          // Đường sửa chỉ nhận files tường minh từ request body, không gom từ phiên chat. Lượt tự sửa
          // miễn phí không nhận file nào (không có gì để đính kèm, và không mở đường nạp file miễn phí).
          const rawIncoming = !isAutoFix && Array.isArray(incomingFiles)
            ? incomingFiles.slice(0, 6).map((f) => ({
                tempId: f?.tempId,
                storageKey: f?.storageKey || f?.storage_key,
                originalName: f?.originalName || f?.name || f?.displayName,
                contentType: f?.contentType || f?.mimeType || f?.type,
                size: f?.size,
              })).filter((f) => f.tempId || f.storageKey)
            : [];

          const { files: mergedFiles, skipped: mergeSkipped } = mergeAndFilterLandingFiles(rawIncoming);
          const { assets, documents, skipped: ingestSkipped } = await ingestLandingAttachments({
            files: mergedFiles,
            ownerUserId,
            actorUserId: req.user.id,
            landingPageId: null,
          });
          const allSkipped = [...(mergeSkipped || []), ...(ingestSkipped || [])];

          const data = await aiLandingPageService.editHtml({
            userId: ownerUserId,
            actorUserId: req.user.id,
            currentHtml: isAutoFix ? autoFixBaseHtml : String(currentHtml),
            instruction: effectiveInstruction,
            contentLocale,
            assets,
            documents,
            leadFormConfig,
            // PR-7a: câu gốc của người dùng (không kèm số đo hiển thị) — mô tả cho nháp biểu mẫu của chỗ trống MỚI.
            userRequest: userInstruction,
            autoLayoutFix: isAutoFix,
            layoutFindingsCount: layoutFindings.length,
            // B-4 / B-20: hạn chót tổng của lượt + huỷ lời gọi Gemini khi người dùng đóng kết nối + báo tiến độ cho luồng.
            // `timeBudgetMs` chỉ có ở đường luồng (không còn Cloudflare cắt ở 100 giây); đường JSON cũ để dịch vụ dùng 85 giây.
            signal: turn.signal,
            deadlineAtMs: turn.deadlineAtMs,
            ...(turn.timeBudgetMs ? { timeBudgetMs: turn.timeBudgetMs } : {}),
            onStage: turn.setStage,
            streamed: turn.streamed,
          });

          // Cùng khuôn { originalName, kind, reason } như đường sinh (xem chú thích ở generateLandingHtml).
          if (Array.isArray(data.unusedAssets) && data.unusedAssets.length > 0) {
            for (const ua of data.unusedAssets) {
              allSkipped.push({
                originalName: ua.originalName || ua.url || 'Ảnh',
                kind: 'reference_image',
                reason: 'Không chèn vào trang — coi là ảnh tham khảo',
              });
            }
          }
          if (Array.isArray(data.strippedImageUrls) && data.strippedImageUrls.length > 0) {
            for (const url of data.strippedImageUrls) {
              allSkipped.push({
                originalName: url,
                kind: 'fake_image_url',
                reason: 'AI tự bịa URL ảnh, đã gỡ khỏi trang',
              });
            }
          }

          if (allSkipped.length > 0) {
            data.skippedAttachments = allSkipped;
          }

          return {
            data,
            // Lượt tự sửa của hệ thống không bao giờ trừ credit (chargeAiCredit cũng tự bỏ qua khi req.aiCreditSkipped,
            // nhưng đây là chốt chính).
            free: isAutoFix,
            // Ghi phiên: chạy SAU khi kiểm còn kết nối và TRƯỚC khi trừ credit (đúng thứ tự như đường sinh trang).
            persist: async () => {
              if (!hasSession) return;
              // Một UPDATE (jsonb `||`): html mới + MỘT bản trước để Hoàn tác + bộ đếm lượt tự sửa.
              // Sửa do người dùng (đã trừ credit) đặt lại bộ đếm về 0 — mỗi hành động trả phí được 2 lượt
              // tự sửa miễn phí; không đặt lại thì lượt sinh trang đã ăn hết trần và các lần sửa sau
              // không bao giờ được tự sửa nữa.
              // PR-7a: nháp biểu mẫu của thẻ = nháp cũ (đánh số lại theo HTML mới) + nháp của chỗ trống MỚI lượt này. Chỉ khi cờ bật
              // (`data.formDrafts` là mảng) — cờ tắt thì dữ liệu thẻ không đổi một khoá nào.
              const baseHtmlForDrafts = typeof landingMessage?.data?.html === 'string' && landingMessage.data.html
                ? landingMessage.data.html
                : String(currentHtml);
              const sessionFormDrafts = Array.isArray(data.formDrafts)
                ? mergeFormDrafts(realignFormDrafts(landingMessage?.data?.formDrafts, baseHtmlForDrafts, data.html), data.formDrafts)
                : null;
              const saved = await aiSessionRepo.updateLandingPageMessage(sid, req.user.id, {
                title: data.title,
                html: data.html,
                previousHtml: isAutoFix ? autoFixBaseHtml : String(currentHtml),
                ...(landingMessage?.data?.title ? { previousTitle: String(landingMessage.data.title) } : {}),
                autoLayoutFixCount: isAutoFix ? autoFixUsed + 1 : 0,
                ...(sessionFormDrafts ? { formDrafts: sessionFormDrafts } : {}),
              }, landingMessage?.id ?? messageId).catch((err) => {
                console.warn('[AI.editLandingHtml] Failed to update landing_page message:', err.message);
                return false;
              });
              if (saved) {
                data.canRevert = true;
              } else {
                // B-18: lượt sửa trả phí sắp bị trừ credit (ngay sau bước lưu) nhưng bản mới KHÔNG vào được phiên (lỗi DB, hoặc không
                // còn tin để ghi): tải lại phiên sẽ thấy bản cũ. Response vẫn thành công (khách có kết quả trên màn hình) kèm cờ để FE báo thật.
                data.saved = false;
              }

              if (isAutoFix) {
                // Lệnh do server dựng đầy selector/pixel — KHÔNG được lưu thành tin của người dùng hay
                // lặp lại trong lời xác nhận (tải lại phiên sẽ lộ ra). Chỉ ghi câu tiếng người của AI.
                const ackContent = contentLocale === 'en'
                  ? (data.changeSummary ? `Layout adjusted: ${data.changeSummary}` : 'I adjusted the page layout.')
                  : (data.changeSummary ? `Đã chỉnh hiển thị: ${data.changeSummary}` : 'Đã chỉnh lại hiển thị của trang.');
                await aiSessionRepo.saveAssistantMessage(sid, req.user.id, {
                  content: ackContent,
                  type: 'landing_edit_ack',
                }).catch((err) => console.warn('[AI.editLandingHtml] Failed to save auto-fix ack message:', err.message));
              } else {
                const confirmMsg = contentLocale === 'en'
                  ? `I have updated the landing page "${data.title}" according to your request: "${String(instruction).trim()}".`
                  : `Mình đã cập nhật landing page "${data.title}" theo yêu cầu: "${String(instruction).trim()}".`;

                await aiSessionRepo.saveMessages(sid, req.user.id, String(instruction).trim(), {
                  content: confirmMsg,
                  type: 'landing_edit_ack',
                }).catch((err) => console.warn('[AI.editLandingHtml] Failed to save edit chat messages:', err.message));
              }
            },
          };
        },
      });
    } catch (error) {
      // Luồng đã mở rồi thì không còn gửi JSON được nữa (runLandingAiTurn tự bắt lỗi của phần nặng — tới đây chỉ là lỗi bất thường).
      if (res.headersSent) return undefined;
      const mapped = mapError(error);
      return res.status(mapped.status).json(mapped.body);
    } finally {
      if (autoFixLockKey) autoLayoutFixInFlight.delete(autoFixLockKey);
    }
  }

  /**
   * PUT /ai/business-profile — Lưu + re-embed hồ sơ doanh nghiệp.
   */
  async saveBusinessProfile(req, res) {
    try {
      const { company_name, industry, products, target_audience, tone, brand_color, logo_url, extra_context } = req.body;
      // D-13: "Thông tin bổ sung" đi nguyên văn vào mọi prompt chatbot → chặn khi LƯU MỚI quá dài (dữ liệu cũ không bị đổi).
      if (isExtraContextTooLong(extra_context)) {
        return res.status(400).json({
          success: false,
          code: EXTRA_CONTEXT_TOO_LONG_CODE,
          message: buildExtraContextTooLongMessage(extra_context.length),
        });
      }
      const profile = await businessProfileService.saveProfile(req.user.id, {
        company_name,
        industry,
        products,
        target_audience,
        tone,
        brand_color,
        logo_url,
        extra_context,
      });
      return res.json({ success: true, data: profile, message: 'Đã lưu và cập nhật hồ sơ doanh nghiệp' });
    } catch (error) {
      console.error('Save business profile error:', error);
      return res.status(error.status || 500).json({
        success: false,
        // Chỉ chuyển mã của lỗi do ta ném (repository chốt trần) — không để lộ mã lỗi của pg/Node ra client.
        ...(error.code === EXTRA_CONTEXT_TOO_LONG_CODE ? { code: error.code } : {}),
        message: error.message,
      });
    }
  }

  /**
   * Custom AI Chat - dùng cho widget, Zalo OA, Facebook, Studio chat
   * Uses system_instruction và settings từ chatbot để tùy chỉnh AI
   * Includes RAG context from uploaded documents
   */
  async customChat(req, res) {
    try {
      const { history, chatbot_id, system_instruction, temperature, max_tokens, attachments } = req.body;
      const chatbotId = parseInt(chatbot_id, 10) || 0;
      const userId = resolveWorkspaceOwnerId(req.user);
      const data = await customChatService.chat({
        history,
        chatbotId,
        userId,
        systemInstruction: system_instruction,
        temperature,
        maxTokens: max_tokens,
        attachments: Array.isArray(attachments) ? attachments : [],
        attachmentBind: { chatbotId, uid: userId },
      });

      await chargeAiCredit(req);

      return res.json({
        success: true,
        ...data,
      });
    } catch (error) {
      console.error('[CustomChat] Error:', error);
      return res.status(error.status || 500).json(buildAiErrorPayload(error, 'Lỗi khi xử lý chatbot AI'));
    }
  }

  /**
   * Upload document cho Custom AI Chat - extract text, chunk, embed
   */
  async customChatUpload(req, res) {
    try {
      const chatbotId = parseInt(req.body.chatbot_id, 10) || 0;
      const ownerUserId = resolveWorkspaceOwnerId(req.user);
      const chatbot = await chatbotRepository.findChatbotById(chatbotId, ownerUserId);
      if (!chatbot) {
        return res.status(404).json({ success: false, message: 'Chatbot not found' });
      }
      const data = await customChatService.uploadDocument({
        chatbotId,
        userId: ownerUserId,
        file: req.file,
      });

      await logWorkspaceMutation(
        req,
        AUDIT_ACTIONS.KNOWLEDGE_DOCUMENT_CREATED,
        AUDIT_ENTITY_TYPES.KNOWLEDGE_DOCUMENT,
        null,
        { chatbotId, sourceType: 'file', chunks: data.chunks }
      );

      return res.json({
        success: true,
        ...data,
      });
    } catch (error) {
      console.error('[CustomChatUpload] Error:', error);
      return res.status(error.status || 500).json(buildAiErrorPayload(error));
    }
  }

  /**
   * Get documents for Custom AI Chatbot
   */
  async getCustomChatbotDocuments(req, res) {
    try {
      const chatbotId = parseInt(req.params.chatbotId, 10);
      if (Number.isNaN(chatbotId)) {
        return res.status(400).json({ success: false, message: 'Invalid chatbot ID' });
      }

      // pg trả BIGINT dưới dạng chuỗi → so sánh qua Number, nếu không chủ sở hữu
      // hợp lệ cũng bị 404 ("3" !== 3).
      const ownerUserId = resolveWorkspaceOwnerId(req.user);
      const chatbot = await chatbotRepository.findChatbotById(chatbotId, ownerUserId);
      if (!chatbot) {
        return res.status(404).json({ success: false, message: 'Chatbot not found' });
      }

      const documents = await customChatService.getDocuments(chatbotId, ownerUserId);

      return res.json({
        success: true,
        documents,
      });
    } catch (error) {
      console.error('[CustomChat] Get documents error:', error);
      return res.status(500).json({ success: false, message: error.message });
    }
  }

  /**
   * Get single document by ID
   */
  async getCustomChatbotDocument(req, res) {
    try {
      const chatbotId = parseInt(req.params.chatbotId, 10);
      const docId = parseInt(req.params.docId, 10);
      if (Number.isNaN(chatbotId) || Number.isNaN(docId)) {
        return res.status(400).json({ success: false, message: 'Invalid ID' });
      }

      const ownerUserId = resolveWorkspaceOwnerId(req.user);
      const chatbot = await chatbotRepository.findChatbotById(chatbotId, ownerUserId);
      if (!chatbot) {
        return res.status(404).json({ success: false, message: 'Chatbot not found' });
      }

      const document = await customChatService.getDocumentById(chatbotId, ownerUserId, docId);

      return res.json({
        success: true,
        document,
      });
    } catch (error) {
      console.error('[CustomChat] Get document error:', error);
      return res.status(error.status || 500).json({ success: false, message: error.message });
    }
  }

  async deleteCustomChatbotDocument(req, res) {
    try {
      const chatbotId = parseInt(req.params.chatbotId, 10);
      if (Number.isNaN(chatbotId)) {
        return res.status(400).json({ success: false, message: 'Invalid chatbot ID' });
      }

      // pg trả BIGINT dưới dạng chuỗi → so sánh qua Number, nếu không chủ sở hữu
      // hợp lệ cũng bị 404 ("3" !== 3).
      const ownerUserId = resolveWorkspaceOwnerId(req.user);
      const chatbot = await chatbotRepository.findChatbotById(chatbotId, ownerUserId);
      if (!chatbot) {
        return res.status(404).json({ success: false, message: 'Chatbot not found' });
      }

      const docId = decodeURIComponent(req.params.docId);
      await customChatService.deleteDocument(chatbotId, ownerUserId, docId);
      await logWorkspaceMutation(
        req,
        AUDIT_ACTIONS.KNOWLEDGE_DOCUMENT_DELETED,
        AUDIT_ENTITY_TYPES.KNOWLEDGE_DOCUMENT,
        Number.isSafeInteger(Number(docId)) ? Number(docId) : null,
        { chatbotId }
      );
      return res.json({ success: true, message: 'Document deleted' });
    } catch (error) {
      console.error('[CustomChat] Delete document error:', error);
      return res.status(error.message.includes('not found') ? 404 : 500)
        .json({ success: false, message: error.message });
    }
  }

  /**
   * Add text document for Custom AI Chatbot
   */
  async addCustomChatTextDocument(req, res) {
    try {
      const chatbotId = parseInt(req.params.chatbotId, 10) || 0;
      const { title, content } = req.body;

      if (!content || !content.trim()) {
        return res.status(400).json({ success: false, message: 'Content is required' });
      }

      const ownerUserId = resolveWorkspaceOwnerId(req.user);
      const chatbot = await chatbotRepository.findChatbotById(chatbotId, ownerUserId);
      if (!chatbot) {
        return res.status(404).json({ success: false, message: 'Chatbot not found' });
      }

      const result = await customChatService.addTextDocument({
        chatbotId,
        userId: ownerUserId,
        title: title || 'Text Document',
        content: content.trim(),
      });

      await logWorkspaceMutation(
        req,
        AUDIT_ACTIONS.KNOWLEDGE_DOCUMENT_CREATED,
        AUDIT_ENTITY_TYPES.KNOWLEDGE_DOCUMENT,
        null,
        { chatbotId, sourceType: 'text', chunks: result.chunks }
      );

      return res.json({
        success: true,
        message: `Đã thêm tài liệu với ${result.chunks} đoạn`,
        chunks: result.chunks,
      });
    } catch (error) {
      console.error('[CustomChat] Add text document error:', error);
      return res.status(error.status || 500).json(buildAiErrorPayload(error));
    }
  }

  /**
   * Scrape URL and extract content for Custom AI Chatbot
   */
  async scrapeCustomChatbotUrl(req, res) {
    try {
      const chatbotId = parseInt(req.params.chatbotId, 10) || 0;
      const { url } = req.body;

      if (!url || !url.trim()) {
        return res.status(400).json({ success: false, message: 'URL is required' });
      }

      const ownerUserId = resolveWorkspaceOwnerId(req.user);
      const chatbot = await chatbotRepository.findChatbotById(chatbotId, ownerUserId);
      if (!chatbot) {
        return res.status(404).json({ success: false, message: 'Chatbot not found' });
      }

      const result = await customChatService.scrapeUrl({
        chatbotId,
        userId: ownerUserId,
        url: url.trim(),
      });

      await logWorkspaceMutation(
        req,
        AUDIT_ACTIONS.KNOWLEDGE_DOCUMENT_CREATED,
        AUDIT_ENTITY_TYPES.KNOWLEDGE_DOCUMENT,
        null,
        { chatbotId, sourceType: 'url', chunks: result.chunks, pages: result.pages || 1 }
      );

      return res.json({
        success: true,
        message: `Đã trích xuất: ${result.chunks} đoạn từ ${result.pages || 1} trang`,
        chunks: result.chunks,
        pages: result.pages,
      });
    } catch (error) {
      console.error('[CustomChat] Scrape URL error:', error);
      return res.status(error.status || 500).json(buildAiErrorPayload(error));
    }
  }

  // ── Chatbot Studio Conversations ─────────────────────────────────

  /**
   * Get all conversations for a user
   */
  async getChatbotStudioConversations(req, res) {
    try {
      const { limit = 20, offset = 0, status = 'active', chatbot_id } = req.query;
      const result = await chatbotStudioConversationService.getConversations({
        userId: resolveWorkspaceOwnerId(req.user),
        chatbotId: chatbot_id ? parseInt(chatbot_id, 10) : null,
        limit: parseInt(limit, 10),
        offset: parseInt(offset, 10),
        status,
      });
      return res.json({ success: true, data: result });
    } catch (error) {
      console.error('[ChatbotStudio] Get conversations error:', error);
      return res.status(500).json({ success: false, message: error.message });
    }
  }

  /**
   * Get single conversation
   */
  async getChatbotStudioConversation(req, res) {
    try {
      const conversation = await chatbotStudioConversationService.getConversation({
        userId: resolveWorkspaceOwnerId(req.user),
        conversationId: req.params.id,
      });
      return res.json({ success: true, data: conversation });
    } catch (error) {
      console.error('[ChatbotStudio] Get conversation error:', error);
      return res.status(404).json({ success: false, message: error.message });
    }
  }

  /**
   * Upload a chat attachment for Studio (not Knowledge Base).
   * POST /api/ai/chat-attachment
   */
  async uploadChatAttachment(req, res) {
    try {
      if (!req.file) {
        return res.status(400).json({ success: false, message: 'Không có file được tải lên' });
      }
      const chatbotId = parseInt(req.body?.chatbot_id || req.body?.chatbotId, 10);
      if (!chatbotId) {
        return res.status(400).json({ success: false, message: 'chatbot_id is required' });
      }

      const ownerUserId = resolveWorkspaceOwnerId(req.user);
      const chatbot = await chatbotRepository.findChatbotById(chatbotId, ownerUserId);
      if (!chatbot) {
        return res.status(404).json({ success: false, message: 'Chatbot not found' });
      }

      const stored = await chatAttachmentService.storeChatFile({
        buffer: req.file.buffer,
        originalName: req.file.originalname,
        mimetype: req.file.mimetype,
        ownerUserId,
        actorUserId: req.user.id,
        chatbotId,
        bind: { uid: ownerUserId },
        source: chatAttachmentService.CHAT_ATTACHMENT_SOURCES.STUDIO,
      });

      const { _key, _storageObjectId, ...clientPayload } = stored;
      await logWorkspaceMutation(
        req,
        AUDIT_ACTIONS.MEDIA_UPLOADED,
        AUDIT_ENTITY_TYPES.MEDIA_OBJECT,
        _storageObjectId,
        { source: 'chatbot_studio', chatbotId, size: stored.size, mime: stored.mime }
      );
      return res.status(201).json({ success: true, data: clientPayload });
    } catch (error) {
      console.error('[ChatAttachment] upload error:', error);
      return res.status(error.status || 500).json({
        success: false,
        message: error.message || 'Không thể tải file lên',
      });
    }
  }

  /**
   * Delete chat attachment (when user clicks 'X' before sending)
   * DELETE /api/ai/chat-attachment
   */
  async deleteChatAttachment(req, res) {
    try {
      const ref = req.body?.ref || req.query?.ref || req.params?.ref;
      const chatbotId = parseInt(req.body?.chatbot_id || req.body?.chatbotId || req.query?.chatbot_id || req.query?.chatbotId, 10);
      if (!ref) {
        return res.status(400).json({ success: false, message: 'ref is required' });
      }

      await chatAttachmentService.deleteChatAttachment({
        ref,
        chatbotId,
        bind: { uid: resolveWorkspaceOwnerId(req.user) },
        ownerUserId: resolveWorkspaceOwnerId(req.user),
      });

      await logWorkspaceMutation(
        req,
        AUDIT_ACTIONS.MEDIA_DELETED,
        AUDIT_ENTITY_TYPES.MEDIA_OBJECT,
        null,
        { source: 'chatbot_studio', chatbotId: chatbotId || null }
      );

      return res.json({ success: true, message: 'Đã xóa tệp đính kèm' });
    } catch (error) {
      console.error('[ChatAttachment] delete error:', error);
      return res.status(error.status || 500).json({
        success: false,
        message: error.message || 'Không thể xóa tệp đính kèm',
      });
    }
  }

  /**
   * Get messages for a conversation
   */
  async getChatbotStudioMessages(req, res) {
    try {
      const { limit = 30, beforeId = null } = req.query;
      const page = await chatbotStudioConversationService.getMessages({
        userId: resolveWorkspaceOwnerId(req.user),
        conversationId: req.params.id,
        limit: parseInt(limit, 10),
        beforeId,
      });
      return res.json({
        success: true,
        data: page.items,
        pagination: {
          hasMore: page.hasMore,
          nextBeforeId: page.nextBeforeId,
        },
      });
    } catch (error) {
      console.error('[ChatbotStudio] Get messages error:', error);
      return res.status(error.status || 500).json({ success: false, message: error.message });
    }
  }

  /**
   * Create new conversation
   */
  async createChatbotStudioConversation(req, res) {
    try {
      const { chatbot_id } = req.body;
      if (!chatbot_id) {
        return res.status(400).json({ success: false, message: 'chatbot_id is required' });
      }
      const conversation = await chatbotStudioConversationService.createOrGetConversation({
        userId: resolveWorkspaceOwnerId(req.user),
        chatbotId: chatbot_id,
      });
      return res.status(201).json({ success: true, data: conversation });
    } catch (error) {
      console.error('[ChatbotStudio] Create conversation error:', error);
      return res.status(error.status || 500).json({ success: false, message: error.message });
    }
  }

  /**
   * Add message to conversation
   */
  async addChatbotStudioMessage(req, res) {
    try {
      const { role, content, message_type, ai_model, ai_tokens_used, ai_latency_ms, attachments, metadata } = req.body;
      const message = await chatbotStudioConversationService.addMessage({
        userId: resolveWorkspaceOwnerId(req.user),
        conversationId: req.params.id,
        role,
        content,
        messageType: message_type,
        aiModel: ai_model,
        aiTokensUsed: ai_tokens_used,
        aiLatencyMs: ai_latency_ms,
        attachments,
        metadata,
      });
      return res.status(201).json({ success: true, data: message });
    } catch (error) {
      console.error('[ChatbotStudio] Add message error:', error);
      return res.status(error.status || 500).json({ success: false, message: error.message });
    }
  }

  /**
   * Delete conversation
   */
  async deleteChatbotStudioConversation(req, res) {
    try {
      await chatbotStudioConversationService.deleteConversation({
        userId: resolveWorkspaceOwnerId(req.user),
        conversationId: req.params.id,
      });
      return res.json({ success: true, message: 'Đã xóa cuộc hội thoại' });
    } catch (error) {
      console.error('[ChatbotStudio] Delete conversation error:', error);
      return res.status(404).json({ success: false, message: error.message });
    }
  }

  _buildHomepageHtmlPrompt({ prompt, homepagePage, locale }) {
    const page = String(homepagePage || '').trim().toLowerCase();
    const lang = String(locale || 'vi').trim().toLowerCase() === 'en' ? 'en' : 'vi';

    const pageContext = {
      hero: 'Trang chủ Founder AI (nền tảng marketing automation + AI chatbot cho doanh nghiệp Việt Nam). Cần hero nổi bật, USP, social proof, CTA đăng ký/dùng thử.',
      contact: 'Trang liên hệ Founder AI với form liên hệ, thông tin công ty, kênh hỗ trợ.',
      pricing: 'Trang bảng giá Founder AI với các gói dịch vụ, so sánh tính năng, CTA chọn gói.',
    }[page];

    const parts = [prompt];
    if (pageContext) {
      parts.unshift(`Bối cảnh: ${pageContext}`);
    }
    parts.push(
      lang === 'en'
        ? 'Generate all visible user-facing text in English. Return a complete HTML page (Tailwind CDN) suitable for full-page display.'
        : 'Tạo toàn bộ nội dung hiển thị bằng tiếng Việt. Trả về HTML đầy đủ (Tailwind CDN) để hiển thị full page.',
    );
    return parts.join('\n\n');
  }

  /**
   * Founder AI Copilot — NDJSON streaming + Gemini Native Tool Calling.
   * Bắn từng token (`delta`), tiến trình công cụ (`tool_start`/`tool_done`), và thẻ hành động (`action_card`)
   * trực tiếp về khung chat; xong lưu vào phiên và trả dòng cuối `result`.
   */
  async copilotStream(req, res) {
    const actorUserId = req.user.id;
    const scope = getWorkspaceScope(req.user);
    const ownerUserId = scope?.ownerUserId || actorUserId;
    const isEmployee = req.user?.activeContext?.type === 'employee';
    const permissions = req.user?.activeContext?.permissions || {};

    const {
      history = [],
      files = [],
      sessionId = null,
      latestScenario = null,
      locale: rawLocale = 'vi',
    } = req.body || {};

    const locale = normalizeAssistantLocale(rawLocale);
    const normalizedHistory = Array.isArray(history) ? history : [];
    const normalizedFiles = Array.isArray(files) ? files : [];
    const lastUserMsg = [...normalizedHistory].reverse().find((m) => m?.role === 'user' && String(m?.content || '').trim());
    if (!lastUserMsg && normalizedFiles.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Vui lòng nhập nội dung câu hỏi hoặc đính kèm tệp.',
      });
    }

    // Mở luồng NDJSON ngay để tránh timeout Cloudflare và stream token realtime
    res.status(200);
    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const writeEvent = (payload) => {
      if (res.writableEnded || res.destroyed) return;
      try {
        res.write(`${JSON.stringify(payload)}\n`);
        res.flush?.();
      } catch {
        // client closed
      }
    };

    const abortController = new AbortController();
    req.on('close', () => {
      if (!res.writableEnded) abortController.abort();
    });

    const pingTimer = setInterval(() => {
      writeEvent({ type: 'ping' });
    }, 15000);

    try {
      const copilotResult = await runCopilotTurn({
        history: normalizedHistory,
        files: normalizedFiles,
        ownerUserId,
        actorUserId,
        isEmployee,
        permissions,
        sessionId,
        latestScenario,
        locale,
        onEvent: writeEvent,
        signal: abortController.signal,
      });

      // Lưu tin nhắn vào phiên chat (tạo phiên mới với tiêu đề gọn đẹp nếu chưa có)
      let activeSessionId = sessionId ? Number(sessionId) : null;
      let assistantMessageId = null;
      const smartTitle = buildSmartSessionTitle(lastUserMsg?.content || '', copilotResult.actionCards);
      try {
        if (!activeSessionId) {
          const created = await aiSessionRepo.createSession(actorUserId, smartTitle);
          activeSessionId = Number(created?.id) || null;
        }
        if (activeSessionId) {
          const saved = await aiSessionRepo.saveMessagesReturningIds(
            activeSessionId,
            actorUserId,
            String(lastUserMsg?.content || 'Đã gửi tệp đính kèm'),
            {
              content: copilotResult.text,
              type: 'copilot',
              data: {
                quickReplies: copilotResult.quickReplies,
                actionCards: copilotResult.actionCards,
                toolCalls: copilotResult.toolCalls,
              },
            }
          );
          assistantMessageId = Number(saved?.assistantMessageId) || null;
        }
      } catch (persistErr) {
        console.warn('[AiController] copilotStream saveMessages error:', persistErr?.message || persistErr);
      }

      await chargeAiCredit(req, 'ai_assistant_chat').catch(() => {});

      writeEvent({
        type: 'result',
        success: true,
        data: {
          sessionId: activeSessionId,
          sessionTitle: smartTitle,
          messageId: assistantMessageId,
          type: 'copilot',
          message: copilotResult.text,
          quickReplies: copilotResult.quickReplies,
          actionCards: copilotResult.actionCards,
          toolCalls: copilotResult.toolCalls,
          latestScenario: copilotResult.latestScenario,
          modelUsed: copilotResult.modelUsed,
        },
      });
    } catch (error) {
      if (!abortController.signal.aborted) {
        console.error('[AiController] copilotStream error:', error);
        const errPayload = buildAiErrorPayload(error, 'Trợ lý AI đang bận, bạn thử gửi lại giúp mình nhé.');
        writeEvent({
          type: 'error',
          status: error?.status || 500,
          ...errPayload,
        });
      }
    } finally {
      clearInterval(pingTimer);
      if (!res.writableEnded) res.end();
    }
  }

  async getWorkspaceMemories(req, res) {
    try {
      const scope = getWorkspaceScope(req.user);
      const ownerUserId = scope?.ownerUserId || req.user.id;
      const { rows } = await (await import('../config/database.js')).default.query(
        `SELECT id, category, content, created_at, updated_at
         FROM ai_workspace_memories
         WHERE id_user = $1
         ORDER BY updated_at DESC
         LIMIT 30`,
        [ownerUserId]
      );
      return res.json({ success: true, data: rows });
    } catch (error) {
      console.error('[AiController] getWorkspaceMemories error:', error);
      return res.status(500).json({ success: false, message: 'Không thể tải danh sách ghi nhớ của Trợ lý.' });
    }
  }

  async createWorkspaceMemory(req, res) {
    try {
      const scope = getWorkspaceScope(req.user);
      const ownerUserId = scope?.ownerUserId || req.user.id;
      const content = String(req.body?.content || '').trim().slice(0, 240);
      const rawCat = String(req.body?.category || 'general').trim().toLowerCase();
      const category = ['tone', 'schedule', 'channel', 'general'].includes(rawCat) ? rawCat : 'general';
      if (!content) {
        return res.status(400).json({ success: false, message: 'Vui lòng nhập nội dung cần ghi nhớ.' });
      }
      const { rows } = await (await import('../config/database.js')).default.query(
        `INSERT INTO ai_workspace_memories (id_user, category, content, created_at, updated_at)
         VALUES ($1, $2, $3, NOW(), NOW())
         RETURNING id, category, content, created_at, updated_at`,
        [ownerUserId, category, content]
      );
      return res.json({ success: true, data: rows[0] });
    } catch (error) {
      console.error('[AiController] createWorkspaceMemory error:', error);
      return res.status(500).json({ success: false, message: 'Không thể lưu ghi nhớ mới.' });
    }
  }

  async getCopilotOptions(req, res) {
    try {
      const scope = getWorkspaceScope(req.user);
      const ownerUserId = scope?.ownerUserId || req.user.id;
      const isEmployee = req.user?.activeContext?.type === 'employee';
      const { executeCopilotTool } = await import('../services/ai/aiCopilotTools.service.js');
      const snapshot = await executeCopilotTool('get_workspace_snapshot', {}, {
        ownerUserId,
        actorUserId: req.user.id,
        isEmployee,
        permissions: req.user?.activeContext?.permissions || {},
      });
      return res.json({
        success: true,
        data: {
          channels: snapshot?.result?.channels || {},
          forms: snapshot?.result?.forms || [],
          customers: snapshot?.result?.customers || { total: 0 },
        },
      });
    } catch (error) {
      console.error('[AiController] getCopilotOptions error:', error);
      return res.status(500).json({ success: false, message: 'Không thể tải danh sách kênh và biểu mẫu.' });
    }
  }

  async deleteWorkspaceMemory(req, res) {
    try {
      const scope = getWorkspaceScope(req.user);
      const ownerUserId = scope?.ownerUserId || req.user.id;
      const memoryId = Number(req.params.id);
      if (!Number.isInteger(memoryId) || memoryId <= 0) {
        return res.status(400).json({ success: false, message: 'ID ghi nhớ không hợp lệ.' });
      }
      await (await import('../config/database.js')).default.query(
        `DELETE FROM ai_workspace_memories WHERE id = $1 AND id_user = $2`,
        [memoryId, ownerUserId]
      );
      return res.json({ success: true, message: 'Đã xoá ghi nhớ.' });
    } catch (error) {
      console.error('[AiController] deleteWorkspaceMemory error:', error);
      return res.status(500).json({ success: false, message: 'Không thể xoá ghi nhớ.' });
    }
  }

  /**
   * Trích xuất danh sách người nhận (email/SĐT) từ file bảng tính tải lên (.xlsx, .xls, .csv) hoặc link Google Sheet.
   */
  async extractRecipients(req, res) {
    try {
      const { tempId, originalName, contentType, sheetUrl, sheetName } = req.body || {};
      let result;

      if (sheetUrl) {
        result = await recipientExtractorService.extractRecipientsFromGoogleSheet(sheetUrl, sheetName);
      } else if (tempId) {
        const buffer = await uploadController.readTempFileBuffer(tempId, originalName);
        result = await recipientExtractorService.extractRecipientsFromBuffer(buffer, originalName, contentType);
      } else {
        return res.status(400).json({
          success: false,
          message: 'tempId hoặc sheetUrl là bắt buộc.',
          code: 'INPUT_REQUIRED',
        });
      }

      return res.json({
        success: true,
        data: result,
      });
    } catch (error) {
      console.error('[AiController] extractRecipients error:', error);
      return res.status(error.statusCode || 500).json(
        buildAiErrorPayload(error, 'Không thể trích xuất danh sách người nhận')
      );
    }
  }
}

export default new AiController();
