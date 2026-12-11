/**
 * Zalo Personal Bridge Adapter
 *
 * Uses the existing zca-js browser automation (already in use for outbound campaigns)
 * to listen for incoming messages and send replies.
 *
 * Architecture:
 * - When account connects → register message listener
 * - When new message event fires → call registered handler
 * - Send reply via zca-js sendText
 *
 * Note: This is a "bridge" because Zalo does NOT have an official public API
 * for personal accounts. This approach simulates interaction via browser automation.
 */
import { ThreadType } from 'zca-js';
import zaloPersonalRepository from '../../../repositories/chatbot/zaloPersonal.repository.js';
import zaloAccountSessionService from '../../zalo/zaloAccountSession.service.js';
import chatbotRepository from '../../../repositories/ai/chatbot.repository.js';
import {
  buildPlaceholderGroupName,
  extractGroupNameFromApiResult,
  isZaloGroupConversation,
  normalizeZaloGroupId,
  resolveZaloGroupSendId,
} from '../../../utils/zaloGroupName.util.js';
import {
  extractSendMsgId,
  resolveConversationExternalId,
  runInboxHandlerAfterSave,
} from '../../../utils/zaloPersonalMessage.util.js';
import {
  collectDeliveredZaloMsgIds,
  isZaloPartialDeliveryResult,
  mapZaloPartialDelivery,
} from '../../../utils/zaloDispatchDelivery.util.js';
import campaignZaloSender from '../../campaign/campaignZaloSender.service.js';

/**
 * Extract attachments from raw message data
 */
function extractAttachments(rawData, isSticker, msgType) {
  const attachments = [];

  // Handle sticker
  if (isSticker || msgType === 11) {
    const stickerData = rawData.stickerData || rawData.stickerInfo || {};
    attachments.push({
      type: 'sticker',
      stickerId: stickerData.id || stickerData.sticker_id || rawData.content?.id,
      packageId: stickerData.catId || stickerData.package_id || stickerData.pkgId,
      url: stickerData.thumbUrl || stickerData.url || rawData.thumbUrl,
      thumbUrl: stickerData.thumbUrl || rawData.thumbUrl,
    });
    return attachments;
  }

  // Handle image (msgType = 2)
  if (msgType === 2 || rawData.photo || rawData.thumbUrl) {
    attachments.push({
      type: 'image',
      url: rawData.photo || rawData.thumbUrl || rawData.attachmentUrl,
      thumbUrl: rawData.thumbUrl,
      width: rawData.width,
      height: rawData.height,
      caption: rawData.caption,
    });
    return attachments;
  }

  // Handle video (msgType = 3)
  if (msgType === 3 || msgType === 11) {
    attachments.push({
      type: 'video',
      url: rawData.videoUrl || rawData.attachmentUrl,
      thumbUrl: rawData.thumbUrl,
      duration: rawData.duration,
    });
    return attachments;
  }

  // Handle audio (msgType = 4)
  if (msgType === 4 || rawData.audioUrl) {
    attachments.push({
      type: 'audio',
      url: rawData.audioUrl || rawData.attachmentUrl,
      duration: rawData.duration,
    });
    return attachments;
  }

  // Handle file (msgType = 9)
  if (msgType === 9 || rawData.fileInfo) {
    const fileInfo = rawData.fileInfo || rawData;
    attachments.push({
      type: 'file',
      name: fileInfo.name || fileInfo.fileName || 'Tệp đính kèm',
      size: fileInfo.size || fileInfo.fileSize,
      url: fileInfo.url || rawData.attachmentUrl,
    });
    return attachments;
  }

  // Handle location (msgType = 7)
  if (msgType === 7 || rawData.location) {
    const location = rawData.location || rawData;
    attachments.push({
      type: 'location',
      lat: location.lat || location.latitude,
      lng: location.lng || location.longitude,
      name: location.name,
      address: location.address,
      url: location.url,
    });
    return attachments;
  }

  // Handle contact (msgType = 8)
  if (msgType === 8 || rawData.contact) {
    const contact = rawData.contact || rawData;
    attachments.push({
      type: 'contact',
      name: contact.name || contact.displayName,
      phone: contact.phone,
      uid: contact.uid,
    });
    return attachments;
  }

  // Handle GIF (msgType = 10)
  if (msgType === 10 || rawData.gifUrl) {
    attachments.push({
      type: 'gif',
      url: rawData.gifUrl || rawData.attachmentUrl,
      thumbUrl: rawData.thumbUrl,
    });
    return attachments;
  }

  return attachments;
}

class ZaloPersonalAdapter {
  // Map accountId → message handler
  static messageHandlers = new Map();

  /** Recent bot outbound — prefer msgId; fall back to content within 120s. */
  static recentBotOutbound = new Map();

  static _pruneBotOutbound(cutoff = Date.now() - 120000) {
    for (const [k, ts] of ZaloPersonalAdapter.recentBotOutbound) {
      if (ts < cutoff) ZaloPersonalAdapter.recentBotOutbound.delete(k);
    }
  }

  /**
   * @param {number|string} accountId
   * @param {{ msgId?: string|number|null, content?: string|null }} payload
   */
  static markBotOutbound(accountId, payload) {
    const msgId = payload?.msgId != null && payload.msgId !== ''
      ? String(payload.msgId)
      : null;
    const content = payload?.content != null
      ? String(payload.content).trim().slice(0, 200)
      : '';
    const now = Date.now();
    // Prefer msgId-only when available — avoid text false positives on repeated greetings
    if (msgId) {
      ZaloPersonalAdapter.recentBotOutbound.set(`id:${accountId}:${msgId}`, now);
    } else if (content) {
      ZaloPersonalAdapter.recentBotOutbound.set(`text:${accountId}:${content}`, now);
    }
    ZaloPersonalAdapter._pruneBotOutbound();
  }

  /**
   * Mark echo ids immediately after a dispatch is confirmed delivered.
   * Never marks invalid ids like "0" and never falls back to content.
   *
   * @param {number|string} accountId
   * @param {object} dispatchResult
   * @returns {string[]}
   */
  static markDeliveredDispatchEcho(accountId, dispatchResult) {
    const ids = collectDeliveredZaloMsgIds([dispatchResult]);
    ids.forEach((msgId) => {
      ZaloPersonalAdapter.markBotOutbound(accountId, { msgId });
    });
    return ids;
  }

  /**
   * @param {number|string} accountId
   * @param {{ msgId?: string|number|null, content?: string|null }} payload
   * @returns {boolean}
   */
  static consumeBotOutbound(accountId, payload) {
    const msgId = payload?.msgId != null && payload.msgId !== ''
      ? String(payload.msgId)
      : null;
    const content = payload?.content != null
      ? String(payload.content).trim().slice(0, 200)
      : '';
    const now = Date.now();

    const tryConsume = (key) => {
      const ts = ZaloPersonalAdapter.recentBotOutbound.get(key);
      if (!ts) return false;
      if (now - ts > 120000) {
        ZaloPersonalAdapter.recentBotOutbound.delete(key);
        return false;
      }
      ZaloPersonalAdapter.recentBotOutbound.delete(key);
      return true;
    };

    if (msgId && tryConsume(`id:${accountId}:${msgId}`)) return true;
    if (content && tryConsume(`text:${accountId}:${content}`)) return true;
    return false;
  }

  /**
   * Get the active Zalo personal session for a user.
   * @param {number} userId
   * @returns {Promise<object|null>}
   */
  async getActiveSession(userId) {
    // Find zalo_settings for this user
    const zaloSetting = await zaloPersonalRepository.findActiveSessionByUserId(userId);

    if (!zaloSetting) return null;

    const accountId = zaloSetting.id;

    const api = zaloAccountSessionService.getAccountApi(accountId);
    return api ? { api, accountId, zaloSetting } : null;
  }

  /**
   * Get session by account ID (zalo_setting.id)
   */
  async getSessionByAccountId(accountId) {
    const api = zaloAccountSessionService.getAccountApi(accountId);
    if (!api) return null;

    const zaloSetting = await zaloPersonalRepository.findActiveSessionByAccountId(accountId);

    return zaloSetting ? { api, accountId, zaloSetting } : null;
  }

  /**
   * Register a message handler for an account.
   * @param {number} userId
   * @param {number} accountId - zalo_setting.id
   * @param {Function} handler - async function(message) {}
   */
  async registerMessageHandler(userId, accountId, handler) {
    const session = await this.getSessionByAccountId(accountId);
    if (!session?.api) {
      console.warn(`[ZaloPersonalAdapter] No active session for account ${accountId}`);
      return false;
    }

    const listener = session.api.listener;
    if (!listener) {
      console.warn(`[ZaloPersonalAdapter] No listener for account ${accountId}`);
      return false;
    }

    // Detach previous boundFn from its listener (nếu còn) — tránh chồng nhiều .on('message')
    this.removeMessageHandler(accountId);

    const accountKey = String(accountId);
    const boundFn = async (message) => {
      const stored = ZaloPersonalAdapter.messageHandlers.get(accountKey);
      if (!stored?.handler) return;

        // zca-js has TWO separate message types:
        // - UserMessage (type=0, ThreadType.User) = personal chat
        // - GroupMessage (type=1, ThreadType.Group) = group chat
        // This is the DEFINITIVE source of truth from zca-js SDK
        const zaloThreadType = message?.type; // 0=User, 1=Group
        
        // Access raw data from UserMessage/GroupMessage object
        const rawData = message?.data || message;

        // Use zca-js message.type as the DEFINITIVE group indicator
        // This is set by zca-js when creating UserMessage vs GroupMessage
        const isGroup = zaloThreadType === 1 || zaloThreadType === 2; // 1=Group, 2=Community

        // Extract groupId from raw data (only valid when isGroup is true)
        let detectedGroupId = null;
        if (isGroup) {
          if (rawData?.idTo?.startsWith('g_')) {
            detectedGroupId = rawData.idTo;
          } else if (rawData?.idTo?.startsWith('group_')) {
            detectedGroupId = rawData.idTo;
          } else if (rawData?.clientGroupId) {
            detectedGroupId = rawData.clientGroupId;
          } else if (rawData?.zaloExt?.groupId) {
            detectedGroupId = rawData.zaloExt.groupId;
          } else {
            detectedGroupId = rawData?.threadId || rawData?.idTo || null;
          }
        }

        if (isGroup) {
          console.log(`[ZaloPersonalAdapter] GROUP zaloThreadType=${zaloThreadType} idTo=${rawData?.idTo} detectedGroupId=${detectedGroupId}`);
        } else {
          console.log(`[ZaloPersonalAdapter] PERSONAL zaloThreadType=${zaloThreadType} uidFrom=${rawData?.uidFrom}`);
        }
        
        // Check if this is a sticker or special message type
        const rawMsgType = rawData.msgType || rawData.type || 1;
        // Handle both numeric (11) and string ('chat.sticker') msgType
        const msgType = typeof rawMsgType === 'string' ? rawMsgType : rawMsgType;
        const isSticker = rawMsgType === 11 || rawMsgType === 'chat.sticker' || rawData.stickerData;
        
        // For stickers or messages with no text content, extract alternative content
        let messageContent = rawData.content || rawData.text || rawData.msg || '';
        if (typeof messageContent === 'object') {
          // Handle sticker data object: {"id":30489,"catId":10939,"type":7}
          if (isSticker || messageContent?.id) {
            const stickerId = messageContent.id || rawData.stickerData?.stickerId;
            messageContent = `[Sticker]`;
          } else {
            messageContent = JSON.stringify(messageContent);
          }
        } else if (!messageContent && isSticker) {
          messageContent = `[Sticker]`;
        } else if (!messageContent && (rawMsgType === 2 || rawMsgType === 'photo')) {
          messageContent = '[Hình ảnh]';
        } else if (!messageContent && (rawMsgType === 3 || rawMsgType === 'video')) {
          messageContent = '[Video]';
        } else if (!messageContent && (rawMsgType === 4 || rawMsgType === 'audio')) {
          messageContent = '[Audio]';
        }
        
        // Build normalized message object with full metadata
        const msgData = {
          msgId: rawData.msgId || rawData.id || `zalo_${Date.now()}`,
          cliMsgId: rawData.cliMsgId || null,
          messageId: rawData.msgId || rawData.id,
          id: rawData.msgId || rawData.id,
          fromUid: rawData.uidFrom,
          senderId: rawData.uidFrom,
          uid: rawData.uidFrom,
          content: messageContent,
          message: messageContent,
          msg: messageContent,
          timestamp: rawData.timestamp || rawData.time || Date.now(),
          time: rawData.timestamp || rawData.time || Date.now(),
          createdAt: rawData.timestamp || rawData.time || Date.now(),
          // Meta info from UserMessage wrapper
          isSelf: message?.isSelf || false,
          type: message?.type,  // ThreadType: 0=personal, 1=group, 2=page
          // threadId lives on the wrapper (UserMessage/GroupMessage), not in data
          threadId: message?.threadId || rawData.idTo || rawData.threadId,
          // Source context: personal or group
          isGroup: isGroup,
          is_group: isGroup,
          groupId: detectedGroupId,
          groupName: rawData.groupName || rawData.groupNameStr || null,
          // Full sender info
          senderName: rawData.displayName || rawData.dName || rawData.alias || rawData.coinsName || null,
          senderAvatar: rawData.avatarThumb || rawData.avatar || null,
          // Message details
          msgType: typeof rawMsgType === 'string' ? rawMsgType : rawMsgType,
          msgTypeRaw: rawData.msgType,
          // Attachments - extract from various possible locations
          attachments: extractAttachments(rawData, isSticker, rawMsgType),
          attachmentUrl: rawData.attachmentUrl || rawData.thumb || rawData.photo || null,
          // Original message object for debugging
          _raw: rawData,
        };
        
        const contentStr = typeof msgData.content === 'string' ? msgData.content : JSON.stringify(msgData.content || '');
        // Log tóm tắt khi nhận message. Bỏ log full content ở đây vì đã có log ở inboundReplyDebounce.
        console.log(`[ZaloPersonalAdapter] Incoming ${isGroup ? 'GROUP' : 'PERSONAL'} from ${msgData.fromUid} [msgType=${msgType}] len=${contentStr.length} account=${accountId}`);
        
        // Add accountId to msgData for saveMessageToDatabase
        msgData.zaloSettingId = accountId;
        
        // Single inbound persist path (visitor or owner/agent). Then hand off to zaloInbox.
        // Echo / unique-index skip must not run handler — would setAiPaused (D3+D4).
        try {
          const saveResult = await this.saveMessageToDatabase(stored.userId, accountId, msgData);
          runInboxHandlerAfterSave(
            saveResult,
            stored.handler,
            msgData,
            (err) => {
              console.error(`[ZaloPersonalAdapter] Handler error for user ${stored.userId}:`, err.stack || err.message);
            }
          );
        } catch (dbErr) {
          console.error(`[ZaloPersonalAdapter] DB save error:`, dbErr.message);
        }
    };

    ZaloPersonalAdapter.messageHandlers.set(accountKey, {
      userId,
      handler,
      listener,
      boundFn,
    });

    listener.on('message', boundFn);

    // Start the listener to receive messages (only if not already started)
    if (typeof listener.start === 'function') {
      try {
        // Check if listener is already running by seeing if it has an active state
        if (listener.isRunning) {
          console.log(`[ZaloPersonalAdapter] Listener already running for account ${accountId}, skipping start`);
        } else {
          listener.start();
          console.log(`[ZaloPersonalAdapter] Listener started for account ${accountId}`);
        }
      } catch (startErr) {
        // Handle "Already started" error gracefully
        if (startErr.message?.includes('Already started')) {
          console.log(`[ZaloPersonalAdapter] Listener already started for account ${accountId}`);
        } else {
          throw startErr;
        }
      }
    } else {
      console.warn(`[ZaloPersonalAdapter] Listener start() not available for account ${accountId}`);
    }

    console.log(`[ZaloPersonalAdapter] Registered message handler for user ${userId}, account ${accountId}`);
    return true;
  }

  /**
   * True when inbox handler is bound to this exact listener instance.
   * @param {string|number} accountId
   * @param {object|null} listener
   * @returns {boolean}
   */
  isHandlerAttachedTo(accountId, listener) {
    if (!listener) return false;
    const meta = ZaloPersonalAdapter.messageHandlers.get(String(accountId));
    return !!(meta?.handler && meta.listener === listener && meta.boundFn);
  }

  /**
   * Remove message handler for an account.
   * @param {string|number} accountId
   */
  removeMessageHandler(accountId) {
    const key = String(accountId);
    const prev = ZaloPersonalAdapter.messageHandlers.get(key);
    if (prev?.boundFn && prev.listener) {
      try {
        if (typeof prev.listener.off === 'function') {
          prev.listener.off('message', prev.boundFn);
        } else if (typeof prev.listener.removeListener === 'function') {
          prev.listener.removeListener('message', prev.boundFn);
        }
      } catch (err) {
        console.warn(`[ZaloPersonalAdapter] Failed to detach message handler for ${key}:`, err.message);
      }
    }
    ZaloPersonalAdapter.messageHandlers.delete(key);
  }

  /**
   * Save incoming message to database (for unified inbox).
   * Creates or updates conversation as needed.
   * @param {number} userId
   * @param {number} zaloSettingId
   * @param {object} msgData - normalized message data
   */
  async saveMessageToDatabase(userId, zaloSettingId, msgData, resolvedGroupName = null) {
    const now = new Date().toISOString();
    const content = msgData.content || msgData.message || msgData.msg || '';

    // Owner messages from Zalo app: save as agent (not drop). Skip echo of our own bot replies.
    if (msgData.isSelf === true) {
      if (ZaloPersonalAdapter.consumeBotOutbound(zaloSettingId, {
        msgId: msgData.messageId || msgData.msgId,
        content,
      })) {
        return { skippedEcho: true };
      }
    }

    // isGroup is determined by zaloThreadType (message.type from zca-js)
    // detectedGroupId is the actual group ID from raw data
    const groupId = msgData.groupId || null;
    const isGroup = msgData.isGroup === true;
    const { bare } = normalizeZaloGroupId(groupId);

    // For group messages, resolve group name if not provided
    let groupName = msgData.groupName || null;
    if (isGroup && !groupName && bare) {
      try {
        const session = await this.getSessionByAccountId(msgData.zaloSettingId);
        if (session?.api) {
          const info = await session.api.getGroupInfo(bare);
          groupName = extractGroupNameFromApiResult(info, bare) || null;
        }
      } catch (err) {
        console.warn(`[ZaloPersonalAdapter] Failed to resolve group name for ${bare}:`, err.message);
      }
    }

    // Use resolvedGroupName if provided (from API lookup in processIncomingMessage)
    // Otherwise fall back to raw data group name
    const finalGroupName = resolvedGroupName || groupName;

    const externalId = resolveConversationExternalId({
      isGroup,
      groupId,
      threadId: msgData.threadId,
      fromUid: msgData.fromUid,
    });

    // Determine display name:
    // - Group: always show just the group name (so it doesn't get overwritten by sender)
    // - Personal: show sender name
    let displayName;
    if (isGroup) {
      displayName = finalGroupName || groupName || buildPlaceholderGroupName(bare);
    } else {
      displayName = msgData.senderName || null;
    }

    // Get or create conversation
    let conversation = await zaloPersonalRepository.findConversation(zaloSettingId, externalId);

    let conversationId;
    if (!conversation) {
      // Create new conversation
      const newConv = await zaloPersonalRepository.insertConversation({
        userId,
        zaloSettingId,
        externalId,
        visitorName: displayName,
        visitorInfo: JSON.stringify({
          sender_name: msgData.senderName,
          sender_avatar: msgData.senderAvatar,
          is_group: isGroup,
          group_id: isGroup ? (bare || groupId) : null,
          group_name: isGroup ? finalGroupName : null,
        }),
        now,
      });
      conversationId = newConv.id;
    } else {
      conversationId = conversation.id;
      // Update last_message_at and visitor info if changed
      const existingInfo = typeof conversation.visitor_info === 'string'
        ? JSON.parse(conversation.visitor_info)
        : (conversation.visitor_info || {});

      const canonicalGroupId = isGroup ? (bare || groupId) : null;

      // Update if is_group status changed or group info is new
      const needsUpdate = (
        existingInfo.is_group !== isGroup ||
        (isGroup && existingInfo.group_id !== canonicalGroupId) ||
        (isGroup && !existingInfo.group_name && finalGroupName)
      );

      if (needsUpdate) {
        await zaloPersonalRepository.touchConversation(
          conversationId,
          now,
          displayName,
          {
            sender_name: msgData.senderName,
            sender_avatar: msgData.senderAvatar,
            is_group: isGroup,
            group_id: canonicalGroupId,
            group_name: isGroup ? finalGroupName : null,
          }
        );
      } else {
        await zaloPersonalRepository.touchConversation(conversationId, now);
      }
    }

    // Skip if this message was already saved (avoid duplicates in unified inbox
    // from listener re-registration / re-delivered events)
    const incomingExternalId = msgData.messageId || msgData.msgId;
    if (incomingExternalId) {
      const existing = await zaloPersonalRepository.findMessageByExternalId(incomingExternalId, zaloSettingId);
      if (existing) {
        return { conversationId, messageId: existing.id, isDuplicate: true };
      }
    }

    const role = msgData.isSelf === true ? 'agent' : 'visitor';
    const msgRow = await zaloPersonalRepository.insertMessage({
      conversationId,
      userId,
      zaloSettingId,
      role,
      content,
      externalId: msgData.messageId || msgData.msgId,
      externalTs: msgData.timestamp ? new Date(msgData.timestamp) : now,
      metadata: JSON.stringify({
        sender_name: msgData.senderName,
        sender_id: msgData.senderId,
        sender_avatar: msgData.senderAvatar,
        is_group: isGroup,
        group_id: isGroup ? (bare || groupId) : null,
        group_name: isGroup ? finalGroupName : null,
        msg_type: msgData.msgType,
        msg_type_raw: msgData.msgTypeRaw,
        attachments: msgData.attachments || [],
        is_self: msgData.isSelf === true,
        source: msgData.isSelf === true ? 'owner_zalo_app' : 'visitor',
      }),
      createdAt: msgData.timestamp ? new Date(msgData.timestamp) : now,
    });

    // ON CONFLICT DO NOTHING → undefined row (race with sync / echo after restart)
    if (!msgRow) {
      return { conversationId, isDuplicate: true };
    }

    // Handoff pause for owner isSelf is owned by zaloInbox.processIncomingMessage
    // (single path + SSE). Do not setAiPaused here — avoids double-pause and lets
    // inbox-send echo skip run before pausing.

    return {
      conversationId,
      messageId: msgRow.id,
    };
  }

  /**
   * Chuẩn hoá threadId & ThreadType từ externalId / conversationInfo (dùng chung cho sendReply, typing, reaction, undo).
   *
   * @param {{ externalId?: string, conversationInfo?: object }} input
   * @returns {{ sendTarget: string, sendToGroup: boolean, threadType: any }}
   */
  resolveTarget({ externalId, conversationInfo } = {}) {
    const isGroup = isZaloGroupConversation({ externalId, conversationInfo });
    let sendTarget = externalId;
    let sendToGroup = false;

    if (isGroup) {
      sendTarget = resolveZaloGroupSendId(conversationInfo?.group_id, externalId);
      sendToGroup = Boolean(sendTarget);
    } else if (externalId?.startsWith('group_')) {
      const parts = String(externalId).split('_');
      if (parts.length >= 3) {
        sendTarget = parts.slice(2).join('_');
      }
    }

    return {
      sendTarget: String(sendTarget || '').trim(),
      sendToGroup,
      threadType: sendToGroup ? ThreadType.Group : ThreadType.User,
    };
  }

  /**
   * Gửi trạng thái "Đang soạn tin..." (fail-soft, không làm gián đoạn luồng AI/Inbox).
   */
  async sendTypingIndicator({ accountId, externalId, conversationInfo } = {}) {
    try {
      const session = await this.getSessionByAccountId(accountId);
      const api = session?.api;
      if (!api || typeof api.sendTypingEvent !== 'function') return { success: false };
      const { sendTarget, threadType } = this.resolveTarget({ externalId, conversationInfo });
      if (!sendTarget) return { success: false };
      await api.sendTypingEvent(sendTarget, threadType);
      return { success: true };
    } catch {
      return { success: false };
    }
  }

  /**
   * Đánh dấu đã xem tin nhắn phía Zalo (fail-soft).
   */
  async markMessageSeen({ accountId, rawMessages, isGroup = false } = {}) {
    try {
      const session = await this.getSessionByAccountId(accountId);
      const api = session?.api;
      if (!api || typeof api.sendSeenEvent !== 'function') return { success: false };
      const list = (Array.isArray(rawMessages) ? rawMessages : [rawMessages])
        .filter((m) => m && m.msgId && m.cliMsgId);
      if (list.length === 0) return { success: false };
      await api.sendSeenEvent(list, isGroup ? ThreadType.Group : ThreadType.User);
      return { success: true };
    } catch {
      return { success: false };
    }
  }

  /**
   * Thả reaction lên tin nhắn Zalo cá nhân / nhóm qua zca-js `addReaction`.
   */
  async addMessageReaction({ accountId, externalId, conversationInfo, msgId, cliMsgId, icon }) {
    const session = await this.getSessionByAccountId(accountId);
    const api = session?.api;
    if (!api || typeof api.addReaction !== 'function') {
      return { success: false, error: 'Tài khoản Zalo chưa kết nối hoặc không hỗ trợ reaction' };
    }
    const { sendTarget, threadType } = this.resolveTarget({ externalId, conversationInfo });
    if (!sendTarget || !msgId || !cliMsgId) {
      return { success: false, error: 'Thiếu thông tin tin nhắn Zalo (msgId/cliMsgId)' };
    }
    const res = await api.addReaction(icon, {
      data: { msgId: String(msgId), cliMsgId: String(cliMsgId) },
      threadId: sendTarget,
      type: threadType,
    });
    return { success: true, data: res };
  }

  /**
   * Thu hồi tin nhắn đã gửi qua zca-js `undo`.
   */
  async undoSentMessage({ accountId, externalId, conversationInfo, msgId, cliMsgId }) {
    const session = await this.getSessionByAccountId(accountId);
    const api = session?.api;
    if (!api || typeof api.undo !== 'function') {
      return { success: false, error: 'Tài khoản Zalo chưa kết nối hoặc không hỗ trợ thu hồi' };
    }
    const { sendTarget, threadType } = this.resolveTarget({ externalId, conversationInfo });
    if (!sendTarget || !msgId || !cliMsgId) {
      return { success: false, error: 'Thiếu thông tin tin nhắn Zalo để thu hồi' };
    }
    const res = await api.undo(
      { msgId: String(msgId), cliMsgId: String(cliMsgId) },
      sendTarget,
      threadType
    );
    return { success: true, data: res };
  }

  /**
   * Send a reply via Zalo personal account.
   * @param {object} params
   * @param {string} params.externalId - Zalo user ID (uid)
   * @param {string} params.message - text reply
   * @param {number} params.userId
   * @param {boolean} params.forceReply - if true, send even for group messages (for manual inbox replies)
   */
  async sendReply({
    externalId,
    message,
    userId,
    accountId,
    conversationInfo,
    forceReply = false,
    persist = true,
    attachments = [],
    replySource = 'ai_auto_reply',
    metadata = null,
  }) {
    if (accountId != null) {
      const { resourceIsLocked } = await import('../../../utils/topupLockGate.util.js');
      if (await resourceIsLocked('zalo_accounts', accountId)) {
        return { success: false, error: 'Tài khoản Zalo đang bị khoá do hết hạn slot mua thêm', code: 'RESOURCE_LOCKED' };
      }
    }
    const session = await this.getSessionByAccountId(accountId);
    if (!session?.api) {
      return { success: false, error: 'No active Zalo personal session' };
    }

    try {
      const api = session.api;
      const payload = String(message || '').slice(0, 4000);

      // Nhóm: nhận diện từ visitor_info HOẶC external_id dạng group_<id>
      // (thiếu is_group/group_id vẫn phải gửi đúng — nếu không Zalo trả "Tham số không hợp lệ")
      const isGroup = isZaloGroupConversation({ externalId, conversationInfo });

      // IMPORTANT: For group messages, we should NOT auto-reply!
      // Group messages should be handled by the group chatbot, not personal chatbot
      // UNLESS forceReply is true (manual inbox reply)
      if (isGroup && !forceReply) {
        console.log(`[ZaloPersonalAdapter] Blocked auto-reply to group message`);
        return { success: false, error: 'Group messages should not trigger personal chatbot replies' };
      }

      let sendTarget = externalId;
      let sendToGroup = false;

      if (isGroup && forceReply) {
        // grid của zca-js cần id nhóm thật — bỏ prefix nội bộ `group_`
        sendTarget = resolveZaloGroupSendId(
          conversationInfo?.group_id,
          externalId
        );
        if (!sendTarget) {
          return { success: false, error: 'Thiếu group id để gửi vào nhóm Zalo' };
        }
        sendToGroup = true;
      } else if (externalId?.startsWith('group_')) {
        // Legacy: external_id dạng group_{groupId}_{senderId} → gửi 1-1 cho sender
        const parts = String(externalId).split('_');
        if (parts.length >= 3) {
          sendTarget = parts.slice(2).join('_');
        }
      }

      // Reuse campaign dispatch: album ảnh 1 lượt, mỗi file tài liệu 1 lượt (không dồn chung).
      // `userId` ở đây LUÔN là chủ workspace (resolveWorkspaceOwnerId / account.id_user / channel.user_id
      // ở mọi nơi gọi sendReply), không phải nhân viên thao tác — an toàn để lọc trực tiếp theo owner.
      const attachmentSources = await campaignZaloSender.prepareZaloAttachmentSources(
        Array.isArray(attachments) ? attachments : [],
        { ownerUserId: userId }
      );

      // Gửi vào nhóm BẮT BUỘC có ThreadType.Group — thiếu thì zca-js mặc định
      // ThreadType.User, coi group_id như uid cá nhân và tin không bao giờ tới nhóm.
      const sendResult = await campaignZaloSender.sendMessageWithAttachmentDispatch({
        operationName: 'inbox_zalo_personal',
        message: payload,
        attachments: attachmentSources,
        logIdentity: String(sendTarget || ''),
        sendOperation: async (dispatchPayload) => (
          sendToGroup
            ? api.sendMessage(dispatchPayload, sendTarget, ThreadType.Group)
            : api.sendMessage(dispatchPayload, sendTarget)
        ),
        onDispatchDelivered: (dispatchResult) => {
          ZaloPersonalAdapter.markDeliveredDispatchEcho(session.accountId, dispatchResult);
        },
      });
      const deliveredMsgIds = collectDeliveredZaloMsgIds(sendResult.dispatchResults);
      if (isZaloPartialDeliveryResult(sendResult) || sendResult?.status !== 'success') {
        const mapped = mapZaloPartialDelivery(sendResult);
        return {
          success: false,
          error: mapped.errorLabel,
          code: mapped.code,
          errorCategory: mapped.errorCategory,
          msgIds: deliveredMsgIds,
        };
      }
      const outboundMsgId = deliveredMsgIds[0] || extractSendMsgId(sendResult.response);
      const msgIds = deliveredMsgIds.length > 0
        ? deliveredMsgIds
        : (outboundMsgId ? [String(outboundMsgId)] : []);

      // Persist only when caller did not already save (AI path). Manual inbox sets persist=false.
      if (persist) {
        const now = new Date().toISOString();
        const conversation = await zaloPersonalRepository.findConversation(session.accountId, externalId);

        if (conversation) {
          const messageMetadata = metadata && typeof metadata === 'object'
            ? metadata
            : { source: replySource || 'ai_auto_reply' };

          await zaloPersonalRepository.insertAgentMessage({
            conversationId: conversation.id,
            userId,
            zaloSettingId: session.accountId,
            content: message,
            now,
            externalId: outboundMsgId,
            metadata: messageMetadata,
          });
          await zaloPersonalRepository.touchConversation(conversation.id, now);
        }
      }

      return { success: true, msgId: outboundMsgId, msgIds };
    } catch (err) {
      console.error('[ZaloPersonalAdapter] Failed to send reply:', err.message);
      return { success: false, error: err.message };
    }
  }

  /**
   * Start listening for incoming messages on a Zalo personal account.
   * Uses the zca-js listener (already set up for outbound campaigns).
   * @param {number} userId
   */
  async startListener(userId) {
    const session = await this.getActiveSession(userId);
    if (!session?.api) {
      return { success: false, error: 'No active Zalo personal session' };
    }

    const listener = session.api.listener;
    if (!listener?.start) {
      return { success: false, error: 'Listener not available' };
    }

    try {
      zaloAccountSessionService.startAccountListenerSafely({
        accountId: session.accountId,
        api: session.api,
        context: 'zalo_personal_bridge',
      });
      return { success: true };
    } catch (err) {
      return { success: false, error: err.message };
    }
  }

  /**
   * Delete a conversation and its messages.
   * @param {number} userId
   * @param {number|string} conversationId
   * @param {{ accessibleZaloAccountIds?: number[]|null }} [scope] null = chủ / super admin; mảng = nhân viên; thiếu = chặn
   * @returns {Promise<boolean>}
   */
  async deleteConversation(userId, conversationId, scope = {}) {
    try {
      const convId = parseInt(conversationId);
      if (isNaN(convId)) {
        throw new Error('Invalid conversation ID');
      }
      return await zaloPersonalRepository.deleteConversation(convId, userId, scope);
    } catch (err) {
      console.error('[ZaloPersonalAdapter] deleteConversation error:', err);
      throw err;
    }
  }
}

export { ZaloPersonalAdapter };
export default new ZaloPersonalAdapter();
