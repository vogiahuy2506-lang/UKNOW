import zaloAdvancedService from '../services/zalo/zaloAdvancedFeatures.service.js';
import { resolveWorkspaceOwnerId } from '../utils/workspaceContext.util.js';

function handle(fn) {
  return async (req, res) => {
    try {
      const userId = resolveWorkspaceOwnerId(req.user);
      const data = await fn(req, userId);
      res.json({ success: true, data });
    } catch (err) {
      res.status(err.status || 500).json({
        success: false,
        message: err.message || 'Lỗi xử lý Zalo API',
      });
    }
  };
}

export const sendLink = handle((req, userId) => zaloAdvancedService.sendLink({ userId, ...req.body }));
export const sendVideo = handle((req, userId) => zaloAdvancedService.sendVideo({ userId, ...req.body }));
export const sendVoice = handle((req, userId) => zaloAdvancedService.sendVoice({ userId, ...req.body }));
export const sendCard = handle((req, userId) => zaloAdvancedService.sendCard({ userId, ...req.body }));
export const sendBankCard = handle((req, userId) => zaloAdvancedService.sendBankCard({ userId, ...req.body }));

export const inviteUserToGroups = handle((req, userId) => zaloAdvancedService.inviteUserToGroups({ userId, ...req.body }));
export const createGroupPoll = handle((req, userId) => zaloAdvancedService.createGroupPoll({ userId, ...req.body }));
export const createReminder = handle((req, userId) => zaloAdvancedService.createReminder({ userId, ...req.body }));
export const createGroupNote = handle((req, userId) => zaloAdvancedService.createGroupNote({ userId, ...req.body }));

export const getFriendRequestStatus = handle((req, userId) =>
  zaloAdvancedService.getFriendRequestStatus({ userId, ...req.query })
);
export const getLabels = handle((req, userId) =>
  zaloAdvancedService.getLabels({ userId, accountId: req.query.accountId })
);
export const updateLabels = handle((req, userId) => zaloAdvancedService.updateLabels({ userId, ...req.body }));
export const changeFriendAlias = handle((req, userId) => zaloAdvancedService.changeFriendAlias({ userId, ...req.body }));
export const syncMessages = handle((req, userId) => zaloAdvancedService.syncMessages({ userId, ...req.body }));
export const getGroupChatHistory = handle((req, userId) =>
  zaloAdvancedService.getGroupChatHistory({ userId, ...req.query })
);
