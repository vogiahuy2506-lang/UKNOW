import api from './api';

// Phase 1: Inbox Reaction & Undo
export const addZaloInboxReaction = (conversationId, messageId, payload) =>
  api.post(`/ai/chatbot/inbox/conversations/${conversationId}/messages/${messageId}/reaction`, payload);

export const undoZaloInboxMessage = (conversationId, messageId, payload) =>
  api.post(`/ai/chatbot/inbox/conversations/${conversationId}/messages/${messageId}/undo`, payload);

// Phase 2: Rich Media & Cards
export const sendZaloLink = (payload) => api.post('/zalo-advanced/send-link', payload);
export const sendZaloVideo = (payload) => api.post('/zalo-advanced/send-video', payload);
export const sendZaloVoice = (payload) => api.post('/zalo-advanced/send-voice', payload);
export const sendZaloCard = (payload) => api.post('/zalo-advanced/send-card', payload);
export const sendZaloBankCard = (payload) => api.post('/zalo-advanced/send-bank-card', payload);

// Phase 3: Group Automation & Community
export const inviteUserToZaloGroups = (payload) => api.post('/zalo-advanced/groups/invite', payload);
export const createZaloGroupPoll = (payload) => api.post('/zalo-advanced/groups/poll', payload);
export const createZaloReminder = (payload) => api.post('/zalo-advanced/groups/reminder', payload);
export const createZaloGroupNote = (payload) => api.post('/zalo-advanced/groups/note', payload);

// Phase 4: CRM Sync & Message Recovery
export const getZaloFriendRequestStatus = (params) => api.get('/zalo-advanced/friends/request-status', { params });
export const updateZaloFriendAlias = (payload) => api.put('/zalo-advanced/friends/alias', payload);
export const getZaloLabels = (accountId) => api.get('/zalo-advanced/labels', { params: { accountId } });
export const updateZaloLabels = (payload) => api.put('/zalo-advanced/labels', payload);
export const syncZaloMessages = (payload) => api.post('/zalo-advanced/messages/sync', payload);
export const getZaloGroupHistory = (params) => api.get('/zalo-advanced/groups/history', { params });

export default {
  addZaloInboxReaction,
  undoZaloInboxMessage,
  sendZaloLink,
  sendZaloVideo,
  sendZaloVoice,
  sendZaloCard,
  sendZaloBankCard,
  inviteUserToZaloGroups,
  createZaloGroupPoll,
  createZaloReminder,
  createZaloGroupNote,
  getZaloFriendRequestStatus,
  updateZaloFriendAlias,
  getZaloLabels,
  updateZaloLabels,
  syncZaloMessages,
  getZaloGroupHistory,
};
