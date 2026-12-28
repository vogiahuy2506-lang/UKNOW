import api from './api';
import { generateIdempotencyKey } from '../utils/idempotency.util';

const chatbotApi = {
  // ── Knowledge Base ─────────────────────────────────────────────

  listKBs: async () => {
    const response = await api.get('/ai/chatbot/kb');
    return response.data;
  },

  getKB: async (id) => {
    const response = await api.get(`/ai/chatbot/kb/${id}`);
    return response.data;
  },

  createKB: async (data) => {
    const response = await api.post('/ai/chatbot/kb', data);
    return response.data;
  },

  updateKB: async (id, data) => {
    const response = await api.put(`/ai/chatbot/kb/${id}`, data);
    return response.data;
  },

  deleteKB: async (id) => {
    const response = await api.delete(`/ai/chatbot/kb/${id}`);
    return response.data;
  },

  listDocuments: async (kbId) => {
    const response = await api.get(`/ai/chatbot/kb/${kbId}/documents`);
    return response.data;
  },

  uploadDocument: async (kbId, formData) => {
    const response = await api.post(`/ai/chatbot/kb/${kbId}/documents/upload`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 60000,
    });
    return response.data;
  },

  addTextDocument: async (kbId, { title, content }) => {
    const response = await api.post(`/ai/chatbot/kb/${kbId}/documents/text`, { title, content });
    return response.data;
  },

  addUrlDocument: async (kbId, { title, url }) => {
    const response = await api.post(`/ai/chatbot/kb/${kbId}/documents/url`, { title, url });
    return response.data;
  },

  deleteDocument: async (kbId, docId) => {
    const response = await api.delete(`/ai/chatbot/kb/${kbId}/documents/${docId}`);
    return response.data;
  },

  reprocessDocument: async (kbId, docId) => {
    const response = await api.post(`/ai/chatbot/kb/${kbId}/documents/${docId}/reprocess`);
    return response.data;
  },

  getChunks: async (kbId, { limit = 100, offset = 0 } = {}) => {
    const response = await api.get(`/ai/chatbot/kb/${kbId}/chunks`, {
      params: { limit, offset },
    });
    return response.data;
  },

  // ── Sub-Assistant ───────────────────────────────────────────

  listSubAssistants: async () => {
    const response = await api.get('/ai/chatbot/sub-assistants');
    return response.data;
  },

  getSubAssistant: async (id) => {
    const response = await api.get(`/ai/chatbot/sub-assistants/${id}`);
    return response.data;
  },

  createSubAssistant: async (data) => {
    const response = await api.post('/ai/chatbot/sub-assistants', data);
    return response.data;
  },

  updateSubAssistant: async (id, data) => {
    const response = await api.put(`/ai/chatbot/sub-assistants/${id}`, data);
    return response.data;
  },

  deleteSubAssistant: async (id) => {
    const response = await api.delete(`/ai/chatbot/sub-assistants/${id}`);
    return response.data;
  },

  // ── Chatbot Settings ─────────────────────────────────────────

  getChatbotSettings: async (channel) => {
    const response = await api.get(`/ai/chatbot/chatbot/settings/${channel}`);
    return response.data;
  },

  updateChatbotSettings: async (channel, data) => {
    const response = await api.put(`/ai/chatbot/chatbot/settings/${channel}`, data);
    return response.data;
  },

  // ── Channel Connections ────────────────────────────────────────

  listChannels: async () => {
    const response = await api.get('/ai/chatbot/channels');
    return response.data;
  },


  disconnectChannel: async (channel) => {
    const response = await api.delete(`/ai/chatbot/channels/${channel}`);
    return response.data;
  },

  // Test connections
  testZaloOA: async (data) => {
    const response = await api.post('/ai/chatbot/channels/test/zalo-oa', data);
    return response.data;
  },

  testFacebook: async (data) => {
    const response = await api.post('/ai/chatbot/channels/test/facebook', data);
    return response.data;
  },


  // Complete Facebook OAuth connection for chatbot
  completeFacebookOAuthForChatbot: async (chatbotId, data) => {
    const response = await api.post(`/ai/chatbot/custom-chatbots/${chatbotId}/channels/facebook`, data);
    return response.data;
  },

  // ── Web Widget ───────────────────────────────────────────────

  listWidgets: async () => {
    const response = await api.get('/ai/chatbot/widgets');
    return response.data;
  },

  createWidget: async (data) => {
    const response = await api.post('/ai/chatbot/widgets', data);
    return response.data;
  },

  updateWidget: async (id, data) => {
    const response = await api.put(`/ai/chatbot/widgets/${id}`, data);
    return response.data;
  },

  deleteWidget: async (id) => {
    const response = await api.delete(`/ai/chatbot/widgets/${id}`);
    return response.data;
  },

  // ── Custom Chatbots (Studio) ────────────────────────────────────────

  // List all chatbots for current user
  listChatbots: async (params = {}) => {
    const response = await api.get('/ai/chatbot/custom-chatbots', { params });
    return response.data;
  },

  // Create a new chatbot
  createChatbot: async (data) => {
    const response = await api.post('/ai/chatbot/custom-chatbots', data);
    return response.data;
  },

  // Get chatbot details
  getChatbot: async (chatbotId) => {
    const response = await api.get(`/ai/chatbot/custom-chatbots/${chatbotId}`);
    return response.data;
  },

  // Update chatbot (includes widget_settings and suggested_questions)
  updateChatbot: async (chatbotId, data) => {
    const response = await api.put(`/ai/chatbot/custom-chatbots/${chatbotId}`, data);
    return response.data;
  },

  // Bật/tắt link công khai theo id số (/chat/<id>) cho từng chatbot. Tắt trả khoá mới nếu khoá cũ dạng chatbot_<số>.
  setPublicNumericId: async (chatbotId, enabled) => {
    const response = await api.put(`/ai/chatbot/custom-chatbots/${chatbotId}/public-numeric-id`, { enabled });
    return response.data;
  },

  // Delete chatbot
  deleteChatbot: async (chatbotId) => {
    const response = await api.delete(`/ai/chatbot/custom-chatbots/${chatbotId}`);
    return response.data;
  },

  // ── Chatbot Channel Connections ──────────────────────────────────

  // Get all channels for a chatbot
  getChatbotChannels: async (chatbotId) => {
    const response = await api.get(`/ai/chatbot/custom-chatbots/${chatbotId}/channels`);
    return response.data;
  },

  // Connect Zalo OA to chatbot
  connectChatbotZaloOA: async (chatbotId, data) => {
    const response = await api.post(`/ai/chatbot/custom-chatbots/${chatbotId}/channels/zalo-oa`, data);
    return response.data;
  },

  // Connect Facebook to chatbot
  connectChatbotFacebook: async (chatbotId, data) => {
    const response = await api.post(`/ai/chatbot/custom-chatbots/${chatbotId}/channels/facebook`, data);
    return response.data;
  },

  // Disconnect channel from chatbot
  disconnectChatbotChannel: async (chatbotId, channelType) => {
    const response = await api.delete(`/ai/chatbot/custom-chatbots/${chatbotId}/channels/${channelType}`);
    return response.data;
  },

  // Sao chép toàn bộ chatbot (config + knowledge + embedding) cho người nhận.
  // Người nhận phải tồn tại trong hệ thống; sau khi clone họ sở hữu bản độc lập.
  shareChatbot: async (chatbotId, { recipientEmail } = {}) => {
    const response = await api.post(`/ai/chatbot/custom-chatbots/${chatbotId}/share`, { recipientEmail });
    return response.data;
  },

  // Chat with chatbot (returns AI response)
  chatWithChatbot: async (chatbotId, messages) => {
    const response = await api.post(`/ai/chatbot/studio/chatbots/${chatbotId}/chat`, { messages });
    return response.data;
  },

  // Chat sessions
  getChatbotSessions: async (chatbotId) => {
    const response = await api.get(`/ai/chatbot/studio/chatbots/${chatbotId}/sessions`);
    return response.data;
  },

  getChatbotSessionMessages: async (chatbotId, sessionId) => {
    const response = await api.get(`/ai/chatbot/studio/chatbots/${chatbotId}/sessions/${sessionId}/messages`);
    return response.data;
  },

  deleteChatbotSession: async (chatbotId, sessionId) => {
    const response = await api.delete(`/ai/chatbot/studio/chatbots/${chatbotId}/sessions/${sessionId}`);
    return response.data;
  },

  // ── Unified Inbox ────────────────────────────────────────────────

  getConversations: async ({ channel, status, date, search, limit = 20, offset = 0, zaloAccountId, kind, unreadOnly } = {}) => {
    const response = await api.get('/ai/chatbot/inbox/conversations', {
      params: { channel, status, date, search, limit, offset, zaloAccountId, kind, unreadOnly },
    });
    return response.data;
  },

  getConversation: async (id, type = 'channel') => {
    const response = await api.get(`/ai/chatbot/inbox/conversations/${id}`, {
      params: { type },
    });
    return response.data;
  },

  getMessages: async (id, type = 'channel', { limit = 50, before } = {}) => {
    const response = await api.get(`/ai/chatbot/inbox/conversations/${id}/messages`, {
      params: { type, limit, before },
    });
    return response.data;
  },

  /**
   * `fromMessageId` (tuỳ chọn): chỉ đánh dấu đọc từ tin đó trở về sau — phần khung đọc đã tải (H-01).
   * Trả `{ data: { remainingUnread } }`: số tin khách còn chưa đọc (tin cũ chưa tải).
   */
  markAsRead: async (id, type = 'channel', { fromMessageId } = {}) => {
    const response = await api.post(`/ai/chatbot/inbox/conversations/${id}/read`, { type, fromMessageId });
    return response.data;
  },

  setConversationAiPaused: async (id, type, paused) => {
    const response = await api.post(`/ai/chatbot/inbox/conversations/${id}/ai-pause`, { type, paused });
    return response.data;
  },

  /** Kênh user có trong Hộp thư — để chỉ hiện tab của kênh đó (H-12). Trả `{ data: { channels: [...] } }`. */
  getInboxChannels: async () => {
    const response = await api.get('/ai/chatbot/inbox/channels');
    return response.data;
  },

  /** "Đánh dấu tất cả đã đọc" theo bộ lọc đang xem. Trả `{ data: { updatedMessages } }`. */
  markAllAsRead: async ({ channel, zaloAccountId, search, date, kind } = {}) => {
    const response = await api.post('/ai/chatbot/inbox/read-all', { channel, zaloAccountId, search, date, kind });
    return response.data;
  },

  /** Số hội thoại 1-1 có tin chưa đọc trong phạm vi đang xem (tab kênh + tài khoản Zalo) — H-03. */
  getUnreadCount: async ({ channel, zaloAccountId } = {}) => {
    const response = await api.get('/ai/chatbot/inbox/unread-count', {
      params: { channel, zaloAccountId },
    });
    return response?.data;
  },

  /**
   * Vé SSE ngắn hạn, dùng một lần (H-04): EventSource không gửi được header nên trước đây JWT nằm trên URL.
   * Gọi qua axios nên mang Bearer + X-Owner-Context như mọi API; trả `{ success, data: { ticket, expiresInSeconds } }`.
   */
  createInboxStreamTicket: async () => {
    const response = await api.post('/ai/chatbot/inbox/stream-ticket');
    return response.data;
  },

  sendMessage: async (id, { type = 'channel', content, attachments, replyTo } = {}, options = {}) => {
    const key = options.idempotencyKey || generateIdempotencyKey();
    const response = await api.post(`/ai/chatbot/inbox/conversations/${id}/messages`, {
      type,
      content,
      attachments,
      replyTo,
    }, {
      ...options,
      headers: {
        'Idempotency-Key': key,
        ...(options.headers || {}),
      },
    });
    return response.data;
  },

  uploadInboxAttachment: async (_conversationId, file) => {
    const formData = new FormData();
    formData.append('file', file);
    const response = await api.post('/ai/chatbot/inbox/attachments', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return response.data;
  },

  retryMessage: async (messageId, { type }, options = {}) => {
    const key = options.idempotencyKey || `msg_${messageId}`;
    const response = await api.post(`/ai/chatbot/inbox/messages/${messageId}/retry`, { type }, {
      ...options,
      headers: {
        'Idempotency-Key': key,
        ...(options.headers || {}),
      },
    });
    return response.data;
  },

  // ── Outbox ───────────────────────────────────────────────────────

  getOutboxMessages: async ({ channel, search, startDate, endDate, limit = 20, offset = 0 } = {}) => {
    const response = await api.get('/ai/chatbot/inbox/outbox', {
      params: { channel, search, startDate, endDate, limit, offset },
    });
    return response.data;
  },

  getOutboxMessage: async (id) => {
    const response = await api.get(`/ai/chatbot/inbox/outbox/${id}`);
    return response.data;
  },

  // ── Inbox CRM Mini (Tags, Notes, Quick Replies & AI Assist) ──────

  getInboxCrmMetaMap: async () => {
    const response = await api.get('/ai/chatbot/inbox/crm-meta');
    return response.data;
  },

  saveConversationCrmMeta: async (conversationId, { type, crmTag, internalNote }) => {
    const response = await api.put(`/ai/chatbot/inbox/conversations/${conversationId}/crm-meta`, {
      type,
      crmTag,
      internalNote,
    });
    return response.data;
  },

  getInboxQuickReplies: async () => {
    const response = await api.get('/ai/chatbot/inbox/quick-replies');
    return response.data;
  },

  saveInboxQuickReplies: async (items) => {
    const response = await api.put('/ai/chatbot/inbox/quick-replies', { items });
    return response.data;
  },

  requestInboxAiAssist: async (conversationId, { mode, messages, visitorName }) => {
    const response = await api.post(`/ai/chatbot/inbox/conversations/${conversationId}/ai-assist`, {
      mode,
      messages,
      visitorName,
    });
    return response.data;
  },
};

export default chatbotApi;
