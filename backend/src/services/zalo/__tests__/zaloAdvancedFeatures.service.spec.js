import { jest, describe, it, expect, beforeEach } from '@jest/globals';

const mockGetSessionByAccountId = jest.fn();

jest.unstable_mockModule('../../chatbot/channelAdapters/zaloPersonal.adapter.js', () => ({
  default: {
    getSessionByAccountId: mockGetSessionByAccountId,
  },
}));

const { default: zaloAdvancedService } = await import('../zaloAdvancedFeatures.service.js');

describe('ZaloAdvancedFeaturesService (zca-js@2.4.0)', () => {
  const mockApi = {
    sendLink: jest.fn(),
    sendVideo: jest.fn(),
    sendVoice: jest.fn(),
    sendCard: jest.fn(),
    sendBankCard: jest.fn(),
    inviteUserToGroups: jest.fn(),
    getGroupLinkDetail: jest.fn(),
    createPoll: jest.fn(),
    createReminder: jest.fn(),
    createNote: jest.fn(),
    getFriendRequestStatus: jest.fn(),
    getLabels: jest.fn(),
    updateLabels: jest.fn(),
    changeFriendAlias: jest.fn(),
    syncMessages: jest.fn(),
    getGroupChatHistory: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockGetSessionByAccountId.mockResolvedValue({
      api: mockApi,
      accountId: 5,
      zaloSetting: { id: 5, id_user: 100 },
    });
  });

  it('chặn truy cập chéo workspace (403) khi accountId thuộc user khác', async () => {
    await expect(
      zaloAdvancedService.getLabels({ userId: 999, accountId: 5 })
    ).rejects.toMatchObject({ status: 403 });
  });

  it('sendLink gửi đúng ThreadType.User / ThreadType.Group', async () => {
    mockApi.sendLink.mockResolvedValue({ msgId: 'm_1' });
    await zaloAdvancedService.sendLink({
      userId: 100,
      accountId: 5,
      threadId: 'u_123',
      isGroup: false,
      msg: 'Xem ngay',
      link: 'https://founderai.biz',
    });
    expect(mockApi.sendLink).toHaveBeenCalledWith(
      { msg: 'Xem ngay', link: 'https://founderai.biz' },
      'u_123',
      0
    );
  });

  it('sendCard & sendBankCard gọi đúng API của zca-js', async () => {
    mockApi.sendCard.mockResolvedValue({ msgId: 'c_1' });
    mockApi.sendBankCard.mockResolvedValue({ msgId: 'b_1' });

    await zaloAdvancedService.sendCard({
      userId: 100,
      accountId: 5,
      threadId: 'u_123',
      targetUserId: 'u_support',
      phoneNumber: '0909123456',
    });
    expect(mockApi.sendCard).toHaveBeenCalledWith(
      { userId: 'u_support', phoneNumber: '0909123456' },
      'u_123',
      0
    );

    await zaloAdvancedService.sendBankCard({
      userId: 100,
      accountId: 5,
      threadId: 'u_123',
      binBank: '970436',
      numAccBank: '123456789',
      nameAccBank: 'CONG TY DIGISO',
    });
    expect(mockApi.sendBankCard).toHaveBeenCalledWith(
      { binBank: '970436', numAccBank: '123456789', nameAccBank: 'CONG TY DIGISO' },
      'u_123',
      0
    );
  });

  it('inviteUserToGroups tự fallback gửi link nhóm khi mời trực tiếp thất bại', async () => {
    mockApi.inviteUserToGroups.mockResolvedValue({
      grid_message_map: {
        g_1: { error_code: 0, error_message: '', data: 'ok' },
        g_2: { error_code: 1001, error_message: 'Privacy blocked', data: null },
      },
    });
    mockApi.getGroupLinkDetail.mockResolvedValue({ link: 'https://zalo.me/g/abc' });
    mockApi.sendLink.mockResolvedValue({ msgId: 'link_1' });

    const res = await zaloAdvancedService.inviteUserToGroups({
      userId: 100,
      accountId: 5,
      targetUserId: 'u_lead',
      groupIds: ['g_1', 'g_2'],
    });

    expect(mockApi.inviteUserToGroups).toHaveBeenCalledWith('u_lead', ['g_1', 'g_2']);
    expect(mockApi.getGroupLinkDetail).toHaveBeenCalledWith('g_2');
    expect(mockApi.sendLink).toHaveBeenCalledWith(
      { msg: 'Mời bạn tham gia nhóm Zalo của chúng tôi:', link: 'https://zalo.me/g/abc' },
      'u_lead',
      0
    );
    expect(res.fallbackSent).toEqual([{ groupId: 'g_2', link: 'https://zalo.me/g/abc' }]);
  });

  it('createGroupPoll, createReminder, createGroupNote gọi đúng tham số', async () => {
    mockApi.createPoll.mockResolvedValue({ poll_id: 1 });
    mockApi.createReminder.mockResolvedValue({ id: 'rem_1' });
    mockApi.createNote.mockResolvedValue({ id: 'note_1' });

    await zaloAdvancedService.createGroupPoll({
      userId: 100,
      accountId: 5,
      groupId: 'g_1',
      question: 'Bạn quan tâm khung giờ nào?',
      options: ['Sáng', 'Tối'],
    });
    expect(mockApi.createPoll).toHaveBeenCalledWith(
      { question: 'Bạn quan tâm khung giờ nào?', options: ['Sáng', 'Tối'], allowMultiChoices: false, expiredTime: 0 },
      'g_1'
    );

    await zaloAdvancedService.createReminder({
      userId: 100,
      accountId: 5,
      threadId: 'g_1',
      title: 'Livestream tối nay 20h',
      startTime: 1700000000000,
    });
    expect(mockApi.createReminder).toHaveBeenCalledWith(
      { title: 'Livestream tối nay 20h', startTime: 1700000000000, repeat: 0 },
      'g_1',
      1
    );

    await zaloAdvancedService.createGroupNote({
      userId: 100,
      accountId: 5,
      groupId: 'g_1',
      title: 'Nội quy cộng đồng',
      pinAct: true,
    });
    expect(mockApi.createNote).toHaveBeenCalledWith(
      { title: 'Nội quy cộng đồng', pinAct: true },
      'g_1'
    );
  });

  it('CRM sync: getFriendRequestStatus, changeFriendAlias, getLabels, syncMessages', async () => {
    mockApi.getFriendRequestStatus.mockResolvedValue({ isFriend: 1 });
    mockApi.changeFriendAlias.mockResolvedValue('');
    mockApi.getLabels.mockResolvedValue({ labelData: [{ id: 1, text: 'VIP' }], version: 2 });
    mockApi.syncMessages.mockResolvedValue([]);

    await expect(zaloAdvancedService.getFriendRequestStatus({ userId: 100, accountId: 5, friendId: 'u_1' }))
      .resolves.toEqual({ isFriend: 1 });
    await zaloAdvancedService.changeFriendAlias({ userId: 100, accountId: 5, friendId: 'u_1', alias: 'Khách VIP' });
    expect(mockApi.changeFriendAlias).toHaveBeenCalledWith('Khách VIP', 'u_1');
    await expect(zaloAdvancedService.getLabels({ userId: 100, accountId: 5 }))
      .resolves.toEqual({ labelData: [{ id: 1, text: 'VIP' }], version: 2 });
    await zaloAdvancedService.syncMessages({ userId: 100, accountId: 5 });
    expect(mockApi.syncMessages).toHaveBeenCalled();
  });
});
