import db from '../../config/database.js';
import { generateGeminiContent } from '../../utils/geminiClient.util.js';

/**
 * Extract all placeholder tokens like `{{ten_khach}}` from a message so we can
 * verify AI variations never drop or corrupt template variables.
 */
export function extractPlaceholders(text) {
  const matches = String(text || '').match(/\{\{\s*[a-zA-Z0-9_.-]+\s*\}\}/g) || [];
  return [...new Set(matches.map((m) => m.replace(/\s+/g, '')))];
}

/**
 * Pick a natural message variation for recipient `recipientIndex`.
 * Falls back cleanly to `baseMessage` when no valid variations exist.
 */
export function pickContentVariation({ baseMessage, variations, recipientIndex = 0 }) {
  const base = String(baseMessage || '');
  const list = Array.isArray(variations)
    ? variations.map((v) => String(v || '').trim()).filter(Boolean)
    : [];
  if (list.length === 0) return base;
  const pool = base.trim() ? [base, ...list.filter((v) => v !== base.trim())] : list;
  const idx = Math.abs(Number(recipientIndex) || 0) % pool.length;
  return pool[idx];
}

/**
 * Generate 3-5 natural Vietnamese variations of a message using Gemini to protect
 * personal Zalo accounts from identical-message spam detection.
 */
export async function generateAiMessageVariations({ message, channel = 'zalo', count = 4 }) {
  const cleanMsg = String(message || '').trim();
  if (!cleanMsg) {
    const err = new Error('Vui lòng nhập nội dung tin nhắn gốc trước khi tạo biến thể.');
    err.statusCode = 400;
    throw err;
  }
  const safeCount = Math.min(5, Math.max(3, Number(count) || 4));
  const placeholders = extractPlaceholders(cleanMsg);
  const placeholderRule = placeholders.length > 0
    ? `BẮT BUỘC giữ nguyên chính xác các biến sau trong mọi phiên bản: ${placeholders.join(', ')}.`
    : 'Không tự thêm biến mới.';

  const prompt = [
    `Bạn là chuyên gia viết tin nhắn chăm sóc khách hàng trên ${channel === 'email' ? 'Email' : 'Zalo'} cho doanh nghiệp Việt Nam.`,
    `Hãy viết đúng ${safeCount} phiên bản diễn đạt KHÁC NHAU nhưng GIỮ NGUYÊN ý nghĩa, ưu đãi và đường link của tin nhắn gốc dưới đây để tránh gửi trùng lặp nội dung.`,
    `Quy tắc:`,
    `- Giọng văn tự nhiên, lịch sự, gần gũi như người thật nhắn tin. KHÔNG dùng từ "shop".`,
    `- ${placeholderRule}`,
    `- Giữ nguyên mọi URL / đường link nếu có.`,
    `- Trả về DUY NHẤT một mảng JSON hợp lệ gồm ${safeCount} chuỗi (ví dụ: ["phiên bản 1", "phiên bản 2", ...]), không thêm markdown hay giải thích.`,
    ``,
    `Tin nhắn gốc:`,
    cleanMsg,
  ].join('\n');

  let rawText = '';
  try {
    const result = await generateGeminiContent({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.85, maxOutputTokens: 1200 },
    });
    rawText = String(result?.text || '').trim();
  } catch (err) {
    console.warn('[CampaignSmartFeatures] Gemini variation generation failed, using safe fallback:', err?.message);
  }

  let parsed = [];
  if (rawText) {
    try {
      const jsonMatch = rawText.match(/\[[\s\S]*\]/);
      const arr = JSON.parse(jsonMatch ? jsonMatch[0] : rawText);
      if (Array.isArray(arr)) {
        parsed = arr
          .map((item) => String(item || '').trim())
          .filter((item) => {
            if (!item || item === cleanMsg) return false;
            return placeholders.every((ph) => item.replace(/\s+/g, '').includes(ph));
          });
      }
    } catch {
      parsed = [];
    }
  }

  // Deterministic friendly fallback if AI is temporarily unavailable or returned fewer items
  if (parsed.length < 2) {
    const prefixes = ['Chào bạn, ', 'Gửi bạn thông tin mới: ', 'Mến chào bạn, '];
    for (const prefix of prefixes) {
      if (parsed.length >= 3) break;
      const candidate = `${prefix}${cleanMsg}`;
      if (!parsed.includes(candidate)) parsed.push(candidate);
    }
  }

  return parsed.slice(0, safeCount);
}

/**
 * Check whether a customer has replied (inbound message) after a campaign run started.
 * Used by `stop_on_reply` to automatically skip follow-up steps for engaged customers.
 */
export async function hasCustomerRepliedSince({ workspaceOwnerId, customer, sinceIso }) {
  if (!workspaceOwnerId || !sinceIso || !customer) return false;
  const sinceDate = new Date(sinceIso);
  if (Number.isNaN(sinceDate.getTime())) return false;

  const phone = String(customer.phone || customer.zalo_phone || '').replace(/\D+/g, '');
  const zaloUid = String(customer.zalo_user_id || customer.zaloUserId || '').trim();
  const email = String(customer.email || '').trim().toLowerCase();

  try {
    if (zaloUid || phone) {
      const zaloRes = await db.query(
        `SELECT 1
         FROM zalo_messages zm
         INNER JOIN zalo_settings zs ON zs.id = zm.account_id
         WHERE zs.id_user = $1
           AND zm.direction = 'inbound'
           AND zm.created_at >= $2
           AND (
             ($3 <> '' AND zm.recipient_id = $3)
             OR ($4 <> '' AND regexp_replace(COALESCE(zm.recipient_phone, ''), '\\D', '', 'g') = $4)
           )
         LIMIT 1`,
        [workspaceOwnerId, sinceDate.toISOString(), zaloUid, phone]
      );
      if (zaloRes.rows.length > 0) return true;
    }
  } catch {
    // Non-blocking: if table/column differs in stripped test env, continue safely
  }

  try {
    if (email || phone) {
      const alertRes = await db.query(
        `SELECT 1
         FROM chatbot_contact_alerts
         WHERE id_user = $1
           AND created_at >= $2
           AND (
             ($3 <> '' AND LOWER(COALESCE(customer_email, '')) = $3)
             OR ($4 <> '' AND regexp_replace(COALESCE(customer_phone, ''), '\\D', '', 'g') = $4)
           )
         LIMIT 1`,
        [workspaceOwnerId, sinceDate.toISOString(), email, phone]
      );
      if (alertRes.rows.length > 0) return true;
    }
  } catch {
    // Non-blocking
  }

  return false;
}

/**
 * Extract failed recipients from a completed/failed campaign run and build either:
 * - `same_channel`: a clean retry draft campaign with only failed recipients
 * - `fallback_email`: an Email draft campaign for failed Zalo recipients who have an email
 */
export async function buildRetryFailedCampaign({ workspaceOwnerId, actorUserId, runId, mode = 'same_channel' }) {
  const runRes = await db.query(
    `SELECT r.id, r.id_campaign, c.campaign_name, c.campaign_type, c.flow_json
     FROM campaign_runs r
     INNER JOIN campaigns c ON c.id = r.id_campaign
     WHERE r.id = $1 AND c.id_user = $2
     LIMIT 1`,
    [runId, workspaceOwnerId]
  );
  const run = runRes.rows[0];
  if (!run) {
    const err = new Error('Không tìm thấy lượt chạy chiến dịch.');
    err.statusCode = 404;
    throw err;
  }

  const failedRes = await db.query(
    `SELECT DISTINCT ON (COALESCE(e.id_customer::text, e.execution_data->>'phone', e.execution_data->>'email', e.id::text))
            e.id_customer,
            COALESCE(c.full_name, e.execution_data->>'fullName', e.execution_data->>'name', '') AS full_name,
            COALESCE(c.phone, e.execution_data->>'phone', '') AS phone,
            COALESCE(c.email, e.execution_data->>'email', '') AS email
     FROM campaign_executions e
     LEFT JOIN customers c ON c.id = e.id_customer AND c.id_user = $2
     WHERE e.id_run = $1 AND e.status IN ('failed', 'error')`,
    [runId, workspaceOwnerId]
  );

  const failedRows = failedRes.rows || [];
  if (failedRows.length === 0) {
    const err = new Error('Lượt chạy này không có người nhận nào bị lỗi để gửi lại.');
    err.statusCode = 400;
    throw err;
  }

  const isFallbackEmail = mode === 'fallback_email';
  const eligible = isFallbackEmail
    ? failedRows.filter((r) => String(r.email || '').includes('@'))
    : failedRows;

  if (eligible.length === 0) {
    const err = new Error('Không có khách lỗi nào có sẵn địa chỉ Email để chuyển kênh dự phòng.');
    err.statusCode = 400;
    throw err;
  }

  const targetType = isFallbackEmail ? 'email' : (run.campaign_type || 'email');
  const suffix = isFallbackEmail ? ' (Chuyển gửi Email dự phòng)' : ' (Gửi lại nhóm lỗi)';
  const newName = `${run.campaign_name}${suffix}`.slice(0, 240);
  const recipientList = isFallbackEmail
    ? eligible.map((r) => r.email).filter(Boolean)
    : eligible.map((r) => r.phone || r.email).filter(Boolean);

  const clonedFlow = run.flow_json && typeof run.flow_json === 'object'
    ? JSON.parse(JSON.stringify(run.flow_json))
    : { nodes: [], edges: [] };
  clonedFlow.retryMeta = {
    sourceRunId: Number(run.id),
    sourceCampaignId: Number(run.id_campaign),
    mode,
    recipientCount: eligible.length,
    recipientCustomerIds: eligible.map((r) => r.id_customer).filter(Boolean),
    recipientContacts: recipientList,
  };

  const insertRes = await db.query(
    `INSERT INTO campaigns (id_user, workspace_owner_id, created_by, campaign_name, campaign_type, status, flow_json, total_customers)
     VALUES ($1, $1, $2, $3, $4, 'draft', $5, $6)
     RETURNING id, campaign_name, campaign_type, status, total_customers`,
    [workspaceOwnerId, actorUserId || workspaceOwnerId, newName, targetType, JSON.stringify(clonedFlow), eligible.length]
  );

  return {
    campaign: insertRes.rows[0],
    recipientCount: eligible.length,
    mode,
  };
}

/**
 * Create a follow-up draft campaign targeting recipients who received the message
 * in `runId` successfully but have not replied yet.
 */
export async function buildRetargetNonRespondersDraft({ workspaceOwnerId, actorUserId, runId }) {
  const runRes = await db.query(
    `SELECT r.id, r.id_campaign, r.started_at, c.campaign_name, c.campaign_type, c.flow_json
     FROM campaign_runs r
     INNER JOIN campaigns c ON c.id = r.id_campaign
     WHERE r.id = $1 AND c.id_user = $2
     LIMIT 1`,
    [runId, workspaceOwnerId]
  );
  const run = runRes.rows[0];
  if (!run) {
    const err = new Error('Không tìm thấy lượt chạy chiến dịch.');
    err.statusCode = 404;
    throw err;
  }

  const sentRes = await db.query(
    `SELECT DISTINCT ON (COALESCE(e.id_customer::text, e.execution_data->>'phone', e.execution_data->>'email', e.id::text))
            e.id_customer,
            COALESCE(c.full_name, e.execution_data->>'fullName', '') AS full_name,
            COALESCE(c.phone, e.execution_data->>'phone', '') AS phone,
            COALESCE(c.email, e.execution_data->>'email', '') AS email
     FROM campaign_executions e
     LEFT JOIN customers c ON c.id = e.id_customer AND c.id_user = $2
     WHERE e.id_run = $1 AND e.status IN ('success', 'sent', 'completed')`,
    [runId, workspaceOwnerId]
  );

  const nonResponders = [];
  for (const row of sentRes.rows || []) {
    const replied = await hasCustomerRepliedSince({
      workspaceOwnerId,
      customer: row,
      sinceIso: run.started_at,
    });
    if (!replied) nonResponders.push(row);
  }

  if (nonResponders.length === 0) {
    const err = new Error('Chưa có khách nào cần gửi nhắc nhẹ (hoặc tất cả khách đã phản hồi).');
    err.statusCode = 400;
    throw err;
  }

  const newName = `${run.campaign_name} (Nhắc nhẹ chưa phản hồi)`.slice(0, 240);
  const clonedFlow = run.flow_json && typeof run.flow_json === 'object'
    ? JSON.parse(JSON.stringify(run.flow_json))
    : { nodes: [], edges: [] };
  clonedFlow.retargetMeta = {
    sourceRunId: Number(run.id),
    sourceCampaignId: Number(run.id_campaign),
    nonResponderCount: nonResponders.length,
    recipientCustomerIds: nonResponders.map((r) => r.id_customer).filter(Boolean),
  };

  const insertRes = await db.query(
    `INSERT INTO campaigns (id_user, workspace_owner_id, created_by, campaign_name, campaign_type, status, flow_json, total_customers)
     VALUES ($1, $1, $2, $3, $4, 'draft', $5, $6)
     RETURNING id, campaign_name, campaign_type, status, total_customers`,
    [workspaceOwnerId, actorUserId || workspaceOwnerId, newName, run.campaign_type || 'email', JSON.stringify(clonedFlow), nonResponders.length]
  );

  return {
    campaign: insertRes.rows[0],
    recipientCount: nonResponders.length,
  };
}

export default {
  extractPlaceholders,
  pickContentVariation,
  generateAiMessageVariations,
  hasCustomerRepliedSince,
  buildRetryFailedCampaign,
  buildRetargetNonRespondersDraft,
};
