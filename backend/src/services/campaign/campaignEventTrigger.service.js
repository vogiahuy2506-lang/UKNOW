import db from '../../config/database.js';

const ALLOWED_TRIGGER_TYPES = new Set(['form_submitted', 'tag_added', 'customer_inactivity']);

/**
 * List configured event triggers for a campaign.
 */
export async function listCampaignEventTriggers({ workspaceOwnerId, campaignId }) {
  const { rows } = await db.query(
    `SELECT id, workspace_owner_id, campaign_id, trigger_type, trigger_config, is_active, cooldown_hours, created_at, updated_at
     FROM campaign_event_triggers
     WHERE workspace_owner_id = $1 AND campaign_id = $2
     ORDER BY id ASC`,
    [workspaceOwnerId, campaignId]
  );
  return rows;
}

/**
 * Create or update an event trigger for a campaign.
 */
export async function saveCampaignEventTrigger({
  workspaceOwnerId,
  campaignId,
  triggerType,
  triggerConfig = {},
  isActive = true,
  cooldownHours = 24,
}) {
  const cleanType = String(triggerType || '').trim();
  if (!ALLOWED_TRIGGER_TYPES.has(cleanType)) {
    const err = new Error('Loại sự kiện tự động không hợp lệ.');
    err.statusCode = 400;
    throw err;
  }
  const safeCooldown = Math.min(720, Math.max(1, Number(cooldownHours) || 24));
  const safeConfig = triggerConfig && typeof triggerConfig === 'object' ? triggerConfig : {};

  // Ensure campaign belongs to workspace
  const campCheck = await db.query(
    `SELECT id FROM campaigns WHERE id = $1 AND id_user = $2 LIMIT 1`,
    [campaignId, workspaceOwnerId]
  );
  if (campCheck.rows.length === 0) {
    const err = new Error('Không tìm thấy chiến dịch.');
    err.statusCode = 404;
    throw err;
  }

  const { rows } = await db.query(
    `INSERT INTO campaign_event_triggers (workspace_owner_id, campaign_id, trigger_type, trigger_config, is_active, cooldown_hours)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING id, workspace_owner_id, campaign_id, trigger_type, trigger_config, is_active, cooldown_hours, created_at, updated_at`,
    [workspaceOwnerId, campaignId, cleanType, JSON.stringify(safeConfig), Boolean(isActive), safeCooldown]
  );
  return rows[0];
}

/**
 * Delete a campaign event trigger.
 */
export async function deleteCampaignEventTrigger({ workspaceOwnerId, campaignId, triggerId }) {
  const { rowCount } = await db.query(
    `DELETE FROM campaign_event_triggers
     WHERE id = $1 AND campaign_id = $2 AND workspace_owner_id = $3`,
    [triggerId, campaignId, workspaceOwnerId]
  );
  return rowCount > 0;
}

/**
 * Match a trigger row's `trigger_config` against an incoming event payload.
 */
export function doesTriggerMatchEvent(trigger, eventPayload = {}) {
  if (!trigger || trigger.is_active === false) return false;
  const cfg = trigger.trigger_config || {};
  if (trigger.trigger_type === 'form_submitted') {
    if (!cfg.formId) return true;
    return Number(cfg.formId) === Number(eventPayload.formId);
  }
  if (trigger.trigger_type === 'tag_added') {
    const expected = String(cfg.tagName || '').trim().toLowerCase();
    const actual = String(eventPayload.tagName || '').trim().toLowerCase();
    if (!expected) return true;
    return expected === actual;
  }
  if (trigger.trigger_type === 'customer_inactivity') {
    const minDays = Math.max(1, Number(cfg.inactiveDays) || 30);
    return Number(eventPayload.inactiveDays || 0) >= minDays;
  }
  return false;
}

/**
 * Find active campaigns that should fire for a given workspace event while respecting
 * per-customer cooldown windows so the same customer is never spammed twice.
 */
export async function findMatchingTriggersForEvent({
  workspaceOwnerId,
  triggerType,
  eventPayload = {},
  customerId = null,
}) {
  if (!ALLOWED_TRIGGER_TYPES.has(triggerType)) return [];
  const { rows } = await db.query(
    `SELECT t.id, t.campaign_id, t.trigger_type, t.trigger_config, t.is_active, t.cooldown_hours, c.status AS campaign_status
     FROM campaign_event_triggers t
     INNER JOIN campaigns c ON c.id = t.campaign_id
     WHERE t.workspace_owner_id = $1
       AND t.trigger_type = $2
       AND t.is_active = true
       AND c.status = 'active'`,
    [workspaceOwnerId, triggerType]
  );

  const matched = [];
  for (const row of rows) {
    if (!doesTriggerMatchEvent(row, eventPayload)) continue;
    if (customerId) {
      const cooldownHours = Math.max(1, Number(row.cooldown_hours) || 24);
      const recent = await db.query(
        `SELECT 1
         FROM campaign_executions
         WHERE id_campaign = $1
           AND id_customer = $2
           AND created_at >= NOW() - ($3::int * INTERVAL '1 hour')
         LIMIT 1`,
        [row.campaign_id, customerId, cooldownHours]
      ).catch(() => ({ rows: [] }));
      if (recent.rows.length > 0) continue;
    }
    matched.push(row);
  }
  return matched;
}

export default {
  listCampaignEventTriggers,
  saveCampaignEventTrigger,
  deleteCampaignEventTrigger,
  doesTriggerMatchEvent,
  findMatchingTriggersForEvent,
};
