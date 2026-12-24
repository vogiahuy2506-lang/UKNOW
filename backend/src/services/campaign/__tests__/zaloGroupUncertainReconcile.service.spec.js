import { describe, expect, it, jest } from '@jest/globals';
import { reconcileUncertainZaloGroupSend } from '../zaloGroupUncertainReconcile.service.js';

describe('reconcileUncertainZaloGroupSend', () => {
  it('kết luận sent khi zalo_messages đã có status=sent hoặc zaloMsgId', async () => {
    const dbClient = {
      query: jest.fn().mockResolvedValue({
        rows: [{ status: 'sent', tracking_metadata: { zaloMsgId: 'msg-123' } }],
      }),
    };
    const reconcileFn = jest.fn().mockResolvedValue({});
    const res = await reconcileUncertainZaloGroupSend({
      reservationId: '42',
      zaloMessageId: 99,
      groupId: 'grp-1',
      dbClient,
      reconcileFn,
    });
    expect(res).toEqual({
      resolved: true,
      outcome: 'sent',
      source: 'zalo_messages_evidence',
    });
    expect(reconcileFn).toHaveBeenCalledWith(expect.objectContaining({
      reservationId: '42',
      outcome: 'sent',
    }));
  });

  it('kết luận sent khi checkGroupSent phát hiện tin đã tới nhóm', async () => {
    const dbClient = {
      query: jest.fn().mockResolvedValue({
        rows: [{ status: 'pending', tracking_metadata: {} }],
      }),
    };
    const reconcileFn = jest.fn().mockResolvedValue({});
    const res = await reconcileUncertainZaloGroupSend({
      reservationId: '43',
      zaloMessageId: 100,
      groupId: 'grp-2',
      checkGroupSent: async () => true,
      dbClient,
      reconcileFn,
    });
    expect(res).toEqual({
      resolved: true,
      outcome: 'sent',
      source: 'zalo_group_history',
    });
  });

  it('kết luận not_sent để release và cho phép gửi lại khi không có bằng chứng đã gửi', async () => {
    const dbClient = {
      query: jest.fn().mockResolvedValue({
        rows: [{ status: 'failed', tracking_metadata: {} }],
      }),
    };
    const reconcileFn = jest.fn().mockResolvedValue({});
    const res = await reconcileUncertainZaloGroupSend({
      reservationId: '44',
      zaloMessageId: 101,
      groupId: 'grp-3',
      dbClient,
      reconcileFn,
    });
    expect(res).toEqual({
      resolved: true,
      outcome: 'not_sent',
      source: 'no_sent_evidence',
    });
    expect(reconcileFn).toHaveBeenCalledWith(expect.objectContaining({
      reservationId: '44',
      outcome: 'not_sent',
    }));
  });
});
