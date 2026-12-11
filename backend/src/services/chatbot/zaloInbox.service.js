/**
 * Zalo Personal Inbox Service
 *
 * Xử lý tin nhắn đến từ Zalo cá nhân qua zca-js event listener.
 *
 * Luồng hoạt động:
 * 1. User login/connect Zalo cá nhân → đăng ký listener
 * 2. Khi có tin nhắn đến → xử lý qua event handler
 * 3. Lưu tin nhắn visitor vào zalo_personal_messages với role='visitor'
 * 4. Tạo conversation nếu chưa có
 * 5. Route đến AI chatbot (nếu có cấu hình cho tài khoản này)
 * 6. Lưu response của AI (role='bot')
 */
import zaloInboxRepository from '../../repositories/chatbot/zaloInbox.repository.js';
import chatbotRepository from '../../repositories/ai/chatbot.repository.js';
import zaloPersonalAdapter from './channelAdapters/zaloPersonal.adapter.js';
import zaloPersonalRepository from '../../repositories/chatbot/zaloPersonal.repository.js';
import chatRouterService from './chatRouter.service.js';
import chatbotZaloAccountRepository from '../../repositories/chatbot/chatbotZaloAccount.repository.js';
import zaloAccountSessionService from '../zalo/zaloAccountSession.service.js';
import zaloFriendAutoAcceptService from '../zalo/zaloFriendAutoAccept.service.js';
import sseService from '../sse.service.js';
import unifiedInboxRepository from '../../repositories/ai/unifiedInbox.repository.js';
import { isZaloAccountChatbotEnabled } from '../../utils/zaloAccountChatbotGate.util.js';
import inboundReplyDebounceService from './inboundReplyDebounce.service.js';
import { formatBatchedContent } from '../../utils/chatbotReplyBatch.util.js';
import {
  drainPendingAccounts,
  markAccountRegistered,
  isAccountRegistered,
  unmarkAccountRegistered,
  removeAccount,
  listRegisteredAccounts,
} from '../zalo/zaloAccountRegistry.service.js';
import {
  buildPlaceholderGroupName,
  extractGroupNameFromApiResult,
  isPlaceholderGroupName,
  normalizeZaloGroupId,
} from '../../utils/zaloGroupName.util.js';
import { resolveConversationExternalId, isInboxSendEcho } from '../../utils/zaloPersonalMessage.util.js';
import { LRUCache } from '../../utils/lruCache.util.js';
import { buildAiPausePayload } from '../../utils/aiHandoffResume.util.js';
import db from '../../config/database.js';
import { AI_UNAVAILABLE_SOURCE, unavailableMetadata } from '../../utils/aiUnavailable.util.js';

/** Giá trị đầu tiên "có cấu hình": không null/undefined và (nếu là chuỗi) không rỗng. */
function pickConfigured(...values) {
  for (const v of values) {
    if (v == null) continue;
    if (typeof v === 'string' && v.trim() === '') continue;
    return v;
  }
  return null;
}

/**
 * Tiny deterministic string → small integer hash, used as a stable seed for
 * round-robin chatbot selection. Goal is uniform distribution across the
 * enabled chatbots so concurrent visitors are spread evenly; cryptographic
 * quality is not needed.
 */
function hashStringToSeed(input) {
  const str = String(input || '');
  let h = 2166136261 >>> 0; // FNV-1a 32-bit offset basis
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0; // FNV prime
  }
  return h;
}

class ZaloPersonalInboxService {
  constructor() {
    // Map accountId → zalo_setting_id cache
    this.zaloSettingCache = new Map();
    // Cache danh sách active accounts (tránh query DB mỗi 5 phút)
    this._accountCache = {
      data: [],
      timestamp: 0,
      ttlMs: 5 * 60 * 1000, // 5 phút
    };
    // Track accounts đã đăng ký (để tránh duplicate log)
    this._registeredAccounts = new Set();
    // Mutex để tránh race condition khi nhiều cron chạy đồng thời
    this._isRefreshing = false;
    // Cache group info & user profiles riêng biệt với TTL 30 phút và max 5000 entries
    this._groupNameCache = new LRUCache(5000, 30 * 60 * 1000);
    this._userProfileCache = new LRUCache(5000, 30 * 60 * 1000);
  }

  /**
   * Lấy tên nhóm từ Zalo API (có cache)
   */
  async getGroupName(accountId, groupId) {
    const { bare, raw } = normalizeZaloGroupId(groupId);
    if (!bare) return null;

    const cacheKey = `${accountId}:group:${bare}`;
    if (this._groupNameCache.has(cacheKey)) {
      return this._groupNameCache.get(cacheKey);
    }

    const dbName = await zaloInboxRepository.findGroupNameById(accountId, bare);
    if (dbName && !isPlaceholderGroupName(dbName, bare)) {
      this._groupNameCache.set(cacheKey, dbName);
      return dbName;
    }

    const api = zaloAccountSessionService.getAccountApi(accountId);
    if (!api) {
      console.warn(`[ZaloInbox] getGroupName: No API for account ${accountId}`);
      return null;
    }

    const apiIds = [...new Set([bare, raw].filter(Boolean))];
    for (const apiId of apiIds) {
      try {
        console.log(`[ZaloInbox] getGroupName: Calling API for group ${apiId}`);
        const result = await api.getGroupInfo(apiId);
        const groupName = extractGroupNameFromApiResult(result, apiId);
        if (groupName && !isPlaceholderGroupName(groupName, apiId)) {
          this._groupNameCache.set(cacheKey, groupName);
          console.log(`[ZaloInbox] getGroupName(${apiId}) = "${groupName}"`);
          return groupName;
        }
        console.warn(`[ZaloInbox] getGroupName: No name found in result for ${apiId}`);
      } catch (err) {
        console.warn(`[ZaloInbox] getGroupName failed for ${apiId}:`, err.message);
      }
    }

    return null;
  }

  /**
   * Lấy thông tin user profile từ uid (có cache)
   */
  async getUserProfile(accountId, uid) {
    const cacheKey = `${accountId}:user:${uid}`;
    if (this._userProfileCache.has(cacheKey)) {
      return this._userProfileCache.get(cacheKey);
    }

    const api = zaloAccountSessionService.getAccountApi(accountId);
    if (!api) return null;

    try {
      const result = await api.getUserInfo(uid);
      // Response format: { changed_profiles: { [uid]: { displayName, zaloName, ... } } }
      const profile = result?.changed_profiles?.[uid];
      if (profile) {
        this._userProfileCache.set(cacheKey, profile);
        console.log(`[ZaloInbox] getUserProfile(${uid}) = "${profile.displayName || profile.zaloName}"`);
        return profile;
      }
      return null;
    } catch (err) {
      console.warn(`[ZaloInbox] Failed to get user profile for ${uid}:`, err.message);
      return null;
    }
  }

  /**
   * Khôi phục zca-js session từ DB (cookie_text) cho các connected accounts
   * Cần gọi khi startup để đảm bảo session được restore sau restart
   */
  async restoreSessionsFromDb() {
    console.log('[ZaloInbox] restoreSessionsFromDb: STARTING');
    try {
      let accounts, queryError;
      try {
        accounts = await zaloInboxRepository.findConnectedAccountsWithSessions();
      } catch (e) {
        accounts = [];
        queryError = e;
      }

      if (queryError) {
        console.error('[ZaloInbox] Query error:', queryError.message);
        return;
      }

      console.log(`[ZaloInbox] Found ${accounts.length} accounts with valid sessions to restore`);
      if (accounts.length > 0) {
        console.log(`[ZaloInbox] Accounts:`, accounts.map(a => ({ id: a.account_id, is_active: a.is_active, status: a.status, has_cookie: !!a.cookie_text })));
      }

      if (accounts.length === 0) {
        // Debug: check what accounts exist
        const allAccounts = await zaloInboxRepository.findAllAccountsSample();
        console.log('[ZaloInbox] All zalo_settings (sample):', JSON.stringify(allAccounts));
        return;
      }

      // Import zaloSettingsController để gọi restore
      console.log('[ZaloInbox] Importing zaloSettingsController...');
      const { default: zaloSettingsController } = await import('../../controllers/zaloSettings.controller.js');
      console.log('[ZaloInbox] zaloSettingsController imported successfully');
      
      for (const account of accounts) {
        // Skip nếu đã có session
        if (zaloAccountSessionService.getAccountApi(account.account_id)) {
          console.log(`[ZaloInbox] Account ${account.account_id} already has active session`);
          continue;
        }

        try {
          console.log(`[ZaloInbox] Restoring session for account ${account.account_id}...`);
          // Tạo mock request/response để gọi restoreAccountSessionByCookie
          // skipMarkDisconnectedOnFail: true → nếu cookie hỏng thoáng qua thì KHÔNG mark
          // disconnected trong DB; giữ nguyên 'connected' để cron retry sau 5 phút.
          // Chỉ mark disconnected khi user chủ động restore từ UI.
          const mockReq = {
            user: { id: account.id_user, role: 'user' },
            params: { id: String(account.account_id) },
            skipMarkDisconnectedOnFail: true,
          };
          const mockRes = {
            status: () => mockRes,
            json: (data) => {
              if (data.success) {
                console.log(`[ZaloInbox] ✅ Restored session for account ${account.account_id}`);
              } else {
                console.log(`[ZaloInbox] ❌ Failed to restore session for account ${account.account_id}: ${data.message}`);
              }
            }
          };
          
          await zaloSettingsController.restoreAccountSessionByCookie(mockReq, mockRes);
        } catch (error) {
          console.error(`[ZaloInbox] Error restoring session for account ${account.account_id}:`, error.message);
        }
      }

      // Log tổng kết
      const successCount = accounts.filter(a => zaloAccountSessionService.getAccountApi(a.account_id)).length;
      if (successCount < accounts.length) {
        console.log(`[ZaloInbox] ⚠️ ${accounts.length - successCount}/${accounts.length} accounts need QR re-scan (cookie expired)`);
        console.log(`[ZaloInbox] 💡 Go to Zalo Settings to scan QR code for affected accounts`);
      }
    } catch (error) {
      console.error('[ZaloInbox] Error in restoreSessionsFromDb:', error.message, error.stack);
    }
    console.log('[ZaloInbox] restoreSessionsFromDb: DONE');
  }

  /**
   * Lấy danh sách accounts từ cache, chỉ query DB khi cache hết hạn
   */
  async getActiveZaloPersonalAccounts(forceRefresh = false) {
    const now = Date.now();
    if (!forceRefresh && (now - this._accountCache.timestamp) < this._accountCache.ttlMs) {
      return this._accountCache.data;
    }
    const rows = await zaloInboxRepository.findActiveConnectedAccounts();
    this._accountCache.data = rows;
    this._accountCache.timestamp = now;
    return rows;
  }

  /**
   * Invalidate cache khi có account connect/disconnect
   */
  invalidateAccountCache() {
    this._accountCache.timestamp = 0;
    console.log('[ZaloInbox] Account cache invalidated');
  }

  /**
   * Dọn dẹp cache và trạng thái khi tài khoản Zalo bị xóa
   */
  forgetAccount(userId, accountId) {
    if (userId && accountId) {
      this.zaloSettingCache.delete(`${userId}_${accountId}`);
    }
    if (accountId) {
      this._groupNameCache.clearByPrefix(`${accountId}:`);
      this._userProfileCache.clearByPrefix(`${accountId}:`);
    }
    this._accountCache.timestamp = 0;
  }

  /**
   * Get zalo_setting_id for a zalo_personal account
   * Caches the mapping to avoid repeated DB lookups
   */
  async getZaloSettingId(userId, accountId) {
    const cacheKey = `${userId}_${accountId}`;
    if (this.zaloSettingCache.has(cacheKey)) {
      return this.zaloSettingCache.get(cacheKey);
    }

    // Verify account exists and is active
    const row = await zaloInboxRepository.findActiveAccount(accountId, userId);

    if (row) {
      this.zaloSettingCache.set(cacheKey, accountId);
      return accountId;
    }
    return null;
  }

  /**
   * Xác định message type từ Zalo msgType
   */
  getMessageType(msgType) {
    const typeMap = {
      1: 'text',
      2: 'image',
      3: 'audio',
      4: 'video',
      5: 'link',
      6: 'sticker',
      7: 'location',
      8: 'contact',
      9: 'file',
      10: 'gif',
      11: 'video',
      12: 'voice',
    };
    return typeMap[msgType] || 'text';
  }

  /**
   * Kiểm tra tin nhắn đã được lưu chưa
   */
  async isMessageProcessed(externalId, zaloSettingId) {
    if (!externalId || !zaloSettingId) return false;
    return zaloInboxRepository.isMessageProcessed(externalId, zaloSettingId);
  }

  /**
   * Xử lý một tin nhắn đến từ Zalo cá nhân
   */
  async processIncomingMessage(userId, accountId, zaloSettingId, rawMessage, saveResult = null) {
    try {
      const messageId = rawMessage?.msgId || rawMessage?.messageId || rawMessage?.id;
      const senderId = rawMessage?.fromUid || rawMessage?.senderId || rawMessage?.uid;
      let content = rawMessage?.content || rawMessage?.message || rawMessage?.msg || '';
      if (typeof content !== 'string') {
        content = content?.text || content?.message || JSON.stringify(content) || '';
      }
      const timestamp = rawMessage?.timestamp || rawMessage?.time || rawMessage?.createdAt;

      console.log(`[ZaloInbox] processIncomingMessage: msgId=${messageId}, senderId=${senderId}, isSelf=${rawMessage?.isSelf === true}`);

      const zaloThreadType = rawMessage?.type;
      const rawData = rawMessage?._raw || rawMessage;
      const isGroup = zaloThreadType === 1 || zaloThreadType === 2;

      // Nhóm: AI không bao giờ trả lời (skipAiRouting bên dưới). Tin nhóm vẫn phải phát SSE để hội thoại nhảy lên đầu danh sách
      // (H-18). Tin chính chủ gõ trong nhóm thì giữ nguyên hành vi cũ: bỏ qua, không đụng trạng thái AI.
      if (isGroup && rawMessage?.isSelf === true) {
        return;
      }

      // Extract groupId for group messages — luôn chuẩn hoá qua resolveConversationExternalId
      let groupId = null;
      if (isGroup) {
        groupId = rawData?.clientGroupId || rawData?.threadId || rawData?.idTo || null;
      }

      // Lấy tên sender từ raw message
      const senderName = rawMessage?.senderName || rawMessage?.dName || null;
      const groupName = rawMessage?.groupName || null;

      // Validate
      if (!messageId) {
        console.warn('[ZaloInbox] Bỏ qua tin nhắn không hợp lệ (no msgId)');
        return;
      }

      // The adapter must persist an inbound row before this handler runs. Do
      // not generate an AI reply for a message that could not be recorded or
      // assigned a stable history ID.
      if (!saveResult?.messageId) {
        console.warn(`[ZaloInbox] Bỏ qua AI routing vì inbound message chưa được persist: msgId=${messageId}`);
        return;
      }

      // Owner typed from Zalo app: already saved as agent by adapter; pause AI + SSE.
      // Echo of bot replies / inbox-send: skip pause+broadcast (see isInboxSendEcho).
      if (rawMessage.isSelf === true) {
        const externalIdSelf = resolveConversationExternalId({
          isGroup,
          groupId,
          threadId: rawMessage.threadId,
          fromUid: senderId,
        });
        try {
          const conv = await zaloPersonalRepository.findConversation(zaloSettingId, externalIdSelf);
          if (conv?.id) {
            let isEcho = false;
            try {
              const candidates = await zaloPersonalRepository.listRecentAgentEchoCandidates(conv.id);
              isEcho = isInboxSendEcho({
                incomingMsgId: messageId,
                incomingContent: content,
                candidates,
              });
            } catch (echoErr) {
              console.warn('[ZaloInbox] Echo check failed (will pause):', echoErr.message);
            }

            if (isEcho) {
              console.log(`[ZaloInbox] Skip handoff pause for inbox-send echo msgId=${messageId} conv=${conv.id}`);
              return;
            }

            const pausedRow = await zaloPersonalRepository.setAiPaused(conv.id, true);
            const pauseState = await buildAiPausePayload({
              aiPaused: pausedRow.aiPaused,
              aiPausedAt: pausedRow.aiPausedAt,
              ownerUserId: userId,
            });
            sseService.broadcast(String(userId), 'inbox:new_message', {
              conversationId: conv.id,
              // Id tài khoản Zalo: SSE lọc theo việc giao tài khoản cho nhân viên (sse.service.js clientMayReceive).
              zaloAccountId: zaloSettingId,
              channel: 'zalo_personal',
              type: 'zalo_personal',
              message: content,
              messageType: this.getMessageType(rawMessage?.msgType || rawMessage?.type || 1),
              attachments: rawMessage?.attachments || [],
              attachmentUrl: rawMessage?.attachmentUrl || null,
              senderId: senderId,
              senderName: senderName,
              senderAvatar: rawMessage?.senderAvatar || null,
              isGroup: isGroup,
              groupId: isGroup ? groupId : null,
              groupName: isGroup ? groupName : null,
              visitorName: conv.visitor_name || null,
              role: 'agent',
              isSelf: true,
              timestamp,
              ...pauseState,
            });
          }
        } catch (e) {
          console.warn('[ZaloInbox] Failed to pause AI / SSE after owner message:', e.message);
        }
        return;
      }

      // Determine externalId — cùng công thức với adapter.saveMessageToDatabase
      const externalId = resolveConversationExternalId({
        isGroup,
        groupId,
        threadId: rawMessage.threadId,
        fromUid: senderId,
      });
      const { bare: bareGroupId } = isGroup
        ? normalizeZaloGroupId(groupId)
        : { bare: null };

      // Check existing conversation
      let existingConv = null;
      try {
        existingConv = await zaloPersonalRepository.findConversation(zaloSettingId, externalId);
      } catch (e) {
        console.error(`[ZaloInbox] findConversation error: ${e.message}`);
      }

      // Skip AI for group messages
      let skipAiRouting = isGroup;
      
      // Additional check for personal messages that were previously in a group
      if (!isGroup && existingConv?.visitor_info) {
        try {
          const convInfo = typeof existingConv.visitor_info === 'string' 
            ? JSON.parse(existingConv.visitor_info) 
            : existingConv.visitor_info;
          if (convInfo?.is_group === true) {
            skipAiRouting = false;
          }
        } catch {
          // ignore parse errors
        }
      }

      // Message type
      const msgType = rawMessage?.msgType || rawMessage?.type || 1;
      const messageType = this.getMessageType(msgType);

      // Resolve sender name via API if not available
      let resolvedSenderName = senderName;
      if (!senderName && senderId && !isGroup) {
        try {
          const profile = await this.getUserProfile(accountId, senderId);
          if (profile) {
            resolvedSenderName = profile.displayName || profile.zaloName;
          }
        } catch (e) {
          console.warn(`[ZaloInbox] getUserProfile error: ${e.message}`);
        }
      }

      // Resolve group name via API if not available
      let resolvedGroupName = groupName;
      if (isGroup && !groupName && groupId) {
        try {
          resolvedGroupName = await this.getGroupName(accountId, groupId);
        } catch (e) {
          console.warn(`[ZaloInbox] getGroupName error: ${e.message}`);
        }
      }

      // Display name:
      // - For groups: use group name (resolved or from message)
      // - For personal: use sender name (resolved or from message)
      // IMPORTANT: Don't use "Nhóm group_XXX" format - use "Nhóm" + short ID
      let displayName;
      if (isGroup) {
        if (resolvedGroupName || groupName) {
          displayName = resolvedGroupName || groupName;
        } else {
          displayName = buildPlaceholderGroupName(groupId);
        }
      } else {
        displayName = resolvedSenderName || senderName || `User ${senderId}`;
      }

      // Build visitor info
      const visitorInfo = {
        source: isGroup ? 'zalo_group' : 'zalo_personal',
        message_id: messageId,
        account_id: accountId,
        is_group: isGroup,
        group_id: isGroup ? (bareGroupId || groupId) : null,
        group_name: isGroup ? (resolvedGroupName || groupName) : null,
        sender_id: senderId,
        sender_name: resolvedSenderName || senderName,
        sender_avatar: rawMessage?.senderAvatar || null,
        message_type: messageType,
        attachment_url: rawMessage?.attachmentUrl || null,
      };

      // Choose the chatbot this conversation belongs to. Done once so that:
      //   - If multiple chatbots share this Zalo account, conversations fan
      //     out across them (round-robin by recipient externalId hash) and a
      //     single khách stays with one chatbot instead of jumping.
      //   - The round-robin uses the conversation's stable externalId so the
      //     same sender always lands on the same chatbot as long as the set of
      //     enabled chatbots doesn't change.
      let idChatbotForConv = null;
      try {
        if (!isGroup) idChatbotForConv = await chatbotZaloAccountRepository.pickEnabledChatbotForZalo(
          userId,
          zaloSettingId,
          hashStringToSeed(externalId || displayName || String(Date.now()))
        );
      } catch (pickErr) {
        console.warn('[ZaloInbox] pickEnabledChatbotForZalo failed:', pickErr.message);
      }

      // Create or get conversation (message already persisted by adapter)
      const conversation = await this.getOrCreateConversation(
        zaloSettingId,
        userId,
        externalId,
        displayName,
        visitorInfo,
        idChatbotForConv
      );

      // ── Session gap detection ──────────────────────────────────────────────
      // If the visitor's last message was more than 8 hours ago, reset the
      // AI context so the new message starts a fresh session. This prevents
      // the AI from replying to messages sent hours/days earlier.
      // sessionResetAt is passed to the AI router so it only reads messages
      // newer than this timestamp.
      let sessionResetAt = null;
      try {
        const wasReset = await zaloInboxRepository.maybeResetSession(
          conversation.id,
          conversation.last_message_at
        );
        if (wasReset) {
          sessionResetAt = new Date().toISOString();
          console.log(`[ZaloInbox] Session reset for conversation ${conversation.id} — AI will start from new context`);
        }
      } catch (sessionErr) {
        console.warn('[ZaloInbox] maybeResetSession failed:', sessionErr.message);
      }

      // Broadcast SSE
      sseService.broadcast(String(userId), 'inbox:new_message', {
        conversationId: conversation.id,
        // Id tài khoản Zalo: SSE lọc theo việc giao tài khoản cho nhân viên (sse.service.js clientMayReceive).
        zaloAccountId: zaloSettingId,
        channel: 'zalo_personal',
        type: 'zalo_personal',
        message: content,
        messageType: messageType,
        attachments: rawMessage?.attachments || [],
        attachmentUrl: rawMessage?.attachmentUrl || null,
        senderId: senderId,
        senderName: resolvedSenderName || senderName,
        senderAvatar: rawMessage?.senderAvatar || null,
        isGroup: isGroup,
        groupId: isGroup ? groupId : null,
        groupName: isGroup ? (resolvedGroupName || groupName) : null,
        visitorName: displayName,
        // Tường minh: FE chỉ +1 chưa đọc / toast khi role === 'visitor'; tin nhóm không tính vào số đỏ (FE loại theo isGroup).
        role: 'visitor',
        timestamp,
      });

      // Skip AI for group messages
      if (skipAiRouting) {
        return;
      }

      // Build AI content
      let aiContent = content?.trim() || '';
      if (messageType === 'sticker') {
        aiContent = `[Sticker] Người dùng gửi một sticker`;
      }
      if (messageType === 'image') {
        aiContent = '[Hình ảnh] Người dùng gửi một hình ảnh';
      }

      if (!aiContent && messageType !== 'sticker' && messageType !== 'image') {
        return;
      }

      // Enqueue into debounce bucket for this conversation
      const debounceKey = `zalo_personal:${zaloSettingId}:${conversation.id}`;
      inboundReplyDebounceService.enqueue({
        key: debounceKey,
        message: {
          eventId: messageId || rawMessage?.msgId || null,
          persistedMessageId: saveResult?.messageId || null,
          receivedAt: timestamp,
          content: aiContent,
          metadata: {
            userId,
            zaloSettingId,
            conversationId: conversation.id,
            senderId,
            senderName: resolvedSenderName || senderName,
          },
        },
        flushCallback: async (batch) => {
          await this._processZaloPersonalBatch({
            userId,
            zaloSettingId,
            conversation,
            senderId,
            resolvedSenderName: resolvedSenderName || senderName,
            batch,
            sessionResetAt,
          });
        },
      });
    } catch (err) {
      console.error(`[ZaloInbox] ERROR in processIncomingMessage:`, err.stack || err.message);
    }
  }

  /**
   * Process a flushed batch of messages for Zalo Personal
   * @private
   * @param {object} params
   * @param {string} [params.sessionResetAt] - ISO timestamp; if set, AI reads only messages >= this
   */
  async _processZaloPersonalBatch({ userId, zaloSettingId, conversation, senderId, resolvedSenderName, batch, sessionResetAt = null }) {
    const prompt = formatBatchedContent(batch.messages);
    if (!prompt) return;

    try {
      // 0. Resolve which chatbot owns this conversation. Per migration 164,
      // every Zalo personal conversation belongs to exactly one chatbot so
      // that toggling chatbot A never bleeds into chatbot B that share the
      // same Zalo account.
      //
      // Precedence:
      //   1. conversation.id_chatbot — already pinned by the moment of
      //      creation. This is the fast path for both new and legacy
      //      conversations that get back-filled via touchConversation().
      //   2. Round-robin fallback for conversations created before migration
      //      164 (id_chatbot IS NULL). Use the same hash seed as creation so
      //      the same sender always lands on the same bot.
      //   3. No enabled chatbots for this (user, zalo) → idle. Caller
      //      (getOrCreateConversation) hands us null and we treat it as
      //      "no chatbot owns this conversation yet".
      let idChatbot = conversation?.id_chatbot != null ? Number(conversation.id_chatbot) : null;
      if (idChatbot == null) {
        idChatbot = await chatbotZaloAccountRepository.pickEnabledChatbotForZalo(
          userId,
          zaloSettingId,
          hashStringToSeed(
            `${zaloSettingId}:${conversation?.external_id || resolvedSenderName || senderId || ''}`
          )
        );
        if (idChatbot != null) {
          // Back-fill so future reads of this conv skip the fallback work.
          try {
            await db.query(
              // Bảng này KHÔNG có cột updated_at (chỉ có created_at/started_at/
              // last_message_at). Câu UPDATE cũ set updated_at nên lần back-fill
              // nào cũng ném lỗi, bị catch nuốt và chỉ để lại một dòng warn —
              // id_chatbot không bao giờ được ghi, mỗi tin đến lại dò lại từ đầu.
              `UPDATE zalo_personal_conversations
                  SET id_chatbot = $2
                WHERE id = $1 AND id_chatbot IS NULL`,
              [conversation.id, idChatbot]
            );
            console.log(`[ChatbotDebounce] Back-filled id_chatbot=${idChatbot} on conversation ${conversation.id}`);
          } catch (backfillErr) {
            console.warn('[ChatbotDebounce] id_chatbot back-fill failed:', backfillErr.message);
          }
        }
      }

      // 1. Dynamic check: chatbot & account settings enabled.
      //    Read settings SCOPED to (user, zalo, chatbot) so sibling chatbots
      //    sharing this Zalo account do not pollute each other.
      const chatbotSettings = await chatbotRepository.getSettings(userId, 'zalo_personal');
      const accountSettings = await chatbotZaloAccountRepository.getSettings(
        userId,
        zaloSettingId,
        { idChatbot }
      );

      if (!isZaloAccountChatbotEnabled(accountSettings)) {
        console.log(`[ChatbotDebounce] channel=zalo_personal account=${zaloSettingId} chatbot=${idChatbot ?? 'null'} conversation=${conversation.id} batch_size=${batch.messages.length} wait_ms=${batch.waitMs} reason=${batch.reason} result=disabled`);
        return;
      }

      // 2. Dynamic check: resource lock and active session. Both must happen
      // before rate/credit consumption, not only inside sendReply().
      const { resourceIsLocked } = await import('../../utils/topupLockGate.util.js');
      if (await resourceIsLocked('zalo_accounts', zaloSettingId)) {
        console.log(`[ChatbotDebounce] channel=zalo_personal account=${zaloSettingId} conversation=${conversation.id} batch_size=${batch.messages.length} wait_ms=${batch.waitMs} reason=${batch.reason} result=locked`);
        return;
      }
      // Khoá tài nguyên `chatbots` (hạ gói / hết hạn slot): chatbot bị khoá thì không gọi AI, không trừ credit — khuôn Telegram
      // (internal.routes.js), WhatsApp, Studio, widget. Thiếu dòng này thì chatbot đã bị khoá vẫn trả lời qua Zalo cá nhân (A P2-1).
      if (idChatbot && await resourceIsLocked('chatbots', idChatbot)) {
        console.log(`[ChatbotDebounce] channel=zalo_personal account=${zaloSettingId} chatbot=${idChatbot} conversation=${conversation.id} batch_size=${batch.messages.length} wait_ms=${batch.waitMs} reason=${batch.reason} result=locked`);
        return;
      }
      const session = await zaloPersonalAdapter.getSessionByAccountId(zaloSettingId);
      if (!session?.api) {
        console.log(`[ChatbotDebounce] channel=zalo_personal account=${zaloSettingId} conversation=${conversation.id} batch_size=${batch.messages.length} wait_ms=${batch.waitMs} reason=${batch.reason} result=disabled`);
        return;
      }

      // 3. Dynamic check: handoff / AI paused
      if (await zaloPersonalRepository.isAiPaused(conversation.id)) {
        console.log(`[ChatbotDebounce] channel=zalo_personal account=${zaloSettingId} conversation=${conversation.id} batch_size=${batch.messages.length} wait_ms=${batch.waitMs} reason=${batch.reason} result=paused`);
        return;
      }

      // 3.5. Dynamic check: active hours (chốt gác trước checkBeforeAi)
      let chatbotRecord = null;
      if (idChatbot) {
        chatbotRecord = await chatbotRepository.findChatbotById(idChatbot);
        // Hội thoại đã ghim một chatbot mà chatbot đó không còn (xoá mềm → findChatbotById lọc is_active) → coi như
        // TẮT: không gọi AI, không trừ credit. Trước đây `repliesEnabled` undefined được cho qua, bot trả lời bằng cấu
        // hình dự phòng của kênh + kho tài liệu của chatbot chủ tưởng đã xoá (A P1-4).
        if (!chatbotRecord) {
          console.log(`[ChatbotDebounce] channel=zalo_personal account=${zaloSettingId} chatbot=${idChatbot} conversation=${conversation.id} batch_size=${batch.messages.length} wait_ms=${batch.waitMs} reason=${batch.reason} result=disabled (chatbot đã xoá)`);
          return;
        }
      }
      const { default: chatbotActiveHoursService } = await import('./chatbotActiveHours.service.js');
      const activeCheck = await chatbotActiveHoursService.checkBeforeAi({
        activeHours: chatbotRecord?.active_hours,
        repliesEnabled: chatbotRecord?.replies_enabled,
        channel: 'zalo_personal',
        chatbotId: idChatbot || zaloSettingId,
        senderKey: senderId,
      });
      if (!activeCheck.allowed) {
        if (activeCheck.shouldNotify) {
          const sent = await zaloPersonalAdapter.sendReply({
            externalId: String(senderId),
            message: activeCheck.staticReply,
            userId,
            accountId: zaloSettingId,
            persist: true,
            replySource: 'ai_outside_hours',
          });
          if (sent?.success !== false) {
            await chatbotActiveHoursService.markNotified({
              channel: 'zalo_personal',
              chatbotId: idChatbot || zaloSettingId,
              senderKey: senderId,
              activeHours: chatbotRecord?.active_hours,
            });
          }
        }
        console.log(`[ChatbotDebounce] channel=zalo_personal account=${zaloSettingId} conversation=${conversation.id} batch_size=${batch.messages.length} wait_ms=${batch.waitMs} reason=${batch.reason} result=outside_hours`);
        return;
      }

      // 4. Dynamic check: rate limit (single check per batch).
      //    Rate-limit is keyed on the owning chatbot so concurrent visitors
      //    going to chatbot B aren't blocked by chatbot A being busy.
      const { default: chatbotRateLimitService } = await import('./chatbotRateLimit.service.js');
      const rate = await chatbotRateLimitService.checkBeforeAi({
        channel: 'zalo_personal',
        ownerUserId: userId,
        chatbotId: idChatbot || zaloSettingId,
        senderKey: senderId,
      });
      if (!rate.allowed) {
        if (rate.shouldNotify) {
          const sent = await zaloPersonalAdapter.sendReply({
            externalId: String(senderId),
            message: rate.staticReply,
            userId,
            accountId: zaloSettingId,
            persist: true,
            replySource: 'ai_rate_limited',
          });
                    if (sent?.success !== false) {
            await chatbotRateLimitService.markRateLimitNotified({
              channel: 'zalo_personal',
              ownerUserId: userId,
              chatbotId: idChatbot || zaloSettingId,
              senderKey: senderId,
              reason: rate.reason,
            });
          }
        }
        console.log(`[ChatbotDebounce] channel=zalo_personal account=${zaloSettingId} conversation=${conversation.id} batch_size=${batch.messages.length} wait_ms=${batch.waitMs} reason=${batch.reason} result=rate_limited`);
        return;
      }

      // Cấu hình AI: chatbot ĐƯỢC GÁN (chatbot_*) thắng, dòng chatbot_settings kênh chỉ là dự phòng.
      // Các cột AI của chatbot_zalo_account_settings chỉ là DEFAULT bảng (không nơi nào ghi) nên
      // KHÔNG được spread đè lên.
      const {
        welcome_message: _czsWelcome,
        ai_model: _czsModel,
        temperature: _czsTemperature,
        max_tokens: _czsMaxTokens,
        response_style: _czsStyle,
        system_instruction: _czsInstruction,
        ...accountNonAiSettings
      } = accountSettings || {};
      const mergedSettings = {
        ...chatbotSettings,
        ...accountNonAiSettings,
        system_instruction: pickConfigured(
          accountSettings?.chatbot_system_instruction,
          chatbotSettings?.system_instruction
        ),
        welcome_message: pickConfigured(
          accountSettings?.chatbot_welcome_message,
          chatbotSettings?.welcome_message
        ),
        ai_model: pickConfigured(accountSettings?.chatbot_ai_model, chatbotSettings?.ai_model),
        temperature: pickConfigured(accountSettings?.chatbot_temperature, chatbotSettings?.temperature),
        max_tokens: pickConfigured(accountSettings?.chatbot_max_tokens, chatbotSettings?.max_tokens),
        response_style: pickConfigured(accountSettings?.chatbot_response_style, chatbotSettings?.response_style),
        is_enabled: true,
      };

      // 5. Snapshot history and exclude just this batch's visitor rows. A bot
      // reply from the preceding batch remains visible even if it was stored
      // after the first message in this batch.
      // sessionResetAt: if set, only read messages newer than this (new session).
      // Bật "Đang soạn tin..." trên Zalo (fail-soft) trong lúc AI chuẩn bị câu trả lời.
      zaloPersonalAdapter.sendTypingIndicator?.({
        accountId: zaloSettingId,
        externalId: String(senderId),
      })?.catch?.(() => {});

      const historyThroughMessageId = await zaloPersonalRepository.getLatestMessageId(conversation.id);
      const result = await chatRouterService.routeMessageWithSettings({
        channel: 'zalo_personal',
        userId,
        chatbotId: idChatbot,
        message: prompt,
        conversationId: conversation.id,
        chatbotSettings: mergedSettings,
        throughMessageId: historyThroughMessageId,
        excludeMessageIds: batch.messages
          .map((item) => item.persistedMessageId)
          .filter((id) => id != null),
        visitorInfo: {
          source: 'zalo_personal',
          senderId,
          senderName: resolvedSenderName,
        },
        sessionResetAt,
      });

      if (result?.content) {
        // PLAN_VA_BAT_TAT_AI_2026-09-28 PR-A (mục 2): AI có thể mất vài giây để soạn xong —
        // kiểm lại NGAY TRƯỚC KHI GỬI, không chỉ trước khi gọi Gemini ở bước 3 phía trên. Chủ
        // nhảy vào đúng lúc AI đang soạn thì bot không được chen câu trả lời vào sau. Credit của
        // lượt gọi AI này đã tính — chấp nhận, không hoàn.
        if (await zaloPersonalRepository.isAiPaused(conversation.id)) {
          console.log(`[ChatbotDebounce] channel=zalo_personal account=${zaloSettingId} conversation=${conversation.id} batch_size=${batch.messages.length} wait_ms=${batch.waitMs} reason=${batch.reason} result=paused_after_ai`);
          return;
        }
        // Single persist path: sendReply(persist=true) inserts agent message once.
        // Câu xin lỗi (hết credit / AI lỗi) KHÔNG phải câu trả lời của AI: gắn nhãn riêng để bản tin tuần và tóm tắt hoạt
        // động không đếm nó là "AI trả lời" (G3b, A P1-6). Câu trả lời thật giữ nhãn cũ.
        const isUnavailableNotice = result.source === AI_UNAVAILABLE_SOURCE;
        const sent = await zaloPersonalAdapter.sendReply({
          externalId: String(senderId),
          message: result.content,
          userId,
          accountId: zaloSettingId,
          persist: true,
          replySource: isUnavailableNotice ? AI_UNAVAILABLE_SOURCE : 'ai_auto_reply',
          ...(isUnavailableNotice ? { metadata: unavailableMetadata(result) } : {}),
        });
        if (sent?.success === false) {
          console.log(`[ChatbotDebounce] channel=zalo_personal account=${zaloSettingId} conversation=${conversation.id} batch_size=${batch.messages.length} wait_ms=${batch.waitMs} reason=${batch.reason} result=failed`);
          return;
        }
        sseService.broadcast(String(userId), 'inbox:new_message', {
          conversationId: conversation.id,
          zaloAccountId: zaloSettingId,
          channel: 'zalo_personal',
          message: result.content,
          messageType: 'text',
          role: 'agent',
          senderName: 'AI',
          timestamp: new Date().toISOString(),
        });
      } else {
        console.log(`[ChatbotDebounce] channel=zalo_personal account=${zaloSettingId} conversation=${conversation.id} batch_size=${batch.messages.length} wait_ms=${batch.waitMs} reason=${batch.reason} result=${result?.type === 'suppressed' ? 'apology_suppressed' : 'failed'}`);
        return;
      }

      console.log(`[ChatbotDebounce] channel=zalo_personal account=${zaloSettingId} conversation=${conversation.id} batch_size=${batch.messages.length} wait_ms=${batch.waitMs} reason=${batch.reason} result=sent`);
    } catch (err) {
      console.error(`[ChatbotDebounce] Error processing Zalo Personal batch for conv ${conversation.id}:`, err.stack || err.message);
    }
  }

  /**
   * Get or create conversation for Zalo Personal
   */
  async getOrCreateConversation(zaloSettingId, userId, externalId, visitorName, visitorInfo, idChatbot = null) {
    const now = new Date().toISOString();

    // Try to find existing conversation
    const conv = await zaloInboxRepository.findConversation(zaloSettingId, externalId);

    if (conv) {
      // For groups: update visitor_name if we have a resolved group name (better than "Nhóm X")
      // For personal: always update visitor_name if changed
      const isExistingGroup = conv.visitor_info?.is_group === true ||
        (typeof conv.visitor_info === 'string' && conv.visitor_info.includes('"is_group":true'));

      // For groups: update name if we have a better (resolved) name
      // For personal: update name if changed
      let newName = null;
      if (isExistingGroup) {
        // For groups: update if current name is just "Nhóm X" (not real name) and we have resolved name
        if (visitorName && conv.visitor_name !== visitorName && isPlaceholderGroupName(conv.visitor_name, visitorInfo?.group_id || conv.external_id)) {
          newName = visitorName;
          console.log(`[ZaloInbox] Updating group conversation name: ${conv.visitor_name} -> ${visitorName}`);
        }
      } else {
        // For personal: always update if changed
        newName = (visitorName && conv.visitor_name !== visitorName) ? visitorName : null;
      }
      let newInfo = null;

      // Update visitor_info if provided and different
      if (visitorInfo) {
        const currentInfo = conv.visitor_info || {};
        const shouldUpdate =
          visitorInfo.sender_name !== currentInfo.sender_name ||
          visitorInfo.group_name !== currentInfo.group_name ||
          visitorInfo.sender_id !== currentInfo.sender_id;

        if (shouldUpdate) {
          newInfo = visitorInfo;
        }
      }

      if (newName !== null || newInfo !== null) {
        await zaloInboxRepository.updateConversationVisitor(conv.id, newName, newInfo);
        console.log(`[ZaloInbox] Updated conversation ${conv.id} with name: ${visitorName}`);
      }

      // IMPORTANT: Always update last_message_at when receiving new message
      await zaloInboxRepository.touchConversation(conv.id, now);
      console.log(`[ZaloInbox] Touched conversation ${conv.id} - last_message_at updated`);

      return { ...conv, visitor_name: visitorName || conv.visitor_name };
    }

    // Create new conversation. If idChatbot was suggested (round-robin) but
    // the caller omitted it, leave NULL — the AI routing layer will back-fill
    // the right chatbot on the first batch by reading the freshly-created row.
    return zaloInboxRepository.createConversation(
      userId,
      zaloSettingId,
      externalId,
      visitorName,
      visitorInfo,
      idChatbot
    );
  }

  /**
   * Backfill tên cho tất cả conversations cũ chưa có tên
   */
  async backfillConversationNames(userId, accountId, zaloSettingId) {
    const conversations = await zaloInboxRepository.findConversationsForBackfill(userId, zaloSettingId);

    console.log(`[ZaloInbox] Backfilling names for ${conversations.length} conversations`);

    for (const conv of conversations) {
      try {
        const externalId = conv.external_id;
        const visitorInfo = conv.visitor_info || {};
        const isGroup = visitorInfo.is_group;
        
        let displayName = null;
        let updatedVisitorInfo = { ...visitorInfo };

        if (isGroup) {
          // For groups, use getGroupName
          const groupId = visitorInfo.group_id || externalId;
          const groupName = await this.getGroupName(accountId, groupId);
          if (groupName) {
            displayName = groupName;
            updatedVisitorInfo.group_name = groupName;
          } else {
            displayName = buildPlaceholderGroupName(groupId);
            updatedVisitorInfo.group_name = null;
          }
        } else {
          // For personal, use getUserProfile
          const profile = await this.getUserProfile(accountId, externalId);
          if (profile) {
            displayName = profile.displayName || profile.zaloName;
            updatedVisitorInfo.sender_name = displayName;
            updatedVisitorInfo.sender_id = externalId;
          }
        }

        if (displayName) {
          await zaloInboxRepository.backfillConversationName(conv.id, displayName, updatedVisitorInfo);
          console.log(`[ZaloInbox] Backfilled: ${externalId} -> ${displayName} (${isGroup ? 'group' : 'personal'})`);
        }
      } catch (err) {
        console.warn(`[ZaloInbox] Failed to backfill ${conv.external_id}:`, err.message);
      }
    }
  }

  /**
   * Tạo message handler cho một account
   */
  createMessageHandler(userId, accountId, zaloSettingId) {
    return async (rawMessage, saveResult) => {
      await this.processIncomingMessage(userId, accountId, zaloSettingId, rawMessage, saveResult);
    };
  }

  /**
   * Force detach + đăng ký lại inbox handler trên session hiện tại.
   * Dùng khi user bấm đồng bộ chat 1-1 (zca-js không có API lịch sử cá nhân).
   * @param {number|string} accountId
   * @returns {Promise<boolean>}
   */
  async forceRebindListener(accountId) {
    unmarkAccountRegistered(accountId);
    try {
      zaloPersonalAdapter.removeMessageHandler(accountId);
    } catch {
      // ignore
    }
    return this._registerSingleListener(accountId);
  }

  /**
   * Register listener cho một account cụ thể (public API — delegates to internal).
   * No mutex here; callers (start, refreshListeners) manage concurrency.
   * @param {number} accountId
   * @param {object|null} accountRow - pass sẵn để tránh query lại zalo_settings
   */
  async registerAccountListener(accountId, accountRow = null) {
    return this._registerSingleListener(accountId, accountRow);
  }

  /**
   * Register listeners cho tất cả active accounts (dùng cache, parallel)
   */
  async registerAllListeners() {
    // Skip nếu đang refresh
    if (this._isRefreshing) {
      console.log('[ZaloInbox] Skipping registerAll (already refreshing)');
      return;
    }
    this._isRefreshing = true;

    try {
      // QUAN TRỌNG: Khôi phục sessions từ DB trước khi đăng ký listeners
      // Điều này cần thiết sau restart vì session zca-js chỉ lưu trong memory
      await this.restoreSessionsFromDb();

      const accounts = await this.getActiveZaloPersonalAccounts(true); // force refresh
      console.log(`[ZaloInbox] Found ${accounts.length} active Zalo personal accounts`);
      if (accounts.length === 0) {
        return;
      }

      console.log(`[ZaloInbox] Đăng ký listeners cho ${accounts.length} Zalo personal accounts`);

      // Parallel register - use internal method without mutex
      const results = await Promise.allSettled(
        accounts.map((acc) => this._registerSingleListener(acc.account_id, acc))
      );
      
      // Log any failures
      results.forEach((result, idx) => {
        if (result.status === 'rejected') {
          console.error(`[ZaloInbox] Failed to register account ${accounts[idx].account_id}: ${result.reason}`);
        }
      });
    } catch (error) {
      console.error('[ZaloInbox] Lỗi khi đăng ký listeners:', error.message);
    } finally {
      this._isRefreshing = false;
    }
  }

  /**
   * Internal: Register single listener (no mutex)
   */
  async _registerSingleListener(accountId, accountRow = null) {
    try {
      let account;
      if (accountRow) {
        account = accountRow;
      } else {
        account = await zaloInboxRepository.findAccountById(accountId);
        if (!account) {
          console.log(`[ZaloInbox] Account ${accountId} not found or not connected`);
          return false;
        }
      }

      const { id_user: userId } = account;
      console.log(`[ZaloInbox] Processing account ${accountId}, user ${userId}`);

      const session = await zaloPersonalAdapter.getSessionByAccountId(accountId);
      const currentListener = session?.api?.listener || null;
      // Tự đồng ý lời mời kết bạn (PLAN_ZALO_TU_DONG_DONG_Y_KET_BAN Việc 4): gắn `friend_event` vào listener HIỆN TẠI.
      // PHẢI đặt TRƯỚC nhánh "already registered (skipping)" ngay dưới — nhánh đó `return true` sớm, đặt sau thì nick đã
      // đăng ký từ trước không bao giờ nghe sự kiện. Idempotent theo đối tượng listener (WeakSet), nên gọi mỗi 5 phút
      // không chồng handler; listener mới sau khi khôi phục phiên là đối tượng mới nên tự được gắn lại. Công tắc bật/tắt
      // đọc ở lúc xử lý sự kiện, không ở đây.
      if (currentListener) {
        try {
          zaloFriendAutoAcceptService.attachToListener(accountId, currentListener);
        } catch (attachErr) {
          // Tính năng phụ: không được làm hỏng đường đăng ký nhận tin nhắn bên dưới.
          console.warn(`[ZaloInbox] Không gắn được friend_event cho account ${accountId}: ${attachErr.message}`);
        }
      }
      // Chỉ skip khi handler còn gắn đúng listener của session HIỆN TẠI.
      // Sau websocket close + restore API mới, cờ registered cũ từng khiến skip
      // → gửi từ web vẫn được (api.sendMessage) nhưng tin bạn bè không về hộp thư.
      if (
        isAccountRegistered(accountId)
        && currentListener
        && zaloPersonalAdapter.isHandlerAttachedTo(accountId, currentListener)
      ) {
        console.log(`[ZaloInbox] Account ${accountId} already registered on current listener (skipping)`);
        return true;
      }

      const zaloSettingId = await this.getZaloSettingId(userId, accountId);
      if (!zaloSettingId) {
        console.warn(`[ZaloInbox] Không tìm thấy zalo_setting cho account ${accountId}`);
        return false;
      }

      if (isAccountRegistered(accountId)) {
        console.log(`[ZaloInbox] Re-binding inbox handler for account ${accountId} (session/listener changed)`);
        unmarkAccountRegistered(accountId);
      }

      console.log(`[ZaloInbox] Registering message handler for account ${accountId}`);
      const handler = this.createMessageHandler(userId, accountId, zaloSettingId);
      const success = await zaloPersonalAdapter.registerMessageHandler(userId, accountId, handler);

      if (success) {
        markAccountRegistered(accountId);
        console.log(`[ZaloInbox] ✅ Successfully registered listener for account ${accountId}`);
      } else {
        console.warn(`[ZaloInbox] ❌ Failed to register listener for account ${accountId}`);
      }

      return success;
    } catch (error) {
      // Handle "Already started" error gracefully - don't crash the server
      if (error.message?.includes('Already started')) {
        console.warn(`[ZaloInbox] Account ${accountId} listener already started (ignoring)`);
        markAccountRegistered(accountId);
        return true;
      }
      console.error(`[ZaloInbox] Error registering account ${accountId}:`, error.message);
      // Don't throw - just log and return false to prevent server crash
      return false;
    }
  }

  /**
   * Start service - xử lý pending accounts và đăng ký tất cả listeners
   */
  async start() {
    console.log('[ZaloInbox] Starting service...');
    
    // Khôi phục sessions từ DB (cookie_text) - cần thiết sau restart
    await this.restoreSessionsFromDb();
    
    // Xử lý các accounts mới login (query DB vì có thể chưa có trong cache)
    const pendingAccountIds = drainPendingAccounts();
    console.log(`[ZaloInbox] Pending accounts: ${JSON.stringify(pendingAccountIds)}`);
    
    for (const accountId of pendingAccountIds) {
      await this.registerAccountListener(accountId);
    }

    // Đăng ký tất cả active accounts (dùng cache nếu còn hạn)
    await this.registerAllListeners();
    console.log('[ZaloInbox] Service started');
  }

  /**
   * Refresh listeners với force refresh (dùng khi account connect/disconnect)
   */
  async refreshListeners(forceAccountRefresh = false) {
    if (this._isRefreshing) return;
    this._isRefreshing = true;

    try {
      // QUAN TRỌNG: Khôi phục sessions từ DB trước khi đăng ký listeners
      // Điều này cần thiết sau restart vì session zca-js chỉ lưu trong memory
      await this.restoreSessionsFromDb();

      const accounts = await this.getActiveZaloPersonalAccounts(forceAccountRefresh);
      if (accounts.length === 0) return;

      const activeKeys = new Set(accounts.map((a) => String(a.account_id)));
      for (const registeredId of listRegisteredAccounts()) {
        if (!activeKeys.has(String(registeredId))) {
          removeAccount(registeredId);
        }
      }
      for (const registeredId of this._registeredAccounts) {
        if (!activeKeys.has(String(registeredId))) {
          this._registeredAccounts.delete(registeredId);
        }
      }

      await Promise.allSettled(
        accounts.map((acc) => this._registerSingleListener(acc.account_id, acc))
      );
    } finally {
      this._isRefreshing = false;
    }
  }
}

export default new ZaloPersonalInboxService();

