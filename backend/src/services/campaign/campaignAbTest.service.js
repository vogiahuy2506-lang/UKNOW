import db from '../../config/database.js';

/**
 * Split a recipient list into Variant A test slice, Variant B test slice, and Holdout slice.
 * Default: 20% A, 20% B, 60% holdout (clamped so each test slice is 10%-40%).
 */
export function splitRecipientsForAbTest(recipients = [], testRatioPercent = 20) {
  const list = Array.isArray(recipients) ? [...recipients] : [];
  const ratio = Math.min(40, Math.max(10, Number(testRatioPercent) || 20)) / 100;
  const sliceSize = Math.max(1, Math.floor(list.length * ratio));
  if (list.length < 4) {
    const mid = Math.ceil(list.length / 2);
    return { variantA: list.slice(0, mid), variantB: list.slice(mid), holdout: [] };
  }
  const variantA = list.slice(0, sliceSize);
  const variantB = list.slice(sliceSize, sliceSize * 2);
  const holdout = list.slice(sliceSize * 2);
  return { variantA, variantB, holdout };
}

/**
 * Pick winning variant between A and B based on the chosen metric (`reply_rate` or `open_rate`).
 */
export function pickWinningVariant({ statsA = {}, statsB = {}, metric = 'reply_rate' }) {
  const rateOf = (s) => {
    const sent = Math.max(1, Number(s.sent) || 0);
    const hits = metric === 'open_rate' ? (Number(s.opened) || 0) : (Number(s.replied) || 0);
    return hits / sent;
  };
  const rateA = rateOf(statsA);
  const rateB = rateOf(statsB);
  return rateB > rateA ? 'B' : 'A';
}

/**
 * Create a simple A/B test configuration for a campaign.
 */
export async function createCampaignAbTest({
  workspaceOwnerId,
  campaignId,
  variantAContent,
  variantBContent,
  testRatioPercent = 20,
  waitHours = 2,
  winnerMetric = 'reply_rate',
}) {
  const a = String(variantAContent || '').trim();
  const b = String(variantBContent || '').trim();
  if (!a || !b) {
    const err = new Error('Vui lòng nhập đầy đủ nội dung cho cả Bản A và Bản B.');
    err.statusCode = 400;
    throw err;
  }
  const campCheck = await db.query(
    `SELECT id FROM campaigns WHERE id = $1 AND id_user = $2 LIMIT 1`,
    [campaignId, workspaceOwnerId]
  );
  if (campCheck.rows.length === 0) {
    const err = new Error('Không tìm thấy chiến dịch.');
    err.statusCode = 404;
    throw err;
  }

  const safeRatio = Math.min(40, Math.max(10, Number(testRatioPercent) || 20));
  const safeWait = Math.min(48, Math.max(1, Number(waitHours) || 2));
  const safeMetric = winnerMetric === 'open_rate' ? 'open_rate' : 'reply_rate';

  const { rows } = await db.query(
    `INSERT INTO campaign_ab_tests (campaign_id, variant_a_content, variant_b_content, test_ratio_percent, wait_hours, winner_metric, status)
     VALUES ($1, $2, $3, $4, $5, $6, 'draft')
     RETURNING *`,
    [campaignId, a, b, safeRatio, safeWait, safeMetric]
  );
  return rows[0];
}

/**
 * List A/B tests belonging to a campaign.
 */
export async function listCampaignAbTests({ workspaceOwnerId, campaignId }) {
  const { rows } = await db.query(
    `SELECT ab.*
     FROM campaign_ab_tests ab
     INNER JOIN campaigns c ON c.id = ab.campaign_id
     WHERE ab.campaign_id = $1 AND c.id_user = $2
     ORDER BY ab.created_at DESC
     LIMIT 20`,
    [campaignId, workspaceOwnerId]
  );
  return rows;
}

export default {
  splitRecipientsForAbTest,
  pickWinningVariant,
  createCampaignAbTest,
  listCampaignAbTests,
};
