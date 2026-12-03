import { Router } from 'express';
import authMiddleware from '../middleware/auth.middleware.js';
import { requireAdmin } from '../middleware/authorization.middleware.js';
import * as newsController from '../controllers/news.controller.js';

export const publicNewsRouter = Router();
publicNewsRouter.get('/og', newsController.renderIndexOg);
publicNewsRouter.get('/og/:slug', newsController.renderArticleOg);
publicNewsRouter.get('/', newsController.listPublic);
publicNewsRouter.get('/:slug', newsController.getPublicBySlug);

export const adminNewsRouter = Router();
adminNewsRouter.get('/', authMiddleware, requireAdmin, newsController.adminList);
adminNewsRouter.post('/ai-suggest', authMiddleware, requireAdmin, newsController.adminAiSuggest);
adminNewsRouter.get('/:id', authMiddleware, requireAdmin, newsController.adminGet);
adminNewsRouter.post('/', authMiddleware, requireAdmin, newsController.adminCreate);
adminNewsRouter.put('/:id', authMiddleware, requireAdmin, newsController.adminUpdate);
adminNewsRouter.delete('/:id', authMiddleware, requireAdmin, newsController.adminRemove);
