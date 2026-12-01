import crypto from 'crypto';
import whatsappOAuthService, {
  signState,
  stashPendingOAuth,
  verifyState,
} from '../services/chatbot/whatsappOAuth.service.js';
import channelConnectionsRepository from '../repositories/ai/channelConnections.repository.js';
import facebookAdapter from '../services/chatbot/channelAdapters/facebook.adapter.js';
import { resolveWorkspaceOwnerId } from '../utils/workspaceContext.util.js';
import { assertChannelEntitled, isZaloOaEntitledForOwner } from '../services/campaign/channelEntitlement.service.js';

const FB_GRAPH_BASE = 'https://graph.facebook.com/v18.0';
const FB_OAUTH_BASE = 'https://www.facebook.com/v18.0/dialog/oauth';
const ZALO_OAUTH_URL = 'https://oauth.zaloapp.com/v4/authorize';

// Giá trị `flow` trong state đã ký — mỗi callback chỉ nhận state của đúng luồng mình.
const FACEBOOK_STATE_FLOW = 'facebook_oauth';
const ZALO_OA_STATE_FLOW = 'zalo_oa_oauth';

/**
 * Đọc state OAuth ĐÃ KÝ ở init (signState: HMAC + hạn 10 phút) và kiểm đúng luồng.
 * State sai chữ ký / hết hạn / khác luồng / thiếu khoá ký → null (callback trả lỗi invalid_state).
 * @param {unknown} state giá trị `state` nhà cung cấp gửi lại
 * @param {string} flow
 * @returns {object|null}
 */
function readSignedState(state, flow) {
  try {
    const payload = verifyState(String(state || ''));
    if (!payload || payload.flow !== flow) return null;
    return payload;
  } catch (err) {
    console.error('[OAuth] Không kiểm được state OAuth:', err.message);
    return null;
  }
}

class OAuthController {
  // ── Facebook OAuth ─────────────────────────────────────────────

  /**
   * Khởi tạo Facebook OAuth flow
   * GET /api/webhooks/oauth/facebook/init
   */
  async initFacebookOAuth(req, res) {
    try {
      const { user_id } = req.user; // From auth middleware
      const { chatbot_id, redirect_to } = req.query;

      // Hai luồng:
      //   - studio flow (cũ): chatbot_id bắt buộc, lưu page cho 1 chatbot cụ thể
      //   - settings flow (mới): lưu pages vào channel_connections per-user,
      //     chọn page sau ở DeployTab. Cho phép thiếu chatbot_id.
      const normalizedRedirect = redirect_to === 'settings' ? 'settings' : 'studio';
      if (normalizedRedirect === 'studio' && !chatbot_id) {
        return res.status(400).json({
          success: false,
          message: 'Thiếu chatbot_id cho luồng studio.',
        });
      }
      
      // State ký HMAC (signState) — callback chỉ tin user_id/chatbot_id sau khi kiểm chữ ký + hạn.
      const state = signState({
        flow: FACEBOOK_STATE_FLOW,
        user_id,
        chatbot_id,
        redirect_to: normalizedRedirect,
        nonce: crypto.randomBytes(8).toString('hex'),
      });

      const appId = process.env.FACEBOOK_APP_ID;
      // OAUTH_CALLBACK_URL is the base for /whatsapp and /zalo-oa callbacks.
      // Facebook uses its own callback path (see webhook.routes.js), so use
      // BACKEND_PUBLIC_URL to avoid double-prefixing /oauth/callback.
      const backendBase = (process.env.BACKEND_PUBLIC_URL || '').replace(/\/+$/, '');
      const redirectUri = `${backendBase}/api/webhooks/oauth/callback/facebook`;
      
      if (!appId) {
        return res.status(500).json({ 
          success: false, 
          message: 'Facebook App chưa được cấu hình. Vui lòng liên hệ quản trị viên.' 
        });
      }

      // Build Facebook OAuth URL
      // Note: pages_read_engagement & pages_messaging_subscriptions require Facebook App Review.
      // Keep them here but note they won't work until your app passes Facebook App Review.
      // For MVP testing, remove them from the scope string below.
      const scopes = 'pages_manage_metadata,pages_messaging';
      const facebookAuthUrl = `${FB_OAUTH_BASE}?client_id=${appId}&redirect_uri=${encodeURIComponent(redirectUri)}&state=${encodeURIComponent(state)}&scope=${scopes}`;

      return res.json({
        success: true,
        auth_url: facebookAuthUrl,
        state,
        message: 'Vui lòng mở link để ủy quyền Facebook Page',
      });
    } catch (err) {
      console.error('[OAuth] Facebook init error:', err);
      return res.status(500).json({ success: false, message: err.message });
    }
  }

  /**
   * Handle Facebook OAuth callback
   * GET /api/webhooks/oauth/callback/facebook
   */
  async handleFacebookCallback(req, res) {
    const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5174';
    try {
      const { code, state, error, error_reason } = req.query;

      // Handle user denied or error
      if (error) {
        console.log('[OAuth] Facebook user denied or error:', error, error_reason);
        return res.redirect(`${frontendUrl}/app/chatbot-studio?error=facebook_denied&reason=${encodeURIComponent(error_reason || error)}`);
      }

      if (!code) {
        return res.status(400).json({ success: false, message: 'Missing authorization code' });
      }

      // Chỉ tin user_id/chatbot_id trong state đã ký ở initFacebookOAuth.
      const stateData = readSignedState(state, FACEBOOK_STATE_FLOW);
      if (!stateData) {
        return res.redirect(`${frontendUrl}/app/chatbot-studio?error=invalid_state`);
      }

      const { chatbot_id, user_id, redirect_to } = stateData;

      // Hỗ trợ 2 luồng:
      //   redirect_to === 'studio'   — flow cũ, kết nối Fanpage cho 1 chatbot cụ thể
      //   redirect_to === 'settings' — flow mới, lưu pages vào channel_connections (per-user),
      //                                sau đó chọn page trong DeployTab
      const isStudioFlow = redirect_to === 'studio' && chatbot_id;
      const isSettingsFlow = redirect_to === 'settings' && user_id;
      if (!isStudioFlow && !isSettingsFlow) {
        return res.redirect(
          `${frontendUrl}/app/chatbot-studio?error=missing_chatbot&message=${encodeURIComponent('Hãy kết nối Facebook từ trang Chatbot hoặc Cài đặt kênh')}`
        );
      }

      // Exchange code for short-lived token
      const appId = process.env.FACEBOOK_APP_ID;
      const appSecret = process.env.FACEBOOK_APP_SECRET;
      // Phải GHÁP GIỐNG HỆT initFacebookOAuth, nếu không Meta trả `redirect_uri mismatch`
      // (xem dòng trên: Facebook tự ghép /api/webhooks/oauth/callback/facebook từ
      // BACKEND_PUBLIC_URL — KHÔNG dùng OAUTH_CALLBACK_URL, biến đó không tồn tại trong .env).
      const backendBase = (process.env.BACKEND_PUBLIC_URL || '').replace(/\/+$/, '');
      const redirectUri = `${backendBase}/api/webhooks/oauth/callback/facebook`;

      const tokenResponse = await fetch(
        `${FB_GRAPH_BASE}/oauth/access_token?client_id=${appId}&client_secret=${appSecret}&redirect_uri=${encodeURIComponent(redirectUri)}&code=${code}`
      );
      const tokenData = await tokenResponse.json();

      if (tokenData.error) {
        console.error('[OAuth] Token exchange error:', tokenData.error);
        return res.redirect(buildErrorRedirect(frontendUrl, { chatbot_id, redirect_to }, 'token_exchange_failed'));
      }

      const shortLivedToken = tokenData.access_token;

      const longLivedResponse = await fetch(
        `${FB_GRAPH_BASE}/oauth/access_token?grant_type=fb_exchange_token&client_id=${appId}&client_secret=${appSecret}&fb_exchange_token=${shortLivedToken}`
      );
      const longLivedData = await longLivedResponse.json();

      if (longLivedData.error) {
        console.error('[OAuth] Long-lived token exchange error:', longLivedData.error);
        return res.redirect(buildErrorRedirect(frontendUrl, { chatbot_id, redirect_to }, 'long_token_failed'));
      }

      const pageAccessToken = longLivedData.access_token;

      const pagesResponse = await fetch(
        `${FB_GRAPH_BASE}/me/accounts?access_token=${pageAccessToken}`
      );
      const pagesData = await pagesResponse.json();

      if (pagesData.error) {
        console.error('[OAuth] Get pages error:', pagesData.error);
        return res.redirect(buildErrorRedirect(frontendUrl, { chatbot_id, redirect_to }, 'get_pages_failed'));
      }

      if (!pagesData.data || pagesData.data.length === 0) {
        const meResponse = await fetch(
          `${FB_GRAPH_BASE}/me?access_token=${pageAccessToken}`
        );
        const meData = await meResponse.json();

        if (meData.id) {
          pagesData.data = [{
            id: meData.id,
            name: meData.name || 'Facebook Page',
            access_token: pageAccessToken,
          }];
        }
      }

      // Settings flow: lưu pages vào channel_connections (per-user) rồi redirect về ChannelSettings.
      // Studio flow: redirect về Studio để user chọn page (giữ nguyên behavior cũ).
      if (isSettingsFlow && pagesData.data && pagesData.data.length > 0) {
        // Resolve FB user id (for fb_user_id column, optional but useful).
        let fbUserId = null;
        try {
          const meResp = await fetch(`${FB_GRAPH_BASE}/me?access_token=${encodeURIComponent(pageAccessToken)}`);
          const meData = await meResp.json();
          fbUserId = meData.id || null;
        } catch {
          // Non-fatal — fb_user_id is informational only.
        }

        for (const page of pagesData.data) {
          try {
            await channelConnectionsRepository.upsertFacebookConnection(user_id, {
              pageId: page.id,
              pageName: page.name,
              pageAccessToken: page.access_token,
              fbUserId,
            });

            // Subscribe the page to receive webhook events — required for messages to arrive.
            // Non-fatal: logging is enough, the user can re-connect if subscription fails.
            await facebookAdapter.subscribePage(page.id, page.access_token);
          } catch (saveErr) {
            console.error('[OAuth] Failed to upsert FB page', page.id, saveErr.message);
          }
        }

        const pageCount = pagesData.data.length;
        return res.redirect(
          `${frontendUrl}/app/settings/channels#facebook?oauth=success&page_count=${pageCount}`
        );
      }

      if (pagesData.data && pagesData.data.length > 0) {
        // Subscribe all pages to receive webhook events.
        for (const page of pagesData.data) {
          await facebookAdapter.subscribePage(page.id, page.access_token).catch(
            (err) => console.warn(`[OAuth] subscribePage failed for page ${page.id}:`, err.message)
          );
        }

        const pagesJson = encodeURIComponent(JSON.stringify(pagesData.data));
        return res.redirect(`${frontendUrl}/studio/chatbot/${chatbot_id}?tab=deploy&deployTab=facebook&channel_oauth=facebook&chatbot_id=${chatbot_id}&facebook_pages=${pagesJson}&token=${encodeURIComponent(pageAccessToken)}`);
      }

      return res.redirect(buildErrorRedirect(frontendUrl, { chatbot_id, redirect_to }, 'no_pages'));
    } catch (err) {
      console.error('[OAuth] Facebook callback error:', err);
      return res.redirect(`${frontendUrl}/app/chatbot-studio?error=callback_error`);
    }
  }

  /**
   * Complete Facebook connection after page selection
   * POST /api/webhooks/oauth/facebook/complete
   * @deprecated Hệ thống webhook theo tài khoản đã khai tử. Studio là đường duy nhất.
   */
  async completeFacebookConnection(req, res) {
    return res.status(400).json({
      success: false,
      message: 'Hãy kết nối Facebook từ trang Chatbot của bạn',
    });
  }


  // ── Zalo OA OAuth ─────────────────────────────────────────────

  /**
   * Khởi tạo Zalo OA OAuth flow
   * GET /api/webhooks/oauth/zalo-oa/init
   */
  async initZaloOAuth(req, res) {
    try {
      const ownerId = resolveWorkspaceOwnerId(req.user);
      await assertChannelEntitled({ channel: 'zalo_oa', ownerUserId: ownerId, roleCode: req.user?.role });

      const { user_id } = req.user;
      const { chatbot_id, redirect_to } = req.query;
      
      const appId = process.env.ZALO_OA_APP_ID;
      const appSecret = process.env.ZALO_OA_APP_SECRET;
      
      if (!appId || !appSecret) {
        return res.status(500).json({ 
          success: false, 
          message: 'Zalo OA App chưa được cấu hình. Vui lòng liên hệ quản trị viên.' 
        });
      }

      // State ký HMAC (signState) — callback kiểm chữ ký + hạn trước khi tin chatbot_id.
      const state = signState({
        flow: ZALO_OA_STATE_FLOW,
        user_id,
        role: req.user?.role,
        chatbot_id,
        redirect_to,
        nonce: crypto.randomBytes(8).toString('hex'),
      });

      // Build Zalo OAuth URL
      const redirectUri = `${process.env.OAUTH_CALLBACK_URL}/zalo-oa`;
      const zaloAuthUrl = `${ZALO_OAUTH_URL}?app_id=${appId}&redirect_uri=${encodeURIComponent(redirectUri)}&state=${encodeURIComponent(state)}`;

      return res.json({
        success: true,
        auth_url: zaloAuthUrl,
        state,
        message: 'Vui lòng mở link để ủy quyền Zalo OA',
      });
    } catch (err) {
      console.error('[OAuth] Zalo init error:', err);
      const status = err.statusCode || err.status || 500;
      return res.status(status).json({ success: false, message: err.message, code: err.code });
    }
  }

  /**
   * Handle Zalo OA OAuth callback
   * GET /api/webhooks/oauth/callback/zalo-oa
   */
  async handleZaloCallback(req, res) {
    const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5174';
    try {
      const { code, state, error, error_description } = req.query;

      // Handle error
      if (error) {
        console.log('[OAuth] Zalo user denied or error:', error, error_description);
        return res.redirect(`${frontendUrl}/app/chatbot-studio?error=zalo_denied&reason=${encodeURIComponent(error_description || error)}`);
      }

      if (!code) {
        return res.status(400).json({ success: false, message: 'Missing authorization code' });
      }

      // Chỉ tin chatbot_id trong state đã ký ở initZaloOAuth.
      const stateData = readSignedState(state, ZALO_OA_STATE_FLOW);
      if (!stateData) {
        return res.redirect(`${frontendUrl}/app/chatbot-studio?error=invalid_state`);
      }

      const { chatbot_id, redirect_to, user_id, role } = stateData;

      if (user_id) {
        const entitled = await isZaloOaEntitledForOwner(user_id, role);
        if (!entitled) {
          return res.redirect(`${frontendUrl}/studio/chatbot/${chatbot_id}?tab=deploy&deployTab=zalo&error=yearly_plan_required`);
        }
      }

      // Khóa chặt: bắt buộc phải có chatbot_id (Studio là đường duy nhất)
      if (!chatbot_id || redirect_to !== 'studio') {
        return res.redirect(
          `${frontendUrl}/app/chatbot-studio?error=missing_chatbot&message=${encodeURIComponent('Hãy kết nối Zalo OA từ trang Chatbot của bạn')}`
        );
      }

      // Exchange code for access token
      const appId = process.env.ZALO_OA_APP_ID;
      const appSecret = process.env.ZALO_OA_APP_SECRET;
      const redirectUri = `${process.env.OAUTH_CALLBACK_URL}/zalo-oa`;

      const tokenResponse = await fetch('https://oauth.zaloapp.com/v4/access_token', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'Client-Id': appId,
          'Client-Secret': appSecret,
        },
        body: `code=${code}&app_id=${appId}&app_secret=${appSecret}&redirect_uri=${encodeURIComponent(redirectUri)}&grant_type=authorization_code`,
      });

      const tokenData = await tokenResponse.json();

      if (tokenData.error) {
        console.error('[OAuth] Zalo token exchange error:', tokenData.error);
        return res.redirect(`${frontendUrl}/studio/chatbot/${chatbot_id}?tab=deploy&deployTab=zalo&error=zalo_token_failed`);
      }

      const { access_token } = tokenData;

      // Get OA info
      let oaInfo = {};
      try {
        const profileResponse = await fetch('https://openapi.zalo.me/v2.0/oa/getoa', {
          headers: { access_token },
        });
        const profileJson = await profileResponse.json();
        oaInfo = profileJson?.data || profileJson || {};
      } catch (e) {
        console.warn('[OAuth] Zalo profile fetch error:', e.message);
      }

      return res.redirect(
        `${frontendUrl}/studio/chatbot/${chatbot_id}?tab=deploy&deployTab=zalo&channel_oauth=zalo&chatbot_id=${chatbot_id}&oa_name=${encodeURIComponent(oaInfo.name || 'Zalo OA')}&token=${encodeURIComponent(access_token)}`
      );
    } catch (err) {
      console.error('[OAuth] Zalo callback error:', err);
      return res.redirect(`${frontendUrl}/app/chatbot-studio?error=zalo_callback_error`);
    }
  }


  // ── WhatsApp Embedded Signup OAuth ─────────────────────────────

  /**
   * GET /api/webhooks/oauth/callback/whatsapp
   * Public endpoint — no JWT. State carries the userId via HMAC signature
   * (see whatsappOAuth.service.js signState/verifyState). Embedded Signup
   * typically delivers waba_id + phone_number_id directly in the query
   * string (popup → server → redirect). We stash them into the pending
   * store keyed by `state`, then redirect to the frontend ChannelSettings
   * tab where the user picks a chatbot + confirms the connection.
   */
  async handleWhatsAppCallback(req, res) {
    try {
      const {
        code,
        state,
        error,
        error_description,
        waba_id: wabaIdFromQuery,
        phone_number_id: phoneNumberIdFromQuery,
      } = req.query || {};

      const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5174';
      const settingsPath = '/app/settings/channels';

      if (error) {
        console.log('[OAuth] WhatsApp user denied or error:', error, error_description);
        return res.redirect(
          `${frontendUrl}/oauth-result.html?whatsapp_oauth=denied&reason=${encodeURIComponent(error_description || error)}`
        );
      }

      const statePayload = verifyState(String(state || ''));
      if (!statePayload || statePayload.flow !== 'whatsapp_embedded_signup') {
        return res.redirect(`${frontendUrl}/oauth-result.html?whatsapp_oauth=invalid_state`);
      }

      // Exchange code → token. We pass userId from the signed state so the
      // service can decrypt that user's Meta App Secret at runtime.
      let exchange = null;
      if (code) {
        try {
          exchange = await whatsappOAuthService.exchangeCodeForToken({
            code: String(code),
            redirectUri: whatsappOAuthService.getConfig().redirectUri,
            userId: statePayload.userId,
            appId: statePayload.appId,
            credentialId: statePayload.credentialId,
          });
        } catch (exchangeErr) {
          console.warn('[OAuth] WhatsApp code exchange failed:', exchangeErr.message);
        }
      }

      const accessToken = exchange?.accessToken || null;
      const wabaId = exchange?.wabaId || wabaIdFromQuery || null;
      let phoneNumbers = [];
      if (accessToken && wabaId) {
        phoneNumbers = await whatsappOAuthService.fetchPhoneNumbers(wabaId, accessToken);
      }

      // Fall back to query-derived single phone when Meta already gave us one
      // and the user only has the one WABA number.
      if (!phoneNumbers.length && phoneNumberIdFromQuery) {
        phoneNumbers = [{
          id: phoneNumberIdFromQuery,
          display_phone_number: '',
          verified_name: '',
          quality_rating: 'UNKNOWN',
        }];
      }

      // Subscribe WABA to webhook so messages actually arrive.
      if (accessToken && wabaId) {
        await whatsappOAuthService.subscribeWabaToWebhook(wabaId, accessToken, {
          userId: statePayload.userId,
          appId: statePayload.appId,
        });
      }

      // Stash under a fresh state key the SPA will return to us.
      const pendingState = state;
      stashPendingOAuth(pendingState, {
        userId: statePayload.userId,
        appId: statePayload.appId,
        wabaId,
        accessToken,
        phoneNumbers,
      });

      const params = new URLSearchParams({
        whatsapp_oauth: 'success',
        state: pendingState,
      });
      if (wabaId) params.set('waba_id', String(wabaId));
      return res.redirect(`${frontendUrl}/oauth-result.html?${params.toString()}`);
    } catch (err) {
      console.error('[OAuth] WhatsApp callback error:', err);
      const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5174';
      return res.redirect(`${frontendUrl}/oauth-result.html?whatsapp_oauth=callback_error`);
    }
  }
}

// pendingOAuthStore lives in whatsappOAuth.service.js and is shared between
// handleWhatsAppCallback (write) and whatsappSettings.controller.completeOAuth
// (read). See stashPendingOAuth / consumePendingOAuth in that module.

/**
 * Build the right error redirect target based on the OAuth flow.
 * - settings flow → ChannelSettings tab Facebook
 * - studio flow → /studio/chatbot/:id?tab=deploy&deployTab=facebook
 */
function buildErrorRedirect(frontendUrl, { chatbot_id, redirect_to }, code) {
  const encoded = encodeURIComponent(code);
  if (redirect_to === 'settings') {
    return `${frontendUrl}/app/settings/channels#facebook?oauth=error&reason=${encoded}`;
  }
  if (chatbot_id) {
    return `${frontendUrl}/studio/chatbot/${chatbot_id}?tab=deploy&deployTab=facebook&channel_oauth=facebook&chatbot_id=${chatbot_id}&error=${encoded}`;
  }
  return `${frontendUrl}/app/chatbot-studio?error=${encoded}`;
}

export default new OAuthController();
