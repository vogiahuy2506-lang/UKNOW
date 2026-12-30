import api from './api';
import { postAiTurn, readCompleteLines, NDJSON_CONTENT_TYPE, AI_TURN_CLIENT_TIMEOUT_MS } from './aiTurnStream';
import { slimChatHistory } from './chatHistoryPayload';

function formatLandingFiles(files) {
  if (!Array.isArray(files) || files.length === 0) return undefined;
  return files.map((f) => {
    const item = {
      originalName: f.originalName || f.name,
      contentType: f.contentType || f.type || 'application/octet-stream',
      size: f.size,
    };
    if (f.storageKey || f.storage_key) {
      item.storageKey = f.storageKey || f.storage_key;
    } else if (f.tempId) {
      item.tempId = f.tempId;
    }
    return item;
  });
}

const aiApi = {
  /**
   * Create campaign from AI draft (NO auto-run).
   * User will review and run manually.
   * @param {object} script The campaign script from AI
   */
  createCampaignFromDraft: async (script, resourceVersions = [], directRecipients = null) => {
    const response = await api.post('/ai/create-from-draft', { script, resourceVersions, ...(directRecipients ? { directRecipients } : {}) });
    return response.data;
  },

  prepareCampaign: async (script, directRecipients = null) => {
    const response = await api.post('/ai/prepare-campaign', { script, ...(directRecipients ? { directRecipients } : {}) });
    return response.data;
  },

  /**
   * Create AND RUN a campaign. CHỈ gọi sau khi người dùng bấm "Tạo và chạy" trên thẻ xác nhận (rà soát C P1-4) —
   * không bao giờ gọi thẳng từ câu trả lời của model.
   * @param {object} script The campaign script (bản đã qua bước xem trước)
   * @param {object|null} [directRecipients] Danh sách người nhận nhập tay (lớp phủ riêng tư), nếu có
   */
  createAndRunCampaign: async (script, directRecipients = null) => {
    const response = await api.post('/ai/create-and-run-campaign', {
      script,
      ...(directRecipients ? { directRecipients } : {}),
    }, {
      timeout: 120000
    });
    return response.data;
  },

  /**
   * Smart interactive chat.
   * @param {Array} history Array of { role, content }
   * @param {Array} files Array of current attached files
   * @param {number|null} sessionId Active session ID (null = tạo session mới)
   */
  // Model AI do hệ thống quyết định (super admin chọn 1 model duy nhất) —
  // client không gửi model nữa, backend luôn resolve về model hệ thống.
  /**
   * @param {string|null} planSlotKey Định danh slot trong kế hoạch nội dung ("d1-s2").
   *   Gửi TƯỜNG MINH thay vì để backend regex lại prompt văn xuôi — xem chú thích ở
   *   aiCampaign.service.js chỗ gắn planSlotKey.
   */
  chat: async (history, files = [], sessionId = null, locale = 'vi', intent = null, planSlotKey = null) => {
    // PR-9 (B-4 / B-5): báo cho backend biết client này TỰ gọi route sinh landing khi trợ lý trả ý định `landing_page` — lượt chat
    // không còn sinh trang trong cùng request (trước đây chat + sinh nối tiếp → 524, tệp khách vừa gửi không tới được trang).
    // B-19: bỏ html/previousHtml/css của các thẻ landing khỏi lịch sử gửi lên — backend không đọc chúng, mà phiên có vài trang lớn thì
    // mỗi tin chat nặng vài trăm KB tới vài MB (chạm trần 5 MB → chat của phiên đó hỏng 413).
    const payload = { history: slimChatHistory(history), files, sessionId, locale, clientGeneratesLanding: true };
    if (intent) payload.intent = intent;
    if (planSlotKey) payload.planSlotKey = planSlotKey;
    const response = await api.post('/ai/chat', payload, {
      timeout: 120000
    });
    return response.data;
  },

  /**
   * Founder AI Copilot — Streaming NDJSON + Gemini Native Tool Calling.
   * Bắn sự kiện realtime (`tool_start`, `tool_done`, `delta`, `action_card`, `result`, `error`) qua `onEvent`.
   */
  copilotStream: async (
    { history = [], files = [], sessionId = null, latestScenario = null, locale = 'vi' } = {},
    { onEvent, signal } = {}
  ) => {
    let consumed = 0;
    const response = await api.post(
      '/ai/copilot/stream',
      {
        history: slimChatHistory(history),
        files,
        sessionId,
        latestScenario,
        locale,
      },
      {
        timeout: AI_TURN_CLIENT_TIMEOUT_MS,
        headers: { Accept: `${NDJSON_CONTENT_TYPE}, application/json;q=0.5` },
        responseType: 'text',
        transformResponse: [(data) => data],
        onDownloadProgress: (progressEvent) => {
          const text = progressEvent?.event?.target?.responseText;
          if (typeof text !== 'string') return;
          const { lines, next } = readCompleteLines(text, consumed);
          consumed = next;
          for (const line of lines) {
            if (line?.type && line.type !== 'ping' && typeof onEvent === 'function') {
              onEvent(line);
            }
          }
        },
        ...(signal ? { signal } : {}),
      }
    );

    const raw = typeof response?.data === 'string' ? response.data : '';
    const { lines } = readCompleteLines(raw.endsWith('\n') ? raw : `${raw}\n`, 0);
    const terminal = [...lines].reverse().find((l) => l.type === 'result' || l.type === 'error');
    if (!terminal) {
      throw new Error('Mất kết nối giữa chừng khi Trợ lý đang trả lời. Bạn thử gửi lại giúp mình nhé.');
    }
    if (terminal.type === 'error') {
      const err = new Error(terminal.message || 'Trợ lý AI đang bận, bạn thử lại nhé.');
      err.response = { status: terminal.status || 500, data: terminal };
      throw err;
    }
    return terminal;
  },

  /**
   * Dán nguyên một trang HTML có sẵn vào phiên chat — không qua AI, không tốn credit
   * (PLAN_TRO_LY_CHINH_LANDING_TRON_GOI_2026-09-13.md, Việc 1.1/2.1).
   * @param {{ sessionId?: number|null, html: string, title?: string|null }} params
   */
  landingFromHtml: async ({ sessionId = null, html, title = null } = {}) => {
    const payload = { html };
    if (sessionId) payload.sessionId = sessionId;
    if (title) payload.title = title;
    const response = await api.post('/ai/landing-from-html', payload);
    return response.data;
  },

  /**
   * Ghi landingPageId/slug/isPublished vào tin landing_page của phiên sau khi đã lưu/xuất bản
   * qua POST|PUT /admin/landing-pages — không AI, không credit (Việc 1.2/2.2). Whitelist đúng
   * 3 khoá đó ở backend, khoá lạ bị bỏ qua.
   * @param {number} sessionId
   * @param {{ landingPageId?: number, slug?: string, isPublished?: boolean }} data
   * @param {number|null} [messageId]
   */
  patchLandingMessage: async (sessionId, data, messageId = null) => {
    const payload = { data };
    if (messageId) payload.messageId = messageId;
    const response = await api.patch(`/ai/sessions/${sessionId}/landing-message`, payload);
    return response.data;
  },

  /**
   * Hoàn tác lượt sửa AI gần nhất của thẻ landing: SERVER tự hoán html ↔ previousHtml, title ↔
   * previousTitle — client không đưa html nào lên. Trả { title, html, canRevert }. 409
   * NOTHING_TO_REVERT khi chưa có bản trước (plan landing tự kiểm, mục 10.4/12.1).
   * @param {number} sessionId
   * @param {number|null} [messageId] null → tin landing_page mới nhất của phiên
   */
  revertLandingMessage: async (sessionId, messageId = null) => {
    const payload = { data: { revert: true } };
    if (messageId) payload.messageId = messageId;
    const response = await api.patch(`/ai/sessions/${sessionId}/landing-message`, payload);
    return response.data;
  },

  getSessions: async () => {
    const response = await api.get('/ai/sessions');
    return response.data;
  },

  getSessionMessages: async (sessionId) => {
    const response = await api.get(`/ai/sessions/${sessionId}/messages`);
    return response.data;
  },

  deleteSession: async (sessionId) => {
    const response = await api.delete(`/ai/sessions/${sessionId}`);
    return response.data;
  },

  getWorkspaceMemories: async () => {
    const response = await api.get('/ai/memories');
    return response.data;
  },

  createWorkspaceMemory: async ({ category = 'general', content } = {}) => {
    const response = await api.post('/ai/memories', { category, content });
    return response.data;
  },

  deleteWorkspaceMemory: async (memoryId) => {
    const response = await api.delete(`/ai/memories/${memoryId}`);
    return response.data;
  },

  getCopilotOptions: async () => {
    const response = await api.get('/ai/copilot/options');
    return response.data;
  },

  scheduleCampaignOnce: async ({ campaignId, scheduleName, cronExpression }) => {
    const response = await api.post('/campaign-schedules', {
      campaignId: Number(campaignId),
      scheduleName,
      scheduleType: 'once',
      cronExpression,
      enabled: true,
      activateCampaign: true,
    });
    return response.data;
  },

  // Ghi wizard state trực tiếp từ nút bấm (approve_plan, record_template_saved,
  // reset_plan, mark_campaign_created, set_sheet_url) — không tốn AI credit
  patchWizardState: async (sessionId, action, payload = {}) => {
    const response = await api.patch(`/ai/sessions/${sessionId}/wizard-state`, { action, payload });
    return response.data;
  },

  getBusinessProfile: async () => {
    const response = await api.get('/ai/business-profile');
    return response.data;
  },

  saveBusinessProfile: async (data) => {
    const response = await api.put('/ai/business-profile', data);
    return response.data;
  },

  // Landing Page Templates
  getLandingTemplates: async (category = null) => {
    const params = category ? { category } : {};
    const response = await api.get('/landing-templates', { params });
    return response.data;
  },

  getLandingTemplateCategories: async () => {
    const response = await api.get('/landing-templates/categories');
    return response.data;
  },

  getLandingTemplate: async (id) => {
    const response = await api.get(`/landing-templates/${id}`);
    return response.data;
  },

  /**
   * Sinh landing page HTML đầy đủ (Tailwind + nội dung thật, không {{placeholder}}).
   *
   * PR-9 (B-4): đọc phản hồi LUỒNG của backend (postAiTurn) — một lượt sinh dài 60–150 giây không còn bị Cloudflare cắt ở 100 giây
   * (524), và `requestId` (một mã cho mỗi lần gọi) chống trừ credit hai lần. Giá trị trả về giữ nguyên `{ success, data }` như cũ.
   * @param {{ onStage?: (stage: string) => void, signal?: AbortSignal, requestId?: string, locale?: string, skipUserMessage?: boolean }} [options]
   *   `onStage('generating'|'fixing')` báo tiến độ để hiện chữ "Đang viết trang…". `locale`: ngôn ngữ nội dung trang khi không có
   *   landingBrief (ý định từ lượt chat). `skipUserMessage`: lượt chat đã lưu tin user (kèm tệp) → server chỉ thêm thẻ landing_page.
   */
  generateLandingPage: async (prompt, _templateId = null, files = [], sessionId = null, userSummary = null, landingBrief = null, options = {}) => {
    const { locale, skipUserMessage, ...streamOptions } = options || {};
    const payload = { prompt, sessionId, userSummary };
    if (locale) payload.locale = locale;
    if (landingBrief) {
      payload.landingBrief = landingBrief;
      if (landingBrief.contentLocale) payload.locale = landingBrief.contentLocale;
    }
    if (skipUserMessage === true) payload.skipUserMessage = true;
    const formattedFiles = formatLandingFiles(files);
    if (formattedFiles) {
      payload.files = formattedFiles;
    }
    return postAiTurn('/ai/generate-landing-html', payload, streamOptions);
  },

  /**
   * Chỉnh sửa landing page HTML bằng AI (Tailwind + giữ nguyên cấu trúc/số liệu).
   *
   * `autoLayoutFix: true` + `layoutFindings` = lượt SỬA TỰ ĐỘNG do bộ đo hiển thị (không trừ credit):
   * server bỏ qua `instruction`, tự viết lệnh từ findings, và BẮT BUỘC có `sessionId`. Hai trường
   * này chỉ được gửi khi có — lượt sửa thường không mang chúng.
   * PR-9 (B-4): như generateLandingPage — đọc phản hồi luồng, `requestId` chống trừ 2 lần; `onStage`/`signal` tuỳ chọn.
   * @param {{ instruction?: string, currentHtml: string, locale?: string, sessionId?: string|null, messageId?: string|null, files?: Array, autoLayoutFix?: boolean, layoutFindings?: Array, onStage?: (stage: string) => void, signal?: AbortSignal }} params
   */
  editLandingHtml: async ({ instruction, currentHtml, locale = 'vi', sessionId = null, messageId = null, files = [], autoLayoutFix = false, layoutFindings = null, onStage, signal }) => {
    const formattedFiles = formatLandingFiles(files);
    const payload = {
      instruction,
      currentHtml,
      locale,
      sessionId,
      messageId,
      ...(formattedFiles ? { files: formattedFiles } : {}),
      // Tự động: luôn gửi cờ + findings. Sửa THƯỜNG: chỉ gửi findings khi có (frontend đo trước khi
      // người dùng than "chữ bị đè") — server nối số đo vào lệnh cho AI nhưng KHÔNG lưu vào tin người
      // dùng; đừng bao giờ tự nối findings vào `instruction` (sẽ lộ selector/pixel khi tải lại phiên).
      ...(autoLayoutFix === true
        ? { autoLayoutFix: true, layoutFindings: Array.isArray(layoutFindings) ? layoutFindings : [] }
        : (Array.isArray(layoutFindings) && layoutFindings.length > 0 ? { layoutFindings } : {})),
    };
    return postAiTurn('/ai/edit-landing-html', payload, { onStage, signal });
  },

  /**
   * Trích xuất danh sách người nhận (email/SĐT) từ file bảng tính (.xlsx, .xls, .csv)
   * hoặc từ link Google Sheet.
   * @param {{ tempId?: string, originalName?: string, contentType?: string, sheetUrl?: string, sheetName?: string }} source
   */
  extractRecipients: async ({ tempId, originalName, contentType, sheetUrl, sheetName }) => {
    const response = await api.post('/ai/extract-recipients', {
      tempId,
      originalName,
      contentType,
      sheetUrl,
      sheetName,
    });
    return response.data;
  },

  /**
   * "AI viết hộ" chỉ dẫn hệ thống cho chatbot (PLAN_AI_VIET_HO_CHI_DAN_CHATBOT_2026-09-13).
   * Mỗi lần gọi trừ 1 credit AI của khách — chỉ gọi khi khách bấm, không tự gọi.
   * @param {{ hint: string, language?: 'vi'|'en' }} input
   * @returns {Promise<{ success: boolean, data: { instruction: string, businessContextUsed: boolean } }>}
   */
  generateSystemInstruction: async ({ hint, language = 'vi' }) => {
    const response = await api.post('/ai/generate-system-instruction', { hint, language }, {
      timeout: 120000,
    });
    return response.data;
  },

  /**
   * "Viết bằng AI" cho mẫu tin / nội dung chiến dịch (PLAN_AI_VIET_MAU_TIN_2026-10-19.md). Bị từ chối vẫn là 200 `{ refused: true, message }` (không trừ lượt).
   * @param {object} payload `{ mode, channel, context, instruction?, quickAction?, current?, selection?, locale }`
   * @returns {Promise<{ success: boolean, data: { refused: boolean, message?: string, subject?: string, body?: string, warnings?: string[], missingVariables?: string[] } }>}
   */
  writeMessage: async (payload) => {
    const response = await api.post('/ai/write-message', payload, { timeout: 120000 });
    return response.data;
  },
};

export default aiApi;
