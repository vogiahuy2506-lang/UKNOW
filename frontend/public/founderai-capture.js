/**
 * FounderAI Universal Capture Script — auto-capture form đăng ký tuỳ chỉnh.
 *
 * Hỗ trợ cả 2 dạng landing page:
 *   - Subdomain hệ thống (*.founderai.biz / *.uknow.vn)
 *   - Custom domain đã verified trong landing_page_domains
 *
 * Payload gửi lên backend gồm:
 *   - 3 trường mặc định: name, email, phone (+ landingPageSlug tự inject).
 *   - Tuỳ chọn: occupation, interestArea — chỉ gửi khi form có input/select tên đúng vậy
 *     (form không có thì không đổi payload, giữ nguyên hành vi cũ). Value nên khớp đúng
 *     danh sách OCCUPATION_VALUES/INTEREST_AREA_VALUES backend chấp nhận, sai thì
 *     lead.service.js âm thầm để trống (không lỗi, chỉ mất dữ liệu trường đó).
 *   - marketingConsent (Nghị định 330/2026): đọc từ input name="marketingConsent".
 *     true/false nếu form có field này (checkbox checked/unchecked), null nếu form
 *     không hỏi (không có field). KHÔNG dùng tên "cf_agree_checkbox" cho ô này — đó
 *     chỉ là ví dụ minh hoạ customFields tuỳ chọn, không được backend hiểu là consent.
 *   - Tuỳ chọn: customFields — gom từ mọi input có `name="cf_*"` (vd: name="cf_company_text").
 *     Khai báo field cf_* cho từng landing page trong Cài đặt trang → section "Form đăng ký"
 *     (leadFormConfig.customFields) — AI dùng đúng khai báo này để sinh/sửa form. Key cf_*
 *     KHÔNG nằm trong khai báo của trang đó sẽ bị backend bỏ qua lúc submit (log cảnh báo,
 *     không lưu), KHÔNG làm mất phần còn lại của lead (khác 400 "từ chối cả lead" trước đây).
 *
 * Cách dùng:
 *   <form data-founderai-capture>
 *     <input type="text" name="name" placeholder="Họ và tên" />
 *     <input type="email" name="email" placeholder="Email" />
 *     <input type="tel" name="phone" placeholder="Số điện thoại" />
 *     <label><input type="checkbox" name="marketingConsent" /> Tôi đồng ý nhận thông tin khuyến mãi</label>
 *     <input name="cf_company_text" placeholder="Công ty" />
 *     <select name="cf_size_select">
 *       <option value="1-10">1-10 nhân viên</option>
 *       <option value="11-50">11-50 nhân viên</option>
 *     </select>
 *     <button type="submit">Đăng ký</button>
 *   </form>
 *   <div class="founderai-capture-success" style="display:none">✓ Đăng ký thành công!</div>
 *   <div class="founderai-capture-error" style="display:none;color:red"></div>
 *   <script src="https://app.founderai.biz/founderai-capture.js"
 *           data-api-base="https://api.founderai.biz/api"
 *           data-slug="ten-landing"
 *           defer></script>
 *
 * Luồng xử lý:
 *   1. Auto-detect form: tìm <form data-founderai-capture>, hoặc (auto mode, data-auto khác "0")
 *      form đầu tiên CÓ input name thuộc email/phone/tel/phoneNumber — form không có trường
 *      nào trong số này (tìm kiếm, khảo sát…) bị bỏ qua, không chiếm submit.
 *   2. Inject hidden input `landingPageSlug`.
 *   3. Intercept submit → POST JSON tới `${apiBase}/public/leads`.
 *      Payload gồm 6 field: name, email, phone, landingPageSlug, marketingConsent, customFields.
 *   4. Nếu backend trả `successRedirect: { url, delayMs, openInNewTab }`,
 *      redirect sau khoảng delayMs (mở tab mới nếu openInNewTab=true).
 *   5. Fallback: nếu form có `.founderai-capture-success` / `.founderai-capture-error` → toggle.
 */
// ----------------------------------------------------------------
// Auto-map: input/select/textarea thiếu name → tự suy ra từ id / label[for] / placeholder.
// Lý do: nhiều landing dán HTML form mà admin chỉ đặt id + label (vd Tailwind template),
// backend cần name để ghi vào leads.name / leads.email / leads.phone. Hàm này chỉ gắn
// name khi CHƯA CÓ — không đè name user đặt sẵn.
// ----------------------------------------------------------------
// Thứ tự khoá CỐ Ý: email/phone TRƯỚC name. Alias ngắn của name ('ho','ten') từng khớp
// nhầm SUBSTRING ở giữa các từ khác — 'ho' nằm trong "phone"/"telephone", 'ten' nằm trong
// "content"/"attendees" — khiến id="phone" tự gán name="name", mất số điện thoại (Lỗ 4,
// PLAN_FORM_LANDING_AI_GIU_FORM_2026-09-06.md, CẬP NHẬT 08/09 17:30). Kiểm email/phone
// trước thu hẹp phần lớn ca; phần còn lại do aliasMatchesAutoName xử lý (xem dưới).
// Bỏ khoá "notes": buildFounderaiCapturePayload không có field nào tên "notes" trong
// switch-case (chỉ name/email/phone + cf_* whitelisted) — gán tự động chỉ tạo field
// chết, không bao giờ vào payload.
var FOUNDERAI_AUTO_NAME_KEYS = {
  email: ['email', 'e-mail', 'mail', 'gmail', 'youremail'],
  phone: ['phone', 'tel', 'mobile', 'sdt', 'dienthoai', 'zalo', 'sodienthoai', 'yourphone'],
  name: ['name', 'fullname', 'ho', 'ten', 'hovaten', 'yourname', 'username'],
};

function normalizeAutoNameKey(raw) {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]/g, '');
}

/**
 * So khớp id/label/placeholder đã chuẩn hoá (norm) với 1 alias.
 * Alias DÀI (> 3 ký tự — "phone", "email"…) vẫn khớp SUBSTRING ở bất kỳ vị trí — id kiểu
 * "yourPhoneNumber" hay "companyEmail" cần bắt được. Alias NGẮN (≤ 3 ký tự — "ho", "ten",
 * "tel", "sdt") CHỈ khớp khi bằng nhau hoặc đứng ĐẦU chuỗi: indexOf tự do từng khiến "ho"
 * lọt vào giữa "phone"/"telephone", "ten" lọt vào giữa "content"/"attendees" (Lỗ 4).
 *
 * @param {string} norm
 * @param {string} alias
 * @returns {boolean}
 */
function aliasMatchesAutoName(norm, alias) {
  if (alias.length <= 3) return norm === alias || norm.indexOf(alias) === 0;
  return norm.indexOf(alias) !== -1;
}

function inferAutoName(el, form) {
  if (!el || el.name) return null;
  // Tín hiệu mạnh nhất: type chuẩn của HTML (code dán từ Gemini/ChatGPT thường
  // chỉ có type + id/placeholder, quên mất name). Ưu tiên trước id/label.
  var earlyType = String((el.type || '')).toLowerCase();
  if (earlyType === 'email') return 'email';
  if (earlyType === 'tel') return 'phone';
  var id = String(el.id || '').trim();
  var placeholder = String(el.placeholder || '').trim();
  var labelText = '';
  if (id) {
    var lbl = form.querySelector('label[for="' + id.replace(/"/g, '\\"') + '"]');
    if (lbl) labelText = String(lbl.textContent || '').trim();
  }
  // Ưu tiên: id > label > placeholder
  var candidates = [];
  if (id) candidates.push(id);
  if (labelText) candidates.push(labelText);
  if (placeholder) candidates.push(placeholder);

  for (var i = 0; i < candidates.length; i++) {
    var norm = normalizeAutoNameKey(candidates[i]);
    if (!norm) continue;
    for (var key in FOUNDERAI_AUTO_NAME_KEYS) {
      if (!Object.prototype.hasOwnProperty.call(FOUNDERAI_AUTO_NAME_KEYS, key)) continue;
      var aliases = FOUNDERAI_AUTO_NAME_KEYS[key];
      for (var j = 0; j < aliases.length; j++) {
        if (aliasMatchesAutoName(norm, aliases[j])) {
          return key;
        }
      }
    }
  }
  // KHÔNG tự sinh cf_<id> nữa (Lỗ 5): mỗi landing page chỉ chấp nhận đúng các khoá cf_* đã
  // khai báo trong Cài đặt trang → Form đăng ký (leadFormConfig.customFields) — đoán bừa từ
  // id lạ (vd id="company" → "cf_company") gần như chắc chắn không khớp khoá đã khai báo
  // (khoá thật do AI sinh dạng cf_sugg_NN_text hoặc admin tự đặt), nên chỉ tạo ra một field
  // trông như được thu thập nhưng thực ra luôn bị bỏ qua lúc submit (không lưu vào lead,
  // xem buildTrustedCustomFieldsSnapshot). Trước 08/09 việc đoán bừa còn tệ hơn: làm CẢ lead
  // bị từ chối 400 — đã sửa (không còn 400), nhưng field cf_* tự đoán vẫn vô nghĩa.
  return null;
}

function autoMapFormInputsByIdOrLabel(form) {
  if (!form) return;
  var fields = form.querySelectorAll('input, select, textarea');
  // Sửa ô textarea bị đặt nhầm name="phone" / "email" (vd ô khẩu hiệu hero-quote của HeroHQ)
  for (var ti = 0; ti < fields.length; ti++) {
    var tel = fields[ti];
    if (String(tel.tagName || '').toLowerCase() === 'textarea') {
      var tname = String(tel.name || '').toLowerCase();
      if (tname === 'phone' || tname === 'tel' || tname === 'phonenumber' || tname === 'email') {
        tel.name = tel.id || 'quote';
      }
    }
  }

  var hasExplicitName = !!form.querySelector('input[name="name"], input[name="fullName"], input[name="full_name"]');
  for (var i = 0; i < fields.length; i++) {
    var el = fields[i];
    if (el.name) continue;
    // Bỏ qua: button, submit, hidden đã có sẵn name, type=hidden không id.
    var type = String(el.type || '').toLowerCase();
    if (type === 'submit' || type === 'button' || type === 'reset') continue;
    var guessed = inferAutoName(el, form);
    if (guessed) {
      if (guessed === 'name' && hasExplicitName) {
        guessed = null;
      } else {
        el.name = guessed;
        if (guessed === 'name') hasExplicitName = true;
        continue;
      }
    }
    // Fallback catchall (HeroHQ 11/2026: hero-alias / power-slider chỉ có id, không
    // có name nên FormData bỏ qua → mất hẳn cột). BE đã giữ khoá lạ dạng catchall
    // (không còn 400 như trước Lỗ 5) nên đặt tên từ id là an toàn: bao nhiêu ô thì
    // gom bấy nhiêu cột. Chỉ nhận id khớp biên BE (chữ/số/_/- ≤80 ký tự).
    try {
      var rawId = String(el.id || '').trim();
      if (rawId && FOUNDERAI_CATCHALL_KEY_RE.test(rawId)) {
        el.name = rawId;
      }
    } catch (e) { /* ignore */ }
  }
}

// ----------------------------------------------------------------
// Payload builder — tách khỏi IIFE để test được bằng jsdom (không cần
// document.currentScript). IIFE bên dưới chỉ gọi buildFounderaiCapturePayload(form, config).
// ----------------------------------------------------------------
var FOUNDERAI_CUSTOM_FIELD_KEY_RE = /^cf_[a-z0-9_]{4,40}$/;
// Khoá giữ lại dạng catchall (form dán tay kiểu senna: power-class, hero-faction...).
var FOUNDERAI_CATCHALL_KEY_RE = /^[A-Za-z0-9_\-]{1,80}$/;
var FOUNDERAI_RESERVED_KEYS = {
  name: 1, fullName: 1, full_name: 1, lastName: 1, firstName: 1, last_name: 1, first_name: 1,
  email: 1, phone: 1, tel: 1, phoneNumber: 1, occupation: 1, interestArea: 1, interest_area: 1,
  marketingConsent: 1, marketing_consent: 1, landingPageSlug: 1, landing_page_slug: 1,
  visitorId: 1, referrer: 1, utmSource: 1, utmMedium: 1, utmCampaign: 1, utmContent: 1, utmTerm: 1,
  customFields: 1, customFieldLabels: 1, g_recaptcha_response: 1, _csrf: 1
};

/**
 * Đọc trạng thái đồng ý marketing (Nghị định 330/2026) từ field name="marketingConsent".
 * 3 trạng thái: true (đã tick) / false (có checkbox nhưng không tick) / null (form không hỏi).
 *
 * @param {HTMLFormElement} form
 * @returns {boolean|null}
 */
function readFounderaiMarketingConsent(form) {
  var el = form.querySelector('[name="marketingConsent"]');
  if (!el) return null;
  if (el.type === 'checkbox') return !!el.checked;
  var v = String(el.value == null ? '' : el.value).trim().toLowerCase();
  if (!v) return null;
  return v === 'true' || v === '1' || v === 'on' || v === 'yes';
}

/**
 * Đọc form data → payload cho backend.
 *   - name (họ và tên chung)
 *   - email
 *   - phone (optional)
 *   - landingPageSlug (từ config.slug)
 *   - marketingConsent: xem readFounderaiMarketingConsent
 *   - customFields: gom TOÀN BỘ trường ngoài của form dán tay (senna: hero-alias,
 *     hero-realname, power-class, hero-faction, gear, power-slider, hero-quote...),
 *     không chỉ cf_*. Khoá cf_* khớp schema thì validate chặt ở BE; khoá lạ giữ lại
 *     dạng catchall text để "bao nhiêu trường thì thành bấy nhiêu cột".
 *     • input/select/textarea  → giá trị string đã trim
 *     • checkbox               → true (nếu checked) / false (nếu không — FormData bỏ qua khi uncheck)
 *     • radio (single checked) → value
 *     • select-multiple         → mảng string (BE nhận primitive qua `values`)
 *   - customFieldLabels: nhãn đọc được của từng khoá catchall (label[for]/label bọc/
 *     placeholder/aria-label), BE dùng làm labelVi cho cột động.
 *
 * @param {HTMLFormElement} form
 * @param {{ slug?: string }} config
 * @returns {object}
 */
function buildFounderaiCapturePayload(form, config) {
  var cfg = config || {};
  var slugValue = cfg.slug || '';
  // Đảm bảo auto-map đã chạy trước khi đọc FormData (phòng trường hợp input sinh động sau bind)
  try { autoMapFormInputsByIdOrLabel(form); } catch (e) { /* ignore */ }
  var fd = new FormData(form);
  var name = '';
  var email = '';
  var phone = '';
  // occupation/interestArea (PLAN_FORM_LANDING_AI_GIU_FORM_2026-09-06.md PR-2b): chỉ gửi khi
  // form THỰC SỰ có input/select tên đó — hasXxxField đánh dấu sự hiện diện của trường (kể cả
  // giá trị rỗng, vì FormData vẫn liệt kê phần tử có name dù chưa chọn option), phân biệt với
  // "form không có trường này" để không đổi payload/hành vi của form không có 2 ô này.
  var occupation = '';
  var hasOccupationField = false;
  var interestArea = '';
  var hasInterestAreaField = false;
  var customFields = {};
  var customFieldLabels = {};

  function pushCustomValue(key, val) {
    if (Object.prototype.hasOwnProperty.call(customFields, key)) {
      // Đã có key này → gom thành mảng (select-multiple / checkbox-group).
      if (Array.isArray(customFields[key])) {
        customFields[key].push(val);
      } else {
        customFields[key] = [customFields[key], val];
      }
    } else {
      customFields[key] = val;
    }
  }

  function cleanLabelText(node) {
    if (!node) return '';
    try {
      var clone = node.cloneNode(true);
      var bads = clone.querySelectorAll('button, svg, script, style, i');
      for (var b = 0; b < bads.length; b++) bads[b].parentNode.removeChild(bads[b]);
      var txt = String(clone.textContent || '').replace(/\s+/g, ' ').trim();
      txt = txt.replace(/[\s*:]+$/, '').trim();
      return txt.slice(0, 100);
    } catch (e) {
      return String(node.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 100);
    }
  }

  function findGroupLabel(el) {
    var p = el ? el.parentElement : null;
    var depth = 0;
    while (p && p !== form && depth < 4) {
      if (p.tagName && p.tagName.toLowerCase() === 'fieldset') {
        var leg = p.querySelector('legend');
        if (leg && cleanLabelText(leg)) return cleanLabelText(leg);
      }
      var lbl = p.querySelector('label, h3, h4, h5, legend');
      if (lbl && !lbl.contains(el) && cleanLabelText(lbl)) {
        return cleanLabelText(lbl);
      }
      p = p.parentElement;
      depth++;
    }
    return '';
  }

  function resolveFieldLabel(el, fallbackKey) {
    try {
      var isChoice = el && (el.type === 'radio' || el.type === 'checkbox');
      if (isChoice) {
        var grp = findGroupLabel(el);
        if (grp) return grp;
      }
      var id = el && el.id ? String(el.id).trim() : '';
      if (id && form && typeof form.querySelector === 'function') {
        var lbl = null;
        try { lbl = form.querySelector('label[for="' + id.replace(/"/g, '\\"') + '"]'); } catch (e) { lbl = null; }
        if (lbl && cleanLabelText(lbl)) return cleanLabelText(lbl);
      }
      if (el && el.parentElement) {
        var sib = el.parentElement.querySelector('label');
        if (sib && cleanLabelText(sib)) return cleanLabelText(sib);
        if (el.parentElement.parentElement) {
          var psib = el.parentElement.parentElement.querySelector('label');
          if (psib && !psib.contains(el) && cleanLabelText(psib)) return cleanLabelText(psib);
        }
      }
      if (el && typeof el.closest === 'function') {
        var wrap = el.closest('label');
        if (wrap && cleanLabelText(wrap)) return cleanLabelText(wrap);
      }
      var ph = el ? String(el.getAttribute ? (el.getAttribute('placeholder') || '') : (el.placeholder || '')) : '';
      if (ph.trim()) return ph.trim().slice(0, 100);
      var aria = el ? String(el.getAttribute ? (el.getAttribute('aria-label') || '') : '') : '';
      if (aria.trim()) return aria.trim().slice(0, 100);
    } catch (e) { /* ignore */ }
    return String(fallbackKey || '');
  }

  function rememberLabel(key, el) {
    if (!key || Object.prototype.hasOwnProperty.call(customFieldLabels, key)) return;
    var label = resolveFieldLabel(el, key);
    if (label) customFieldLabels[key] = label;
  }

  function findFieldEl(key) {
    try {
      if (!form || typeof form.querySelector !== 'function') return null;
      return form.querySelector('[name="' + String(key).replace(/"/g, '\\"') + '"]');
    } catch (e) { return null; }
  }

  // Duyệt FormData: phân biệt checkbox uncheck (FormData không chứa key) — cần quét DOM.
  // Lưu ý: nếu cùng key xuất hiện nhiều lần (vd: select-multiple, checkbox-group), ta gom mảng.
  // Bao nhiêu trường thì gom bấy nhiêu: ngoài cf_* còn giữ catchall (power-class, hero-faction...).
  fd.forEach(function (value, key) {
    var v = value == null ? '' : String(value);
    var k = String(key);
    var trimmed = v.trim();
    switch (k) {
      case 'name':
      case 'fullName':
      case 'full_name':
        if (!name && trimmed) name = trimmed;
        break;
      case 'email':
        email = trimmed.toLowerCase();
        break;
      case 'phone':
      case 'tel':
      case 'phoneNumber':
        phone = trimmed;
        break;
      case 'occupation':
        occupation = trimmed;
        hasOccupationField = true;
        break;
      case 'interestArea':
        interestArea = trimmed;
        hasInterestAreaField = true;
        break;
      // marketingConsent xử lý riêng qua readFounderaiMarketingConsent (cần phân biệt
      // null/false, FormData không đủ để phân biệt "không hỏi" và "hỏi nhưng bỏ trống").
    }

    if (FOUNDERAI_CUSTOM_FIELD_KEY_RE.test(k)) {
      pushCustomValue(k, trimmed);
      rememberLabel(k, findFieldEl(k));
    } else if (
      !Object.prototype.hasOwnProperty.call(FOUNDERAI_RESERVED_KEYS, k) &&
      FOUNDERAI_CATCHALL_KEY_RE.test(k)
    ) {
      // Trường ngoài schema (form dán tay kiểu senna): giữ lại để BE lưu catchall.
      pushCustomValue(k, trimmed);
      rememberLabel(k, findFieldEl(k));
    }
  });

  // Range/slider (power-slider...) đôi khi bị browser bỏ qua trong FormData khi chưa tương
  // tác — quét DOM để không mất cột. Mở rộng: number/counter, color, date, time,
  // output — mọi dạng "kéo/đếm/chọn ngày" đều phải thành cột (HeroHQ 11/2026).
  try {
    var rangeNodes = form.querySelectorAll('input[type="range"][name], input[type="number"][name]');
    for (var ri = 0; ri < rangeNodes.length; ri++) {
      var rg = rangeNodes[ri];
      var rgKey = String(rg.name || '');
      if (!rgKey) continue;
      if (Object.prototype.hasOwnProperty.call(customFields, rgKey)) continue;
      if (Object.prototype.hasOwnProperty.call(FOUNDERAI_RESERVED_KEYS, rgKey)) continue;
      if (!FOUNDERAI_CUSTOM_FIELD_KEY_RE.test(rgKey) && !FOUNDERAI_CATCHALL_KEY_RE.test(rgKey)) continue;
      pushCustomValue(rgKey, String(rg.value == null ? '' : rg.value).trim());
      rememberLabel(rgKey, rg);
    }
  } catch (e) { /* ignore */ }

  // Snapshot trạng thái chọn bằng NÚT (không phải input nên FormData không thấy):
  // HeroHQ chọn avatar bằng <button onclick="setAvatarSeed(...)">, state nằm ở biến
  // window.currentAvatarSeed + <img id="preview-avatar" src="...seed=...">. Không snapshot
  // thì mất hẳn cột avatar dù khách đã bấm chọn.
  try {
    var avatarSeed = '';
    try {
      if (typeof window !== 'undefined' && window.currentAvatarSeed) {
        avatarSeed = String(window.currentAvatarSeed).trim();
      }
      // Inline script của HeroHQ khai báo `let currentAvatarSeed` (lexical global,
      // không nằm trên window) — đọc qua bare identifier.
      if (!avatarSeed) {
        try {
          var bareSeed = (typeof currentAvatarSeed !== 'undefined') ? currentAvatarSeed : '';
          if (bareSeed) avatarSeed = String(bareSeed).trim();
        } catch (e2) { /* ignore */ }
      }
    } catch (e) { /* ignore */ }
    if (!avatarSeed && typeof document !== 'undefined') {
      var prevImg = document.getElementById('preview-avatar');
      var prevSrc = prevImg ? String(prevImg.getAttribute('src') || prevImg.src || '') : '';
      var seedMatch = prevSrc.match(/[?&]seed=([^&]+)/);
      if (seedMatch) {
        try { avatarSeed = decodeURIComponent(seedMatch[1]); }
        catch (e) { avatarSeed = seedMatch[1]; }
      }
    }
    if (avatarSeed && !Object.prototype.hasOwnProperty.call(customFields, 'hero-avatar')) {
      pushCustomValue('hero-avatar', avatarSeed.slice(0, 200));
      var avatarEl = (typeof document !== 'undefined') ? document.getElementById('preview-avatar') : null;
      var avLabel = '';
      if (avatarEl && avatarEl.parentElement) {
        var avHead = avatarEl.parentElement.querySelector('label, h3, h4, [class*="label"]');
        if (avHead) avLabel = cleanLabelText(avHead);
      }
      customFieldLabels['hero-avatar'] = avLabel || 'Diện mạo (Avatar)';
    }
  } catch (e) { /* ignore */ }

  // Bổ sung checkbox chưa check (FormData không có key khi uncheck).
  var cbNodes = form.querySelectorAll('input[type="checkbox"][name]');
  for (var i = 0; i < cbNodes.length; i++) {
    var cb = cbNodes[i];
    var cbKey = String(cb.name || '');
    if (!FOUNDERAI_CUSTOM_FIELD_KEY_RE.test(cbKey) && !FOUNDERAI_CATCHALL_KEY_RE.test(cbKey)) continue;
    if (Object.prototype.hasOwnProperty.call(FOUNDERAI_RESERVED_KEYS, cbKey)) continue;
    // Checkbox đã có trong customFields → user checked, giữ true.
    if (Object.prototype.hasOwnProperty.call(customFields, cbKey)) {
      if (customFields[cbKey] === '' || customFields[cbKey] === 'on') {
        customFields[cbKey] = true;
      }
      rememberLabel(cbKey, cb);
      continue;
    }
    // Checkbox không có trong FormData → uncheck, set false (kể cả schema checkbox không required).
    customFields[cbKey] = false;
    rememberLabel(cbKey, cb);
  }

  // Form dán tay kiểu senna có thể không đặt name chuẩn (hero-realname thay vì name):
  // suy ra họ tên từ trường ngoài quen thuộc để lead không bị BE từ chối thiếu tên.
  if (!name) {
    var nameFallbackKeys = ['hero-realname', 'hero_realname', 'hero-alias', 'hero_alias', 'fullname', 'full_name', 'nickname', 'nick_name', 'realname', 'real_name', 'alias', 'hoten', 'ho_ten'];
    for (var ni = 0; ni < nameFallbackKeys.length; ni++) {
      var nk = nameFallbackKeys[ni];
      if (Object.prototype.hasOwnProperty.call(customFields, nk)) {
        var nv = customFields[nk];
        if (Array.isArray(nv)) nv = nv.length > 0 ? nv[0] : '';
        nv = String(nv == null ? '' : nv).trim();
        if (nv) { name = nv; break; }
      }
    }
  }

  // Nếu không có custom field nào → không gửi key rỗng (BE coi như {}).
  var hasCustom = Object.keys(customFields).length > 0;
  var hasLabels = Object.keys(customFieldLabels).length > 0;

  return {
    name: name,
    email: email,
    phone: phone,
    landingPageSlug: slugValue,
    marketingConsent: readFounderaiMarketingConsent(form),
    customFields: hasCustom ? customFields : undefined,
    customFieldLabels: hasLabels ? customFieldLabels : undefined,
    occupation: hasOccupationField ? occupation : undefined,
    interestArea: hasInterestAreaField ? interestArea : undefined,
  };
}

// Bộ tên input mà buildFounderaiCapturePayload đọc ra email/phone (xem switch-case ở trên:
// 'email' → payload.email, 'phone'/'tel'/'phoneNumber' → payload.phone).
var FOUNDERAI_AUTO_CAPTURE_NAME_KEYS = ['email', 'phone', 'tel', 'phoneNumber'];

/**
 * Hàm thuần: trong danh sách form ứng viên (auto mode — trang không có thẻ
 * data-founderai-capture tường minh), chọn TẤT CẢ form có ít nhất một input mang
 * name thuộc FOUNDERAI_AUTO_CAPTURE_NAME_KEYS (HOẶC type=email/tel — code dán từ
 * Gemini/ChatGPT thường chỉ có type + id/placeholder mà quên name, lúc soi
 * pick chưa kịp auto-map). Trả về MẢNG (có thể nhiều form: trang lilynhantuong có
 * cả modalBookingForm + leadForm đều là form thu lead — chỉ bắt form đầu tiên sẽ
 * bỏ sót form còn lại). Form không có trường nào trong số này
 * (form tìm kiếm, form khảo sát, form đăng ký workshop dùng tên khác…) không phải form
 * thu lead — auto mode trước đây bắt LUÔN form đầu tiên bất kể là gì, chiếm submit và
 * chặn khách với lỗi "Vui lòng nhập email hợp lệ" nếu form đó đứng trước form đăng ký thật.
 *
 * Giữ hàm cũ `pickAutoCaptureForm` (trả về phần tử đầu tiên) để tương thích test cũ —
 * logic mới `pickAllAutoCaptureForms` dùng chung bộ lọc.
 *
 * @param {HTMLFormElement[]|NodeList} forms
 * @returns {HTMLFormElement[]}
 */
function pickAllAutoCaptureForms(forms) {
  var list = Array.prototype.slice.call(forms || []);
  var selector = FOUNDERAI_AUTO_CAPTURE_NAME_KEYS.map(function (key) {
    return '[name="' + key + '"]';
  }).join(', ');
  var matched = [];
  for (var i = 0; i < list.length; i++) {
    var form = list[i];
    if (form && typeof form.querySelector === 'function' && form.querySelector(selector)) {
      matched.push(form);
    }
  }
  if (matched.length > 0) return matched;
  // Fallback cho code dán ngoài (chưa có name): mọi form có ô type=email/tel là
  // form thu lead — khớp với earlyType của inferAutoName.
  for (var k = 0; k < list.length; k++) {
    var fb = list[k];
    if (fb && typeof fb.querySelector === 'function' && fb.querySelector('input[type="email"], input[type="tel"]')) {
      matched.push(fb);
    }
  }
  if (matched.length > 0) return matched;
  // Fallback cho form dán tay kiểu senna: không có ô email/phone chuẩn nhưng có nhiều
  // ô điền thông tin (hero-alias, hero-realname, power-class...). Form tìm kiếm/newsletter
  // thường chỉ có 1 ô nên yêu cầu >= 2 ô điền được để tránh bắt nhầm.
  for (var m = 0; m < list.length; m++) {
    var cand = list[m];
    if (!cand || typeof cand.querySelectorAll !== 'function') continue;
    var fields = cand.querySelectorAll('input:not([type="submit"]):not([type="button"]):not([type="reset"]):not([type="hidden"]), select, textarea');
    var count = 0;
    for (var f = 0; f < fields.length; f++) {
      var t = String(fields[f].type || '').toLowerCase();
      if (t === 'submit' || t === 'button' || t === 'reset') continue;
      count++;
    }
    if (count >= 2) matched.push(cand);
  }
  return matched;
}

function pickAutoCaptureForm(forms) {
  var all = pickAllAutoCaptureForms(forms);
  return all.length > 0 ? all[0] : null;
}

// Hook test-only: cho phép Vitest/jsdom import file này và gọi thẳng hàm thuần, không
// phải giả lập document.currentScript. Vô hại trên trình duyệt thật (chỉ gắn thêm 1
// object nhỏ vào window, không ai gọi tới nếu không phải test).
if (typeof window !== 'undefined') {
  window.__founderaiCaptureTestHooks = {
    buildFounderaiCapturePayload: buildFounderaiCapturePayload,
    readFounderaiMarketingConsent: readFounderaiMarketingConsent,
    autoMapFormInputsByIdOrLabel: autoMapFormInputsByIdOrLabel,
    pickAutoCaptureForm: pickAutoCaptureForm,
    pickAllAutoCaptureForms: pickAllAutoCaptureForms,
    inferAutoName: inferAutoName,
  };
}

(function founderaiCaptureIife() {
  'use strict';

  // Khi script dùng defer, document.currentScript bị null vì HTML parser đã chạy xong.
  // Fix: query script element theo src URL thay vì dùng currentScript.
  var sc = document.querySelector('script[src*="founderai-capture"]');
  if (!sc) return;

  var apiBase = (sc.getAttribute('data-api-base') || '').replace(/\/+$/, '');
  // Gộp trường hợp .env trỏ `/api/api` → về `/api`.
  while (/\/api\/api$/i.test(apiBase)) {
    apiBase = apiBase.replace(/\/api\/api$/i, '/api');
  }
  // Tránh lỗi SSL trên api.founderai.biz (subdomain trỏ thẳng VPS hết hạn SSL) → chuyển sang founderai.biz/api (Cloudflare SSL hợp lệ)
  if (apiBase.indexOf('://api.founderai.biz') !== -1) {
    apiBase = apiBase.replace('://api.founderai.biz', '://founderai.biz');
  }
  var slug = (sc.getAttribute('data-slug') || '').trim().toLowerCase();
  // Mặc định bật auto mode khi landing page không có form data-founderai-capture
  // → capture form đầu tiên CÓ input email/phone/tel/phoneNumber (pickAutoCaptureForm).
  // Admin muốn TẮT có thể thêm data-auto="0" vào <script>.
  var autoAttr = sc.getAttribute('data-auto');
  var autoMode = autoAttr !== '0';
  var debug = sc.getAttribute('data-debug') === '1';

  if (!apiBase || !slug) {
    if (debug) console.warn('[founderai-capture] Thiếu data-api-base hoặc data-slug');
    return;
  }

  function log() {
    if (!debug) return;
    var args = Array.prototype.slice.call(arguments);
    args.unshift('[founderai-capture]');
    console.log.apply(console, args);
  }

  // ----------------------------------------------------------------
  // 1. Tìm form cần capture
  // ----------------------------------------------------------------
  function findForms() {
    var explicit = document.querySelectorAll('form[data-founderai-capture]');
    if (explicit.length > 0) return Array.prototype.slice.call(explicit);
    if (autoMode) {
      // Code dán từ Gemini/ChatGPT thường thiếu name (chỉ có id/placeholder/type)
      // → auto-map TRƯỚC khi pick, nếu không pick (soi theo name)
      // sẽ bỏ qua form thu lead thật và bind() không gắn handler nào.
      // Trang lilynhantuong có 2 form thu lead (modalBookingForm + leadForm) nên phải
      // bắt TẤT CẢ form khớp, không chỉ form đầu tiên.
      try {
        var all = document.querySelectorAll('form');
        for (var ai = 0; ai < all.length; ai++) autoMapFormInputsByIdOrLabel(all[ai]);
      } catch (e) { /* ignore */ }
      return pickAllAutoCaptureForms(document.querySelectorAll('form'));
    }
    return [];
  }

  // ----------------------------------------------------------------
  // 2. Inject hidden input: landingPageSlug (bắt buộc để backend route lead)
  // ----------------------------------------------------------------
  function injectHiddenField(form, name, value) {
    if (!form || !name) return;
    if (form.querySelector('input[name="' + name + '"]')) return;
    var input = document.createElement('input');
    input.type = 'hidden';
    input.name = name;
    input.value = value == null ? '' : String(value);
    form.appendChild(input);
  }

  // ----------------------------------------------------------------
  // 4. UI helpers: show success / error inline nếu user có sẵn markup.
  // Tìm theo class (founderai-capture-success/error) HOẶC id thường gặp
  // trong template (successMessage, errorMessage, successDetails).
  // ----------------------------------------------------------------
  function findClosestByClassOrId(form, className, idName) {
    if (!form) return null;
    var parent = form.parentElement;
    while (parent && parent !== document.body) {
      var el = parent.querySelector('.' + className);
      if (el) return el;
      if (idName) {
        el = parent.querySelector('#' + idName);
        if (el) return el;
      }
      parent = parent.parentElement;
    }
    // Fallback: tìm trong form parent
    if (idName) {
      var fallback = form.parentElement ? form.parentElement.querySelector('#' + idName) : null;
      if (fallback) return fallback;
    }
    return form.parentElement ? form.parentElement.querySelector('.' + className) : null;
  }

  function showSuccess(form) {
    // Tìm success box — ưu tiên class, sau đó id="successMessage"
    var ok = findClosestByClassOrId(form, 'founderai-capture-success', 'successMessage');
    if (ok) {
      // Nếu tìm thấy bằng id → hiển thị (remove hidden class)
      if (ok.id === 'successMessage') {
        ok.classList.remove('hidden');
      } else {
        ok.style.display = 'block';
      }
      // Ẩn error box nếu có
      var err = findClosestByClassOrId(form, 'founderai-capture-error', 'errorMessage');
      if (err) {
        if (err.id === 'errorMessage') err.classList.add('hidden');
        else err.style.display = 'none';
      }
    }
  }

  function showError(form, message) {
    // Tìm error box — ưu tiên class, sau đó id="errorMessage"
    var err = findClosestByClassOrId(form, 'founderai-capture-error', 'errorMessage');
    if (err) {
      if (message) err.textContent = message;
      if (err.id === 'errorMessage') {
        err.classList.remove('hidden');
      } else {
        err.style.display = 'block';
      }
      // Ẩn success box nếu có
      var ok = findClosestByClassOrId(form, 'founderai-capture-success', 'successMessage');
      if (ok) {
        if (ok.id === 'successMessage') ok.classList.add('hidden');
        else ok.style.display = 'none';
      }
    }
  }

  // ----------------------------------------------------------------
  // 5. Submit handler — KHÔNG stopPropagation để custom handler của
  // admin vẫn chạy (hiển thị UI riêng như successMessage, loading…).
  // Chỉ preventDefault để chặn submit reload trang (form admin có
  // preventDefault rồi cũng OK — gọi 2 lần không sao).
  // ----------------------------------------------------------------
  function sendSilentLeadCapture(form, payload) {
    var sig = '';
    try { sig = JSON.stringify(payload); } catch (e) { sig = ''; }
    var now = Date.now();
    if (form._founderaiLastPayloadSig === sig && form._founderaiLastPayloadAt && (now - form._founderaiLastPayloadAt) < 3000) {
      return;
    }
    form._founderaiLastPayloadSig = sig;
    form._founderaiLastPayloadAt = now;

    fetch(apiBase + '/public/leads', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: sig || JSON.stringify(payload),
      credentials: 'omit',
      keepalive: true,
    }).catch(function (err) {
      log('silent capture error', err);
    });
  }

  function isManualSubmitButton(form, target) {
    if (!target || typeof target.closest !== 'function') return false;
    var btn = target.closest('button, input[type="button"]');
    if (!btn || !form.contains(btn)) return false;
    var btnType = (btn.getAttribute('type') || '').toLowerCase();
    if (btn.tagName === 'BUTTON' && (!btnType || btnType === 'submit')) return false;
    if (btnType !== 'button') return false;
    var hasNativeSubmit = !!form.querySelector('button[type="submit"], input[type="submit"]');
    var idOrOnclick = String(btn.id || '') + ' ' + String(btn.getAttribute('onclick') || '');
    var looksLikeSubmit = /submit|send|gui|dang.?ky|register|lead/i.test(idOrOnclick);
    return !hasNativeSubmit || looksLikeSubmit;
  }

  function handleManualButtonClick(ev) {
    var form = ev.currentTarget;
    if (!isManualSubmitButton(form, ev.target)) return;
    var clickTs = Date.now();

    setTimeout(function () {
      // Nếu submit event chuẩn đã chạy trong tick này thì bỏ qua để tránh gửi trùng.
      if (form._founderaiLastSubmitAt && form._founderaiLastSubmitAt >= clickTs - 50) return;

      var payload = buildFounderaiCapturePayload(form, { slug: slug });
      if (!payload.name) return;
      var hasEmailField = false;
      try {
        hasEmailField = !!form.querySelector('[name="email"], input[type="email"]');
      } catch (e) { hasEmailField = !!payload.email; }
      if (hasEmailField && !payload.email) return;
      if (!payload.email && !payload.phone) return;

      log('manual button capture payload', payload);
      sendSilentLeadCapture(form, payload);
    }, 0);
  }

  function handleSubmit(ev) {
    // CHỈ preventDefault — KHÔNG stopPropagation, KHÔNG stopImmediatePropagation
    // để mọi custom submit handler phía admin vẫn bubble lên bình thường.
    if (ev.cancelable) ev.preventDefault();

    var form = ev.currentTarget;
    form._founderaiLastSubmitAt = Date.now();
    var submitBtn = form.querySelector('button[type="submit"], input[type="submit"]');
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.dataset.founderaiCapturing = '1';
    }

    var payload = buildFounderaiCapturePayload(form, { slug: slug });
    log('payload', payload);

    // Form dán tay kiểu senna có thể KHÔNG có ô email chuẩn: chỉ bắt buộc email khi
    // form thực sự có trường email (name="email" hoặc type="email"). Không chặn cả
    // lead chỉ vì thiếu email — BE vẫn lưu khi có tên/trường ngoài.
    var hasEmailField = false;
    try {
      hasEmailField = !!form.querySelector('[name="email"], input[type="email"]');
    } catch (e) { hasEmailField = !!payload.email; }
    if (hasEmailField && !payload.email) {
      showError(form, 'Vui lòng nhập email hợp lệ.');
      if (submitBtn) submitBtn.disabled = false;
      return;
    }
    if (!payload.name) {
      showError(form, 'Vui lòng nhập họ và tên.');
      if (submitBtn) submitBtn.disabled = false;
      return;
    }

    fetch(apiBase + '/public/leads', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify(payload),
      credentials: 'omit',
    })
      .then(function (resp) {
        return resp.text().then(function (text) {
          var body = null;
          if (text) {
            try { body = JSON.parse(text); } catch (e) { body = null; }
          }
          if (!resp.ok) {
            var msg = (body && body.message) ? body.message : ('HTTP ' + resp.status);
            throw new Error(msg);
          }
          return body || {};
        });
      })
      .then(function (body) {
        log('success', body);

        // Chỉ hiển thị success box của capture script nếu form KHÔNG có sẵn UI riêng.
        // UI riêng = id="successMessage" (trang tự lo hiện) → giữ nguyên, không đụng.
        // KHÔNG tính class .founderai-capture-success: đó là hộp của CHÍNH script này (prompt AI
        // dặn đặt cạnh form). Tính nó là UI riêng thì gửi xong không hiện gì mà nút đã khoá —
        // 15/09 sếp thử checkform.founderai.biz báo "không bấm được nút đăng ký".
        var hasCustomSuccess = form.parentElement &&
          form.parentElement.querySelector('#successMessage');
        if (!hasCustomSuccess) {
          showSuccess(form);
          try { form.reset(); } catch (e) { /* ignore */ }
        }

        var sr = body && body.successRedirect;
        if (sr && sr.url) {
          var delay = Math.max(0, Math.min(30000, Number(sr.delayMs) || 0));
          if (sr.openInNewTab) {
            // Mở tab mới — dùng anchor vẫn thuộc gesture submit nên ít bị chặn popup.
            var a = document.createElement('a');
            a.href = sr.url;
            a.target = '_blank';
            a.rel = 'noopener noreferrer';
            a.style.display = 'none';
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
          } else {
            setTimeout(function () {
              window.location.href = sr.url;
            }, delay);
          }
        }
      })
      .catch(function (err) {
        log('error', err);
        showError(form, err && err.message ? err.message : null);
        if (submitBtn) submitBtn.disabled = false;
      });
  }

  // ----------------------------------------------------------------
  // 6. Bind form
  // ----------------------------------------------------------------
  function bind() {
    var forms = findForms();
    if (forms.length === 0) {
      log('Không tìm thấy form nào để capture. Thêm <form data-founderai-capture> hoặc bật data-auto="1".');
      return;
    }
    forms.forEach(function (form) {
      // Bước 1: Auto-map inputs thiếu name (id/placeholder → suy ra name).
      // VD: <input id="fullName"> → tự gắn name="name"
      autoMapFormInputsByIdOrLabel(form);

      // Bước 2: Inject landingPageSlug.
      injectHiddenField(form, 'landingPageSlug', slug);

      // Bước 3: novalidate + accept-charset UTF-8 để bảo toàn tiếng Việt có dấu.
      form.setAttribute('accept-charset', 'UTF-8');
      form.setAttribute('novalidate', 'novalidate');

      // Bước 4: Capture submit — dùng capture phase (third param = true) để
      // chạy TRƯỚC mọi handler khác (kể cả inline onsubmit). Handler này đã
      // gọi preventDefault nên submit gốc không reload trang.
      form.addEventListener('submit', handleSubmit, true);

      // Bước 5: Fallback cho form dùng <button type="button" onclick="...">
      // (không phát sinh sự kiện submit chuẩn của trình duyệt, vd: happyjobs.founderai.biz).
      form.addEventListener('click', handleManualButtonClick, true);
    });
    log('Bound', forms.length, 'form(s). Auto-mapped inputs: id/placeholder → name. Hỗ trợ customFields: input name="cf_*".');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bind);
  } else {
    bind();
  }
})();
