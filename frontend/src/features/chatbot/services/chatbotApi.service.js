import api from '../../../services/api';
import rootChatbotApi from '../../../services/chatbotApi';

/** Gemini + RAG có thể mất 30–90s; đồng bộ với aiApi.chat (120s). */
const AI_CHAT_TIMEOUT_MS = 120000;

const chatbotApiService = {
  ...rootChatbotApi,

  testInboxConnection(channelType) {
    return api.post(`/ai/chatbot/inbox/test-connection/${channelType}`);
  },

  listCustomChatDocuments(chatbotId) {
    return api.get(`/ai/custom-chat/documents/${chatbotId}`);
  },

  uploadCustomChatDocument(formData) {
    return api.post('/ai/custom-chat/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: AI_CHAT_TIMEOUT_MS,
    });
  },

  sendCustomChat(payload) {
    return api.post('/ai/custom-chat', payload, { timeout: AI_CHAT_TIMEOUT_MS });
  },

  uploadChatAttachment(formData) {
    return api.post('/ai/chat-attachment', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: AI_CHAT_TIMEOUT_MS,
    });
  },

  deleteChatAttachment(payload) {
    return api.delete('/ai/chat-attachment', { data: payload });
  },

  uploadPublicChatAttachment(chatbotId, formData) {
    return api.post(`/chatbot-public/custom-chatbot/id/${chatbotId}/attachment`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: AI_CHAT_TIMEOUT_MS,
    });
  },

  deletePublicChatAttachment(chatbotId, payload) {
    return api.delete(`/chatbot-public/custom-chatbot/id/${chatbotId}/attachment`, { data: payload });
  },

  uploadPublicChatAttachmentByWidgetKey(widgetKey, formData) {
    return api.post(`/chatbot-public/custom-chatbot/${widgetKey}/attachment`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: AI_CHAT_TIMEOUT_MS,
    });
  },

  deletePublicChatAttachmentByWidgetKey(widgetKey, payload) {
    return api.delete(`/chatbot-public/custom-chatbot/${widgetKey}/attachment`, { data: payload });
  },

  // Chatbot Studio Conversations
  getChatbotStudioConversations(params = {}) {
    return api.get('/ai/chatbot-studio/conversations', { params: { ...params } });
  },
  getChatbotStudioConversation(conversationId) {
    return api.get(`/ai/chatbot-studio/conversations/${conversationId}`);
  },
  getChatbotStudioMessages(conversationId, params = {}) {
    return api.get(`/ai/chatbot-studio/conversations/${conversationId}/messages`, { params });
  },
  createChatbotStudioConversation(chatbotId) {
    return api.post('/ai/chatbot-studio/conversations', { chatbot_id: chatbotId });
  },
  addChatbotStudioMessage(conversationId, message) {
    return api.post(`/ai/chatbot-studio/conversations/${conversationId}/messages`, message);
  },
  deleteChatbotStudioConversation(conversationId) {
    return api.delete(`/ai/chatbot-studio/conversations/${conversationId}`);
  },

  getPublicChatbot(chatbotId) {
    return api.get(`/chatbot-public/chatbot/${chatbotId}`);
  },

  sendPublicChatbotMessage(chatbotId, payload) {
    return api.post(`/chatbot-public/custom-chatbot/id/${chatbotId}/chat`, payload, {
      timeout: AI_CHAT_TIMEOUT_MS,
    });
  },

  /**
   * Tin nhân viên trả lời tay mới của hội thoại web (khách đang mở trang /chat/:id).
   * GET /chatbot-public/custom-chatbot/id/:chatbotId/messages?sessionId&afterId — xem usePublicAgentMessages.
   * Người gọi truyền `signal` để api.js không khử trùng/huỷ ngầm lượt hỏi.
   */
  getPublicAgentMessages(chatbotId, { sessionId, afterId } = {}, { signal } = {}) {
    return api.get(`/chatbot-public/custom-chatbot/id/${encodeURIComponent(chatbotId)}/messages`, {
      params: { sessionId, afterId },
      signal,
    });
  },

  /**
   * Initiate Facebook OAuth for ChannelSettings (per-user pages).
   * GET /api/webhooks/oauth/facebook/init?redirect_to=settings
   */
  async initFacebookOAuth() {
    const response = await api.get('/webhooks/oauth/facebook/init', {
      params: { redirect_to: 'settings' },
    });
    return response.data;
  },

  /**
   * Initiate Facebook OAuth for Studio (links pages to a specific chatbot).
   * GET /api/webhooks/oauth/facebook/init?redirect_to=studio&chatbot_id=...
   */
  async initFacebookOAuthStudio(chatbotId) {
    const response = await api.get('/webhooks/oauth/facebook/init', {
      params: { redirect_to: 'studio', chatbot_id: chatbotId },
    });
    return response.data;
  },

  async initZaloOAuth(chatbotId) {
    const response = await api.get('/webhooks/oauth/zalo-oa/init', {
      params: chatbotId ? { chatbot_id: chatbotId, redirect_to: 'studio' } : { redirect_to: 'studio' },
    });
    return response.data;
  },

  // ── Knowledge Base ────────────────────────────────────────────────────────

  getDocument(chatbotId, docId) {
    return api.get(`/ai/custom-chat/documents/${chatbotId}/${docId}`);
  },

  deleteDocument(chatbotId, docId) {
    // encode twice because the server decodes it once automatically by Express,
    // and if there are special chars like '/', a double encode prevents routing errors.
    return api.delete(`/ai/custom-chat/documents/${chatbotId}/${encodeURIComponent(encodeURIComponent(docId))}`);
  },

  addCustomChatTextDocument(chatbotId, data) {
    return api.post(`/ai/custom-chat/text/${chatbotId}`, data);
  },

  scrapeCustomChatWebsite(chatbotId, payload) {
    return api.post(`/ai/custom-chat/scrape/${chatbotId}`, payload, {
      timeout: AI_CHAT_TIMEOUT_MS,
    });
  },

  // ── Zalo Personal Account Chatbot Settings ─────────────────────────────────

  // List all Zalo accounts with chatbot settings, optionally scoped to one chatbot
  listZaloAccountsWithChatbotSettings(chatbotId) {
    const params = chatbotId == null || chatbotId === ''
      ? null
      : { chatbot_id: chatbotId };
    return api.get('/ai/chatbot/zalo-accounts/chatbot', { params });
  },

  // Toggle chatbot for a Zalo account + chatbot combination.
  // If idChatbot is omitted, the toggle applies to the default (unlinked) row.
  toggleZaloAccountChatbot(zaloSettingId, enabled, idChatbot) {
    return api.post(
      `/ai/chatbot/zalo-account/${zaloSettingId}/chatbot/toggle`,
      { enabled, id_chatbot: idChatbot ?? null }
    );
  },

  // ── Chatbot Studio Channels (Facebook & Zalo OA) ───────────────────────────

  async getFacebookPageConfig(chatbotId) {
    const response = await api.get(`/ai/chatbot/custom-chatbots/${chatbotId}/channels`);
    const channels = response?.data?.data || response?.data || [];
    const channel = Array.isArray(channels)
      ? channels.find((c) => c.channel_type === 'facebook' && c.is_active !== false)
      : null;
    return {
      ...(response?.data || {}),
      data: channel || null,
    };
  },

  async saveFacebookPageConfig(chatbotId, data) {
    const response = await api.post(
      `/ai/chatbot/custom-chatbots/${chatbotId}/channels/facebook`,
      data
    );
    return response.data;
  },

  /**
   * List Facebook Pages that the current user has connected
   * (in ChannelSettings → tab Facebook), with a flag for which one is
   * currently active on this chatbot.
   * Used by DeployTab's Facebook picker.
   */
  async getFacebookPagesForChatbot(chatbotId) {
    const response = await api.get(`/ai/chatbot/custom-chatbots/${chatbotId}/facebook-pages`);
    return response.data;
  },

  async getZaloOaConfig(chatbotId) {
    const response = await api.get(`/ai/chatbot/custom-chatbots/${chatbotId}/channels`);
    const channels = response?.data?.data || response?.data || [];
    const channel = Array.isArray(channels)
      ? channels.find((c) => c.channel_type === 'zalo_oa' && c.is_active !== false)
      : null;
    return {
      ...(response?.data || {}),
      data: channel || null,
    };
  },

  async saveZaloOaConfig(chatbotId, data) {
    const response = await api.post(
      `/ai/chatbot/custom-chatbots/${chatbotId}/channels/zalo-oa`,
      data
    );
    return response.data;
  },

  // ── Zalo OA Multi-Account & Per-Chatbot Settings ──────────────────────────
  async getZaloOaAccountsForChatbot(chatbotId) {
    const response = await api.get(`/ai/chatbot/custom-chatbots/${chatbotId}/zalo-oa-accounts`);
    return response.data;
  },

  async toggleZaloOaAccountForChatbot(chatbotId, connectionId, isActive) {
    const response = await api.post(
      `/ai/chatbot/custom-chatbots/${chatbotId}/zalo-oa-accounts/${connectionId}/toggle`,
      { is_active: isActive }
    );
    return response.data;
  },

  async listWorkspaceZaloOaAccounts() {
    const response = await api.get('/zalo-oa/accounts');
    return response.data;
  },

  async connectWorkspaceZaloOaAccount(data) {
    const response = await api.post('/zalo-oa/accounts', data);
    return response.data;
  },

  async disconnectWorkspaceZaloOaAccount(connectionId) {
    const response = await api.delete(`/zalo-oa/accounts/${connectionId}`);
    return response.data;
  },

  async getZaloDomainVerification() {
    const response = await api.get('/zalo-oa/domain-verify');
    return response.data;
  },

  async saveZaloDomainVerification(code) {
    const response = await api.post('/zalo-oa/domain-verify', { verification_code: code });
    return response.data;
  },

  // ── WhatsApp per-chatbot enable (DeployTab modal) ──────────────────────────

  // List all WhatsApp accounts owned by the user, optionally scoped to one chatbot.
  // The flag `chatbot_enabled` reflects per-chatbot enable for the chosen chatbot.
  listWhatsAppAccountsWithChatbotSettings(chatbotId) {
    const params = chatbotId == null || chatbotId === ''
      ? null
      : { chatbot_id: chatbotId };
    return api.get('/ai/chatbot/whatsapp-accounts/chatbot', { params });
  },

  // Toggle per-chatbot AI enable for a WhatsApp account. Lazily creates the
  // (user, whatsapp account, chatbot) tuple on first call.
  //
  // accountId shape:
  //   - string starting with "<userId>-" → Baileys session_key (gửi kèm session_key)
  //   - number                       → Cloud API id_channel_connection (legacy)
  //   - object { provider, id, session_key } → caller có thể truyền sẵn
  toggleWhatsAppAccountChatbot(accountId, enabled, idChatbot) {
    let payload = { enabled, id_chatbot: idChatbot ?? null };
    let url;

    if (typeof accountId === 'string') {
      // Baileys: accountId chính là session_key ("${userId}-${shortKey}")
      payload.session_key = accountId;
      url = `/ai/chatbot/whatsapp-account/chatbot/toggle`;
    } else if (typeof accountId === 'object' && accountId !== null) {
      // Caller đã biết provider
      if (accountId.provider === 'baileys' && accountId.session_key) {
        payload.session_key = accountId.session_key;
        url = `/ai/chatbot/whatsapp-account/chatbot/toggle`;
      } else if (accountId.id != null) {
        payload.id_channel_connection = accountId.id;
        url = `/ai/chatbot/whatsapp-account/${accountId.id}/chatbot/toggle`;
      } else {
        url = `/ai/chatbot/whatsapp-account/chatbot/toggle`;
      }
    } else {
      payload.id_channel_connection = accountId;
      url = `/ai/chatbot/whatsapp-account/${accountId}/chatbot/toggle`;
    }
    return api.post(url, payload);
  },

  // ── Studio chatbots (used by WhatsAppSettings to pick a chatbot) ───────────

  listCustomChatbots(params = {}) {
    return api.get('/ai/chatbot/custom-chatbots', { params });
  },

  // ── Telegram Personal Account (managed by Python telegram-gateway) ──────

  /**
   * Single-channel status for the in-process personal-account
   * gateway (telegram). Cheap, used when one settings page needs
   * only its own channel — but `getPersonalAccountsHealth` is
   * preferred when both pages need to know.
   */
  getTelegramAccountStatus({ signal } = {}) {
    return api.get('/ai/chatbot/personal-account-status/telegram', { signal });
  },

  /**
   * Multi-channel status endpoint that covers Telegram in one
   * round-trip. The poll loop hits this when both banners are
   * visible so we don't double the auth-chain overhead (JWT verify,
   * permission check, request log) every 30s.
   *
   * Response shape:
   *   {
   *     success: true,
   *     data: {
   *       channels: { telegram: {...} },
   *       allHealthy: boolean,
   *       checkedAt: ISO timestamp
   *     }
   *   }
   */
  getPersonalAccountsHealth({ signal } = {}) {
    return api.get('/ai/chatbot/personal-accounts-health', { signal });
  },

  // Bắt đầu QR login flow, trả về QR image base64.
  initTelegramLogin({ signal } = {}) {
    // Server caps the mtcute TCP handshake at TELEGRAM_CONNECT_TIMEOUT_MS
    // (default 15s, override được qua env). Client timeout đặt CAO HƠN
    // server cap + buffer rộng để:
    //   1. Server trả TELEGRAM_CONNECT_TIMEOUT (504) trước → user thấy
    //      message rõ ràng ("không thể kết nối tới Telegram DC, kiểm
    //      tra firewall / mạng") thay vì axios ECONNABORTED mơ hồ.
    //   2. Từ VN tới Telegram DC (Amsterdam/Singapore) latency đo được
    //      thực tế 300-800ms, nhưng TCP+TLS handshake có thể tốn
    //      20-40s trong window khởi động lạnh (cold path) do DC IP
    //      rotation / mtcute tạo encryption keys lần đầu. Đặt 60s
    //      cho đủ buffer trước khi fallback về server-side cap.
    return api.post('/ai/chatbot/telegram-accounts/init', {}, { timeout: 60000, signal });
  },

  // Poll trạng thái QR login. Khi success, trả về account row.
  checkTelegramLoginStatus(sessionId) {
    return api.get(`/ai/chatbot/telegram-accounts/status/${encodeURIComponent(sessionId)}`);
  },

  // Hủy QR login flow.
  cancelTelegramLogin(sessionId) {
    return api.delete(`/ai/chatbot/telegram-accounts/login/${encodeURIComponent(sessionId)}`);
  },

  // List Telegram accounts (Channel Settings).
  listTelegramAccounts({ signal } = {}) {
    return api.get('/ai/chatbot/telegram-accounts', { signal });
  },

  // Xóa tài khoản Telegram vĩnh viễn.
  deleteTelegramAccount(id) {
    return api.delete(`/ai/chatbot/telegram-accounts/${id}`);
  },

  // Ngắt kết nối Telegram, giữ row lịch sử.
  logoutTelegramAccount(id) {
    return api.post(`/ai/chatbot/telegram-accounts/${id}/logout`);
  },

  // DeployTab modal: list accounts kèm enable flag cho một chatbot cụ thể.
  listTelegramAccountsWithChatbotSettings(chatbotId) {
    const params = chatbotId == null || chatbotId === ''
      ? null
      : { chatbot_id: chatbotId };
    return api.get('/ai/chatbot/telegram-accounts/chatbot', { params });
  },

  // DeployTab modal: bật/tắt chatbot cho Telegram account.
  toggleTelegramAccountChatbot(accountId, enabled, idChatbot) {
    return api.post('/ai/chatbot/telegram-account/chatbot/toggle', {
      enabled,
      id_account: accountId,
      id_chatbot: idChatbot ?? null,
    });
  },

  // ── Telegram Personal Account (managed by in-process gateway) ───────
  // Methods defined above (getTelegramAccountStatus, initTelegramLogin,
  // checkTelegramLoginStatus, cancelTelegramLogin, listTelegramAccounts,
  // deleteTelegramAccount, logoutTelegramAccount,
  // listTelegramAccountsWithChatbotSettings, toggleTelegramAccountChatbot).
  // Do NOT redeclare them here — duplicate keys break object literal
  // construction in strict mode and ESLint's no-dupe-keys rule.

  // Delete a conversation
  deleteConversation(conversationId, type = 'zalo_personal') {
    return api.delete(`/ai/chatbot/inbox/conversations/${conversationId}?type=${type}`);
  },

  setConversationAiPaused(conversationId, type, paused) {
    return api.post(`/ai/chatbot/inbox/conversations/${conversationId}/ai-pause`, { type, paused })
      .then((res) => res.data);
  },

  // ── Zalo Personal Sync ──────────────────────────────────────────────────────

  // Get sync status
  getZaloSyncStatus() {
    return api.get('/ai/chatbot/zalo-personal/sync/status');
  },

  // Sync all (contacts + groups)
  syncZaloAll(accountId) {
    return api.get('/ai/chatbot/zalo-personal/sync', {
      params: accountId != null ? { accountId } : undefined,
    });
  },

  // Sync contacts only
  syncZaloContacts(accountId) {
    return api.get('/ai/chatbot/zalo-personal/sync/contacts', {
      params: accountId != null ? { accountId } : undefined,
    });
  },

  // Sync chat history for a specific conversation
  syncZaloChatHistory(externalId, isGroup, options = {}) {
    return api.post('/ai/chatbot/zalo-personal/sync/chat-history', {
      externalId,
      isGroup,
      limit: options.limit || 50,
      beforeMsgId: options.beforeMsgId,
      accountId: options.accountId,
    });
  },

  // Get synced friends from DB
  getZaloFriends({ accountId, search = '', page = 1, limit = 50 } = {}) {
    return api.get('/ai/chatbot/zalo-personal/friends', {
      params: {
        accountId,
        ...(search ? { search } : {}),
        page,
        limit,
      },
    });
  },

  // AI Activity Daily Report
  getAiActivityReport({ date, accountId } = {}) {
    return api.get('/ai/chatbot/inbox/ai-activity', {
      params: {
        ...(date ? { date } : {}),
        ...(accountId != null ? { accountId } : {}),
      },
    });
  },

  // Resume all paused AI conversations
  resumeAllAi() {
    return api.post('/ai/chatbot/inbox/ai-activity/resume-all');
  },

  // Summarize daily conversations with Gemini
  summarizeAiActivity({ date } = {}) {
    return api.post('/ai/chatbot/inbox/ai-activity/summarize', { date });
  },

  // Contact Alerts (PR-2)
  getContactAlerts({ status, channel, accountId, contactType, limit, offset } = {}) {
    return api.get('/ai/chatbot/inbox/contact-alerts', {
      params: {
        ...(status ? { status } : {}),
        ...(channel && channel !== 'all' ? { channel } : {}),
        ...(accountId && accountId !== 'all' ? { accountId } : {}),
        ...(contactType && contactType !== 'all' ? { contactType } : {}),
        ...(limit != null ? { limit } : {}),
        ...(offset != null ? { offset } : {}),
      },
    });
  },

  markContactAlertHandled(id) {
    return api.post(`/ai/chatbot/inbox/contact-alerts/${id}/handled`);
  },

  unmarkContactAlertHandled(id) {
    return api.delete(`/ai/chatbot/inbox/contact-alerts/${id}/handled`);
  },

  getContactAlertSettings() {
    return api.get('/ai/chatbot/inbox/contact-alerts/settings');
  },

  updateContactAlertSettings({ emailEnabled }) {
    return api.put('/ai/chatbot/inbox/contact-alerts/settings', { emailEnabled });
  },

  // ── Inbox CRM Mini (Tags, Notes, Quick Replies, AI Assist & Quick Save Customer) ──
  getInboxCrmMetaMap() {
    return Promise.resolve(api.get('/ai/chatbot/inbox/crm-meta')).then((r) => r?.data);
  },

  saveConversationCrmMeta(conversationId, { type, crmTag, internalNote, followUpAt, followUpNote }) {
    return Promise.resolve(
      api.put(`/ai/chatbot/inbox/conversations/${conversationId}/crm-meta`, {
        type,
        crmTag,
        internalNote,
        followUpAt: followUpAt ?? null,
        followUpNote: followUpNote ?? '',
      })
    ).then((r) => r?.data);
  },

  getInboxFollowUps() {
    return Promise.resolve(api.get('/ai/chatbot/inbox/follow-ups')).then((r) => r?.data);
  },

  getInboxBankAccount() {
    return Promise.resolve(api.get('/ai/chatbot/inbox/bank-account')).then((r) => r?.data);
  },

  saveInboxBankAccount({ bankBin, bankName, accountNo, accountName }) {
    return Promise.resolve(
      api.put('/ai/chatbot/inbox/bank-account', { bankBin, bankName, accountNo, accountName })
    ).then((r) => r?.data);
  },

  getInboxQuickReplies() {
    return Promise.resolve(api.get('/ai/chatbot/inbox/quick-replies')).then((r) => r?.data);
  },

  saveInboxQuickReplies(items) {
    return Promise.resolve(api.put('/ai/chatbot/inbox/quick-replies', { items })).then((r) => r?.data);
  },

  requestInboxAiAssist(conversationId, { mode, messages, visitorName }) {
    return Promise.resolve(
      api.post(`/ai/chatbot/inbox/conversations/${conversationId}/ai-assist`, {
        mode,
        messages,
        visitorName,
      })
    ).then((r) => r?.data);
  },

  quickSaveInboxCustomer({ name, phone, email }) {
    return Promise.resolve(
      api.post('/customers', {
        fullName: name,
        phone: phone || undefined,
        email: email || undefined,
        source: 'inbox',
      })
    ).then((r) => r?.data);
  },
};

export default chatbotApiService;

