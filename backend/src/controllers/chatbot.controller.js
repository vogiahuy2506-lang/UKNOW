import db from '../config/database.js';
import knowledgeBaseService from '../services/chatbot/knowledgeBase.service.js';
import subAssistantService from '../services/chatbot/subAssistant.service.js';
import chatbotRepository from '../repositories/ai/chatbot.repository.js';
import chatbotChannelRepository from '../repositories/ai/chatbotChannel.repository.js';
import channelConnectionsRepository from '../repositories/ai/channelConnections.repository.js';
import chatbotZaloAccountRepository from '../repositories/chatbot/chatbotZaloAccount.repository.js';
import chatbotWhatsAppAccountRepository from '../repositories/chatbot/chatbotWhatsAppAccount.repository.js';
import chatbotWhatsAppBaileysRepository from '../repositories/chatbot/chatbotWhatsAppBaileys.repository.js';
import { listSessions as listBaileysSessions, listPersistedSessions as listBaileysPersistedSessions } from '../services/chatbot/whatsappBaileys.service.js';
import chatbotRateLimitService from '../services/chatbot/chatbotRateLimit.service.js';
import zaloOAAdapter from '../services/chatbot/channelAdapters/zaloOA.adapter.js';
import facebookAdapter from '../services/chatbot/channelAdapters/facebook.adapter.js';
import telegramPersonalService from '../services/chatbot/telegramPersonal.service.js';
import telegramGateway from '../services/chatbot/telegramGateway.client.js';
import {
  ensureGateway as ensureTelegramGateway,
  isStubOnly,
  getState,
} from '../services/chatbot/inProcChannelGateway/index.js';

const isTelegramStubOnly = () => isStubOnly({ channel: 'telegram' });

/** Mã lỗi 409 khi bật chatbot thứ hai trên một tài khoản Zalo cá nhân (S-12). */
const ZALO_ACCOUNT_BOUND_TO_OTHER_CHATBOT_CODE ='ZALO_ACCOUNT_BOUND_TO_OTHER_CHATBOT';
/** Cùng quy tắc "1 tài khoản = 1 chatbot" cho WhatsApp / Telegram. */
const CHANNEL_ACCOUNT_BOUND_TO_OTHER_CHATBOT_CODE = 'CHANNEL_ACCOUNT_BOUND_TO_OTHER_CHATBOT';

function boundToOtherChatbotResponse(res, channelLabel, holder) {
  return res.status(409).json({
    success: false,
    code: CHANNEL_ACCOUNT_BOUND_TO_OTHER_CHATBOT_CODE,
    message: `Tài khoản ${channelLabel} này đang bật cho chatbot "${holder.name}". Mỗi tài khoản chỉ gắn một chatbot — hãy tắt bên đó trước khi bật ở đây.`,
    chatbotId: holder.id,
    chatbotName: holder.name,
  });
}
import customChatService from '../services/ai/customChat.service.js';
import aiCreditMeter, { VISITOR_CHAT_UNAVAILABLE_MESSAGE } from '../services/ai/aiCreditMeter.service.js';
import zaloInboxService from '../services/chatbot/zaloInbox.service.js';
import inboundReplyDebounceService from '../services/chatbot/inboundReplyDebounce.service.js';
import { resolveAllowedModel } from '../services/ai/aiModelPolicy.service.js';
import sseService from '../services/sse.service.js';
import uploadController from './upload.controller.js';
import chatAttachmentService from '../services/chatbot/chatAttachment.service.js';
import { assertChatbotSlotAvailable, CHATBOT_LIMIT_EXCEEDED_CODE } from '../services/ai/chatbotSlot.service.js';
import unifiedInboxRepository from '../repositories/ai/unifiedInbox.repository.js';
import { normalizeChatbotReplyLimitConfig } from '../utils/chatbotReplyLimit.util.js';
import { normalizeChatbotActiveHours } from '../utils/chatbotActiveHours.util.js';
import chatbotActiveHoursService from '../services/chatbot/chatbotActiveHours.service.js';
import { consumeWidgetUploadBytes } from '../services/storage/widgetUploadCap.service.js';
import { resolveWorkspaceOwnerId } from '../services/storage/storageQuota.service.js';
import { assertChannelEntitled } from '../services/campaign/channelEntitlement.service.js';
import { getWorkspaceContext } from '../utils/workspaceContext.util.js';
import { respondIfChannelNotAssigned } from '../utils/channelAccountHttp.util.js';
import {
  assertChannelAccountAccess,
  getAccessibleChannelAccountRefs,
  isChannelAccountAccessible,
  getAccessibleZaloAccountIds,
  isAssignmentScopedContext,
  isZaloAccountAccessible,
  ZALO_ACCOUNT_NOT_ASSIGNED_CODE,
  ZALO_ACCOUNT_NOT_ASSIGNED_MESSAGE,
} from '../services/user/memberChannelAccess.service.js';
import {
  AUDIT_ACTIONS,
  AUDIT_ENTITY_TYPES,
  logWorkspace,
} from '../services/audit.service.js';
import { getWorkspaceAuditContext } from '../utils/auditContext.util.js';
import { extractContacts } from '../utils/contactDetect.util.js';
import { buildContactAck } from '../utils/contactAck.util.js';
import chatbotContactAlertRepository from '../repositories/chatbot/chatbotContactAlert.repository.js';
import { sanitizePublicChatHistory, validatePublicChatMessage } from '../utils/publicChatInput.util.js';
import {
  PUBLIC_CHAT_LIMITED_CODE,
  buildPublicChatLimitedError,
  buildPublicVisitorSenderKey,
  getPublicChatIpKey,
} from '../utils/publicChatCaps.util.js';
import { handleAiUnavailable } from '../services/chatbot/aiUnavailableNotice.service.js';
import { AI_UNAVAILABLE_SOURCE, AI_UNAVAILABLE_REASON, AI_OUTSIDE_HOURS_SOURCE, classifyAiFailure } from '../utils/aiUnavailable.util.js';

const ZALO_OA_API_BASE = 'https://openapi.zalo.me/v3.0';
const PUBLIC_CHATBOT_FALLBACK_CONTENT = 'Xin lỗi, hiện chưa thể trả lời. Vui lòng thử lại sau.';
const HANDOFF_VISITOR_ACK =
  'Cảm ơn bạn. Tin nhắn đã được chuyển tới nhân viên hỗ trợ.';

// Poll tin nhân viên trả lời tay (GET .../messages) — xem _getPublicAgentMessagesCore.
const PUBLIC_POLL_PAGE_SIZE = 20;
const PUBLIC_POLL_AFTER_ID_PATTERN = /^\d{1,18}$/;
const PUBLIC_POLL_MIN_SESSION_ID_LENGTH = 16;
const PUBLIC_POLL_MAX_SESSION_ID_LENGTH = 100; // = webchat_conversations.session_id VARCHAR(100)

function isAiTokenLimitError(error) {
  return error?.code === 'RESOURCE_LIMIT_EXCEEDED' && error?.resource === 'ai_token';
}

/**
 * Mã lỗi mà CHÍNH mình ném kèm câu tiếng Việt viết sẵn cho khách cuối (customChat.chat: TIMEOUT/UPSTREAM_ERROR; lõi Gemini:
 * AI_PROVIDER_BUSY/AI_TIMEOUT). Mọi lỗi 5xx khác có thể mang câu Postgres/Google tiếng Anh nên không được đưa ra.
 */
const PUBLIC_CHAT_SAFE_ERROR_CODES = new Set(['TIMEOUT', 'UPSTREAM_ERROR', 'AI_PROVIDER_BUSY', 'AI_TIMEOUT', PUBLIC_CHAT_LIMITED_CODE]);

/**
 * Thân lỗi trả cho KHÁCH CUỐI của widget / trang chatbot công khai (A P3-3, 03/10/2026). Bản cũ trả thẳng `err.message`
 * và widget.js in nguyên `data.message` vào khung chat — khách thấy câu lỗi Postgres/Google bằng tiếng Anh.
 *  - lỗi 4xx do chính mình ném (tệp đính kèm sai, nội dung không hợp lệ…) có câu tiếng Việt cho khách → giữ nguyên;
 *  - lỗi có mã trong PUBLIC_CHAT_SAFE_ERROR_CODES → giữ câu tiếng Việt đã viết sẵn (kèm `code`);
 *  - còn lại (5xx/không rõ) → câu chung; lỗi gốc nằm trong log máy chủ (nơi gọi đã console.error).
 */
function buildPublicChatErrorBody(err) {
  const status = Number(err?.status);
  const isClientError = Number.isInteger(status) && status >= 400 && status < 500;
  const hasSafeCode = PUBLIC_CHAT_SAFE_ERROR_CODES.has(err?.code);
  return {
    success: false,
    message: (isClientError || hasSafeCode) && err?.message ? err.message : PUBLIC_CHATBOT_FALLBACK_CONTENT,
    ...(hasSafeCode ? { code: err.code } : {}),
  };
}

/**
 * Trần chat công khai KHÔNG phụ thuộc client (A P0-4): IP + chatbot (10 phút, ngày) và tổng ngày theo chatbot — xem
 * chatbotRateLimit.service.checkPublicVisitor. Gọi sau khi biết chatbot, TRƯỚC checkBeforeAi / kiểm credit / lưu tin / gọi
 * Gemini. Trả `null` nếu được đi tiếp, ngược lại `{ status: 429, body }` (cùng khuôn buildPublicChatErrorBody) để trả thẳng.
 */
async function checkPublicVisitorCaps(req, chatbot) {
  const check = await chatbotRateLimitService.checkPublicVisitor({
    chatbotId: chatbot.id,
    ipKey: getPublicChatIpKey(req),
  });
  if (check.allowed) return null;
  const err = buildPublicChatLimitedError(check.reason);
  return { status: err.status, body: buildPublicChatErrorBody(err) };
}

function kbErrorStatus(error) {
  if (error?.status) return error.status;
  return String(error?.message || '').includes('not found') ? 404 : 500;
}

function kbErrorPayload(error) {
  return {
    success: false,
    message: error.message,
    ...(error.code ? { code: error.code } : {}),
    ...(error.resource ? { resource: error.resource } : {}),
    ...(error.used !== undefined ? { used: error.used } : {}),
    ...(error.limit !== undefined ? { limit: error.limit } : {}),
  };
}

/**
 * Widget / trang chatbot công khai phải trả câu xin lỗi vì CHỦ hết credit / hết gói / chạm hạn mức AI: báo chủ qua email
 * (tối đa 1 email / chủ / 24 giờ, mốc ở DB). Không chờ, không ném lỗi — khách vẫn nhận câu xin lỗi ngay (G3b, A P1-6).
 * Không đặt `channel`/`conversationId` nên không giới hạn câu xin lỗi theo khách: widget trả lời ĐỒNG BỘ, khách đang nhìn khung chat.
 */
function notifyOwnerPublicChatUnavailable(ownerUserId, reason) {
  handleAiUnavailable({ ownerUserId, reason }).catch((err) => {
    console.warn('[CustomChatbot] Không báo được chủ về chatbot hết hạn mức:', err?.message || err);
  });
}

async function preparePublicChatCredit(ownerUserId) {
  try {
    const creditContext = await aiCreditMeter.assertAvailable(ownerUserId);
    return { creditContext };
  } catch (error) {
    if (aiCreditMeter.isLimitError(error)) {
      console.warn(`[CustomChatbot] Owner ${ownerUserId} out of AI credits (public chat)`);
      notifyOwnerPublicChatUnavailable(ownerUserId, classifyAiFailure(error));
      return { blocked: true };
    }
    throw error;
  }
}

async function chargePublicChatCredit(ownerUserId, creditContext, feature) {
  await aiCreditMeter.consume(ownerUserId, { feature, creditContext });
}

function publicChatbotCreditBlockedResponse(extra = {}) {
  return {
    success: true,
    data: {
      role: 'assistant',
      content: VISITOR_CHAT_UNAVAILABLE_MESSAGE,
      created_at: new Date().toISOString(),
      ...extra,
    },
  };
}

function publicChatbotFallback(extra = {}) {
  return {
    success: true,
    data: {
      role: 'assistant',
      content: PUBLIC_CHATBOT_FALLBACK_CONTENT,
      created_at: new Date().toISOString(),
      ...extra,
    },
  };
}

/**
 * Extract readable text content from HTML, preserving structure
 */
function extractTextFromHtml(html) {
  if (!html || typeof html !== 'string') return '';

  let text = html;

  // Remove script and style tags with content
  text = text.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');
  text = text.replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '');
  text = text.replace(/<noscript\b[^<]*(?:(?!<\/noscript>)<[^<]*)*<\/noscript>/gi, '');
  text = text.replace(/<!--[\s\S]*?-->/g, '');

  // Remove common non-content elements
  text = text.replace(/<nav\b[^<]*(?:(?!<\/nav>)<[^<]*)*<\/nav>/gi, ' ');
  text = text.replace(/<header\b[^<]*(?:(?!<\/header>)<[^<]*)*<\/header>/gi, ' ');
  text = text.replace(/<footer\b[^<]*(?:(?!<\/footer>)<[^<]*)*<\/footer>/gi, ' ');
  text = text.replace(/<aside\b[^<]*(?:(?!<\/aside>)<[^<]*)*<\/aside>/gi, ' ');
  text = text.replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, ' ');

  // Replace block elements with newlines
  text = text.replace(/<\/(p|div|h[1-6]|li|tr|br|hr)>/gi, '\n');
  text = text.replace(/<br\s*\/?>/gi, '\n');
  text = text.replace(/<p[^>]*>/gi, '\n');

  // Remove remaining HTML tags
  text = text.replace(/<[^>]+>/g, ' ');

  // Decode common HTML entities
  text = text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&apos;/gi, "'");

  // Clean up whitespace
  text = text.replace(/[ \t]+/g, ' ');
  text = text.replace(/\n\s*\n/g, '\n\n');
  text = text.replace(/^\s+|\s+$/g, '');

  // Limit to 50000 chars
  return text.slice(0, 50000);
}

/**
 * Phân giải tham số `:chatbotId` của các endpoint CÔNG KHAI (trang chat, gửi tin, lịch sử, đính kèm).
 * Chỉ coi là id số khi TOÀN BỘ chuỗi là chữ số; còn lại tra theo widget_key.
 *
 * Vì sao không dùng parseInt: `parseInt('5db50541')` trả về 5, nên link công khai
 * /chat/<widget_key> với key bắt đầu bằng chữ số từng mở nhầm chatbot số 5 của người khác
 * (14/09/2026) — tin nhắn, hội thoại và credit đều tính cho chủ chatbot đó.
 *
 * Id số chỉ khớp khi chatbot có `allow_public_numeric_id = true` (migration 284: mọi chatbot ĐANG CÓ lúc migrate, để iFrame /
 * link /chat/<id> đã dán trên site khách vẫn chạy). Id tuần tự dò được — nếu mở cho mọi bot thì ai lặp 1..N cũng chat được
 * với chatbot của người khác và đốt credit của chủ (A P1-5). Chatbot tạo sau migration chỉ chat công khai qua widget_key.
 * Không khớp id → tra widget_key như cũ → không có thì null: gọi ra 404, KHÔNG phân biệt "tồn tại nhưng cấm" với "không có".
 */
async function resolvePublicChatbotParam(chatbotId) {
  const raw = String(chatbotId ?? '').trim();
  if (!raw) return null;
  if (/^\d+$/.test(raw)) {
    const byId = await chatbotRepository.findChatbotById(Number(raw));
    if (byId && byId.allow_public_numeric_id === true) return byId;
  }
  return chatbotRepository.findChatbotByWidgetKey(raw);
}

/**
 * Bot cũ thiếu `widget_key` (bản sao "Gửi bản sao" trước 04/10/2026, S-03) được sinh key khi chủ đọc thông tin nhúng.
 * Thất bại thì giữ nguyên danh sách (key vẫn thiếu): đây là bước chữa dữ liệu, không được làm hỏng việc đọc.
 */
async function withWidgetKeys(chatbots) {
  const list = Array.isArray(chatbots) ? chatbots : [];
  for (const bot of list) {
    if (!bot || String(bot.widget_key || '').trim()) continue;
    try {
      const key = await chatbotRepository.ensureWidgetKey(bot.id);
      if (key) bot.widget_key = key;
    } catch (err) {
      console.warn(`[CustomChatbot] ensureWidgetKey failed (#${bot.id}):`, err.message);
    }
  }
  return chatbots;
}

/**
 * Nhật ký hoạt động cho vòng đời tài khoản Telegram (đăng nhập/đăng xuất). Lỗi ghi nhật ký không được làm hỏng
 * thao tác chính. Chỉ ghi id tài khoản, không ghi số điện thoại.
 */
async function auditTelegramAccount(req, action, telegramAccountId) {
  try {
    await logWorkspace(getWorkspaceAuditContext(req), action, AUDIT_ENTITY_TYPES.TELEGRAM_ACCOUNT, telegramAccountId, {
      channelType: 'telegram_personal',
      telegramAccountId,
    });
  } catch (err) {
    console.warn('[Telegram] audit failed:', err.message);
  }
}

class ChatbotController {
  // ── Knowledge Base ─────────────────────────────────────────────

  async listKBs(req, res) {
    try {
      const kbs = await knowledgeBaseService.getKBs(resolveWorkspaceOwnerId(req.user));
      return res.json({ success: true, data: kbs });
    } catch (err) {
      return res.status(err.status || 500).json({ success: false, message: err.message });
    }
  }

  async getKB(req, res) {
    try {
      const kb = await knowledgeBaseService.getKBById(parseInt(req.params.id), resolveWorkspaceOwnerId(req.user));
      if (!kb) return res.status(404).json({ success: false, message: 'Knowledge base not found' });
      return res.json({ success: true, data: kb });
    } catch (err) {
      return res.status(500).json({ success: false, message: err.message });
    }
  }

  async createKB(req, res) {
    try {
      const kb = await knowledgeBaseService.createKB(resolveWorkspaceOwnerId(req.user), req.body);
      await logWorkspace(getWorkspaceAuditContext(req), AUDIT_ACTIONS.KNOWLEDGE_BASE_CREATED, AUDIT_ENTITY_TYPES.KNOWLEDGE_BASE, kb.id, { name: kb.name });
      return res.status(201).json({ success: true, data: kb });
    } catch (err) {
      return res.status(err.status || 500).json({ success: false, message: err.message });
    }
  }

  async updateKB(req, res) {
    try {
      const kb = await knowledgeBaseService.updateKB(parseInt(req.params.id), resolveWorkspaceOwnerId(req.user), req.body);
      if (!kb) return res.status(404).json({ success: false, message: 'Knowledge base not found' });
      await logWorkspace(getWorkspaceAuditContext(req), AUDIT_ACTIONS.KNOWLEDGE_BASE_UPDATED, AUDIT_ENTITY_TYPES.KNOWLEDGE_BASE, kb.id, { name: kb.name });
      return res.json({ success: true, data: kb });
    } catch (err) {
      return res.status(err.status || 500).json({ success: false, message: err.message });
    }
  }

  async deleteKB(req, res) {
    try {
      const deleted = await knowledgeBaseService.deleteKB(parseInt(req.params.id), resolveWorkspaceOwnerId(req.user));
      if (!deleted) return res.status(404).json({ success: false, message: 'Knowledge base not found' });
      await logWorkspace(getWorkspaceAuditContext(req), AUDIT_ACTIONS.KNOWLEDGE_BASE_DELETED, AUDIT_ENTITY_TYPES.KNOWLEDGE_BASE, Number(req.params.id), {});
      return res.json({ success: true, message: 'Knowledge base deleted' });
    } catch (err) {
      return res.status(500).json({ success: false, message: err.message });
    }
  }

  // ── KB Documents ──────────────────────────────────────────────

  async listDocuments(req, res) {
    try {
      const docs = await knowledgeBaseService.getDocuments(parseInt(req.params.kbId), resolveWorkspaceOwnerId(req.user));
      return res.json({ success: true, data: docs });
    } catch (err) {
      return res.status(err.message.includes('not found') ? 404 : 500)
        .json({ success: false, message: err.message });
    }
  }

  async uploadDocument(req, res) {
    try {
      const kbId = parseInt(req.params.kbId);
      const ownerUserId = resolveWorkspaceOwnerId(req.user);
      const kb = await knowledgeBaseService.getKBById(kbId, ownerUserId);
      if (!kb) return res.status(404).json({ success: false, message: 'Knowledge base not found' });

      const file = req.file;
      if (!file) return res.status(400).json({ success: false, message: 'No file uploaded' });

      const title = req.body.title || file.originalname;
      const doc = await knowledgeBaseService.addFileDocument(kbId, ownerUserId, { title, file });
      await logWorkspace(getWorkspaceAuditContext(req), AUDIT_ACTIONS.KNOWLEDGE_DOCUMENT_CREATED, AUDIT_ENTITY_TYPES.KNOWLEDGE_DOCUMENT, doc.id, { knowledgeBaseId: kbId, sourceType: 'file' });

      // Process asynchronously via queue (non-blocking)
      knowledgeBaseService.enqueueDocumentProcessing(doc.id, kbId, ownerUserId, {
        chunkSize: kb.chunk_size,
        chunkingMode: kb.chunking_mode,
      }).catch(err => {
        console.error(`[KB] Background processing failed for doc ${doc.id}:`, err.message);
      });

      return res.status(201).json({
        success: true,
        data: doc,
        message: 'Document uploaded and processing started',
      });
    } catch (err) {
      return res.status(kbErrorStatus(err)).json(kbErrorPayload(err));
    }
  }

  async addTextDocument(req, res) {
    try {
      const kbId = parseInt(req.params.kbId);
      const ownerUserId = resolveWorkspaceOwnerId(req.user);
      const kb = await knowledgeBaseService.getKBById(kbId, ownerUserId);
      if (!kb) return res.status(404).json({ success: false, message: 'Knowledge base not found' });

      const { title, content } = req.body;
      if (!content?.trim()) return res.status(400).json({ success: false, message: 'Content is required' });

      const doc = await knowledgeBaseService.addDocument(kbId, ownerUserId, {
        title: title || 'Text Entry',
        source_type: 'text',
        content_text: content,
      });
      await logWorkspace(getWorkspaceAuditContext(req), AUDIT_ACTIONS.KNOWLEDGE_DOCUMENT_CREATED, AUDIT_ENTITY_TYPES.KNOWLEDGE_DOCUMENT, doc.id, { knowledgeBaseId: kbId, sourceType: 'text' });

      knowledgeBaseService.enqueueDocumentProcessing(doc.id, kbId, ownerUserId, {
        chunkSize: kb.chunk_size,
        chunkingMode: kb.chunking_mode,
      }).catch(err => {
        console.error(`[KB] Background processing failed for doc ${doc.id}:`, err.message);
      });

      return res.status(201).json({
        success: true,
        data: doc,
        message: 'Document added and processing started',
      });
    } catch (err) {
      return res.status(kbErrorStatus(err)).json(kbErrorPayload(err));
    }
  }

  async addUrlDocument(req, res) {
    try {
      const kbId = parseInt(req.params.kbId);
      const ownerUserId = resolveWorkspaceOwnerId(req.user);
      const kb = await knowledgeBaseService.getKBById(kbId, ownerUserId);
      if (!kb) return res.status(404).json({ success: false, message: 'Knowledge base not found' });

      const { title, url } = req.body;
      if (!url?.trim()) return res.status(400).json({ success: false, message: 'URL is required' });

      // Validate URL format
      let parsedUrl;
      try {
        parsedUrl = new URL(url);
        if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
          return res.status(400).json({ success: false, message: 'Only HTTP/HTTPS URLs are supported' });
        }
      } catch {
        return res.status(400).json({ success: false, message: 'Invalid URL format' });
      }

      // Scrape URL content with realistic browser headers
      let content = '';
      let scrapeStatus = 'failed';
      const { isSsrfBlockedError, safeHttpRequest } = await import('../utils/ssrfGuard.util.js');
      try {
        // safeHttpRequest: chặn host nội bộ, ghim IP đã kiểm, tự theo redirect (kiểm lại từng chặng),
        // giới hạn thời gian và kích thước phản hồi.
        const response = await safeHttpRequest(url, {
          timeoutMs: 20000,
          maxRedirects: 5,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.5',
            'Accept-Encoding': 'gzip, deflate, br',
            'Upgrade-Insecure-Requests': '1',
          },
        });
        if (response.status < 200 || response.status >= 300) {
          throw new Error(`Request failed with status code ${response.status}`);
        }

        const html = response.body.toString('utf8');

        // Extract content from HTML
        content = extractTextFromHtml(html);

        if (content.length > 100) {
          scrapeStatus = 'success';
        } else if (html.length > 1000) {
          // HTML is large but extracted text is small - likely a JS-rendered page
          scrapeStatus = 'partial';
          content = `⚠️ This page may require JavaScript to render content. Extracted text:\n\n${content}`;
        }
      } catch (e) {
        // URL (hoặc redirect của nó) trỏ vào địa chỉ nội bộ → từ chối, không lưu tài liệu.
        if (isSsrfBlockedError(e)) {
          console.warn(`[KB] Chặn URL không công khai (${e.reason || 'blocked'}): ${url}`);
          return res.status(400).json({ success: false, message: e.message, code: e.code });
        }
        // Lỗi mạng/HTTP thô (`connect ECONNREFUSED 10.0.0.5:6379`, `Request failed with status code 500`…) CHỈ ở log máy chủ: bản cũ
        // ghi nguyên `e.message` vào `content_text` — tài liệu khách đọc lại được (và còn thành đoạn RAG) (D-04).
        console.warn(`[KB] Failed to scrape URL ${url}:`, e.message);
        scrapeStatus = 'error';
      }

      const doc = await knowledgeBaseService.addDocument(kbId, ownerUserId, {
        title: title || url,
        source_type: 'url',
        source_url: url,
        content_text: content || `⚠️ Không đọc được nội dung từ ${url}. Hãy kiểm tra trang có mở được công khai không, hoặc thêm nội dung bằng cách dán văn bản trực tiếp.`,
      });
      await logWorkspace(getWorkspaceAuditContext(req), AUDIT_ACTIONS.KNOWLEDGE_DOCUMENT_CREATED, AUDIT_ENTITY_TYPES.KNOWLEDGE_DOCUMENT, doc.id, { knowledgeBaseId: kbId, sourceType: 'url' });

      knowledgeBaseService.enqueueDocumentProcessing(doc.id, kbId, ownerUserId, {
        chunkSize: kb.chunk_size,
        chunkingMode: kb.chunking_mode,
      }).catch(err => {
        console.error(`[KB] Background processing failed for doc ${doc.id}:`, err.message);
      });

      return res.status(201).json({
        success: true,
        data: doc,
        message: content.length > 100
          ? 'URL content captured and processing started'
          : `URL added. ${scrapeStatus === 'partial' ? 'Content may be incomplete (page requires JavaScript).' : 'Content extraction had issues but URL was saved.'}`,
      });
    } catch (err) {
      return res.status(kbErrorStatus(err)).json(kbErrorPayload(err));
    }
  }

  async deleteDocument(req, res) {
    try {
      const docId = parseInt(req.params.docId);
      const deleted = await knowledgeBaseService.deleteDocument(docId, resolveWorkspaceOwnerId(req.user));
      if (!deleted) return res.status(404).json({ success: false, message: 'Document not found' });
      await logWorkspace(getWorkspaceAuditContext(req), AUDIT_ACTIONS.KNOWLEDGE_DOCUMENT_DELETED, AUDIT_ENTITY_TYPES.KNOWLEDGE_DOCUMENT, docId, { knowledgeBaseId: Number(req.params.kbId) });
      return res.json({ success: true, message: 'Document deleted' });
    } catch (err) {
      console.error('[Chatbot] Delete document error:', err);
      return res.status(500).json({ success: false, message: err.message });
    }
  }

  async reprocessDocument(req, res) {
    try {
      const ownerUserId = resolveWorkspaceOwnerId(req.user);
      const kb = await knowledgeBaseService.getKBById(parseInt(req.params.kbId), ownerUserId);
      if (!kb) return res.status(404).json({ success: false, message: 'Knowledge base not found' });

      await knowledgeBaseService.reprocessDocument(parseInt(req.params.docId), ownerUserId, {
        chunkSize: kb.chunk_size,
        chunkingMode: kb.chunking_mode,
      });
      await logWorkspace(getWorkspaceAuditContext(req), AUDIT_ACTIONS.KNOWLEDGE_DOCUMENT_REPROCESSED, AUDIT_ENTITY_TYPES.KNOWLEDGE_DOCUMENT, Number(req.params.docId), { knowledgeBaseId: Number(req.params.kbId) });

      return res.json({ success: true, message: 'Document reprocessed' });
    } catch (err) {
      return res.status(err.message.includes('not found') ? 404 : 500)
        .json({ success: false, message: err.message });
    }
  }

  async getChunks(req, res) {
    try {
      const chunks = await knowledgeBaseService.getChunks(
        parseInt(req.params.kbId),
        resolveWorkspaceOwnerId(req.user),
        { limit: parseInt(req.query.limit) || 100, offset: parseInt(req.query.offset) || 0 }
      );
      return res.json({ success: true, data: chunks });
    } catch (err) {
      return res.status(err.message.includes('not found') ? 404 : 500)
        .json({ success: false, message: err.message });
    }
  }

  // ── Sub-Assistant ─────────────────────────────────────────────

  async listSubAssistants(req, res) {
    try {
      const assistants = await subAssistantService.getAll(resolveWorkspaceOwnerId(req.user));
      return res.json({ success: true, data: assistants });
    } catch (err) {
      return res.status(500).json({ success: false, message: err.message });
    }
  }

  async getSubAssistant(req, res) {
    try {
      const assistant = await subAssistantService.getById(parseInt(req.params.id), resolveWorkspaceOwnerId(req.user));
      if (!assistant) return res.status(404).json({ success: false, message: 'Sub-assistant not found' });
      return res.json({ success: true, data: assistant });
    } catch (err) {
      return res.status(500).json({ success: false, message: err.message });
    }
  }

  async createSubAssistant(req, res) {
    try {
      const assistant = await subAssistantService.create(resolveWorkspaceOwnerId(req.user), req.body);
      return res.status(201).json({ success: true, data: assistant });
    } catch (err) {
      return res.status(500).json({ success: false, message: err.message });
    }
  }

  async updateSubAssistant(req, res) {
    try {
      const assistant = await subAssistantService.update(parseInt(req.params.id), resolveWorkspaceOwnerId(req.user), req.body);
      if (!assistant) return res.status(404).json({ success: false, message: 'Sub-assistant not found' });
      return res.json({ success: true, data: assistant });
    } catch (err) {
      return res.status(500).json({ success: false, message: err.message });
    }
  }

  async deleteSubAssistant(req, res) {
    try {
      const deleted = await subAssistantService.delete(parseInt(req.params.id), resolveWorkspaceOwnerId(req.user));
      if (!deleted) return res.status(404).json({ success: false, message: 'Sub-assistant not found' });
      return res.json({ success: true, message: 'Sub-assistant deleted' });
    } catch (err) {
      return res.status(500).json({ success: false, message: err.message });
    }
  }

  // ── Chatbot Settings ──────────────────────────────────────────

  async getChatbotSettings(req, res) {
    try {
      const settings = await chatbotRepository.getSettings(resolveWorkspaceOwnerId(req.user), req.params.channel);
      return res.json({ success: true, data: settings });
    } catch (err) {
      return res.status(500).json({ success: false, message: err.message });
    }
  }

  async updateChatbotSettings(req, res) {
    try {
      const settings = await chatbotRepository.upsertSettings(resolveWorkspaceOwnerId(req.user), req.params.channel, req.body);
      return res.json({ success: true, data: settings });
    } catch (err) {
      return res.status(err.status || 500).json({ success: false, message: err.message });
    }
  }

  // ── Zalo Personal Account Chatbot Settings ─────────────────────────────────

  /**
   * Toggle chatbot for a specific Zalo account + chatbot combination.
   * POST /api/ai/chatbot/zalo-account/:zaloSettingId/chatbot/toggle
   *
   * Body: { enabled: boolean, id_chatbot?: number }
   *
   * If `id_chatbot` is omitted the toggle applies to the "default" row
   * (id_chatbot = NULL). Each (user, zalo, chatbot) tuple is independent,
   * so toggling one chatbot does NOT affect other chatbots sharing the same
   * Zalo account.
   */
  async toggleZaloAccountChatbot(req, res) {
    try {
      const zaloSettingId = parseInt(req.params.zaloSettingId, 10);
      if (!zaloSettingId) {
        return res.status(400).json({ success: false, message: 'Invalid Zalo account ID' });
      }
      const { enabled, id_chatbot } = req.body || {};
      if (typeof enabled !== 'boolean') {
        return res.status(400).json({ success: false, message: 'enabled must be a boolean' });
      }
      const ownerUserId = resolveWorkspaceOwnerId(req.user);
      // PLAN_GIAO_TAI_KHOAN_ZALO_CHO_NHAN_VIEN PR-G3 — nhân viên chỉ bật / tắt chatbot cho tài khoản Zalo ĐƯỢC GIAO. Kiểm TRƯỚC
      // mọi truy vấn (kể cả `findOtherEnabledChatbot` — câu 409 nêu tên chatbot đang giữ tài khoản, không được lộ cho người chưa
      // được giao). Chủ / super admin → null = qua; lỗi đọc việc giao → [] = chặn. Tài khoản không tồn tại cũng cùng một 403.
      const accessibleZaloIds = await getAccessibleZaloAccountIds(getWorkspaceContext(req.user));
      if (!isZaloAccountAccessible(zaloSettingId, accessibleZaloIds)) {
        return res.status(403).json({
          success: false,
          code: ZALO_ACCOUNT_NOT_ASSIGNED_CODE,
          message: ZALO_ACCOUNT_NOT_ASSIGNED_MESSAGE,
        });
      }
      // id_chatbot may be null/undefined — fall back to NULL row.
      const normalizedChatbotId = id_chatbot == null || id_chatbot === ''
        ? null
        : parseInt(id_chatbot, 10);
      if (normalizedChatbotId != null && !Number.isFinite(normalizedChatbotId)) {
        return res.status(400).json({ success: false, message: 'id_chatbot must be a number or null' });
      }
      // S-12: 1 tài khoản Zalo = 1 chatbot. Bật bot thứ hai khi bot khác đang bật thì chặn và nói rõ bot nào đang giữ
      // tài khoản (trước đây bật được, khách mới bị chia vòng tròn ngầm). Tắt thì luôn cho.
      if (enabled && normalizedChatbotId != null) {
        const holder = await chatbotZaloAccountRepository.findOtherEnabledChatbot(
          ownerUserId, zaloSettingId, normalizedChatbotId
        );
        if (holder) {
          return res.status(409).json({
            success: false,
            code: ZALO_ACCOUNT_BOUND_TO_OTHER_CHATBOT_CODE,
            message: `Tài khoản Zalo này đang bật cho chatbot "${holder.name}". Mỗi tài khoản chỉ gắn một chatbot — hãy tắt bên đó trước khi bật ở đây.`,
            chatbotId: holder.id,
            chatbotName: holder.name,
          });
        }
      }
      const settings = await chatbotZaloAccountRepository.setEnabled(
        ownerUserId, zaloSettingId, normalizedChatbotId, enabled, { accessibleZaloIds }
      );

      // Invalidate cache to apply toggle immediately
      zaloInboxService.invalidateAccountCache();
      await logWorkspace(getWorkspaceAuditContext(req), AUDIT_ACTIONS.CHATBOT_CHANNEL_UPDATED, AUDIT_ENTITY_TYPES.CHATBOT_CHANNEL, settings.id, { channelType: 'zalo_personal', zaloSettingId, enabled });

      return res.json({ success: true, data: settings });
    } catch (err) {
      return res.status(err.status || 500).json({ success: false, message: err.message });
    }
  }

  /**
   * List all Zalo accounts with their chatbot settings for current user
   * GET /api/ai/chatbot/zalo-accounts/chatbot
   *
   * Query: ?chatbot_id=123 (optional). When provided, returns the chatbot_enabled
   * flag for that chatbot only — so toggling one chatbot does not bleed into
   * another chatbot that shares the same Zalo account.
   */
  async listZaloAccountsWithChatbotSettings(req, res) {
    try {
      const rawChatbotId = req.query?.chatbot_id;
      const chatbotId = rawChatbotId == null || rawChatbotId === ''
        ? null
        : parseInt(rawChatbotId, 10);
      if (chatbotId != null && !Number.isFinite(chatbotId)) {
        return res.status(400).json({ success: false, message: 'chatbot_id must be a number or empty' });
      }
      // PR-G3: nhân viên chỉ thấy tài khoản Zalo được giao (chủ / super admin: null = tất cả; lỗi đọc việc giao → [] = trống).
      const accessibleZaloIds = await getAccessibleZaloAccountIds(getWorkspaceContext(req.user));
      const accounts = await chatbotZaloAccountRepository.listAccountsForUser(resolveWorkspaceOwnerId(req.user), chatbotId, accessibleZaloIds);
      return res.json({ success: true, data: accounts });
    } catch (err) {
      return res.status(500).json({ success: false, message: err.message });
    }
  }

  // ── WhatsApp per-chatbot enable (mirrors Zalo Personal) ───────────

  /**
   * GET /api/ai/chatbot/whatsapp-accounts/chatbot?chatbot_id=123
   *
   * Trả về MỌI WhatsApp account của user — kết hợp:
   *   - Cloud API (qua Meta OAuth) — từ `chatbot_channel_connections`
   *   - Baileys (QR scan cá nhân)  — từ `whatsappBaileys.service` (in-mem
   *     + on-disk persisted sessions)
   *
   * Mỗi account được đánh dấu `provider` ('cloud_api' | 'baileys') và có
   * session_key Baileys hoặc id_channel_connection Cloud API. Khi
   * `chatbot_id` được truyền, `chatbot_enabled` phản ánh đúng tuple
   * (user, account, chatbot). Khi không truyền, lấy most-recently-updated.
   */
  async listWhatsAppAccountsWithChatbotSettings(req, res) {
    try {
      const rawChatbotId = req.query?.chatbot_id;
      const chatbotId = rawChatbotId == null || rawChatbotId === ''
        ? null
        : parseInt(rawChatbotId, 10);
      if (chatbotId != null && !Number.isFinite(chatbotId)) {
        return res.status(400).json({ success: false, message: 'chatbot_id must be a number or empty' });
      }
      const userId = resolveWorkspaceOwnerId(req.user);
      console.log('[ChatbotChannel] listWhatsAppAccounts userId=%s chatbotId=%s', userId, chatbotId);

      // 1. Cloud API accounts (từ chatbot_channel_connections).
      let cloudAccounts = [];
      try {
        cloudAccounts = await chatbotWhatsAppAccountRepository.listAccountsForUser(userId, chatbotId);
      } catch (e) {
        console.error('[ChatbotChannel] listAccountsForUser (cloud) failed:', e.message);
        throw e;
      }

      // 2. Baileys accounts (in-mem + persisted files).
      let allBaileys = [];
      let persistedBaileys = [];
      try {
        allBaileys = listBaileysSessions() || [];
      } catch (e) {
        console.error('[ChatbotChannel] listBaileysSessions (mem) failed:', e.message);
      }
      try {
        // `listPersistedSessions` is async (lazy-loads the repo) — it
        // resolves to an array of session keys. We must `await` it,
        // otherwise we get a Promise and `.filter` blows up.
        const result = await listBaileysPersistedSessions();
        persistedBaileys = Array.isArray(result) ? result : [];
      } catch (e) {
        console.error('[ChatbotChannel] listBaileysPersistedSessions failed:', e.message);
      }
      const userPrefix = `${userId}-`;
      const safeAllBaileys = Array.isArray(allBaileys) ? allBaileys : [];
      const safePersistedBaileys = Array.isArray(persistedBaileys) ? persistedBaileys : [];
      // PLAN_GIAO_TK_TG_WA PR-H2: nhân viên chỉ thấy phiên Baileys ĐƯỢC GIAO (Cloud API không thuộc phạm vi giao — giữ nguyên).
      const accessibleWhatsApp = await getAccessibleChannelAccountRefs(getWorkspaceContext(req.user), 'whatsapp_baileys');
      const shortKeys = Array.from(new Set([
        ...safeAllBaileys
          .filter((s) => s?.sessionKey?.startsWith?.(userPrefix))
          .map((s) => s.sessionKey.substring(userPrefix.length)),
        ...safePersistedBaileys
          .filter((k) => typeof k === 'string' && k.startsWith(userPrefix))
          .map((k) => k.substring(userPrefix.length)),
      ])).filter((shortKey) => isChannelAccountAccessible(`${userPrefix}${shortKey}`, accessibleWhatsApp));

      const baileysAccounts = await Promise.all(shortKeys.map(async (shortKey) => {
        const fullKey = `${userId}-${shortKey}`;
        const detail = safeAllBaileys.find((s) => s.sessionKey === fullKey) || {};
        let settings = null;
        try {
          settings = await chatbotWhatsAppBaileysRepository.getSettings(
            userId, fullKey, { idChatbot: chatbotId }
          );
        } catch (e) {
          console.error(
            '[ChatbotChannel] getSettings (baileys) failed for %s: %s',
            fullKey, e.message
          );
          settings = null;
        }
        const isEnabled = settings?.is_enabled === true;
        let otherBot = null;
        if (chatbotId != null) {
          try {
            otherBot = await chatbotWhatsAppBaileysRepository.findOtherEnabledChatbot(userId, fullKey, chatbotId);
          } catch (e) {
            console.error('[ChatbotChannel] findOtherEnabledChatbot (baileys) failed for %s: %s', fullKey, e.message);
          }
        }
        const status = detail.status || 'closed';
        const phoneRaw = detail.userId || '';
        const phone = phoneRaw.split('@')[0] || '';
        return {
          id: fullKey,                       // session_key làm id duy nhất cho modal
          provider: 'baileys',
          session_key: fullKey,
          short_key: shortKey,
          display_name: detail.userName || shortKey,
          phone_number: phone,
          is_active: status === 'open',      // mirror: status open = connected
          is_default: false,
          chatbot_enabled: isEnabled,
          settings_chatbot_id: settings?.id_chatbot ?? null,
          chatbot_name: null,                // chatbot join phức tạp — modal chỉ cần enabled
          other_chatbot_id: otherBot?.id ?? null,
          other_chatbot_name: otherBot?.name ?? null,
        };
      }));

      // 3. Tag Cloud API items + chuẩn hoá provider field.
      const taggedCloudAccounts = (cloudAccounts || []).map((row) => ({
        ...row,
        provider: 'cloud_api',
        session_key: null,
        // id đã có sẵn từ chatbot_channel_connections — frontend dùng trực tiếp.
      }));

      // 4. Merge — Baileys trước (đa số user dùng path này), Cloud API sau.
      return res.json({
        success: true,
        data: [...baileysAccounts, ...taggedCloudAccounts],
      });
    } catch (err) {
      console.error('[ChatbotChannel] listWhatsAppAccounts error:', err);
      return res.status(err.status || 500).json({ success: false, message: err.message });
    }
  }

  /**
   * POST /api/ai/chatbot/whatsapp-account/toggle
   * Body: { enabled: boolean, session_key?: string, id_channel_connection?: number, id_chatbot?: number }
   *
   * Dispatch tới Baileys hoặc Cloud API repo tuỳ theo field được truyền.
   */
  async toggleWhatsAppAccountChatbot(req, res) {
    try {
      const { enabled, id_chatbot, session_key, id_channel_connection } = req.body || {};
      if (typeof enabled !== 'boolean') {
        return res.status(400).json({ success: false, message: 'enabled must be a boolean' });
      }
      const ownerUserId = resolveWorkspaceOwnerId(req.user);
      const normalizedChatbotId = id_chatbot == null || id_chatbot === ''
        ? null
        : parseInt(id_chatbot, 10);
      if (normalizedChatbotId != null && !Number.isFinite(normalizedChatbotId)) {
        return res.status(400).json({ success: false, message: 'id_chatbot must be a number or null' });
      }

      let settings;
      if (session_key) {
        // ── Baileys path ───────────────────────────────────────────
        // PR-H2: nhân viên chỉ bật / tắt chatbot cho phiên ĐƯỢC GIAO — kiểm TRƯỚC `findOtherEnabledChatbot` (câu 409 nêu tên
        // chatbot đang giữ phiên, kiểm sau sẽ lộ tên bot của phiên chưa giao). Tắt cũng phải được giao.
        await assertChannelAccountAccess(getWorkspaceContext(req.user), 'whatsapp_baileys', session_key);
        // Phiên VÀ chatbot phải thuộc chủ — kiểm TRƯỚC câu 409 (chatbot lạ phải ra 404, không phải 409 nêu tên bot đang giữ phiên).
        // Cả khi enabled=false: tắt cũng ghi dòng.
        await chatbotWhatsAppBaileysRepository.assertOwnedConfiguration(ownerUserId, session_key, {
          idChatbot: normalizedChatbotId,
          requireActiveChatbot: enabled,
        });
        // 1 tài khoản = 1 chatbot: bật bot thứ hai khi bot khác đang bật thì chặn (tắt luôn được).
        if (enabled && normalizedChatbotId != null) {
          const holder = await chatbotWhatsAppBaileysRepository.findOtherEnabledChatbot(
            ownerUserId, session_key, normalizedChatbotId
          );
          if (holder) return boundToOtherChatbotResponse(res, 'WhatsApp', holder);
        }
        settings = await chatbotWhatsAppBaileysRepository.setEnabled(
          ownerUserId,
          session_key,
          normalizedChatbotId,
          enabled
        );
        await logWorkspace(getWorkspaceAuditContext(req), AUDIT_ACTIONS.CHATBOT_CHANNEL_UPDATED, AUDIT_ENTITY_TYPES.CHATBOT_CHANNEL, settings.id, {
          channelType: 'whatsapp',
          provider: 'baileys',
          sessionKey: session_key,
          chatbotId: normalizedChatbotId,
          enabled,
        });
      } else if (Number.isFinite(Number(id_channel_connection))) {
        // ── Cloud API path ──────────────────────────────────────────
        const channelConnectionId = Number(id_channel_connection);
        if (enabled && normalizedChatbotId != null) {
          await chatbotWhatsAppAccountRepository.assertOwnedConfiguration(
            ownerUserId, channelConnectionId, { idChatbot: normalizedChatbotId }
          );
          const holder = await chatbotWhatsAppAccountRepository.findOtherEnabledChatbot(
            ownerUserId, channelConnectionId, normalizedChatbotId
          );
          if (holder) return boundToOtherChatbotResponse(res, 'WhatsApp', holder);
        }
        settings = await chatbotWhatsAppAccountRepository.setEnabled(
          ownerUserId,
          channelConnectionId,
          normalizedChatbotId,
          enabled
        );
        await logWorkspace(getWorkspaceAuditContext(req), AUDIT_ACTIONS.CHATBOT_CHANNEL_UPDATED, AUDIT_ENTITY_TYPES.CHATBOT_CHANNEL, settings.id, {
          channelType: 'whatsapp',
          provider: 'cloud_api',
          channelConnectionId,
          chatbotId: normalizedChatbotId,
          enabled,
        });
      } else {
        return res.status(400).json({ success: false, message: 'Cần truyền session_key (Baileys) hoặc id_channel_connection (Cloud API)' });
      }

      return res.json({ success: true, data: settings });
    } catch (err) {
      if (respondIfChannelNotAssigned(res, err)) return;
      console.error('[ChatbotChannel] toggleWhatsAppAccountChatbot error:', err);
      return res.status(err.status || 500).json({ success: false, message: err.message });
    }
  }

  /**
   * Get sub-assistants for dropdown selection
   * GET /api/ai/chatbot/sub-assistants/chatbot-dropdown
   */
  async getSubAssistantsForChatbot(req, res) {
    try {
      const subAssistants = await chatbotZaloAccountRepository.getSubAssistants(resolveWorkspaceOwnerId(req.user));
      return res.json({ success: true, data: subAssistants });
    } catch (err) {
      return res.status(500).json({ success: false, message: err.message });
    }
  }

  // ── Channel Connections ───────────────────────────────────────

  async listChannels(req, res) {
    try {
      const channels = await chatbotRepository.findAllChannelsByUser(resolveWorkspaceOwnerId(req.user));
      // Strip credentials before sending
      const sanitized = channels.map(ch => ({
        ...ch,
        credentials: {},
      }));
      return res.json({ success: true, data: sanitized });
    } catch (err) {
      return res.status(500).json({ success: false, message: err.message });
    }
  }


  async disconnectChannel(req, res) {
    try {
      await chatbotRepository.deactivateChannel(resolveWorkspaceOwnerId(req.user), req.params.channel);
      await logWorkspace(getWorkspaceAuditContext(req), AUDIT_ACTIONS.CHATBOT_CHANNEL_DISCONNECTED, AUDIT_ENTITY_TYPES.CHATBOT_CHANNEL, null, { channelType: req.params.channel });
      return res.json({ success: true, message: `Channel ${req.params.channel} disconnected` });
    } catch (err) {
      return res.status(500).json({ success: false, message: err.message });
    }
  }

  // ── Test Connection ────────────────────────────────────────────

  async testZaloOAConnection(req, res) {
    try {
      const ownerId = resolveWorkspaceOwnerId(req.user);
      await assertChannelEntitled({ channel: 'zalo_oa', ownerUserId: ownerId, roleCode: req.user?.role });

      const { zalo_app_id, zalo_app_secret } = req.body;
      if (!zalo_app_id || !zalo_app_secret) {
        return res.status(400).json({ success: false, message: 'App ID và App Secret là bắt buộc' });
      }

      // Gọi Zalo API để lấy Access Token
      const response = await fetch('https://oauth.zaloapp.com/v4/oa/access_token', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'Client-Id': zalo_app_id,
          'Client-Secret': zalo_app_secret,
        },
        body: 'grant_type=app_credentials',
      });

      const data = await response.json();

      if (data.error) {
        return res.status(400).json({
          success: false,
          message: `Lỗi Zalo: ${data.message || data.error_description || 'Không thể kết nối'}`,
          error_code: data.error,
        });
      }

      // Lấy thông tin OA Profile
      let oaInfo = {};
      try {
        const profileResponse = await fetch('https://openapi.zalo.me/v2.0/oa/getoa', {
          method: 'GET',
          headers: { access_token: data.access_token },
        });
        const profileJson = await profileResponse.json();
        oaInfo = profileJson?.data || profileJson || {};
      } catch (e) {
        console.warn('[ZaloOA] Could not fetch profile:', e.message);
      }

      return res.json({
        success: true,
        message: 'Kết nối Zalo OA thành công!',
        data: {
          oa_name: oaInfo?.name || 'Zalo OA',
          oa_id: oaInfo?.oa_id || zalo_app_id,
          is_verified: oaInfo?.is_verified || false,
        },
      });
    } catch (err) {
      const status = err.statusCode || err.status || 500;
      return res.status(status).json({ success: false, message: err.message, code: err.code });
    }
  }

  async testFacebookConnection(req, res) {
    try {
      const { page_access_token, page_id } = req.body;
      if (!page_access_token) {
        return res.status(400).json({ success: false, message: 'Page Access Token là bắt buộc' });
      }

      // Verify token bằng cách gọi Facebook Graph API
      const response = await fetch(
        `https://graph.facebook.com/v18.0/me?access_token=${page_access_token}`
      );
      const data = await response.json();

      if (data.error) {
        return res.status(400).json({
          success: false,
          message: `Lỗi Facebook: ${data.error?.message || 'Token không hợp lệ'}`,
          error_code: data.error?.type,
        });
      }

      // Kiểm tra page_id nếu được cung cấp
      if (page_id && data.id !== page_id) {
        return res.status(400).json({
          success: false,
          message: `Page ID không khớp. Token thuộc về Page ID: ${data.id}`,
        });
      }

      return res.json({
        success: true,
        message: 'Kết nối Facebook thành công!',
        data: {
          page_name: data.name,
          page_id: data.id,
        },
      });
    } catch (err) {
      return res.status(500).json({ success: false, message: err.message });
    }
  }

  /**
   * GET /api/chatbot/custom-chatbots/:chatbotId/facebook-pages
   * List Facebook Pages that the current user has connected (per-user
   * channel_connections), with a flag for which one is currently active
   * on this chatbot. Credentials (page_access_token) are stripped.
   *
   * DeployTab uses this to show a "chọn Fanpage đã liên kết" picker
   * instead of asking the user to paste page_id + token by hand.
   */
  async getFacebookPagesForChatbot(req, res) {
    try {
      const { chatbotId } = req.params;
      const id = parseInt(chatbotId, 10);
      if (isNaN(id)) {
        return res.status(400).json({ success: false, message: 'Invalid chatbot ID' });
      }

      const ownerId = resolveWorkspaceOwnerId(req.user);
      const chatbot = await chatbotRepository.findChatbotById(id, ownerId);
      if (!chatbot) {
        return res.status(404).json({ success: false, message: 'Chatbot not found' });
      }

      const pages = await channelConnectionsRepository.listFacebookConnections(ownerId);
      const activeChannels = await chatbotChannelRepository.findByChatbotId(id);
      const activeFb = activeChannels.find((c) => c.channel_type === 'facebook');

      const data = pages.map((p) => {
        // Strip sensitive credentials before sending to the client.
        const { credentials, ...rest } = p;
        return {
          ...rest,
          has_credentials: Boolean(credentials && Object.keys(credentials).length > 0),
          is_active_on_this_chatbot: activeFb?.external_channel_id === p.fb_page_id,
        };
      });

      return res.json({ success: true, data });
    } catch (err) {
      console.error('[ChatbotChannel] getFacebookPagesForChatbot error:', err);
      return res.status(500).json({ success: false, message: err.message });
    }
  }

  // ── Web Widget ────────────────────────────────────────────────

  async listWidgets(req, res) {
    try {
      const widgets = await chatbotRepository.findWidgetsByUser(resolveWorkspaceOwnerId(req.user));
      return res.json({ success: true, data: widgets });
    } catch (err) {
      return res.status(500).json({ success: false, message: err.message });
    }
  }

  async createWidget(req, res) {
    try {
      const crypto = await import('crypto');
      const widgetKey = crypto.randomUUID().split('-')[0];
      const widget = await chatbotRepository.createWidget(resolveWorkspaceOwnerId(req.user), {
        ...req.body,
        widget_key: widgetKey,
      });
      return res.status(201).json({ success: true, data: widget });
    } catch (err) {
      if (!err.status || err.status >= 500) {
        console.error('[createWidget] Error:', err);
      }
      return res.status(err.status || 500).json({ success: false, message: err.message });
    }
  }

  async updateWidget(req, res) {
    try {
      const widget = await chatbotRepository.updateWidget(parseInt(req.params.id), resolveWorkspaceOwnerId(req.user), req.body);
      if (!widget) return res.status(404).json({ success: false, message: 'Widget not found' });
      return res.json({ success: true, data: widget });
    } catch (err) {
      return res.status(err.status || 500).json({ success: false, message: err.message });
    }
  }

  async deleteWidget(req, res) {
    try {
      await chatbotRepository.deleteWidget(parseInt(req.params.id), resolveWorkspaceOwnerId(req.user));
      return res.json({ success: true, message: 'Widget deleted' });
    } catch (err) {
      return res.status(500).json({ success: false, message: err.message });
    }
  }

  // Start or resume a web chat conversation
  async startWebChat(req, res) {
    try {
      const { widgetKey, sessionId, visitorName, visitorEmail, visitorInfo } = req.body;
      if (!widgetKey) return res.status(400).json({ success: false, message: 'widgetKey is required' });

      const widget = await chatbotRepository.findWidgetByKey(widgetKey);
      if (!widget) return res.status(404).json({ success: false, message: 'Widget not found' });

      const conv = await chatbotRepository.getOrCreateWebChatConversation({
        widgetConfigId: widget.id,
        userId: widget.id_user,
        sessionId: sessionId || null,
        visitorName,
        visitorEmail,
        visitorInfo,
      });

      const messages = await chatbotRepository.getWebChatMessages(conv.id, { limit: 50 });

      return res.json({
        success: true,
        data: {
          conversationId: conv.id,
          messages,
          welcomeMessage: widget.welcome_message || widget.greeting_msg,
          subAssistantName: widget.sub_assistant_name,
          avatarUrl: widget.avatar_url,
        },
      });
    } catch (err) {
      return res.status(500).json({ success: false, message: err.message });
    }
  }

  async getWebChatMessages(req, res) {
    try {
      const messages = await chatbotRepository.getWebChatMessages(
        parseInt(req.params.conversationId),
        { limit: parseInt(req.query.limit) || 50 }
      );
      return res.json({ success: true, data: messages });
    } catch (err) {
      return res.status(500).json({ success: false, message: err.message });
    }
  }

  // ── Custom AI Chatbot Widget ─────────────────────────────────────

  async getPublicChatbotById(req, res) {
    try {
      const { chatbotId } = req.params;
      const chatbot = await resolvePublicChatbotParam(chatbotId);

      if (!chatbot) {
        return res.status(404).json({ success: false, message: 'Chatbot not found' });
      }

      const { resourceIsLocked } = await import('../utils/topupLockGate.util.js');
      if (await resourceIsLocked('chatbots', chatbot.id)) {
        return res.status(503).json({
          success: false,
          message: 'Chatbot tạm ngừng do hết hạn slot mua thêm',
          code: 'RESOURCE_LOCKED',
        });
      }

      return res.json({
        success: true,
        data: {
          id: chatbot.id,
          name: chatbot.name || 'AI Assistant',
          description: chatbot.description || '',
          greeting_msg: chatbot.greeting_msg || chatbot.welcome_message || 'Xin chào! Tôi có thể giúp gì cho bạn?',
          welcome_message: chatbot.greeting_msg || chatbot.welcome_message || 'Xin chào! Tôi có thể giúp gì cho bạn?',
          // avatar_url (Setting Chatbot) la NGUON CHINH cho logo. logo_url
          // (cot cu cua Widget Settings Modal truoc day) chi la fallback
          // neu avatar_url NULL. Sau commit 12a2e504, Widget Settings Modal
          // khong ghi logo_url nua nen cac row moi co logo_url = NULL.
          // Cac row cu co the con logo_url cu -> uu tien avatar_url.
          avatar_url: chatbot.avatar_url || chatbot.logo_url || null,
          theme_color: chatbot.theme_color || '#6366f1',
          is_active: chatbot.is_active,
          // Widget UI customization
          primary_color: chatbot.primary_color || '#6366F1',
          background_color: chatbot.background_color || '#FFFFFF',
          text_color: chatbot.text_color || '#1F2937',
          accent_color: chatbot.accent_color || '#60A5FA',
          // avatar_url (Setting Chatbot) la NGUON CHINH cho logo. logo_url chi
          // la fallback de tuong thich nguoc voi cac row cu. Uu tien avatar_url.
          logo_url: chatbot.avatar_url || chatbot.logo_url || null,
          show_avatar: chatbot.show_avatar !== false,
          position: chatbot.position || 'bottom-right',
          border_radius: chatbot.border_radius ?? 16,
          chat_height: chatbot.chat_height || '600px',
          // Suggested questions - applies to all deployment types
          suggested_questions: chatbot.suggested_questions || [],
          allow_attachments: chatbot.allow_attachments === true,
          // Tuy chinh trang /chat/:id (iFrame + Public Link): an/hien thanh header.
          embed_show_header: chatbot.embed_show_header !== false,
          // CHỈ giữ response_style (kiểu trả lời, không nhạy cảm). KHÔNG trả system_instruction / temperature /
          // max_tokens / ai_model ở API công khai: id chatbot là số tuần tự, ai lặp /chatbot/1..N cũng gom được chỉ
          // dẫn hệ thống (giá sỉ, quy trình nội bộ…) của mọi khách. FE công khai không đọc các trường này (A P1-5).
          response_style: chatbot.response_style || 'friendly',
        },
      });
    } catch (err) {
      console.error('[CustomChatbot] getPublicChatbotById error:', err);
      return res.status(500).json({ success: false, message: err.message });
    }
  }

  async getCustomChatbotConfig(req, res) {
    try {
      const { widgetKey } = req.params;

      // Query chatbot from database
      const chatbot = await chatbotRepository.findChatbotByWidgetKey(widgetKey);

      if (!chatbot) {
        return res.status(404).json({
          success: false,
          message: 'Không tìm thấy chatbot',
        });
      }

      const { resourceIsLocked } = await import('../utils/topupLockGate.util.js');
      if (await resourceIsLocked('chatbots', chatbot.id)) {
        return res.status(503).json({
          success: false,
          message: 'Chatbot tạm ngừng do hết hạn slot mua thêm',
          code: 'RESOURCE_LOCKED',
        });
      }

      return res.json({
        success: true,
        data: {
          widgetKey: chatbot.widget_key,
          name: chatbot.name,
          welcomeMessage: chatbot.greeting_msg || chatbot.welcome_message || 'Xin chào! Tôi có thể giúp gì cho bạn?',
          description: chatbot.description,
          // avatar_url (Setting Chatbot) la NGUON CHINH cho logo. logo_url
          // (cot cu cua Widget Settings Modal) chi la fallback de tuong thich
          // nguoc voi row cu. Uu tien avatar_url.
          avatarUrl: chatbot.avatar_url || chatbot.logo_url || null,
          logoUrl: chatbot.avatar_url || chatbot.logo_url || null,
          primaryColor: chatbot.primary_color || '#6366F1',
          backgroundColor: chatbot.background_color || '#FFFFFF',
          textColor: chatbot.text_color || '#1F2937',
          accentColor: chatbot.accent_color || '#60A5FA',
          themeColor: chatbot.theme_color || '#6366F1',
          showAvatar: chatbot.show_avatar !== false,
          suggestedQuestions: chatbot.suggested_questions || [],
          position: chatbot.position || 'bottom-right',
          borderRadius: chatbot.border_radius ?? 16,
          launcherLabel: chatbot.launcher_label || '',
          allowAttachments: chatbot.allow_attachments === true,
          // Tu dong mo khung chat sau 2s (widget.js quyet dinh 1 lan/phien).
          autoOpen: chatbot.widget_auto_open === true,
          // Không trả systemInstruction / temperature / maxTokens / aiModel ở config công khai (A P1-5) —
          // widget.js chỉ đọc màu/giao diện, không dùng các trường này.
          responseStyle: chatbot.response_style || 'friendly',
        },
      });
    } catch (err) {
      console.error('[CustomChatbot] Config error:', err);
      return res.status(500).json({ success: false, message: err.message });
    }
  }

  /**
   * Shared gates + store for public chat attachments.
   * Order: allow_attachments → RESOURCE_LOCKED → credit → write disk.
   * (publicUploadLimiter runs as middleware before this.)
   */
  async _uploadPublicAttachmentCore(req, res, chatbot) {
    if (!chatbot) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy chatbot' });
    }
    if (chatbot.allow_attachments !== true) {
      return res.status(403).json({
        success: false,
        message: 'Chatbot này không nhận tệp đính kèm',
        code: 'ATTACHMENTS_DISABLED',
      });
    }

    const { resourceIsLocked } = await import('../utils/topupLockGate.util.js');
    if (await resourceIsLocked('chatbots', chatbot.id)) {
      return res.status(503).json({
        success: false,
        message: 'Chatbot tạm ngừng do hết hạn slot mua thêm',
        code: 'RESOURCE_LOCKED',
      });
    }

    const creditPrep = await preparePublicChatCredit(chatbot.id_user);
    if (creditPrep.blocked) {
      return res.status(402).json({
        success: false,
        message: VISITOR_CHAT_UNAVAILABLE_MESSAGE,
        code: 'AI_CREDIT_EXHAUSTED',
      });
    }

    if (!req.file) {
      return res.status(400).json({ success: false, message: 'Không có file được tải lên' });
    }

    await consumeWidgetUploadBytes({
      ip: req.ip || req.socket?.remoteAddress,
      chatbotId: chatbot.id,
      bytes: req.file.size,
    });

    const sessionId = String(req.body?.sessionId || req.body?.session_id || '').trim();
    if (!sessionId) {
      return res.status(400).json({ success: false, message: 'sessionId is required' });
    }

    const stored = await chatAttachmentService.storeChatFile({
      buffer: req.file.buffer,
      originalName: req.file.originalname,
      mimetype: req.file.mimetype,
      ownerUserId: chatbot.id_user,
      chatbotId: chatbot.id,
      bind: { sid: sessionId },
      source: chatAttachmentService.CHAT_ATTACHMENT_SOURCES.WEB,
    });

    const { _key, ...clientPayload } = stored;
    return res.status(201).json({ success: true, data: clientPayload });
  }

  async uploadPublicChatAttachment(req, res) {
    try {
      const { widgetKey } = req.params;
      const chatbot = await chatbotRepository.findChatbotByWidgetKey(widgetKey);
      return await this._uploadPublicAttachmentCore(req, res, chatbot);
    } catch (err) {
      console.error('[ChatAttachment] public upload error:', err);
      return res.status(err.status || 500).json({
        success: false,
        message: err.message || 'Không thể tải file lên',
      });
    }
  }

  async uploadPublicChatAttachmentById(req, res) {
    try {
      const { chatbotId } = req.params;
      const chatbot = await resolvePublicChatbotParam(chatbotId);
      return await this._uploadPublicAttachmentCore(req, res, chatbot);
    } catch (err) {
      console.error('[ChatAttachment] public upload by id error:', err);
      return res.status(err.status || 500).json({
        success: false,
        message: err.message || 'Không thể tải file lên',
      });
    }
  }

  async _deletePublicAttachmentCore(req, res, chatbot) {
    if (!chatbot) {
      return res.status(404).json({ success: false, message: 'Chatbot không tồn tại' });
    }
    const sessionId = String(req.body?.sessionId || req.body?.session_id || req.query?.sessionId || req.query?.session_id || '').trim();
    const ref = req.body?.ref || req.query?.ref || req.params?.ref;
    if (!sessionId) {
      return res.status(400).json({ success: false, message: 'sessionId is required' });
    }
    if (!ref) {
      return res.status(400).json({ success: false, message: 'ref is required' });
    }

    await chatAttachmentService.deleteChatAttachment({
      ref,
      chatbotId: chatbot.id,
      bind: { sid: sessionId },
      ownerUserId: chatbot.id_user,
    });

    return res.json({ success: true, message: 'Đã xóa tệp đính kèm' });
  }

  async deletePublicChatAttachment(req, res) {
    try {
      const { widgetKey } = req.params;
      const chatbot = await chatbotRepository.findChatbotByWidgetKey(widgetKey);
      return await this._deletePublicAttachmentCore(req, res, chatbot);
    } catch (err) {
      console.error('[ChatAttachment] public delete error:', err);
      return res.status(err.status || 500).json({
        success: false,
        message: err.message || 'Không thể xóa tệp đính kèm',
      });
    }
  }

  async deletePublicChatAttachmentById(req, res) {
    try {
      const { chatbotId } = req.params;
      const chatbot = await resolvePublicChatbotParam(chatbotId);
      return await this._deletePublicAttachmentCore(req, res, chatbot);
    } catch (err) {
      console.error('[ChatAttachment] public delete by id error:', err);
      return res.status(err.status || 500).json({
        success: false,
        message: err.message || 'Không thể xóa tệp đính kèm',
      });
    }
  }

  // ── Custom Chatbots (Studio) ──────────────────────────────────────

  async getCustomChatbot(req, res) {
    try {
      const { chatbotId } = req.params;
      const userId = resolveWorkspaceOwnerId(req.user);
      const chatbot = await chatbotRepository.findChatbotById(chatbotId, userId);

      if (!chatbot) {
        return res.status(404).json({ success: false, message: 'Chatbot not found' });
      }

      await withWidgetKeys([chatbot]);
      return res.json({ success: true, data: chatbot });
    } catch (err) {
      return res.status(500).json({ success: false, message: err.message });
    }
  }

  async listCustomChatbots(req, res) {
    try {
      const { origin } = req.query;
      const userId = resolveWorkspaceOwnerId(req.user);

      if (origin === 'shared' || origin === 'shared_with_me') {
        // Get chatbots received from others (origin = 'shared')
        const chatbots = await chatbotRepository.listChatbotsByUser(userId, 'shared');
        return res.json({ success: true, data: await withWidgetKeys(chatbots) });
      }

      if (origin === 'marketplace_purchased') {
        // Get chatbots purchased from marketplace (origin = 'marketplace_purchased')
        const chatbots = await chatbotRepository.listChatbotsByUser(userId, 'marketplace_purchased');
        return res.json({ success: true, data: await withWidgetKeys(chatbots) });
      }

      if (origin === 'self_created') {
        // Get self-created chatbots (origin = 'self_created')
        const chatbots = await chatbotRepository.listChatbotsByUser(userId, 'self_created');
        return res.json({ success: true, data: await withWidgetKeys(chatbots) });
      }

      // Default: return all chatbots
      const chatbots = await chatbotRepository.listChatbotsByUser(userId);
      return res.json({ success: true, data: await withWidgetKeys(chatbots) });
    } catch (err) {
      return res.status(500).json({ success: false, message: err.message });
    }
  }

  async createCustomChatbot(req, res) {
    try {
      const ownerUserId = resolveWorkspaceOwnerId(req.user);
      // Trần chatbot của gói (+ slot mua thêm còn hạn) — MỘT hàm dùng chung với clone khi chia sẻ và mua Marketplace
      // (services/ai/chatbotSlot.service.js). Nghĩa số 0/NULL/-1 theo normalizeCeiling (topupLock.service.js): NULL/-1 =
      // không giới hạn, 0 = không được tạo (gói Tùy chọn khách chọn 0 chatbot), không có gói = 0 (khách thường không tới
      // được đây: chatbot.routes.js router.use(requireActivePlan)). Super admin bỏ qua trần như mọi tài nguyên khác.
      await assertChatbotSlotAvailable(ownerUserId, { roleCode: req.user?.role });

      const crypto = await import('crypto');
      const widgetKey = crypto.randomUUID().split('-')[0];
      const chatbot = await chatbotRepository.createChatbot(ownerUserId, {
        ...req.body,
        widget_key: widgetKey,
      });
      await logWorkspace(getWorkspaceAuditContext(req), AUDIT_ACTIONS.CHATBOT_CREATED, AUDIT_ENTITY_TYPES.CHATBOT, chatbot.id, { name: chatbot.name });
      return res.status(201).json({ success: true, data: chatbot });
    } catch (err) {
      if (err?.code === CHATBOT_LIMIT_EXCEEDED_CODE) {
        return res.status(403).json({
          success: false,
          message: err.message,
          code: CHATBOT_LIMIT_EXCEEDED_CODE,
          used: err.used,
          limit: err.limit,
          upgradeRequired: true,
        });
      }
      return res.status(500).json({ success: false, message: err.message });
    }
  }

  async updateCustomChatbot(req, res) {
    try {
      const { chatbotId } = req.params;
      const id = parseInt(chatbotId);
      const userId = resolveWorkspaceOwnerId(req.user);

      if (isNaN(id)) {
        return res.status(400).json({ success: false, message: 'Invalid chatbot ID' });
      }

      // Sau khi share chuyển sang clone, chỉ owner mới có quyền chỉnh sửa.
      const existing = await chatbotRepository.findChatbotById(id, userId);
      if (!existing) {
        return res.status(404).json({ success: false, message: 'Chatbot not found' });
      }
      const updatePayload = { ...req.body };
      // widget_key do máy chủ cấp (tạo bot / ensureWidgetKey / công tắc id số), KHÔNG nhận từ client: người dùng đặt được khoá tuỳ ý
      // (vd `chatbot_<id bot người khác>`) thì `resolveWidgetForChatbot` tra/tạo `web_widget_configs` theo khoá đó mà không lọc chủ.
      // Giao diện vẫn gửi lại đúng khoá hiện tại — bỏ qua im lặng, không lỗi.
      delete updatePayload.widget_key;
      if (req.body.reply_limit_config !== undefined) {
        try {
          updatePayload.reply_limit_config = normalizeChatbotReplyLimitConfig(
            req.body.reply_limit_config,
            { strict: true }
          );
        } catch (validationError) {
          return res.status(400).json({
            success: false,
            message: validationError.message,
            code: 'CHATBOT_REPLY_LIMIT_INVALID',
          });
        }
      }

      if (req.body.active_hours !== undefined) {
        try {
          updatePayload.active_hours = normalizeChatbotActiveHours(
            req.body.active_hours,
            { strict: true }
          );
          updatePayload.active_hours_set = true;
        } catch (validationError) {
          return res.status(400).json({
            success: false,
            message: validationError.message,
            code: 'CHATBOT_ACTIVE_HOURS_INVALID',
          });
        }
      }

      // Clamp ai_model theo plan cua user (resolveAllowedModel tra fallback neu
      // model bi plan chan). Ap dung cho ca repo updateCustomChatbots lan
      // chatbot_settings sync -> custom_chatbots va chatbot_settings luon
      // dong bo ve model.
      if (req.body.ai_model !== undefined) {
        try {
          updatePayload.ai_model = await resolveAllowedModel(userId, req.body.ai_model);
        } catch (modelErr) {
          return res.status(400).json({
            success: false,
            message: `ai_model khong hop le: ${modelErr.message}`,
            code: 'CHATBOT_AI_MODEL_INVALID',
          });
        }
      }

      // Clamp response_style: cac gia tri hop le. Neu khong hop le -> bo qua
      // (giua nguyen gia tri cu) thay vi ghi gia tri sai vao DB.
      const ALLOWED_RESPONSE_STYLES = ['friendly', 'professional', 'casual', 'empathetic', 'concise', 'creative'];
      if (req.body.response_style !== undefined
          && !ALLOWED_RESPONSE_STYLES.includes(req.body.response_style)) {
        return res.status(400).json({
          success: false,
          message: `response_style khong hop le: ${req.body.response_style}`,
          code: 'CHATBOT_RESPONSE_STYLE_INVALID',
        });
      }

      // launcher_label: nhan keu goi mo chat tren widget script embed.
      // null tu client nghia la "xoa nhan" -> chuan hoa thanh '' TRUOC khi vao repo,
      // vi repo dung COALESCE($n, launcher_label) va COALESCE(NULL, x) = x (khong xoa duoc).
      if (req.body.launcher_label !== undefined) {
        const rawLabel = req.body.launcher_label === null ? '' : req.body.launcher_label;
        const trimmedLabel = typeof rawLabel === 'string' ? rawLabel.trim() : String(rawLabel).trim();
        if (trimmedLabel.length > 40) {
          return res.status(400).json({
            success: false,
            message: 'Nhãn nút mở chat tối đa 40 ký tự',
            code: 'CHATBOT_LAUNCHER_LABEL_TOO_LONG',
          });
        }
        updatePayload.launcher_label = trimmedLabel;
      }

      // embed_size: chieu cao ma nhung iFrame. Gia tri la nam ngoai ba muc -> 400
      // (CHECK DB cung chan, nhung tra 400 ro rang thay vi 500).
      if (req.body.embed_size !== undefined
          && !['small', 'medium', 'large'].includes(req.body.embed_size)) {
        return res.status(400).json({
          success: false,
          message: `embed_size khong hop le: ${req.body.embed_size}`,
          code: 'CHATBOT_EMBED_SIZE_INVALID',
        });
      }

      const updated = await chatbotRepository.updateChatbot(id, userId, updatePayload);

      if (!updated) {
        return res.status(404).json({ success: false, message: 'Chatbot not found' });
      }
      await logWorkspace(getWorkspaceAuditContext(req), AUDIT_ACTIONS.CHATBOT_UPDATED, AUDIT_ENTITY_TYPES.CHATBOT, id, { name: updated.name });

      if (updatePayload.reply_limit_config !== undefined) {
        chatbotRateLimitService.invalidateChatbotConfigCache(id);
      }

      // Không còn đồng bộ AI settings sang chatbot_settings theo kênh: các kênh đọc thẳng
      // cấu hình chatbot được gán (custom_chatbots); dòng kênh cũ chỉ còn là dự phòng.

      return res.json({
        success: true,
        data: updated,
      });
    } catch (err) {
      console.error('[CustomChatbot] updateCustomChatbot error:', err);
      return res.status(500).json({ success: false, message: err.message });
    }
  }

  /**
   * PUT /custom-chatbots/:chatbotId/public-numeric-id  — body `{ enabled: boolean }`.
   * Chủ bot (hoặc nhân viên có quyền chatbots_manage) bật/tắt link công khai theo id số (/chat/<id>) cho TỪNG bot.
   * Tắt: link/mã nhúng dùng id số cũ ngừng chạy, bot chỉ chat công khai qua khoá (widget_key — tự đổi sang khoá ngẫu nhiên nếu đang là
   * dạng `chatbot_<số>`). Phản hồi trả khoá mới để giao diện cập nhật ngay. Bot không thuộc chủ → 404.
   */
  async setPublicNumericId(req, res) {
    try {
      const rawId = String(req.params.chatbotId ?? '');
      if (!/^\d+$/.test(rawId)) {
        return res.status(400).json({ success: false, message: 'Invalid chatbot ID' });
      }
      const id = Number(rawId);
      const userId = resolveWorkspaceOwnerId(req.user);
      const enabled = req.body?.enabled;
      if (typeof enabled !== 'boolean') {
        return res.status(400).json({
          success: false,
          message: 'enabled phải là true hoặc false',
          code: 'CHATBOT_PUBLIC_NUMERIC_ID_INVALID',
        });
      }

      const updated = await chatbotRepository.setAllowPublicNumericId(id, userId, enabled);
      if (!updated) {
        return res.status(404).json({ success: false, message: 'Chatbot not found' });
      }
      await logWorkspace(
        getWorkspaceAuditContext(req),
        AUDIT_ACTIONS.CHATBOT_UPDATED,
        AUDIT_ENTITY_TYPES.CHATBOT,
        id,
        { allow_public_numeric_id: updated.allow_public_numeric_id }
      );
      return res.json({
        success: true,
        data: {
          allow_public_numeric_id: updated.allow_public_numeric_id,
          widget_key: updated.widget_key,
        },
      });
    } catch (err) {
      console.error('[CustomChatbot] setPublicNumericId error:', err);
      return res.status(500).json({ success: false, message: err.message });
    }
  }

  async deleteCustomChatbot(req, res) {
    try {
      const { chatbotId } = req.params;
      const id = parseInt(chatbotId);
      const userId = resolveWorkspaceOwnerId(req.user);

      if (isNaN(id)) {
        return res.status(400).json({ success: false, message: 'Invalid chatbot ID' });
      }

      // Only owner can delete
      const chatbot = await chatbotRepository.findChatbotById(id, userId);
      if (!chatbot) {
        return res.status(404).json({ success: false, message: 'Chatbot not found' });
      }

      const deleted = await chatbotRepository.deleteChatbot(id, userId);

      if (!deleted) {
        return res.status(404).json({ success: false, message: 'Chatbot not found' });
      }
      await logWorkspace(getWorkspaceAuditContext(req), AUDIT_ACTIONS.CHATBOT_DELETED, AUDIT_ENTITY_TYPES.CHATBOT, id, {});

      await chatbotChannelRepository.deactivateAllForChatbot(id);

      // Luôn tắt dòng Zalo của CHÍNH chatbot này (không chờ tới lúc chủ hết chatbot): hội thoại Zalo đã ghim
      // chatbot vừa xoá không được tiếp tục gọi AI + trừ credit (A P1-4).
      await chatbotZaloAccountRepository.disableForChatbot(userId, id);

      const remainingActive = await chatbotRepository.countActiveChatbotsByUser(userId);
      if (remainingActive === 0) {
        await chatbotRepository.disableAllSettingsForUser(userId);
        await chatbotZaloAccountRepository.disableAllForUser(userId);
      }

      return res.json({
        success: true,
        message: 'Chatbot deleted',
      });
    } catch (err) {
      console.error('[CustomChatbot] deleteCustomChatbot error:', err);
      return res.status(500).json({ success: false, message: err.message });
    }
  }

  async chatWithCustomChatbot(req, res) {
    let ownerUserIdForNotice = null;
    try {
      const { widgetKey } = req.params;
      const { message, history, sessionId, attachments } = req.body;

      // Chặn trước mọi việc tốn DB/AI: tin quá dài là đường đốt tiền Gemini (A P0-4).
      const messageError = validatePublicChatMessage(message);
      if (messageError) {
        return res.status(messageError.status).json(messageError.body);
      }

      if (!message?.trim() && !(Array.isArray(attachments) && attachments.length)) {
        return res.status(400).json({ success: false, message: 'message is required' });
      }

      // Get chatbot settings by widget_key from database
      const chatbot = await chatbotRepository.findChatbotByWidgetKey(widgetKey);

      if (!chatbot) {
        return res.status(404).json({ success: false, message: 'Không tìm thấy chatbot' });
      }
      ownerUserIdForNotice = chatbot.id_user;

      {
        const { resourceIsLocked } = await import('../utils/topupLockGate.util.js');
        if (await resourceIsLocked('chatbots', chatbot.id)) {
          return res.status(503).json({
            success: false,
            message: 'Chatbot tạm ngừng do hết hạn slot mua thêm',
            code: 'RESOURCE_LOCKED',
          });
        }
      }

      const clientSessionId = String(sessionId || '').trim();
      const visitorKey = clientSessionId
        || `widget_${widgetKey}_${String(req.ip || 'anon').slice(0, 64)}`;

      // Kiểm tra khung giờ hoạt động trước checkBeforeAi (ngoài giờ không ăn bộ đếm rate limit)
      const activeHoursCheck = await chatbotActiveHoursService.checkBeforeAi({
        activeHours: chatbot.active_hours,
        repliesEnabled: chatbot.replies_enabled,
        channel: 'web',
        chatbotId: chatbot.id,
        senderKey: visitorKey,
      });

      if (activeHoursCheck.allowed) {
        // Trần theo IP + chatbot và tổng ngày/chatbot — client đổi sessionId mỗi request cũng không né được (A P0-4).
        const capped = await checkPublicVisitorCaps(req, chatbot);
        if (capped) return res.status(capped.status).json(capped.body);

        const rate = await chatbotRateLimitService.checkBeforeAi({
          channel: 'web',
          ownerUserId: chatbot.id_user,
          chatbotId: chatbot.id,
          senderKey: visitorKey,
        });
        if (!rate.allowed) {
          const content = rate.shouldNotify ? rate.staticReply : null;
          if (rate.shouldNotify) {
            await chatbotRateLimitService.markRateLimitNotified({
              channel: 'web',
              ownerUserId: chatbot.id_user,
              chatbotId: chatbot.id,
              senderKey: visitorKey,
              reason: rate.reason,
            });
          }
          return res.json({
            success: true,
            data: {
              role: 'assistant',
              content,
              created_at: new Date().toISOString(),
              rateLimited: true,
              reason: rate.reason,
            },
          });
        }
      }

      let conversation = null;
      if (clientSessionId) {
        const widgetConfig = await chatbotRepository.resolveWidgetForChatbot(chatbot, { create: true });
        if (widgetConfig) {
          conversation = await chatbotRepository.getOrCreateWebChatConversation({
            userId: chatbot.id_user,
            widgetConfigId: widgetConfig.id,
            sessionId: clientSessionId,
          });
        }
      }

      // Handoff: if owner paused AI for this webchat session, do not call Gemini.
      if (conversation && await unifiedInboxRepository.isAiPaused(conversation.id, 'webchat')) {
        return res.json({
          success: true,
          data: {
            role: 'assistant',
            content: HANDOFF_VISITOR_ACK,
            created_at: new Date().toISOString(),
            sessionId: clientSessionId,
            aiPaused: true,
          },
        });
      }

      const creditPrep = await preparePublicChatCredit(chatbot.id_user);
      if (creditPrep.blocked) {
        return res.json(publicChatbotCreditBlockedResponse());
      }

      const currentAttachments = Array.isArray(attachments) ? attachments : [];
      if (currentAttachments.length && !clientSessionId) {
        return res.status(400).json({
          success: false,
          message: 'sessionId is required when sending attachments',
        });
      }
      const userContent = String(message || '').trim()
        || (currentAttachments.length ? '[Đính kèm]' : '');
      const attachmentBind = clientSessionId
        ? { chatbotId: chatbot.id, sid: clientSessionId }
        : null;

      let storedAttachments = [];
      if (currentAttachments.length && attachmentBind) {
        storedAttachments = chatAttachmentService.enrichAttachmentsForStorage(
          currentAttachments,
          attachmentBind
        );
      }

      if (conversation) {
        await chatbotRepository.addWebChatMessage(conversation.id, chatbot.id_user, {
          role: 'visitor',
          content: userContent,
          attachments: storedAttachments,
        });

        if (storedAttachments.length > 0) {
          await chatAttachmentService.promoteChatAttachments(storedAttachments);
        }

        await chatbotRepository.maybeSetWebChatVisitorNameFromMessage(
          conversation.id,
          userContent
        ).catch(() => {});

        sseService.broadcast(String(chatbot.id_user), 'inbox:new_message', {
          conversationId: conversation.id,
          conversationType: 'webchat',
          // PLAN_VA_BAT_TAT_AI_2026-09-28 PR-B (mục 7): FE (InboxOutboxPage.jsx) đọc `data.type`,
          // không phải `conversationType` — thiếu field này thì hội thoại web mới (chưa có trong
          // danh sách) bị FE gán nhầm mặc định 'zalo_personal', đọc nhầm sang bảng Zalo.
          type: 'webchat',
          channel: 'web',
          message: userContent,
          senderName: 'Khách',
          timestamp: new Date().toISOString(),
        });

        sseService.broadcast(String(chatbot.id_user), 'inbox:unread_change', {
          conversationId: conversation.id,
          conversationType: 'webchat',
          change: 1,
        });
      }

      // Xử lý phản hồi ngoài giờ: chỉ trả sau khi tin khách đã được lưu vào hộp thư
      if (!activeHoursCheck.allowed) {
        const content = activeHoursCheck.shouldNotify ? activeHoursCheck.staticReply : null;
        if (activeHoursCheck.shouldNotify) {
          await chatbotActiveHoursService.markNotified({
            channel: 'web',
            chatbotId: chatbot.id,
            senderKey: visitorKey,
            activeHours: chatbot.active_hours,
          });
          if (conversation && content) {
            await chatbotRepository.addWebChatMessage(conversation.id, chatbot.id_user, {
              role: 'assistant',
              content,
              // `addWebChatMessage` nhận `metadata` (không có tham số replySource) — nhãn để bản tin tuần không đếm câu tĩnh này là "AI trả lời" (EXTRA-A5).
              metadata: { source: AI_OUTSIDE_HOURS_SOURCE },
            });
          }
        }
        return res.json({
          success: true,
          data: {
            role: 'assistant',
            content,
            created_at: new Date().toISOString(),
            rateLimited: true,
            reason: activeHoursCheck.reason,
          },
        });
      }

      const extractedContacts = extractContacts(userContent);
      let contactAck = null;
      if (extractedContacts.length > 0) {
        const ownerContact = await chatbotContactAlertRepository.getOwnerContact(chatbot.id_user);
        contactAck = buildContactAck(extractedContacts, ownerContact);
      }

      // `history` do client tự khai → làm sạch (≤ 10 tin × ≤ 1.000 ký tự, chỉ user/assistant, bỏ tin cuối trùng tin hiện tại).
      const fullHistory = [
        ...sanitizePublicChatHistory(history, userContent),
        { role: 'user', content: userContent, attachments: currentAttachments },
      ];

      const result = await customChatService.chat({
        history: fullHistory,
        chatbotId: chatbot.id,
        userId: chatbot.id_user,
        systemInstruction: chatbot.system_instruction,
        extraSystemNote: contactAck?.note || null,
        responseStyle: chatbot.response_style,
        temperature: chatbot.temperature || 0.7,
        maxTokens: chatbot.max_tokens || 2048,
        attachments: currentAttachments,
        attachmentBind,
      });

      let content = result.content;
      if (contactAck?.footer) {
        content = `${content.trim()}\n\n${contactAck.footer}`;
      }

      // PLAN_VA_BAT_TAT_AI_2026-09-28 PR-A (mục 2): AI vừa soạn xong (customChatService.chat ở
      // trên có thể mất vài giây) — kiểm lại tạm dừng NGAY TRƯỚC KHI lưu/trả câu trả lời, không
      // chỉ trước khi gọi. Chủ nhảy vào đúng lúc AI đang soạn thì bot không được chen vào; trả
      // ĐÚNG hình dạng JSON của nhánh tạm dừng sẵn có ở trên, không lưu câu AI vào webchat_messages.
      // Không đổi vị trí trừ credit — lượt AI đã gọi (Gemini đã trả lời) vẫn tính 1 credit như cũ.
      const pausedAfterAi = conversation && await unifiedInboxRepository.isAiPaused(conversation.id, 'webchat');

      if (conversation && !pausedAfterAi) {
        await chatbotRepository.addWebChatMessage(conversation.id, chatbot.id_user, {
          role: 'assistant',
          content: content,
        });
      }

      await chargePublicChatCredit(chatbot.id_user, creditPrep.creditContext, 'chatbot_public_widget');

      if (pausedAfterAi) {
        return res.json({
          success: true,
          data: {
            role: 'assistant',
            content: HANDOFF_VISITOR_ACK,
            created_at: new Date().toISOString(),
            sessionId: clientSessionId,
            aiPaused: true,
          },
        });
      }

      return res.json({
        success: true,
        data: {
          role: 'assistant',
          content: content,
          created_at: new Date().toISOString(),
          sessionId: clientSessionId || undefined,
        },
      });
    } catch (err) {
      if (isAiTokenLimitError(err)) {
        console.warn('[CustomChatbot] Public widget AI token quota exhausted');
        notifyOwnerPublicChatUnavailable(ownerUserIdForNotice, AI_UNAVAILABLE_REASON.TOKEN_LIMIT);
        return res.json(publicChatbotFallback());
      }
      console.error('[CustomChatbot] Chat error:', err, err?.providerMessage ? `| Google: ${err.providerMessage}` : '');
      return res.status(err.status || 500).json(buildPublicChatErrorBody(err));
    }
  }

  // Chat with chatbot by ID (not widgetKey) - for PublicChatbotPage
  async chatWithCustomChatbotById(req, res) {
    let visitorSessionId = null;
    let conversation = null;
    let chatbotUserId = null;
    try {
      const { chatbotId } = req.params;

      // Chặn trước mọi việc tốn DB/AI (A P0-4) — xem chatWithCustomChatbot.
      const messageError = validatePublicChatMessage(req.body?.message);
      if (messageError) {
        return res.status(messageError.status).json(messageError.body);
      }

      const chatbot = await resolvePublicChatbotParam(chatbotId);

      if (!chatbot) {
        return res.status(404).json({ success: false, message: 'Không tìm thấy chatbot' });
      }
      chatbotUserId = chatbot.id_user;

      {
        const { resourceIsLocked } = await import('../utils/topupLockGate.util.js');
        if (await resourceIsLocked('chatbots', chatbot.id)) {
          return res.status(503).json({
            success: false,
            message: 'Chatbot tạm ngừng do hết hạn slot mua thêm',
            code: 'RESOURCE_LOCKED',
          });
        }
      }

      const { message, history, sessionId, attachments } = req.body;

      if (!message?.trim() && !(Array.isArray(attachments) && attachments.length)) {
        return res.status(400).json({ success: false, message: 'message is required' });
      }

      const currentAttachments = Array.isArray(attachments) ? attachments : [];
      const clientSessionId = String(sessionId || '').trim();
      if (currentAttachments.length && !clientSessionId) {
        return res.status(400).json({
          success: false,
          message: 'sessionId is required when sending attachments',
        });
      }
      // Prefer client-stable sessionId (PublicChatbotPage localStorage). Fallback is last resort.
      visitorSessionId = clientSessionId || `pub_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      const userContent = String(message || '').trim()
        || (currentAttachments.length ? '[Đính kèm]' : '');
      const attachmentBind = { chatbotId: chatbot.id, sid: visitorSessionId };

      let storedAttachments = [];
      if (currentAttachments.length) {
        storedAttachments = chatAttachmentService.enrichAttachmentsForStorage(
          currentAttachments,
          attachmentBind
        );
      }

      // Kiểm tra khung giờ hoạt động trước checkBeforeAi
      const activeHoursCheck = await chatbotActiveHoursService.checkBeforeAi({
        activeHours: chatbot.active_hours,
        repliesEnabled: chatbot.replies_enabled,
        channel: 'web',
        chatbotId: chatbot.id,
        senderKey: visitorSessionId,
      });

      if (activeHoursCheck.allowed) {
        // Trần theo IP + chatbot và tổng ngày/chatbot — client đổi sessionId mỗi request cũng không né được (A P0-4).
        const capped = await checkPublicVisitorCaps(req, chatbot);
        if (capped) return res.status(capped.status).json(capped.body);

        // Không có sessionId thì khoá người gửi theo IP + chatbot (trước: `visitorSessionId` ngẫu nhiên mỗi request → trần
        // 8/phút - 50/ngày không bao giờ chạm). `visitorSessionId` vẫn ngẫu nhiên: nó định danh hội thoại, không phải bộ đếm.
        const limitSenderKey = buildPublicVisitorSenderKey({
          clientSessionId,
          chatbotId: chatbot.id,
          ipKey: getPublicChatIpKey(req),
        });
        const rate = await chatbotRateLimitService.checkBeforeAi({
          channel: 'web',
          ownerUserId: chatbotUserId,
          chatbotId: chatbot.id,
          senderKey: limitSenderKey,
        });
        if (!rate.allowed) {
          const content = rate.shouldNotify ? rate.staticReply : null;
          if (rate.shouldNotify) {
            await chatbotRateLimitService.markRateLimitNotified({
              channel: 'web',
              ownerUserId: chatbotUserId,
              chatbotId: chatbot.id,
              senderKey: limitSenderKey,
              reason: rate.reason,
            });
          }
          return res.json({
            success: true,
            data: {
              role: 'assistant',
              content,
              created_at: new Date().toISOString(),
              sessionId: visitorSessionId,
              rateLimited: true,
              reason: rate.reason,
            },
          });
        }
      }

      const creditPrep = await preparePublicChatCredit(chatbotUserId);
      if (creditPrep.blocked) {
        return res.json(publicChatbotCreditBlockedResponse({ sessionId: visitorSessionId }));
      }

      // One deterministic widget per chatbot (custom_chatbots.widget_key)
      const widgetConfig = await chatbotRepository.resolveWidgetForChatbot(chatbot, { create: true });

      if (widgetConfig) {
        conversation = await chatbotRepository.getOrCreateWebChatConversation({
          userId: chatbot.id_user,
          widgetConfigId: widgetConfig.id,
          sessionId: visitorSessionId,
        });
      }

      // Save visitor message
      if (conversation) {
        await chatbotRepository.addWebChatMessage(conversation.id, chatbot.id_user, {
          role: 'visitor',
          content: userContent,
          attachments: storedAttachments,
        });

        if (storedAttachments.length > 0) {
          await chatAttachmentService.promoteChatAttachments(storedAttachments);
        }

        // Prefer first visitor snippet as display name when still generic
        await chatbotRepository.maybeSetWebChatVisitorNameFromMessage(
          conversation.id,
          userContent
        ).catch(() => {});

    // Broadcast SSE for real-time update
    sseService.broadcast(String(chatbot.id_user), 'inbox:new_message', {
      conversationId: conversation.id,
      conversationType: 'webchat',
      // PLAN_VA_BAT_TAT_AI_2026-09-28 PR-B (mục 7): xem chú thích ở chatWithCustomChatbot — FE đọc
      // `data.type`, không phải `conversationType`.
      type: 'webchat',
      channel: 'web',
      message: userContent,
      senderName: 'Khách',
      timestamp: new Date().toISOString(),
    });

    // Broadcast unread count change
    sseService.broadcast(String(chatbot.id_user), 'inbox:unread_change', {
      conversationId: conversation.id,
      conversationType: 'webchat',
      change: 1,
    });
      }

      // Xử lý phản hồi ngoài giờ (Chỗ 8): chỉ trả sau khi tin khách đã được lưu vào hộp thư
      if (!activeHoursCheck.allowed) {
        const content = activeHoursCheck.shouldNotify ? activeHoursCheck.staticReply : null;
        if (activeHoursCheck.shouldNotify) {
          await chatbotActiveHoursService.markNotified({
            channel: 'web',
            chatbotId: chatbot.id,
            senderKey: visitorSessionId,
            activeHours: chatbot.active_hours,
          });
          if (conversation && content) {
            await chatbotRepository.addWebChatMessage(conversation.id, chatbot.id_user, {
              role: 'assistant',
              content,
              // `addWebChatMessage` nhận `metadata` (không có tham số replySource) — nhãn để bản tin tuần không đếm câu tĩnh này là "AI trả lời" (EXTRA-A5).
              metadata: { source: AI_OUTSIDE_HOURS_SOURCE },
            });
          }
        }
        return res.json({
          success: true,
          data: {
            role: 'assistant',
            content,
            created_at: new Date().toISOString(),
            sessionId: visitorSessionId,
            rateLimited: true,
            reason: activeHoursCheck.reason,
          },
        });
      }

      // Handoff: owner took over — skip AI (no credit charge)
      if (conversation && await unifiedInboxRepository.isAiPaused(conversation.id, 'webchat')) {
        return res.json({
          success: true,
          data: {
            role: 'assistant',
            content: HANDOFF_VISITOR_ACK,
            created_at: new Date().toISOString(),
            sessionId: visitorSessionId,
            aiPaused: true,
          },
        });
      }

      const extractedContacts = extractContacts(userContent);
      let contactAck = null;
      if (extractedContacts.length > 0) {
        const ownerContact = await chatbotContactAlertRepository.getOwnerContact(chatbot.id_user);
        contactAck = buildContactAck(extractedContacts, ownerContact);
      }

      // `history` do client tự khai → làm sạch (≤ 10 tin × ≤ 1.000 ký tự, chỉ user/assistant, bỏ tin cuối trùng tin hiện tại).
      const fullHistory = [
        ...sanitizePublicChatHistory(history, userContent),
        { role: 'user', content: userContent, attachments: currentAttachments },
      ];

      const result = await customChatService.chat({
        history: fullHistory,
        chatbotId: chatbot.id,
        userId: chatbot.id_user,
        systemInstruction: chatbot.system_instruction,
        extraSystemNote: contactAck?.note || null,
        responseStyle: chatbot.response_style,
        temperature: chatbot.temperature || 0.7,
        maxTokens: chatbot.max_tokens || 2048,
        attachments: currentAttachments,
        attachmentBind,
      });

      let content = result.content;
      if (contactAck?.footer) {
        content = `${content.trim()}\n\n${contactAck.footer}`;
      }

      // PLAN_VA_BAT_TAT_AI_2026-09-28 PR-A (mục 2): kiểm lại tạm dừng NGAY TRƯỚC KHI lưu/trả câu
      // trả lời — xem chú thích đầy đủ ở chatWithCustomChatbot (nhánh widget, cùng khuôn). Không
      // đổi vị trí trừ credit.
      const pausedAfterAi = conversation && await unifiedInboxRepository.isAiPaused(conversation.id, 'webchat');

      // Save assistant response
      if (conversation && !pausedAfterAi) {
        await chatbotRepository.addWebChatMessage(conversation.id, chatbot.id_user, {
          role: 'assistant',
          content: content,
        });
      }

      await chargePublicChatCredit(chatbot.id_user, creditPrep.creditContext, 'chatbot_public_page');

      if (pausedAfterAi) {
        return res.json({
          success: true,
          data: {
            role: 'assistant',
            content: HANDOFF_VISITOR_ACK,
            created_at: new Date().toISOString(),
            sessionId: visitorSessionId,
            aiPaused: true,
          },
        });
      }

      return res.json({
        success: true,
        data: {
          role: 'assistant',
          content: content,
          created_at: new Date().toISOString(),
          sessionId: visitorSessionId,
        },
      });
    } catch (err) {
      if (isAiTokenLimitError(err)) {
        console.warn('[CustomChatbot] Public chatbot AI token quota exhausted');
        notifyOwnerPublicChatUnavailable(chatbotUserId, AI_UNAVAILABLE_REASON.TOKEN_LIMIT);
        if (conversation && chatbotUserId) {
          await chatbotRepository.addWebChatMessage(conversation.id, chatbotUserId, {
            role: 'assistant',
            content: PUBLIC_CHATBOT_FALLBACK_CONTENT,
            // Câu xin lỗi, không phải câu trả lời của AI — bản tin tuần không đếm là "AI trả lời" (G3b, A P1-6).
            metadata: { source: AI_UNAVAILABLE_SOURCE, reason: AI_UNAVAILABLE_REASON.TOKEN_LIMIT },
          }).catch(saveErr => {
            console.warn('[CustomChatbot] Failed to save quota fallback message:', saveErr?.message || saveErr);
          });
        }
        return res.json(publicChatbotFallback({ sessionId: visitorSessionId }));
      }
      console.error('[CustomChatbot] Chat by ID error:', err, err?.providerMessage ? `| Google: ${err.providerMessage}` : '');
      return res.status(500).json(buildPublicChatErrorBody(err));
    }
  }

  /**
   * Khách web (widget nhúng + trang /chat/:id) hỏi tin NHÂN VIÊN TRẢ LỜI TAY mới.
   *
   * Hộp thư gửi tay vào hội thoại web chỉ INSERT dòng role='agent' vào webchat_messages (unifiedInbox.service không có adapter
   * `web` — cố ý: không có "kênh ngoài" để đẩy tới), nên đây là ĐƯỜNG DUY NHẤT tin đó tới khách. Widget hỏi 8 giây/lần khi khung
   * chat mở. Đừng thêm adapter `web` vào Hộp thư rồi bỏ endpoint này.
   *
   * Bảo mật: `sessionId` do client tự sinh và là thứ DUY NHẤT chứng minh "hội thoại này của tôi" — nên
   *  - phiên mới sinh bằng crypto (widget.js / PublicChatbotPage), phiên cũ dạng `sess_<ms>_<9 ký tự>` vẫn dùng được;
   *  - sessionId ngắn hơn PUBLIC_POLL_MIN_SESSION_ID_LENGTH (id kiểu "1", "test" của người tự tích hợp) KHÔNG được đọc → trả rỗng;
   *  - không có hội thoại / sai chatbot / sai phiên đều trả CÙNG một thân `{ messages: [] }` — không phân biệt được để dò phiên;
   *  - chỉ role 'agent' (xem getAgentWebChatMessagesForSession), chỉ trường hiển thị, tối đa PUBLIC_POLL_PAGE_SIZE tin/lượt.
   * Query:  sessionId (bắt buộc), afterId (id tin 'agent' cuối khách đã thấy; bỏ trống = từ đầu).
   * Trả:    { success, data: { messages: [{ id, role:'agent', content, attachments, createdAt }], hasMore } }
   */
  async _getPublicAgentMessagesCore(req, res, chatbot) {
    try {
      const sessionId = typeof req.query?.sessionId === 'string' ? req.query.sessionId.trim() : '';
      if (!sessionId) {
        return res.status(400).json({ success: false, message: 'sessionId is required' });
      }
      const rawAfterId = req.query?.afterId;
      let afterId = '0';
      if (rawAfterId !== undefined && rawAfterId !== null && rawAfterId !== '') {
        if (typeof rawAfterId !== 'string' || !PUBLIC_POLL_AFTER_ID_PATTERN.test(rawAfterId)) {
          return res.status(400).json({ success: false, message: 'afterId không hợp lệ' });
        }
        afterId = rawAfterId;
      }

      if (!chatbot) {
        return res.status(404).json({ success: false, message: 'Không tìm thấy chatbot' });
      }

      const emptyBody = { success: true, data: { messages: [], hasMore: false } };
      if (sessionId.length < PUBLIC_POLL_MIN_SESSION_ID_LENGTH || sessionId.length > PUBLIC_POLL_MAX_SESSION_ID_LENGTH) {
        return res.json(emptyBody);
      }

      // Không tạo widget khi chỉ đọc: chatbot chưa từng có khách chat thì chưa có hội thoại nào để trả.
      const widgetConfig = await chatbotRepository.resolveWidgetForChatbot(chatbot, { create: false });
      if (!widgetConfig) {
        return res.json(emptyBody);
      }

      const { rows, hasMore } = await chatbotRepository.getAgentWebChatMessagesForSession({
        widgetConfigId: widgetConfig.id,
        sessionId,
        afterId,
        limit: PUBLIC_POLL_PAGE_SIZE,
      });

      return res.json({
        success: true,
        data: {
          messages: rows.map((m) => ({
            id: String(m.id),
            role: 'agent',
            content: m.content || '',
            attachments: chatAttachmentService.presentAttachmentsForClient(
              Array.isArray(m.attachments) ? m.attachments : [],
              { includeRef: false }
            ),
            createdAt: m.created_at,
          })),
          hasMore,
        },
      });
    } catch (err) {
      console.error('[CustomChatbot] Get public agent messages error:', err);
      return res.status(500).json({ success: false, message: 'Không tải được tin nhắn' });
    }
  }

  // GET /custom-chatbot/:widgetKey/messages — widget nhúng (widget.js)
  async getPublicAgentMessages(req, res) {
    res.set('Cache-Control', 'no-store'); // poll: không để trình duyệt/CDN giữ lại bản cũ
    try {
      const chatbot = await chatbotRepository.findChatbotByWidgetKey(req.params.widgetKey);
      return await this._getPublicAgentMessagesCore(req, res, chatbot);
    } catch (err) {
      console.error('[CustomChatbot] Get public agent messages (key) error:', err);
      return res.status(500).json({ success: false, message: 'Không tải được tin nhắn' });
    }
  }

  // GET /custom-chatbot/id/:chatbotId/messages — trang /chat/:id (PublicChatbotPage)
  async getPublicAgentMessagesById(req, res) {
    res.set('Cache-Control', 'no-store');
    try {
      const chatbot = await resolvePublicChatbotParam(req.params.chatbotId);
      return await this._getPublicAgentMessagesCore(req, res, chatbot);
    } catch (err) {
      console.error('[CustomChatbot] Get public agent messages (id) error:', err);
      return res.status(500).json({ success: false, message: 'Không tải được tin nhắn' });
    }
  }

  // ── Chatbot Channel Connections ─────────────────────────────────

  /**
   * Get all channel connections for a chatbot
   * GET /ai/chatbot/custom-chatbots/:chatbotId/channels
   */
  async getChatbotChannels(req, res) {
    try {
      const { chatbotId } = req.params;
      const id = parseInt(chatbotId);

      if (isNaN(id)) {
        return res.status(400).json({ success: false, message: 'Invalid chatbot ID' });
      }

      // Verify chatbot belongs to user
      const chatbot = await chatbotRepository.findChatbotById(id, resolveWorkspaceOwnerId(req.user));
      if (!chatbot) {
        return res.status(404).json({ success: false, message: 'Chatbot not found' });
      }

      const channels = await chatbotChannelRepository.findByChatbotId(id);

      // Strip sensitive credentials
      const sanitized = channels.map(ch => ({
        id: ch.id,
        channel_type: ch.channel_type,
        display_name: ch.display_name,
        external_channel_id: ch.external_channel_id,
        is_active: ch.is_active,
        webhook_url: ch.webhook_url,
        connected_at: ch.connected_at,
        last_activity_at: ch.last_activity_at,
      }));

      return res.json({ success: true, data: sanitized });
    } catch (err) {
      console.error('[ChatbotChannel] Get channels error:', err);
      return res.status(500).json({ success: false, message: err.message });
    }
  }

  /**
   * Connect Zalo OA to chatbot
   * POST /ai/chatbot/custom-chatbots/:chatbotId/channels/zalo-oa
   */
  async connectChatbotZaloOA(req, res) {
    try {
      const { chatbotId } = req.params;
      const id = parseInt(chatbotId);

      if (isNaN(id)) {
        return res.status(400).json({ success: false, message: 'Invalid chatbot ID' });
      }

      const ownerId = resolveWorkspaceOwnerId(req.user);
      await assertChannelEntitled({ channel: 'zalo_oa', ownerUserId: ownerId, roleCode: req.user?.role });

      const chatbot = await chatbotRepository.findChatbotById(id, ownerId);
      if (!chatbot) {
        return res.status(404).json({ success: false, message: 'Chatbot not found' });
      }

      const { zalo_app_id, zalo_app_secret, display_name } = req.body;
      if (!zalo_app_id || !zalo_app_secret) {
        return res.status(400).json({ success: false, message: 'App ID và App Secret là bắt buộc' });
      }

      // Get access token from Zalo
      const response = await fetch('https://oauth.zaloapp.com/v4/oa/access_token', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'Client-Id': zalo_app_id,
          'Client-Secret': zalo_app_secret,
        },
        body: 'grant_type=app_credentials',
      });

      const data = await response.json();
      
      if (data.error || !data.access_token) {
        return res.status(400).json({
          success: false,
          message: `Lỗi kết nối Zalo: ${data.message || data.error_description || 'App ID hoặc App Secret không đúng. Vui lòng kiểm tra lại trên Zalo Developer Console.'}`,
        });
      }

      // Generate unique webhook token
      const crypto = await import('crypto');
      const webhookToken = crypto.randomBytes(32).toString('hex');
      const verifyToken = crypto.randomBytes(16).toString('hex');

      // Save channel connection
      const channel = await chatbotChannelRepository.upsertChannel(id, 'zalo_oa', {
        display_name: display_name || 'Zalo OA',
        external_channel_id: zalo_app_id,
        credentials: {
          zalo_app_id,
          zalo_app_secret,
          access_token: data.access_token,
          verify_token: verifyToken,
          token_expires_at: data.expires_in
            ? new Date(Date.now() + data.expires_in * 1000).toISOString()
            : null,
        },
        webhook_token: webhookToken,
        webhook_url: `${process.env.BACKEND_PUBLIC_URL}/api/webhooks/chatbot/zalo-oa/${webhookToken}`,
      });
      await logWorkspace(getWorkspaceAuditContext(req), AUDIT_ACTIONS.CHATBOT_CHANNEL_CONNECTED, AUDIT_ENTITY_TYPES.CHATBOT_CHANNEL, channel.id, { chatbotId: id, channelType: 'zalo_oa' });

      return res.json({
        success: true,
        data: {
          id: channel.id,
          display_name: channel.display_name,
          webhook_url: channel.webhook_url,
          verify_token: verifyToken,
        },
        message: 'Zalo OA đã được kết nối với chatbot',
      });
    } catch (err) {
      console.error('[ChatbotChannel] Connect Zalo error:', err);
      const status = err.statusCode || err.status || 500;
      return res.status(status).json({ success: false, message: err.message, code: err.code });
    }
  }

  /**
   * Connect Facebook to chatbot
   * POST /api/chatbot/custom-chatbots/:chatbotId/channels/facebook
   *
   * Two input shapes supported:
   *  1. Legacy/manual — caller supplies { page_id, page_access_token, page_name? }.
   *  2. From ChannelSettings tab — caller supplies { channel_connection_id }.
   *     Server fetches the page token from channel_connections (per-user) and
   *     reuses it for this chatbot.
   */
  async connectChatbotFacebook(req, res) {
    try {
      const { chatbotId } = req.params;
      const id = parseInt(chatbotId);

      if (isNaN(id)) {
        return res.status(400).json({ success: false, message: 'Invalid chatbot ID' });
      }

      const ownerId = resolveWorkspaceOwnerId(req.user);
      const chatbot = await chatbotRepository.findChatbotById(id, ownerId);
      if (!chatbot) {
        return res.status(404).json({ success: false, message: 'Chatbot not found' });
      }

      const body = req.body || {};
      let { page_access_token, page_id, page_name, channel_connection_id } = body;

      // If a channel_connection_id is supplied, prefer it over the legacy
      // manual inputs — the token lives in the per-user channel_connections row.
      if (channel_connection_id) {
        const connId = parseInt(channel_connection_id, 10);
        if (isNaN(connId)) {
          return res.status(400).json({ success: false, message: 'channel_connection_id không hợp lệ.' });
        }
        const conn = await channelConnectionsRepository.getFacebookConnectionById(connId, ownerId);
        if (!conn) {
          return res.status(404).json({ success: false, message: 'Không tìm thấy kết nối Facebook. Hãy liên kết Fanpage trong Cài đặt → Kênh trước.' });
        }
        page_id = conn.fb_page_id || conn.external_channel_id;
        page_access_token = conn.credentials?.page_access_token;
        page_name = conn.fb_page_name || conn.display_name;
      }

      if (!page_access_token || !page_id) {
        return res.status(400).json({ success: false, message: 'Page Access Token và Page ID là bắt buộc' });
      }

      // Generate unique webhook token
      const crypto = await import('crypto');
      const webhookToken = crypto.randomBytes(32).toString('hex');
      const verifyToken = crypto.randomBytes(16).toString('hex');

      // Save channel connection
      const channel = await chatbotChannelRepository.upsertChannel(id, 'facebook', {
        display_name: page_name || `Page ${page_id}`,
        external_channel_id: page_id,
        credentials: {
          page_access_token,
          page_id,
          verify_token: verifyToken,
        },
        webhook_token: webhookToken,
        webhook_url: `${process.env.BACKEND_PUBLIC_URL}/api/webhooks/chatbot/facebook/${webhookToken}`,
      });
      await logWorkspace(getWorkspaceAuditContext(req), AUDIT_ACTIONS.CHATBOT_CHANNEL_CONNECTED, AUDIT_ENTITY_TYPES.CHATBOT_CHANNEL, channel.id, { chatbotId: id, channelType: 'facebook' });

      // Subscribe the page to receive webhook events — required for messages to arrive.
      // Non-fatal: logged but does not block the connection flow.
      facebookAdapter.subscribePage(page_id, page_access_token).catch(
        (err) => console.warn(`[ChatbotChannel] subscribePage failed for page ${page_id}:`, err.message)
      );

      return res.json({
        success: true,
        data: {
          id: channel.id,
          display_name: channel.display_name,
          webhook_url: channel.webhook_url,
          verify_token: verifyToken,
        },
        message: 'Facebook Page đã được kết nối với chatbot',
      });
    } catch (err) {
      console.error('[ChatbotChannel] Connect Facebook error:', err);
      return res.status(500).json({ success: false, message: err.message });
    }
  }

  /**
   * Disconnect channel from chatbot
   * DELETE /ai/chatbot/custom-chatbots/:chatbotId/channels/:channelType
   */
  async disconnectChatbotChannel(req, res) {
    try {
      const { chatbotId, channelType } = req.params;

      if (!['zalo_oa', 'facebook'].includes(channelType)) {
        return res.status(400).json({ success: false, message: 'Invalid channel type' });
      }

      const id = parseInt(chatbotId, 10);
      const chatbot = await chatbotRepository.findChatbotById(id, resolveWorkspaceOwnerId(req.user));
      if (!chatbot) {
        return res.status(404).json({ success: false, message: 'Chatbot not found' });
      }

      const deactivated = await chatbotChannelRepository.deactivateChannel(id, channelType);
      if (deactivated?.id) {
        inboundReplyDebounceService.cancelByPrefix(`zalo_oa:${deactivated.id}:`);
      }
      await logWorkspace(getWorkspaceAuditContext(req), AUDIT_ACTIONS.CHATBOT_CHANNEL_DISCONNECTED, AUDIT_ENTITY_TYPES.CHATBOT_CHANNEL, deactivated?.id || null, { chatbotId: id, channelType });

      return res.json({ success: true, message: 'Channel đã được ngắt kết nối' });
    } catch (err) {
      console.error('[ChatbotChannel] Disconnect error:', err);
      return res.status(500).json({ success: false, message: err.message });
    }
  }

  /**
   * Sao chép toàn bộ chatbot (config + knowledge + embedding) cho người nhận.
   * Người nhận phải có tài khoản trong hệ thống; sau khi clone họ sở hữu bản độc lập.
   * POST /ai/chatbot/custom-chatbots/:chatbotId/share (giữ path cũ để client không phải đổi)
   */
  async shareChatbot(req, res, next) {
    try {
      const { chatbotId } = req.params;
      const userId = req.user.id;
      const { recipientEmail } = req.body || {};

      if (!recipientEmail) {
        return res.status(400).json({ success: false, message: 'Email người nhận là bắt buộc' });
      }

      const chatbotShareService = (await import('../services/ai/chatbotShare.service.js')).default;
      const result = await chatbotShareService.shareChatbot({
        chatbotId: parseInt(chatbotId),
        ownerId: userId,
        recipientEmail,
      });

      return res.json({
        success: true,
        message: 'Đã sao chép chatbot cho người nhận',
        data: result,
      });
    } catch (err) {
      // Người NHẬN hết suất chatbot: trả kèm `code` để ShareChatbotModal hiện đúng câu "Người nhận đã đạt giới hạn…"
      // (handler lỗi toàn cục app.js chỉ trả `message`, làm rơi `code`). Không gắn limitReached/upgradeRequired:
      // toast "nâng gói" toàn app của api.js sẽ chỉ nhầm sang NGƯỜI CHIA SẺ — người bị chặn là người nhận.
      if (err?.code === CHATBOT_LIMIT_EXCEEDED_CODE) {
        return res.status(err.status || 400).json({
          success: false,
          code: CHATBOT_LIMIT_EXCEEDED_CODE,
          message: err.message,
        });
      }
      next(err);
    }
  }

  /**
   * @deprecated Tính năng share-permission đã được thay bằng clone. Endpoint này
   * chỉ tồn tại để client cũ không bị 404 lúc render danh sách.
   */
  async getSharedWithMe(req, res) {
    return res.json({ success: true, data: { items: [], pagination: { page: 1, limit: 0, total: 0, totalPages: 0 } } });
  }

  /**
   * @deprecated Xem getSharedWithMe.
   */
  async getSharedByMe(req, res) {
    return res.json({ success: true, data: { items: [], pagination: { page: 1, limit: 0, total: 0, totalPages: 0 } } });
  }

  /**
   * @deprecated Không còn khái niệm "danh sách người được share" sau khi chuyển sang clone.
   */
  async getChatbotShares(req, res) {
    return res.json({ success: true, data: [] });
  }

  /**
   * @deprecated Không có gì để revoke — bản clone là tài sản độc lập của người nhận.
   */
  async revokeShare(req, res) {
    return res.json({ success: true, message: 'Tính năng đã ngừng sử dụng' });
  }

  /**
   * Shared helper that derives the public status shape from the
   * gateway's `getState()` map. Returns the same object that
   * `getPersonalAccountStatus` and `getPersonalAccountsHealth` use,
   * so any reasoning the UI does on the response stays consistent
   * across the single- and multi-channel endpoints.
   *
   * `null` channel → returns null (used by the multi-channel endpoint
   * to skip unknown channels instead of erroring out).
   */
  _pickChannelStatus(channel) {
    if (channel !== 'telegram') return null;
    let state;
    try {
      const all = getState();
      state = all?.[channel];
      if (!state) {
        // getState() returns an entry per channel that's been
        // touched at least once. Fall back to a safe default so
        // the UI can still render — operators will see `canStartLogin:false`.
        state = {
          started: false,
          hasSecret: false,
          stubOnly: isStubOnly({ channel }),
        };
      }
    } catch (err) {
      console.error(
        `[Chatbot] _pickChannelStatus(${channel}) error:`,
        err.message
      );
      return null;
    }
    // Reason order matches the controller's initLogin short-circuit
    // chain. Keep these two in sync.
    let reason = null;
    if (state.stubOnly) {
      reason = 'TELEGRAM_STUB_TRANSPORT';
    } else if (!state.hasSecret) {
      reason = 'TELEGRAM_NOT_CONFIGURED';
    }
    return {
      channel,
      started: Boolean(state.started),
      hasSecret: Boolean(state.hasSecret),
      stubOnly: Boolean(state.stubOnly),
      canStartLogin: !state.stubOnly && Boolean(state.hasSecret),
      reason,
    };
  }

  /**
   * GET /ai/chatbot/personal-account-status/:channel
   * Returns the operational status of the in-process personal-account
   * gateway for `telegram`. The UI uses this to:
   *   - decide whether to disable the "Connect account" button on page
   *     load (no need to wait for the user to click and 503)
   *   - render an inline banner explaining WHY QR login is unavailable
   *
   * The endpoint is cheap (no DB calls, just env + in-memory flags),
   * so the frontend can poll it once after navigating to the settings
   * page and again after the operator hot-fixes the env. No caching.
   *
   * Response shape:
   *   {
   *     success: true,
   *     data: {
   *       channel: 'telegram',
   *       started: true,
   *       hasSecret: true,
   *       stubOnly: true,
   *       canStartLogin: false,
   *       reason: 'TELEGRAM_STUB_TRANSPORT' | 'TELEGRAM_NOT_CONFIGURED' | null
   *     }
   *   }
   */
  async getPersonalAccountStatus(req, res) {
    const channel = req.params.channel;
    const data = this._pickChannelStatus(channel);
    if (data === null) {
      // `_pickChannelStatus` returns null for unknown channels OR
      // when getState() throws (logged inside the helper). We can't
      // distinguish the two without exposing internals; a 400 covers
      // the common case while a 500 covers the rare crash, and the
      // helper has already logged the underlying error.
      if (channel !== 'telegram') {
        return res.status(400).json({
          success: false,
          code: 'INVALID_CHANNEL',
          message: 'channel must be: telegram',
        });
      }
      return res.status(500).json({ success: false, message: 'gateway status unavailable' });
    }
    return res.json({ success: true, data });
  }

  /**
   * GET /ai/chatbot/personal-accounts-health
   * Multi-channel status endpoint that the UI poll loop hits to keep
   * the Telegram banner in sync. Same shape as the single-channel
   * endpoint, just nested under `data.channels` and joined by a
   * top-level `allHealthy` flag so the FE can decide whether to
   * stop polling in one boolean check.
   */
  async getPersonalAccountsHealth(req, res) {
    const channels = {};
    let allHealthy = true;
    for (const ch of ['telegram']) {
      const data = this._pickChannelStatus(ch);
      if (data === null) {
        // Treat as unhealthy but include the channel anyway so the
        // UI can render a generic "gateway unavailable" hint
        // instead of a silent gap.
        channels[ch] = {
          channel: ch,
          canStartLogin: false,
          reason: 'CHANNEL_UNAVAILABLE',
        };
        allHealthy = false;
        continue;
      }
      channels[ch] = data;
      if (!data.canStartLogin) allHealthy = false;
    }
    return res.json({
      success: true,
      data: {
        channels,
        allHealthy,
        // Single timestamp so the FE can render "Đã kiểm tra lúc ..."
        // if it wants to.
        checkedAt: new Date().toISOString(),
      },
    });
  }

  // ── Telegram Personal (managed by Python telegram-gateway) ──────────

  /**
   * POST /ai/chatbot/telegram-accounts/init
   * Bắt đầu QR login flow, trả về QR code base64.
   */
  async initTelegramLogin(req, res) {
    try {
      if (!telegramGateway.isConfigured()) {
        // Lazy start: isConfigured() chỉ đọc state hiện tại mà không
        // kích hoạt ensureGateway. Khi backend vừa boot chưa có ai "đụng" gateway
        // thì state rỗng → isConfigured=false → 503 oan. Thử ensureGateway ở đây
        // để cho embedded gateway cơ hội spawn tự động trước khi trả 503.
        //
        // Bug trước: `await ensureTelegramGateway(...)` block cả request
        // init cho tới khi `restoreSessionsFromDb()` chạy xong — với N
        // accounts trong DB, mỗi account dial TCP tới Telegram DC, có thể
        // mất 30-60s. Trong khi đó Nginx upstream timeout (mặc định 60s)
        // có thể đã chạm → request này fail với 502 Bad Gateway do proxy,
        // NGAY CẢ KHI backend xử lý đúng logic.
        //
        // Fix: fire-and-forget. `ensureGateway` đã idempotent (chỉ chạy
        // thật khi `!s.started`), các request init đồng thời sẽ thấy
        // `isConfigured()=true` ngay sau khi `setSharedSecret()` xong
        // (sync, không cần restore), và `restoreSessionsFromDb()` chạy
        // nền để lần QR scan tiếp theo có sẵn client đã load.
        const initStart = Date.now();
        ensureTelegramGateway({ channel: 'telegram' })
          .then(() => {
            const elapsed = Date.now() - initStart;
            if (elapsed > 5_000) {
              console.warn(
                `[Telegram] ensureGateway background took ${elapsed}ms — ` +
                  'consider running it at boot instead of on first QR init'
              );
            }
          })
          .catch((startErr) => {
            console.error('[Telegram] ensureGateway error:', startErr.message);
          });
      }
      if (!telegramGateway.isConfigured()) {
        return res.status(503).json({
          success: false,
          message:
            'Telegram gateway chưa được cấu hình trên máy chủ.',
          code: 'TELEGRAM_NOT_CONFIGURED',
        });
      }
      if (isTelegramStubOnly()) {
        return res.status(503).json({
          success: false,
          code: 'TELEGRAM_STUB_TRANSPORT',
          message:
            'Telegram transport is not implemented on this server. ' +
            'Set TELEGRAM_GATEWAY_TRANSPORT to a real client class ' +
            'before starting a QR login.',
        });
      }
      const userId = resolveWorkspaceOwnerId(req.user);
      const loginCtx = getWorkspaceContext(req.user);
      const result = await telegramPersonalService.startLogin(userId, req.user?.role, {
        actorUserId: loginCtx.actorUserId,
        // Nhân viên (không phải super admin) quét tài khoản MỚI → tự được giao (PLAN_GIAO_TK_TG_WA H1).
        scopedToAssignments: isAssignmentScopedContext(loginCtx),
      });
      return res.json({ success: true, data: result });
    } catch (err) {
      console.error('[Telegram] initTelegramLogin error:', err.message);
      const code = err.code;
      if (code === 'TELEGRAM_STUB_TRANSPORT' || code === 'TELEGRAM_NOT_CONFIGURED') {
        return res.status(err.status || 503).json({
          success: false,
          code,
          message:
            code === 'TELEGRAM_STUB_TRANSPORT'
              ? 'Telegram transport is not implemented on this server. ' +
                'Set TELEGRAM_GATEWAY_TRANSPORT to a real client class ' +
                'before starting a QR login.'
              : 'Telegram gateway chưa được cấu hình trên máy chủ.',
        });
      }
      return res
        .status(err.status || 500)
        .json({ success: false, message: err.message });
    }
  }

  /**
   * GET /ai/chatbot/telegram-accounts/status/:sessionId
   * Poll trạng thái QR login. Khi success → trả về account row đã tạo.
   */
  async checkTelegramLoginStatus(req, res) {
    try {
      const result = await telegramPersonalService.checkLoginStatus(req.params.sessionId, req.user?.id);
      if (result.status === 'not_found') {
        return res.status(404).json({ success: false, message: 'Phiên đăng nhập đã hết hạn' });
      }
      // Đăng nhập thành công chỉ trả 'success' MỘT lần (ngữ cảnh QR bị xoá ngay sau đó) nên ghi nhật ký ở đây
      // không bị lặp theo số lần poll. Không ghi SĐT/tên — chỉ id tài khoản.
      if (result.status === 'success' && result.account?.id != null) {
        await auditTelegramAccount(req, AUDIT_ACTIONS.TELEGRAM_ACCOUNT_LOGIN, result.account.id);
      }
      return res.json({ success: true, data: result });
    } catch (err) {
      console.error('[Telegram] checkTelegramLoginStatus error:', err.message);
      if (err.code === 'RESOURCE_LIMIT_EXCEEDED') {
        return res.status(400).json({
          success: false,
          message: err.message,
          code: err.code,
          resource: err.resource,
          limitReached: true,
        });
      }
      return res.status(err.status || 500).json({ success: false, message: err.message });
    }
  }

  /**
   * DELETE /ai/chatbot/telegram-accounts/login/:sessionId
   * Hủy QR login flow đang chờ.
   */
  async cancelTelegramLogin(req, res) {
    try {
      await telegramPersonalService.cancelLogin(req.params.sessionId, req.user?.id);
      return res.json({ success: true });
    } catch (err) {
      return res.status(err.status || 500).json({ success: false, message: err.message });
    }
  }

  /**
   * GET /ai/chatbot/telegram-accounts
   * List tất cả Telegram accounts của user (Channel Settings).
   */
  async listTelegramAccounts(req, res) {
    try {
      const userId = resolveWorkspaceOwnerId(req.user);
      // PLAN_GIAO_TK_TG_WA PR-H2: nhân viên chỉ thấy tài khoản ĐƯỢC GIAO (chủ / super admin: null = tất cả; lỗi đọc → []).
      const accessible = await getAccessibleChannelAccountRefs(getWorkspaceContext(req.user), 'telegram');
      const accounts = (await telegramPersonalService.listAccounts(userId))
        .filter((account) => isChannelAccountAccessible(account.id, accessible));
      return res.json({ success: true, data: accounts });
    } catch (err) {
      return res.status(err.status || 500).json({ success: false, message: err.message });
    }
  }

  /**
   * DELETE /ai/chatbot/telegram-accounts/:id
   * Xóa hoàn toàn tài khoản Telegram + cắt session ở gateway.
   */
  async deleteTelegramAccount(req, res) {
    try {
      const userId = resolveWorkspaceOwnerId(req.user);
      const id = parseInt(req.params.id, 10);
      if (!Number.isFinite(id)) {
        return res.status(400).json({ success: false, message: 'Invalid Telegram account ID' });
      }
      await assertChannelAccountAccess(getWorkspaceContext(req.user), 'telegram', id);
      const deleted = await telegramPersonalService.deleteAccount(userId, id);
      if (!deleted) {
        return res.status(404).json({ success: false, message: 'Không tìm thấy tài khoản Telegram' });
      }
      await logWorkspace(getWorkspaceAuditContext(req), AUDIT_ACTIONS.CHATBOT_CHANNEL_DISCONNECTED, AUDIT_ENTITY_TYPES.CHATBOT_CHANNEL, id, { channelType: 'telegram_personal' });
      return res.json({ success: true, message: 'Đã xóa tài khoản Telegram' });
    } catch (err) {
      if (respondIfChannelNotAssigned(res, err)) return;
      console.error('[Telegram] deleteTelegramAccount error:', err.message);
      return res.status(err.status || 500).json({ success: false, message: err.message });
    }
  }

  /**
   * POST /ai/chatbot/telegram-accounts/:id/logout
   * Chỉ ngắt kết nối (gateway drop client + file session), giữ row lịch sử.
   */
  async logoutTelegramAccount(req, res) {
    try {
      const userId = resolveWorkspaceOwnerId(req.user);
      const id = parseInt(req.params.id, 10);
      if (!Number.isFinite(id)) {
        return res.status(400).json({ success: false, message: 'Invalid Telegram account ID' });
      }
      await assertChannelAccountAccess(getWorkspaceContext(req.user), 'telegram', id);
      const updated = await telegramPersonalService.logoutAccount(userId, id);
      if (!updated) {
        return res.status(404).json({ success: false, message: 'Không tìm thấy tài khoản Telegram' });
      }
      await auditTelegramAccount(req, AUDIT_ACTIONS.TELEGRAM_ACCOUNT_LOGOUT, id);
      return res.json({ success: true, data: updated, message: 'Đã ngắt kết nối Telegram' });
    } catch (err) {
      if (respondIfChannelNotAssigned(res, err)) return;
      return res.status(err.status || 500).json({ success: false, message: err.message });
    }
  }

  /**
   * GET /ai/chatbot/telegram-accounts/chatbot?chatbot_id=123
   * List Telegram accounts kèm trạng thái enable cho một chatbot cụ thể.
   * Mirror WhatsApp/Zalo Personal endpoint shape so DeployTab modal code
   * is identical across channels.
   */
  async listTelegramAccountsWithChatbotSettings(req, res) {
    try {
      const rawChatbotId = req.query?.chatbot_id;
      const chatbotId = rawChatbotId == null || rawChatbotId === ''
        ? null
        : parseInt(rawChatbotId, 10);
      if (chatbotId != null && !Number.isFinite(chatbotId)) {
        return res.status(400).json({ success: false, message: 'chatbot_id must be a number or empty' });
      }
      const userId = resolveWorkspaceOwnerId(req.user);
      // PR-H2: nhân viên chỉ thấy tài khoản ĐƯỢC GIAO (kể cả huy hiệu "đang bật cho bot khác" — không lộ tên bot của tài khoản chưa giao).
      const accessible = await getAccessibleChannelAccountRefs(getWorkspaceContext(req.user), 'telegram');
      const accounts = (await telegramPersonalService.listAccountsWithChatbotSettings(userId, chatbotId))
        .filter((account) => isChannelAccountAccessible(account.id, accessible));
      return res.json({ success: true, data: accounts });
    } catch (err) {
      console.error('[Telegram] listTelegramAccountsWithChatbotSettings error:', err.message);
      return res.status(500).json({ success: false, message: err.message });
    }
  }

  /**
   * POST /ai/chatbot/telegram-account/chatbot/toggle
   * Body: { enabled: boolean, id_account: number, id_chatbot?: number }
   */
  async toggleTelegramAccountChatbot(req, res) {
    try {
      const { enabled, id_account, id_chatbot } = req.body || {};
      if (typeof enabled !== 'boolean') {
        return res.status(400).json({ success: false, message: 'enabled must be a boolean' });
      }
      const accountId = parseInt(id_account, 10);
      if (!Number.isFinite(accountId)) {
        return res.status(400).json({ success: false, message: 'id_account is required' });
      }
      const normalizedChatbotId = id_chatbot == null || id_chatbot === ''
        ? null
        : parseInt(id_chatbot, 10);
      if (normalizedChatbotId != null && !Number.isFinite(normalizedChatbotId)) {
        return res.status(400).json({ success: false, message: 'id_chatbot must be a number or null' });
      }
      const userId = resolveWorkspaceOwnerId(req.user);
      // PR-H2: kiểm tài khoản được giao TRƯỚC `findOtherEnabledChatbot` (trong service) — câu 409 nêu tên chatbot đang giữ tài
      // khoản, nên kiểm sau sẽ lộ tên bot của tài khoản chưa giao.
      await assertChannelAccountAccess(getWorkspaceContext(req.user), 'telegram', accountId);
      const settings = await telegramPersonalService.toggleAccountChatbot(
        userId, accountId, normalizedChatbotId, enabled
      );
      await logWorkspace(getWorkspaceAuditContext(req), AUDIT_ACTIONS.CHATBOT_CHANNEL_UPDATED, AUDIT_ENTITY_TYPES.CHATBOT_CHANNEL, settings.id, {
        channelType: 'telegram_personal',
        telegramAccountId: accountId,
        chatbotId: normalizedChatbotId,
        enabled,
      });
      return res.json({ success: true, data: settings });
    } catch (err) {
      if (respondIfChannelNotAssigned(res, err)) return;
      console.error('[Telegram] toggleTelegramAccountChatbot error:', err.message);
      if (err.code === CHANNEL_ACCOUNT_BOUND_TO_OTHER_CHATBOT_CODE) {
        return res.status(409).json({
          success: false,
          code: err.code,
          message: err.message,
          chatbotId: err.chatbotId,
          chatbotName: err.chatbotName,
        });
      }
      return res.status(err.status || 500).json({ success: false, message: err.message });
    }
  }
}

export default new ChatbotController();
