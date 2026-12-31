import db from '../../config/database.js';

export const PIPELINE_STAGES = [
  { key: 'new', label: 'Khách mới', color: '#E85A1B' },
  { key: 'contacted', label: 'Đã liên hệ', color: '#2563EB' },
  { key: 'consulting', label: 'Đang tư vấn / Báo giá', color: '#D97706' },
  { key: 'negotiating', label: 'Chờ thanh toán', color: '#7C3AED' },
  { key: 'won', label: 'Đã chốt đơn', color: '#059669' },
  { key: 'lost', label: 'Tạm dừng', color: '#8A8177' },
];

const VALID_STAGE_KEYS = new Set(PIPELINE_STAGES.map((s) => s.key));

/**
 * Chấm điểm tiềm năng (0–100) và phân loại nhiệt độ (hot / warm / cold).
 */
export function computeLeadScore({
  hasEmail = false,
  hasPhone = false,
  dealValue = 0,
  pipelineStage = 'new',
  interactionCount = 0,
  daysSinceActivity = 999,
}) {
  let score = 10;
  if (hasPhone) score += 15;
  if (hasEmail) score += 10;
  if (Number(dealValue) > 0) score += 15;
  if (Number(dealValue) >= 3000000) score += 10;

  if (pipelineStage === 'contacted') score += 10;
  else if (pipelineStage === 'consulting') score += 20;
  else if (pipelineStage === 'negotiating') score += 30;
  else if (pipelineStage === 'won') score += 35;

  score += Math.min(20, Number(interactionCount || 0) * 5);

  if (daysSinceActivity <= 3) score += 15;
  else if (daysSinceActivity <= 14) score += 8;
  else if (daysSinceActivity > 30) score -= 10;

  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const temperature = clamped >= 70 ? 'hot' : clamped >= 35 ? 'warm' : 'cold';
  return { score: clamped, temperature };
}

class CrmPipelineService {
  async getPipelineBoard(workspaceOwnerId) {
    const { rows } = await db.query(
      `SELECT id, full_name, email, phone, customer_source,
              COALESCE(pipeline_stage, 'new') AS pipeline_stage,
              COALESCE(deal_value, 0)::bigint AS deal_value,
              COALESCE(lead_score, 0)::int AS lead_score,
              COALESCE(lead_temperature, 'cold') AS lead_temperature,
              utm_source, last_activity_at, created_at, updated_at
       FROM customers
       WHERE COALESCE(workspace_owner_id, id_user) = $1
       ORDER BY COALESCE(lead_score, 0) DESC, updated_at DESC NULLS LAST, id DESC
       LIMIT 300`,
      [workspaceOwnerId]
    );

    const byStage = Object.fromEntries(PIPELINE_STAGES.map((s) => [s.key, []]));
    let totalPipelineValue = 0;
    let wonValue = 0;
    let wonCount = 0;
    let hotCount = 0;

    for (const r of rows) {
      const stage = VALID_STAGE_KEYS.has(r.pipeline_stage) ? r.pipeline_stage : 'new';
      const dealVal = Number(r.deal_value) || 0;
      const item = {
        id: Number(r.id),
        fullName: r.full_name || r.email || r.phone || `Khách #${r.id}`,
        email: r.email || '',
        phone: r.phone || '',
        source: r.utm_source || r.customer_source || 'direct',
        pipelineStage: stage,
        dealValue: dealVal,
        leadScore: Number(r.lead_score) || 0,
        leadTemperature: r.lead_temperature || 'cold',
        lastActivityAt: r.last_activity_at || r.updated_at || r.created_at,
      };
      byStage[stage].push(item);
      if (stage !== 'lost') totalPipelineValue += dealVal;
      if (stage === 'won') {
        wonValue += dealVal;
        wonCount += 1;
      }
      if (item.leadTemperature === 'hot') hotCount += 1;
    }

    const columns = PIPELINE_STAGES.map((stage) => {
      const items = byStage[stage.key] || [];
      return {
        ...stage,
        count: items.length,
        totalValue: items.reduce((sum, item) => sum + item.dealValue, 0),
        items,
      };
    });

    const totalCustomers = rows.length;
    const winRate = totalCustomers > 0 ? Math.round((wonCount / totalCustomers) * 100) : 0;

    return {
      columns,
      summary: {
        totalCustomers,
        totalPipelineValue,
        wonValue,
        wonCount,
        hotCount,
        winRate,
      },
    };
  }

  async updateCustomerPipeline(workspaceOwnerId, customerId, { stage, dealValue, utmSource } = {}) {
    const sets = [];
    const values = [];
    let idx = 1;

    if (stage !== undefined) {
      const cleanStage = String(stage).trim().toLowerCase();
      if (!VALID_STAGE_KEYS.has(cleanStage)) {
        const err = new Error('Giai đoạn phễu không hợp lệ');
        err.statusCode = 400;
        throw err;
      }
      sets.push(`pipeline_stage = $${idx++}`);
      values.push(cleanStage);
    }

    if (dealValue !== undefined) {
      const parsedVal = Math.max(0, Math.round(Number(dealValue) || 0));
      sets.push(`deal_value = $${idx++}`);
      values.push(parsedVal);
    }

    if (utmSource !== undefined) {
      sets.push(`utm_source = $${idx++}`);
      values.push(String(utmSource || '').trim().slice(0, 120) || null);
    }

    if (sets.length === 0) {
      const err = new Error('Không có thông tin nào để cập nhật');
      err.statusCode = 400;
      throw err;
    }

    sets.push('last_activity_at = NOW()', 'updated_at = NOW()');
    values.push(customerId, workspaceOwnerId);

    const { rows } = await db.query(
      `UPDATE customers
       SET ${sets.join(', ')}
       WHERE id = $${idx++} AND COALESCE(workspace_owner_id, id_user) = $${idx}
       RETURNING id, full_name, email, phone, pipeline_stage, deal_value, lead_score, lead_temperature, utm_source, last_activity_at`,
      values
    );

    const row = rows[0];
    if (!row) {
      const err = new Error('Không tìm thấy khách hàng trong không gian làm việc');
      err.statusCode = 404;
      throw err;
    }

    // Tự động tính lại điểm tiềm năng cho khách vừa cập nhật
    const { score, temperature } = computeLeadScore({
      hasEmail: Boolean(row.email),
      hasPhone: Boolean(row.phone),
      dealValue: Number(row.deal_value) || 0,
      pipelineStage: row.pipeline_stage || 'new',
      interactionCount: 1,
      daysSinceActivity: 0,
    });

    await db.query(
      `UPDATE customers SET lead_score = $1, lead_temperature = $2 WHERE id = $3`,
      [score, temperature, row.id]
    );

    return {
      id: Number(row.id),
      fullName: row.full_name,
      pipelineStage: row.pipeline_stage,
      dealValue: Number(row.deal_value) || 0,
      leadScore: score,
      leadTemperature: temperature,
      utmSource: row.utm_source || null,
    };
  }

  async recalculateWorkspaceLeadScores(workspaceOwnerId) {
    const { rows } = await db.query(
      `SELECT c.id, c.email, c.phone,
              COALESCE(c.pipeline_stage, 'new') AS pipeline_stage,
              COALESCE(c.deal_value, 0)::bigint AS deal_value,
              COALESCE(c.last_activity_at, c.updated_at, c.created_at) AS last_at,
              (SELECT COUNT(*)::int FROM campaign_executions e WHERE e.id_customer = c.id) AS exec_count
       FROM customers c
       WHERE COALESCE(c.workspace_owner_id, c.id_user) = $1
       LIMIT 1000`,
      [workspaceOwnerId]
    );

    const now = Date.now();
    let updated = 0;
    for (const r of rows) {
      const lastMs = r.last_at ? new Date(r.last_at).getTime() : 0;
      const daysSinceActivity = lastMs > 0 ? Math.max(0, (now - lastMs) / (1000 * 60 * 60 * 24)) : 999;
      const { score, temperature } = computeLeadScore({
        hasEmail: Boolean(r.email),
        hasPhone: Boolean(r.phone),
        dealValue: Number(r.deal_value) || 0,
        pipelineStage: r.pipeline_stage,
        interactionCount: Number(r.exec_count) || 0,
        daysSinceActivity,
      });
      await db.query(
        `UPDATE customers SET lead_score = $1, lead_temperature = $2 WHERE id = $3`,
        [score, temperature, r.id]
      );
      updated += 1;
    }

    return { updated };
  }

  async getSmartSegments(workspaceOwnerId) {
    const { rows } = await db.query(
      `SELECT
         COUNT(*) FILTER (WHERE COALESCE(lead_score, 0) >= 70 AND COALESCE(pipeline_stage, 'new') NOT IN ('won', 'lost'))::int AS hot_leads,
         COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '7 days')::int AS recent_7d,
         COUNT(*) FILTER (WHERE COALESCE(pipeline_stage, 'new') IN ('consulting', 'negotiating'))::int AS active_deals,
         COUNT(*) FILTER (WHERE COALESCE(last_activity_at, updated_at, created_at) < NOW() - INTERVAL '30 days' AND COALESCE(pipeline_stage, 'new') <> 'lost')::int AS dormant_30d,
         COUNT(*) FILTER (WHERE COALESCE(pipeline_stage, 'new') = 'won' OR COALESCE(deal_value, 0) >= 3000000)::int AS vip_won
       FROM customers
       WHERE COALESCE(workspace_owner_id, id_user) = $1`,
      [workspaceOwnerId]
    );

    const c = rows[0] || {};
    return [
      {
        key: 'hot_leads',
        title: 'Khách nóng sẵn sàng chốt',
        description: 'Điểm tiềm năng ≥ 70 và chưa chốt đơn — nên nhắn chăm sóc ưu tiên ngay.',
        count: Number(c.hot_leads) || 0,
        badge: '🔥 Ưu tiên cao',
        aiPrompt: 'Hãy soạn cho tôi 1 tin nhắn Zalo ngắn gọn, tự nhiên để chốt đơn nhóm khách nóng (đã quan tâm sâu nhưng chưa thanh toán) kèm lời mời tư vấn 1-1.',
      },
      {
        key: 'recent_7d',
        title: 'Khách mới 7 ngày gần đây',
        description: 'Vừa để lại thông tin hoặc mới thêm vào hệ thống tuần này.',
        count: Number(c.recent_7d) || 0,
        badge: '✨ Mới vào phễu',
        aiPrompt: 'Hãy soạn 1 chuỗi chào mừng gồm 1 tin Zalo và 1 Email thân thiện dành cho khách mới đăng ký trong 7 ngày qua.',
      },
      {
        key: 'active_deals',
        title: 'Đang tư vấn / Báo giá',
        description: 'Khách đang ở bước Đang tư vấn hoặc Chờ thanh toán.',
        count: Number(c.active_deals) || 0,
        badge: '💬 Đang thương lượng',
        aiPrompt: 'Hãy viết mẫu tin nhắn hỏi thăm nhẹ nhàng sau khi đã gửi báo giá 24 giờ để giúp khách ra quyết định mà không gây áp lực.',
      },
      {
        key: 'dormant_30d',
        title: 'Khách ngủ quên (>30 ngày)',
        description: 'Hơn 30 ngày chưa có tương tác — rất phù hợp để gửi ưu đãi quay lại.',
        count: Number(c.dormant_30d) || 0,
        badge: '⏰ Đánh thức lại',
        aiPrompt: 'Hãy viết 1 chiến dịch Win-back đánh thức khách hàng đã hơn 30 ngày chưa tương tác kèm ưu đãi đặc biệt cuối tuần.',
      },
      {
        key: 'vip_won',
        title: 'Khách đã chốt & VIP',
        description: 'Khách đã mua hàng hoặc có giá trị đơn từ 3 triệu trở lên.',
        count: Number(c.vip_won) || 0,
        badge: '⭐ Chăm sóc VIP',
        aiPrompt: 'Hãy soạn tin nhắn cảm ơn khách VIP sau khi mua hàng và khéo léo xin đánh giá + giới thiệu bạn bè.',
      },
    ];
  }
}

export default new CrmPipelineService();
