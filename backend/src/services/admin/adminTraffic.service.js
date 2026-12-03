import db from '../../config/database.js';

const ALLOWED_DAYS = new Set([1, 7, 30, 90]);

function normalizeDays(raw) {
  const n = Number.parseInt(String(raw ?? 30), 10);
  if (ALLOWED_DAYS.has(n)) return n;
  if (!Number.isFinite(n) || n < 1) return 30;
  return Math.min(n, 90);
}

function pctDelta(current, previous) {
  const cur = Number(current) || 0;
  const prev = Number(previous) || 0;
  if (prev === 0) return cur > 0 ? 100 : 0;
  return Math.round(((cur - prev) / prev) * 100);
}

/**
 * Thống kê traffic website công khai và landing pages từ bảng `landing_page_events`.
 * @param {{ days?: number }} options
 */
export async function getWebsiteTrafficStats({ days = 30 } = {}) {
  const windowDays = normalizeDays(days);

  const [
    summaryRes,
    dailyRes,
    topPagesRes,
    sourcesRes,
    referrersRes,
    devicesRes,
  ] = await Promise.all([
    db.query(
      `SELECT
         COUNT(*) FILTER (WHERE event_type = 'view' AND created_at >= NOW() - ($1 || ' days')::INTERVAL)::int AS views,
         COUNT(DISTINCT visitor_id) FILTER (WHERE event_type = 'view' AND visitor_id IS NOT NULL AND created_at >= NOW() - ($1 || ' days')::INTERVAL)::int AS unique_visitors,
         COUNT(*) FILTER (WHERE event_type = 'click' AND created_at >= NOW() - ($1 || ' days')::INTERVAL)::int AS clicks,
         COUNT(*) FILTER (WHERE event_type = 'submit' AND created_at >= NOW() - ($1 || ' days')::INTERVAL)::int AS submits,
         COUNT(*) FILTER (WHERE event_type = 'view' AND created_at >= NOW() - ($2 || ' days')::INTERVAL AND created_at < NOW() - ($1 || ' days')::INTERVAL)::int AS prev_views,
         COUNT(DISTINCT visitor_id) FILTER (WHERE event_type = 'view' AND visitor_id IS NOT NULL AND created_at >= NOW() - ($2 || ' days')::INTERVAL AND created_at < NOW() - ($1 || ' days')::INTERVAL)::int AS prev_unique_visitors,
         COUNT(*) FILTER (WHERE event_type = 'click' AND created_at >= NOW() - ($2 || ' days')::INTERVAL AND created_at < NOW() - ($1 || ' days')::INTERVAL)::int AS prev_clicks
       FROM landing_page_events
       WHERE created_at >= NOW() - ($2 || ' days')::INTERVAL`,
      [windowDays, windowDays * 2],
    ),
    db.query(
      `SELECT
         TO_CHAR(DATE_TRUNC('day', created_at AT TIME ZONE 'Asia/Ho_Chi_Minh'), 'YYYY-MM-DD') AS day,
         COUNT(*) FILTER (WHERE event_type = 'view')::int AS views,
         COUNT(DISTINCT visitor_id) FILTER (WHERE event_type = 'view' AND visitor_id IS NOT NULL)::int AS unique_visitors,
         COUNT(*) FILTER (WHERE event_type = 'click')::int AS clicks
       FROM landing_page_events
       WHERE created_at >= NOW() - ($1 || ' days')::INTERVAL
       GROUP BY 1
       ORDER BY 1 ASC`,
      [windowDays],
    ),
    db.query(
      `SELECT
         COALESCE(NULLIF(landing_page_slug, ''), 'unknown') AS slug,
         COUNT(*) FILTER (WHERE event_type = 'view')::int AS views,
         COUNT(DISTINCT visitor_id) FILTER (WHERE event_type = 'view' AND visitor_id IS NOT NULL)::int AS unique_visitors,
         COUNT(*) FILTER (WHERE event_type = 'click')::int AS clicks
       FROM landing_page_events
       WHERE created_at >= NOW() - ($1 || ' days')::INTERVAL
       GROUP BY 1
       ORDER BY views DESC
       LIMIT 15`,
      [windowDays],
    ),
    db.query(
      `SELECT
         COALESCE(NULLIF(utm_source, ''), 'direct') AS source,
         COALESCE(NULLIF(utm_medium, ''), '—') AS medium,
         COALESCE(NULLIF(utm_campaign, ''), '—') AS campaign,
         COUNT(*) FILTER (WHERE event_type = 'view')::int AS views,
         COUNT(DISTINCT visitor_id) FILTER (WHERE event_type = 'view' AND visitor_id IS NOT NULL)::int AS unique_visitors
       FROM landing_page_events
       WHERE created_at >= NOW() - ($1 || ' days')::INTERVAL
       GROUP BY 1, 2, 3
       ORDER BY views DESC
       LIMIT 15`,
      [windowDays],
    ),
    db.query(
      `SELECT
         COALESCE(NULLIF(referrer, ''), 'direct') AS referrer,
         COUNT(*) FILTER (WHERE event_type = 'view')::int AS views
       FROM landing_page_events
       WHERE created_at >= NOW() - ($1 || ' days')::INTERVAL
       GROUP BY 1
       ORDER BY views DESC
       LIMIT 10`,
      [windowDays],
    ),
    db.query(
      `SELECT
         CASE
           WHEN user_agent IS NULL OR user_agent = '' THEN 'unknown'
           WHEN user_agent ~* '(mobile|android|iphone|ipad|ipod)' THEN 'mobile'
           ELSE 'desktop'
         END AS device,
         COUNT(*)::int AS views
       FROM landing_page_events
       WHERE event_type = 'view' AND created_at >= NOW() - ($1 || ' days')::INTERVAL
       GROUP BY 1
       ORDER BY views DESC`,
      [windowDays],
    ),
  ]);

  const s = summaryRes.rows[0] || {};
  const views = Number(s.views || 0);
  const uniqueVisitors = Number(s.unique_visitors || 0);
  const clicks = Number(s.clicks || 0);
  const submits = Number(s.submits || 0);
  const ctr = views > 0 ? Number(((clicks / views) * 100).toFixed(1)) : 0;

  return {
    days: windowDays,
    summary: {
      views,
      viewsDelta: pctDelta(views, s.prev_views),
      uniqueVisitors,
      uniqueVisitorsDelta: pctDelta(uniqueVisitors, s.prev_unique_visitors),
      clicks,
      clicksDelta: pctDelta(clicks, s.prev_clicks),
      submits,
      ctr,
    },
    dailySeries: (dailyRes.rows || []).map((r) => ({
      day: r.day,
      views: Number(r.views || 0),
      uniqueVisitors: Number(r.unique_visitors || 0),
      clicks: Number(r.clicks || 0),
    })),
    topPages: (topPagesRes.rows || []).map((r) => ({
      slug: r.slug,
      views: Number(r.views || 0),
      uniqueVisitors: Number(r.unique_visitors || 0),
      clicks: Number(r.clicks || 0),
    })),
    topSources: (sourcesRes.rows || []).map((r) => ({
      source: r.source,
      medium: r.medium,
      campaign: r.campaign,
      views: Number(r.views || 0),
      uniqueVisitors: Number(r.unique_visitors || 0),
    })),
    topReferrers: (referrersRes.rows || []).map((r) => ({
      referrer: r.referrer,
      views: Number(r.views || 0),
    })),
    devices: (devicesRes.rows || []).map((r) => ({
      device: r.device,
      views: Number(r.views || 0),
    })),
  };
}
