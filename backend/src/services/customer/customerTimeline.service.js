import db from '../../config/database.js';

/**
 * Gom lịch sử 360° của một khách hàng trong workspace trong 1 truy vấn gọn:
 * - Thông tin cơ bản + thẻ đang gắn
 * - Chiến dịch đã gửi (campaign_executions)
 * - Biểu mẫu đã điền (form_submissions)
 * - Liên hệ / tin nhắn gần đây (chatbot_contact_alerts)
 */
export async function getCustomer360Timeline({ workspaceOwnerId, customerId }) {
  const custRes = await db.query(
    `SELECT id, full_name, email, phone, customer_source, notes, created_at, updated_at
     FROM customers
     WHERE id = $1 AND COALESCE(workspace_owner_id, id_user) = $2
     LIMIT 1`,
    [customerId, workspaceOwnerId]
  );
  const customer = custRes.rows[0];
  if (!customer) {
    const err = new Error('Không tìm thấy khách hàng.');
    err.statusCode = 404;
    throw err;
  }

  const phoneDigits = String(customer.phone || '').replace(/\D+/g, '');
  const emailLower = String(customer.email || '').trim().toLowerCase();

  const [tagsRes, execRes, formsRes, inboxRes] = await Promise.all([
    db.query(
      `SELECT t.id, t.name, t.color
       FROM customer_tag_assignments a
       INNER JOIN customer_tags t ON t.id = a.tag_id
       WHERE a.customer_id = $1
       ORDER BY t.name ASC`,
      [customerId]
    ).catch(() => ({ rows: [] })),
    db.query(
      `SELECT e.id, e.status, e.node_subtype, e.error_message, e.created_at,
              c.id AS campaign_id, c.campaign_name, c.campaign_type
       FROM campaign_executions e
       LEFT JOIN campaigns c ON c.id = e.id_campaign
       WHERE e.id_customer = $1
       ORDER BY e.created_at DESC
       LIMIT 20`,
      [customerId]
    ).catch(() => ({ rows: [] })),
    (emailLower || phoneDigits)
      ? db.query(
          `SELECT fs.id, fs.created_at, f.id AS form_id, f.title AS form_title
           FROM form_submissions fs
           INNER JOIN forms f ON f.id = fs.form_id
           WHERE f.workspace_owner_id = $1
             AND (
               ($2 <> '' AND LOWER(COALESCE(fs.data->>'email', '')) = $2)
               OR ($3 <> '' AND regexp_replace(COALESCE(fs.data->>'phone', ''), '\\D', '', 'g') = $3)
             )
           ORDER BY fs.created_at DESC
           LIMIT 10`,
          [workspaceOwnerId, emailLower, phoneDigits]
        ).catch(() => ({ rows: [] }))
      : Promise.resolve({ rows: [] }),
    (emailLower || phoneDigits)
      ? db.query(
          `SELECT id, channel, summary, handled_at, created_at
           FROM chatbot_contact_alerts
           WHERE id_user = $1
             AND (
               ($2 <> '' AND LOWER(COALESCE(contact_email, '')) = $2)
               OR ($3 <> '' AND regexp_replace(COALESCE(contact_phone, ''), '\\D', '', 'g') = $3)
             )
           ORDER BY created_at DESC
           LIMIT 10`,
          [workspaceOwnerId, emailLower, phoneDigits]
        ).catch(() => ({ rows: [] }))
      : Promise.resolve({ rows: [] }),
  ]);

  const events = [];
  for (const row of execRes.rows || []) {
    events.push({
      id: `camp-${row.id}`,
      kind: 'campaign',
      title: row.campaign_name || `Chiến dịch #${row.campaign_id || ''}`,
      status: row.status || 'sent',
      detail: row.error_message || `Kênh ${row.campaign_type || row.node_subtype || 'gửi tin'}`,
      at: row.created_at,
    });
  }
  for (const row of formsRes.rows || []) {
    events.push({
      id: `form-${row.id}`,
      kind: 'form',
      title: `Điền biểu mẫu: ${row.form_title || `#${row.form_id}`}`,
      status: 'submitted',
      detail: 'Khách tự để lại thông tin qua biểu mẫu',
      at: row.created_at,
    });
  }
  for (const row of inboxRes.rows || []) {
    events.push({
      id: `inbox-${row.id}`,
      kind: 'inbox',
      title: `Liên hệ qua ${row.channel || 'Hộp thư'}`,
      status: row.handled_at ? 'handled' : 'pending',
      detail: row.summary || 'Khách để lại tin nhắn cần tư vấn',
      at: row.created_at,
    });
  }

  events.sort((a, b) => new Date(b.at || 0).getTime() - new Date(a.at || 0).getTime());

  return {
    customer: {
      id: Number(customer.id),
      fullName: customer.full_name,
      email: customer.email,
      phone: customer.phone,
      source: customer.customer_source,
      notes: customer.notes,
      createdAt: customer.created_at,
    },
    tags: tagsRes.rows || [],
    events: events.slice(0, 30),
  };
}

export default {
  getCustomer360Timeline,
};
