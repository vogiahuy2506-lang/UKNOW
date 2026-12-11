import { Router } from 'express';
import authMiddleware from '../middleware/auth.middleware.js';
import * as ctrl from '../controllers/zaloAdvanced.controller.js';

const router = Router();
router.use(authMiddleware);

// Phase 2: Rich media & cards
router.post('/send-link', ctrl.sendLink);
router.post('/send-video', ctrl.sendVideo);
router.post('/send-voice', ctrl.sendVoice);
router.post('/send-card', ctrl.sendCard);
router.post('/send-bank-card', ctrl.sendBankCard);

// Phase 3: Group automation & community
router.post('/groups/invite', ctrl.inviteUserToGroups);
router.post('/groups/poll', ctrl.createGroupPoll);
router.post('/groups/reminder', ctrl.createReminder);
router.post('/groups/note', ctrl.createGroupNote);

// Phase 4: CRM sync & message recovery
router.get('/friends/request-status', ctrl.getFriendRequestStatus);
router.put('/friends/alias', ctrl.changeFriendAlias);
router.get('/labels', ctrl.getLabels);
router.put('/labels', ctrl.updateLabels);
router.post('/messages/sync', ctrl.syncMessages);
router.get('/groups/history', ctrl.getGroupChatHistory);

export default router;
