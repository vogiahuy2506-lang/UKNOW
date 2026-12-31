import crypto from 'crypto';
import db from '../../config/database.js';

export const AUTOMATION_RECIPES = [
  {
    key: 'welcome_new_lead',
    title: 'Chào mừng khách mới tự động',
    description: 'Khách vừa điền Biểu mẫu trên Landing Page → tự động gửi tin Zalo chào mừng ngay và Email giới thiệu sau 10 phút.',
    channel: 'Zalo + Email',
    triggerLabel: 'Khi có khách gửi Biểu mẫu',
    aiPrompt: 'Hãy dựng giúp tôi kịch bản tự động chào mừng khách mới sau khi điền biểu mẫu: gửi tin Zalo thân thiện ngay lập tức và 1 email giới thiệu giải pháp sau 10 phút.',
  },
  {
    key: 'followup_after_quote',
    title: 'Hỏi thăm tự động sau báo giá',
    description: 'Khách đang ở bước Tư vấn / Báo giá → 24 giờ sau tự gửi tin hỏi thăm nhẹ nhàng giúp tăng tỷ lệ chốt đơn.',
    channel: 'Zalo',
    triggerLabel: 'Khi khách vào bước Đang tư vấn',
    aiPrompt: 'Hãy dựng kịch bản chăm sóc sau báo giá: sau 24 giờ gửi 1 tin nhắn Zalo hỏi thăm tinh tế xem khách còn băn khoăn gì về gói dịch vụ không.',
  },
  {
    key: 'appointment_reminder',
    title: 'Nhắc lịch hẹn thông minh',
    description: 'Tự động gửi tin nhắc lịch hẹn trước 24 giờ và 2 giờ giúp giảm tối đa tình trạng khách quên hẹn.',
    channel: 'Zalo + Email',
    triggerLabel: 'Trước giờ đặt lịch hẹn',
    aiPrompt: 'Hãy soạn chuỗi 2 tin nhắn nhắc lịch hẹn tự động (trước 24 giờ và trước 2 giờ) kèm địa chỉ và hướng dẫn chuẩn bị.',
  },
  {
    key: 'post_purchase_review',
    title: 'Xin đánh giá & Giới thiệu bạn bè',
    description: '3 ngày sau khi chốt đơn → tự gửi tin cảm ơn, xin đánh giá 5 sao và tặng mã ưu đãi khi giới thiệu bạn bè.',
    channel: 'Zalo',
    triggerLabel: '3 ngày sau khi Chốt đơn',
    aiPrompt: 'Hãy soạn tin nhắn cảm ơn khách đã mua hàng sau 3 ngày, khéo léo xin đánh giá thực tế và gửi ưu đãi cảm ơn khi giới thiệu bạn bè.',
  },
  {
    key: 'winback_dormant_30d',
    title: 'Đánh thức khách ngủ quên (>30 ngày)',
    description: 'Khách quá 30 ngày chưa tương tác → tự động gửi ưu đãi quay lại được cá nhân hóa theo tên.',
    channel: 'Zalo + Email',
    triggerLabel: '30 ngày không tương tác',
    aiPrompt: 'Hãy dựng chiến dịch Win-back đánh thức nhóm khách hơn 30 ngày chưa tương tác kèm ưu đãi đặc biệt quay lại trong tuần này.',
  },
  {
    key: 'vip_care',
    title: 'Chăm sóc Khách hàng VIP & Ưu đãi định kỳ',
    description: 'Gửi lời tri ân và quyền lợi ưu tiên hàng tháng cho nhóm khách VIP đã chốt đơn giá trị cao.',
    channel: 'Zalo + Email',
    triggerLabel: 'Định kỳ hàng tháng cho khách VIP',
    aiPrompt: 'Hãy soạn mẫu tin tri ân khách hàng VIP thân thiết kèm đặc quyền ưu tiên trải nghiệm sản phẩm mới.',
  },
];

export function buildUtmDestinationUrl(rawTargetUrl, { utmSource, utmMedium, utmCampaign } = {}) {
  const clean = String(rawTargetUrl || '').trim();
  if (!/^https?:\/\//i.test(clean)) {
    const err = new Error('Link đích phải bắt đầu bằng https:// hoặc http://');
    err.statusCode = 400;
    throw err;
  }
  const url = new URL(clean);
  if (utmSource) url.searchParams.set('utm_source', String(utmSource).trim());
  if (utmMedium) url.searchParams.set('utm_medium', String(utmMedium).trim());
  if (utmCampaign) url.searchParams.set('utm_campaign', String(utmCampaign).trim());
  return url.toString();
}

export function buildCmoRecommendationsFromMetrics({
  hotUnwonCount = 0,
  dormant30dCount = 0,
  lowConversionLanding = null,
  activeDealsValue = 0,
  activeAutomationCount = 0,
}) {
  const recs = [];

  if (hotUnwonCount > 0) {
    recs.push({
      id: 'hot_leads_followup',
      priority: 'high',
      badge: '🔥 Cơ hội chốt đơn ngay',
      title: `Có ${hotUnwonCount} khách nóng đang chờ bạn chốt đơn`,
      reason: 'Đây là nhóm khách có điểm tiềm năng ≥ 70 nhưng chưa chuyển sang Đã chốt đơn.',
      actionLabel: 'Nhờ AI soạn tin chốt đơn',
      actionUrl: `/assistant?prompt=${encodeURIComponent(
        `Tôi đang có ${hotUnwonCount} khách nóng điểm tiềm năng cao nhưng chưa chốt đơn. Hãy soạn cho tôi 1 tin nhắn Zalo ngắn gọn, chân thành và gợi mở chốt đơn ngay hôm nay.`
      )}`,
    });
  }

  if (lowConversionLanding) {
    recs.push({
      id: 'optimize_landing',
      priority: 'high',
      badge: '📈 Tăng tỷ lệ chuyển đổi',
      title: `Trang "${lowConversionLanding.title}" có ${lowConversionLanding.views} lượt xem nhưng tỷ lệ điền form còn thấp`,
      reason: 'Nên bật Thanh thông báo ưu đãi đầu trang (Promo Bar) hoặc tối ưu lại tiêu đề đầu trang.',
      actionLabel: 'Mở Studio tối ưu ngay',
      actionUrl: `/landing/${lowConversionLanding.id}`,
    });
  }

  if (dormant30dCount > 0) {
    recs.push({
      id: 'winback_dormant',
      priority: 'medium',
      badge: '⏰ Đánh thức doanh thu cũ',
      title: `Đánh thức ${dormant30dCount} khách hàng đã hơn 30 ngày chưa tương tác`,
      reason: 'Chi phí chăm lại khách cũ rẻ hơn 5 lần tìm khách mới — chỉ cần 1 tin nhắn ưu đãi nhẹ.',
      actionLabel: 'Chạy kịch bản đánh thức',
      actionUrl: `/assistant?prompt=${encodeURIComponent(
        `Hãy tạo giúp tôi 1 chiến dịch Zalo ngắn gọn để đánh thức ${dormant30dCount} khách hàng đã hơn 30 ngày chưa tương tác, tặng ưu đãi quay lại trong tuần này.`
      )}`,
    });
  }

  if (activeAutomationCount === 0) {
    recs.push({
      id: 'enable_welcome_automation',
      priority: 'medium',
      badge: '⚡ Tự động hóa 24/7',
      title: 'Bật kịch bản Chào mừng khách mới tự động',
      reason: 'Phản hồi trong 5 phút đầu giúp tăng tỷ lệ chốt đơn lên gấp 3 lần so với trả lời sau vài giờ.',
      actionLabel: 'Bật ngay trong tab Tự động hóa',
      actionUrl: '/reports?tab=automations',
    });
  }

  if (recs.length < 3) {
    recs.push({
      id: 'weekly_content_plan',
      priority: 'normal',
      badge: '📅 Kế hoạch tuần mới',
      title:
        activeDealsValue > 0
          ? `Lập lịch nội dung tuần này để đẩy ${activeDealsValue.toLocaleString('vi-VN')}đ đang chờ chốt`
          : 'Nhờ AI lập lịch nội dung & chiến dịch cho cả tuần này',
      reason: 'Duy trì xuất hiện đều đặn 3–5 lần/tuần giúp khách luôn nhớ tới thương hiệu của bạn.',
      actionLabel: 'Lập lịch với AI',
      actionUrl: `/assistant?prompt=${encodeURIComponent(
        'Hãy lập giúp tôi kế hoạch nội dung Marketing 7 ngày tới gồm 3 bài đăng mạng xã hội và 2 tin nhắn chăm sóc khách hàng trên Zalo theo hồ sơ doanh nghiệp của tôi.'
      )}`,
    });
  }

  return recs.slice(0, 3);
}

class MarketingHubService {
  async getAnalyticsOverview(workspaceOwnerId, days = 30) {
    const safeDays = Math.max(7, Math.min(365, Number(days) || 30));

    const [eventsRes, pipelineRes, utmRes, topLandingRes] = await Promise.all([
      db
        .query(
          `SELECT
             COUNT(*) FILTER (WHERE event_type = 'view')::int AS views,
             COUNT(*) FILTER (WHERE event_type = 'click')::int AS clicks
           FROM landing_page_events
           WHERE id_user = $1 AND created_at >= NOW() - ($2::text || ' days')::interval`,
          [workspaceOwnerId, safeDays]
        )
        .catch(() => ({ rows: [{ views: 0, clicks: 0 }] })),
      db
        .query(
          `SELECT
             COUNT(*)::int AS total_leads,
             COUNT(*) FILTER (WHERE COALESCE(pipeline_stage, 'new') IN ('consulting', 'negotiating'))::int AS consulting_count,
             COUNT(*) FILTER (WHERE COALESCE(pipeline_stage, 'new') = 'won')::int AS won_count,
             COALESCE(SUM(CASE WHEN COALESCE(pipeline_stage, 'new') <> 'lost' THEN COALESCE(deal_value, 0) ELSE 0 END), 0)::bigint AS pipeline_value,
             COALESCE(SUM(CASE WHEN COALESCE(pipeline_stage, 'new') = 'won' THEN COALESCE(deal_value, 0) ELSE 0 END), 0)::bigint AS won_value
           FROM customers
           WHERE COALESCE(workspace_owner_id, id_user) = $1
             AND created_at >= NOW() - ($2::text || ' days')::interval`,
          [workspaceOwnerId, safeDays]
        )
        .catch(() => ({ rows: [{}] })),
      db
        .query(
          `SELECT
             COALESCE(NULLIF(LOWER(TRIM(utm_source)), ''), 'direct') AS source,
             COUNT(*) FILTER (WHERE event_type = 'view')::int AS views,
             COUNT(*) FILTER (WHERE event_type = 'click')::int AS clicks
           FROM landing_page_events
           WHERE id_user = $1 AND created_at >= NOW() - ($2::text || ' days')::interval
           GROUP BY 1
           ORDER BY views DESC
           LIMIT 8`,
          [workspaceOwnerId, safeDays]
        )
        .catch(() => ({ rows: [] })),
      db
        .query(
          `SELECT lp.id, lp.title, lp.slug,
                  COUNT(e.id) FILTER (WHERE e.event_type = 'view')::int AS views,
                  COUNT(e.id) FILTER (WHERE e.event_type = 'click')::int AS clicks
           FROM landing_pages lp
           LEFT JOIN landing_page_events e
             ON e.landing_page_slug = lp.slug
            AND e.created_at >= NOW() - ($2::text || ' days')::interval
           WHERE COALESCE(lp.workspace_owner_id, lp.id_user) = $1
           GROUP BY lp.id, lp.title, lp.slug
           ORDER BY views DESC
           LIMIT 5`,
          [workspaceOwnerId, safeDays]
        )
        .catch(() => ({ rows: [] })),
    ]);

    const ev = eventsRes.rows[0] || {};
    const pl = pipelineRes.rows[0] || {};
    const views = Number(ev.views) || 0;
    const clicks = Number(ev.clicks) || 0;
    const leads = Number(pl.total_leads) || 0;
    const consulting = Number(pl.consulting_count) || 0;
    const won = Number(pl.won_count) || 0;

    return {
      days: safeDays,
      funnel: [
        { key: 'views', label: 'Lượt xem trang', count: views },
        { key: 'clicks', label: 'Bấm nút / Link', count: clicks },
        { key: 'leads', label: 'Khách để lại thông tin', count: leads },
        { key: 'consulting', label: 'Đang tư vấn / Báo giá', count: consulting },
        { key: 'won', label: 'Đã chốt đơn', count: won },
      ],
      revenue: {
        pipelineValue: Number(pl.pipeline_value) || 0,
        wonValue: Number(pl.won_value) || 0,
        conversionRate: views > 0 ? Math.round((leads / views) * 1000) / 10 : 0,
      },
      attribution: (utmRes.rows || []).map((r) => ({
        source: r.source,
        views: Number(r.views) || 0,
        clicks: Number(r.clicks) || 0,
        ctr: Number(r.views) > 0 ? Math.round((Number(r.clicks) / Number(r.views)) * 1000) / 10 : 0,
      })),
      topLandingPages: (topLandingRes.rows || []).map((r) => ({
        id: Number(r.id),
        title: r.title || r.slug,
        slug: r.slug,
        views: Number(r.views) || 0,
        clicks: Number(r.clicks) || 0,
      })),
    };
  }

  async listUtmLinks(workspaceOwnerId) {
    const { rows } = await db.query(
      `SELECT id, code, title, target_url, utm_source, utm_medium, utm_campaign, click_count, last_clicked_at, created_at
       FROM marketing_utm_links
       WHERE workspace_owner_id = $1
       ORDER BY created_at DESC
       LIMIT 100`,
      [workspaceOwnerId]
    );
    return rows.map((r) => ({
      id: Number(r.id),
      code: r.code,
      title: r.title,
      targetUrl: r.target_url,
      utmSource: r.utm_source,
      utmMedium: r.utm_medium,
      utmCampaign: r.utm_campaign,
      clickCount: Number(r.click_count) || 0,
      lastClickedAt: r.last_clicked_at,
      createdAt: r.created_at,
    }));
  }

  async createUtmLink(workspaceOwnerId, payload = {}) {
    const title = String(payload.title || '').trim().slice(0, 180) || 'Link chiến dịch';
    const utmSource = String(payload.utmSource || 'facebook').trim().toLowerCase().slice(0, 80);
    const utmMedium = String(payload.utmMedium || 'social').trim().toLowerCase().slice(0, 80);
    const utmCampaign = String(payload.utmCampaign || '').trim().slice(0, 120);
    const finalUrl = buildUtmDestinationUrl(payload.targetUrl, { utmSource, utmMedium, utmCampaign });
    const code = crypto.randomBytes(4).toString('hex');

    const { rows } = await db.query(
      `INSERT INTO marketing_utm_links (workspace_owner_id, code, title, target_url, utm_source, utm_medium, utm_campaign)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, code, title, target_url, utm_source, utm_medium, utm_campaign, click_count, created_at`,
      [workspaceOwnerId, code, title, finalUrl, utmSource, utmMedium, utmCampaign]
    );
    const r = rows[0];
    return {
      id: Number(r.id),
      code: r.code,
      title: r.title,
      targetUrl: r.target_url,
      utmSource: r.utm_source,
      utmMedium: r.utm_medium,
      utmCampaign: r.utm_campaign,
      clickCount: Number(r.click_count) || 0,
      createdAt: r.created_at,
    };
  }

  async deleteUtmLink(workspaceOwnerId, id) {
    await db.query(
      `DELETE FROM marketing_utm_links WHERE workspace_owner_id = $1 AND id = $2`,
      [workspaceOwnerId, id]
    );
    return { deleted: true };
  }

  async resolveAndCountUtmLink(code) {
    const { rows } = await db.query(
      `UPDATE marketing_utm_links
       SET click_count = click_count + 1, last_clicked_at = NOW()
       WHERE code = $1
       RETURNING target_url`,
      [String(code || '').trim()]
    );
    return rows[0]?.target_url || null;
  }

  async getCalendarItems(workspaceOwnerId) {
    const [campaignsRes, tiktokRes] = await Promise.all([
      db
        .query(
          `SELECT id, campaign_name, campaign_type, status, COALESCE(updated_at, created_at) AS event_at
           FROM campaigns
           WHERE COALESCE(workspace_owner_id, id_user) = $1
           ORDER BY COALESCE(updated_at, created_at) DESC
           LIMIT 40`,
          [workspaceOwnerId]
        )
        .catch(() => ({ rows: [] })),
      db
        .query(
          `SELECT id, COALESCE(caption, 'Bài đăng TikTok') AS title, status, COALESCE(scheduled_at, created_at) AS event_at
           FROM tiktok_scheduled_posts
           WHERE workspace_owner_id = $1
           ORDER BY COALESCE(scheduled_at, created_at) DESC
           LIMIT 30`,
          [workspaceOwnerId]
        )
        .catch(() => ({ rows: [] })),
    ]);

    const items = [];
    for (const c of campaignsRes.rows || []) {
      items.push({
        id: `camp-${c.id}`,
        kind: 'campaign',
        channel: c.campaign_type || 'zalo',
        title: c.campaign_name || `Chiến dịch #${c.id}`,
        status: c.status || 'draft',
        date: c.event_at,
        link: `/campaigns/${c.id}`,
      });
    }
    for (const t of tiktokRes.rows || []) {
      items.push({
        id: `tt-${t.id}`,
        kind: 'social',
        channel: 'tiktok',
        title: String(t.title || 'Bài đăng TikTok').slice(0, 80),
        status: t.status || 'scheduled',
        date: t.event_at,
        link: '/settings/channels',
      });
    }
    return items.sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
  }

  async listAutomationRecipes(workspaceOwnerId) {
    const { rows } = await db
      .query(
        `SELECT recipe_key, is_active, campaign_id, activated_at
         FROM marketing_automation_recipes
         WHERE workspace_owner_id = $1`,
        [workspaceOwnerId]
      )
      .catch(() => ({ rows: [] }));
    const byKey = new Map(rows.map((r) => [r.recipe_key, r]));
    return AUTOMATION_RECIPES.map((recipe) => {
      const state = byKey.get(recipe.key);
      return {
        ...recipe,
        isActive: Boolean(state?.is_active),
        activatedAt: state?.activated_at || null,
      };
    });
  }

  async toggleAutomationRecipe(workspaceOwnerId, recipeKey, isActive = true) {
    const found = AUTOMATION_RECIPES.find((r) => r.key === recipeKey);
    if (!found) {
      const err = new Error('Kịch bản tự động không tồn tại');
      err.statusCode = 404;
      throw err;
    }
    await db.query(
      `INSERT INTO marketing_automation_recipes (workspace_owner_id, recipe_key, is_active, activated_at, updated_at)
       VALUES ($1, $2, $3, NOW(), NOW())
       ON CONFLICT (workspace_owner_id, recipe_key)
       DO UPDATE SET is_active = EXCLUDED.is_active, updated_at = NOW()`,
      [workspaceOwnerId, recipeKey, Boolean(isActive)]
    );
    return { ...found, isActive: Boolean(isActive) };
  }

  async getCmoRecommendations(workspaceOwnerId) {
    const [custRes, landingRes, autoRes] = await Promise.all([
      db
        .query(
          `SELECT
             COUNT(*) FILTER (WHERE COALESCE(lead_score, 0) >= 70 AND COALESCE(pipeline_stage, 'new') NOT IN ('won', 'lost'))::int AS hot_unwon,
             COUNT(*) FILTER (WHERE COALESCE(last_activity_at, updated_at, created_at) < NOW() - INTERVAL '30 days' AND COALESCE(pipeline_stage, 'new') <> 'lost')::int AS dormant_30d,
             COALESCE(SUM(CASE WHEN COALESCE(pipeline_stage, 'new') IN ('consulting', 'negotiating') THEN COALESCE(deal_value, 0) ELSE 0 END), 0)::bigint AS active_deals_value
           FROM customers
           WHERE COALESCE(workspace_owner_id, id_user) = $1`,
          [workspaceOwnerId]
        )
        .catch(() => ({ rows: [{}] })),
      db
        .query(
          `SELECT lp.id, lp.title, COUNT(e.id) FILTER (WHERE e.event_type = 'view')::int AS views
           FROM landing_pages lp
           LEFT JOIN landing_page_events e ON e.landing_page_slug = lp.slug
           WHERE COALESCE(lp.workspace_owner_id, lp.id_user) = $1
           GROUP BY lp.id, lp.title
           HAVING COUNT(e.id) FILTER (WHERE e.event_type = 'view') >= 20
           ORDER BY views DESC
           LIMIT 1`,
          [workspaceOwnerId]
        )
        .catch(() => ({ rows: [] })),
      db
        .query(
          `SELECT COUNT(*)::int AS total
           FROM marketing_automation_recipes
           WHERE workspace_owner_id = $1 AND is_active = true`,
          [workspaceOwnerId]
        )
        .catch(() => ({ rows: [{ total: 0 }] })),
    ]);

    const c = custRes.rows[0] || {};
    const lp = landingRes.rows[0] || null;
    const autoCount = Number(autoRes.rows[0]?.total) || 0;

    return buildCmoRecommendationsFromMetrics({
      hotUnwonCount: Number(c.hot_unwon) || 0,
      dormant30dCount: Number(c.dormant_30d) || 0,
      lowConversionLanding: lp ? { id: Number(lp.id), title: lp.title, views: Number(lp.views) } : null,
      activeDealsValue: Number(c.active_deals_value) || 0,
      activeAutomationCount: autoCount,
    });
  }
}

export default new MarketingHubService();
