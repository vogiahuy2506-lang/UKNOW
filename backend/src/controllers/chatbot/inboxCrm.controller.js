import pool from '../../config/database.js';
import { resolveWorkspaceOwnerId } from '../../services/storage/storageQuota.service.js';

const ALLOWED_CRM_TAGS = new Set([
  '',
  'new_lead',
  'consulting',
  'quoted',
  'waiting_payment',
  'won',
  'follow_up',
]);

const DEFAULT_QUICK_REPLIES = [
  {
    shortcut: 'chao',
    label: 'Chào hỏi & hỗ trợ',
    content: 'Chào anh/chị, em có thể hỗ trợ thông tin gì cho mình hôm nay ạ?',
  },
  {
    shortcut: 'banggia',
    label: 'Gửi bảng giá',
    content: 'Dạ em gửi anh/chị thông tin chi tiết và bảng giá ưu đãi hiện tại ạ:',
  },
  {
    shortcut: 'sdt',
    label: 'Xin SĐT tư vấn',
    content: 'Anh/chị cho em xin số điện thoại để bộ phận tư vấn liên hệ hỗ trợ nhanh nhất ạ.',
  },
  {
    shortcut: 'stk',
    label: 'Thông tin chuyển khoản',
    content: 'Dạ anh/chị vui lòng chuyển khoản theo thông tin bên em gửi và chụp màn hình xác nhận giúp em nhé ạ.',
  },
  {
    shortcut: 'hen',
    label: 'Xác nhận lịch hẹn',
    content: 'Dạ bên em đã ghi nhận thông tin của anh/chị. Cảm ơn anh/chị đã tin tưởng!',
  },
];

let tablesEnsured = false;

async function ensureInboxCrmTables() {
  if (tablesEnsured) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS inbox_conversation_crm_meta (
      id SERIAL PRIMARY KEY,
      owner_user_id INTEGER NOT NULL,
      conversation_type VARCHAR(40) NOT NULL DEFAULT 'zalo_personal',
      conversation_id INTEGER NOT NULL,
      crm_tag VARCHAR(40) NOT NULL DEFAULT '',
      internal_note TEXT NOT NULL DEFAULT '',
      follow_up_at TIMESTAMPTZ,
      follow_up_note VARCHAR(300) NOT NULL DEFAULT '',
      updated_by INTEGER,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (owner_user_id, conversation_type, conversation_id)
    );
    ALTER TABLE inbox_conversation_crm_meta
      ADD COLUMN IF NOT EXISTS follow_up_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS follow_up_note VARCHAR(300) NOT NULL DEFAULT '';
    CREATE TABLE IF NOT EXISTS workspace_bank_accounts (
      owner_user_id INTEGER PRIMARY KEY,
      bank_bin VARCHAR(20) NOT NULL,
      bank_name VARCHAR(120) NOT NULL,
      account_no VARCHAR(50) NOT NULL,
      account_name VARCHAR(120) NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS inbox_quick_replies (
      id SERIAL PRIMARY KEY,
      owner_user_id INTEGER NOT NULL,
      shortcut VARCHAR(40) NOT NULL,
      label VARCHAR(120) NOT NULL,
      content TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  tablesEnsured = true;
}

function buildFallbackSuggestions(messages = [], visitorName = '') {
  const lastCustomerMsg = [...messages]
    .reverse()
    .find((m) => m?.role === 'visitor' && typeof m?.content === 'string' && m.content.trim());
  const text = (lastCustomerMsg?.content || '').toLowerCase();
  const greeting = visitorName ? `anh/chị ${visitorName}` : 'anh/chị';

  if (/(giá|bao nhiêu|phí|gói|tiền|báo giá|cost|price)/i.test(text)) {
    return [
      {
        title: 'Báo giá & ưu đãi',
        text: `Dạ em gửi ${greeting} bảng giá chi tiết hiện tại ạ. Anh/chị đang quan tâm gói nào để em tư vấn sát nhu cầu nhất nhé?`,
      },
      {
        title: 'Xin SĐT gửi chi tiết',
        text: `Dạ để em báo giá chính xác theo nhu cầu của ${greeting}, mình cho em xin SĐT hoặc nhu cầu cụ thể hơn được không ạ?`,
      },
      {
        title: 'Hẹn gọi tư vấn 5 phút',
        text: `Dạ bên em đang có ưu đãi tháng này. ${greeting} tiện nghe máy lúc nào để em gọi tư vấn nhanh 3 phút ạ?`,
      },
    ];
  }

  if (/(địa chỉ|ở đâu|ship|giao hàng|mấy giờ|mở cửa)/i.test(text)) {
    return [
      {
        title: 'Hỏi địa chỉ giao hàng',
        text: `Dạ bên em có hỗ trợ giao hàng tận nơi ạ. ${greeting} cho em xin địa chỉ và SĐT để em kiểm tra phí ship nhanh nhé!`,
      },
      {
        title: 'Xác nhận thời gian',
        text: `Dạ bên em làm việc từ 8h30 đến 17h30 hàng ngày ạ. ${greeting} dự kiến ghé hoặc nhận hàng khung giờ nào để em giữ sẵn cho mình ạ?`,
      },
      {
        title: 'Hỗ trợ nhanh',
        text: `Dạ cảm ơn ${greeting} đã nhắn tin. Em gửi ngay thông tin chi tiết để mình tiện theo dõi ạ!`,
      },
    ];
  }

  return [
    {
      title: 'Phản hồi thân thiện',
      text: `Dạ em chào ${greeting} ạ! Cảm ơn mình đã nhắn tin, em hỗ trợ kiểm tra thông tin ngay cho anh/chị nhé.`,
    },
    {
      title: 'Hỏi rõ nhu cầu',
      text: `Dạ ${greeting} đang cần tư vấn thêm về sản phẩm/dịch vụ nào để em gửi thông tin chi tiết và báo giá phù hợp nhất ạ?`,
    },
    {
      title: 'Xin SĐT chốt đơn',
      text: `Dạ nếu ${greeting} cần hỗ trợ gấp, mình để lại SĐT giúp em để bên em gọi xác nhận nhanh nhất nhé ạ.`,
    },
  ];
}

function buildFallbackSummary(messages = [], visitorName = '') {
  const clean = messages
    .filter((m) => m && typeof m.content === 'string' && m.content.trim())
    .slice(-12);
  const customerMsgs = clean.filter((m) => m.role === 'visitor');
  const replyMsgs = clean.filter((m) => m.role !== 'visitor');

  const lastCustomer = customerMsgs[customerMsgs.length - 1]?.content?.trim() || '';
  const allCustomerText = customerMsgs.map((m) => m.content).join(' ').toLowerCase();

  const topic = /(giá|bao nhiêu|gói|phí|báo giá)/i.test(allCustomerText)
    ? 'Khách đang hỏi về giá / gói dịch vụ.'
    : /(ship|giao hàng|địa chỉ)/i.test(allCustomerText)
      ? 'Khách đang hỏi về giao hàng / địa chỉ.'
      : /(lỗi|hỏng|không được|hỗ trợ|bảo hành)/i.test(allCustomerText)
        ? 'Khách cần hỗ trợ kỹ thuật / xử lý vấn đề.'
        : lastCustomer
          ? `Nội dung gần nhất của khách: "${lastCustomer.slice(0, 120)}${lastCustomer.length > 120 ? '…' : ''}"`
          : 'Chưa có tin nhắn văn bản từ khách.';

  const statusLine = replyMsgs.length === 0
    ? 'Chưa có phản hồi nào từ shop hoặc AI.'
    : clean[clean.length - 1]?.role === 'visitor'
      ? `Khách vừa nhắn thêm (${customerMsgs.length} tin khách / ${replyMsgs.length} tin phản hồi) — đang chờ bạn trả lời.`
      : `Shop/AI đã phản hồi gần nhất (${customerMsgs.length} tin khách / ${replyMsgs.length} tin phản hồi).`;

  const nextStep = /(giá|bao nhiêu|báo giá)/i.test(allCustomerText)
    ? 'Gợi ý: Gửi báo giá ngắn gọn kèm câu hỏi chốt nhu cầu hoặc xin SĐT.'
    : clean[clean.length - 1]?.role === 'visitor'
      ? `Gợi ý: Phản hồi sớm cho ${visitorName || 'khách'} để giữ nhịp chốt đơn.`
      : 'Gợi ý: Gắn nhãn theo dõi để nhắc lại sau 24 giờ nếu khách chưa phản hồi.';

  return [topic, statusLine, nextStep];
}

class InboxCrmController {
  /**
   * GET /api/ai/chatbot/inbox/crm-meta
   */
  async getCrmMetaMap(req, res) {
    try {
      await ensureInboxCrmTables();
      const ownerId = resolveWorkspaceOwnerId(req.user);
      const { rows } = await pool.query(
        `SELECT conversation_type, conversation_id, crm_tag, internal_note, follow_up_at, follow_up_note, updated_at
         FROM inbox_conversation_crm_meta
         WHERE owner_user_id = $1`,
        [ownerId]
      );
      const map = {};
      for (const row of rows) {
        map[`${row.conversation_type}-${row.conversation_id}`] = {
          crmTag: row.crm_tag || '',
          internalNote: row.internal_note || '',
          followUpAt: row.follow_up_at || null,
          followUpNote: row.follow_up_note || '',
          updatedAt: row.updated_at,
        };
      }
      return res.json({ success: true, data: map });
    } catch (err) {
      console.error('[InboxCrmController] getCrmMetaMap error:', err);
      return res.status(500).json({ success: false, message: 'Không thể tải nhãn và ghi chú hội thoại' });
    }
  }

  /**
   * PUT /api/ai/chatbot/inbox/conversations/:id/crm-meta
   */
  async upsertConversationCrmMeta(req, res) {
    try {
      await ensureInboxCrmTables();
      const ownerId = resolveWorkspaceOwnerId(req.user);
      const conversationId = Number(req.params.id);
      if (!Number.isInteger(conversationId) || conversationId <= 0) {
        return res.status(400).json({ success: false, message: 'ID hội thoại không hợp lệ' });
      }
      const conversationType = String(req.body?.type || 'zalo_personal').trim().slice(0, 40) || 'zalo_personal';
      const crmTag = String(req.body?.crmTag ?? '').trim();
      if (!ALLOWED_CRM_TAGS.has(crmTag)) {
        return res.status(400).json({ success: false, message: 'Nhãn phân loại không hợp lệ' });
      }
      const internalNote = String(req.body?.internalNote ?? '').trim().slice(0, 2000);
      const rawFollowUpAt = req.body?.followUpAt;
      let followUpAt = null;
      if (rawFollowUpAt) {
        const parsed = new Date(rawFollowUpAt);
        if (Number.isNaN(parsed.getTime())) {
          return res.status(400).json({ success: false, message: 'Thời gian hẹn nhắc không hợp lệ' });
        }
        followUpAt = parsed.toISOString();
      }
      const followUpNote = String(req.body?.followUpNote ?? '').trim().slice(0, 300);

      const { rows } = await pool.query(
        `INSERT INTO inbox_conversation_crm_meta
           (owner_user_id, conversation_type, conversation_id, crm_tag, internal_note, follow_up_at, follow_up_note, updated_by, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
         ON CONFLICT (owner_user_id, conversation_type, conversation_id)
         DO UPDATE SET
           crm_tag = EXCLUDED.crm_tag,
           internal_note = EXCLUDED.internal_note,
           follow_up_at = EXCLUDED.follow_up_at,
           follow_up_note = EXCLUDED.follow_up_note,
           updated_by = EXCLUDED.updated_by,
           updated_at = NOW()
         RETURNING conversation_type, conversation_id, crm_tag, internal_note, follow_up_at, follow_up_note, updated_at`,
        [ownerId, conversationType, conversationId, crmTag, internalNote, followUpAt, followUpNote, req.user?.id || ownerId]
      );

      const saved = rows[0];
      return res.json({
        success: true,
        data: {
          key: `${saved.conversation_type}-${saved.conversation_id}`,
          crmTag: saved.crm_tag || '',
          internalNote: saved.internal_note || '',
          followUpAt: saved.follow_up_at || null,
          followUpNote: saved.follow_up_note || '',
          updatedAt: saved.updated_at,
        },
      });
    } catch (err) {
      console.error('[InboxCrmController] upsertConversationCrmMeta error:', err);
      return res.status(500).json({ success: false, message: 'Không thể lưu thông tin chăm sóc khách hàng' });
    }
  }

  /**
   * GET /api/ai/chatbot/inbox/quick-replies
   */
  async getQuickReplies(req, res) {
    try {
      await ensureInboxCrmTables();
      const ownerId = resolveWorkspaceOwnerId(req.user);
      const { rows } = await pool.query(
        `SELECT id, shortcut, label, content, sort_order
         FROM inbox_quick_replies
         WHERE owner_user_id = $1
         ORDER BY sort_order ASC, id ASC`,
        [ownerId]
      );

      if (rows.length === 0) {
        return res.json({
          success: true,
          data: DEFAULT_QUICK_REPLIES.map((item, idx) => ({
            id: `default-${idx}`,
            shortcut: item.shortcut,
            label: item.label,
            content: item.content,
            isDefault: true,
          })),
        });
      }

      return res.json({
        success: true,
        data: rows.map((r) => ({
          id: String(r.id),
          shortcut: r.shortcut,
          label: r.label,
          content: r.content,
        })),
      });
    } catch (err) {
      console.error('[InboxCrmController] getQuickReplies error:', err);
      return res.status(500).json({ success: false, message: 'Không thể tải mẫu trả lời nhanh' });
    }
  }

  /**
   * PUT /api/ai/chatbot/inbox/quick-replies
   */
  async saveQuickReplies(req, res) {
    const client = await pool.connect();
    try {
      await ensureInboxCrmTables();
      const ownerId = resolveWorkspaceOwnerId(req.user);
      const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
      const sanitized = rawItems
        .slice(0, 30)
        .map((item, idx) => {
          const shortcut = String(item?.shortcut || '')
            .trim()
            .toLowerCase()
            .replace(/^\/+/, '')
            .replace(/[^a-z0-9_-]/g, '')
            .slice(0, 30);
          const label = String(item?.label || '').trim().slice(0, 100);
          const content = String(item?.content || '').trim().slice(0, 1500);
          return {
            shortcut: shortcut || `mau${idx + 1}`,
            label: label || `Mẫu ${idx + 1}`,
            content,
            sortOrder: idx,
          };
        })
        .filter((item) => item.content.length > 0);

      await client.query('BEGIN');
      await client.query('DELETE FROM inbox_quick_replies WHERE owner_user_id = $1', [ownerId]);
      const inserted = [];
      for (const item of sanitized) {
        const { rows } = await client.query(
          `INSERT INTO inbox_quick_replies (owner_user_id, shortcut, label, content, sort_order)
           VALUES ($1, $2, $3, $4, $5)
           RETURNING id, shortcut, label, content`,
          [ownerId, item.shortcut, item.label, item.content, item.sortOrder]
        );
        inserted.push({
          id: String(rows[0].id),
          shortcut: rows[0].shortcut,
          label: rows[0].label,
          content: rows[0].content,
        });
      }
      await client.query('COMMIT');

      return res.json({ success: true, data: inserted });
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      console.error('[InboxCrmController] saveQuickReplies error:', err);
      return res.status(500).json({ success: false, message: 'Không thể lưu danh sách mẫu trả lời nhanh' });
    } finally {
      client.release();
    }
  }

  /**
   * POST /api/ai/chatbot/inbox/conversations/:id/ai-assist
   * body: { mode: 'suggest_replies' | 'summarize', messages: [...], visitorName }
   */
  async aiAssistConversation(req, res) {
    try {
      const mode = req.body?.mode === 'summarize' ? 'summarize' : 'suggest_replies';
      const rawMessages = Array.isArray(req.body?.messages) ? req.body.messages.slice(-15) : [];
      const visitorName = String(req.body?.visitorName || '').trim().slice(0, 80);

      if (mode === 'summarize') {
        const bullets = buildFallbackSummary(rawMessages, visitorName);
        return res.json({
          success: true,
          data: {
            mode: 'summarize',
            bullets,
          },
        });
      }

      const suggestions = buildFallbackSuggestions(rawMessages, visitorName);
      return res.json({
        success: true,
        data: {
          mode: 'suggest_replies',
          suggestions,
        },
      });
    } catch (err) {
      console.error('[InboxCrmController] aiAssistConversation error:', err);
      return res.status(500).json({ success: false, message: 'Không thể tạo gợi ý lúc này' });
    }
  }

  /**
   * GET /api/ai/chatbot/inbox/follow-ups
   * Danh sách khách đang hẹn nhắc lại (ưu tiên quá hạn và trong 24h tới).
   */
  async getFollowUps(req, res) {
    try {
      await ensureInboxCrmTables();
      const ownerId = resolveWorkspaceOwnerId(req.user);
      const { rows } = await pool.query(
        `SELECT conversation_type, conversation_id, crm_tag, internal_note, follow_up_at, follow_up_note
         FROM inbox_conversation_crm_meta
         WHERE owner_user_id = $1 AND follow_up_at IS NOT NULL
         ORDER BY follow_up_at ASC
         LIMIT 20`,
        [ownerId]
      );
      return res.json({
        success: true,
        data: rows.map((r) => ({
          conversationType: r.conversation_type,
          conversationId: r.conversation_id,
          crmTag: r.crm_tag || '',
          internalNote: r.internal_note || '',
          followUpAt: r.follow_up_at,
          followUpNote: r.follow_up_note || '',
        })),
      });
    } catch (err) {
      console.error('[InboxCrmController] getFollowUps error:', err);
      return res.status(500).json({ success: false, message: 'Không thể tải danh sách hẹn nhắc lại' });
    }
  }

  /**
   * GET /api/ai/chatbot/inbox/bank-account
   */
  async getBankAccount(req, res) {
    try {
      await ensureInboxCrmTables();
      const ownerId = resolveWorkspaceOwnerId(req.user);
      const { rows } = await pool.query(
        `SELECT bank_bin, bank_name, account_no, account_name, updated_at
         FROM workspace_bank_accounts
         WHERE owner_user_id = $1`,
        [ownerId]
      );
      const row = rows[0] || null;
      return res.json({
        success: true,
        data: row
          ? {
              bankBin: row.bank_bin,
              bankName: row.bank_name,
              accountNo: row.account_no,
              accountName: row.account_name,
              updatedAt: row.updated_at,
            }
          : null,
      });
    } catch (err) {
      console.error('[InboxCrmController] getBankAccount error:', err);
      return res.status(500).json({ success: false, message: 'Không thể tải thông tin ngân hàng' });
    }
  }

  /**
   * PUT /api/ai/chatbot/inbox/bank-account
   */
  async saveBankAccount(req, res) {
    try {
      await ensureInboxCrmTables();
      const ownerId = resolveWorkspaceOwnerId(req.user);
      const bankBin = String(req.body?.bankBin || '').trim().replace(/[^0-9A-Za-z]/g, '').slice(0, 20);
      const bankName = String(req.body?.bankName || '').trim().slice(0, 120);
      const accountNo = String(req.body?.accountNo || '').trim().replace(/\s+/g, '').slice(0, 50);
      const accountName = String(req.body?.accountName || '').trim().toUpperCase().slice(0, 120);

      if (!bankBin || !accountNo || !accountName) {
        return res.status(400).json({
          success: false,
          message: 'Vui lòng nhập đầy đủ Ngân hàng, Số tài khoản và Tên chủ tài khoản',
        });
      }

      const { rows } = await pool.query(
        `INSERT INTO workspace_bank_accounts (owner_user_id, bank_bin, bank_name, account_no, account_name, updated_at)
         VALUES ($1, $2, $3, $4, $5, NOW())
         ON CONFLICT (owner_user_id)
         DO UPDATE SET
           bank_bin = EXCLUDED.bank_bin,
           bank_name = EXCLUDED.bank_name,
           account_no = EXCLUDED.account_no,
           account_name = EXCLUDED.account_name,
           updated_at = NOW()
         RETURNING bank_bin, bank_name, account_no, account_name, updated_at`,
        [ownerId, bankBin, bankName || bankBin, accountNo, accountName]
      );
      const saved = rows[0];
      return res.json({
        success: true,
        data: {
          bankBin: saved.bank_bin,
          bankName: saved.bank_name,
          accountNo: saved.account_no,
          accountName: saved.account_name,
          updatedAt: saved.updated_at,
        },
      });
    } catch (err) {
      console.error('[InboxCrmController] saveBankAccount error:', err);
      return res.status(500).json({ success: false, message: 'Không thể lưu thông tin ngân hàng' });
    }
  }
}

export default new InboxCrmController();
