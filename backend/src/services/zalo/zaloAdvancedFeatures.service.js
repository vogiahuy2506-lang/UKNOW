import { ThreadType } from 'zca-js';
import zaloPersonalAdapter from '../chatbot/channelAdapters/zaloPersonal.adapter.js';

/**
 * Service tổng hợp các tính năng nâng cao từ zca-js@2.4.0:
 * - Phase 2: Rich media & cards (sendLink, sendVideo, sendVoice, sendCard, sendBankCard)
 * - Phase 3: Group automation (inviteUserToGroups + getGroupLinkDetail fallback, createPoll, createReminder, createNote)
 * - Phase 4: CRM sync & message recovery (getFriendRequestStatus, getLabels, updateLabels, changeFriendAlias, syncMessages, getGroupChatHistory)
 */
class ZaloAdvancedFeaturesService {
  /**
   * Resolve active zca-js API instance and enforce workspace ownership.
   *
   * @param {number|string} userId
   * @param {number|string} accountId
   * @returns {Promise<any>}
   */
  async resolveOwnedApi(userId, accountId) {
    if (!accountId) {
      const err = new Error('Thiếu accountId tài khoản Zalo');
      err.status = 400;
      throw err;
    }
    const session = await zaloPersonalAdapter.getSessionByAccountId(accountId);
    if (!session?.api || !session?.zaloSetting) {
      const err = new Error('Tài khoản Zalo chưa kết nối hoặc phiên đã hết hạn');
      err.status = 404;
      throw err;
    }
    if (Number(session.zaloSetting.id_user) !== Number(userId)) {
      const err = new Error('Bạn không có quyền thao tác tài khoản Zalo này');
      err.status = 403;
      throw err;
    }
    return session.api;
  }

  resolveThreadType(isGroup) {
    return isGroup ? ThreadType.Group : ThreadType.User;
  }

  // ── Phase 2: Rich Media & Cards ───────────────────────────────────────────

  async sendLink({ userId, accountId, threadId, isGroup = false, msg = '', link }) {
    if (!threadId || !link) {
      const err = new Error('Thiếu threadId hoặc đường dẫn link');
      err.status = 400;
      throw err;
    }
    const api = await this.resolveOwnedApi(userId, accountId);
    if (typeof api.sendLink !== 'function') {
      const err = new Error('Phiên bản zca-js hiện tại chưa hỗ trợ sendLink');
      err.status = 501;
      throw err;
    }
    return api.sendLink({ msg: String(msg || ''), link: String(link).trim() }, String(threadId), this.resolveThreadType(isGroup));
  }

  async sendVideo({ userId, accountId, threadId, isGroup = false, videoUrl, thumbnailUrl, msg = '', duration = 0, width = 0, height = 0 }) {
    if (!threadId || !videoUrl) {
      const err = new Error('Thiếu threadId hoặc videoUrl');
      err.status = 400;
      throw err;
    }
    const api = await this.resolveOwnedApi(userId, accountId);
    if (typeof api.sendVideo !== 'function') {
      const err = new Error('Phiên bản zca-js hiện tại chưa hỗ trợ sendVideo');
      err.status = 501;
      throw err;
    }
    return api.sendVideo(
      {
        videoUrl: String(videoUrl).trim(),
        thumbnailUrl: thumbnailUrl ? String(thumbnailUrl).trim() : String(videoUrl).trim(),
        msg: String(msg || ''),
        duration: Number(duration) || 0,
        width: Number(width) || 0,
        height: Number(height) || 0,
      },
      String(threadId),
      this.resolveThreadType(isGroup)
    );
  }

  async sendVoice({ userId, accountId, threadId, isGroup = false, voiceUrl }) {
    if (!threadId || !voiceUrl) {
      const err = new Error('Thiếu threadId hoặc voiceUrl');
      err.status = 400;
      throw err;
    }
    const api = await this.resolveOwnedApi(userId, accountId);
    if (typeof api.sendVoice !== 'function') {
      const err = new Error('Phiên bản zca-js hiện tại chưa hỗ trợ sendVoice');
      err.status = 501;
      throw err;
    }
    return api.sendVoice({ voiceUrl: String(voiceUrl).trim() }, String(threadId), this.resolveThreadType(isGroup));
  }

  async sendCard({ userId, accountId, threadId, isGroup = false, targetUserId, phoneNumber }) {
    if (!threadId || !targetUserId) {
      const err = new Error('Thiếu threadId hoặc targetUserId danh thiếp');
      err.status = 400;
      throw err;
    }
    const api = await this.resolveOwnedApi(userId, accountId);
    if (typeof api.sendCard !== 'function') {
      const err = new Error('Phiên bản zca-js hiện tại chưa hỗ trợ sendCard');
      err.status = 501;
      throw err;
    }
    return api.sendCard(
      { userId: String(targetUserId).trim(), ...(phoneNumber ? { phoneNumber: String(phoneNumber).trim() } : {}) },
      String(threadId),
      this.resolveThreadType(isGroup)
    );
  }

  async sendBankCard({ userId, accountId, threadId, isGroup = false, binBank, numAccBank, nameAccBank }) {
    if (!threadId || !binBank || !numAccBank || !nameAccBank) {
      const err = new Error('Thiếu thông tin thẻ ngân hàng (threadId, binBank, numAccBank, nameAccBank)');
      err.status = 400;
      throw err;
    }
    const api = await this.resolveOwnedApi(userId, accountId);
    if (typeof api.sendBankCard !== 'function') {
      const err = new Error('Phiên bản zca-js hiện tại chưa hỗ trợ sendBankCard');
      err.status = 501;
      throw err;
    }
    return api.sendBankCard(
      {
        binBank: String(binBank).trim(),
        numAccBank: String(numAccBank).trim(),
        nameAccBank: String(nameAccBank).trim(),
      },
      String(threadId),
      this.resolveThreadType(isGroup)
    );
  }

  // ── Phase 3: Group Automation & Community ─────────────────────────────────

  async inviteUserToGroups({ userId, accountId, targetUserId, groupIds, fallbackSendLink = true }) {
    const groups = (Array.isArray(groupIds) ? groupIds : [groupIds]).map((g) => String(g || '').trim()).filter(Boolean);
    if (!targetUserId || groups.length === 0) {
      const err = new Error('Thiếu targetUserId hoặc danh sách groupIds');
      err.status = 400;
      throw err;
    }
    const api = await this.resolveOwnedApi(userId, accountId);
    if (typeof api.inviteUserToGroups !== 'function') {
      const err = new Error('Phiên bản zca-js hiện tại chưa hỗ trợ inviteUserToGroups');
      err.status = 501;
      throw err;
    }
    const result = await api.inviteUserToGroups(String(targetUserId).trim(), groups);

    // Fallback: nếu nhóm nào bị lỗi mời trực tiếp và bật fallbackSendLink, lấy link nhóm gửi tin nhắn.
    const fallbackSent = [];
    if (fallbackSendLink && typeof api.getGroupLinkDetail === 'function' && typeof api.sendLink === 'function') {
      const map = result?.grid_message_map || {};
      for (const gid of groups) {
        const entry = map[gid];
        if (entry && Number(entry.error_code) !== 0) {
          try {
            // eslint-disable-next-line no-await-in-loop
            const linkDetail = await api.getGroupLinkDetail(gid);
            const groupLink = linkDetail?.link || linkDetail?.url;
            if (groupLink) {
              // eslint-disable-next-line no-await-in-loop
              await api.sendLink({ msg: 'Mời bạn tham gia nhóm Zalo của chúng tôi:', link: groupLink }, String(targetUserId).trim(), ThreadType.User);
              fallbackSent.push({ groupId: gid, link: groupLink });
            }
          } catch {
            // fail-soft cho fallback
          }
        }
      }
    }

    return { inviteResult: result, fallbackSent };
  }

  async createGroupPoll({ userId, accountId, groupId, question, options = [], allowMultiChoices = false, expiredTime = 0 }) {
    if (!groupId || !question || !Array.isArray(options) || options.length < 2) {
      const err = new Error('Thiếu groupId, câu hỏi hoặc tối thiểu 2 lựa chọn cho bình chọn');
      err.status = 400;
      throw err;
    }
    const api = await this.resolveOwnedApi(userId, accountId);
    if (typeof api.createPoll !== 'function') {
      const err = new Error('Phiên bản zca-js hiện tại chưa hỗ trợ createPoll');
      err.status = 501;
      throw err;
    }
    return api.createPoll(
      {
        question: String(question).trim(),
        options: options.map((o) => String(o || '').trim()).filter(Boolean),
        allowMultiChoices: Boolean(allowMultiChoices),
        expiredTime: Number(expiredTime) || 0,
      },
      String(groupId).trim()
    );
  }

  async createReminder({ userId, accountId, threadId, isGroup = true, title, startTime, repeat = 0 }) {
    if (!threadId || !title) {
      const err = new Error('Thiếu threadId hoặc tiêu đề nhắc hẹn');
      err.status = 400;
      throw err;
    }
    const api = await this.resolveOwnedApi(userId, accountId);
    if (typeof api.createReminder !== 'function') {
      const err = new Error('Phiên bản zca-js hiện tại chưa hỗ trợ createReminder');
      err.status = 501;
      throw err;
    }
    return api.createReminder(
      {
        title: String(title).trim(),
        startTime: startTime ? Number(startTime) : Date.now() + 3600 * 1000,
        repeat: Number(repeat) || 0,
      },
      String(threadId).trim(),
      this.resolveThreadType(isGroup)
    );
  }

  async createGroupNote({ userId, accountId, groupId, title, pinAct = false }) {
    if (!groupId || !title) {
      const err = new Error('Thiếu groupId hoặc nội dung ghi chú');
      err.status = 400;
      throw err;
    }
    const api = await this.resolveOwnedApi(userId, accountId);
    if (typeof api.createNote !== 'function') {
      const err = new Error('Phiên bản zca-js hiện tại chưa hỗ trợ createNote');
      err.status = 501;
      throw err;
    }
    return api.createNote({ title: String(title).trim(), pinAct: Boolean(pinAct) }, String(groupId).trim());
  }

  // ── Phase 4: CRM Sync & Message Recovery ──────────────────────────────────

  async getFriendRequestStatus({ userId, accountId, friendId }) {
    if (!friendId) {
      const err = new Error('Thiếu friendId');
      err.status = 400;
      throw err;
    }
    const api = await this.resolveOwnedApi(userId, accountId);
    return api.getFriendRequestStatus(String(friendId).trim());
  }

  async getLabels({ userId, accountId }) {
    const api = await this.resolveOwnedApi(userId, accountId);
    return api.getLabels();
  }

  async updateLabels({ userId, accountId, labelData, version }) {
    const api = await this.resolveOwnedApi(userId, accountId);
    return api.updateLabels({ labelData, version: Number(version) || 0 });
  }

  async changeFriendAlias({ userId, accountId, friendId, alias }) {
    if (!friendId || !alias) {
      const err = new Error('Thiếu friendId hoặc biệt danh');
      err.status = 400;
      throw err;
    }
    const api = await this.resolveOwnedApi(userId, accountId);
    return api.changeFriendAlias(String(alias).trim(), String(friendId).trim());
  }

  async syncMessages({ userId, accountId, lastMsgId }) {
    const api = await this.resolveOwnedApi(userId, accountId);
    if (typeof api.syncMessages !== 'function') return [];
    return api.syncMessages(lastMsgId ? String(lastMsgId) : undefined);
  }

  async getGroupChatHistory({ userId, accountId, groupId, count = 30 }) {
    if (!groupId) {
      const err = new Error('Thiếu groupId');
      err.status = 400;
      throw err;
    }
    const api = await this.resolveOwnedApi(userId, accountId);
    return api.getGroupChatHistory(String(groupId).trim(), Number(count) || 30);
  }
}

export default new ZaloAdvancedFeaturesService();
