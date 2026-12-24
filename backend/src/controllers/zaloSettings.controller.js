import db from '../config/database.js';
import zaloSettingRepository from '../repositories/zalo/zaloSetting.repository.js';
import fs from 'fs/promises';
import path from 'path';
import crypto from 'node:crypto';
import { API, LoginQRCallbackEventType, Zalo } from 'zca-js';
import { createContext, isContextSession } from '../../node_modules/zca-js/dist/context.js';
import { getServerInfo as rawGetServerInfo, login as rawCookieLogin } from '../../node_modules/zca-js/dist/apis/login.js';
import { loginQR as rawLoginQR } from '../../node_modules/zca-js/dist/apis/loginQR.js';
import { generateZaloUUID } from '../../node_modules/zca-js/dist/utils.js';
import { request as rawRequest } from '../../node_modules/zca-js/dist/utils.js';
import zaloAccountSessionService from '../services/zalo/zaloAccountSession.service.js';
import zaloFriendAutoAcceptService from '../services/zalo/zaloFriendAutoAccept.service.js';
import campaignZaloSenderService from '../services/campaign/campaignZaloSender.service.js';
import { isAdminRole, isSuperAdmin } from '../utils/roleScope.util.js';
import { enforceResourceLimitTx } from '../utils/userResourceLimit.util.js';
import { getZaloHttpPolyfillOption } from '../utils/zaloUndiciFetch.util.js';
import { ZALO_LISTENER_OPTIONS } from '../utils/zaloListenerOptions.util.js';
import { addPendingAccount, unmarkAccountRegistered } from '../services/zalo/zaloAccountRegistry.service.js';
import zaloPersonalInboxService from '../services/chatbot/zaloInbox.service.js';
import zaloPersonalAdapter from '../services/chatbot/channelAdapters/zaloPersonal.adapter.js';
import inboundReplyDebounceService from '../services/chatbot/inboundReplyDebounce.service.js';
import { isZaloSenderBlockedError, normalizePhoneForZaloCampaign } from '../utils/zaloPhoneCampaign.util.js';
import { classifyZaloSendError } from '../utils/zaloSendErrorClassifier.util.js';
import {
  describeZaloOutboundFailure,
  isZaloOutboundResultSuccessful,
  isZaloPartialDeliveryResult,
} from '../utils/zaloDispatchDelivery.util.js';
import auditService, { AUDIT_ACTIONS, AUDIT_ENTITY_TYPES } from '../services/audit.service.js';
import zaloOneWorkspaceService from '../services/zalo/zaloOneWorkspace.service.js';
import { ZALO_LIVE_ELSEWHERE_CODE } from '../utils/zaloOneWorkspace.util.js';
import { checkSendQuota, recordDirectSendUsage } from '../utils/userSendLimit.util.js';
import { getWorkspaceContext } from '../utils/workspaceContext.util.js';
import { ZALO_ACCOUNT_LOGGED_OUT_CODE, ZALO_STATUS_LOGGED_OUT } from '../utils/zaloAccountStatus.util.js';
import {
  assertZaloAccountAccess,
  getAccessibleZaloAccountIds,
  isAssignmentScopedContext,
  isZaloAccountNotAssignedError,
  OWNER_ONLY_CODE,
} from '../services/user/memberChannelAccess.service.js';
import {
  countAssignedEmployeesByZaloAccount,
  insertSelfLoginZaloAssignment,
} from '../repositories/user/memberChannelAccount.repository.js';
import { assertChannelEntitled } from '../services/campaign/channelEntitlement.service.js';
import zaloMessageRepository from '../repositories/campaign/zaloMessage.repository.js';
import { resolveSendSpeedFromRow, ZALO_SEND_SPEED_PRESETS } from '../utils/zaloSendSpeed.util.js';
import campaignZaloSenderRepository from '../repositories/campaign/campaignZaloSender.repository.js';
import { toZcaCookieShape } from '../utils/zaloSessionRestore.util.js';
import {
  reserveSendQuota,
  markSendQuotaSending,
  consumeSendQuota,
  releaseSendQuota,
  markSendQuotaUncertain,
} from '../services/quota/sendQuotaReservation.service.js';
import {
  buildPreviewReservationKey,
  computeRequestFingerprint,
  resolveRequestIdempotencyKey,
} from '../services/quota/sendQuotaKey.service.js';
import { getSharedZaloRateLimiter } from '../services/campaign/zaloOutboundRateLimiterSingleton.js';


class ZaloSettingsController {
  constructor() {
    this.loginSessions = new Map();
    this.loginSessionTtlMs = 10 * 60 * 1000;
    this.defaultZaloUserAgent =
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0';
    this.defaultZaloLanguage = 'vi';
  }

  /**
   * P12 — gói của chủ workspace không có kênh Zalo (trần tài khoản = 0) -> 403 CHANNEL_NOT_IN_PLAN.
   * Chạy TRƯỚC `assertPreviewSendQuota` (hàm đó thoát sớm ở chế độ enforce) và cho cả 3 đường gửi preview
   * (cá nhân, nhóm, kết bạn) mà Gửi nhanh dùng. `checkSendQuota` vẫn là chốt chính; đây là cổng thông điệp rõ ràng.
   */
  async assertZaloChannelEntitled(req) {
    const { workspaceOwnerId, contextType, roleCode } = getWorkspaceContext(req.user);
    await assertChannelEntitled({
      channel: 'zalo',
      ownerUserId: workspaceOwnerId,
      roleCode: contextType === 'self' ? roleCode : undefined,
    });
  }

  async assertPreviewSendQuota(req, recipientCount) {
    await this.assertZaloChannelEntitled(req);
    const mode = process.env.SEND_QUOTA_RESERVATION_MODE || 'off';
    if (mode === 'enforce' || mode === 'test_enforce') {
      return { allowed: true, mode };
    }
    const { actorUserId, workspaceOwnerId } = getWorkspaceContext(req.user);
    const quota = await checkSendQuota({
      userId: actorUserId,
      roleCode: req.user?.role,
      ownerContextId: workspaceOwnerId,
      channel: 'zalo',
      requiredCount: recipientCount,
    });
    if (!quota.allowed) {
      const error = new Error(quota.message || 'Đã vượt hạn mức gửi Zalo');
      error.statusCode = 403;
      error.code = 'SEND_QUOTA_EXCEEDED';
      throw error;
    }
    return quota;
  }

  async recordPreviewSendQuota(quota, actorUserId, source) {
    if (!quota?.billingUserId) return;
    await recordDirectSendUsage({
      billingUserId: quota.billingUserId,
      channel: 'zalo',
      amount: 1,
      actorUserId,
      source,
    });
  }

  /**
   * Nhận diện chuỗi base64 (không gồm prefix data URL).
   *
   * @param {string} value
   * @returns {boolean}
   */
  isLikelyBase64(value) {
    const normalized = String(value || '').trim();
    if (!normalized || normalized.length < 100) return false;
    return /^[A-Za-z0-9+/=\r\n]+$/.test(normalized);
  }

  /**
   * Tạo data URL từ base64 thô.
   *
   * @param {string} base64Value
   * @param {string} mimeType
   * @returns {string}
   */
  buildDataUrlFromBase64(base64Value, mimeType = 'image/png') {
    const rawBase64 = String(base64Value || '')
      .trim()
      .replace(/^data:[^;]+;base64,/i, '');
    return `data:${mimeType};base64,${rawBase64}`;
  }

  /**
   * Tìm chuỗi dữ liệu ảnh QR trong object lồng nhau.
   *
   * @param {unknown} input
   * @returns {string|null}
   */
  extractQrStringDeep(input) {
    const queue = [input];
    const visited = new Set();
    const candidateKeys = ['qrImage', 'qr', 'dataUrl', 'dataURL', 'image', 'base64', 'content'];

    while (queue.length > 0) {
      const current = queue.shift();
      if (!current) continue;

      if (typeof current === 'string') {
        const trimmed = current.trim();
        if (!trimmed) continue;
        if (trimmed.startsWith('data:image/')) return trimmed;
        if (this.isLikelyBase64(trimmed)) return trimmed;
        continue;
      }

      if (Buffer.isBuffer(current)) {
        return current.toString('base64');
      }

      if (typeof current !== 'object') continue;
      if (visited.has(current)) continue;
      visited.add(current);

      for (const key of candidateKeys) {
        const value = current?.[key];
        if (typeof value === 'string' && value.trim()) {
          const trimmed = value.trim();
          if (trimmed.startsWith('data:image/') || this.isLikelyBase64(trimmed)) {
            return trimmed;
          }
        }
      }

      for (const value of Object.values(current)) {
        if (value && (typeof value === 'object' || typeof value === 'string' || Buffer.isBuffer(value))) {
          queue.push(value);
        }
      }
    }

    return null;
  }

  buildMissingTableResponse(res) {
    return res.status(500).json({
      success: false,
      message:
        'Bảng zalo_settings chưa tồn tại. Vui lòng chạy file SQL backend/sql/20260228_create_zalo_settings.sql trước khi sử dụng.',
      code: 'ZALO_SETTINGS_TABLE_MISSING',
    });
  }

  /**
   * Chặn nhân viên đụng vào tài khoản Zalo chưa được giao: trả 403 `ZALO_ACCOUNT_NOT_ASSIGNED` và báo đã trả lời.
   * Chủ / super admin luôn qua. Gọi TRƯỚC mọi truy vấn theo `accountId` (không phân biệt tài khoản không tồn
   * tại với tài khoản chưa giao — cùng một 403, không lộ id nào có thật).
   *
   * @param {import('express').Response} res
   * @param {ReturnType<typeof getWorkspaceContext>} ctx
   * @param {number|string} accountId
   * @returns {Promise<boolean>} true = đã trả 403, handler phải dừng
   */
  async rejectIfAccountNotAssigned(res, ctx, accountId) {
    try {
      await assertZaloAccountAccess(ctx, accountId);
      return false;
    } catch (error) {
      if (!isZaloAccountNotAssignedError(error)) throw error;
      res.status(403).json({ success: false, message: error.message, code: error.code });
      return true;
    }
  }

  /**
   * Chặn khôi phục / thử lại phiên của tài khoản người dùng đã chủ động đăng xuất: 409 `ZALO_ACCOUNT_LOGGED_OUT`.
   * Đường duy nhất đưa nó về `connected` là quét QR đúng tài khoản Zalo đó (PLAN_DANG_XUAT_ZALO_AN_HOI_THOAI 11/10/2026).
   *
   * @param {import('express').Response} res
   * @param {{ status?: string }|null} accountRow dòng zalo_settings (cần cột `status`)
   * @returns {boolean} true = đã trả 409, handler phải dừng
   */
  rejectIfAccountLoggedOut(res, accountRow) {
    if (String(accountRow?.status || '').trim() !== ZALO_STATUS_LOGGED_OUT) return false;
    res.status(409).json({
      success: false,
      message: 'Tài khoản đã đăng xuất, hãy quét QR để kết nối lại',
      code: ZALO_ACCOUNT_LOGGED_OUT_CODE,
    });
    return true;
  }

  mapRow(item) {
    return {
      id: item.id,
      displayName: item.display_name,
      zaloUserId: item.zalo_user_id,
      zaloName: item.zalo_name || '',
      zaloPhone: item.zalo_phone || '',
      loginMethod: item.login_method,
      status: item.status,
      isActive: item.is_active,
      isDefault: item.is_default,
      isLocked: Boolean(item.is_locked),
      notes: item.notes || '',
      creatorName: item.creator_name || '',
      createdBy: item.creator_name ? { name: item.creator_name } : null,
      // Số nhân viên được giao tài khoản này — chỉ chủ / super admin thấy (getAccounts đặt null cho nhân viên).
      assignedEmployeeCount: item.assigned_employee_count == null ? null : Number(item.assigned_employee_count),
      updatedAt: item.updated_at,
      lastConnectedAt: item.last_connected_at,
      lastRestoreAttemptAt: item.last_restore_attempt_at || null,
      restoreFailCount: Number(item.restore_fail_count || 0),
      phoneLookupCooldownUntil: item.phone_lookup_cooldown_until
        ? new Date(item.phone_lookup_cooldown_until).toISOString()
        : null,
      userDailySendLimit: item.user_daily_send_limit ?? null,
      autoAcceptFriendRequests: Boolean(item.auto_accept_friend_requests),
      sendSpeed: resolveSendSpeedFromRow(
        item.zalo_personal_outbound_delay_min_ms,
        item.zalo_personal_outbound_delay_max_ms
      ),
      zaloPersonalOutboundDelayMinMs: item.zalo_personal_outbound_delay_min_ms ?? null,
      zaloPersonalOutboundDelayMaxMs: item.zalo_personal_outbound_delay_max_ms ?? null,
    };
  }

  /**
   * Chuyển cookie object/list thành chuỗi để lưu DB.
   *
   * @param {unknown} cookieSource
   * @returns {string}
   */
  serializeCookieSource(cookieSource) {
    if (!cookieSource) return '';
    try {
      if (typeof cookieSource === 'string') {
        return cookieSource.trim();
      }
      if (Array.isArray(cookieSource) || typeof cookieSource === 'object') {
        return JSON.stringify(cookieSource);
      }
    } catch (error) {
      console.error('Serialize cookie source error:', error);
    }
    return '';
  }

  /**
   * Parse cookie text từ DB về định dạng có thể dùng cho zca-js login.
   *
   * @param {string} cookieText
   * @returns {unknown}
   */
  deserializeCookieSource(cookieText) {
    const normalized = String(cookieText || '').trim();
    if (!normalized) return null;
    try {
      return JSON.parse(normalized);
    } catch {
      return normalized;
    }
  }

  /**
   * Tạo danh sách candidate cookie để thử khôi phục session.
   *
   * @param {string} cookieText
   * @returns {unknown[]}
   */
  buildCookieLoginCandidates(cookieText) {
    const normalized = String(cookieText || '').trim();
    const parsedCookie = this.deserializeCookieSource(normalized);
    const candidates = [];
    const seen = new Set();

    const registerCandidate = (value) => {
      if (!value) return;
      const key =
        typeof value === 'string'
          ? `str:${value}`
          : `obj:${this.serializeCookieSource(value)}`;
      if (!key || seen.has(key)) return;
      seen.add(key);
      candidates.push(value);
    };

    registerCandidate(parsedCookie);
    registerCandidate(normalized);

    if (parsedCookie && typeof parsedCookie === 'object' && !Array.isArray(parsedCookie)) {
      registerCandidate(parsedCookie.cookie);
      registerCandidate(parsedCookie.cookies);
      if (Array.isArray(parsedCookie.cookies)) {
        registerCandidate(this.serializeCookieSource(parsedCookie.cookies));
      }
    }

    if (Array.isArray(parsedCookie)) {
      registerCandidate(this.serializeCookieSource(parsedCookie));
    }

    return candidates;
  }

  /**
   * Tạo imei tương thích format zca-js từ userAgent.
   *
   * @param {string} userAgent
   * @returns {string}
   */
  buildImeiFromUserAgent(userAgent) {
    const normalizedUserAgent = String(userAgent || '').trim() || this.defaultZaloUserAgent;
    return `${crypto.randomUUID()}-${crypto.createHash('md5').update(normalizedUserAgent).digest('hex')}`;
  }

  /**
   * Chuẩn hóa nhiều kiểu payload cookie về format credentials của zca-js.
   *
   * @param {unknown} source
   * @returns {{ imei: string; userAgent: string; language: string; cookie: unknown } | null}
   */
  normalizeLoginCredentials(source) {
    if (!source) return null;

    const safeObject = source && typeof source === 'object' ? source : null;
    const userAgent = String(
      safeObject?.userAgent || safeObject?.user_agent || safeObject?.ua || ''
    ).trim() || this.defaultZaloUserAgent;
    const language = String(safeObject?.language || '').trim() || this.defaultZaloLanguage;
    const rawCookie = safeObject
      ? (safeObject.cookie || safeObject.cookies || null)
      : source;
    const cookie = toZcaCookieShape(rawCookie);
    if (!cookie) return null;

    const imei = String(safeObject?.imei || '').trim() || this.buildImeiFromUserAgent(userAgent);
    return {
      imei,
      userAgent,
      language,
      cookie,
    };
  }

  /**
   * Tạo danh sách credentials candidates để thử khôi phục session.
   *
   * @param {string} cookieText
   * @returns {Array<{ imei: string; userAgent: string; language: string; cookie: unknown }>}
   */
  buildLoginCredentialCandidates(cookieText) {
    const cookieCandidates = this.buildCookieLoginCandidates(cookieText);
    const parsedCookie = this.deserializeCookieSource(cookieText);
    const candidates = [];
    const seen = new Set();

    const registerCandidate = (value) => {
      const normalized = this.normalizeLoginCredentials(value);
      if (!normalized) return;
      const dedupeKey = JSON.stringify({
        imei: normalized.imei,
        userAgent: normalized.userAgent,
        language: normalized.language,
        cookie: this.serializeCookieSource(normalized.cookie),
      });
      if (!dedupeKey || seen.has(dedupeKey)) return;
      seen.add(dedupeKey);
      candidates.push(normalized);
    };

    cookieCandidates.forEach((candidate) => registerCandidate(candidate));
    registerCandidate(parsedCookie);
    registerCandidate({
      ...((parsedCookie && typeof parsedCookie === 'object' && !Array.isArray(parsedCookie)) ? parsedCookie : {}),
      cookie: parsedCookie?.cookie || parsedCookie?.cookies,
    });

    return candidates;
  }

  /**
   * Thử đăng nhập lại Zalo từ cookie_text đã lưu.
   *
   * @param {string} cookieText
   * @returns {Promise<{ api: any; credentials: { imei: string; userAgent: string; language: string; cookie: unknown } }>}
   */
  async restoreApiFromCookieText(cookieText) {
    const credentialCandidates = this.buildLoginCredentialCandidates(cookieText);
    if (!credentialCandidates.length) {
      throw new Error('COOKIE_TEXT_EMPTY');
    }

    let lastError = null;
    for (const credentials of credentialCandidates) {
      const zalo = new Zalo({
        ...ZALO_LISTENER_OPTIONS,
        logging: false,
        ...getZaloHttpPolyfillOption(),
      });

      try {
        if (!zalo?.login || typeof zalo.login !== 'function') {
          throw new Error('UNSUPPORTED_ZALO_LOGIN_METHOD');
        }
        const api = await zalo.login(credentials);
        if (api) return { api, credentials };
      } catch (error) {
        lastError = error;
      }
    }

    throw lastError || new Error('RESTORE_SESSION_FAILED');
  }

  /**
   * Cập nhật account về trạng thái connected sau khi khôi phục cookie thành công.
   *
   * @param {{ userId: number; accountId: number; accountIdentity: { displayName?: string; zaloUserId?: string; zaloName?: string; zaloPhone?: string; cookieText?: string }; fallbackDisplayName: string; fallbackCookieText: string }} input
   * @returns {Promise<Record<string, any> | null>}
   */
  async markAccountConnectedAfterRestore(input) {
    const userId = Number.parseInt(input?.userId, 10);
    const accountId = Number.parseInt(input?.accountId, 10);
    if (!Number.isFinite(userId) || !Number.isFinite(accountId)) return null;

    const displayName = String(input?.accountIdentity?.displayName || '').trim() || String(input?.fallbackDisplayName || '').trim() || 'Tài khoản Zalo';
    const zaloUserId = String(input?.accountIdentity?.zaloUserId || '').trim();
    const zaloName = String(input?.accountIdentity?.zaloName || '').trim();
    const zaloPhone = String(input?.accountIdentity?.zaloPhone || '').trim();
    const cookieText = String(input?.accountIdentity?.cookieText || '').trim() || String(input?.fallbackCookieText || '').trim();
    const now = new Date();
    const revealOwner = input?.revealOwner === true;

    // Cửa 3: restore cookie → connected (+ backfill zalo_user_id nếu thiếu)
    await zaloOneWorkspaceService.assertZaloNotLiveElsewhere(userId, zaloUserId, { revealOwner });

    const row = await zaloOneWorkspaceService.withUniqueMapped(
      () => zaloSettingRepository.updateAccountAfterCookieLogin(
        userId, accountId, { displayName, zaloUserId, zaloName, zaloPhone, cookieText }, now
      ),
      { revealOwner }
    );
    return row ? this.mapRow(row) : null;
  }

  /**
   * Best-effort lấy thông tin account sau khi login QR thành công.
   *
   * @param {any} api
   * @param {{ qrScannedName?: string; loginInfoCookie?: unknown; imei?: string; userAgent?: string; language?: string }} loginMeta
   * @returns {Promise<{ zaloUserId: string; displayName: string; zaloName: string; zaloPhone: string; cookieText: string }>}
   */
  async extractAccountIdentityFromApi(api, loginMeta = {}) {
    const safeApi = api && typeof api === 'object' ? api : {};
    let profile = null;
    let userInfoProfile = null;
    let ownId = '';
    // Chỉ build cookieText từ loginMeta.loginInfoCookie khi có cookie thật (luồng QR login).
    // Nếu không có (vd. luồng restore từ cookie cũ), để trống để rơi xuống nhánh
    // safeApi.getCookie() bên dưới lấy cookie MỚI từ session vừa khôi phục — tránh lưu
    // chuỗi placeholder '{"imei":"","userAgent":"","language":"vi","cookie":null}' đè lên
    // cookie_text hợp lệ trong DB (khiến lần restore tiếp theo luôn thất bại).
    let cookieText = loginMeta?.loginInfoCookie
      ? this.serializeCookieSource({
        imei: String(loginMeta?.imei || '').trim(),
        userAgent: String(loginMeta?.userAgent || '').trim(),
        language: String(loginMeta?.language || '').trim() || this.defaultZaloLanguage,
        cookie: loginMeta.loginInfoCookie,
      })
      : '';

    if (safeApi?.fetchAccountInfo && typeof safeApi.fetchAccountInfo === 'function') {
      try {
        profile = await safeApi.fetchAccountInfo();
      } catch (error) {
        console.error('fetchAccountInfo failed:', error?.message || error);
      }
    }

    if (safeApi?.getOwnId && typeof safeApi.getOwnId === 'function') {
      try {
        ownId = String(safeApi.getOwnId() || '').trim();
      } catch (error) {
        console.error('getOwnId failed:', error?.message || error);
      }
    }

    if (ownId && safeApi?.getUserInfo && typeof safeApi.getUserInfo === 'function') {
      try {
        const userInfoResponse = await safeApi.getUserInfo(ownId);
        const changedProfiles = userInfoResponse?.changed_profiles || {};
        const userInfoKey = `${ownId}_0`;
        userInfoProfile = changedProfiles[userInfoKey] || changedProfiles[ownId] || null;
      } catch (error) {
        console.error('getUserInfo failed:', error?.message || error);
      }
    }

    if (!cookieText && safeApi?.getCookie && typeof safeApi.getCookie === 'function') {
      try {
        const cookieJar = safeApi.getCookie();
        if (cookieJar?.serializeSync && typeof cookieJar.serializeSync === 'function') {
          cookieText = this.serializeCookieSource({
            imei: String(loginMeta?.imei || '').trim(),
            userAgent: String(loginMeta?.userAgent || '').trim() || this.defaultZaloUserAgent,
            language: String(loginMeta?.language || '').trim() || this.defaultZaloLanguage,
            cookie: cookieJar.serializeSync()?.cookies || [],
          });
        } else if (cookieJar?.toJSON && typeof cookieJar.toJSON === 'function') {
          cookieText = this.serializeCookieSource({
            imei: String(loginMeta?.imei || '').trim(),
            userAgent: String(loginMeta?.userAgent || '').trim() || this.defaultZaloUserAgent,
            language: String(loginMeta?.language || '').trim() || this.defaultZaloLanguage,
            cookie: cookieJar.toJSON(),
          });
        }
      } catch (error) {
        console.error('getCookie failed:', error?.message || error);
      }
    }

    const safeProfile = profile && typeof profile === 'object' ? profile : {};
    const safeUserInfo = userInfoProfile && typeof userInfoProfile === 'object' ? userInfoProfile : {};
    const zaloUserId = String(safeProfile.userId || safeUserInfo.userId || safeUserInfo.uid || ownId || '').trim();
    const zaloName = String(
      safeProfile.zaloName || safeUserInfo.zalo_name || safeUserInfo.zaloName || safeProfile.displayName || safeUserInfo.display_name || safeUserInfo.displayName || loginMeta?.qrScannedName || ''
    ).trim();
    const displayName = String(
      safeProfile.displayName ||
        safeUserInfo.display_name ||
        safeUserInfo.displayName ||
        safeProfile.zaloName ||
        safeUserInfo.zalo_name ||
        loginMeta?.qrScannedName ||
        (zaloUserId ? `Zalo ${zaloUserId}` : 'Tài khoản Zalo')
    ).trim();
    const zaloPhone = String(
      safeProfile.phoneNumber ||
        safeUserInfo.phoneNumber ||
        safeUserInfo.phone_number ||
        safeUserInfo.mobile ||
        safeUserInfo.phone ||
        ''
    ).trim();

    return {
      zaloUserId,
      displayName: displayName || 'Tài khoản Zalo',
      zaloName,
      zaloPhone,
      cookieText,
    };
  }

  /**
   * Upsert tài khoản khi đăng nhập QR thành công.
   *
   * - Nếu đã có tài khoản cùng user + zalo_user_id thì cập nhật trạng thái kết nối.
   * - Nếu chưa có thì tạo mới bằng phương thức `qr`.
   *
   * Người quét là NHÂN VIÊN (`options.employeeActorUserId`, PLAN_GIAO_TAI_KHOAN_ZALO_CHO_NHAN_VIEN PR-G1):
   * - KHÔNG khớp theo tên hiển thị (tên mặc định "Tài khoản Zalo" sẽ khiến nhân viên ghi đè hàng của chủ), chỉ
   *   khớp theo `zalo_user_id`;
   * - quét lại tài khoản ĐÃ CÓ thì không tự cấp quyền;
   * - tạo hàng MỚI thì tự được giao (`self_login`), cùng giao dịch với việc chèn hàng.
   *
   * @param {number} userId
   * @param {{ zaloUserId: string; displayName: string; zaloName: string; zaloPhone: string; cookieText: string }} accountIdentity
   * @param {string} [roleCode]
   * @param {{ employeeActorUserId?: number|null }} [options]
   * @returns {Promise<Record<string, any>>}
   */
  async upsertQrLoggedInAccount(userId, accountIdentity, roleCode = 'employee', options = {}) {
    const employeeActorUserId = Number.parseInt(options?.employeeActorUserId, 10) || null;
    const now = new Date();
    const zaloUserId = String(accountIdentity?.zaloUserId || '').trim();
    const displayName = String(accountIdentity?.displayName || '').trim() || 'Tài khoản Zalo';
    const zaloName = String(accountIdentity?.zaloName || '').trim();
    const zaloPhone = String(accountIdentity?.zaloPhone || '').trim();
    const cookieText = String(accountIdentity?.cookieText || '').trim();
    const revealOwner = isSuperAdmin(roleCode);

    if (zaloUserId) {
      const existedById = await zaloSettingRepository.findByZaloUserId(userId, zaloUserId);

      if (existedById) {
        // Vẫn assert: nếu workspace khác đang giữ live thì không cho "cướp" bằng quét lại.
        // Cùng workspace / không ai giữ → assert pass (thao tác thường xuyên khi hết phiên).
        await zaloOneWorkspaceService.assertZaloNotLiveElsewhere(userId, zaloUserId, { revealOwner });
        const updated = await zaloOneWorkspaceService.withUniqueMapped(
          () => zaloSettingRepository.updateQrConnectedById(
            existedById.id, { displayName, zaloName, zaloPhone, cookieText }, now
          ),
          { revealOwner }
        );
        return this.mapRow(updated);
      }
    }

    // Cửa 2 + 4: gán zalo_user_id mới / tạo dòng → phải chặn nếu đang sống ở workspace khác
    await zaloOneWorkspaceService.assertZaloNotLiveElsewhere(userId, zaloUserId, { revealOwner });

    const existedByName = employeeActorUserId
      ? null
      : await zaloSettingRepository.findByDisplayName(userId, displayName);

    if (existedByName) {
      const updated = await zaloOneWorkspaceService.withUniqueMapped(
        () => zaloSettingRepository.updateQrConnectedByDisplayNameId(
          existedByName.id, { zaloUserId, zaloName, zaloPhone, cookieText, displayName }, now
        ),
        { revealOwner }
      );
      return this.mapRow(updated);
    }

    const existingCount = await zaloSettingRepository.countByUserId(userId);

    const client = await db.getClient();
    try {
      await client.query('BEGIN');
      await enforceResourceLimitTx(client, { userId, roleCode, resourceKey: 'zaloAccounts' });
      const isDefault = existingCount === 0;
      const inserted = await zaloOneWorkspaceService.withUniqueMapped(
        () => zaloSettingRepository.insertAccount(
          userId, { displayName, zaloUserId, zaloName, zaloPhone, cookieText }, isDefault, now, client
        ),
        { revealOwner }
      );
      if (employeeActorUserId && inserted?.id) {
        await insertSelfLoginZaloAssignment(
          { ownerId: userId, employeeId: employeeActorUserId, accountId: inserted.id },
          client
        );
      }
      await client.query('COMMIT');
      return this.mapRow(inserted);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Hoàn tất luồng đăng nhập QR sau khi đã có API hợp lệ.
   *
   * Luồng hoạt động:
   * 1. Cập nhật session QR sang trạng thái connected để frontend dừng polling.
   * 2. Trích xuất identity tài khoản từ API + metadata quét QR.
   * 3. Upsert tài khoản vào DB và đăng ký API vào session service.
   *
   * @param {{ sessionKey: string; userId: number; api: any; loginMeta: { qrScannedName?: string; loginInfoCookie?: unknown; imei?: string; userAgent?: string; language?: string } }} input
   * @returns {Promise<void>}
   */
  async finalizeQrLoginSuccess(input) {
    const sessionKey = String(input?.sessionKey || '').trim();
    const userId = Number.parseInt(input?.userId, 10);
    const api = input?.api;
    const loginMeta = input?.loginMeta || {};
    if (!sessionKey || !Number.isFinite(userId) || !api) return;

    // Upsert trước — nếu số Zalo đang sống ở workspace khác thì ném 409,
    // không đánh dấu session connected giả.
    const accountIdentity = await this.extractAccountIdentityFromApi(api, loginMeta);
    const account = await this.upsertQrLoggedInAccount(userId, accountIdentity, input?.roleCode, {
      employeeActorUserId: input?.scopedToAssignments ? Number.parseInt(input?.actorUserId, 10) || null : null,
    });

    this.patchLoginSession(sessionKey, {
      status: 'connected',
      message: 'Đăng nhập Zalo thành công.',
      api,
      account,
    });
    zaloAccountSessionService.setAccountApi(account?.id, api);
    zaloAccountSessionService.startAccountListenerSafely({
      accountId: account?.id,
      api,
      context: 'loginQr',
    });

    if (account?.id) {
      await auditService.log({
        userId: Number.parseInt(input?.actorUserId, 10) || userId,
        ownerId: userId,
        category: 'workspace',
        action: AUDIT_ACTIONS.ZALO_ACCOUNT_CONNECTED,
        entityType: AUDIT_ENTITY_TYPES.ZALO_SETTING,
        entityId: account.id,
        details: {
          channel: 'zalo_personal',
          displayName: account.display_name || accountIdentity?.displayName || null,
        },
      });
      addPendingAccount(account.id);
      zaloPersonalInboxService.invalidateAccountCache();
      // Trigger immediate refresh of listeners
      setTimeout(() => {
        zaloPersonalInboxService.refreshListeners(true).catch(err => {
          console.warn('[ZaloSettings] Failed to refresh inbox listeners:', err.message);
        });
      }, 100);
    }
  }

  /**
   * Trích xuất login info từ payload callback QR theo nhiều định dạng.
   *
   * Luồng hoạt động:
   * 1. Thu gom nhiều candidate có thể chứa cookie/session.
   * 2. Chọn candidate đầu tiên có dữ liệu hợp lệ để dùng cho login fallback.
   * 3. Chuẩn hóa imei/userAgent/language về định dạng thống nhất.
   *
   * @param {unknown} eventData
   * @returns {{ cookie: unknown; imei: string; userAgent: string; language: string }}
   */
  extractQrLoginInfo(eventData) {
    const source = eventData && typeof eventData === 'object' ? eventData : {};
    const toNonEmptyString = (value) => String(value || '').trim();
    const isMeaningfulCookie = (value) => {
      if (!value) return false;
      if (typeof value === 'string') return Boolean(value.trim());
      if (Array.isArray(value)) return value.length > 0;
      if (typeof value === 'object') return Object.keys(value).length > 0;
      return false;
    };

    const nestedLoginInfo = source?.loginInfo && typeof source.loginInfo === 'object' ? source.loginInfo : null;
    const nestedSession = source?.session && typeof source.session === 'object' ? source.session : null;
    const cookieCandidates = [
      source?.cookie,
      source?.cookies,
      source?.cookieJar,
      source?.jar,
      source?.loginInfoCookie,
      nestedLoginInfo?.cookie,
      nestedLoginInfo?.cookies,
      nestedSession?.cookie,
      nestedSession?.cookies,
    ];

    const cookie = cookieCandidates.find((candidate) => isMeaningfulCookie(candidate)) || null;
    return {
      cookie,
      imei:
        toNonEmptyString(source?.imei) ||
        toNonEmptyString(source?.z_uuid) ||
        toNonEmptyString(nestedLoginInfo?.imei) ||
        '',
      userAgent:
        toNonEmptyString(source?.userAgent) ||
        toNonEmptyString(source?.user_agent) ||
        toNonEmptyString(source?.ua) ||
        toNonEmptyString(nestedLoginInfo?.userAgent) ||
        '',
      language:
        toNonEmptyString(source?.language) ||
        toNonEmptyString(source?.lang) ||
        toNonEmptyString(nestedLoginInfo?.language) ||
        this.defaultZaloLanguage,
    };
  }

  /**
   * Tạo credentials từ metadata callback của login QR để thử login fallback.
   *
   * Luồng hoạt động:
   * 1. Chuẩn hóa cookie/imei/userAgent/language từ metadata callback.
   * 2. Trả về credentials hợp lệ cho `zalo.login(...)`.
   * 3. Nếu thiếu cookie thì trả về null để bỏ qua fallback.
   *
   * @param {{ loginInfoCookie?: unknown; imei?: string; userAgent?: string; language?: string }} loginMeta
   * @returns {{ imei: string; userAgent: string; language: string; cookie: unknown } | null}
   */
  buildLoginCredentialsFromQrMeta(loginMeta = {}) {
    const candidates = [];
    const registerCandidate = (candidate) => {
      const normalized = this.normalizeLoginCredentials(candidate);
      if (normalized) {
        candidates.push(normalized);
      }
    };

    registerCandidate({
      imei: loginMeta?.imei,
      userAgent: loginMeta?.userAgent,
      language: loginMeta?.language,
      cookie: loginMeta?.loginInfoCookie,
    });
    registerCandidate(loginMeta?.loginInfoRaw);
    registerCandidate({
      ...(loginMeta?.loginInfoRaw && typeof loginMeta.loginInfoRaw === 'object' ? loginMeta.loginInfoRaw : {}),
      imei: loginMeta?.imei,
      userAgent: loginMeta?.userAgent,
      language: loginMeta?.language,
      cookie: loginMeta?.loginInfoCookie || loginMeta?.loginInfoRaw?.cookie || loginMeta?.loginInfoRaw?.cookies,
    });

    return candidates[0] || null;
  }

  /**
   * Chuẩn hóa lỗi thành object gọn để log chẩn đoán dễ đọc.
   *
   * Luồng hoạt động:
   * 1. Trích xuất name/message/code/status/cause từ error.
   * 2. Cắt ngắn stack để tránh log quá dài.
   * 3. Trả về object an toàn, không chứa dữ liệu nhạy cảm.
   *
   * @param {unknown} error
   * @returns {{ name: string; message: string; code: string; status: number|null; stack: string; cause: string }}
   */
  formatErrorForLog(error) {
    const safeError = error && typeof error === 'object' ? error : null;
    const stackText = String(safeError?.stack || '').split('\n').slice(0, 4).join(' | ');
    const causeMessage =
      typeof safeError?.cause === 'string'
        ? safeError.cause
        : safeError?.cause?.message
          ? String(safeError.cause.message)
          : '';

    return {
      name: String(safeError?.name || 'Error'),
      message: String(safeError?.message || error || 'Unknown error'),
      code: String(safeError?.code || ''),
      status: Number.isFinite(Number(safeError?.status)) ? Number(safeError.status) : null,
      stack: stackText,
      cause: causeMessage,
    };
  }

  /**
   * Đếm số cookie để log nhanh trạng thái dữ liệu login.
   *
   * @param {unknown} cookieSource
   * @returns {number}
   */
  getCookieCount(cookieSource) {
    if (!cookieSource) return 0;
    if (Array.isArray(cookieSource)) return cookieSource.length;
    if (typeof cookieSource === 'string') return cookieSource.trim() ? 1 : 0;
    if (typeof cookieSource === 'object' && Array.isArray(cookieSource.cookies)) return cookieSource.cookies.length;
    if (typeof cookieSource === 'object') return Object.keys(cookieSource).length > 0 ? 1 : 0;
    return 0;
  }

  /**
   * Tóm tắt shape payload để debug nhanh khi response đổi format.
   *
   * @param {unknown} payload
   * @returns {{ type: string; keys: string[]; hasDataObject: boolean; hasErrorCode: boolean }}
   */
  summarizePayloadShape(payload) {
    const safePayload = payload && typeof payload === 'object' ? payload : null;
    const keys = safePayload ? Object.keys(safePayload).slice(0, 12) : [];
    const dataValue = safePayload?.data;
    const dataPreview =
      typeof dataValue === 'string'
        ? dataValue.slice(0, 180)
        : (dataValue && typeof dataValue === 'object' ? JSON.stringify(Object.keys(dataValue).slice(0, 10)) : '');
    return {
      type: Array.isArray(payload) ? 'array' : typeof payload,
      keys,
      hasDataObject: Boolean(safePayload?.data && typeof safePayload.data === 'object'),
      hasErrorCode: Boolean(safePayload && Object.prototype.hasOwnProperty.call(safePayload, 'error_code')),
      errorCode: safePayload?.error_code ?? null,
      errorMessage: String(safePayload?.error_message || ''),
      dataPreview,
    };
  }

  /**
   * Nhận diện lỗi session QR đã hết hiệu lực từ payload hoặc error.
   *
   * @param {unknown} input
   * @returns {boolean}
   */
  isQrSessionTimeoutIssue(input) {
    const safeObject = input && typeof input === 'object' ? input : null;
    const errorCode = Number(safeObject?.error_code);
    const errorMessage = String(safeObject?.error_message || safeObject?.message || input || '').toLowerCase();
    return (
      errorCode === 102 ||
      errorMessage.includes('session key was improperly submitted') ||
      errorMessage.includes('has reached its timeout') ||
      errorMessage.includes('cannot get session, login failed')
    );
  }

  /**
   * Chuẩn hóa lỗi đăng nhập QR để đồng bộ nhánh timeout session.
   *
   * Luồng hoạt động:
   * 1. Nhận diện lỗi timeout từ payload hoặc object error.
   * 2. Nếu là timeout, luôn quy về `QR_SESSION_TIMEOUT`.
   * 3. Trả lại lỗi gốc cho các trường hợp khác.
   *
   * @param {unknown} error
   * @returns {Error}
   */
  normalizeQrLoginError(error) {
    if (this.isQrSessionTimeoutIssue(error)) {
      const timeoutError = new Error('QR_SESSION_TIMEOUT');
      timeoutError.cause = error;
      return timeoutError;
    }
    if (error instanceof Error) {
      return error;
    }
    return new Error(String(error || 'ZALO_QR_UNKNOWN_ERROR'));
  }

  /**
   * Trích xuất loginInfo từ nhiều dạng payload khác nhau.
   *
   * @param {unknown} loginPayload
   * @returns {Record<string, any> | null}
   */
  extractLoginInfoPayload(loginPayload) {
    const payload = loginPayload && typeof loginPayload === 'object' ? loginPayload : null;
    if (!payload) return null;
    const candidates = [
      payload?.data,
      payload?.loginInfo,
      payload?.login_info,
      payload?.info,
      payload,
    ];
    for (const candidate of candidates) {
      if (!candidate || typeof candidate !== 'object') continue;
      if (candidate?.uid && candidate?.zpw_enk && candidate?.zpw_ws && candidate?.zpw_service_map_v3) {
        return candidate;
      }
    }
    return null;
  }

  /**
   * Chờ session QR ổn định sau khi quét thành công nhưng login tức thời bị fail.
   *
   * Luồng hoạt động:
   * 1. Poll checksession + userinfo tối đa vài lần.
   * 2. Nếu userinfo.logged=true thì dừng sớm để thử login lại.
   * 3. Ghi log chi tiết từng vòng để theo dõi trạng thái đồng bộ session.
   *
   * @param {any} rawCtx
   * @param {{ traceId: string; attempts?: number; waitMs?: number }} options
   * @returns {Promise<boolean>}
   */
  async waitForQrSessionReady(rawCtx, options = {}) {
    const traceId = String(options?.traceId || 'no-trace');
    const attempts = Number.isFinite(Number(options?.attempts)) ? Number(options.attempts) : 4;
    const waitMs = Number.isFinite(Number(options?.waitMs)) ? Number(options.waitMs) : 1200;
    const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

    for (let index = 0; index < attempts; index += 1) {
      try {
        await rawRequest(rawCtx, 'https://id.zalo.me/account/checksession?continue=https%3A%2F%2Fchat.zalo.me%2Findex.html', {
          method: 'GET',
          redirect: 'manual',
        });
        const userInfoResponse = await rawRequest(rawCtx, 'https://jr.chat.zalo.me/jr/userinfo', {
          method: 'GET',
        });
        const userInfoData = await userInfoResponse.json();
        const isLogged = Boolean(userInfoData?.data?.logged);
        console.info('[ZALO_QR_SESSION_POLL]', {
          traceId,
          attempt: index + 1,
          isLogged,
          hasInfo: Boolean(userInfoData?.data?.info),
        });
        if (isLogged) {
          return true;
        }
      } catch (error) {
        console.error('[ZALO_QR_SESSION_POLL_FAIL]', {
          traceId,
          attempt: index + 1,
          error: this.formatErrorForLog(error),
        });
      }
      await delay(waitMs);
    }
    return false;
  }

  /**
   * Gọi login low-level có retry để giảm fail giả do session QR đồng bộ chậm.
   *
   * Luồng hoạt động:
   * 1. Thử `rawCookieLogin` + `rawGetServerInfo` với context hiện tại.
   * 2. Nếu dính `QR_SESSION_TIMEOUT`, chờ/poll session rồi retry thêm vài lần.
   * 3. Trả về payload thành công hoặc ném lỗi cuối cùng khi hết số lần thử.
   *
   * @param {any} ctx
   * @param {{ traceId: string; stepLabel: string; strategyName: string; enableEncryptParam: boolean; maxAttempts?: number; retryWaitMs?: number }} options
   * @returns {Promise<{ loginPayload: unknown; serverPayload: unknown }>}
   */
  async performLowLevelLoginWithRetry(ctx, options) {
    const traceId = String(options?.traceId || 'no-trace');
    const stepLabel = String(options?.stepLabel || 'low-level-login');
    const strategyName = String(options?.strategyName || 'unknown-strategy');
    const enableEncryptParam = options?.enableEncryptParam !== false;
    const maxAttempts = Number.isFinite(Number(options?.maxAttempts))
      ? Math.max(1, Number(options.maxAttempts))
      : 4;
    const retryWaitMs = Number.isFinite(Number(options?.retryWaitMs))
      ? Math.max(300, Number(options.retryWaitMs))
      : 1800;
    const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

    let lastError = null;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      let loginPayload = null;
      let serverPayload = null;
      try {
        loginPayload = await rawCookieLogin(ctx, enableEncryptParam);
        serverPayload = await rawGetServerInfo(ctx, enableEncryptParam);
        return { loginPayload, serverPayload };
      } catch (error) {
        const normalizedError = this.normalizeQrLoginError(error);
        lastError = normalizedError;
        console.error('[ZALO_QR_LOW_LEVEL_ATTEMPT_FAIL]', {
          traceId,
          stepLabel,
          strategy: strategyName,
          attempt,
          maxAttempts,
          loginPayloadShape: this.summarizePayloadShape(loginPayload),
          serverPayloadShape: this.summarizePayloadShape(serverPayload),
          error: this.formatErrorForLog(normalizedError),
        });

        if (normalizedError.message !== 'QR_SESSION_TIMEOUT' || attempt >= maxAttempts) {
          throw normalizedError;
        }

        await this.waitForQrSessionReady(ctx, {
          traceId,
          attempts: 2,
          waitMs: Math.round(retryWaitMs / 2),
        });
        await delay(retryWaitMs);
      }
    }

    throw lastError || new Error('LOW_LEVEL_LOGIN_FAILED');
  }

  /**
   * Trích xuất serverInfo từ nhiều dạng payload khác nhau.
   *
   * @param {unknown} serverPayload
   * @returns {Record<string, any> | null}
   */
  extractServerInfoPayload(serverPayload) {
    const payload = serverPayload && typeof serverPayload === 'object' ? serverPayload : null;
    if (!payload) return null;
    const candidates = [
      payload?.data,
      payload?.serverInfo,
      payload?.server_info,
      payload,
    ];
    for (const candidate of candidates) {
      if (!candidate || typeof candidate !== 'object') continue;
      if (candidate?.setttings || candidate?.settings || candidate?.extra_ver) {
        return candidate;
      }
    }
    return null;
  }

  /**
   * Tạo API từ payload low-level theo cách tolerant để tránh fail vì đổi shape response.
   *
   * @param {any} ctx
   * @param {unknown} loginPayload
   * @param {unknown} serverPayload
   * @returns {any}
   */
  buildApiFromLowLevelPayload(ctx, loginPayload, serverPayload) {
    const loginInfo = this.extractLoginInfoPayload(loginPayload);
    const serverInfo = this.extractServerInfoPayload(serverPayload);

    // Một số response có thể gắn cờ timeout nhưng vẫn kèm login info hợp lệ.
    // Chỉ fail timeout khi thực sự không trích xuất được dữ liệu session cần thiết.
    if (this.isQrSessionTimeoutIssue(loginPayload) && !loginInfo) {
      throw new Error('QR_SESSION_TIMEOUT');
    }
    if (this.isQrSessionTimeoutIssue(serverPayload) && !serverInfo) {
      throw new Error('QR_SESSION_TIMEOUT');
    }

    if (!loginInfo || !serverInfo) {
      throw new Error('RAW_CTX_LOGIN_DATA_INVALID');
    }

    ctx.secretKey = loginInfo.zpw_enk;
    ctx.uid = loginInfo.uid;
    ctx.settings = serverInfo.setttings || serverInfo.settings || {};
    ctx.extraVer = serverInfo.extra_ver || '';
    ctx.loginInfo = loginInfo;

    if (!isContextSession(ctx)) {
      throw new Error('RAW_CTX_CONTEXT_INVALID');
    }

    return new API(ctx, loginInfo.zpw_service_map_v3, loginInfo.zpw_ws);
  }

  /**
   * Retry luồng low-level + dựng API để xử lý trường hợp session vừa xác nhận nhưng chưa đồng bộ kịp.
   *
   * Luồng hoạt động:
   * 1. Gọi low-level login/getServerInfo để lấy payload mới nhất.
   * 2. Thử dựng API từ payload; nếu dính `QR_SESSION_TIMEOUT` thì chờ/poll rồi thử lại.
   * 3. Trả về cả API và loginPayload cuối cùng khi thành công.
   *
   * @param {any} ctx
   * @param {{ traceId: string; stepLabel: string; strategyName: string; enableEncryptParam: boolean; buildMaxAttempts?: number; buildRetryWaitMs?: number }} options
   * @returns {Promise<{ api: any; loginPayload: unknown; serverPayload: unknown }>}
   */
  async buildApiWithLowLevelRetry(ctx, options) {
    const traceId = String(options?.traceId || 'no-trace');
    const stepLabel = String(options?.stepLabel || 'low-level-build-api');
    const strategyName = String(options?.strategyName || 'unknown-strategy');
    const enableEncryptParam = options?.enableEncryptParam !== false;
    const buildMaxAttempts = Number.isFinite(Number(options?.buildMaxAttempts))
      ? Math.max(1, Number(options.buildMaxAttempts))
      : 3;
    const buildRetryWaitMs = Number.isFinite(Number(options?.buildRetryWaitMs))
      ? Math.max(400, Number(options.buildRetryWaitMs))
      : 1800;
    const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

    let lastError = null;
    for (let attempt = 1; attempt <= buildMaxAttempts; attempt += 1) {
      const { loginPayload, serverPayload } = await this.performLowLevelLoginWithRetry(ctx, {
        traceId,
        stepLabel,
        strategyName,
        enableEncryptParam,
      });

      try {
        const api = this.buildApiFromLowLevelPayload(ctx, loginPayload, serverPayload);
        return { api, loginPayload, serverPayload };
      } catch (error) {
        const normalizedError = this.normalizeQrLoginError(error);
        lastError = normalizedError;
        console.error('[ZALO_QR_BUILD_API_ATTEMPT_FAIL]', {
          traceId,
          stepLabel,
          strategy: strategyName,
          attempt,
          buildMaxAttempts,
          loginPayloadShape: this.summarizePayloadShape(loginPayload),
          serverPayloadShape: this.summarizePayloadShape(serverPayload),
          error: this.formatErrorForLog(normalizedError),
        });
        if (normalizedError.message !== 'QR_SESSION_TIMEOUT' || attempt >= buildMaxAttempts) {
          throw normalizedError;
        }

        await this.waitForQrSessionReady(ctx, {
          traceId,
          attempts: 3,
          waitMs: 1200,
        });
        await delay(buildRetryWaitMs);
      }
    }

    throw lastError || new Error('LOW_LEVEL_BUILD_API_FAILED');
  }

  /**
   * Tạo context mới từ credentials rồi login bằng low-level API tolerant.
   *
   * @param {{ imei: string; userAgent: string; language: string; cookie: unknown }} credentials
   * @param {{ traceId: string; stepLabel: string }} options
   * @returns {Promise<any>}
   */
  async loginWithManualContext(credentials, options) {
    const traceId = String(options?.traceId || 'no-trace');
    const stepLabel = String(options?.stepLabel || 'manual-context-login');
    const zalo = new Zalo({
      ...ZALO_LISTENER_OPTIONS,
      logging: false,
      ...getZaloHttpPolyfillOption(),
    });
    const ctx = createContext(zalo.options.apiType, zalo.options.apiVersion);
    Object.assign(ctx.options, zalo.options);
    ctx.imei = String(credentials?.imei || '').trim() || this.buildImeiFromUserAgent(credentials?.userAgent);
    ctx.userAgent = String(credentials?.userAgent || '').trim() || this.defaultZaloUserAgent;
    ctx.language = String(credentials?.language || '').trim() || this.defaultZaloLanguage;
    const cookieShape = toZcaCookieShape(credentials?.cookie);
    if (!cookieShape) {
      throw new Error('Định dạng cookie Zalo không hợp lệ hoặc rỗng');
    }
    ctx.cookie = zalo.parseCookies(cookieShape);

    try {
      const { api } = await this.buildApiWithLowLevelRetry(ctx, {
        traceId,
        stepLabel,
        strategyName: 'manual_low_level_tolerant',
        enableEncryptParam: true,
      });
      return api;
    } catch (error) {
      console.error('[ZALO_QR_MANUAL_CONTEXT_FAIL]', {
        traceId,
        stepLabel,
        error: this.formatErrorForLog(this.normalizeQrLoginError(error)),
      });
      throw error;
    }
  }

  /**
   * Thử đăng nhập với nhiều strategy để tăng độ ổn định của zca-js.
   *
   * Luồng hoạt động:
   * 1. Thử strategy mặc định `zalo.login(credentials)`.
   * 2. Nếu fail, thử strategy low-level tolerant bằng manual context.
   * 3. Log chi tiết từng attempt và ném lỗi cuối cùng nếu tất cả đều thất bại.
   *
   * @param {{ imei: string; userAgent: string; language: string; cookie: unknown }} credentials
   * @param {{ traceId: string; stepLabel: string; sourceLabel: string }} options
   * @returns {Promise<any>}
   */
  async loginWithStrategies(credentials, options) {
    const traceId = String(options?.traceId || 'no-trace');
    const stepLabel = String(options?.stepLabel || 'unknown-step');
    const sourceLabel = String(options?.sourceLabel || 'unknown-source');
    const strategyList = [
      { name: 'default_sdk_login', kind: 'sdk' },
      { name: 'manual_low_level_tolerant', kind: 'manual' },
    ];

    let lastError = null;
    for (const strategy of strategyList) {
      try {
        let api = null;
        if (strategy.kind === 'sdk') {
          const zalo = new Zalo({
            ...ZALO_LISTENER_OPTIONS,
            logging: false,
            ...getZaloHttpPolyfillOption(),
          });
          api = await zalo.login(credentials);
        } else {
          api = await this.loginWithManualContext(credentials, {
            traceId,
            stepLabel: `${stepLabel}_manual`,
          });
        }
        console.info('[ZALO_QR_LOGIN_OK]', {
          traceId,
          stepLabel,
          sourceLabel,
          strategy: strategy.name,
          cookieCount: this.getCookieCount(credentials?.cookie),
        });
        return api;
      } catch (error) {
        const normalizedError = this.normalizeQrLoginError(error);
        lastError = normalizedError;
        console.error('[ZALO_QR_LOGIN_ATTEMPT_FAIL]', {
          traceId,
          stepLabel,
          sourceLabel,
          strategy: strategy.name,
          cookieCount: this.getCookieCount(credentials?.cookie),
          imei: String(credentials?.imei || '').slice(0, 18),
          language: String(credentials?.language || ''),
          error: this.formatErrorForLog(normalizedError),
        });
        if (normalizedError.message === 'QR_SESSION_TIMEOUT') {
          throw normalizedError;
        }
      }
    }

    throw lastError || new Error('ZALO_QR_LOGIN_STRATEGIES_FAILED');
  }

  /**
   * Login bằng raw context để giữ nguyên cookie-jar gốc từ luồng quét QR.
   *
   * Luồng hoạt động:
   * 1. Dùng trực tiếp `rawCtx.cookie` mà không serialize/parse lại.
   * 2. Gọi low-level `login/getServerInfo` để lấy session data.
   * 3. Khởi tạo API từ context đã hợp lệ; nếu fail thì trả lỗi để nhánh khác xử lý.
   *
   * @param {any} rawCtx
   * @param {{ imei: string; userAgent: string; language: string }} credentialMeta
   * @param {{ traceId: string; stepLabel: string }} options
   * @returns {Promise<any>}
   */
  async loginWithRawContextStrategies(rawCtx, credentialMeta, options) {
    const traceId = String(options?.traceId || 'no-trace');
    const stepLabel = String(options?.stepLabel || 'raw-context-login');
    if (!rawCtx) {
      throw new Error('RAW_CTX_MISSING');
    }

    rawCtx.imei = String(credentialMeta?.imei || '').trim();
    rawCtx.userAgent = String(credentialMeta?.userAgent || '').trim() || this.defaultZaloUserAgent;
    rawCtx.language = String(credentialMeta?.language || '').trim() || this.defaultZaloLanguage;

    const strategyList = [{ name: 'raw_ctx_encrypt_on', enableEncryptParam: true }];

    let lastError = null;
    for (const strategy of strategyList) {
      try {
        const { api, loginPayload } = await this.buildApiWithLowLevelRetry(rawCtx, {
          traceId,
          stepLabel,
          strategyName: strategy.name,
          enableEncryptParam: strategy.enableEncryptParam,
        });
        const loginInfo = this.extractLoginInfoPayload(loginPayload);
        console.info('[ZALO_QR_RAW_CTX_LOGIN_OK]', {
          traceId,
          stepLabel,
          strategy: strategy.name,
          uid: String(loginInfo?.uid || ''),
          hasServiceMap: Boolean(loginInfo?.zpw_service_map_v3),
          hasWs: Boolean(loginInfo?.zpw_ws),
        });
        return api;
      } catch (error) {
        const normalizedError = this.normalizeQrLoginError(error);
        lastError = normalizedError;
        console.error('[ZALO_QR_RAW_CTX_LOGIN_FAIL]', {
          traceId,
          stepLabel,
          strategy: strategy.name,
          error: this.formatErrorForLog(normalizedError),
        });
        if (normalizedError.message === 'QR_SESSION_TIMEOUT') {
          throw normalizedError;
        }
      }
    }

    throw lastError || new Error('RAW_CTX_LOGIN_FAILED');
  }

  /**
   * Đăng nhập QR theo luồng low-level để có thể "cứu" cookie khi thư viện báo `Can't login`.
   *
   * Luồng hoạt động:
   * 1. Gọi raw `loginQR` để nhận callback QR và thu cookie thật từ phiên quét.
   * 2. Phát sự kiện `GotLoginInfo` mô phỏng như luồng mặc định để code phía trên tái sử dụng.
   * 3. Thử đăng nhập bằng cookie nhận được; nếu lỗi thì thử lại bằng cookie đang có trong cookie-jar.
   *
   * @param {{ callback?: (event: any) => Promise<void> | void; traceId?: string }} options
   * @returns {Promise<any>}
   */
  async loginQrWithRescue(options = {}) {
    const callback = typeof options?.callback === 'function' ? options.callback : null;
    const traceId = String(options?.traceId || `qr-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`);
    const userAgent = this.defaultZaloUserAgent;
    const language = this.defaultZaloLanguage;
    const imei = generateZaloUUID(userAgent);
    const rawCtx = createContext();
    Object.assign(rawCtx.options, {
      ...ZALO_LISTENER_OPTIONS,
      logging: false,
    });

    let qrResult = null;
    let rawLoginError = null;

    try {
      qrResult = await rawLoginQR(
        rawCtx,
        {
          userAgent,
          language,
        },
        async (event) => {
          if (!callback) return;
          await callback(event);
        }
      );
    } catch (error) {
      rawLoginError = error;
      console.error('[ZALO_QR_RAW_LOGIN_FAIL]', {
        traceId,
        stepLabel: 'raw_login_qr',
        error: this.formatErrorForLog(error),
      });
      if (this.isQrSessionTimeoutIssue(error) || String(error?.message || '').includes("Can't login")) {
        const isSessionReady = await this.waitForQrSessionReady(rawCtx, {
          traceId,
          attempts: 5,
          waitMs: 1200,
        });
        if (!isSessionReady && this.isQrSessionTimeoutIssue(error)) {
          throw new Error('QR_SESSION_TIMEOUT');
        }
      }
    }

    // Ưu tiên cookie trả về trực tiếp từ rawLoginQR, fallback sang cookie còn lại trong cookie-jar.
    const primaryCredentials = this.normalizeLoginCredentials({
      imei,
      userAgent,
      language,
      cookie: qrResult?.cookies || rawCtx?.cookie?.toJSON?.()?.cookies || [],
    });

    if (callback && primaryCredentials?.cookie) {
      await callback({
        type: LoginQRCallbackEventType.GotLoginInfo,
        data: {
          cookie: primaryCredentials.cookie,
          imei: primaryCredentials.imei,
          userAgent: primaryCredentials.userAgent,
          language: primaryCredentials.language,
        },
        actions: null,
      });
    }

    if (!primaryCredentials) {
      if (rawLoginError) {
        throw rawLoginError;
      }
      throw new Error('QR_LOGIN_MISSING_COOKIES');
    }

    try {
      // Ưu tiên nhánh raw context để giữ nguyên cookie-jar gốc từ rawLoginQR.
      return await this.loginWithRawContextStrategies(
        rawCtx,
        {
          imei: primaryCredentials.imei,
          userAgent: primaryCredentials.userAgent,
          language: primaryCredentials.language,
        },
        {
          traceId,
          stepLabel: 'primary_raw_context_login',
        }
      );
    } catch (rawCtxPrimaryError) {
      const normalizedRawCtxPrimaryError = this.normalizeQrLoginError(rawCtxPrimaryError);
      console.error('[ZALO_QR_PRIMARY_RAW_CTX_FAIL]', {
        traceId,
        error: this.formatErrorForLog(normalizedRawCtxPrimaryError),
      });
      if (normalizedRawCtxPrimaryError.message === 'QR_SESSION_TIMEOUT') {
        throw normalizedRawCtxPrimaryError;
      }
    }

    try {
      return await this.loginWithStrategies(primaryCredentials, {
        traceId,
        stepLabel: 'primary_login',
        sourceLabel: 'qr_result_or_cookie_jar',
      });
    } catch (primaryError) {
      const normalizedPrimaryError = this.normalizeQrLoginError(primaryError);
      if (normalizedPrimaryError.message === 'QR_SESSION_TIMEOUT') {
        throw normalizedPrimaryError;
      }
      const rescuedCookies = rawCtx?.cookie?.toJSON?.()?.cookies || [];
      const rescueCredentials = this.normalizeLoginCredentials({
        imei,
        userAgent,
        language,
        cookie: rescuedCookies,
      });
      if (!rescueCredentials) {
        throw normalizedPrimaryError;
      }
      try {
        // Thử lại raw context lần nữa trước khi fallback sang credentials parse.
        return await this.loginWithRawContextStrategies(
          rawCtx,
          {
            imei: rescueCredentials.imei,
            userAgent: rescueCredentials.userAgent,
            language: rescueCredentials.language,
          },
          {
            traceId,
            stepLabel: 'rescue_raw_context_login',
          }
        );
      } catch (rawCtxRescueError) {
        const normalizedRawCtxRescueError = this.normalizeQrLoginError(rawCtxRescueError);
        console.error('[ZALO_QR_RESCUE_RAW_CTX_FAIL]', {
          traceId,
          error: this.formatErrorForLog(normalizedRawCtxRescueError),
        });
        if (normalizedRawCtxRescueError.message === 'QR_SESSION_TIMEOUT') {
          throw normalizedRawCtxRescueError;
        }
      }

      try {
        return await this.loginWithStrategies(rescueCredentials, {
          traceId,
          stepLabel: 'rescue_login',
          sourceLabel: 'cookie_jar_retry',
        });
      } catch (rescueError) {
        const normalizedRescueError = this.normalizeQrLoginError(rescueError);
        if (normalizedRescueError.message === 'QR_SESSION_TIMEOUT') {
          throw normalizedRescueError;
        }
        // Ưu tiên giữ nguyên lỗi gốc từ rawLoginQR để dễ theo dõi đúng nguyên nhân.
        throw this.normalizeQrLoginError(rawLoginError || normalizedRescueError || normalizedPrimaryError);
      }
    }
  }

  /**
   * Tạo key phiên QR và đăng ký metadata vào bộ nhớ.
   *
   * @param {number} userId chủ không gian
   * @param {number} [actorUserId] người bấm tạo QR — chỉ người này đọc được trạng thái phiên
   * @returns {string}
   */
  createLoginSession(userId, actorUserId = null) {
    const sessionKey = `${userId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    this.loginSessions.set(sessionKey, {
      userId,
      actorUserId: actorUserId == null ? null : Number(actorUserId),
      status: 'waiting_scan',
      message: 'Đã tạo QR, chờ quét bằng ứng dụng Zalo.',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      account: null,
    });
    return sessionKey;
  }

  /**
   * Cập nhật trạng thái phiên QR trong memory.
   *
   * @param {string} sessionKey
   * @param {Partial<{ status: string; message: string; account: Record<string, any> | null; api: any }>} patch
   */
  patchLoginSession(sessionKey, patch) {
    const current = this.loginSessions.get(sessionKey);
    if (!current) return;
    this.loginSessions.set(sessionKey, {
      ...current,
      ...patch,
      updatedAt: Date.now(),
    });
  }

  /**
   * Dọn session QR hết hạn để tránh giữ memory quá lâu.
   */
  pruneExpiredLoginSessions() {
    const now = Date.now();
    for (const [sessionKey, session] of this.loginSessions.entries()) {
      if (now - session.createdAt > this.loginSessionTtlMs) {
        this.loginSessions.delete(sessionKey);
      }
    }
  }

  /**
   * Chuẩn hóa payload QR từ zca-js về data URL để frontend hiển thị trực tiếp.
   *
   * Hỗ trợ nhiều định dạng đầu vào:
   * - string path tới file QR
   * - string data URL/base64
   * - object chứa các key phổ biến như { qrImage, qrPath, base64, ... }
   *
   * @param {unknown} qrSource dữ liệu QR từ callback loginQR
   * @returns {Promise<{ qrImage: string; normalizedPath: string | null }>}
   */
  async buildQrImagePayload(qrSource) {
    if (!qrSource) {
      throw new Error('EMPTY_QR_PAYLOAD');
    }

    if (Buffer.isBuffer(qrSource)) {
      return {
        qrImage: `data:image/png;base64,${qrSource.toString('base64')}`,
        normalizedPath: null,
      };
    }

    if (typeof qrSource === 'string') {
      const trimmedValue = qrSource.trim();
      if (!trimmedValue) {
        throw new Error('EMPTY_QR_PAYLOAD');
      }

      if (trimmedValue.startsWith('data:image/')) {
        return { qrImage: trimmedValue, normalizedPath: null };
      }

      if (this.isLikelyBase64(trimmedValue)) {
        return {
          qrImage: this.buildDataUrlFromBase64(trimmedValue),
          normalizedPath: null,
        };
      }

      const normalizedPath = path.resolve(trimmedValue);
      const fileBuffer = await fs.readFile(normalizedPath);
      const ext = path.extname(normalizedPath).toLowerCase();
      const mimeType = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : 'image/png';
      const qrImage = `data:${mimeType};base64,${fileBuffer.toString('base64')}`;
      return { qrImage, normalizedPath };
    }

    if (typeof qrSource === 'object') {
      const payload = qrSource;
      const deepFoundValue = this.extractQrStringDeep(payload);
      if (deepFoundValue) {
        if (deepFoundValue.startsWith('data:image/')) {
          return { qrImage: deepFoundValue, normalizedPath: null };
        }
        if (this.isLikelyBase64(deepFoundValue)) {
          return {
            qrImage: this.buildDataUrlFromBase64(deepFoundValue),
            normalizedPath: null,
          };
        }
      }

      const inlineImageKeys = ['qrImage', 'qr', 'dataUrl', 'dataURL', 'image', 'base64', 'content'];
      for (const key of inlineImageKeys) {
        const value = payload?.[key];
        if (typeof value === 'string' && value.trim()) {
          if (value.trim().startsWith('data:image/')) {
            return { qrImage: value.trim(), normalizedPath: null };
          }
          if (this.isLikelyBase64(value)) {
            return {
              qrImage: this.buildDataUrlFromBase64(value),
              normalizedPath: null,
            };
          }
        }
      }

      const filePathKeys = ['qrPath', 'path', 'filePath', 'filepath', 'filename'];
      for (const key of filePathKeys) {
        const value = payload?.[key];
        if (typeof value === 'string' && value.trim()) {
          return this.buildQrImagePayload(value.trim());
        }
      }
    }

    throw new Error('UNSUPPORTED_QR_PAYLOAD');
  }

  /**
   * Lấy danh sách tài khoản Zalo của user hiện tại.
   * Response: { success, data: { items: Array<ZaloAccount> } }.
   *
   * @param {import('express').Request} req
   * @param {import('express').Response} res
   */
  async getAccounts(req, res) {
    try {
      const ctx = getWorkspaceContext(req.user);
      const { workspaceOwnerId: userId } = ctx;
      const isAdmin = isAdminRole(req.user?.role);
      // Nhân viên chỉ thấy tài khoản được giao (lỗi đọc bảng giao → [] = không thấy gì); chủ / super admin → null = hết.
      const accessibleIds = await getAccessibleZaloAccountIds(ctx);
      // Ép timestamptz để đồng bộ instant với session Asia/Ho_Chi_Minh (tránh +7h khi Node chạy TZ=UTC).
      const rows = await zaloSettingRepository.findAccountsList(isAdmin, userId, accessibleIds);

      const disconnectedIds = new Set();
      if (isAdmin) {
        const accountsByOwner = rows.reduce((acc, row) => {
          const ownerId = Number.parseInt(row.id_user, 10);
          if (!Number.isFinite(ownerId)) return acc;
          if (!acc[ownerId]) acc[ownerId] = [];
          acc[ownerId].push(row);
          return acc;
        }, {});

        for (const [ownerUserId, ownerAccounts] of Object.entries(accountsByOwner)) {
          const ownerDisconnectedIds = campaignZaloSenderService.findAccountsMissingLiveSession({
            userId: ownerUserId,
            accounts: ownerAccounts,
          });
          ownerDisconnectedIds.forEach((id) => disconnectedIds.add(id));
        }
      } else {
        const ownerDisconnectedIds = campaignZaloSenderService.findAccountsMissingLiveSession({
          userId,
          accounts: rows,
        });
        ownerDisconnectedIds.forEach((id) => disconnectedIds.add(id));
      }

      // Số nhân viên được giao là thông tin quản trị của chủ — nhân viên không cần biết ai khác được giao gì.
      // Đọc riêng và nuốt lỗi: bảng giao trục trặc chỉ làm mất con số này, không làm hỏng danh sách của chủ.
      let assignedCounts = null;
      if (accessibleIds === null) {
        try {
          assignedCounts = await countAssignedEmployeesByZaloAccount(rows.map((row) => row.id));
        } catch (countError) {
          console.error('[ZaloSettings] Không đếm được nhân viên được giao:', countError?.message || countError);
        }
      }

      const normalizedRows = rows.map((row) => {
        const base = { ...row, assigned_employee_count: assignedCounts ? (assignedCounts.get(Number(row.id)) || 0) : null };
        if (!disconnectedIds.has(String(row.id))) return base;
        return {
          ...base,
          status: 'disconnected',
        };
      });

      return res.json({
        success: true,
        data: {
          items: normalizedRows.map((row) => this.mapRow(row)),
        },
      });
    } catch (error) {
      if (error?.code === '42P01') {
        return this.buildMissingTableResponse(res);
      }
      console.error('Get zalo settings error:', error);
      return res.status(500).json({ success: false, message: 'Không thể tải danh sách tài khoản Zalo' });
    }
  }

  /**
   * Danh sách TỐI THIỂU tài khoản Zalo để chọn người gửi (ô chọn ở node Zalo của trình dựng chiến dịch + Gửi nhanh).
   * Gác bằng `zalo_settings` HOẶC `campaigns_create` (xem route) và lọc qua việc giao như getAccounts: nhân viên chỉ thấy
   * tài khoản được giao (0 tài khoản → items rỗng, KHÔNG 403). Chỉ trả trường cần để chọn — không ghi chú, giới hạn,
   * tên người tạo, SĐT/uid Zalo; và không bao giờ cookie/imei/session.
   *
   * @param {import('express').Request} req
   * @param {import('express').Response} res
   */
  async getSelectableAccounts(req, res) {
    try {
      const ctx = getWorkspaceContext(req.user);
      const { workspaceOwnerId: userId } = ctx;
      const isAdmin = isAdminRole(req.user?.role);
      const accessibleIds = await getAccessibleZaloAccountIds(ctx);
      const rows = await zaloSettingRepository.findAccountsList(isAdmin, userId, accessibleIds);

      const disconnectedIds = new Set();
      const ownerIds = isAdmin
        ? [...new Set(rows.map((row) => String(row.id_user)))]
        : [String(userId)];
      for (const ownerUserId of ownerIds) {
        const ownerAccounts = isAdmin ? rows.filter((row) => String(row.id_user) === ownerUserId) : rows;
        campaignZaloSenderService
          .findAccountsMissingLiveSession({ userId: ownerUserId, accounts: ownerAccounts })
          .forEach((id) => disconnectedIds.add(String(id)));
      }

      return res.json({
        success: true,
        data: {
          items: rows.map((row) => ({
            id: row.id,
            displayName: row.display_name,
            zaloName: row.zalo_name || '',
            status: disconnectedIds.has(String(row.id)) ? 'disconnected' : row.status,
            isActive: row.is_active,
            isDefault: row.is_default,
            isLocked: Boolean(row.is_locked),
            phoneLookupCooldownUntil: row.phone_lookup_cooldown_until
              ? new Date(row.phone_lookup_cooldown_until).toISOString()
              : null,
          })),
        },
      });
    } catch (error) {
      if (error?.code === '42P01') {
        return this.buildMissingTableResponse(res);
      }
      console.error('Get selectable zalo accounts error:', error);
      return res.status(500).json({ success: false, message: 'Không thể tải danh sách tài khoản Zalo' });
    }
  }

  /**
   * Xóa tài khoản Zalo theo ID của user hiện tại.
   * Params: { id }.
   * Response: { success, message }.
   *
   * @param {import('express').Request} req
   * @param {import('express').Response} res
   */
  async deleteAccount(req, res) {
    try {
      const ctx = getWorkspaceContext(req.user);
      const { workspaceOwnerId: userId } = ctx;
      const isAdmin = isAdminRole(req.user?.role);
      const accountId = parseInt(req.params.id, 10);
      if (await this.rejectIfAccountNotAssigned(res, ctx, accountId)) return;

      const deleted = await zaloSettingRepository.deleteAccount(accountId, isAdmin, userId);

      if (!deleted) {
        return res.status(404).json({ success: false, message: 'Không tìm thấy tài khoản Zalo' });
      }

      zaloAccountSessionService.clearAccountApi(deleted.id);

      // Invalidate inbox cache & cleanup listeners
      try {
        zaloPersonalAdapter.removeMessageHandler(deleted.id);
      } catch {
        /* ignore */
      }
      inboundReplyDebounceService.cancelByPrefix(`zalo_personal:${deleted.id}:`);
      try {
        unmarkAccountRegistered(deleted.id);
      } catch {
        /* ignore */
      }
      try {
        zaloPersonalInboxService.forgetAccount(deleted.id_user, deleted.id);
      } catch {
        /* ignore */
      }

      if (deleted.is_default) {
        await zaloSettingRepository.promoteNextDefaultAccount(deleted.id_user);
      }

      return res.json({ success: true, message: 'Đã xóa tài khoản Zalo' });
    } catch (error) {
      if (error?.code === '42P01') {
        return this.buildMissingTableResponse(res);
      }
      console.error('Delete zalo setting error:', error);
      return res.status(500).json({ success: false, message: 'Không thể xóa tài khoản Zalo' });
    }
  }

  /**
   * Đăng xuất tài khoản Zalo (PLAN_DANG_XUAT_ZALO_AN_HOI_THOAI 11/10/2026): `status = 'logged_out'`, xoá cookie, dừng phiên trong
   * RAM — hội thoại + tin nhắn của tài khoản bị ẨN khỏi Hộp thư cho tới khi chính tài khoản Zalo đó quét QR lại. KHÁC "Xoá":
   * không xoá dữ liệu, không đổi tài khoản mặc định, không gỡ việc giao nhân viên.
   * Params: { id }.
   * Response: { success, message, data: { id, status } }.
   *
   * @param {import('express').Request} req
   * @param {import('express').Response} res
   */
  async logoutAccount(req, res) {
    try {
      const ctx = getWorkspaceContext(req.user);
      const { workspaceOwnerId: userId } = ctx;
      const isAdmin = isAdminRole(req.user?.role);
      const accountId = parseInt(req.params.id, 10);
      if (await this.rejectIfAccountNotAssigned(res, ctx, accountId)) return;

      // Giữ tham chiếu phiên sống TRƯỚC khi dọn: sau clearAccountApi không còn cách nào với tới socket để dừng nó.
      const liveApi = zaloAccountSessionService.getAccountApi(accountId);

      const loggedOut = await zaloSettingRepository.markAccountLoggedOut(accountId, isAdmin, userId);
      if (!loggedOut) {
        return res.status(404).json({ success: false, message: 'Không tìm thấy tài khoản Zalo' });
      }

      // Dọn phiên trong bộ nhớ (bắt buộc): không dừng listener thì tin mới vẫn đổ vào DB dù đã "đăng xuất".
      zaloAccountSessionService.clearAccountApi(loggedOut.id);
      try {
        liveApi?.listener?.stop?.();
      } catch {
        /* ignore */
      }
      try {
        zaloPersonalAdapter.removeMessageHandler(loggedOut.id);
      } catch {
        /* ignore */
      }
      inboundReplyDebounceService.cancelByPrefix(`zalo_personal:${loggedOut.id}:`);
      try {
        unmarkAccountRegistered(loggedOut.id);
      } catch {
        /* ignore */
      }
      try {
        zaloPersonalInboxService.forgetAccount(loggedOut.id_user, loggedOut.id);
      } catch {
        /* ignore */
      }

      return res.json({
        success: true,
        message: 'Đã đăng xuất tài khoản Zalo',
        data: { id: loggedOut.id, status: ZALO_STATUS_LOGGED_OUT },
      });
    } catch (error) {
      if (error?.code === '42P01') {
        return this.buildMissingTableResponse(res);
      }
      console.error('Logout zalo setting error:', error);
      return res.status(500).json({ success: false, message: 'Không thể đăng xuất tài khoản Zalo' });
    }
  }

  /**
   * Đặt tài khoản mặc định dùng để gửi tin Zalo.
   * Params: { id }.
   * Response: { success, message }.
   *
   * @param {import('express').Request} req
   * @param {import('express').Response} res
   */
  async setDefaultAccount(req, res) {
    // Tài khoản mặc định là của CẢ không gian (chiến dịch, trợ lý AI tự điền theo nó) — chỉ chủ đổi được,
    // nhân viên có quyền zalo_settings cũng không (PLAN_GIAO_TAI_KHOAN_ZALO_CHO_NHAN_VIEN quyết định 7).
    const callerCtx = getWorkspaceContext(req.user);
    if (isAssignmentScopedContext(callerCtx)) {
      return res.status(403).json({
        success: false,
        message: 'Chỉ chủ tài khoản mới đổi được tài khoản Zalo mặc định.',
        code: OWNER_ONLY_CODE,
      });
    }
    const client = await db.getClient();
    try {
      const { workspaceOwnerId: userId } = callerCtx;
      const isAdmin = isAdminRole(req.user?.role);
      const accountId = parseInt(req.params.id, 10);

      await client.query('BEGIN');
      const existing = await client.query(
        `SELECT id, id_user FROM zalo_settings
         WHERE id = $1
           ${isAdmin ? '' : 'AND id_user = $2'}
         LIMIT 1`,
        isAdmin ? [accountId] : [accountId, userId]
      );
      if (existing.rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ success: false, message: 'Không tìm thấy tài khoản Zalo' });
      }
      const ownerUserId = existing.rows[0].id_user;

      await client.query('UPDATE zalo_settings SET is_default = FALSE, updated_at = CURRENT_TIMESTAMP WHERE id_user = $1', [ownerUserId]);
      await client.query(
        'UPDATE zalo_settings SET is_default = TRUE, updated_at = CURRENT_TIMESTAMP WHERE id = $1 AND id_user = $2',
        [accountId, ownerUserId]
      );
      await client.query('COMMIT');

      return res.json({ success: true, message: 'Đã cập nhật tài khoản mặc định' });
    } catch (error) {
      await client.query('ROLLBACK');
      if (error?.code === '42P01') {
        return this.buildMissingTableResponse(res);
      }
      console.error('Set default zalo setting error:', error);
      return res.status(500).json({ success: false, message: 'Không thể cập nhật tài khoản mặc định' });
    } finally {
      client.release();
    }
  }

  /**
   * PATCH /api/zalo/accounts/:id/send-limit
   * Đặt/xoá giới hạn gửi/ngày do NGƯỜI DÙNG tự đặt cho tài khoản Zalo
   * (PLAN_GIOI_HAN_GUI_THEO_NGAY_2026-09-22 Việc 6). Body: { userDailySendLimit: number|null }.
   * Để nguyên sau requireActivePlan — gói hết hạn thì chiến dịch dừng hẳn, sửa giới hạn không
   * đổi được gì (đã quyết định ở mục 8.5 của plan).
   *
   * @param {import('express').Request} req
   * @param {import('express').Response} res
   */
  async updateSendLimit(req, res) {
    try {
      const ctx = getWorkspaceContext(req.user);
      const { actorUserId, workspaceOwnerId: userId } = ctx;
      const isAdmin = isAdminRole(req.user?.role);
      const accountId = Number.parseInt(req.params.id, 10);
      if (await this.rejectIfAccountNotAssigned(res, ctx, accountId)) return;
      const rawValue = req.body?.userDailySendLimit;
      const newValue = rawValue === null || rawValue === undefined ? null : Number.parseInt(rawValue, 10);

      const previousValue = await zaloSettingRepository
        .findUserDailySendLimitById(accountId, isAdmin, userId)
        .catch(() => null);

      const updated = await zaloSettingRepository.updateSendLimit(accountId, isAdmin, userId, newValue);
      if (!updated) {
        return res.status(404).json({ success: false, message: 'Không tìm thấy tài khoản Zalo' });
      }

      await auditService.log({
        userId: actorUserId,
        ownerId: userId,
        category: 'workspace',
        action: AUDIT_ACTIONS.ZALO_ACCOUNT_SEND_LIMIT_UPDATED,
        entityType: AUDIT_ENTITY_TYPES.ZALO_SETTING,
        entityId: updated.id,
        details: {
          previousValue,
          newValue,
          exceededRecommended: typeof newValue === 'number' && newValue > 100,
        },
        ipAddress: req.ip,
        userAgent: req.get?.('user-agent') || null,
      });

      return res.json({
        success: true,
        message: 'Đã cập nhật giới hạn gửi/ngày',
        data: this.mapRow(updated),
      });
    } catch (error) {
      if (error?.code === '42P01') {
        return this.buildMissingTableResponse(res);
      }
      console.error('Update zalo send-limit error:', error);
      return res.status(500).json({ success: false, message: 'Không thể cập nhật giới hạn gửi/ngày' });
    }
  }

  /**
   * PATCH /api/zalo/accounts/:id/send-speed
   * Cập nhật mức tốc độ gửi Zalo cá nhân (safe, fast). Mức very_fast đã bỏ 20/10/2026 → 400.
   *
   * @param {import('express').Request} req
   * @param {import('express').Response} res
   */
  /**
   * Trả về cấu hình thời gian tạm nghỉ tra SĐT (phút) hiện tại của bộ giới hạn Zalo.
   */
  async getCooldownConfig(_req, res) {
    const rateLimiter = getSharedZaloRateLimiter();
    const cooldownMinutes = rateLimiter.getPhoneLookupCooldownMinutes();
    return res.json({
      success: true,
      data: {
        phoneLookupCooldownMinutes: cooldownMinutes,
        mutexTimeoutMinutes: Math.round((rateLimiter.ZALO_ACCOUNT_MUTEX_TIMEOUT_MS || 5 * 60 * 1000) / 60000),
      },
    });
  }

  /**
   * Cập nhật thời gian tạm nghỉ (phút) khi tài khoản Zalo chạm ngưỡng tra SĐT.
   * Gửi `null` hoặc `0` để quay về mặc định (tạm nghỉ đến 00:00 giờ VN).
   */
  async updateCooldownConfig(req, res) {
    try {
      const raw = req.body?.phoneLookupCooldownMinutes;
      const rateLimiter = getSharedZaloRateLimiter();
      const updatedMinutes = rateLimiter.setPhoneLookupCooldownMinutes(raw);
      return res.json({
        success: true,
        message: updatedMinutes
          ? `Đã đặt thời gian tạm nghỉ Zalo: ${updatedMinutes} phút`
          : 'Đã đưa thời gian tạm nghỉ Zalo về mặc định (tới 00:00 giờ VN)',
        data: {
          phoneLookupCooldownMinutes: updatedMinutes,
          mutexTimeoutMinutes: Math.round((rateLimiter.ZALO_ACCOUNT_MUTEX_TIMEOUT_MS || 5 * 60 * 1000) / 60000),
        },
      });
    } catch (error) {
      return res.status(400).json({
        success: false,
        message: error?.message || 'Thời gian tạm nghỉ không hợp lệ',
      });
    }
  }

  async updateSendSpeed(req, res) {
    try {
      const ctx = getWorkspaceContext(req.user);
      const { actorUserId, workspaceOwnerId: userId } = ctx;
      const isAdmin = isAdminRole(req.user?.role);
      const accountId = Number.parseInt(req.params.id, 10);
      if (await this.rejectIfAccountNotAssigned(res, ctx, accountId)) return;
      const { sendSpeed } = req.body || {};

      const preset = Object.prototype.hasOwnProperty.call(ZALO_SEND_SPEED_PRESETS, sendSpeed)
        ? ZALO_SEND_SPEED_PRESETS[sendSpeed]
        : null;
      if (!preset) {
        return res.status(400).json({
          success: false,
          message: sendSpeed === 'very_fast'
            ? "Mức 'Rất nhanh' đã ngừng hỗ trợ — chọn 'safe' hoặc 'fast'"
            : 'Mức tốc độ gửi không hợp lệ (safe, fast)',
        });
      }

      const previousDelay = await zaloSettingRepository
        .findUserSendSpeedById(accountId, isAdmin, userId)
        .catch(() => null);

      const previousSpeed = previousDelay
        ? resolveSendSpeedFromRow(previousDelay.delayMinMs, previousDelay.delayMaxMs)
        : null;

      const updated = await zaloSettingRepository.updateSendSpeed(
        accountId,
        isAdmin,
        userId,
        preset.delayMinMs,
        preset.delayMaxMs
      );
      if (!updated) {
        return res.status(404).json({ success: false, message: 'Không tìm thấy tài khoản Zalo' });
      }

      await auditService.log({
        userId: actorUserId,
        ownerId: userId,
        category: 'workspace',
        action: AUDIT_ACTIONS.ZALO_ACCOUNT_SEND_SPEED_UPDATED,
        entityType: AUDIT_ENTITY_TYPES.ZALO_SETTING,
        entityId: updated.id,
        details: {
          previous: previousSpeed,
          next: sendSpeed,
        },
        ipAddress: req.ip,
        userAgent: req.get?.('user-agent') || null,
      });

      return res.json({
        success: true,
        message: 'Đã cập nhật tốc độ gửi Zalo',
        data: this.mapRow(updated),
      });
    } catch (error) {
      if (error?.code === '42P01') {
        return this.buildMissingTableResponse(res);
      }
      console.error('Update zalo send-speed error:', error);
      return res.status(500).json({ success: false, message: 'Không thể cập nhật tốc độ gửi Zalo' });
    }
  }

  /**
   * PATCH /api/zalo/accounts/:id/auto-accept-friends
   * Bật/tắt Zalo cá nhân TỰ ĐỘNG ĐỒNG Ý lời mời kết bạn của một nick (PLAN_ZALO_TU_DONG_DONG_Y_KET_BAN Việc 6).
   * Body: { enabled: boolean }. Bật -> kích một lượt quét NGAY (không chờ cron, không await): lời mời cũ đang chờ cũng được
   * đồng ý dần, vẫn qua trần giờ + giãn cách của sweepAccount nên bật trên nick có hàng trăm lời mời tồn không gây bão.
   *
   * @param {import('express').Request} req
   * @param {import('express').Response} res
   */
  async updateAutoAcceptFriendRequests(req, res) {
    try {
      const ctx = getWorkspaceContext(req.user);
      const { actorUserId, workspaceOwnerId: userId } = ctx;
      const isAdmin = isAdminRole(req.user?.role);
      const accountId = Number.parseInt(req.params.id, 10);
      if (await this.rejectIfAccountNotAssigned(res, ctx, accountId)) return;
      const enabled = req.body?.enabled;
      if (typeof enabled !== 'boolean') {
        return res.status(400).json({ success: false, message: 'enabled phải là true hoặc false' });
      }

      const previous = await zaloSettingRepository
        .isAutoAcceptEnabled(accountId)
        .catch(() => null);

      const updated = await zaloSettingRepository.updateAutoAcceptFriendRequests(accountId, isAdmin, userId, enabled);
      if (!updated) {
        return res.status(404).json({ success: false, message: 'Không tìm thấy tài khoản Zalo' });
      }

      await auditService.log({
        userId: actorUserId,
        ownerId: userId,
        category: 'workspace',
        action: AUDIT_ACTIONS.ZALO_ACCOUNT_AUTO_ACCEPT_FRIENDS_UPDATED,
        entityType: AUDIT_ENTITY_TYPES.ZALO_SETTING,
        entityId: updated.id,
        details: {
          previous,
          next: enabled,
        },
        ipAddress: req.ip,
        userAgent: req.get?.('user-agent') || null,
      });

      if (enabled) {
        // Fire-and-forget có chủ ý: lượt quét có thể kéo dài nhiều phút (giãn cách giữa các lần đồng ý), request không đợi.
        Promise.resolve(zaloFriendAutoAcceptService.sweepAccount(updated.id, { reason: 'enabled' }))
          .catch((err) => console.error('[ZaloAutoAccept] sweep sau khi bật công tắc lỗi:', err?.message || err));
      }

      return res.json({
        success: true,
        message: enabled ? 'Đã bật tự động đồng ý lời mời kết bạn' : 'Đã tắt tự động đồng ý lời mời kết bạn',
        data: this.mapRow(updated),
      });
    } catch (error) {
      if (error?.code === '42P01') {
        return this.buildMissingTableResponse(res);
      }
      console.error('Update zalo auto-accept-friends error:', error);
      return res.status(500).json({ success: false, message: 'Không thể cập nhật tự động đồng ý kết bạn' });
    }
  }

  /**
   * POST /api/zalo/accounts/:id/retry-restore
   * Clear restore-fail window and set status=connected so cron/keep-alive retry.
   * Does not claim the session is alive.
   */
  async retryRestore(req, res) {
    try {
      const ctx = getWorkspaceContext(req.user);
      const { workspaceOwnerId: userId } = ctx;
      const isAdmin = isAdminRole(req.user?.role);
      const accountId = Number.parseInt(req.params.id, 10);
      if (!Number.isFinite(accountId)) {
        return res.status(400).json({ success: false, message: 'ID tài khoản không hợp lệ' });
      }
      if (await this.rejectIfAccountNotAssigned(res, ctx, accountId)) return;

      const accountRow = await zaloSettingRepository.findAccountForRestore(accountId, isAdmin, userId);
      if (!accountRow) {
        return res.status(404).json({
          success: false,
          message: 'Không tìm thấy tài khoản Zalo',
        });
      }
      if (this.rejectIfAccountLoggedOut(res, accountRow)) return;

      const zaloUserId = String(accountRow.zalo_user_id || '').trim();
      try {
        await zaloOneWorkspaceService.assertZaloNotLiveElsewhere(
          accountRow.id_user,
          zaloUserId,
          { revealOwner: isAdmin }
        );
      } catch (conflictErr) {
        if (conflictErr?.statusCode === 409 || conflictErr?.code === ZALO_LIVE_ELSEWHERE_CODE) {
          return res.status(409).json({
            success: false,
            message: conflictErr.message,
            errorCode: ZALO_LIVE_ELSEWHERE_CODE,
          });
        }
        throw conflictErr;
      }

      const campaignZaloSenderRepository = (await import('../repositories/campaign/campaignZaloSender.repository.js')).default;
      const row = await zaloOneWorkspaceService.withUniqueMapped(
        () => campaignZaloSenderRepository.resetRestoreForRetry(accountId, {
          userId,
          isAdmin,
        }),
        { revealOwner: isAdmin }
      );
      if (!row) {
        return res.status(404).json({
          success: false,
          message: 'Không tìm thấy tài khoản Zalo',
        });
      }

      return res.json({
        success: true,
        message: 'Đã mở lại thử khôi phục tự động. Hệ thống sẽ thử lại ở chu kỳ kế tiếp.',
        data: {
          account: {
            id: row.id,
            status: row.status,
            restoreFailCount: Number(row.restore_fail_count || 0),
            lastRestoreAttemptAt: row.last_restore_attempt_at || null,
            displayName: row.display_name,
            isActive: row.is_active,
          },
        },
      });
    } catch (error) {
      if (error?.statusCode === 409 || error?.code === ZALO_LIVE_ELSEWHERE_CODE) {
        return res.status(409).json({
          success: false,
          message: error.message,
          errorCode: ZALO_LIVE_ELSEWHERE_CODE,
        });
      }
      console.error('retryRestore error:', error);
      return res.status(500).json({
        success: false,
        message: 'Không thể mở lại thử khôi phục',
      });
    }
  }

  /**
   * POST /api/zalo/accounts/:id/restore-session
   * Purpose: Khôi phục session Zalo của một account từ `cookie_text` đã lưu.
   * Params: { id }.
   * Response: { success, message, data: { account } }.
   *
   * @param {import('express').Request} req
   * @param {import('express').Response} res
   */
  async restoreAccountSessionByCookie(req, res) {
    try {
      const ctx = getWorkspaceContext(req.user);
      const { workspaceOwnerId: userId } = ctx;
      const isAdmin = isAdminRole(req.user?.role);
      const accountId = Number.parseInt(req.params.id, 10);
      if (await this.rejectIfAccountNotAssigned(res, ctx, accountId)) return;
      const accountRow = await zaloSettingRepository.findAccountForRestore(accountId, isAdmin, userId);
      if (!accountRow) {
        return res.status(404).json({
          success: false,
          message: 'Không tìm thấy tài khoản Zalo',
        });
      }
      if (this.rejectIfAccountLoggedOut(res, accountRow)) return;

      // Check if account exists and has cookie to restore
      const cookieText = String(accountRow.cookie_text || '').trim();
      if (!cookieText) {
        return res.status(400).json({
          success: false,
          message: 'Tài khoản chưa có cookie đăng nhập để khôi phục',
        });
      }

      try {
        const ownerUserId = accountRow.id_user;
        const { api, credentials } = await this.restoreApiFromCookieText(cookieText);
        const accountIdentity = await this.extractAccountIdentityFromApi(api, {
          imei: credentials?.imei,
          userAgent: credentials?.userAgent,
          language: credentials?.language,
        });
        const updatedAccount = await this.markAccountConnectedAfterRestore({
          userId: ownerUserId,
          accountId,
          accountIdentity,
          fallbackDisplayName: accountRow.display_name || 'Tài khoản Zalo',
          fallbackCookieText: cookieText,
          revealOwner: isAdmin,
        });

        if (!updatedAccount) {
          return res.status(404).json({
            success: false,
            message: 'Không tìm thấy tài khoản Zalo để cập nhật trạng thái',
          });
        }

        zaloAccountSessionService.setAccountApi(accountId, api);
        zaloAccountSessionService.startAccountListenerSafely({
          accountId,
          api,
          context: 'restoreAccountSessionByCookie',
        });

        // Notify inbox service to register listener for this account
        addPendingAccount(accountId);
        zaloPersonalInboxService.invalidateAccountCache();
        // Trigger immediate refresh of listeners
        setTimeout(() => {
          zaloPersonalInboxService.refreshListeners(true).catch(err => {
            console.warn('[ZaloSettings] Failed to refresh inbox listeners:', err.message);
          });
        }, 100);

        return res.json({
          success: true,
          message: 'Khôi phục session Zalo thành công từ cookie đã lưu.',
          data: {
            account: updatedAccount,
          },
        });
      } catch (error) {
        // Trùng workspace khác: không mark disconnected — chỉ báo 409
        if (error?.statusCode === 409 || error?.code === ZALO_LIVE_ELSEWHERE_CODE) {
          return res.status(409).json({
            success: false,
            message: error.message || 'Số Zalo này đang được kết nối ở một tài khoản khác.',
            errorCode: ZALO_LIVE_ELSEWHERE_CODE,
          });
        }
        if (req.skipMarkDisconnectedOnFail) {
          // Startup / cron restore: ghi nhận số lần thất bại (ngưỡng ≥5 lần / 60 phút sẽ tự chuyển needs_reauth)
          const failRecord = await campaignZaloSenderRepository.recordRestoreFailure(accountId);
          const failCount = Number(failRecord?.restore_fail_count || 0);
          console.warn(
            `[ZaloSettings] Startup/cron restore failed for account ${accountId} (fails: ${failCount}, status: ${failRecord?.status || 'connected'}) — will retry: ${error?.message}`
          );
          zaloAccountSessionService.clearAccountApi(accountId);
        } else {
          // Restore chủ động từ UI: ghi nhận thất bại để giữ đường ra (needs_reauth) cho người dùng
          const failRecord = await campaignZaloSenderRepository.recordRestoreFailure(accountId);
          console.warn(
            `[ZaloSettings] Manual restore failed for account ${accountId} (fails: ${failRecord?.restore_fail_count || 1}, status: ${failRecord?.status || 'connected'}): ${error?.message}`
          );
          zaloAccountSessionService.clearAccountApi(accountId);
        }
        return res.status(400).json({
          success: false,
          message:
            error?.message === 'COOKIE_TEXT_EMPTY'
              ? 'Cookie đăng nhập trống hoặc không hợp lệ.'
              : 'Không thể khôi phục session Zalo từ cookie đã lưu. Vui lòng đăng nhập lại bằng QR.',
        });
      }
    } catch (error) {
      if (error?.code === '42P01') {
        return this.buildMissingTableResponse(res);
      }
      console.error('restoreAccountSessionByCookie error:', error);
      return res.status(500).json({
        success: false,
        message: 'Không thể khôi phục session Zalo từ cookie',
      });
    }
  }

  /**
   * Tạo phiên đăng nhập QR cho Zalo.
   * Trả về ảnh QR dưới dạng data URL để frontend render ngay.
   *
   * Body: {}.
   * Response: { success, message, data: { qrPath, qrImage, mode, sessionKey } }.
   *
   * @param {import('express').Request} req
   * @param {import('express').Response} res
   */
  async loginQr(req, res) {
    try {
      const loginCtx = getWorkspaceContext(req.user);
      const { actorUserId, workspaceOwnerId: userId } = loginCtx;
      // Nhân viên (không phải super admin) quét QR: tài khoản MỚI tự được giao cho họ, tài khoản có sẵn thì không.
      const scopedToAssignments = isAssignmentScopedContext(loginCtx);
      this.pruneExpiredLoginSessions();
      const sessionKey = this.createLoginSession(userId, actorUserId);
      const loginTraceId = `session-${sessionKey}`;
      const qrPayload = await new Promise((resolve, reject) => {
        let isSettled = false;
        const loginMeta = {
          qrScannedName: '',
          loginInfoCookie: null,
          loginInfoRaw: null,
          imei: '',
          userAgent: '',
          language: this.defaultZaloLanguage,
        };
        const timeout = setTimeout(() => {
          if (isSettled) return;
          isSettled = true;
          reject(new Error('QR_TIMEOUT'));
        }, 20000);

        const loginPromise = this.loginQrWithRescue({
          traceId: loginTraceId,
          callback: async (event) => {
          try {
            if (!event) {
              return;
            }

            if (event.type === LoginQRCallbackEventType.QRCodeScanned) {
              loginMeta.qrScannedName = String(event?.data?.display_name || '').trim();
              this.patchLoginSession(sessionKey, {
                status: 'scanned',
                message: loginMeta.qrScannedName
                  ? `Đã quét QR bởi tài khoản ${loginMeta.qrScannedName}, đang xác thực đăng nhập...`
                  : 'Đã quét QR, đang xác thực đăng nhập...',
              });
              return;
            }

            if (event.type === LoginQRCallbackEventType.GotLoginInfo) {
              const parsedLoginInfo = this.extractQrLoginInfo(event?.data);
              loginMeta.loginInfoRaw = event?.data || null;
              loginMeta.loginInfoCookie = parsedLoginInfo.cookie || loginMeta.loginInfoCookie;
              loginMeta.imei = parsedLoginInfo.imei || loginMeta.imei;
              loginMeta.userAgent = parsedLoginInfo.userAgent || loginMeta.userAgent;
              loginMeta.language = parsedLoginInfo.language || loginMeta.language || this.defaultZaloLanguage;
              return;
            }

            if (event.type !== LoginQRCallbackEventType.QRCodeGenerated) {
              return;
            }

            if (isSettled) {
              return;
            }

            let qrSource = event?.data;
            if (!qrSource && event?.actions?.saveToFile) {
              const tempQrPath = path.resolve(`temp_uploads/zalo_qr_${Date.now()}.png`);
              await event.actions.saveToFile(tempQrPath);
              qrSource = tempQrPath;
            }

            const { qrImage, normalizedPath } = await this.buildQrImagePayload(qrSource);
            isSettled = true;
            clearTimeout(timeout);
            resolve({
              qrPath: normalizedPath,
              qrImage,
            });
          } catch (error) {
            isSettled = true;
            clearTimeout(timeout);
            reject(error);
          }
          },
        });

        loginPromise
          .then(async (api) => {
            await this.finalizeQrLoginSuccess({
              sessionKey,
              userId,
              actorUserId,
              scopedToAssignments,
              roleCode: req.user?.role,
              api,
              loginMeta,
            });
          })
          .catch(async (error) => {
            const fallbackCredentials = this.buildLoginCredentialsFromQrMeta(loginMeta);
            const isSessionTimeout = error?.message === 'QR_SESSION_TIMEOUT';
            const hasScannedEvidence = Boolean(loginMeta?.qrScannedName || loginMeta?.loginInfoRaw || loginMeta?.loginInfoCookie);
            const shouldTryFallback = Boolean(fallbackCredentials) && (!isSessionTimeout || hasScannedEvidence);

            // Với timeout 102 nhưng đã có dữ liệu quét hợp lệ, vẫn thử rescue 1 lần
            // để tránh false-negative khi phiên trên server Zalo vừa được đồng bộ.
            if (shouldTryFallback) {
              this.patchLoginSession(sessionKey, {
                status: 'verifying',
                message: isSessionTimeout
                  ? 'Đã quét thành công, đang đồng bộ phiên và xác thực lại...'
                  : 'Đang thử xác thực lại từ dữ liệu phiên quét QR...',
              });

              try {
                if (isSessionTimeout) {
                  await new Promise((resolve) => setTimeout(resolve, 1500));
                }
                const fallbackApi = await this.loginWithStrategies(fallbackCredentials, {
                  traceId: loginTraceId,
                  stepLabel: 'controller_fallback_login',
                  sourceLabel: 'login_meta_from_callback',
                });
                if (fallbackApi) {
                  await this.finalizeQrLoginSuccess({
                    sessionKey,
                    userId,
                    actorUserId,
                    scopedToAssignments,
                    roleCode: req.user?.role,
                    api: fallbackApi,
                    loginMeta,
                  });
                  return;
                }
              } catch (fallbackError) {
                error = fallbackError;
              }
            }

            const normalizedLoginMessage =
              error?.statusCode === 409 || error?.code === ZALO_LIVE_ELSEWHERE_CODE
                ? (error.message || 'Số Zalo này đang được kết nối ở một tài khoản khác.')
                : error?.message === 'QR_SESSION_TIMEOUT'
                ? 'Phiên QR đã hết hiệu lực hoặc quá thời gian xác thực. Vui lòng tạo và quét lại mã QR mới.'
                : `Đăng nhập thất bại: ${error?.message || 'Lỗi không xác định'}`;

            this.patchLoginSession(sessionKey, {
              status: 'failed',
              message: normalizedLoginMessage,
            });
            console.error('[ZALO_QR_FINAL_FAIL]', {
              traceId: loginTraceId,
              sessionKey,
              hasFallbackCredentials: shouldTryFallback,
              loginMetaState: {
                hasLoginInfoCookie: Boolean(loginMeta?.loginInfoCookie),
                hasLoginInfoRaw: Boolean(loginMeta?.loginInfoRaw),
                imeiLength: String(loginMeta?.imei || '').length,
                userAgentLength: String(loginMeta?.userAgent || '').length,
              },
              error: this.formatErrorForLog(error),
            });
          });
      });

      return res.json({
        success: true,
        message: 'Đã tạo QR đăng nhập, vui lòng quét bằng ứng dụng Zalo.',
        data: {
          ...qrPayload,
          mode: 'live',
          sessionKey,
        },
      });
    } catch (error) {
      const fallbackQrPath = process.env.ZALO_QR_PATH || '';
      if (fallbackQrPath) {
        try {
          const { qrImage, normalizedPath } = await this.buildQrImagePayload(fallbackQrPath);
          return res.json({
            success: true,
            message: 'Đã tạo QR đăng nhập từ cấu hình fallback.',
            data: {
              qrPath: normalizedPath,
              qrImage,
              mode: 'fallback',
            },
          });
        } catch {
          // fallback path invalid, continue to return error below.
        }
      }

      const normalizedMessage =
        error?.message === 'QR_TIMEOUT'
          ? 'Không lấy được mã QR trong thời gian chờ. Vui lòng thử lại.'
          : error?.message === 'EMPTY_QR_PAYLOAD'
            ? 'Không nhận được dữ liệu QR từ Zalo. Vui lòng thử lại.'
            : error?.message === 'UNSUPPORTED_QR_PAYLOAD'
              ? 'Dữ liệu QR không đúng định dạng hỗ trợ. Vui lòng thử lại.'
          : `Không thể tạo QR đăng nhập: ${error?.message || 'Lỗi không xác định'}`;

      return res.status(500).json({
        success: false,
        message: normalizedMessage,
      });
    }
  }

  /**
   * Lấy trạng thái phiên đăng nhập QR để frontend polling sau khi hiển thị QR.
   * Response: { success, data: { status, message, account } }.
   *
   * @param {import('express').Request} req
   * @param {import('express').Response} res
   */
  async getQrLoginStatus(req, res) {
    this.pruneExpiredLoginSessions();
    const { actorUserId, workspaceOwnerId: userId } = getWorkspaceContext(req.user);
    const sessionKey = String(req.params.sessionKey || '');
    const session = this.loginSessions.get(sessionKey);

    // Chỉ NGƯỜI TẠO phiên đọc được trạng thái (kèm thông tin tài khoản vừa quét): trước đây mọi nhân viên cùng
    // không gian đọc được phiên của nhau. Phiên thiếu actorUserId (không có từ code hiện tại) coi như không khớp.
    if (!session || session.userId !== userId || session.actorUserId !== Number(actorUserId)) {
      return res.status(404).json({
        success: false,
        message: 'Phiên đăng nhập QR không tồn tại hoặc đã hết hạn.',
      });
    }

    return res.json({
      success: true,
      data: {
        status: session.status,
        message: session.message,
        account: session.account,
      },
    });
  }

  /**
   * Resolve selected account + connected api for preview actions.
   *
   * @param {number} userId
   * @param {string|number} accountId
   * @param {object} [workspaceContext] `getWorkspaceContext(req.user)` — người gọi PHẢI truyền (PLAN_GIAO_TAI_KHOAN_ZALO_CHO_
   *   NHAN_VIEN PR-G3): nhân viên chỉ dùng được tài khoản được giao. Thiếu ngữ cảnh → `getAccessibleZaloAccountIds` trả [] =
   *   chặn hết (hỏng thì chặn); chỉ chủ / super admin mới ra `null` = không lọc.
   * @param {number[]|null} [accessibleAccountIds] đã tính sẵn bằng `getAccessibleZaloAccountIds` (thắng `workspaceContext`
   *   khi truyền) — tránh đọc việc giao hai lần khi người gọi đã kiểm trước.
   * @returns {Promise<{account: object, api: any}>}
   */
  async resolvePreviewAccountAndApi({ userId, roleCode, accountId, workspaceContext, accessibleAccountIds }) {
    const accessibleIds = accessibleAccountIds !== undefined
      ? accessibleAccountIds
      : await getAccessibleZaloAccountIds(workspaceContext);
    const account = await campaignZaloSenderService.getCampaignZaloAccount({
      userId,
      accountId,
      roleCode,
      accessibleAccountIds: accessibleIds,
    });
    const api = await campaignZaloSenderService.getConnectedApiOrSyncStatus({
      accountId: account.id,
      userId: account.userId || userId,
    });
    return { account, api };
  }

  /**
   * POST /api/zalo/preview/send-personal
   * Purpose: Gửi tin nhắn Zalo cá nhân trong chế độ preview Campaign Builder.
   * Body: { accountId, recipients: string[], recipientType?: 'phone'|'uid', message, attachments?: object[] }
   * Response: { success, data: { items, meta } }
   *
   * @param {import('express').Request} req
   * @param {import('express').Response} res
   */
  async previewSendPersonalMessage(req, res) {
    try {
      const previewCtx = getWorkspaceContext(req.user);
      const { actorUserId, workspaceOwnerId: userId } = previewCtx;
      const accountId = req.body?.accountId;
      const message = String(req.body?.message || '').trim();
      const recipientType = String(req.body?.recipientType || 'phone').trim().toLowerCase() === 'uid'
        ? 'uid'
        : 'phone';
      const recipients = Array.isArray(req.body?.recipients) ? req.body.recipients : [];
      const templateAttachments = Array.isArray(req.body?.attachments) ? req.body.attachments : [];
      const normalizedRecipients = Array.from(new Set(
        recipients.map((item) => {
          const str = String(item || '').trim();
          if (!str) return '';
          return recipientType === 'phone' ? (normalizePhoneForZaloCampaign(str) || str) : str;
        }).filter(Boolean)
      ));
      // P12: gói không có kênh Zalo vẫn là cổng ĐẦU TIÊN (thông điệp rõ ràng), trước cả việc tra tài khoản.
      await this.assertZaloChannelEntitled(req);
      // Kiểm TÀI KHOẢN ĐƯỢC GIAO trước, hạn mức sau: nhân viên dùng tài khoản không được giao lúc hết hạn mức phải nhận 403
      // ZALO_ACCOUNT_NOT_ASSIGNED, không phải lỗi hạn mức (lỗi hạn mức che mất nguyên nhân thật).
      const { account, api } = await this.resolvePreviewAccountAndApi({
        userId,
        roleCode: req.user?.role,
        accountId,
        workspaceContext: previewCtx,
      });
      const quota = await this.assertPreviewSendQuota(req, normalizedRecipients.length);
      const preparedAttachments = await campaignZaloSenderService.prepareZaloAttachmentSources(
        templateAttachments,
        { ownerUserId: userId }
      );

      const items = [];

      const rawHeaderKey = req.headers['idempotency-key'] || req.headers['x-idempotency-key'] || req.body?.idempotencyKey || req.body?.requestKey || null;
      const baseRequestKey = resolveRequestIdempotencyKey(rawHeaderKey);

      for (let i = 0; i < normalizedRecipients.length; i++) {
        const recipient = normalizedRecipients[i];

        // PR-2 Việc 5 — cổng không-ngủ, dùng CHUNG nhịp với chiến dịch trên cùng accountId+channel,
        // đặt TRƯỚC reserveSendQuota (bị hoãn thì không giữ chỗ hạn mức, không gửi, không ghi usage_logs).
        const gate = getSharedZaloRateLimiter().tryAcquireOutboundSlot({
          accountId: account.id,
          channel: 'zalo_personal',
          accountHint: account,
          requiresPhoneLookup: recipientType === 'phone',
        });
        if (!gate.ok) {
          const resumeAt = Date.now() + gate.waitMs;
          for (let j = i; j < normalizedRecipients.length; j++) {
            items.push({
              recipient: normalizedRecipients[j],
              recipientType,
              status: 'deferred',
              reason: gate.reason,
              retryAfterMs: gate.waitMs,
              resumeAt,
            });
          }
          break;
        }

        let reservation = null;
        try {
          // KHÔNG nối thêm recipient vào key: buildPreviewReservationKey đã tự hash
          // recipient riêng (normRecip). Nối thêm ở đây vừa thừa vừa đẩy độ dài vượt
          // trần 128 ký tự của hashClientSegment khi client gửi key gần tối đa —
          // baseRequestKey hợp lệ bị từ chối oan.
          const reservationKey = buildPreviewReservationKey({
            channel: 'zalo',
            billingUserId: userId,
            requestKey: baseRequestKey,
            recipient,
          });
          const requestPayload = {
            recipient,
            accountId: account.id,
            message,
            attachments: Array.isArray(templateAttachments) ? templateAttachments : (Array.isArray(req.body?.attachments) ? req.body.attachments : []),
          };
          const requestFingerprint = computeRequestFingerprint(requestPayload);
          reservation = await reserveSendQuota({
            userId: actorUserId,
            roleCode: req.user?.role,
            ownerContextId: userId,
            channel: 'zalo',
            quantity: 1,
            reservationKey,
            requestFingerprint,
            requestPayload,
            sourceType: 'zalo_preview',
          });

          if (reservation.mode === 'enforce' || reservation.mode === 'test_enforce') {
            if (reservation.status === 'consumed') {
              const snapshot = reservation.responseSnapshot || reservation.response_snapshot || {};
              items.push({
                recipient,
                recipientType,
                status: 'success',
                uid: snapshot.uid || null,
                zaloName: snapshot.zaloName || null,
                senderName: String(account.displayName || account.zaloName || account.name || '').trim() || null,
                isReplay: true,
              });
              continue;
            }
            await markSendQuotaSending({ reservationId: reservation.id });
          }
        } catch (quotaErr) {
          if (quotaErr.status === 409 || quotaErr.statusCode === 409 || quotaErr.code === 'CONCURRENT_SEND_IN_PROGRESS' || quotaErr.code === 'IDEMPOTENCY_KEY_REUSED' || quotaErr.code === 'RESERVATION_UNCERTAIN') {
            throw quotaErr;
          }
          if (quotaErr.status === 503 || quotaErr.statusCode === 503 || quotaErr.code === 'SEND_QUOTA_UNAVAILABLE') {
            throw quotaErr;
          }
          items.push({
            recipient,
            recipientType,
            status: 'failed',
            error: quotaErr.message || 'Lỗi kiểm tra hạn mức gửi Zalo',
            errorCode: quotaErr.code || 'QUOTA_ERROR',
            errorCategory: (quotaErr.status === 403 || quotaErr.statusCode === 403 || quotaErr.code === 'SEND_QUOTA_EXCEEDED' || quotaErr.code === 'RESOURCE_LIMIT_EXCEEDED')
              ? 'QUOTA_EXCEEDED'
              : 'SYSTEM_ERROR',
          });
          continue;
        }

        let sent;
        try {
          sent = await campaignZaloSenderService.sendPersonalMessage({
            api,
            recipient,
            recipientType,
            message,
            attachments: preparedAttachments,
          });
        } catch (providerErr) {
          // PR-2 Việc 5 — Zalo báo tra số quá nhiều: khoá tra số cho TÀI KHOẢN này (Map dùng chung
          // với chiến dịch) để chiến dịch đang chạy cùng tài khoản cũng dừng tra số ngay, không chờ
          // tới lần tra số riêng của nó mới phát hiện.
          if (getSharedZaloRateLimiter().isZaloPersonalPhoneLookupRateLimitError(providerErr)) {
            const untilMs = getSharedZaloRateLimiter().scheduleZaloPersonalPhoneLookupCooldown(account.id);
            // PR-3 Việc 2 — ghi xuống CSDL (khuôn campaignRun._persistPhoneLookupCooldown): chỉ ở RAM thì
            // deploy/khởi động lại là mất khoá. Lỗi ghi chỉ log, không làm hỏng request.
            await zaloSettingRepository.setPhoneLookupCooldown(account.id, new Date(untilMs))
              .catch((err) => console.warn(`[ZaloCooldown] không ghi được cooldown account=${account.id}:`, err?.message || err));
          }
          const classified = classifyZaloSendError(providerErr?.message || 'send_failed');
          if (reservation?.id && (reservation.mode === 'enforce' || reservation.mode === 'test_enforce')) {
            try {
              if (classified.isTimeout) {
                await markSendQuotaUncertain({
                  reservationId: reservation.id,
                  failureCode: 'TIMEOUT',
                  reason: classified.label || 'Network timeout',
                });
              } else {
                await releaseSendQuota({
                  reservationId: reservation.id,
                  failureCode: classified.failureCode || classified.category || 'PROVIDER_ERROR',
                  reason: classified.label || providerErr?.message || 'provider_exception',
                });
              }
            } catch (_) {}
          }
          items.push({
            recipient,
            recipientType,
            status: 'failed',
            error: providerErr?.message || 'Lỗi kết nối provider Zalo',
            errorCategory: classified.category,
            errorLabel: classified.label,
          });
          continue;
        }

        if (!isZaloOutboundResultSuccessful(sent)) {
          const mapped = describeZaloOutboundFailure(sent);
          const classified = classifyZaloSendError(sent?.error || mapped.errorLabel, {
            stage: mapped.errorStage,
          });
          if (reservation?.id && (reservation.mode === 'enforce' || reservation.mode === 'test_enforce')) {
            try {
              // Partial: một phần nội dung đã tới máy khách thật. Release ở đây mở
              // lại slot cho retry gửi LẠI TOÀN BỘ — khách nhận trùng phần đã tới.
              // Coi như timeout: giữ 'uncertain' để đối soát tay, không tự retry.
              if (classified.isTimeout || isZaloPartialDeliveryResult(sent)) {
                await markSendQuotaUncertain({
                  reservationId: reservation.id,
                  failureCode: isZaloPartialDeliveryResult(sent) ? 'PARTIAL_DELIVERY' : 'TIMEOUT',
                  reason: classified.label || (isZaloPartialDeliveryResult(sent) ? 'Partial delivery' : 'Network timeout'),
                });
              } else {
                await releaseSendQuota({
                  reservationId: reservation.id,
                  failureCode: classified.failureCode || classified.category || 'PROVIDER_FAILURE',
                  reason: classified.label || mapped.errorLabel || 'zalo_send_failed',
                });
              }
            } catch (_) {}
          }
          items.push({
            recipient,
            recipientType,
            phone: sent.phone || null,
            status: 'failed',
            error: classified.label || mapped.errorLabel,
            errorCategory: classified.category !== 'UNKNOWN' ? classified.category : mapped.errorCategory,
            errorLabel: classified.label || mapped.errorLabel,
            errorHint: classified.hint || null,
            uid: sent.uid || null,
            zaloName: sent.zaloName || null,
            senderName: String(account.displayName || account.zaloName || account.name || '').trim() || null,
            attachments: templateAttachments,
            attachmentsCount: preparedAttachments.length,
          });
        } else {
          // PLAN_GUI_NHANH_ZALO_GIAN_CACH_2026-09-28 PR-1 Việc 3 — production: tracking_token
          // NOT NULL + UNIQUE (bootstrap.sql giống thật). Trước đây truyền null làm INSERT lỗi
          // và bị nuốt ở nhánh shadow (:2670 hiện tại), nên gửi nhanh Zalo cá nhân KHÔNG BAO GIỜ
          // được ghi vào zalo_messages dù usage_logs có ghi nhận.
          const trackingToken = `zpv_${crypto.randomUUID()}`;
          if (reservation?.id && (reservation.mode === 'enforce' || reservation.mode === 'test_enforce')) {
            try {
              await consumeSendQuota({
                reservationId: reservation.id,
                responseSnapshot: sent,
                persistSource: async (txClient) => {
                  const insertedId = await zaloMessageRepository.insertCampaignZaloMessage({
                    campaignId: null,
                    runId: null,
                    customerId: null,
                    nodeId: null,
                    channel: 'zalo_personal',
                    recipientType,
                    recipientValue: recipient,
                    uid: sent.uid || null,
                    groupId: null,
                    accountId: account.id,
                    accountName: String(account.displayName || account.zaloName || account.name || '').trim() || null,
                    messageText: message,
                    trackingToken,
                    trackingBaseUrl: null,
                    trackingMetadata: {
                      status: 'sent',
                      source: 'preview',
                      response: sent.response || null,
                    },
                    isPreview: true,
                    quotaReservationId: reservation.id,
                    workspaceOwnerId: userId,
                    actorUserId,
                  }, txClient);
                  return { sourceKey: `zalo_preview:${insertedId}` };
                },
              });
            } catch (consumeErr) {
              console.warn('[previewSendPersonalMessage] consumeSendQuota error:', consumeErr.message);
              await markSendQuotaUncertain({
                reservationId: reservation.id,
                failureCode: 'CONSUME_DB_FAILED',
              }).catch(() => {});
            }
          } else {
            await this.recordPreviewSendQuota(quota, actorUserId, 'zalo_preview_personal');
            try {
              await zaloMessageRepository.insertCampaignZaloMessage({
                campaignId: null,
                runId: null,
                customerId: null,
                nodeId: null,
                channel: 'zalo_personal',
                recipientType,
                recipientValue: recipient,
                uid: sent.uid || null,
                groupId: null,
                accountId: account.id,
                accountName: String(account.displayName || account.zaloName || account.name || '').trim() || null,
                messageText: message,
                trackingToken,
                trackingBaseUrl: null,
                trackingMetadata: {
                  status: 'sent',
                  source: 'preview',
                  response: sent.response || null,
                },
                isPreview: true,
                workspaceOwnerId: userId,
                actorUserId,
              });
            } catch (logErr) {
              console.error('[ZaloPreview] Log personal message error:', logErr);
            }
          }
          items.push({
            recipient,
            recipientType,
            phone: sent.phone || null,
            status: 'success',
            uid: sent.uid || null,
            zaloName: sent.zaloName || null,
            senderName: String(account.displayName || account.zaloName || account.name || '').trim() || null,
            response: sent.response || null,
            attachments: templateAttachments,
            attachmentsCount: preparedAttachments.length,
          });
        }
      }

      return res.json({
        success: true,
        data: {
          account,
          items,
          meta: {
            attempted: items.length,
            success: items.filter((item) => item.status === 'success').length,
            failed: items.filter((item) => item.status === 'failed').length,
            recipientType,
          },
        },
      });
    } catch (error) {
      console.error('previewSendPersonalMessage error:', error);
      if (error.status === 409 || error.statusCode === 409 || error.code === 'CONCURRENT_SEND_IN_PROGRESS' || error.code === 'IDEMPOTENCY_KEY_REUSED' || error.code === 'RESERVATION_UNCERTAIN') {
        return res.status(409).json({
          success: false,
          code: error.code || 'IDEMPOTENCY_CONFLICT',
          message: error.message,
        });
      }
      if (error.status === 503 || error.statusCode === 503 || error.code === 'SEND_QUOTA_UNAVAILABLE') {
        return res.status(503).json({
          success: false,
          code: error.code || 'SERVICE_UNAVAILABLE',
          message: error.message,
        });
      }
      if (error.status === 403 || error.statusCode === 403 || error.code === 'SEND_QUOTA_EXCEEDED' || error.code === 'RESOURCE_LIMIT_EXCEEDED') {
        return res.status(403).json({
          success: false,
          code: error.code || 'SEND_QUOTA_EXCEEDED',
          message: error.message,
        });
      }
      return res.status(error?.statusCode || error?.status || 400).json({
        success: false,
        message: error?.message || 'Không thể gửi tin nhắn Zalo preview',
        ...(error?.code ? { code: error.code } : {}),
      });
    }
  }

  /**
   * POST /api/zalo/preview/send-friend-request
   * Purpose: Gửi lời mời kết bạn Zalo trong chế độ preview Campaign Builder.
   * Body: { accountId, recipients: string[], message }
   * Response: { success, data: { items, meta } }
   *
   * @param {import('express').Request} req
   * @param {import('express').Response} res
   */
  async previewSendFriendRequest(req, res) {
    try {
      const previewCtx = getWorkspaceContext(req.user);
      const { actorUserId, workspaceOwnerId: userId } = previewCtx;
      const accountId = req.body?.accountId;
      const message = String(req.body?.message || '').trim();
      const recipients = Array.isArray(req.body?.recipients) ? req.body.recipients : [];
      const normalizedRecipients = Array.from(new Set(
        recipients.map((item) => {
          const str = String(item || '').trim();
          if (!str) return '';
          return normalizePhoneForZaloCampaign(str) || str;
        }).filter(Boolean)
      ));
      const quota = await this.assertPreviewSendQuota(req, normalizedRecipients.length);
      const { account, api } = await this.resolvePreviewAccountAndApi({
        userId,
        roleCode: req.user?.role,
        accountId,
        workspaceContext: previewCtx,
      });

      const items = [];

      const rawHeaderKey = req.headers['idempotency-key'] || req.headers['x-idempotency-key'] || req.body?.idempotencyKey || req.body?.requestKey || null;
      const baseRequestKey = resolveRequestIdempotencyKey(rawHeaderKey);

      for (let i = 0; i < normalizedRecipients.length; i++) {
        const phone = normalizedRecipients[i];

        // PR-2 Việc 5 — kết bạn LUÔN tra số (requiresPhoneLookup: true).
        const gate = getSharedZaloRateLimiter().tryAcquireOutboundSlot({
          accountId: account.id,
          channel: 'zalo_friend_request',
          accountHint: account,
          requiresPhoneLookup: true,
        });
        if (!gate.ok) {
          const resumeAt = Date.now() + gate.waitMs;
          for (let j = i; j < normalizedRecipients.length; j++) {
            items.push({
              phone: normalizedRecipients[j],
              status: 'deferred',
              reason: gate.reason,
              retryAfterMs: gate.waitMs,
              resumeAt,
            });
          }
          break;
        }

        let reservation = null;
        try {
          // KHÔNG nối thêm phone vào key: buildPreviewReservationKey đã tự hash
          // recipient riêng. Nối thêm ở đây vừa thừa vừa đẩy độ dài vượt trần 128
          // ký tự của hashClientSegment khi client gửi key gần tối đa.
          const reservationKey = buildPreviewReservationKey({
            channel: 'zalo',
            billingUserId: userId,
            requestKey: baseRequestKey,
            recipient: phone,
          });
          const requestPayload = {
            recipient: phone,
            accountId: account.id,
            message,
          };
          const requestFingerprint = computeRequestFingerprint(requestPayload);
          reservation = await reserveSendQuota({
            userId: actorUserId,
            roleCode: req.user?.role,
            ownerContextId: userId,
            channel: 'zalo',
            quantity: 1,
            reservationKey,
            requestFingerprint,
            requestPayload,
            sourceType: 'zalo_preview',
          });

          if (reservation.mode === 'enforce' || reservation.mode === 'test_enforce') {
            if (reservation.status === 'consumed') {
              const snapshot = reservation.responseSnapshot || reservation.response_snapshot || {};
              items.push({
                phone,
                status: 'success',
                uid: snapshot.uid || null,
                response: snapshot.response || null,
                isReplay: true,
              });
              continue;
            }
            await markSendQuotaSending({ reservationId: reservation.id });
          }
        } catch (quotaErr) {
          if (quotaErr.status === 409 || quotaErr.statusCode === 409 || quotaErr.code === 'CONCURRENT_SEND_IN_PROGRESS' || quotaErr.code === 'IDEMPOTENCY_KEY_REUSED' || quotaErr.code === 'RESERVATION_UNCERTAIN') {
            throw quotaErr;
          }
          if (quotaErr.status === 503 || quotaErr.statusCode === 503 || quotaErr.code === 'SEND_QUOTA_UNAVAILABLE') {
            throw quotaErr;
          }
          items.push({
            phone,
            status: 'failed',
            error: quotaErr.message || 'Lỗi kiểm tra hạn mức gửi Zalo',
            errorCode: quotaErr.code || 'QUOTA_ERROR',
            errorCategory: (quotaErr.status === 403 || quotaErr.statusCode === 403 || quotaErr.code === 'SEND_QUOTA_EXCEEDED' || quotaErr.code === 'RESOURCE_LIMIT_EXCEEDED')
              ? 'QUOTA_EXCEEDED'
              : 'SYSTEM_ERROR',
          });
          continue;
        }

        let sent;
        try {
          sent = await campaignZaloSenderService.sendFriendRequest({
            api,
            phone,
            message,
          });
        } catch (error) {
          // PR-2 Việc 5 — Zalo báo tra số quá nhiều: khoá tra số cho tài khoản này, dùng chung Map
          // với chiến dịch để chiến dịch cùng tài khoản cũng dừng tra số ngay.
          if (getSharedZaloRateLimiter().isZaloPersonalPhoneLookupRateLimitError(error)) {
            const untilMs = getSharedZaloRateLimiter().scheduleZaloPersonalPhoneLookupCooldown(account.id);
            // PR-3 Việc 2 — ghi xuống CSDL (khuôn campaignRun._persistPhoneLookupCooldown), lỗi ghi chỉ log.
            await zaloSettingRepository.setPhoneLookupCooldown(account.id, new Date(untilMs))
              .catch((err) => console.warn(`[ZaloCooldown] không ghi được cooldown account=${account.id}:`, err?.message || err));
          }
          const classified = classifyZaloSendError(error?.message || 'friend_request_failed');
          if (reservation?.id && (reservation.mode === 'enforce' || reservation.mode === 'test_enforce')) {
            try {
              if (classified.isTimeout) {
                await markSendQuotaUncertain({
                  reservationId: reservation.id,
                  failureCode: 'TIMEOUT',
                  reason: classified.label || 'Network timeout',
                });
              } else {
                await releaseSendQuota({
                  reservationId: reservation.id,
                  failureCode: classified.failureCode || classified.category || 'PROVIDER_ERROR',
                  reason: classified.label || error?.message || 'friend_request_failed',
                });
              }
            } catch (_) {}
          }
          items.push({
            phone,
            status: 'failed',
            error: error?.message || 'Không thể gửi lời mời kết bạn',
            errorCategory: classified.category,
          });
          continue;
        }

        // PR-3 Việc 1 — token duy nhất mỗi người nhận (cột tracking_token UNIQUE NOT NULL).
        const friendTrackingToken = `zpv_${crypto.randomUUID()}`;
        const friendAccountName = String(account.displayName || account.zaloName || account.name || '').trim() || null;
        if (reservation?.id && (reservation.mode === 'enforce' || reservation.mode === 'test_enforce')) {
          try {
            await consumeSendQuota({
              reservationId: reservation.id,
              responseSnapshot: sent,
              persistSource: async (txClient) => {
                const insertedId = await zaloMessageRepository.insertCampaignZaloMessage({
                  campaignId: null,
                  runId: null,
                  customerId: null,
                  nodeId: null,
                  channel: 'zalo_friend_request',
                  recipientType: 'phone',
                  recipientValue: phone,
                  uid: sent.uid || null,
                  groupId: null,
                  accountId: account.id,
                  accountName: friendAccountName,
                  messageText: message,
                  trackingToken: friendTrackingToken,
                  trackingBaseUrl: null,
                  trackingMetadata: {
                    status: 'sent',
                    source: 'preview',
                    response: sent.response || null,
                  },
                  isPreview: true,
                  quotaReservationId: reservation.id,
                  workspaceOwnerId: userId,
                  actorUserId,
                }, txClient);
                return { sourceKey: `zalo_preview:${insertedId}` };
              },
            });
          } catch (consumeErr) {
            console.warn('[previewSendFriendRequest] consumeSendQuota error:', consumeErr.message);
            await markSendQuotaUncertain({
              reservationId: reservation.id,
              failureCode: 'CONSUME_DB_FAILED',
            }).catch(() => {});
          }
        } else {
          await this.recordPreviewSendQuota(quota, actorUserId, 'zalo_preview_friend_request');
          try {
            await zaloMessageRepository.insertCampaignZaloMessage({
              campaignId: null,
              runId: null,
              customerId: null,
              nodeId: null,
              channel: 'zalo_friend_request',
              recipientType: 'phone',
              recipientValue: phone,
              uid: sent.uid || null,
              groupId: null,
              accountId: account.id,
              accountName: friendAccountName,
              messageText: message,
              trackingToken: friendTrackingToken,
              trackingBaseUrl: null,
              trackingMetadata: {
                status: 'sent',
                source: 'preview',
                response: sent.response || null,
              },
              isPreview: true,
              workspaceOwnerId: userId,
              actorUserId,
            });
          } catch (logErr) {
            console.error('[ZaloPreview] Log friend request error:', logErr);
          }
        }

        items.push({
          phone,
          status: 'success',
          uid: sent.uid || null,
          response: sent.response || null,
        });
      }

      return res.json({
        success: true,
        data: {
          account,
          items,
          meta: {
            attempted: items.length,
            success: items.filter((item) => item.status === 'success').length,
            failed: items.filter((item) => item.status === 'failed').length,
          },
        },
      });
    } catch (error) {
      console.error('previewSendFriendRequest error:', error);
      if (error.status === 409 || error.statusCode === 409 || error.code === 'CONCURRENT_SEND_IN_PROGRESS' || error.code === 'IDEMPOTENCY_KEY_REUSED' || error.code === 'RESERVATION_UNCERTAIN') {
        return res.status(409).json({
          success: false,
          code: error.code || 'IDEMPOTENCY_CONFLICT',
          message: error.message,
        });
      }
      if (error.status === 503 || error.statusCode === 503 || error.code === 'SEND_QUOTA_UNAVAILABLE') {
        return res.status(503).json({
          success: false,
          code: error.code || 'SERVICE_UNAVAILABLE',
          message: error.message,
        });
      }
      if (error.status === 403 || error.statusCode === 403 || error.code === 'SEND_QUOTA_EXCEEDED' || error.code === 'RESOURCE_LIMIT_EXCEEDED') {
        return res.status(403).json({
          success: false,
          code: error.code || 'SEND_QUOTA_EXCEEDED',
          message: error.message,
        });
      }
      return res.status(error?.statusCode || error?.status || 400).json({
        success: false,
        message: error?.message || 'Không thể gửi lời mời kết bạn preview',
        ...(error?.code ? { code: error.code } : {}),
      });
    }
  }

  /**
   * POST /api/zalo/preview/send-group
   * Purpose: Gửi tin nhắn vào nhóm Zalo trong chế độ preview Campaign Builder.
   * Body: { accountId, groupIds: string[], message, attachments?: object[] }
   * Response: { success, data: { items, meta } }
   *
   * @param {import('express').Request} req
   * @param {import('express').Response} res
   */
  async previewSendGroupMessage(req, res) {
    try {
      const previewCtx = getWorkspaceContext(req.user);
      const { actorUserId, workspaceOwnerId: userId } = previewCtx;
      const accountId = req.body?.accountId;
      const message = String(req.body?.message || '').trim();
      const groupIds = Array.isArray(req.body?.groupIds) ? req.body.groupIds : [];
      const templateAttachments = Array.isArray(req.body?.attachments) ? req.body.attachments : [];
      const normalizedGroupIds = Array.from(new Set(
        groupIds.map((item) => String(item || '').trim()).filter(Boolean)
      ));
      const quota = await this.assertPreviewSendQuota(req, normalizedGroupIds.length);
      const { account, api } = await this.resolvePreviewAccountAndApi({
        userId,
        roleCode: req.user?.role,
        accountId,
        workspaceContext: previewCtx,
      });
      const groupIdSet = await campaignZaloSenderService.getAllGroupIdSet(api);
      /**
       * Chuẩn bị attachment một lần để preview nhiều nhóm dùng chung,
       * tránh đọc lại cùng một file cho từng group gửi thử.
       */
      const preparedAttachments = await campaignZaloSenderService.prepareZaloAttachmentSources(
        templateAttachments,
        { ownerUserId: userId }
      );

      const items = [];

      const rawGroupHeaderKey = req.headers['idempotency-key'] || req.headers['x-idempotency-key'] || req.body?.idempotencyKey || req.body?.requestKey || null;
      const baseGroupRequestKey = resolveRequestIdempotencyKey(rawGroupHeaderKey);

      for (let i = 0; i < normalizedGroupIds.length; i++) {
        const groupId = normalizedGroupIds[i];

        // PR-2 Việc 5 — nhóm gửi thẳng theo groupId, không tra số (requiresPhoneLookup: false).
        const gate = getSharedZaloRateLimiter().tryAcquireOutboundSlot({
          accountId: account.id,
          channel: 'zalo_group',
          accountHint: account,
          requiresPhoneLookup: false,
        });
        if (!gate.ok) {
          const resumeAt = Date.now() + gate.waitMs;
          for (let j = i; j < normalizedGroupIds.length; j++) {
            items.push({
              groupId: normalizedGroupIds[j],
              status: 'deferred',
              reason: gate.reason,
              retryAfterMs: gate.waitMs,
              resumeAt,
            });
          }
          break;
        }

        let reservation = null;
        try {
          // KHÔNG nối thêm groupId vào key: buildPreviewReservationKey đã tự hash
          // recipient riêng. Nối thêm ở đây vừa thừa vừa đẩy độ dài vượt trần 128
          // ký tự của hashClientSegment khi client gửi key gần tối đa.
          const reservationKey = buildPreviewReservationKey({
            channel: 'zalo',
            billingUserId: userId,
            requestKey: baseGroupRequestKey,
            recipient: groupId,
          });
          const requestPayload = {
            recipient: groupId,
            accountId: account.id,
            message,
            attachments: Array.isArray(templateAttachments) ? templateAttachments : (Array.isArray(req.body?.attachments) ? req.body.attachments : []),
          };
          const requestFingerprint = computeRequestFingerprint(requestPayload);
          reservation = await reserveSendQuota({
            userId: actorUserId,
            roleCode: req.user?.role,
            ownerContextId: userId,
            channel: 'zalo',
            quantity: 1,
            reservationKey,
            requestFingerprint,
            requestPayload,
            sourceType: 'zalo_preview',
          });

          if (reservation.mode === 'enforce' || reservation.mode === 'test_enforce') {
            if (reservation.status === 'consumed') {
              const snapshot = reservation.responseSnapshot || reservation.response_snapshot || {};
              items.push({
                groupId,
                status: 'success',
                response: snapshot.response || null,
                attachments: templateAttachments,
                attachmentsCount: preparedAttachments.length,
                isReplay: true,
              });
              continue;
            }
            await markSendQuotaSending({ reservationId: reservation.id });
          }
        } catch (quotaErr) {
          if (quotaErr.status === 409 || quotaErr.statusCode === 409 || quotaErr.code === 'CONCURRENT_SEND_IN_PROGRESS' || quotaErr.code === 'IDEMPOTENCY_KEY_REUSED' || quotaErr.code === 'RESERVATION_UNCERTAIN') {
            throw quotaErr;
          }
          if (quotaErr.status === 503 || quotaErr.statusCode === 503 || quotaErr.code === 'SEND_QUOTA_UNAVAILABLE') {
            throw quotaErr;
          }
          items.push({
            groupId,
            status: 'failed',
            error: quotaErr.message || 'Lỗi kiểm tra hạn mức gửi Zalo',
            errorCode: quotaErr.code || 'QUOTA_ERROR',
            errorCategory: (quotaErr.status === 403 || quotaErr.statusCode === 403 || quotaErr.code === 'SEND_QUOTA_EXCEEDED' || quotaErr.code === 'RESOURCE_LIMIT_EXCEEDED')
              ? 'QUOTA_EXCEEDED'
              : 'SYSTEM_ERROR',
          });
          continue;
        }

        let sent;
        try {
          if (groupIdSet.size > 0 && !groupIdSet.has(groupId)) {
            throw new Error(`Không tìm thấy nhóm ${groupId} trong tài khoản hiện tại`);
          }
          sent = await campaignZaloSenderService.sendGroupMessage({
            api,
            groupId,
            message,
            attachments: preparedAttachments,
          });
        } catch (error) {
          const classified = classifyZaloSendError(error, { stage: 'send' });
          if (reservation?.id && (reservation.mode === 'enforce' || reservation.mode === 'test_enforce')) {
            try {
              if (classified.isTimeout) {
                await markSendQuotaUncertain({
                  reservationId: reservation.id,
                  failureCode: 'TIMEOUT',
                  reason: classified.label || 'Network timeout',
                });
              } else {
                await releaseSendQuota({
                  reservationId: reservation.id,
                  failureCode: classified.failureCode || classified.category || 'PROVIDER_ERROR',
                  reason: classified.label || error?.message || 'zalo_group_exception',
                });
              }
            } catch (_) {}
          }
          items.push({
            groupId,
            status: 'failed',
            error: error?.message || 'Không thể gửi tin nhắn nhóm',
            errorCategory: classified.category,
            errorLabel: classified.label,
            attachments: templateAttachments,
            attachmentsCount: preparedAttachments.length,
          });
          continue;
        }

        if (!isZaloOutboundResultSuccessful(sent)) {
          const mapped = describeZaloOutboundFailure(sent);
          const classified = classifyZaloSendError(sent?.error || mapped.errorLabel, {
            stage: mapped.errorStage,
          });
          if (reservation?.id && (reservation.mode === 'enforce' || reservation.mode === 'test_enforce')) {
            try {
              // Partial: một phần nội dung đã tới nhóm thật. Release ở đây mở lại
              // slot cho retry gửi LẠI TOÀN BỘ — nhóm nhận trùng phần đã tới. Coi
              // như timeout: giữ 'uncertain' để đối soát tay, không tự retry.
              if (classified.isTimeout || isZaloPartialDeliveryResult(sent)) {
                await markSendQuotaUncertain({
                  reservationId: reservation.id,
                  failureCode: isZaloPartialDeliveryResult(sent) ? 'PARTIAL_DELIVERY' : 'TIMEOUT',
                  reason: classified.label || (isZaloPartialDeliveryResult(sent) ? 'Partial delivery' : 'Network timeout'),
                });
              } else {
                await releaseSendQuota({
                  reservationId: reservation.id,
                  failureCode: classified.failureCode || classified.category || 'PROVIDER_FAILURE',
                  reason: classified.label || mapped.errorLabel || 'zalo_group_send_failed',
                });
              }
            } catch (_) {}
          }
          items.push({
            groupId,
            status: 'failed',
            error: mapped.errorLabel,
            errorCategory: mapped.errorCategory,
            errorLabel: mapped.errorLabel,
            attachments: templateAttachments,
            attachmentsCount: preparedAttachments.length,
          });
        } else {
          // PR-3 Việc 1 — token duy nhất mỗi nhóm nhận (cột tracking_token UNIQUE NOT NULL).
          const groupTrackingToken = `zpv_${crypto.randomUUID()}`;
          const groupAccountName = String(account.displayName || account.zaloName || account.name || '').trim() || null;
          if (reservation?.id && (reservation.mode === 'enforce' || reservation.mode === 'test_enforce')) {
            try {
              await consumeSendQuota({
                reservationId: reservation.id,
                responseSnapshot: sent,
                persistSource: async (txClient) => {
                  const insertedId = await zaloMessageRepository.insertCampaignZaloMessage({
                    campaignId: null,
                    runId: null,
                    customerId: null,
                    nodeId: null,
                    channel: 'zalo_group',
                    recipientType: 'group',
                    recipientValue: groupId,
                    uid: null,
                    groupId,
                    accountId: account.id,
                    accountName: groupAccountName,
                    messageText: message,
                    trackingToken: groupTrackingToken,
                    trackingBaseUrl: null,
                    trackingMetadata: {
                      status: 'sent',
                      source: 'preview',
                      response: sent.response || null,
                    },
                    isPreview: true,
                    quotaReservationId: reservation.id,
                    workspaceOwnerId: userId,
                    actorUserId,
                  }, txClient);
                  return { sourceKey: `zalo_preview:${insertedId}` };
                },
              });
            } catch (consumeErr) {
              console.warn('[previewSendGroupMessage] consumeSendQuota error:', consumeErr.message);
              await markSendQuotaUncertain({
                reservationId: reservation.id,
                failureCode: 'CONSUME_DB_FAILED',
              }).catch(() => {});
            }
          } else {
            await this.recordPreviewSendQuota(quota, actorUserId, 'zalo_preview_group');
            try {
              await zaloMessageRepository.insertCampaignZaloMessage({
                campaignId: null,
                runId: null,
                customerId: null,
                nodeId: null,
                channel: 'zalo_group',
                recipientType: 'group',
                recipientValue: groupId,
                uid: null,
                groupId,
                accountId: account.id,
                accountName: groupAccountName,
                messageText: message,
                trackingToken: groupTrackingToken,
                trackingBaseUrl: null,
                trackingMetadata: {
                  status: 'sent',
                  source: 'preview',
                  response: sent.response || null,
                },
                isPreview: true,
                workspaceOwnerId: userId,
                actorUserId,
              });
            } catch (logErr) {
              console.error('[ZaloPreview] Log group message error:', logErr);
            }
          }
          items.push({
            groupId,
            status: 'success',
            response: sent.response || null,
            attachments: templateAttachments,
            attachmentsCount: preparedAttachments.length,
          });
        }
      }

      return res.json({
        success: true,
        data: {
          account,
          items,
          meta: {
            attempted: items.length,
            success: items.filter((item) => item.status === 'success').length,
            failed: items.filter((item) => item.status === 'failed').length,
          },
        },
      });
    } catch (error) {
      console.error('previewSendGroupMessage error:', error);
      if (error.status === 409 || error.statusCode === 409 || error.code === 'CONCURRENT_SEND_IN_PROGRESS' || error.code === 'IDEMPOTENCY_KEY_REUSED' || error.code === 'RESERVATION_UNCERTAIN') {
        return res.status(409).json({
          success: false,
          code: error.code || 'IDEMPOTENCY_CONFLICT',
          message: error.message,
        });
      }
      if (error.status === 503 || error.statusCode === 503 || error.code === 'SEND_QUOTA_UNAVAILABLE') {
        return res.status(503).json({
          success: false,
          code: error.code || 'SERVICE_UNAVAILABLE',
          message: error.message,
        });
      }
      if (error.status === 403 || error.statusCode === 403 || error.code === 'SEND_QUOTA_EXCEEDED' || error.code === 'RESOURCE_LIMIT_EXCEEDED') {
        return res.status(403).json({
          success: false,
          code: error.code || 'SEND_QUOTA_EXCEEDED',
          message: error.message,
        });
      }
      return res.status(error?.statusCode || error?.status || 400).json({
        success: false,
        message: error?.message || 'Không thể gửi tin nhắn nhóm preview',
        ...(error?.code ? { code: error.code } : {}),
      });
    }
  }

  /**
   * GET /api/zalo/preview/friends
   * Purpose: Lấy danh sách bạn bè từ tài khoản Zalo đã chọn.
   * Query: { accountId, count?, page? }
   * Response: { success, data: { items } }
   *
   * @param {import('express').Request} req
   * @param {import('express').Response} res
   */
  async previewGetAllFriends(req, res) {
    try {
      const previewCtx = getWorkspaceContext(req.user);
      const { workspaceOwnerId: userId } = previewCtx;
      const accountId = req.query?.accountId;
      const count = Number.isFinite(parseInt(req.query?.count, 10))
        ? parseInt(req.query.count, 10)
        : undefined;
      const page = Number.isFinite(parseInt(req.query?.page, 10))
        ? parseInt(req.query.page, 10)
        : undefined;
      const { account, api } = await this.resolvePreviewAccountAndApi({
        userId,
        roleCode: req.user?.role,
        accountId,
        workspaceContext: previewCtx,
      });
      const friendItems = await campaignZaloSenderService.getAllFriendsWithRetry(api, count, page);
      const items = await campaignZaloSenderService.normalizeFriendsWithProfileLookup(api, friendItems);
      return res.json({
        success: true,
        data: {
          account,
          items,
          meta: {
            totalItems: items.length,
          },
        },
      });
    } catch (error) {
      console.error('previewGetAllFriends error:', error);
      if (isZaloAccountNotAssignedError(error)) {
        return res.status(403).json({ success: false, message: error.message, code: error.code });
      }
      return res.status(400).json({
        success: false,
        message: error?.message || 'Không thể tải danh sách bạn bè Zalo',
      });
    }
  }

  /**
   * GET /api/zalo/preview/groups
   * Purpose: Lấy danh sách nhóm (id + tên nhóm) từ tài khoản Zalo đã chọn.
   * Query: { accountId }
   * Response: { success, data: { items } }
   *
   * @param {import('express').Request} req
   * @param {import('express').Response} res
   */
  async previewGetAllGroups(req, res) {
    try {
      const previewCtx = getWorkspaceContext(req.user);
      const { workspaceOwnerId: userId } = previewCtx;
      const accountId = req.query?.accountId;
      const { account, api } = await this.resolvePreviewAccountAndApi({
        userId,
        roleCode: req.user?.role,
        accountId,
        workspaceContext: previewCtx,
      });
      const groupResp = await campaignZaloSenderService.getAllGroupsWithRetry(api);
      const baseItems = campaignZaloSenderService.extractGroupsFromResponse(groupResp);
      const items = await campaignZaloSenderService.enrichGroupNames(api, baseItems);
      return res.json({
        success: true,
        data: {
          account,
          items,
          meta: {
            totalItems: items.length,
            version: String(groupResp?.version || ''),
          },
        },
      });
    } catch (error) {
      console.error('previewGetAllGroups error:', error);
      if (isZaloAccountNotAssignedError(error)) {
        return res.status(403).json({ success: false, message: error.message, code: error.code });
      }
      return res.status(400).json({
        success: false,
        message: error?.message || 'Không thể tải danh sách nhóm Zalo',
      });
    }
  }
}

export default new ZaloSettingsController();
