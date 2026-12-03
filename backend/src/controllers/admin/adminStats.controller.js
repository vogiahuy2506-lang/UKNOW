import { getDashboardOverview } from '../../services/admin/adminStats.service.js';
import { getWebsiteTrafficStats } from '../../services/admin/adminTraffic.service.js';

/** GET /api/admin/stats/overview */
export async function overview(req, res) {
  try {
    const data = await getDashboardOverview();
    return res.json({ success: true, data });
  } catch (err) {
    console.error('Admin stats error:', err);
    return res.status(500).json({ success: false, message: 'Lỗi server' });
  }
}

/** GET /api/admin/stats/traffic */
export async function traffic(req, res) {
  try {
    const data = await getWebsiteTrafficStats({ days: req.query.days });
    return res.json({ success: true, data });
  } catch (err) {
    console.error('Admin traffic stats error:', err);
    return res.status(500).json({ success: false, message: 'Lỗi server' });
  }
}
