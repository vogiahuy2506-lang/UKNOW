import express from 'express';
import campaignRunController from '../controllers/campaignRun.controller.js';
import authMiddleware from '../middleware/auth.middleware.js';
import { requirePermission, requireActivePlan, requirePasswordChange, requirePhone } from '../middleware/authorization.middleware.js';

const router = express.Router();

// Tất cả routes đều yêu cầu xác thực + quyền campaigns_run
router.use(authMiddleware);
router.use(requirePasswordChange);
router.use(requirePhone);
router.use(requireActivePlan);

// GET /api/campaign-runs - Lấy danh sách lịch sử chạy
router.get('/', requirePermission('campaigns_view'), campaignRunController.getAll.bind(campaignRunController));

// GET /api/campaign-runs/:id - Lấy chi tiết một lịch sử chạy
router.get('/:id', requirePermission('campaigns_view'), campaignRunController.getById.bind(campaignRunController));

// POST /api/campaign-runs/:id/stop - Dừng một lượt chạy đang thực thi
router.post('/:id/stop', requirePermission('campaigns_run'), campaignRunController.stopById.bind(campaignRunController));

// POST /api/campaign-runs/:id/retry-failed - Tạo bản nháp gửi lại nhóm lỗi (cùng kênh hoặc chuyển Email dự phòng)
router.post('/:id/retry-failed', requirePermission('campaigns_create'), campaignRunController.retryFailed.bind(campaignRunController));

// POST /api/campaign-runs/:id/retarget-non-responders - Tạo bản nháp nhắc nhẹ nhóm chưa phản hồi
router.post('/:id/retarget-non-responders', requirePermission('campaigns_create'), campaignRunController.retargetNonResponders.bind(campaignRunController));

export default router;
