import zaloOAAdapter from '../services/chatbot/channelAdapters/zaloOA.adapter.js';
import facebookAdapter from '../services/chatbot/channelAdapters/facebook.adapter.js';
import whatsappAdapter from '../services/chatbot/channelAdapters/whatsapp.adapter.js';
import chatRouterService from '../services/chatbot/chatRouter.service.js';
import chatbotRateLimitService from '../services/chatbot/chatbotRateLimit.service.js';
import chatbotChannelRepository from '../repositories/ai/chatbotChannel.repository.js';
import chatbotRepository from '../repositories/ai/chatbot.repository.js';
import chatbotWhatsAppAccountRepository from '../repositories/chatbot/chatbotWhatsAppAccount.repository.js';
import unifiedInboxRepository from '../repositories/ai/unifiedInbox.repository.js';
import inboundReplyDebounceService from '../services/chatbot/inboundReplyDebounce.service.js';
import { formatBatchedContent } from '../utils/chatbotReplyBatch.util.js';
import { unavailableMetadata } from '../utils/aiUnavailable.util.js';
import { isZaloOaEntitledForOwner } from '../services/campaign/channelEntitlement.service.js';
import {
  FACEBOOK_VERIFY_TOKEN_ENV_NAMES,
  ZALO_OA_VERIFY_TOKEN_ENV_NAMES,
  resolveWebhookVerifyToken,
  timingSafeStringEqual,
  warnOnce,
} from '../utils/webhookVerification.util.js';

/** Chuỗi khác rỗng hoặc null. */
function nonEmptyString(value) {
  return typeof value === 'string' && value.trim() ? value : null;
}

/**
 * App Secret dùng kiểm chữ ký webhook Messenger của một kênh: `credentials.app_secret` riêng của
 * kênh (nếu có) và FACEBOOK_APP_SECRET của app Meta nền tảng (app OAuth mà Fanpage được đăng ký
 * `subscribed_apps` khi kết nối). Rỗng = chưa cấu hình.
 *
 * @param {object} channel
 * @returns {string[]}
 */
function facebookWebhookSecrets(channel) {
  const secrets = [
    nonEmptyString(channel?.credentials?.app_secret),
    nonEmptyString(process.env.FACEBOOK_APP_SECRET),
  ].filter(Boolean);
  return [...new Set(secrets)];
}

/**
 * OA Secret Key dùng kiểm chữ ký webhook Zalo OA của một kênh: `credentials.oa_secret_key` riêng
 * của kênh (nếu có) và ZALO_OA_SECRET_KEY — khoá này chỉ áp cho kênh thuộc app Zalo nền tảng
 * (app id của kênh = ZALO_OA_APP_ID) vì mỗi app Zalo có OA Secret Key riêng. Rỗng = chưa cấu hình.
 *
 * @param {object} channel
 * @returns {string[]}
 */
function zaloOaWebhookSecrets(channel) {
  const secrets = [nonEmptyString(channel?.credentials?.oa_secret_key)];
  const platformKey = nonEmptyString(process.env.ZALO_OA_SECRET_KEY);
  const platformAppId = nonEmptyString(process.env.ZALO_OA_APP_ID);
  const channelAppId = channel?.credentials?.zalo_app_id ?? channel?.external_channel_id ?? null;
  if (platformKey && platformAppId && channelAppId != null && String(channelAppId).trim() === platformAppId.trim()) {
    secrets.push(platformKey);
  }
  return [...new Set(secrets.filter(Boolean))];
}

/** Giá trị query khi Meta gửi `hub.mode` (có dấu chấm) hoặc dạng gạch dưới cũ. */
function hubParam(query, name) {
  return query?.[`hub.${name}`] ?? query?.[`hub_${name}`];
}

class ChatbotChannelWebhookController {
  // ── Zalo OA Webhook ───────────────────────────────────────────

  /**
   * Verify Zalo OA webhook
   * GET /api/webhooks/chatbot/zalo-oa/:token
   */
  async verifyZaloOA(req, res) {
    try {
      const { token } = req.params;
      const { verify_token, challenge } = req.query;

      if (!token) {
        const verifyToken = resolveWebhookVerifyToken({
          channelToken: null,
          envNames: ZALO_OA_VERIFY_TOKEN_ENV_NAMES,
        });
        if (!verifyToken || (verify_token && timingSafeStringEqual(verify_token, verifyToken))) {
          return res.send(challenge || 'ok');
        }
        return res.status(403).send('Invalid verify token');
      }

      const channel = await chatbotChannelRepository.findByWebhookToken(token);

      if (!channel || channel.channel_type !== 'zalo_oa') {
        console.warn('[ZaloOA] Channel not found for token');
        return res.status(404).send('Channel not found');
      }

      // Token riêng của kênh → ZALO_OA_WEBHOOK_VERIFY_TOKEN; không có cả hai thì từ chối.
      const verifyToken = resolveWebhookVerifyToken({
        channelToken: channel.credentials?.verify_token,
        envNames: ZALO_OA_VERIFY_TOKEN_ENV_NAMES,
      });
      if (verifyToken && timingSafeStringEqual(verify_token, verifyToken)) {
        return res.send(challenge);
      }
      return res.status(403).send('Invalid verify token');
    } catch (err) {
      console.error('[ZaloOA Webhook] Verify error:', err.message);
      return res.status(500).send('Internal error');
    }
  }

  /**
   * Kiểm chữ ký `X-ZEvent-Signature` của webhook Zalo OA. Có khoá → bắt buộc khớp; chưa có khoá
   * → cho qua như trước và cảnh báo một lần.
   *
   * @private
   * @returns {boolean} true nếu được phép xử lý tiếp
   */
  _verifyZaloOaSignature(req, channel) {
    const secrets = zaloOaWebhookSecrets(channel);
    if (secrets.length === 0) {
      warnOnce(
        'zalo-oa-webhook-signature',
        '[ZaloOA] Chưa có OA Secret Key (credentials.oa_secret_key của kênh, hoặc ZALO_OA_SECRET_KEY + ZALO_OA_APP_ID '
          + 'cho app nền tảng) — webhook Zalo OA đang được xử lý KHÔNG kiểm chữ ký X-ZEvent-Signature.'
      );
      return true;
    }
    const ok = zaloOAAdapter.verifySignature({
      rawBody: req.rawBody,
      signatureHeader: req.headers?.['x-zevent-signature'],
      appId: req.body?.app_id ?? channel.credentials?.zalo_app_id ?? channel.external_channel_id,
      timestamp: req.body?.timestamp,
      oaSecretKeys: secrets,
    });
    if (!ok) console.warn(`[ZaloOA] Signature verification failed channel=${channel.id}`);
    return ok;
  }

  /**
   * Handle incoming Zalo OA message
   * POST /api/webhooks/chatbot/zalo-oa/:token
   */
  async handleZaloOA(req, res) {
    const { token } = req.params;

    // Respond quickly to Zalo
    res.send('ok');

    try {
      let channel;
      if (token) {
        channel = await chatbotChannelRepository.findByWebhookToken(token);
      }

      // Nếu không tìm thấy kênh theo token hoặc gọi webhook dùng chung (/zalo-oa hoặc /api/v1/zalo/webhook)
      if (!channel) {
        const oaId = req.body?.recipient?.id || req.body?.recipient?.openid || req.body?.oa_id;
        if (oaId) {
          channel = await chatbotChannelRepository.findActiveByExternalChannelId('zalo_oa', String(oaId));
        }
      }

      if (!channel || channel.channel_type !== 'zalo_oa') {
        console.warn('[ZaloOA] Channel not found for token or OA ID');
        return;
      }

      // Chữ ký phải được kiểm TRƯỚC khi đọc payload (lưu tin, gọi AI, gửi trả lời).
      if (!this._verifyZaloOaSignature(req, channel)) return;

      const event = zaloOAAdapter.parseWebhookEvent(req.body);
      if (!event.message || !event.senderId) {
        return;
      }

      const { message, senderId, messageId, timestamp } = event;
      const chatbotId = channel.id_chatbot;

      // Guard: chatbot must exist and be active
      if (!chatbotId) {
        console.warn('[ChatbotChannel] No chatbot linked to channel', channel.id);
        return;
      }
      const chatbot = await chatbotRepository.findChatbotById(chatbotId);
      if (!chatbot || !chatbot.is_active) {
        console.warn(`[ChatbotChannel] Chatbot ${chatbotId} not found or inactive — skipping`);
        return;
      }

      const ownerId = chatbot.id_user ?? chatbot.user_id;
      if (ownerId) {
        const entitled = await isZaloOaEntitledForOwner(ownerId);
        if (!entitled) {
          console.warn(`[ChatbotChannel] Chatbot ${chatbotId} owner ${ownerId} does not have active yearly plan for Zalo OA — skipping`);
          return;
        }
      }

      // Create conversation
      const conv = await chatbotChannelRepository.getOrCreateConversation({
        chatbotId,
        channelId: channel.id,
        externalId: senderId,
        source: 'zalo_oa',
      });

      // Log visitor message immediately
      const savedMessage = await chatbotChannelRepository.addMessage(conv.id, {
        role: 'visitor',
        content: message,
        message_type: 'text',
        external_id: messageId,
      });

      if (savedMessage?.isDuplicate) {
        return;
      }

      // Update last activity
      await chatbotChannelRepository.updateLastActivity(channel.id);

      // Enqueue message into conversation debounce bucket
      inboundReplyDebounceService.enqueue({
        key: `zalo_oa:${channel.id}:${conv.id}`,
        message: {
          eventId: messageId || null,
          persistedMessageId: savedMessage?.id || null,
          receivedAt: timestamp,
          content: message,
        },
        flushCallback: async (batch) => {
          await this._processZaloOaBatch({
            channel,
            chatbotId,
            conv,
            senderId,
            batch,
          });
        },
      });
    } catch (err) {
      console.error('[ZaloOA Webhook] Handle error:', err.message);
    }
  }

  /**
   * Process a flushed batch of messages for Zalo OA
   * @private
   */
  async _processZaloOaBatch({ channel, chatbotId, conv, senderId, batch }) {
    const prompt = formatBatchedContent(batch.messages);
    if (!prompt) return;

    try {
      // 1. Check channel and chatbot still exist and remain active. A webhook
      // may have been queued just before the owner disconnects the channel.
      const activeChannel = await chatbotChannelRepository.findActiveChannelById(channel.id);
      if (!activeChannel || Number(activeChannel.id_chatbot) !== Number(chatbotId)) {
        console.log(`[ChatbotDebounce] channel=zalo_oa account=${channel.id} conversation=${conv.id} batch_size=${batch.messages.length} wait_ms=${batch.waitMs} reason=${batch.reason} result=disabled`);
        return;
      }

      const chatbot = await chatbotRepository.findChatbotById(chatbotId);
      if (!chatbot || !chatbot.is_active) {
        console.log(`[ChatbotDebounce] channel=zalo_oa account=${channel.id} conversation=${conv.id} batch_size=${batch.messages.length} wait_ms=${batch.waitMs} reason=${batch.reason} result=disabled`);
        return;
      }

      // 2. Check resource lock
      const { resourceIsLocked } = await import('../utils/topupLockGate.util.js');
      if (await resourceIsLocked('chatbots', chatbotId)) {
        console.log(`[ChatbotDebounce] channel=zalo_oa account=${channel.id} conversation=${conv.id} batch_size=${batch.messages.length} wait_ms=${batch.waitMs} reason=${batch.reason} result=locked`);
        return;
      }

      // 3. Check handoff (AI paused)
      if (await unifiedInboxRepository.isAiPaused(conv.id, 'channel')) {
        console.log(`[ChatbotDebounce] channel=zalo_oa account=${channel.id} conversation=${conv.id} batch_size=${batch.messages.length} wait_ms=${batch.waitMs} reason=${batch.reason} result=paused`);
        return;
      }

      // 3.5. Active hours check
      const { default: chatbotActiveHoursService } = await import('../services/chatbot/chatbotActiveHours.service.js');
      const activeCheck = await chatbotActiveHoursService.checkBeforeAi({
        activeHours: chatbot.active_hours,
        repliesEnabled: chatbot.replies_enabled,
        channel: 'zalo_oa',
        chatbotId,
        senderKey: senderId,
      });
      if (!activeCheck.allowed) {
        if (activeCheck.shouldNotify) {
          const sent = await zaloOAAdapter.sendReply({
            conversationId: conv.id,
            message: activeCheck.staticReply,
            channelId: channel.id,
            externalId: senderId,
          });
          if (sent?.success !== false) {
            await chatbotChannelRepository.addMessage(conv.id, {
              role: 'bot',
              content: activeCheck.staticReply,
              message_type: 'text',
            });
            await chatbotActiveHoursService.markNotified({
              channel: 'zalo_oa',
              chatbotId,
              senderKey: senderId,
              activeHours: chatbot.active_hours,
            });
          }
        }
        console.log(`[ChatbotDebounce] channel=zalo_oa account=${channel.id} conversation=${conv.id} batch_size=${batch.messages.length} wait_ms=${batch.waitMs} reason=${batch.reason} result=outside_hours`);
        return;
      }

      // 4. Rate limit check (single check per batch)
      const rate = await chatbotRateLimitService.checkBeforeAi({
        channel: 'zalo_oa',
        ownerUserId: chatbot.id_user,
        chatbotId,
        senderKey: senderId,
      });
      if (!rate.allowed) {
        if (rate.shouldNotify) {
          const sent = await zaloOAAdapter.sendReply({
            conversationId: conv.id,
            message: rate.staticReply,
            channelId: channel.id,
            externalId: senderId,
          });
          if (sent?.success !== false) {
            await chatbotChannelRepository.addMessage(conv.id, {
              role: 'bot',
              content: rate.staticReply,
              message_type: 'text',
            });
            await chatbotRateLimitService.markRateLimitNotified({
              channel: 'zalo_oa',
              ownerUserId: chatbot.id_user,
              chatbotId,
              senderKey: senderId,
              reason: rate.reason,
            });
          }
        }
        console.log(`[ChatbotDebounce] channel=zalo_oa account=${channel.id} conversation=${conv.id} batch_size=${batch.messages.length} wait_ms=${batch.waitMs} reason=${batch.reason} result=rate_limited`);
        return;
      }

      // 5. Snapshot the history boundary, excluding only this batch's already
      // persisted visitor rows. This retains a bot reply that completed after a
      // visitor message was queued for the next batch.
      const historyThroughMessageId = await chatbotChannelRepository.getLatestMessageId(conv.id);
      const result = await chatRouterService.routeChatbotMessage({
        chatbotId,
        message: prompt,
        conversationId: conv.id,
        throughMessageId: historyThroughMessageId,
        excludeMessageIds: batch.messages
          .map((item) => item.persistedMessageId)
          .filter((id) => id != null),
      });

      if (result?.content) {
        // PLAN_VA_BAT_TAT_AI_2026-09-28 PR-A (mục 2): kiểm lại tạm dừng NGAY TRƯỚC KHI GỬI — AI
        // có thể mất vài giây để soạn, chủ nhảy vào đúng lúc đó thì bot không được chen vào.
        // KHÔNG áp dụng cho Facebook (sếp chốt chưa làm FB) — chỉ Zalo OA ở đây.
        if (await unifiedInboxRepository.isAiPaused(conv.id, 'channel')) {
          console.log(`[ChatbotDebounce] channel=zalo_oa account=${channel.id} conversation=${conv.id} batch_size=${batch.messages.length} wait_ms=${batch.waitMs} reason=${batch.reason} result=paused_after_ai`);
          return;
        }
        const sent = await zaloOAAdapter.sendReply({
          conversationId: conv.id,
          message: result.content,
          channelId: channel.id,
          externalId: senderId,
        });

        if (sent?.success === false) {
          console.log(`[ChatbotDebounce] channel=zalo_oa account=${channel.id} conversation=${conv.id} batch_size=${batch.messages.length} wait_ms=${batch.waitMs} reason=${batch.reason} result=failed`);
          return;
        }
        await chatbotChannelRepository.addMessage(conv.id, {
          role: 'bot',
          content: result.content,
          message_type: 'text',
          // Câu xin lỗi (hết credit / AI lỗi) mang nhãn `source: 'ai_unavailable'`, không phải câu trả lời của AI (G3b, A P1-6).
          metadata: unavailableMetadata(result),
        });
      } else {
        console.log(`[ChatbotDebounce] channel=zalo_oa account=${channel.id} conversation=${conv.id} batch_size=${batch.messages.length} wait_ms=${batch.waitMs} reason=${batch.reason} result=failed`);
        return;
      }

      console.log(`[ChatbotDebounce] channel=zalo_oa account=${channel.id} conversation=${conv.id} batch_size=${batch.messages.length} wait_ms=${batch.waitMs} reason=${batch.reason} result=sent`);
    } catch (err) {
      console.error(`[ChatbotDebounce] Error processing Zalo OA batch for conv ${conv.id}:`, err.stack || err.message);
    }
  }

  // ── Facebook Messenger Webhook ───────────────────────────────

  /**
   * Verify Facebook webhook
   * GET /api/webhooks/chatbot/facebook/:token
   */
  async verifyFacebook(req, res) {
    try {
      const { token } = req.params;
      // Meta gửi `hub.mode` / `hub.verify_token` / `hub.challenge` (có dấu chấm).
      const hubMode = hubParam(req.query, 'mode');
      const hubVerifyToken = hubParam(req.query, 'verify_token');
      const hubChallenge = hubParam(req.query, 'challenge');

      const channel = await chatbotChannelRepository.findByWebhookToken(token);

      if (!channel || channel.channel_type !== 'facebook') {
        console.warn('[Facebook] Channel not found for token');
        return res.status(404).send('Channel not found');
      }

      // Token riêng của kênh → FACEBOOK_WEBHOOK_VERIFY_TOKEN; không có cả hai thì từ chối.
      const verifyToken = resolveWebhookVerifyToken({
        channelToken: channel.credentials?.verify_token,
        envNames: FACEBOOK_VERIFY_TOKEN_ENV_NAMES,
      });
      if (verifyToken && hubMode === 'subscribe' && timingSafeStringEqual(hubVerifyToken, verifyToken)) {
        return res.send(hubChallenge);
      }
      return res.status(403).send('Invalid verify token');
    } catch (err) {
      console.error('[Facebook Webhook] Verify error:', err.message);
      return res.status(500).send('Internal error');
    }
  }

  /**
   * Kiểm chữ ký `X-Hub-Signature-256` của webhook Messenger. Có App Secret → bắt buộc khớp; chưa
   * có → cho qua như trước và cảnh báo một lần.
   *
   * @private
   * @returns {boolean} true nếu được phép xử lý tiếp
   */
  _verifyFacebookSignature(req, channel) {
    const secrets = facebookWebhookSecrets(channel);
    if (secrets.length === 0) {
      warnOnce(
        'facebook-webhook-signature',
        '[Facebook] Chưa cấu hình FACEBOOK_APP_SECRET (hoặc credentials.app_secret của kênh) — webhook '
          + 'Messenger đang được xử lý KHÔNG kiểm chữ ký X-Hub-Signature-256.'
      );
      return true;
    }
    const ok = facebookAdapter.verifySignature(
      req.rawBody,
      req.headers?.['x-hub-signature-256'],
      secrets
    );
    if (!ok) console.warn(`[Facebook] Signature verification failed channel=${channel.id}`);
    return ok;
  }

  /**
   * Handle incoming Facebook message
   * POST /api/webhooks/chatbot/facebook/:token
   */
  async handleFacebook(req, res) {
    const { token } = req.params;

    // Meta expects a 200 response within 5s. Acknowledge immediately.
    res.send('ok');

    try {
      const channel = await chatbotChannelRepository.findByWebhookToken(token);

      if (!channel || channel.channel_type !== 'facebook') {
        console.warn('[Facebook] Channel not found for token');
        return;
      }

      // Chữ ký phải được kiểm TRƯỚC khi đọc payload (lưu tin, gọi AI, gửi trả lời).
      if (!this._verifyFacebookSignature(req, channel)) return;

      const messages = facebookAdapter.parseWebhookEvent(req.body);
      if (!messages.length) return;

      const chatbotId = channel.id_chatbot;

      // Guard: chatbot must exist and be active
      if (!chatbotId) {
        console.warn('[ChatbotChannel] No chatbot linked to channel', channel.id);
        return;
      }
      const chatbot = await chatbotRepository.findChatbotById(chatbotId);
      if (!chatbot || !chatbot.is_active) {
        console.warn(`[ChatbotChannel] Chatbot ${chatbotId} not found or inactive — skipping`);
        return;
      }

      for (const msg of messages) {
        // Create conversation
        const conv = await chatbotChannelRepository.getOrCreateConversation({
          chatbotId,
          channelId: channel.id,
          externalId: msg.senderId,
          source: 'facebook',
        });

        // Log visitor message (msg.message now includes attachment text)
        const savedMessage = await chatbotChannelRepository.addMessage(conv.id, {
          role: 'visitor',
          content: msg.message,
          message_type: 'text',
          external_id: msg.messageId,
        });

        if (savedMessage?.isDuplicate) {
          continue;
        }

        await chatbotChannelRepository.updateLastActivity(channel.id);

        // Use debounce to batch rapid messages from the same visitor.
        inboundReplyDebounceService.enqueue({
          key: `facebook:${channel.id}:${conv.id}`,
          message: {
            eventId: msg.messageId || null,
            persistedMessageId: savedMessage?.id || null,
            receivedAt: msg.timestamp,
            content: msg.message,
          },
          flushCallback: async (batch) => {
            await this._processFacebookBatch({
              channel,
              chatbotId,
              conv,
              senderId: msg.senderId,
              batch,
            });
          },
        });
      }
    } catch (err) {
      console.error('[Facebook Webhook] Handle error:', err.message);
    }
  }

  /**
   * @private
   * Flushes a batch of inbound messages for one Facebook conversation.
   * Mirrors _processWhatsAppBatch — same gating: channel+chatbot active,
   * resource lock, AI pause, active hours, rate limit, then route + reply.
   */
  async _processFacebookBatch({ channel, chatbotId, conv, senderId, batch }) {
    const prompt = formatBatchedContent(batch.messages);
    if (!prompt) return;

    try {
      // 1. Channel + chatbot still active and still paired correctly.
      const activeChannel = await chatbotChannelRepository.findActiveChannelById(channel.id);
      if (!activeChannel || Number(activeChannel.id_chatbot) !== Number(chatbotId)) {
        console.log(`[ChatbotDebounce] channel=facebook account=${channel.id} conversation=${conv.id} batch_size=${batch.messages.length} wait_ms=${batch.waitMs} reason=${batch.reason} result=disabled`);
        return;
      }

      const chatbot = await chatbotRepository.findChatbotById(chatbotId);
      if (!chatbot || !chatbot.is_active) {
        console.log(`[ChatbotDebounce] channel=facebook account=${channel.id} conversation=${conv.id} batch_size=${batch.messages.length} wait_ms=${batch.waitMs} reason=${batch.reason} result=disabled`);
        return;
      }

      // 2. Resource lock (topup gating).
      const { resourceIsLocked } = await import('../utils/topupLockGate.util.js');
      if (await resourceIsLocked('chatbots', chatbotId)) {
        console.log(`[ChatbotDebounce] channel=facebook account=${channel.id} conversation=${conv.id} batch_size=${batch.messages.length} wait_ms=${batch.waitMs} reason=${batch.reason} result=locked`);
        return;
      }

      // 3. Handoff pause.
      if (await unifiedInboxRepository.isAiPaused(conv.id, 'channel')) {
        console.log(`[ChatbotDebounce] channel=facebook account=${channel.id} conversation=${conv.id} batch_size=${batch.messages.length} wait_ms=${batch.waitMs} reason=${batch.reason} result=paused`);
        return;
      }

      // 3.5. Active hours check.
      const { default: chatbotActiveHoursService } = await import('../services/chatbot/chatbotActiveHours.service.js');
      const activeCheck = await chatbotActiveHoursService.checkBeforeAi({
        activeHours: chatbot.active_hours,
        repliesEnabled: chatbot.replies_enabled,
        channel: 'facebook',
        chatbotId,
        senderKey: senderId,
      });
      if (!activeCheck.allowed) {
        if (activeCheck.shouldNotify) {
          const sent = await facebookAdapter.sendReply({
            externalId: senderId,
            message: activeCheck.staticReply,
            channelId: channel.id,
          });
          if (sent?.success !== false) {
            await chatbotChannelRepository.addMessage(conv.id, {
              role: 'bot',
              content: activeCheck.staticReply,
              message_type: 'text',
            });
            await chatbotActiveHoursService.markNotified({
              channel: 'facebook',
              chatbotId,
              senderKey: senderId,
              activeHours: chatbot.active_hours,
            });
          }
        }
        console.log(`[ChatbotDebounce] channel=facebook account=${channel.id} conversation=${conv.id} batch_size=${batch.messages.length} wait_ms=${batch.waitMs} reason=${batch.reason} result=outside_hours`);
        return;
      }

      // 4. Rate limit — single check per batch.
      const rate = await chatbotRateLimitService.checkBeforeAi({
        channel: 'facebook',
        ownerUserId: chatbot.id_user,
        chatbotId,
        senderKey: senderId,
      });
      if (!rate.allowed) {
        if (rate.shouldNotify) {
          const sent = await facebookAdapter.sendReply({
            externalId: senderId,
            message: rate.staticReply,
            channelId: channel.id,
          });
          if (sent?.success !== false) {
            await chatbotChannelRepository.addMessage(conv.id, {
              role: 'bot',
              content: rate.staticReply,
              message_type: 'text',
            });
            await chatbotRateLimitService.markRateLimitNotified({
              channel: 'facebook',
              ownerUserId: chatbot.id_user,
              chatbotId,
              senderKey: senderId,
              reason: rate.reason,
            });
          }
        }
        console.log(`[ChatbotDebounce] channel=facebook account=${channel.id} conversation=${conv.id} batch_size=${batch.messages.length} wait_ms=${batch.waitMs} reason=${batch.reason} result=rate_limited`);
        return;
      }

      // 5. Build prompt from history (exclude this batch's already-persisted visitor rows).
      const historyThroughMessageId = await chatbotChannelRepository.getLatestMessageId(conv.id);
      const result = await chatRouterService.routeChatbotMessage({
        chatbotId,
        message: prompt,
        conversationId: conv.id,
        throughMessageId: historyThroughMessageId,
        excludeMessageIds: batch.messages
          .map((item) => item.persistedMessageId)
          .filter((id) => id != null),
      });

      if (!result?.content) {
        console.log(`[ChatbotDebounce] channel=facebook account=${channel.id} conversation=${conv.id} batch_size=${batch.messages.length} wait_ms=${batch.waitMs} reason=${batch.reason} result=failed`);
        return;
      }

      const sent = await facebookAdapter.sendReply({
        externalId: senderId,
        message: result.content,
        channelId: channel.id,
      });

      if (sent?.success === false) {
        console.log(`[ChatbotDebounce] channel=facebook account=${channel.id} conversation=${conv.id} batch_size=${batch.messages.length} wait_ms=${batch.waitMs} reason=${batch.reason} result=failed`);
        return;
      }

      await chatbotChannelRepository.addMessage(conv.id, {
        role: 'bot',
        content: result.content,
        message_type: 'text',
        metadata: unavailableMetadata(result),
      });

      console.log(`[ChatbotDebounce] channel=facebook account=${channel.id} conversation=${conv.id} batch_size=${batch.messages.length} wait_ms=${batch.waitMs} reason=${batch.reason} result=sent`);
    } catch (err) {
      console.error(`[ChatbotDebounce] Error processing Facebook batch for conv ${conv.id}:`, err.stack || err.message);
    }
  }

  // ── WhatsApp Cloud API Webhook ─────────────────────────────────

  /**
   * GET /api/webhooks/chatbot/whatsapp/:token
   * Meta sends `hub.mode=subscribe&hub.verify_token=...&hub.challenge=...`
   * once when the developer configures the webhook URL in the dashboard.
   */
  async verifyWhatsApp(req, res) {
    try {
      const { token } = req.params;
      const channel = await chatbotChannelRepository.findByWebhookToken(token);

      if (!channel || channel.channel_type !== 'whatsapp') {
        console.warn('[WhatsApp] Channel not found for token');
        return res.status(404).send('Channel not found');
      }

      const customVerify = channel.credentials?.verify_token;
      const verification = whatsappAdapter.verifyWebhook(req.query, customVerify);
      if (verification) {
        return res.send(verification.challenge);
      }
      return res.status(403).send('Invalid verify token');
    } catch (err) {
      console.error('[WhatsApp Webhook] Verify error:', err.message);
      return res.status(500).send('Internal error');
    }
  }

  /**
   * POST /api/webhooks/chatbot/whatsapp/:token
   * Inbound text messages. Signature MUST be verified against the channel's
   * stored app_secret before any business logic runs.
   */
  async handleWhatsApp(req, res) {
    const { token } = req.params;

    // Meta expects a 200 response within 5s. Acknowledge first, then process.
    res.send('ok');

    try {
      const channel = await chatbotChannelRepository.findByWebhookToken(token);

      if (!channel || channel.channel_type !== 'whatsapp') {
        console.warn('[WhatsApp] Channel not found for token');
        return;
      }

      // 1. Verify X-Hub-Signature-256. app_secret is stored per channel in
      //    credentials so multi-app is supported (PR 2 friendly).
      const appSecret = channel.credentials?.app_secret || process.env.WHATSAPP_APP_SECRET || process.env.META_APP_SECRET;
      const signatureHeader = req.headers['x-hub-signature-256'];
      const rawBody = req.rawBody || (Buffer.isBuffer(req.body) ? req.body : null);
      if (!rawBody || !whatsappAdapter.verifySignature(rawBody, signatureHeader, appSecret)) {
        console.warn('[WhatsApp] Signature verification failed');
        return;
      }

      // Parse body manually when express.raw() is mounted (see webhook.routes.js).
      let parsedBody = req.body;
      if (Buffer.isBuffer(req.body)) {
        try {
          parsedBody = JSON.parse(req.body.toString('utf8'));
        } catch (parseErr) {
          console.warn('[WhatsApp] Invalid JSON body:', parseErr.message);
          return;
        }
      }

      const messages = whatsappAdapter.parseWebhookEvent(parsedBody);
      if (!messages.length) return;

      const chatbotId = channel.id_chatbot;

      if (!chatbotId) {
        console.warn('[ChatbotChannel] No chatbot linked to WhatsApp channel', channel.id);
        return;
      }

      const chatbot = await chatbotRepository.findChatbotById(chatbotId);
      if (!chatbot || !chatbot.is_active) {
        console.warn(`[ChatbotChannel] Chatbot ${chatbotId} not found or inactive — skipping`);
        return;
      }

      // Global channel-level guard: webhook only acts on active connections.
      // (Per-chatbot enable is checked inside _processWhatsAppBatch.)
      if (!channel.is_active) {
        console.log(`[WhatsApp] channel=${channel.id} disabled — dropping ${messages.length} message(s)`);
        return;
      }

      for (const msg of messages) {
        const conv = await chatbotChannelRepository.getOrCreateConversation({
          chatbotId,
          channelId: channel.id,
          externalId: msg.senderId,
          source: 'whatsapp',
        });

        const savedMessage = await chatbotChannelRepository.addMessage(conv.id, {
          role: 'visitor',
          content: msg.message,
          message_type: 'text',
          external_id: msg.messageId,
        });

        if (savedMessage?.isDuplicate) {
          continue;
        }

        await chatbotChannelRepository.updateLastActivity(channel.id);

        inboundReplyDebounceService.enqueue({
          key: `whatsapp:${channel.id}:${conv.id}`,
          message: {
            eventId: msg.messageId || null,
            persistedMessageId: savedMessage?.id || null,
            receivedAt: msg.timestamp,
            content: msg.message,
          },
          flushCallback: async (batch) => {
            await this._processWhatsAppBatch({
              channel,
              chatbotId,
              conv,
              senderId: msg.senderId,
              batch,
            });
          },
        });
      }
    } catch (err) {
      console.error('[WhatsApp Webhook] Handle error:', err.stack || err.message);
    }
  }

  /**
   * @private
   * Flushes a batch of inbound messages for one WhatsApp conversation. Same
   * gating as Zalo OA (rate limit / lock / pause) plus the per-chatbot
   * WhatsApp enable flag.
   */
  async _processWhatsAppBatch({ channel, chatbotId, conv, senderId, batch }) {
    const prompt = formatBatchedContent(batch.messages);
    if (!prompt) return;

    try {
      // 1. Channel + chatbot still active and still paired correctly.
      const activeChannel = await chatbotChannelRepository.findActiveChannelById(channel.id);
      if (!activeChannel
          || Number(activeChannel.id_chatbot) !== Number(chatbotId)
          || activeChannel.channel_type !== 'whatsapp') {
        console.log(`[ChatbotDebounce] channel=whatsapp account=${channel.id} conversation=${conv.id} batch_size=${batch.messages.length} wait_ms=${batch.waitMs} reason=${batch.reason} result=disabled`);
        return;
      }

      const chatbot = await chatbotRepository.findChatbotById(chatbotId);
      if (!chatbot || !chatbot.is_active) {
        console.log(`[ChatbotDebounce] channel=whatsapp account=${channel.id} conversation=${conv.id} batch_size=${batch.messages.length} wait_ms=${batch.waitMs} reason=${batch.reason} result=disabled`);
        return;
      }

      // 2. Per-chatbot AI toggle — user can disable for a single chatbot
      //    without disconnecting the WhatsApp account.
      const isChatbotEnabled = await chatbotWhatsAppAccountRepository.isEnabledForChatbot(
        channel.id,
        chatbotId
      );
      if (!isChatbotEnabled) {
        console.log(`[ChatbotDebounce] channel=whatsapp account=${channel.id} conversation=${conv.id} batch_size=${batch.messages.length} wait_ms=${batch.waitMs} reason=${batch.reason} result=chatbot_disabled`);
        return;
      }

      // 3. Topup/resource lock.
      const { resourceIsLocked } = await import('../utils/topupLockGate.util.js');
      if (await resourceIsLocked('chatbots', chatbotId)) {
        console.log(`[ChatbotDebounce] channel=whatsapp account=${channel.id} conversation=${conv.id} batch_size=${batch.messages.length} wait_ms=${batch.waitMs} reason=${batch.reason} result=locked`);
        return;
      }

      // 4. Handoff pause.
      if (await unifiedInboxRepository.isAiPaused(conv.id, 'channel')) {
        console.log(`[ChatbotDebounce] channel=whatsapp account=${channel.id} conversation=${conv.id} batch_size=${batch.messages.length} wait_ms=${batch.waitMs} reason=${batch.reason} result=paused`);
        return;
      }

      // 4.5. Active hours check
      const { default: chatbotActiveHoursService } = await import('../services/chatbot/chatbotActiveHours.service.js');
      const activeCheck = await chatbotActiveHoursService.checkBeforeAi({
        activeHours: chatbot.active_hours,
        repliesEnabled: chatbot.replies_enabled,
        channel: 'whatsapp',
        chatbotId,
        senderKey: senderId,
      });
      if (!activeCheck.allowed) {
        if (activeCheck.shouldNotify) {
          const sent = await whatsappAdapter.sendReply({
            channelId: channel.id,
            externalId: senderId,
            message: activeCheck.staticReply,
          });
          if (sent?.success !== false) {
            await chatbotChannelRepository.addMessage(conv.id, {
              role: 'bot',
              content: activeCheck.staticReply,
              message_type: 'text',
            });
            await chatbotActiveHoursService.markNotified({
              channel: 'whatsapp',
              chatbotId,
              senderKey: senderId,
              activeHours: chatbot.active_hours,
            });
          }
        }
        console.log(`[ChatbotDebounce] channel=whatsapp account=${channel.id} conversation=${conv.id} batch_size=${batch.messages.length} wait_ms=${batch.waitMs} reason=${batch.reason} result=outside_hours`);
        return;
      }

      // 5. Rate limit — single check per batch.
      const rate = await chatbotRateLimitService.checkBeforeAi({
        channel: 'whatsapp',
        ownerUserId: chatbot.id_user,
        chatbotId,
        senderKey: senderId,
      });
      if (!rate.allowed) {
        if (rate.shouldNotify) {
          const sent = await whatsappAdapter.sendReply({
            channelId: channel.id,
            externalId: senderId,
            message: rate.staticReply,
          });
          if (sent?.success !== false) {
            await chatbotChannelRepository.addMessage(conv.id, {
              role: 'bot',
              content: rate.staticReply,
              message_type: 'text',
            });
            await chatbotRateLimitService.markRateLimitNotified({
              channel: 'whatsapp',
              ownerUserId: chatbot.id_user,
              chatbotId,
              senderKey: senderId,
              reason: rate.reason,
            });
          }
        }
        console.log(`[ChatbotDebounce] channel=whatsapp account=${channel.id} conversation=${conv.id} batch_size=${batch.messages.length} wait_ms=${batch.waitMs} reason=${batch.reason} result=rate_limited`);
        return;
      }

      // 6. Build prompt from history.
      const historyThroughMessageId = await chatbotChannelRepository.getLatestMessageId(conv.id);
      const result = await chatRouterService.routeChatbotMessage({
        chatbotId,
        message: prompt,
        conversationId: conv.id,
        throughMessageId: historyThroughMessageId,
        excludeMessageIds: batch.messages
          .map((item) => item.persistedMessageId)
          .filter((id) => id != null),
      });

      if (!result?.content) {
        console.log(`[ChatbotDebounce] channel=whatsapp account=${channel.id} conversation=${conv.id} batch_size=${batch.messages.length} wait_ms=${batch.waitMs} reason=${batch.reason} result=failed`);
        return;
      }

      const sent = await whatsappAdapter.sendReply({
        channelId: channel.id,
        externalId: senderId,
        message: result.content,
      });

      if (sent?.success === false) {
        console.log(`[ChatbotDebounce] channel=whatsapp account=${channel.id} conversation=${conv.id} batch_size=${batch.messages.length} wait_ms=${batch.waitMs} reason=${batch.reason} result=failed`);
        return;
      }

      await chatbotChannelRepository.addMessage(conv.id, {
        role: 'bot',
        content: result.content,
        message_type: 'text',
        metadata: unavailableMetadata(result),
      });

      console.log(`[ChatbotDebounce] channel=whatsapp account=${channel.id} conversation=${conv.id} batch_size=${batch.messages.length} wait_ms=${batch.waitMs} reason=${batch.reason} result=sent`);
    } catch (err) {
      console.error(`[ChatbotDebounce] Error processing WhatsApp batch for conv ${conv.id}:`, err.stack || err.message);
    }
  }
}

export default new ChatbotChannelWebhookController();

