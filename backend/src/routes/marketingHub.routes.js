import express from 'express';
import authMiddleware from '../middleware/auth.middleware.js';
import { requireActivePlan } from '../middleware/authorization.middleware.js';
import { getWorkspaceContext } from '../utils/workspaceContext.util.js';
import marketingHubService from '../services/marketing/marketingHub.service.js';

const router = express.Router();

// Public redirect cho Link rút gọn UTM (/api/marketing/go/:code)
router.get('/go/:code', async (req, res) => {
  try {
    const target = await marketingHubService.resolveAndCountUtmLink(req.params.code);
    if (!target) {
      return res.status(404).send('Không tìm thấy đường dẫn');
    }
    return res.redirect(302, target);
  } catch {
    return res.status(500).send('Lỗi chuyển hướng');
  }
});

router.use(authMiddleware);
router.use(requireActivePlan);

router.get('/analytics/overview', async (req, res) => {
  try {
    const { workspaceOwnerId } = getWorkspaceContext(req.user);
    const data = await marketingHubService.getAnalyticsOverview(workspaceOwnerId, req.query.days);
    return res.json({ success: true, data });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ success: false, message: err.message || 'Không tải được báo cáo Marketing' });
  }
});

router.get('/utm-links', async (req, res) => {
  try {
    const { workspaceOwnerId } = getWorkspaceContext(req.user);
    const data = await marketingHubService.listUtmLinks(workspaceOwnerId);
    return res.json({ success: true, data });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ success: false, message: err.message || 'Không tải được danh sách link UTM' });
  }
});

router.post('/utm-links', async (req, res) => {
  try {
    const { workspaceOwnerId } = getWorkspaceContext(req.user);
    const data = await marketingHubService.createUtmLink(workspaceOwnerId, req.body || {});
    return res.status(201).json({ success: true, data });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ success: false, message: err.message || 'Không tạo được link UTM' });
  }
});

router.delete('/utm-links/:id', async (req, res) => {
  try {
    const { workspaceOwnerId } = getWorkspaceContext(req.user);
    const data = await marketingHubService.deleteUtmLink(workspaceOwnerId, Number(req.params.id));
    return res.json({ success: true, data });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ success: false, message: err.message || 'Không xoá được link UTM' });
  }
});

router.get('/calendar', async (req, res) => {
  try {
    const { workspaceOwnerId } = getWorkspaceContext(req.user);
    const data = await marketingHubService.getCalendarItems(workspaceOwnerId);
    return res.json({ success: true, data });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ success: false, message: err.message || 'Không tải được lịch Marketing' });
  }
});

router.get('/automations', async (req, res) => {
  try {
    const { workspaceOwnerId } = getWorkspaceContext(req.user);
    const data = await marketingHubService.listAutomationRecipes(workspaceOwnerId);
    return res.json({ success: true, data });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ success: false, message: err.message || 'Không tải được danh sách tự động hóa' });
  }
});

router.post('/automations/:recipeKey/toggle', async (req, res) => {
  try {
    const { workspaceOwnerId } = getWorkspaceContext(req.user);
    const data = await marketingHubService.toggleAutomationRecipe(
      workspaceOwnerId,
      req.params.recipeKey,
      req.body?.isActive !== false
    );
    return res.json({ success: true, data });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ success: false, message: err.message || 'Không cập nhật được kịch bản' });
  }
});

router.get('/cmo-recommendations', async (req, res) => {
  try {
    const { workspaceOwnerId } = getWorkspaceContext(req.user);
    const data = await marketingHubService.getCmoRecommendations(workspaceOwnerId);
    return res.json({ success: true, data });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ success: false, message: err.message || 'Không tải được gợi ý từ Giám đốc AI' });
  }
});

export default router;
