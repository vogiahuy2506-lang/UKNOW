import axios from 'axios';
import React from 'react';
import toast from 'react-hot-toast';
import { getStoredLocale } from '../utils/i18n';
// Không import tĩnh `en.js` ở đây: nó sẽ kéo cả từ điển tiếng Anh (~470 KB) vào chunk chính dù I18nProvider đã nạp lười.
// Tra từ điển ĐÃ NẠP; locale `en` mà `en` chưa nạp kịp thì rơi về tiếng Việt.
import { getLoadedDictionary } from '../i18n/englishDictionary';
import { notifyStorageQuotaRefresh } from '../features/storage/storageEvents';
import { isNativeApp } from '../utils/nativePlatform';
import { getAppOrigin } from '../utils/hostMode';

const rawApiUrl = import.meta.env.VITE_API_URL || '/api';
const API_URL =
  isNativeApp() && rawApiUrl.startsWith('/')
    ? `${getAppOrigin()}${rawApiUrl}`
    : rawApiUrl;

// Injected by authStore after it is created. Keeping this dependency one-way
// prevents the authStore <-> api ES module cycle, which can surface as a TDZ
// error in production bundles.
let authStore = null;
export const setAuthStore = (store) => {
  authStore = store;
};

// Request deduplication - prevent duplicate concurrent requests
const pendingRequests = new Map();
// Signal do CHÍNH interceptor này tạo (request có khử trùng). Request người gọi tự truyền `signal` thì
// không nằm trong đây → không khử trùng, và khi nó xong cũng không được xoá sổ của request khác.
const dedupeOwnedSignals = new WeakSet();

const getRequestKey = (config) => {
  return `${config.method || 'GET'}:${config.url}:${JSON.stringify(config.params || {})}`;
};

// Chỉ xoá khoá khi nó CÒN trỏ tới đúng lượt đang dọn. Lượt cũ bị lượt mới huỷ cũng đi qua đây (response
// interceptor nhận CanceledError): lúc đó khoá đã trỏ sang controller của lượt MỚI — xoá luôn thì lượt thứ ba
// cùng khoá không còn thấy lượt thứ hai để huỷ.
const cleanupRequest = (config) => {
  const key = getRequestKey(config);
  if (pendingRequests.get(key)?.signal === config.signal) {
    pendingRequests.delete(key);
  }
};

const DEFAULT_TIMEOUT_MS = 10000;
// Backend nhận tới 100 MB/tệp; tệp vài MB qua Cloudflare đã dễ vượt 10 giây mặc định.
const UPLOAD_TIMEOUT_MS = 5 * 60 * 1000;

// Upload (FormData) KHÔNG khử trùng: khoá chỉ gồm method+url+params, không có body, nên chọn nhiều
// tệp cùng lúc (Promise.all nhiều POST /uploads/temp) thì lượt sau huỷ lượt trước — chỉ tệp cuối
// lên server, giao diện báo "Tải tệp lên thất bại" (sếp đính kèm ảnh + PDF + DOCX 14/09).
const isUploadRequest = (config) =>
  typeof FormData !== 'undefined' && config?.data instanceof FormData;

// Chỉ lệnh ĐỌC (GET) mới khử trùng: bỏ lượt cũ vì lượt mới sẽ trả kết quả mới hơn. Lệnh GHI (POST/PUT/PATCH/
// DELETE) khoá cũng không có body, nên hai lệnh cùng URL khác nội dung (Promise.all lưu nhiều mục, hai thao tác
// liền nhau) bị lượt sau huỷ lượt trước — người gọi nhận CanceledError dù server có thể đã xử lý. Huỷ phía
// client cũng không chống được bấm-đúp, nên với lệnh ghi nó chỉ có hại. axios hạ method về chữ thường;
// thiếu method = get.
const isDedupableRequest = (config) =>
  String(config?.method || 'get').toLowerCase() === 'get';

const api = axios.create({
  baseURL: API_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: DEFAULT_TIMEOUT_MS,
  withCredentials: true,
});
// Add delete method
api.delete = (url, config) => api({ method: 'DELETE', url, ...config });

const AUTH_ENDPOINTS = [
  '/auth/login',
  '/auth/google-login',
  '/auth/2fa/verify',
  '/auth/register',
  '/auth/refresh-token',
  '/auth/logout',
];
let isForcingLogout = false;
let refreshPromise = null;

/**
 * Đọc token từ storage — ưu tiên localStorage, fallback sessionStorage.
 * Đồng bộ với authStore để hỗ trợ cả 2 chế độ remember me.
 * @param {string} key
 * @returns {string|null}
 */
const getStoredToken = (key) => localStorage.getItem(key) || sessionStorage.getItem(key);

/**
 * Lưu token vào đúng storage đang chứa key hiện tại.
 * Nếu key chưa tồn tại ở đâu, mặc định lưu sessionStorage.
 * @param {string} key
 * @param {string} value
 */
const updateStoredToken = (key, value) => {
  if (localStorage.getItem(key) !== null) {
    localStorage.setItem(key, value);
  } else {
    sessionStorage.setItem(key, value);
  }
};

const refreshAccessToken = () => {
  if (!refreshPromise) {
    refreshPromise = axios
      .post(`${API_URL}/auth/refresh-token`, {}, { withCredentials: true })
      .then((response) => {
        const { accessToken } = response.data.data;
        updateStoredToken('accessToken', accessToken);
        return accessToken;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }

  return refreshPromise;
};

/**
 * Kiểm tra request có thuộc nhóm endpoint auth hay không.
 * Dùng để tránh redirect vòng lặp khi đang ở trang đăng nhập/đăng ký.
 * @param {string | undefined} requestUrl URL tương đối hoặc tuyệt đối của request
 * @returns {boolean} true nếu là auth endpoint
 */
const isAuthEndpointRequest = (requestUrl) => {
  if (!requestUrl) return false;
  return AUTH_ENDPOINTS.some((endpoint) => requestUrl.includes(endpoint));
};

/**
 * Đồng bộ trạng thái đăng xuất khi phiên không còn hợp lệ.
 * @returns {Promise<void>}
 */
const forceLogoutAndRedirect = async () => {
  if (isForcingLogout) return;
  isForcingLogout = true;
  try {
    // Dọn local auth state khi interceptor bắt phiên hết hạn, không gọi lại API logout
    // để tránh vòng lặp 401 -> logout -> 401 -> logout.
    await authStore?.getState().logout({ skipServer: true });
  } catch {
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
    sessionStorage.removeItem('accessToken');
    sessionStorage.removeItem('refreshToken');
  }

  if (window.location.pathname !== '/login') {
    window.location.href = '/login';
  }
};

// Request interceptor
api.interceptors.request.use(
  (config) => {
    if (isUploadRequest(config)) {
      if (config.timeout === DEFAULT_TIMEOUT_MS) config.timeout = UPLOAD_TIMEOUT_MS;
    } else if (!isDedupableRequest(config)) {
      // Lệnh ghi đi thẳng: không đăng ký vào pendingRequests, không gắn signal của interceptor.
    } else if (config.signal && !dedupeOwnedSignals.has(config.signal)) {
      // (Signal do CHÍNH interceptor tạo — config được thử lại sau 401 — không tính: vẫn khử trùng như thường.)
      // Người gọi tự quản việc huỷ (vd modal huỷ khi đóng). Trước đây dòng `config.signal = controller.signal`
      // bên dưới GHI ĐÈ signal này nên nó bị vứt, và request bị lượt trùng cùng URL huỷ ngầm — danh sách
      // tài khoản Zalo trong node builder rỗng vì đúng chuyện đó. Tôn trọng signal, không khử trùng.
    } else {
      // Request deduplication - cancel duplicate in-flight requests
      const key = getRequestKey(config);
      if (pendingRequests.has(key)) {
        const controller = pendingRequests.get(key);
        controller.abort();
        pendingRequests.delete(key);
      }

      const controller = new AbortController();
      config.signal = controller.signal;
      dedupeOwnedSignals.add(controller.signal);
      pendingRequests.set(key, controller);
    }

    const token = getStoredToken('accessToken');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }

    // Tự động gắn X-Owner-Context khi user đang ở ngữ cảnh employee.
    // `skipOwnerContext: true` (người gọi tự đặt trong config) bỏ qua bước này: chuông thông báo và tuỳ chọn thông báo
    // thuộc về NGƯỜI đăng nhập chứ không thuộc không gian làm việc, và gắn header sẽ khiến authMiddleware trả 403
    // (EMPLOYEE_LOCKED / INVALID_CONTEXT) khi nhân viên bị khoá ở công ty đó — làm chuông câm đúng lúc cần báo.
    if (!config.skipOwnerContext) {
      const { activeContext } = authStore?.getState() || {};
      if (activeContext?.type === 'employee' && activeContext.ownerId) {
        config.headers['X-Owner-Context'] = String(activeContext.ownerId);
      }
    }

    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

const getLimitReachedLabel = () => {
  const tr = getLoadedDictionary(getStoredLocale());
  return tr?.plans?.upgrade || 'Nâng cấp';
};

// Response interceptor
api.interceptors.response.use(
  (response) => {
    // Clean up pending request on success (upload không đăng ký nên không xoá nhầm lượt khác cùng khoá)
    if (dedupeOwnedSignals.has(response.config?.signal)) {
      cleanupRequest(response.config);
    }
    return response;
  },
  async (error) => {
    // Clean up pending request on error
    if (error.config && dedupeOwnedSignals.has(error.config.signal)) {
      cleanupRequest(error.config);
    }

    // Map server message và storage error codes vào Error.message để toast/UI hiện câu tiếng Việt rõ nghĩa
    const serverCode = error.response?.data?.code;
    const tr = getLoadedDictionary(getStoredLocale());

    if (serverCode === 'STORAGE_QUOTA_EXCEEDED') {
      error.message = tr?.storageQuota?.quotaExceededServer || 'Workspace đã dùng hết dung lượng lưu trữ. Hãy xoá bớt tệp cũ hoặc nâng gói.';
      try {
        notifyStorageQuotaRefresh();
      } catch {
        // ignore
      }
    } else if (serverCode === 'STORAGE_CAPACITY_PROTECTED') {
      error.message = tr?.storageQuota?.capacityProtectedServer || 'Hệ thống lưu trữ máy chủ đang bảo vệ dung lượng. Vui lòng thử lại sau ít phút.';
    } else if (serverCode === 'STORAGE_CAPACITY_UNKNOWN') {
      error.message = tr?.storageQuota?.capacityUnknownServer || 'Không thể xác định dung lượng lưu trữ hệ thống. Vui lòng thử lại sau.';
    } else {
      const serverMessage = error.response?.data?.message;
      if (typeof serverMessage === 'string' && serverMessage.trim()) {
        error.message = serverMessage;
      }
    }

    const originalRequest = error.config;
    const statusCode = error.response?.status;
    const requestUrl = originalRequest?.url;
    const isAuthRequest = isAuthEndpointRequest(requestUrl);

    // Khi server báo đạt giới hạn tài nguyên → show upgrade toast toàn app
    // Bao gồm: limitReached, upgradeRequired, RESOURCE_LIMIT_EXCEEDED, INSUFFICIENT_CREDITS
    const errorData = error.response?.data;
    const isLimitError =
      errorData?.limitReached ||
      errorData?.upgradeRequired ||
      errorData?.code === 'RESOURCE_LIMIT_EXCEEDED' ||
      errorData?.code === 'INSUFFICIENT_CREDITS';
    if (isLimitError) {
      const msg = errorData.message;
      toast.custom(
        (tst) => React.createElement(
          'div',
          {
            style: {
              display: 'flex', flexDirection: 'column', gap: 6,
              background: '#fff', borderRadius: 8, padding: '12px 16px',
              boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
              opacity: tst.visible ? 1 : 0, transition: 'opacity 0.2s',
            },
          },
          React.createElement('p', { style: { fontSize: 14, color: '#1f2937', margin: 0 } }, msg),
          React.createElement(
            'button',
            {
              onClick: () => {
                toast.dismiss(tst.id);
                const isEmployee = authStore?.getState().activeContext?.type === 'employee';
                window.location.href = isEmployee ? '/pricing' : '/app/billing';
              },
              style: {
                alignSelf: 'flex-start', fontSize: 12, fontWeight: 600,
                color: '#f97316', background: 'none', border: 'none',
                cursor: 'pointer', padding: 0,
              },
            },
            `${getLimitReachedLabel()} →`
          )
        ),
        // `id` cố định để react-hot-toast THAY THẾ toast cũ thay vì xếp chồng.
        // Thao tác hàng loạt (ví dụ "Lưu tất cả template") gọi API nhiều lần, mỗi lần
        // vượt hạn mức là một lỗi — không có id thì N lỗi giống hệt nhau sinh N toast,
        // mỗi cái sống 8 giây, che kín màn hình. Đã xảy ra thật ngày 25/08/2026.
        // Khoá theo nội dung: hai loại hạn mức khác nhau vẫn hiện được riêng.
        { id: `limit-${msg}`, duration: 8000 }
      );
      error._upgradeToastShown = true;
      return Promise.reject(error);
    }

    // Cổng khoá gói hết hạn (PLAN_CONG_KHOA_GOI_HET_HAN_2026-10-11): `requireActivePlan` trả 403 PLAN_EXPIRED /
    // NO_ACTIVE_PLAN cho ~22 nhóm route. Ghi mã vào store để MainLayout dựng modal khoá; KHÔNG đụng phiên
    // (token vẫn hợp lệ). Lỗi vẫn được trả cho trang gọi — trang giữ trạng thái rỗng, còn toast lỗi chung
    // của trang bị MainLayout dẹp trong lúc modal mở.
    if (statusCode === 403 && (errorData?.code === 'PLAN_EXPIRED' || errorData?.code === 'NO_ACTIVE_PLAN')) {
      authStore?.getState().setPlanLockedCode(errorData.code);
      error._planLocked = true;
      return Promise.reject(error);
    }

    // Chỉ xử lý phiên cho các lỗi 401 và 402
    if (statusCode !== 401 && statusCode !== 402) {
      return Promise.reject(error);
    }

    // Không cưỡng bức logout với endpoint auth để giữ thông báo lỗi đăng nhập/đăng ký
    if (isAuthRequest) {
      return Promise.reject(error);
    }

    // Token lỗi sau khi đã retry hoặc request không hợp lệ -> logout cứng
    if (originalRequest?._retry) {
      await forceLogoutAndRedirect();
      return Promise.reject(error);
    }

    if (statusCode === 401 && !originalRequest?._retry) {
      originalRequest._retry = true;

      try {
        const accessToken = await refreshAccessToken();
        originalRequest.headers = originalRequest.headers || {};
        originalRequest.headers.Authorization = `Bearer ${accessToken}`;
        return api(originalRequest);
      } catch (refreshError) {
        // PLAN_SUA_SAU_NGHIEM_THU_2026-09-29 mục 1.F — /auth/refresh-token hỏng vì 429/5xx/mất
        // mạng không phải phiên hết hạn thật; chỉ đăng xuất khi refresh token THẬT SỰ không hợp
        // lệ (401/403). Lỗi khác giữ nguyên phiên, request gốc báo lỗi như cũ.
        const refreshStatus = refreshError?.response?.status;
        if (refreshStatus === 401 || refreshStatus === 403) {
          await forceLogoutAndRedirect();
          return Promise.reject(error);
        }
        // Review PR-C: trả LỖI CỦA BƯỚC LÀM MỚI (429/5xx/mất mạng), không phải 401 gốc — nơi gọi (vd
        // authStore.initialize) quyết đăng xuất theo status nhận được; trả 401 gốc thì ca "access token hết
        // hạn + F5 + làm mới bị 429" vẫn bị đăng xuất.
        return Promise.reject(refreshError);
      }
    }

    return Promise.reject(error);
  }
);

export default api;
