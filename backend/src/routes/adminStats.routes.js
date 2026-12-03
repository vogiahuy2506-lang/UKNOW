import express from 'express';
import authMiddleware from '../middleware/auth.middleware.js';
import { requireRole } from '../middleware/authorization.middleware.js';
import { overview, traffic } from '../controllers/admin/adminStats.controller.js';

const router = express.Router();

router.use(authMiddleware);
router.use(requireRole('admin'));

router.get('/overview', overview);
router.get('/traffic', traffic);

export default router;
