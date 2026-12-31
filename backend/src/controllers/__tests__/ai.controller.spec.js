import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

const processSmartChat = jest.fn();
const chargeAiCredit = jest.fn();
const createSession = jest.fn();
const saveMessages = jest.fn();
const getSessionWizardState = jest.fn();
const updateWizardStateSections = jest.fn();
const tryHandleHelpChat = jest.fn(async () => null);
// PR-2 (PLAN_VA_TRO_LY_AI_2026-09-28) — lưới an toàn mục 2, đọc trực tiếp bởi ai.controller.js.
const answerWithDocs = jest.fn();
const searchHelpChunks = jest.fn();
const insertUnanswered = jest.fn(async () => {});

// createCampaignFromDraft: mock các service dùng bởi luồng tạo chiến dịch để test không đụng DB.
const prepareScript = jest.fn();
const autoCreateEmailTemplates = jest.fn(async () => {});
const autoCreateZaloTemplates = jest.fn(async () => {});
const cleanupAutoCreatedTemplates = jest.fn(async () => {});
const assertResourceVersionsCurrent = jest.fn(async () => {});
const buildConfirmationView = jest.fn(async () => ({ readyToCreate: true }));
const validateNodeConfig = jest.fn(() => ({ valid: true, errors: [] }));
const campaignControllerCreate = jest.fn();
const fillReadSheetFirstTabNames = jest.fn(async () => {});

jest.unstable_mockModule('../../services/ai/aiCampaign.service.js', () => ({
  default: {
    processSmartChat,
  },
}));

const editHtml = jest.fn();
const generateLanding = jest.fn();
jest.unstable_mockModule('../../services/ai/aiLandingPage.service.js', () => ({
  default: {
    editHtml,
    generate: generateLanding,
  },
}));

const ingestLandingAttachments = jest.fn();
jest.unstable_mockModule('../../services/landing/landingAsset.service.js', () => ({
  ingestLandingAttachments,
  mergeAndFilterLandingFiles: jest.fn((files) => ({ files: files || [], skipped: [] })),
  buildLandingAssetUrl: jest.fn((k) => `/lp-assets/${k}`),
  linkAssetsToLandingPage: jest.fn(),
  extractAssetIdsFromHtml: jest.fn(() => []),
  deleteAssetsByLandingPage: jest.fn(),
}));

const findLandingByIdInScope = jest.fn();
jest.unstable_mockModule('../../repositories/landingPage.repository.js', () => ({
  default: {
    findByIdInScope: findLandingByIdInScope,
  },
}));
jest.unstable_mockModule('../../services/ai/aiCampaignDraft.service.js', () => ({
  default: {
    prepareScript,
    autoCreateEmailTemplates,
    autoCreateZaloTemplates,
    cleanupAutoCreatedTemplates,
  },
}));
jest.unstable_mockModule('../../services/ai/campaignConfirmation.service.js', () => ({
  default: {
    assertResourceVersionsCurrent,
    buildConfirmationView,
  },
}));
jest.unstable_mockModule('../../services/campaign/campaignNodeRegistry.service.js', () => ({
  default: {
    validateNodeConfig,
  },
}));
jest.unstable_mockModule('../../services/campaign/readSheetAutoName.service.js', () => ({
  fillReadSheetFirstTabNames,
}));
jest.unstable_mockModule('../../services/ai/businessProfile.service.js', () => ({
  default: {},
  serializeProductList: jest.fn(() => ''),
}));
jest.unstable_mockModule('../../services/ai/customChat.service.js', () => ({ default: {} }));
jest.unstable_mockModule('../../repositories/ai/chatbot.repository.js', () => ({
  default: {
    findChatbotById: jest.fn(),
  },
}));
jest.unstable_mockModule('../../services/chatbot/chatbotStudioConversation.service.js', () => ({ default: {} }));
jest.unstable_mockModule('../../services/ai/aiModelPolicy.service.js', () => ({
  getAllowedModelsForUser: jest.fn(),
  savePreferredModelForUser: jest.fn(),
  resolveAllowedModel: jest.fn(async () => 'gemini-2.5-flash'),
}));
jest.unstable_mockModule('../../services/help/helpAssistant.service.js', () => ({
  tryHandleHelpChat,
  answerWithDocs,
  HELP_ROUTE_LABELS: {
    hỏi_đáp: 'hỏi_đáp',
    làm_giúp: 'làm_giúp',
    không_rõ: 'không_rõ',
    ngoài_phạm_vi: 'ngoài_phạm_vi',
  },
}));
jest.unstable_mockModule('../../services/help/helpCenter.service.js', () => ({
  searchHelpChunks,
}));
jest.unstable_mockModule('../../repositories/help/helpArticle.repository.js', () => ({
  insertUnanswered,
}));
jest.unstable_mockModule('../../middleware/aiCredit.middleware.js', () => ({
  chargeAiCredit,
}));
jest.unstable_mockModule('../campaign.controller.js', () => ({
  default: {
    create: campaignControllerCreate,
  },
}));
jest.unstable_mockModule('../../services/campaign/campaignCrud.service.js', () => ({ default: {} }));
// C P3-3: ai.controller kiểm hạn mức tài nguyên (campaigns / landingPages) ở lượt mở luồng — mock đủ export để module khác nạp được.
const ALLOWED_SLOT = { allowed: true, limit: null, currentCount: 0, message: null };
const checkUserResourceLimit = jest.fn(async () => ALLOWED_SLOT);
jest.unstable_mockModule('../../utils/userResourceLimit.util.js', () => ({
  checkUserResourceLimit,
  enforceResourceLimitTx: jest.fn(),
  enforceCampaignSlotOnActivationTx: jest.fn(),
  createResourceLimitExceededError: jest.fn(),
  getResourceUsageSnapshot: jest.fn(),
}));
const getLandingPageMessage = jest.fn();
const updateLandingPageMessage = jest.fn();
const saveMessagesReturningIds = jest.fn();
const saveAssistantMessage = jest.fn();
// G3a.2: bốn endpoint phiên (list/đọc/PATCH wizard/xoá) — spec cuối file khẳng định chúng tra theo id NGƯỜI THAO TÁC.
const getUserSessions = jest.fn();
const getSessionMessages = jest.fn();
const writeWizardState = jest.fn();
const deleteSession = jest.fn();
jest.unstable_mockModule('../../repositories/aiSession.repository.js', () => ({
  createSession,
  saveMessages,
  getSessionWizardState,
  updateWizardStateSections,
  getLandingPageMessage,
  updateLandingPageMessage,
  saveMessagesReturningIds,
  saveAssistantMessage,
  getUserSessions,
  getSessionMessages,
  writeWizardState,
  deleteSession,
  listUserFilesSinceLastLanding: jest.fn(async () => []),
}));

// PR-10 (C P2-2): sổ bền lượt trợ lý hỏng — ranh giới CSDL của `ai_call_events` (service ghi sự kiện chạy thật, chỉ repository bị giả).
const insertCallEvent = jest.fn(async () => {});
jest.unstable_mockModule('../../repositories/ai/aiCallEvent.repository.js', () => ({
  insertEvent: insertCallEvent,
  deleteOlderThanDays: jest.fn(),
}));

const { default: aiController } = await import('../ai.controller.js');
const { default: auditServiceInstance } = await import('../../services/audit.service.js');
const { buildAutoLayoutFixInstruction, normalizeLayoutFindings } = await import('../../utils/landingLayoutFindings.util.js');

const makeRes = () => {
  const res = {
    status: jest.fn(() => res),
    json: jest.fn(() => res),
  };
  return res;
};

describe('ai.controller', () => {
  beforeEach(() => {
    processSmartChat.mockReset();
    chargeAiCredit.mockReset();
    createSession.mockReset();
    saveMessages.mockReset();
    tryHandleHelpChat.mockReset();
    tryHandleHelpChat.mockResolvedValue(null);
    answerWithDocs.mockReset();
    searchHelpChunks.mockReset();
    searchHelpChunks.mockResolvedValue({ chunks: [], topSimilarity: 0 });
    insertUnanswered.mockReset();
    insertUnanswered.mockResolvedValue(undefined);
    createSession.mockResolvedValue({ id: 123, title: 'Wizard chat' });
    getSessionWizardState.mockReset();
    getSessionWizardState.mockResolvedValue(null);
    updateWizardStateSections.mockReset();
    updateWizardStateSections.mockResolvedValue(undefined);

    prepareScript.mockReset();
    autoCreateEmailTemplates.mockReset();
    autoCreateEmailTemplates.mockResolvedValue(undefined);
    autoCreateZaloTemplates.mockReset();
    autoCreateZaloTemplates.mockResolvedValue(undefined);
    cleanupAutoCreatedTemplates.mockReset();
    cleanupAutoCreatedTemplates.mockResolvedValue(undefined);
    assertResourceVersionsCurrent.mockReset();
    assertResourceVersionsCurrent.mockResolvedValue(undefined);
    buildConfirmationView.mockReset();
    buildConfirmationView.mockResolvedValue({ readyToCreate: true });
    validateNodeConfig.mockReset();
    validateNodeConfig.mockReturnValue({ valid: true, errors: [] });
    campaignControllerCreate.mockReset();
    fillReadSheetFirstTabNames.mockReset();
    fillReadSheetFirstTabNames.mockResolvedValue(undefined);
  });

  it('does not charge AI credit for wizard short-circuit chat responses', async () => {
    processSmartChat.mockResolvedValue({
      type: 'ask_sender_account',
      content: 'Chọn tài khoản gửi',
      data: { channel: 'zalo' },
      wizardShortCircuit: true,
    });

    const req = {
      body: {
        history: [{ role: 'user', content: '[wizard]{"gate":"channel","channel":"zalo"}\nTôi chọn Zalo.' }],
        locale: 'vi',
      },
      user: { id: 42, role: 'user' },
    };
    const res = makeRes();

    await aiController.chat(req, res);

    expect(chargeAiCredit).not.toHaveBeenCalled();
    // saveMessages nay nhận tham số thứ 5 (safeFiles) — request này không có tệp → [].
    expect(saveMessages).toHaveBeenCalledWith(123, 42, expect.any(String), expect.not.objectContaining({
      wizardShortCircuit: true,
    }), [], null);
    expect(res.json).toHaveBeenCalledWith({
      success: true,
      data: expect.not.objectContaining({ wizardShortCircuit: true }),
    });
  });

  it('không có tệp: câu hỏi được help-router trả lời, không gọi processSmartChat', async () => {
    tryHandleHelpChat.mockResolvedValue({ type: 'help', content: 'Xem hướng dẫn' });

    const req = {
      body: { history: [{ role: 'user', content: 'gói cước bao nhiêu tiền' }], locale: 'vi' },
      user: { id: 7, role: 'user' },
    };
    const res = makeRes();

    await aiController.chat(req, res);

    expect(tryHandleHelpChat).toHaveBeenCalledTimes(1);
    expect(tryHandleHelpChat).toHaveBeenCalledWith(expect.objectContaining({
      locale: 'vi',
      userId: 7,
      planOwnerUserId: 7,
    }));
    expect(processSmartChat).not.toHaveBeenCalled();
    expect(updateWizardStateSections).toHaveBeenCalledWith(
      123,
      7,
      expect.objectContaining({
        meta: expect.objectContaining({
          conversationLocale: expect.any(String),
        }),
      })
    );
    expect(updateWizardStateSections.mock.calls[0][2].gates).toBeUndefined();
    expect(updateWizardStateSections.mock.calls[0][2].brief).toBeUndefined();
    expect(res.json).toHaveBeenCalledWith({
      success: true,
      data: expect.objectContaining({ content: 'Xem hướng dẫn' }),
    });
  });

  it('có tệp đính kèm: BỎ QUA help-router, vào thẳng processSmartChat (đọc tệp)', async () => {
    // Help-router sẽ trả lời nếu bị gọi — nhưng có tệp thì không được gọi.
    tryHandleHelpChat.mockResolvedValue({ type: 'help', content: 'KHÔNG ĐƯỢC HIỆN' });
    processSmartChat.mockResolvedValue({ type: 'text', content: 'Đã đọc tệp' });

    const req = {
      body: {
        history: [{ role: 'user', content: 'bạn đọc được file này ko' }],
        files: [{ tempId: '3f2504e0-4f89-41d3-9a0c-0305e82c3301', originalName: 'bao_cao.pdf', contentType: 'application/pdf' }],
        locale: 'vi',
      },
      user: { id: 7, role: 'user' },
    };
    const res = makeRes();

    await aiController.chat(req, res);

    expect(tryHandleHelpChat).not.toHaveBeenCalled();
    expect(processSmartChat).toHaveBeenCalledTimes(1);
    expect(processSmartChat).toHaveBeenCalledWith(expect.objectContaining({
      files: [expect.objectContaining({ tempId: '3f2504e0-4f89-41d3-9a0c-0305e82c3301' })],
    }));
    expect(res.json).toHaveBeenCalledWith({
      success: true,
      data: expect.objectContaining({ content: 'Đã đọc tệp' }),
    });
  });

  /**
   * Regression (bug thật 25/08/2026): "Tạo template Ngày 2 bị lỗi: Có, mình làm được tạo
   * chiến dịch đa kênh qua Email và Zalo…".
   *
   * Prompt xin template từng slot do frontend tự sinh, mang theo văn xuôi kế hoạch làm
   * payload. Help-router đọc nó thành CÂU HỎI NĂNG LỰC vì classifyCapabilityProbe chỉ cần
   * (a) "có thể" / cặp "có … không" cách nhau ≤120 ký tự — văn nói thường ngày, và
   * (b) chữ "email" hoặc "zalo" — mà prompt slot luôn có "(Email)". Trả câu kịch bản xong
   * thì frontend không nhận được template_draft và báo lỗi.
   */
  it('prompt xin template theo slot (planSlotKey): BỎ QUA help-router', async () => {
    tryHandleHelpChat.mockResolvedValue({ type: 'help', content: 'Có, mình làm được tạo chiến dịch đa kênh' });
    processSmartChat.mockResolvedValue({ type: 'template_draft', content: 'Nội dung ngày 2', data: { channel: 'email' } });

    const req = {
      body: {
        history: [{
          role: 'user',
          // Câu này ĐÚNG là câu đã làm nổ bug: có "(Email)" và cặp "có … không".
          content: 'Tạo chi tiết template cho ngày 2, slot 1 (Email). Mục tiêu ngày: Nhắc lại ưu đãi cho khách hàng có quan tâm nhưng chưa đăng ký, không bỏ lỡ hạn chót.',
        }],
        locale: 'vi',
        planSlotKey: 'd2-s1',
      },
      user: { id: 7, role: 'user' },
    };
    const res = makeRes();

    await aiController.chat(req, res);

    expect(tryHandleHelpChat).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith({
      success: true,
      data: expect.objectContaining({ type: 'template_draft' }),
    });
  });

  it('prompt xin content_plan (intent=content_plan_request): BỎ QUA help-router', async () => {
    tryHandleHelpChat.mockResolvedValue({ type: 'help', content: 'Có, mình làm được tạo chiến dịch đa kênh' });
    processSmartChat.mockResolvedValue({ type: 'content_plan', content: 'Kế hoạch 3 ngày', data: { totalDays: 3 } });

    const req = {
      body: {
        history: [{
          role: 'user',
          content: 'Hãy trả về content_plan JSON (kế hoạch từng ngày, không viết full nội dung tin) cho: gửi email và zalo, khách có thể đăng ký sớm',
        }],
        locale: 'vi',
        intent: 'content_plan_request',
      },
      user: { id: 7, role: 'user' },
    };
    const res = makeRes();

    await aiController.chat(req, res);

    expect(tryHandleHelpChat).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith({
      success: true,
      data: expect.objectContaining({ type: 'content_plan' }),
    });
  });

  it('câu hỏi năng lực THẬT (không phải prompt máy) vẫn đi vào help-router', async () => {
    tryHandleHelpChat.mockResolvedValue({ type: 'help', content: 'Có, mình làm được tạo chiến dịch đa kênh' });

    const req = {
      body: {
        history: [{ role: 'user', content: 'bạn có tạo được chiến dịch email không' }],
        locale: 'vi',
      },
      user: { id: 7, role: 'user' },
    };
    const res = makeRes();

    await aiController.chat(req, res);

    expect(tryHandleHelpChat).toHaveBeenCalledTimes(1);
  });

  it('đang trả lời gate wizard: BỎ QUA help-router (kể cả câu lạc đề)', async () => {
    tryHandleHelpChat.mockResolvedValue({ type: 'help', content: 'KHÔNG ĐƯỢC HIỆN' });
    processSmartChat.mockResolvedValue({ type: 'ask_sender_account', content: 'Chọn tài khoản gửi' });

    const req = {
      body: {
        history: [
          { role: 'assistant', type: 'ask_campaign_details', content: 'Bạn muốn gửi qua kênh nào?' },
          { role: 'user', content: 'thời tiết hôm nay' },
        ],
        locale: 'vi',
      },
      user: { id: 7, role: 'user' },
    };
    const res = makeRes();

    await aiController.chat(req, res);

    expect(tryHandleHelpChat).not.toHaveBeenCalled();
    expect(processSmartChat).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith({
      success: true,
      data: expect.objectContaining({ content: 'Chọn tài khoản gửi' }),
    });
  });

  // PR-2 mục 3 (PLAN_VA_TRO_LY_AI_2026-09-28) — khác ca trên: "thời tiết hôm nay" không có hình
  // dạng câu hỏi nên vẫn đúng phải BỎ QUA. Câu dưới đây CÓ hình dạng câu hỏi ("thế nào") nên phải
  // được thử hỏi help-router dù đang giữa wizard.
  it('đang trả lời gate wizard NHƯNG gõ câu hỏi thật (không phải marker [wizard]) → vẫn hỏi help-router', async () => {
    tryHandleHelpChat.mockResolvedValue({
      type: 'text',
      content: 'Zalo nhóm gửi 1 tin tới nhiều người trong nhóm; Zalo cá nhân gửi riêng từng người.',
      data: { helpRoute: 'hỏi_đáp', sources: [] },
    });

    const req = {
      body: {
        history: [
          { role: 'assistant', type: 'zalo_group_picker', content: 'Chọn nhóm Zalo để gửi' },
          { role: 'user', content: 'zalo nhóm khác zalo cá nhân thế nào' },
        ],
        locale: 'vi',
        sessionId: 88,
      },
      user: { id: 7, role: 'user' },
    };
    getSessionWizardState.mockResolvedValue({
      wizard_state: {
        version: 1,
        gates: { channel: 'zalo_group' },
        brief: { version: 1, contentLocale: 'vi' },
        meta: { conversationLocale: 'vi' },
      },
    });
    const res = makeRes();

    await aiController.chat(req, res);

    expect(tryHandleHelpChat).toHaveBeenCalledTimes(1);
    expect(processSmartChat).not.toHaveBeenCalled();
    // Help trả lời được → persist đi qua nhánh "Help path: meta-only" — gate/brief KHÔNG đổi.
    expect(updateWizardStateSections.mock.calls[0][2].gates).toBeUndefined();
    expect(updateWizardStateSections.mock.calls[0][2].brief).toBeUndefined();
    expect(res.json).toHaveBeenCalledWith({
      success: true,
      data: expect.objectContaining({ content: expect.stringContaining('Zalo nhóm gửi') }),
    });
  });

  // PR-B (LENH_GIAO_TRO_LY_AI_PR4_2026-09-29) Việc 2 — LỆNH gửi kênh lạ gõ giữa wizard không có
  // hình dạng câu hỏi (QUESTION_SHAPE_RE không khớp "gửi tin whatsapp cho khách") nhưng
  // classifyUnsupportedSendRequest nhận ra được (kênh chưa hỗ trợ) → vẫn phải hỏi help-router,
  // thẻ chọn kênh vẫn mở để người dùng chọn kênh tiếp.
  // P8a — kênh nào "chưa hỗ trợ" phụ thuộc cờ: Telegram bật thì lệnh Telegram KHÔNG còn ở đây (xem ca dưới);
  // ca này dùng WhatsApp với cờ WhatsApp tắt.
  const withFlags = async (flags, fn) => {
    const names = ['CAMPAIGN_CHANNEL_TELEGRAM_ENABLED', 'CAMPAIGN_CHANNEL_WHATSAPP_ENABLED'];
    const prev = names.map((n) => process.env[n]);
    names.forEach((n) => { if (flags[n]) process.env[n] = 'true'; else delete process.env[n]; });
    try {
      await fn();
    } finally {
      names.forEach((n, i) => { if (prev[i] === undefined) delete process.env[n]; else process.env[n] = prev[i]; });
    }
  };

  it('đang trả lời gate wizard NHƯNG gõ LỆNH gửi kênh chưa hỗ trợ ("gửi tin whatsapp cho khách", cờ WhatsApp tắt) → vẫn hỏi help-router', async () => {
    await withFlags({ CAMPAIGN_CHANNEL_TELEGRAM_ENABLED: true }, async () => {
      tryHandleHelpChat.mockResolvedValue({
        type: 'help',
        content: 'Hiện chưa hỗ trợ gửi chiến dịch qua WhatsApp.',
      });

      const req = {
        body: {
          history: [
            { role: 'assistant', type: 'ask_campaign_details', content: 'Bạn muốn gửi qua kênh nào?' },
            { role: 'user', content: 'gửi tin whatsapp cho khách' },
          ],
          locale: 'vi',
        },
        user: { id: 7, role: 'user' },
      };
      const res = makeRes();

      await aiController.chat(req, res);

      expect(tryHandleHelpChat).toHaveBeenCalledTimes(1);
    });
  });

  it('P8a: cờ Telegram bật, gõ "gửi tin telegram cho khách" giữa wizard → KHÔNG hỏi help-router (trợ lý dựng được, wizard tiếp tục)', async () => {
    await withFlags({ CAMPAIGN_CHANNEL_TELEGRAM_ENABLED: true }, async () => {
      tryHandleHelpChat.mockResolvedValue({ type: 'help', content: 'KHÔNG ĐƯỢC HIỆN' });
      processSmartChat.mockResolvedValue({ type: 'ask_campaign_details', content: 'Chọn tài khoản Telegram' });

      const req = {
        body: {
          history: [
            { role: 'assistant', type: 'ask_campaign_details', content: 'Bạn muốn gửi qua kênh nào?' },
            { role: 'user', content: 'gửi tin telegram cho khách' },
          ],
          locale: 'vi',
        },
        user: { id: 7, role: 'user' },
      };
      const res = makeRes();

      await aiController.chat(req, res);

      expect(tryHandleHelpChat).not.toHaveBeenCalled();
    });
  });

  // Đối chứng: "cả hai" không phải câu hỏi (QUESTION_SHAPE_RE) và không phải lệnh kênh lạ
  // (classifyUnsupportedSendRequest trả null) → hành vi CŨ, wizard tiếp tục bình thường.
  it('đang trả lời gate wizard, gõ "cả hai" (không phải câu hỏi, không phải lệnh kênh lạ) → không hỏi help-router', async () => {
    tryHandleHelpChat.mockResolvedValue({ type: 'help', content: 'KHÔNG ĐƯỢC HIỆN' });
    processSmartChat.mockResolvedValue({ type: 'ask_sender_account', content: 'Chọn tài khoản gửi' });

    const req = {
      body: {
        history: [
          { role: 'assistant', type: 'ask_campaign_details', content: 'Bạn muốn gửi qua kênh nào?' },
          { role: 'user', content: 'cả hai' },
        ],
        locale: 'vi',
      },
      user: { id: 7, role: 'user' },
    };
    const res = makeRes();

    await aiController.chat(req, res);

    expect(tryHandleHelpChat).not.toHaveBeenCalled();
    expect(processSmartChat).toHaveBeenCalledTimes(1);
  });

  it('đang trả lời gate wizard, gõ câu hỏi nhưng router coi là làm_giúp/không_rõ → vẫn rơi xuống processSmartChat, wizard tiếp tục bình thường', async () => {
    tryHandleHelpChat.mockResolvedValue({ handled: false, route: 'làm_giúp' });
    processSmartChat.mockResolvedValue({ type: 'zalo_group_picker', content: 'Chọn nhóm Zalo để gửi' });

    const req = {
      body: {
        history: [
          { role: 'assistant', type: 'zalo_group_picker', content: 'Chọn nhóm Zalo để gửi' },
          { role: 'user', content: 'làm sao để chọn nhóm zalo này' },
        ],
        locale: 'vi',
      },
      user: { id: 7, role: 'user' },
    };
    const res = makeRes();

    await aiController.chat(req, res);

    expect(tryHandleHelpChat).toHaveBeenCalledTimes(1);
    expect(processSmartChat).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith({
      success: true,
      data: expect.objectContaining({ content: 'Chọn nhóm Zalo để gửi' }),
    });
  });

  // PR-2 mục 2 (PLAN_VA_TRO_LY_AI_2026-09-28) — lưới an toàn sau processSmartChat.
  describe('lưới an toàn RAG sau não chiến dịch (PR-2 mục 2)', () => {
    it('processSmartChat trả "text" cho câu hỏi thật (không wizard, không tệp), có đoạn khớp ≥0.5 → thay bằng answerWithDocs, KHÔNG ghi insertUnanswered', async () => {
      tryHandleHelpChat.mockResolvedValue({ handled: false, route: 'làm_giúp' });
      processSmartChat.mockResolvedValue({
        type: 'text',
        content: 'Bạn vào Cài đặt để kết nối Zalo (kiến thức ngoài, không có tài liệu).',
      });
      searchHelpChunks.mockResolvedValue({
        chunks: [{ slug: 'ket-noi-zalo', title: 'Kết nối Zalo', content_text: 'bước 1...' }],
        topSimilarity: 0.8,
      });
      answerWithDocs.mockResolvedValue({
        type: 'text',
        content: 'Theo tài liệu: vào Cài đặt > Zalo > Kết nối.',
        data: { helpRoute: 'hỏi_đáp', sources: [{ title: 'Kết nối Zalo', url: '/huong-dan/ket-noi-zalo' }] },
      });

      const req = {
        body: {
          history: [{ role: 'user', content: 'làm sao kết nối zalo' }],
          locale: 'vi',
        },
        user: { id: 7, role: 'user' },
      };
      const res = makeRes();

      await aiController.chat(req, res);

      expect(searchHelpChunks).toHaveBeenCalledWith(
        'làm sao kết nối zalo',
        expect.objectContaining({ minSimilarity: 0.5 })
      );
      expect(answerWithDocs).toHaveBeenCalledWith('làm sao kết nối zalo', 7, expect.any(String));
      expect(insertUnanswered).not.toHaveBeenCalled();
      expect(res.json).toHaveBeenCalledWith({
        success: true,
        data: expect.objectContaining({ content: expect.stringContaining('Theo tài liệu') }),
      });
    });

    it('không có đoạn khớp → GIỮ câu của não chiến dịch, ghi insertUnanswered 1 lần, gắn groundedBy=\'none\'', async () => {
      tryHandleHelpChat.mockResolvedValue({ handled: false, route: 'không_rõ' });
      processSmartChat.mockResolvedValue({
        type: 'text',
        content: 'Câu trả lời của não chiến dịch (kiến thức ngoài).',
      });
      searchHelpChunks.mockResolvedValue({ chunks: [], topSimilarity: 0 });

      const req = {
        body: {
          history: [{ role: 'user', content: 'tại sao tài khoản zalo của tôi bị ngắt kết nối' }],
          locale: 'vi',
        },
        user: { id: 7, role: 'user' },
      };
      const res = makeRes();

      await aiController.chat(req, res);

      expect(answerWithDocs).not.toHaveBeenCalled();
      expect(insertUnanswered).toHaveBeenCalledTimes(1);
      expect(insertUnanswered).toHaveBeenCalledWith(expect.objectContaining({
        question: 'tại sao tài khoản zalo của tôi bị ngắt kết nối',
        userId: 7,
        reason: 'no_chunks',
      }));
      expect(res.json).toHaveBeenCalledWith({
        success: true,
        data: expect.objectContaining({
          content: 'Câu trả lời của não chiến dịch (kiến thức ngoài).',
          data: expect.objectContaining({ groundedBy: 'none' }),
        }),
      });
    });

    // Review PR-2 — searchHelpChunks rơi về dự phòng ILIKE (similarity ghi cứng 0.4) khi vector
    // không có đoạn ≥ 0.5, nên chunks gần như LUÔN có. Đột biến "if (chunks.length > 0)" phải đỏ
    // ở ca này: có đoạn nhưng chỉ là ILIKE → KHÔNG được thay câu của não chiến dịch.
    it('chỉ có đoạn từ dự phòng ILIKE (topSimilarity 0.4 < 0.5) → GIỮ câu não chiến dịch, ghi insertUnanswered reason=low_similarity', async () => {
      tryHandleHelpChat.mockResolvedValue({ handled: false, route: 'làm_giúp' });
      processSmartChat.mockResolvedValue({
        type: 'text',
        content: 'Bạn muốn gửi email này cho nhóm khách nào?',
      });
      searchHelpChunks.mockResolvedValue({
        chunks: [{ slug: 'soan-email', title: 'Soạn email', content_text: 'ILIKE vớt theo từ "email"' }],
        topSimilarity: 0.4,
      });

      const req = {
        body: {
          history: [{ role: 'user', content: 'viết email cảm ơn khách, cách xưng hô thân mật?' }],
          locale: 'vi',
        },
        user: { id: 7, role: 'user' },
      };
      const res = makeRes();

      await aiController.chat(req, res);

      expect(answerWithDocs).not.toHaveBeenCalled();
      expect(insertUnanswered).toHaveBeenCalledTimes(1);
      expect(insertUnanswered).toHaveBeenCalledWith(expect.objectContaining({
        question: 'viết email cảm ơn khách, cách xưng hô thân mật?',
        userId: 7,
        topSimilarity: 0.4,
        reason: 'low_similarity',
      }));
      expect(res.json).toHaveBeenCalledWith({
        success: true,
        data: expect.objectContaining({
          content: 'Bạn muốn gửi email này cho nhóm khách nào?',
          data: expect.objectContaining({ groundedBy: 'none' }),
        }),
      });
    });

    it('câu KHÔNG có hình dạng câu hỏi (vd tuyên bố hành động) → KHÔNG chạm lưới an toàn', async () => {
      tryHandleHelpChat.mockResolvedValue({ handled: false, route: 'làm_giúp' });
      processSmartChat.mockResolvedValue({ type: 'text', content: 'Đã ghi nhận.' });

      const req = {
        body: {
          history: [{ role: 'user', content: 'tôi log in zalo rồi, giờ tôi sẽ chọn nhóm để tạo chiến dịch' }],
          locale: 'vi',
        },
        user: { id: 7, role: 'user' },
      };
      const res = makeRes();

      await aiController.chat(req, res);

      expect(searchHelpChunks).not.toHaveBeenCalled();
      expect(insertUnanswered).not.toHaveBeenCalled();
    });

    it('publicResponse KHÔNG phải "text" (vd landing_page) → KHÔNG chạm lưới an toàn dù có hình dạng câu hỏi', async () => {
      tryHandleHelpChat.mockResolvedValue({ handled: false, route: 'làm_giúp' });
      processSmartChat.mockResolvedValue({ type: 'landing_page', content: 'Xem trang vừa tạo', data: {} });

      const req = {
        body: {
          history: [{ role: 'user', content: 'làm sao thêm nút gọi điện vào trang này' }],
          locale: 'vi',
        },
        user: { id: 7, role: 'user' },
      };
      const res = makeRes();

      await aiController.chat(req, res);

      expect(searchHelpChunks).not.toHaveBeenCalled();
    });
  });

  it('employee chat: truyền resourceOwnerUserId (owner) và userId (actor)', async () => {
    processSmartChat.mockResolvedValue({ type: 'text', content: 'ok' });

    const employee = {
      id: 9,
      role: 'user',
      activeContext: { type: 'employee', ownerId: 3 },
    };
    const history = [{ role: 'user', content: 'Xin chào' }];

    await aiController.chat({
      body: { history, locale: 'vi' },
      user: employee,
    }, makeRes());

    expect(tryHandleHelpChat).toHaveBeenCalledWith(expect.objectContaining({
      userId: 9,
      planOwnerUserId: 3,
    }));
    expect(processSmartChat).toHaveBeenCalledWith(expect.objectContaining({
      userId: 9,
      resourceOwnerUserId: 3,
    }));
  });

  // PR-3 (LENH_GIAO_TRO_LY_AI_PR3_2026-09-28) Việc 2a — processSmartChat
  // nhận employeePermissions = activeContext.permissions cho nhân viên; chủ → null.
  it('nhân viên: processSmartChat nhận employeePermissions = activeContext.permissions; chủ → null', async () => {
    processSmartChat.mockResolvedValue({ type: 'text', content: 'ok' });

    const employee = {
      id: 9,
      role: 'user',
      activeContext: {
        type: 'employee',
        ownerId: 3,
        permissions: { campaigns_create: true, landing_pages: false },
      },
    };
    const history = [{ role: 'user', content: 'Xin chào' }];

    await aiController.chat({ body: { history, locale: 'vi' }, user: employee }, makeRes());
    expect(processSmartChat).toHaveBeenCalledWith(expect.objectContaining({
      employeePermissions: { campaigns_create: true, landing_pages: false },
    }));

    processSmartChat.mockClear();
    const owner = { id: 5, role: 'user', activeContext: { type: 'self' } };
    await aiController.chat({ body: { history, locale: 'vi' }, user: owner }, makeRes());
    expect(processSmartChat).toHaveBeenCalledWith(expect.objectContaining({ employeePermissions: null }));
  });

  // C P3-3: controller KHÔNG tự kiểm hạn mức ở mọi lượt chat — chỉ đưa cho service một hàm kiểm (service gọi ở lượt mở luồng tạo
  // chiến dịch). Hàm kiểm tài nguyên `campaigns` theo CHỦ workspace + role; lỗi hạ tầng thì fail-open.
  it('C P3-3: chat() truyền campaignSlotCheck cho processSmartChat; hàm đó kiểm `campaigns` theo chủ workspace và fail-open khi lỗi', async () => {
    processSmartChat.mockResolvedValue({ type: 'text', content: 'ok', missing_fields: [], data: null });
    checkUserResourceLimit.mockClear();
    const employee = { id: 9, role: 'user', activeContext: { type: 'employee', ownerId: 3, permissions: {} } };
    await aiController.chat({ body: { history: [{ role: 'user', content: 'tạo chiến dịch email' }], locale: 'vi' }, user: employee }, makeRes());

    const { campaignSlotCheck } = processSmartChat.mock.calls[0][0];
    expect(typeof campaignSlotCheck).toBe('function');
    expect(checkUserResourceLimit).not.toHaveBeenCalled(); // chưa gọi: service mới quyết định có kiểm hay không

    const full = { allowed: false, limit: 5, currentCount: 5, message: 'đã đạt giới hạn' };
    checkUserResourceLimit.mockResolvedValueOnce(full);
    await expect(campaignSlotCheck()).resolves.toBe(full);
    expect(checkUserResourceLimit).toHaveBeenLastCalledWith({ userId: 3, roleCode: 'user', resourceKey: 'campaigns' });

    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    checkUserResourceLimit.mockRejectedValueOnce(new Error('db down'));
    await expect(campaignSlotCheck()).resolves.toBeNull();
    warn.mockRestore();
  });

  it('plan-advice help response still meta-only persists locale without touching gates/brief', async () => {
    tryHandleHelpChat.mockResolvedValue({
      type: 'text',
      content: 'Starter phù hợp.\n\n[Xem Bảng giá](/pricing)',
      data: { planAdvice: true, currentPlanCode: 'starter', pricingPath: '/pricing' },
    });

    const req = {
      body: {
        history: [{ role: 'user', content: 'Gói nào phù hợp cho shop nhỏ?' }],
        locale: 'vi',
        sessionId: 55,
      },
      user: { id: 7, role: 'user' },
    };
    getSessionWizardState.mockResolvedValue({
      wizard_state: {
        version: 1,
        gates: { channel: 'email' },
        brief: { version: 1, contentLocale: 'vi' },
        meta: { conversationLocale: 'vi' },
      },
    });
    const res = makeRes();
    await aiController.chat(req, res);

    expect(processSmartChat).not.toHaveBeenCalled();
    expect(updateWizardStateSections).toHaveBeenCalledWith(
      55,
      7,
      expect.objectContaining({
        meta: expect.objectContaining({ conversationLocale: expect.any(String) }),
      }),
    );
    expect(updateWizardStateSections.mock.calls[0][2].gates).toBeUndefined();
    expect(updateWizardStateSections.mock.calls[0][2].brief).toBeUndefined();
  });

  /**
   * planSlotKey là DANH TÍNH của slot trong kế hoạch nội dung: nó được lưu xuống
   * ai_chat_messages.data và là thứ duy nhất giúp dựng lại luồng soạn sau khi tải lại
   * trang. Bản đầu (25/08) để backend regex ngược prompt văn xuôi "ngày N, slot M" —
   * biến một câu chữ do frontend sinh thành thứ gánh dữ liệu. Giờ client gửi tường minh.
   */
  it('chuyển planSlotKey hợp lệ xuống processSmartChat', async () => {
    processSmartChat.mockResolvedValue({ type: 'template_draft', content: 'ok', data: {} });

    const req = {
      body: {
        history: [{ role: 'user', content: 'Tạo chi tiết template cho ngày 2, slot 1 (Email).' }],
        locale: 'vi',
        planSlotKey: 'd2-s1',
      },
      user: { id: 9, role: 'user' },
    };

    await aiController.chat(req, makeRes());

    expect(processSmartChat).toHaveBeenCalledWith(
      expect.objectContaining({ planSlotKey: 'd2-s1' })
    );
  });

  it('lượt có planSlotKey: lưu cờ internalPrompt vào data của tin user; không cờ thì null', async () => {
    processSmartChat.mockResolvedValue({ type: 'template_draft', content: 'ok', data: {} });
    const make = (planSlotKey) => ({
      body: {
        history: [{ role: 'user', content: 'Tạo chi tiết template cho ngày 2, slot 1 (Email).' }],
        locale: 'vi',
        sessionId: 5,
        ...(planSlotKey ? { planSlotKey } : {}),
      },
      user: { id: 9, role: 'user' },
    });
    saveMessages.mockClear();
    await aiController.chat(make('d2-s1'), makeRes());
    expect(saveMessages).toHaveBeenCalledWith(
      5, 9, expect.any(String), expect.any(Object), [],
      { internalPrompt: 'plan_template', planSlotKey: 'd2-s1' }
    );
    saveMessages.mockClear();
    await aiController.chat(make(null), makeRes());
    expect(saveMessages).toHaveBeenCalledWith(5, 9, expect.any(String), expect.any(Object), [], null);
  });

  it('KHÔNG nhận planSlotKey sai khuôn — client không nhét được chuỗi tuỳ ý vào DB', async () => {
    processSmartChat.mockResolvedValue({ type: 'template_draft', content: 'ok', data: {} });

    for (const bad of ['../../etc/passwd', 'd1', 's1-d2', '<script>', 'd1-s1; DROP TABLE', '']) {
      processSmartChat.mockClear();
      const req = {
        body: { history: [{ role: 'user', content: 'x' }], locale: 'vi', planSlotKey: bad },
        user: { id: 9, role: 'user' },
      };
      // eslint-disable-next-line no-await-in-loop
      await aiController.chat(req, makeRes());
      expect(processSmartChat).toHaveBeenCalledWith(
        expect.objectContaining({ planSlotKey: null })
      );
    }
  });

  /**
   * PLAN_TU_NHAN_TEN_SHEET_DAU_TIEN_2026-09-15, Việc 2: mọi chiến dịch AI tạo đi qua
   * createCampaignFromDraft. Node read_sheet có sheetName trống phải được điền tên tab đầu
   * tiên (fillReadSheetFirstTabNames) SAU prepareScript, TRƯỚC vòng validateNodeConfig — để
   * node đã điền tên đi vào bước tạo, không phải node còn trống.
   */
  it('createCampaignFromDraft: node read_sheet sheetName trống -> tự điền tên tab trước khi validate và trước khi gửi vào bước tạo', async () => {
    const readSheetNode = {
      id: 'n1',
      nodeSubtype: 'read_sheet',
      config: { sheetUrl: 'https://docs.google.com/spreadsheets/d/abc123/edit', sheetName: '' },
    };

    prepareScript.mockResolvedValue({
      campaignName: 'Chiến dịch test',
      description: '',
      campaignType: 'zalo_personal',
      nodes: [readSheetNode],
      connections: [],
    });

    // fillReadSheetFirstTabNames sửa TRỰC TIẾP trên object node (đúng hành vi thật của service —
    // xem readSheetAutoName.service.spec.js); mock giả lập lại đúng effect đó.
    fillReadSheetFirstTabNames.mockImplementation(async (nodes) => {
      for (const node of nodes) {
        if (node.nodeSubtype === 'read_sheet' && !node.config.sheetName) {
          node.config.sheetName = 'Khách tháng 9';
          node.config.sheetNameSource = 'auto';
        }
      }
    });

    campaignControllerCreate.mockImplementation(async (req, res) => {
      res.json({ success: true, data: { id: 999 } });
    });

    const req = {
      body: { script: { nodes: [readSheetNode], connections: [] } },
      user: { id: 7, role: 'user' },
    };
    const res = makeRes();

    await aiController.createCampaignFromDraft(req, res);

    expect(fillReadSheetFirstTabNames).toHaveBeenCalledTimes(1);
    // Vòng validate chạy SAU khi đã điền — thấy node với sheetName đã có, không phải rỗng.
    expect(validateNodeConfig).toHaveBeenCalledWith(
      'read_sheet',
      expect.objectContaining({ sheetName: 'Khách tháng 9', sheetNameSource: 'auto' })
    );
    // Node gửi vào bước tạo campaign thật (campaignController.create) cũng đã có tên điền sẵn.
    expect(campaignControllerCreate).toHaveBeenCalledTimes(1);
    const [createReqArg] = campaignControllerCreate.mock.calls[0];
    expect(createReqArg.body.nodes[0].config.sheetName).toBe('Khách tháng 9');
    expect(createReqArg.body.nodes[0].config.sheetNameSource).toBe('auto');
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true, campaignId: 999 }));
  });

  it('T10. editLandingHtml: truyền landingPageId: null vào ingestLandingAttachments và gom unusedAssets/strippedImageUrls vào skippedAttachments', async () => {
    findLandingByIdInScope.mockResolvedValue({ id: 456, customConfig: null });
    ingestLandingAttachments.mockResolvedValue({
      assets: [{ url: 'https://cdn.example.com/a1.png', originalName: 'a1.png' }],
      documents: [],
      skipped: [],
    });

    editHtml.mockResolvedValue({
      title: 'Trang sửa',
      html: '<div>Đã sửa</div>',
      unusedAssets: [{ originalName: 'a2.png', url: 'https://cdn.example.com/a2.png' }],
      strippedImageUrls: ['https://fake.cdn.com/bad.png'],
    });

    const req = {
      user: { id: 1, role: 'user' },
      body: {
        currentHtml: '<div>Gốc</div>',
        instruction: 'Đổi tiêu đề',
        landingPageId: 456,
        files: [{ tempId: 't1', originalName: 'a1.png' }],
      },
    };
    const res = makeRes();

    await aiController.editLandingHtml(req, res);

    expect(ingestLandingAttachments).toHaveBeenCalledWith(
      expect.objectContaining({
        landingPageId: null,
      })
    );
    expect(res.json).toHaveBeenCalledWith({
      success: true,
      data: expect.objectContaining({
        title: 'Trang sửa',
        // Khuôn { originalName, kind, reason }: frontend useCanvasConversation đọc originalName,
        // AiChatbot lọc theo kind — không so chuỗi tiếng Việt.
        skippedAttachments: [
          {
            originalName: 'a2.png',
            kind: 'reference_image',
            reason: 'Không chèn vào trang — coi là ảnh tham khảo',
          },
          {
            originalName: 'https://fake.cdn.com/bad.png',
            kind: 'fake_image_url',
            reason: 'AI tự bịa URL ảnh, đã gỡ khỏi trang',
          },
        ],
      }),
    });
  });
});


/**
 * PLAN_LANDING_TU_KIEM_HIEN_THI_TU_SUA mục 10 (PR-2): lượt sửa tự động không trừ credit, lệnh sửa do
 * server dựng, trần 2 lượt/tin, lưu bản trước + Hoàn tác, và trả messageId của thẻ landing vừa sinh.
 */
describe('ai.controller — sửa landing tự động / hoàn tác (PR-2 landing tự kiểm)', () => {
  const finding = (over = {}) => ({
    kind: 'text_covered',
    width: 1280,
    text: '03/02/2026',
    selector: 'span.block.text-lg.font-extrabold:nth-of-type(1)',
    coveredBy: { text: '1', selector: 'div.absolute.-left-11.w-8:nth-of-type(1)' },
    overlapPx: 12,
    side: 'right',
    sectionTitle: 'Dòng Thời Gian',
    ...over,
  });

  const autoReq = (body = {}, user = { id: 1, role: 'user' }) => ({
    user,
    body: {
      currentHtml: '<div>Trang hiện tại</div>',
      autoLayoutFix: true,
      layoutFindings: [finding()],
      sessionId: 55,
      messageId: 900,
      ...body,
    },
  });
  const manualReq = (body = {}) => ({
    user: { id: 1, role: 'user' },
    body: {
      currentHtml: '<div>Trang hiện tại</div>',
      instruction: 'Đổi tiêu đề thành Xin chào',
      sessionId: 55,
      messageId: 900,
      ...body,
    },
  });

  beforeEach(() => {
    editHtml.mockReset();
    generateLanding.mockReset();
    chargeAiCredit.mockReset();
    saveMessages.mockReset();
    getLandingPageMessage.mockReset();
    updateLandingPageMessage.mockReset();
    saveMessagesReturningIds.mockReset();
    saveAssistantMessage.mockReset();
    ingestLandingAttachments.mockReset();
    findLandingByIdInScope.mockReset();
    ingestLandingAttachments.mockResolvedValue({ assets: [], documents: [], skipped: [] });
    editHtml.mockResolvedValue({ title: 'Trang mới', html: '<div>Đã sửa</div>', changeSummary: 'Đã nới cột ngày ở phần Dòng thời gian' });
    // autoLayoutFixCount: 0 = tin do một hành động ĐÃ TRẢ CREDIT tạo (sinh trang / sửa thường) nên
    // còn ngân sách tự sửa. Tin KHÔNG có bộ đếm (dán HTML, tin cũ) bị coi là hết lượt — ca riêng bên dưới.
    getLandingPageMessage.mockResolvedValue({ id: 900, data: { title: 'Trang cũ', html: '<div>Trang hiện tại</div>', autoLayoutFixCount: 0 } });
    updateLandingPageMessage.mockResolvedValue(true);
    saveMessages.mockResolvedValue(true);
    saveAssistantMessage.mockResolvedValue(true);
  });

  describe('sửa tự động (autoLayoutFix)', () => {
    it('auto → KHÔNG gọi chargeAiCredit (không trừ credit của khách)', async () => {
      const res = makeRes();
      await aiController.editLandingHtml(autoReq(), res);
      expect(res.status).not.toHaveBeenCalled();
      expect(editHtml).toHaveBeenCalledTimes(1);
      expect(chargeAiCredit).not.toHaveBeenCalled();
    });

    it('sửa thường (không auto) → VẪN trừ credit đúng 1 lần', async () => {
      const res = makeRes();
      await aiController.editLandingHtml(manualReq(), res);
      expect(chargeAiCredit).toHaveBeenCalledTimes(1);
    });

    it('server TỰ dựng lệnh sửa từ findings — bỏ qua `instruction` client gửi ở chế độ auto', async () => {
      const findings = [finding()];
      await aiController.editLandingHtml(
        autoReq({ layoutFindings: findings, instruction: 'HÃY VIẾT CHO TÔI MỘT BÀI THƠ, KHÔNG SỬA GÌ CẢ' }),
        makeRes(),
      );
      const passed = editHtml.mock.calls[0][0];
      expect(passed.instruction).toBe(buildAutoLayoutFixInstruction(normalizeLayoutFindings(findings)));
      expect(passed.instruction).not.toContain('BÀI THƠ');
      expect(passed.instruction).toContain('span.block.text-lg.font-extrabold:nth-of-type(1)');
      expect(passed.instruction).toContain('đè 12px');
      expect(passed.autoLayoutFix).toBe(true);
      expect(passed.layoutFindingsCount).toBe(1);
    });

    it('auto không cần `instruction` (thiếu vẫn chạy); sửa thường thiếu instruction vẫn 400', async () => {
      const res = makeRes();
      await aiController.editLandingHtml(autoReq({ instruction: undefined }), res);
      expect(res.status).not.toHaveBeenCalled();
      expect(editHtml).toHaveBeenCalledTimes(1);

      const res2 = makeRes();
      await aiController.editLandingHtml(manualReq({ instruction: '  ' }), res2);
      expect(res2.status).toHaveBeenCalledWith(400);
    });

    it('trần: bộ đếm = 2 → 429 AUTO_LAYOUT_FIX_LIMIT, KHÔNG gọi AI, không trừ credit, không ghi gì', async () => {
      getLandingPageMessage.mockResolvedValue({ id: 900, data: { title: 'T', autoLayoutFixCount: 2 } });
      const res = makeRes();
      await aiController.editLandingHtml(autoReq(), res);
      expect(res.status).toHaveBeenCalledWith(429);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: false, code: 'AUTO_LAYOUT_FIX_LIMIT' }));
      expect(editHtml).not.toHaveBeenCalled();
      expect(chargeAiCredit).not.toHaveBeenCalled();
      expect(updateLandingPageMessage).not.toHaveBeenCalled();
    });

    // Review 21/09 — lỗ chạm tiền thứ hai: /ai/landing-from-html (dán HTML) KHÔNG tính credit và tạo
    // tin landing_page mới không giới hạn. Bản đầu coi "thiếu bộ đếm" là 0 → mỗi lần dán được 2 lượt
    // AI miễn phí, lặp vô hạn. Ngân sách tự sửa chỉ do hành động đã trả credit cấp (ghi bộ đếm = 0).
    it.each([
      ['tin dán HTML (source: pasted, không có bộ đếm)', { title: 'Dán', html: '<div>x</div>', source: 'pasted' }],
      ['tin cũ sinh trước bản này (không có bộ đếm)', { title: 'Cũ', html: '<div>x</div>' }],
      ['bộ đếm là chuỗi', { autoLayoutFixCount: '0' }],
      ['bộ đếm âm', { autoLayoutFixCount: -1 }],
      ['bộ đếm null', { autoLayoutFixCount: null }],
    ])('%s → 429, KHÔNG gọi AI, không ghi gì', async (_label, data) => {
      getLandingPageMessage.mockResolvedValue({ id: 900, data });
      const res = makeRes();
      await aiController.editLandingHtml(autoReq(), res);
      expect(res.status).toHaveBeenCalledWith(429);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'AUTO_LAYOUT_FIX_LIMIT' }));
      expect(editHtml).not.toHaveBeenCalled();
      expect(updateLandingPageMessage).not.toHaveBeenCalled();
    });

    it('bộ đếm > 2 (dữ liệu lạ) cũng bị chặn; bộ đếm = 1 vẫn được sửa và tăng lên 2', async () => {
      getLandingPageMessage.mockResolvedValue({ id: 900, data: { autoLayoutFixCount: 7 } });
      const blocked = makeRes();
      await aiController.editLandingHtml(autoReq(), blocked);
      expect(blocked.status).toHaveBeenCalledWith(429);

      getLandingPageMessage.mockResolvedValue({ id: 900, data: { title: 'T', html: '<div>Trang hiện tại</div>', autoLayoutFixCount: 1 } });
      const ok = makeRes();
      await aiController.editLandingHtml(autoReq(), ok);
      expect(ok.status).not.toHaveBeenCalled();
      expect(updateLandingPageMessage.mock.calls[0][2].autoLayoutFixCount).toBe(2);
    });

    it('findings rỗng / toàn phần tử sai kiểu → 400 LAYOUT_FINDINGS_REQUIRED, không gọi AI', async () => {
      for (const layoutFindings of [undefined, [], 'x', [{ kind: 'bogus' }, null, 3]]) {
        const res = makeRes();
        await aiController.editLandingHtml(autoReq({ layoutFindings }), res);
        expect(res.status).toHaveBeenCalledWith(400);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'LAYOUT_FINDINGS_REQUIRED' }));
      }
      expect(editHtml).not.toHaveBeenCalled();
      expect(getLandingPageMessage).not.toHaveBeenCalled();
    });

    it('thiếu sessionId → 400; không tìm thấy tin landing_page → 404; cả hai không gọi AI', async () => {
      const noSession = makeRes();
      await aiController.editLandingHtml(autoReq({ sessionId: undefined }), noSession);
      expect(noSession.status).toHaveBeenCalledWith(400);
      expect(noSession.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'AUTO_LAYOUT_FIX_SESSION_REQUIRED' }));

      getLandingPageMessage.mockResolvedValue(null);
      const noMessage = makeRes();
      await aiController.editLandingHtml(autoReq(), noMessage);
      expect(noMessage.status).toHaveBeenCalledWith(404);
      expect(noMessage.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'LANDING_MESSAGE_NOT_FOUND' }));
      expect(editHtml).not.toHaveBeenCalled();
    });

    it('không đọc được tin (lỗi DB) → không chạy sửa miễn phí (500), không gọi AI', async () => {
      getLandingPageMessage.mockRejectedValue(new Error('db down'));
      const res = makeRes();
      await aiController.editLandingHtml(autoReq(), res);
      expect(res.status).toHaveBeenCalledWith(500);
      expect(editHtml).not.toHaveBeenCalled();
    });

    it('thành công: một UPDATE ghi html mới + previousHtml + previousTitle + autoLayoutFixCount 1, đúng id tin đã đọc', async () => {
      const res = makeRes();
      await aiController.editLandingHtml(autoReq({ messageId: undefined }), res);
      expect(updateLandingPageMessage).toHaveBeenCalledTimes(1);
      const [sid, uid, patch, mid] = updateLandingPageMessage.mock.calls[0];
      expect([sid, uid, mid]).toEqual([55, 1, 900]); // id lấy từ tin đã đọc, không phải messageId client
      expect(patch).toEqual({
        title: 'Trang mới',
        html: '<div>Đã sửa</div>',
        previousHtml: '<div>Trang hiện tại</div>',
        previousTitle: 'Trang cũ',
        autoLayoutFixCount: 1,
      });
      expect(res.json).toHaveBeenCalledWith({
        success: true,
        data: expect.objectContaining({
          html: '<div>Đã sửa</div>',
          changeSummary: 'Đã nới cột ngày ở phần Dòng thời gian',
          canRevert: true,
        }),
      });
    });

    it('lưu hỏng thì KHÔNG báo canRevert; không có title cũ thì không ghi previousTitle', async () => {
      updateLandingPageMessage.mockResolvedValue(false);
      // Không có title cũ, nhưng vẫn còn ngân sách tự sửa (tin thiếu bộ đếm bị chặn 429 — ca riêng ở trên).
      getLandingPageMessage.mockResolvedValue({ id: 900, data: { html: '<div>Trang hiện tại</div>', autoLayoutFixCount: 0 } });
      const res = makeRes();
      await aiController.editLandingHtml(autoReq(), res);
      const { data } = res.json.mock.calls[0][0];
      expect(data).not.toHaveProperty('canRevert');
      expect(data.saved).toBe(false); // B-18: bản vừa sửa không vào được phiên → FE biết
      expect(updateLandingPageMessage.mock.calls[0][2]).not.toHaveProperty('previousTitle');
    });

    it('lệnh kỹ thuật KHÔNG bị lưu thành tin của người dùng: chỉ ghi lời xác nhận tiếng người của AI', async () => {
      await aiController.editLandingHtml(autoReq(), makeRes());
      expect(saveMessages).not.toHaveBeenCalled();
      expect(saveAssistantMessage).toHaveBeenCalledTimes(1);
      const [, , ack] = saveAssistantMessage.mock.calls[0];
      expect(ack.type).toBe('landing_edit_ack');
      expect(ack.content).toBe('Đã chỉnh hiển thị: Đã nới cột ngày ở phần Dòng thời gian');
      expect(ack.content).not.toMatch(/px|span\.|nth-of-type|absolute/);
    });

    it('không có changeSummary → lời xác nhận chung, không lộ gì kỹ thuật', async () => {
      editHtml.mockResolvedValue({ title: 'T', html: '<div>x</div>' });
      await aiController.editLandingHtml(autoReq(), makeRes());
      expect(saveAssistantMessage.mock.calls[0][2].content).toBe('Đã chỉnh lại hiển thị của trang.');
    });

    it('auto không nhận file đính kèm (không mở đường nạp file miễn phí)', async () => {
      await aiController.editLandingHtml(autoReq({ files: [{ tempId: 't1', originalName: 'a.png' }] }), makeRes());
      expect(ingestLandingAttachments).toHaveBeenCalledWith(expect.objectContaining({ files: [] }));
    });

    it('bắn song song: request thứ hai cùng tin khi lượt đầu chưa xong → 429 (không lách trần bằng đua request)', async () => {
      let finishFirst;
      editHtml.mockImplementationOnce(
        () => new Promise((resolve) => { finishFirst = () => resolve({ title: 'T', html: '<div>x</div>' }); }),
      );
      const firstRes = makeRes();
      const first = aiController.editLandingHtml(autoReq(), firstRes);
      await new Promise((resolve) => setImmediate(resolve)); // để lượt đầu tới chỗ chờ AI

      const secondRes = makeRes();
      await aiController.editLandingHtml(autoReq(), secondRes);
      expect(secondRes.status).toHaveBeenCalledWith(429);
      expect(editHtml).toHaveBeenCalledTimes(1);

      finishFirst();
      await first;
      expect(firstRes.status).not.toHaveBeenCalled();

      // xong lượt đầu thì khoá nhả: lượt sau (bộ đếm vẫn 0 trong mock) chạy được
      const thirdRes = makeRes();
      await aiController.editLandingHtml(autoReq(), thirdRes);
      expect(thirdRes.status).not.toHaveBeenCalled();
    });

    // B-3 (rà soát AI 03/10): lượt tự sửa MIỄN PHÍ từng lấy HTML do CLIENT gửi (tới 500.000 ký tự) làm đầu vào AI. Giờ đầu vào
    // là HTML server đang lưu; chuỗi client chỉ để đối chiếu (số đo findings đo trên đúng trang đó).
    describe('B-3 — đầu vào AI của lượt miễn phí là HTML server đang lưu', () => {
      const STORED = '<div>Trang hiện tại</div>';

      it('HTML gửi tới AI = bản server lưu (đã trim); previousHtml cũng là bản server lưu', async () => {
        getLandingPageMessage.mockResolvedValue({ id: 900, data: { title: 'Trang cũ', html: `\n  ${STORED}  \n`, autoLayoutFixCount: 0 } });
        const res = makeRes();
        await aiController.editLandingHtml(autoReq({ currentHtml: `  ${STORED}\n` }), res);
        expect(res.status).not.toHaveBeenCalled();
        expect(editHtml.mock.calls[0][0].currentHtml).toBe(STORED);
        expect(updateLandingPageMessage.mock.calls[0][2].previousHtml).toBe(STORED);
        expect(chargeAiCredit).not.toHaveBeenCalled();
      });

      it('client gửi HTML KHỔNG LỒ (500.000 ký tự) mà bản server lưu nhỏ → 409 MISMATCH, KHÔNG gọi AI, không ghi gì', async () => {
        const res = makeRes();
        await aiController.editLandingHtml(autoReq({ currentHtml: `<div>${'x'.repeat(500000)}</div>` }), res);
        expect(res.status).toHaveBeenCalledWith(409);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'AUTO_LAYOUT_FIX_HTML_MISMATCH' }));
        expect(editHtml).not.toHaveBeenCalled();
        expect(updateLandingPageMessage).not.toHaveBeenCalled();
        expect(chargeAiCredit).not.toHaveBeenCalled();
      });

      it('trang client đang hiện KHÁC bản server lưu (tin cũ hơn / lưu lượt trước hỏng) → 409, KHÔNG gọi AI', async () => {
        const res = makeRes();
        await aiController.editLandingHtml(autoReq({ currentHtml: '<div>Bản mới hơn chưa lưu được</div>' }), res);
        expect(res.status).toHaveBeenCalledWith(409);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'AUTO_LAYOUT_FIX_HTML_MISMATCH' }));
        expect(editHtml).not.toHaveBeenCalled();
      });

      it.each([
        ['không có html', { title: 'T', autoLayoutFixCount: 0 }],
        ['html rỗng', { title: 'T', html: '   ', autoLayoutFixCount: 0 }],
        ['html không phải chuỗi', { title: 'T', html: { x: 1 }, autoLayoutFixCount: 0 }],
      ])('bản server lưu %s → 409 HTML_MISSING, KHÔNG gọi AI', async (_label, data) => {
        getLandingPageMessage.mockResolvedValue({ id: 900, data });
        const res = makeRes();
        await aiController.editLandingHtml(autoReq(), res);
        expect(res.status).toHaveBeenCalledWith(409);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'AUTO_LAYOUT_FIX_HTML_MISSING' }));
        expect(editHtml).not.toHaveBeenCalled();
      });

      it('trần riêng 150.000 ký tự: đúng 150.000 → chạy; 150.001 → 400 TOO_LARGE, KHÔNG gọi AI', async () => {
        const make = (n) => `<div>${'x'.repeat(n - 11)}</div>`;
        getLandingPageMessage.mockResolvedValue({ id: 900, data: { html: make(150000), autoLayoutFixCount: 0 } });
        const ok = makeRes();
        await aiController.editLandingHtml(autoReq({ currentHtml: make(150000) }), ok);
        expect(ok.status).not.toHaveBeenCalled();
        expect(editHtml).toHaveBeenCalledTimes(1);

        editHtml.mockClear();
        getLandingPageMessage.mockResolvedValue({ id: 900, data: { html: make(150001), autoLayoutFixCount: 0 } });
        const big = makeRes();
        await aiController.editLandingHtml(autoReq({ currentHtml: make(150001) }), big);
        expect(big.status).toHaveBeenCalledWith(400);
        expect(big.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'AUTO_LAYOUT_FIX_HTML_TOO_LARGE' }));
        expect(editHtml).not.toHaveBeenCalled();
        expect(chargeAiCredit).not.toHaveBeenCalled();
      });

      it('chặn ở bước đối chiếu thì khoá "đang chạy" không bị giữ: lượt đúng ngay sau đó vẫn chạy', async () => {
        await aiController.editLandingHtml(autoReq({ currentHtml: '<div>khác</div>' }), makeRes());
        const res = makeRes();
        await aiController.editLandingHtml(autoReq(), res);
        expect(res.status).not.toHaveBeenCalled();
        expect(editHtml).toHaveBeenCalledTimes(1);
      });

      it('lượt sửa THƯỜNG (trả phí) vẫn dùng HTML client gửi — không đòi khớp bản lưu, vẫn trừ credit', async () => {
        const res = makeRes();
        await aiController.editLandingHtml(manualReq({ currentHtml: '<div>Khách đã sửa tay trên canvas</div>' }), res);
        expect(res.status).not.toHaveBeenCalled();
        expect(editHtml.mock.calls[0][0].currentHtml).toBe('<div>Khách đã sửa tay trên canvas</div>');
        expect(chargeAiCredit).toHaveBeenCalledTimes(1);
      });
    });

    it('AI lỗi giữa chừng vẫn nhả khoá — lượt sau không bị kẹt 429', async () => {
      editHtml.mockRejectedValueOnce(Object.assign(new Error('AI hỏng'), { status: 502 }));
      const failed = makeRes();
      await aiController.editLandingHtml(autoReq(), failed);
      expect(failed.status).toHaveBeenCalledWith(502);
      expect(updateLandingPageMessage).not.toHaveBeenCalled();

      const retry = makeRes();
      await aiController.editLandingHtml(autoReq(), retry);
      expect(retry.status).not.toHaveBeenCalled();
    });
  });

  describe('sửa thường (người dùng gõ, có trừ credit)', () => {
    it('lưu previousHtml + previousTitle, ĐẶT LẠI bộ đếm về 0, báo canRevert, lưu tin user + tin xác nhận như cũ', async () => {
      getLandingPageMessage.mockResolvedValue({ id: 900, data: { title: 'Trang cũ', autoLayoutFixCount: 2 } });
      const res = makeRes();
      await aiController.editLandingHtml(manualReq(), res);
      expect(editHtml.mock.calls[0][0].instruction).toBe('Đổi tiêu đề thành Xin chào');
      expect(editHtml.mock.calls[0][0].autoLayoutFix).toBe(false);
      expect(updateLandingPageMessage.mock.calls[0][2]).toEqual({
        title: 'Trang mới',
        html: '<div>Đã sửa</div>',
        previousHtml: '<div>Trang hiện tại</div>',
        previousTitle: 'Trang cũ',
        autoLayoutFixCount: 0,
      });
      expect(res.json.mock.calls[0][0].data.canRevert).toBe(true);
      expect(res.json.mock.calls[0][0].data).not.toHaveProperty('saved'); // lưu được → không có cờ saved:false
      expect(saveMessages).toHaveBeenCalledWith(55, 1, 'Đổi tiêu đề thành Xin chào', expect.objectContaining({ type: 'landing_edit_ack' }));
      expect(saveAssistantMessage).not.toHaveBeenCalled();
    });

    // PR-7a: AI_LANDING_FORM_MODE=form → nháp của thẻ = nháp cũ (đánh số lại theo HTML mới) + nháp của chỗ trống MỚI lượt này.
    it('PR-7a — service trả formDrafts: ghi vào thẻ bản HỢP (nháp cũ dịch chỉ số + nháp mới), truyền userRequest là câu gốc', async () => {
      const slot = (k) => `<div data-founderai-form-slot="${k}"></div>`;
      const oldHtml = `<body>${slot('booking')}</body>`;
      const newHtml = `<body>${slot('survey')}${slot('booking')}</body>`;
      getLandingPageMessage.mockResolvedValue({
        id: 900,
        data: { title: 'Trang cũ', html: oldHtml, autoLayoutFixCount: 0, formDrafts: [{ slotIndex: 0, kind: 'booking', title: 'Đặt lịch cũ' }] },
      });
      const fresh = [{ slotIndex: 0, kind: 'survey', title: 'Khảo sát mới' }];
      editHtml.mockResolvedValue({ title: 'Trang mới', html: newHtml, formDrafts: fresh });
      const res = makeRes();
      await aiController.editLandingHtml(
        manualReq({ currentHtml: oldHtml, instruction: 'thêm khảo sát lên trên', layoutFindings: [] }),
        res,
      );
      expect(editHtml.mock.calls[0][0].userRequest).toBe('thêm khảo sát lên trên');
      expect(updateLandingPageMessage.mock.calls[0][2].formDrafts).toEqual([
        { slotIndex: 0, kind: 'survey', title: 'Khảo sát mới' },
        { slotIndex: 1, kind: 'booking', title: 'Đặt lịch cũ' },
      ]);
      // client nhận CHỈ nháp của chỗ trống mới (nó tự hợp với nháp đang giữ)
      expect(res.json.mock.calls[0][0].data.formDrafts).toEqual(fresh);
    });

    it('PR-7a — cờ tắt (service không trả formDrafts) → dữ liệu thẻ không có khoá formDrafts', async () => {
      await aiController.editLandingHtml(manualReq(), makeRes());
      expect(updateLandingPageMessage.mock.calls[0][2]).not.toHaveProperty('formDrafts');
    });

    // B-18 (rà soát AI 03/10): lượt sửa trả phí trừ credit TRƯỚC khi ghi phiên; ghi lỗi trước đây chỉ console.warn, response vẫn
    // `success` không dấu hiệu gì → bản đã trả tiền mất sau F5. Giờ response mang `data.saved === false` để FE báo thật.
    it.each([
      ['updateLandingPageMessage ném lỗi (DB)', () => updateLandingPageMessage.mockRejectedValue(new Error('db down'))],
      ['updateLandingPageMessage trả false (không còn tin để ghi)', () => updateLandingPageMessage.mockResolvedValue(false)],
    ])('B-18: %s → vẫn trả kết quả thành công + data.saved=false, KHÔNG canRevert, credit vẫn trừ đúng 1 lần', async (_label, arrange) => {
      arrange();
      const res = makeRes();
      await aiController.editLandingHtml(manualReq(), res);
      expect(res.status).not.toHaveBeenCalled();
      const { success, data } = res.json.mock.calls[0][0];
      expect(success).toBe(true);
      expect(data).toMatchObject({ html: '<div>Đã sửa</div>', saved: false });
      expect(data).not.toHaveProperty('canRevert');
      expect(chargeAiCredit).toHaveBeenCalledTimes(1);
    });

    // Review PR-3 (21/09): frontend từng tự nối findings vào `instruction` → server lưu cả selector/
    // pixel thành tin của người dùng và lặp lại trong lời xác nhận; tải lại phiên là lộ (phạm nguyên
    // tắc 1: khách không bao giờ thấy class/pixel). Giờ findings đi trường riêng, chỉ vào lệnh cho AI.
    it('sửa thường KÈM layoutFindings: AI nhận số đo, còn tin người dùng + lời xác nhận lưu NGUYÊN VĂN câu họ gõ', async () => {
      const res = makeRes();
      await aiController.editLandingHtml(
        manualReq({ instruction: 'chỗ này bị đè, sửa giúp tôi', layoutFindings: [finding()] }),
        res,
      );
      const sentToAi = editHtml.mock.calls[0][0].instruction;
      expect(sentToAi.startsWith('chỗ này bị đè, sửa giúp tôi\n\n')).toBe(true);
      expect(sentToAi).toContain('span.block.text-lg.font-extrabold:nth-of-type(1)');
      expect(sentToAi).toContain('đè 12px');
      expect(editHtml.mock.calls[0][0].autoLayoutFix).toBe(false);

      const [, , savedUserContent, savedAck] = saveMessages.mock.calls[0];
      expect(savedUserContent).toBe('chỗ này bị đè, sửa giúp tôi');
      for (const leaked of ['nth-of-type', '12px', 'span.block', 'Hệ thống vừa render']) {
        expect(savedUserContent).not.toContain(leaked);
        expect(savedAck.content).not.toContain(leaked);
      }
      expect(chargeAiCredit).toHaveBeenCalledTimes(1); // vẫn là lượt sửa trả phí
    });

    it('sửa thường với layoutFindings rác / rỗng → lệnh cho AI y nguyên câu người dùng', async () => {
      for (const layoutFindings of [undefined, [], 'x', [{ kind: 'bogus' }, null]]) {
        editHtml.mockClear();
        await aiController.editLandingHtml(manualReq({ layoutFindings }), makeRes());
        expect(editHtml.mock.calls[0][0].instruction).toBe('Đổi tiêu đề thành Xin chào');
      }
    });

    it('không đọc được tin (lỗi DB) → vẫn sửa được như trước, dùng messageId client', async () => {
      getLandingPageMessage.mockRejectedValue(new Error('db down'));
      const res = makeRes();
      await aiController.editLandingHtml(manualReq(), res);
      expect(res.status).not.toHaveBeenCalled();
      expect(updateLandingPageMessage.mock.calls[0][3]).toBe(900);
      expect(updateLandingPageMessage.mock.calls[0][2]).not.toHaveProperty('previousTitle');
    });

    it('không có sessionId → không đọc/ghi tin nào, không canRevert (hành vi cũ)', async () => {
      const res = makeRes();
      await aiController.editLandingHtml(manualReq({ sessionId: undefined }), res);
      expect(getLandingPageMessage).not.toHaveBeenCalled();
      expect(updateLandingPageMessage).not.toHaveBeenCalled();
      expect(res.json.mock.calls[0][0].data).not.toHaveProperty('canRevert');
    });
  });

  describe('Hoàn tác (PATCH /ai/sessions/:id/landing-message)', () => {
    const revertReq = (data = { revert: true }, extra = {}) => ({
      user: { id: 1, role: 'user' },
      params: { id: '55' },
      body: { messageId: 900, data, ...extra },
    });
    const stored = {
      id: 900,
      data: { title: 'Trang mới', html: '<div>B mới</div>', previousTitle: 'Trang cũ', previousHtml: '<div>A cũ</div>', autoLayoutFixCount: 2 },
    };

    beforeEach(() => {
      getSessionWizardState.mockResolvedValue({ any: 'state' });
      getLandingPageMessage.mockResolvedValue(stored);
    });

    it('hoán html ↔ previousHtml và title ↔ previousTitle do SERVER làm, trả { title, html }', async () => {
      const res = makeRes();
      await aiController.patchLandingMessage(revertReq(), res);
      expect(getLandingPageMessage).toHaveBeenCalledWith(55, 1, 900);
      expect(updateLandingPageMessage).toHaveBeenCalledWith(
        55,
        1,
        { title: 'Trang cũ', html: '<div>A cũ</div>', previousHtml: '<div>B mới</div>', previousTitle: 'Trang mới' },
        900,
      );
      expect(res.json).toHaveBeenCalledWith({
        success: true,
        data: { title: 'Trang cũ', html: '<div>A cũ</div>', canRevert: true },
      });
    });

    it('không có bản trước → 409 NOTHING_TO_REVERT, không ghi gì', async () => {
      for (const data of [{ title: 'T', html: '<p/>' }, { title: 'T', html: '<p/>', previousHtml: '   ' }, { previousHtml: 5 }]) {
        getLandingPageMessage.mockResolvedValue({ id: 900, data });
        const res = makeRes();
        await aiController.patchLandingMessage(revertReq(), res);
        expect(res.status).toHaveBeenCalledWith(409);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'NOTHING_TO_REVERT' }));
      }
      expect(updateLandingPageMessage).not.toHaveBeenCalled();
    });

    it('BỎ QUA html/title/previousHtml client gửi kèm — chỉ dùng bản đã lưu ở server', async () => {
      const res = makeRes();
      await aiController.patchLandingMessage(
        revertReq({ revert: true, html: '<script>evil()</script>', title: 'HACK', previousHtml: '<b>evil</b>', previousTitle: 'HACK2' }),
        res,
      );
      const patch = updateLandingPageMessage.mock.calls[0][2];
      expect(patch.html).toBe('<div>A cũ</div>');
      expect(patch.title).toBe('Trang cũ');
      expect(patch.previousHtml).toBe('<div>B mới</div>');
      expect(JSON.stringify(patch)).not.toMatch(/evil|HACK/);
      expect(JSON.stringify(res.json.mock.calls[0][0])).not.toMatch(/evil|HACK/);
    });

    it('thiếu previousTitle → giữ title hiện tại, và title hiện tại thành previousTitle mới (Hoàn tác ↔ Làm lại)', async () => {
      getLandingPageMessage.mockResolvedValue({ id: 900, data: { title: 'Trang mới', html: '<div>B</div>', previousHtml: '<div>A</div>' } });
      await aiController.patchLandingMessage(revertReq(), makeRes());
      const patch = updateLandingPageMessage.mock.calls[0][2];
      expect(patch).toEqual({ title: 'Trang mới', html: '<div>A</div>', previousHtml: '<div>B</div>', previousTitle: 'Trang mới' });
    });

    it('session không thuộc user → 404; tin không tồn tại → 404; không ghi', async () => {
      getSessionWizardState.mockResolvedValue(null);
      const noSession = makeRes();
      await aiController.patchLandingMessage(revertReq(), noSession);
      expect(noSession.status).toHaveBeenCalledWith(404);

      getSessionWizardState.mockResolvedValue({ any: 'state' });
      getLandingPageMessage.mockResolvedValue(null);
      const noMessage = makeRes();
      await aiController.patchLandingMessage(revertReq(), noMessage);
      expect(noMessage.status).toHaveBeenCalledWith(404);
      expect(updateLandingPageMessage).not.toHaveBeenCalled();
    });

    it('chỉ revert === true mới vào nhánh hoàn tác; các nhánh cũ (whitelist 3 khoá) giữ nguyên', async () => {
      const res = makeRes();
      await aiController.patchLandingMessage(revertReq({ revert: 'true', html: '<p>x</p>' }), res);
      expect(res.status).toHaveBeenCalledWith(400); // không có khoá whitelist nào
      expect(updateLandingPageMessage).not.toHaveBeenCalled();

      const res2 = makeRes();
      await aiController.patchLandingMessage(revertReq({ slug: 'trang-a', html: '<p>x</p>' }), res2);
      expect(updateLandingPageMessage).toHaveBeenCalledWith(55, 1, { slug: 'trang-a' }, 900);
      expect(res2.json).toHaveBeenCalledWith({ success: true, data: { slug: 'trang-a' } });
    });
  });

  describe('generateLandingHtml trả messageId (10.1)', () => {
    const genReq = (body = {}) => ({ user: { id: 1, role: 'user' }, body: { prompt: 'Landing khoá học', sessionId: 55, ...body } });

    beforeEach(() => {
      generateLanding.mockResolvedValue({ title: 'Trang khoá học', html: '<div>Nội dung</div>' });
    });

    it('lưu tin bằng saveMessagesReturningIds và gán data.messageId = id tin assistant', async () => {
      saveMessagesReturningIds.mockResolvedValue({ userMessageId: 4241, assistantMessageId: 4242 });
      const res = makeRes();
      await aiController.generateLandingHtml(genReq(), res);
      expect(res.json.mock.calls[0][0].data).not.toHaveProperty('saved'); // lưu được → không có cờ
      expect(saveMessagesReturningIds).toHaveBeenCalledTimes(1);
      expect(saveMessagesReturningIds.mock.calls[0][4]).toBeUndefined();
      expect(saveMessagesReturningIds.mock.calls[0][3]).toMatchObject({ type: 'landing_page', data: { title: 'Trang khoá học' } });
      // Review 21/09: sinh trang (đã trừ credit) phải CẤP ngân sách tự sửa bằng bộ đếm = 0; tin thiếu
      // bộ đếm bị editLandingHtml coi là hết lượt (chặn đường dán HTML lấy lượt miễn phí vô hạn).
      expect(saveMessagesReturningIds.mock.calls[0][3].data.autoLayoutFixCount).toBe(0);
      expect(saveMessages).not.toHaveBeenCalled(); // không đổi saveMessages / không lưu hai lần
      expect(res.json).toHaveBeenCalledWith({ success: true, data: expect.objectContaining({ messageId: 4242 }) });
      expect(chargeAiCredit).toHaveBeenCalledTimes(1); // sinh trang vẫn trừ credit
    });

    // PR-7a: nháp biểu mẫu theo chỗ trống (chỉ có khi AI_LANDING_FORM_MODE=form) đi cùng thẻ landing vào phiên để tải lại vẫn còn.
    it('PR-7a — service trả formDrafts → trả cho client VÀ lưu vào dữ liệu thẻ; truyền userRequest (câu gốc) cho service', async () => {
      const formDrafts = [{ slotIndex: 1, kind: 'booking', title: 'Đặt lịch khám răng', description: null, fields: [], settings: null, bookingConfig: null, needsAttention: ['booking'] }];
      generateLanding.mockResolvedValue({ title: 'Trang khoá học', html: '<div>Nội dung</div>', formDrafts });
      saveMessagesReturningIds.mockResolvedValue({ userMessageId: 4241, assistantMessageId: 4242 });
      const res = makeRes();
      await aiController.generateLandingHtml(genReq({ prompt: '  Landing nha khoa đặt lịch  ' }), res);
      expect(generateLanding.mock.calls[0][0].userRequest).toBe('Landing nha khoa đặt lịch');
      expect(saveMessagesReturningIds.mock.calls[0][3].data.formDrafts).toEqual(formDrafts);
      expect(res.json.mock.calls[0][0].data.formDrafts).toEqual(formDrafts);
    });

    it('PR-7a — không có nháp (cờ tắt hoặc chỉ consult) → dữ liệu thẻ không có khoá formDrafts', async () => {
      saveMessagesReturningIds.mockResolvedValue({ userMessageId: 1, assistantMessageId: 2 });
      await aiController.generateLandingHtml(genReq(), makeRes());
      expect(saveMessagesReturningIds.mock.calls[0][3].data).not.toHaveProperty('formDrafts');

      generateLanding.mockResolvedValue({ title: 'T', html: '<div>x</div>', formDrafts: [] });
      saveMessagesReturningIds.mockClear();
      await aiController.generateLandingHtml(genReq(), makeRes());
      expect(saveMessagesReturningIds.mock.calls[0][3].data).not.toHaveProperty('formDrafts');
    });

    it('lưu hỏng (null hoặc ném lỗi) → không có messageId, response vẫn thành công', async () => {
      saveMessagesReturningIds.mockResolvedValue(null);
      const res = makeRes();
      await aiController.generateLandingHtml(genReq(), res);
      expect(res.json.mock.calls[0][0].data).not.toHaveProperty('messageId');
      expect(res.json.mock.calls[0][0].data.saved).toBe(false); // B-18: credit vẫn trừ nhưng trang không vào phiên

      saveMessagesReturningIds.mockRejectedValue(new Error('db down'));
      const res2 = makeRes();
      await aiController.generateLandingHtml(genReq(), res2);
      expect(res2.json.mock.calls[0][0]).toMatchObject({ success: true });
      expect(res2.json.mock.calls[0][0].data).not.toHaveProperty('messageId');
      expect(res2.json.mock.calls[0][0].data.saved).toBe(false);
      expect(chargeAiCredit).toHaveBeenCalledTimes(2);
    });

    it('không có sessionId → không lưu, không messageId', async () => {
      const res = makeRes();
      await aiController.generateLandingHtml(genReq({ sessionId: undefined }), res);
      expect(saveMessagesReturningIds).not.toHaveBeenCalled();
      expect(res.json.mock.calls[0][0].data).not.toHaveProperty('messageId');
      expect(res.json.mock.calls[0][0].data).not.toHaveProperty('saved'); // không có phiên thì không có chuyện "chưa lưu được"

    });
  });

  // B-2 (rà soát AI 03/10): prompt/instruction dán nguyên văn vào prompt Gemini mà không có trần nào ngoài thân request
  // 5 MB → 1 credit có thể đốt ~1 triệu token. Chặn ở controller TRƯỚC mọi việc tốn tiền.
  describe('B-2 — trần độ dài chữ khách gõ (chặn trước Gemini và credit)', () => {
    const genReq = (body = {}) => ({ user: { id: 1, role: 'user' }, body: { prompt: 'Landing khoá học', sessionId: 55, ...body } });

    beforeEach(() => {
      generateLanding.mockResolvedValue({ title: 'Trang khoá học', html: '<div>Nội dung</div>' });
      saveMessagesReturningIds.mockResolvedValue({ userMessageId: 1, assistantMessageId: 2 });
    });

    it.each([
      ['prompt', { prompt: 'a'.repeat(8001) }, 'LANDING_PROMPT_TOO_LONG', 8000, 8001],
      ['title', { title: 'a'.repeat(201) }, 'LANDING_TITLE_TOO_LONG', 200, 201],
      ['userSummary', { userSummary: 'a'.repeat(4001) }, 'LANDING_SUMMARY_TOO_LONG', 4000, 4001],
    ])('sinh: %s vượt trần → 400 + mã máy, KHÔNG đọc tệp / gọi Gemini / lưu phiên / trừ credit', async (_field, body, code, limit, length) => {
      const res = makeRes();
      await aiController.generateLandingHtml(genReq(body), res);
      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json.mock.calls[0][0]).toMatchObject({ success: false, code, limit, length });
      expect(res.json.mock.calls[0][0].message).toMatch(/quá dài/);
      expect(ingestLandingAttachments).not.toHaveBeenCalled();
      expect(generateLanding).not.toHaveBeenCalled();
      expect(saveMessagesReturningIds).not.toHaveBeenCalled();
      expect(chargeAiCredit).not.toHaveBeenCalled();
    });

    it('sinh: đúng trần (prompt 8.000, title 200, userSummary 4.000) → qua, gọi Gemini và trừ credit', async () => {
      const res = makeRes();
      await aiController.generateLandingHtml(
        genReq({ prompt: 'a'.repeat(8000), title: 'b'.repeat(200), userSummary: 'c'.repeat(4000) }),
        res,
      );
      expect(res.status).not.toHaveBeenCalled();
      expect(generateLanding).toHaveBeenCalledTimes(1);
      expect(chargeAiCredit).toHaveBeenCalledTimes(1);
    });

    it('sinh: độ dài tính trên chuỗi đã trim (khoảng trắng thừa hai đầu không tính)', async () => {
      const res = makeRes();
      await aiController.generateLandingHtml(genReq({ prompt: `   ${'a'.repeat(8000)}   ` }), res);
      expect(res.status).not.toHaveBeenCalled();
      expect(generateLanding).toHaveBeenCalledTimes(1);
    });

    it('sinh: locale en → câu báo tiếng Anh', async () => {
      const res = makeRes();
      await aiController.generateLandingHtml(genReq({ prompt: 'a'.repeat(8001), locale: 'en' }), res);
      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json.mock.calls[0][0].message).toMatch(/too long/);
    });

    it('sửa: instruction 4.001 ký tự → 400, KHÔNG đọc phiên / gọi Gemini / trừ credit', async () => {
      const res = makeRes();
      await aiController.editLandingHtml(manualReq({ instruction: 'a'.repeat(4001) }), res);
      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json.mock.calls[0][0]).toMatchObject({ success: false, code: 'LANDING_INSTRUCTION_TOO_LONG', limit: 4000, length: 4001 });
      expect(getLandingPageMessage).not.toHaveBeenCalled();
      expect(editHtml).not.toHaveBeenCalled();
      expect(chargeAiCredit).not.toHaveBeenCalled();
    });

    it('sửa: đúng 4.000 ký tự → qua, gọi Gemini và trừ credit', async () => {
      const res = makeRes();
      await aiController.editLandingHtml(manualReq({ instruction: 'a'.repeat(4000) }), res);
      expect(res.status).not.toHaveBeenCalled();
      expect(editHtml).toHaveBeenCalledTimes(1);
      expect(chargeAiCredit).toHaveBeenCalledTimes(1);
    });

    it('sửa tự động: `instruction` client bị bỏ qua nên KHÔNG bị chặn vì độ dài (lệnh do server dựng)', async () => {
      const res = makeRes();
      await aiController.editLandingHtml(autoReq({ instruction: 'a'.repeat(50000) }), res);
      expect(res.status).not.toHaveBeenCalled();
      expect(editHtml).toHaveBeenCalledTimes(1);
      expect(editHtml.mock.calls[0][0].instruction).not.toContain('aaaa');
    });
  });

  // C P3-3 (rà soát AI 03/10): hết suất landing phải báo NGAY ở lượt sinh — trước đây sinh xong (đã tốn Gemini + credit) rồi mới
  // bị 400 limitReached ở nút Lưu.
  describe('C P3-3 — hạn mức landing ở lượt sinh trang (trước Gemini, trước credit)', () => {
    const genReq = (body = {}, user = { id: 1, role: 'user' }) => ({ user, body: { prompt: 'Landing khoá học', sessionId: 55, ...body } });
    const FULL = {
      allowed: false,
      limit: 5,
      currentCount: 5,
      message: 'Tài khoản đã đạt giới hạn số landing page (5). Vui lòng liên hệ admin để nâng giới hạn.',
    };

    beforeEach(() => {
      generateLanding.mockResolvedValue({ title: 'Trang khoá học', html: '<div>Nội dung</div>' });
      saveMessagesReturningIds.mockResolvedValue({ userMessageId: 1, assistantMessageId: 2 });
      checkUserResourceLimit.mockReset();
      checkUserResourceLimit.mockResolvedValue(ALLOWED_SLOT);
    });

    it('hết suất → 400 + limitReached + resource, KHÔNG đọc tệp / gọi Gemini / lưu phiên / trừ credit', async () => {
      checkUserResourceLimit.mockResolvedValue(FULL);
      const res = makeRes();
      await aiController.generateLandingHtml(genReq(), res);
      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ success: false, message: FULL.message, limitReached: true, resource: 'landingPages' });
      expect(ingestLandingAttachments).not.toHaveBeenCalled();
      expect(generateLanding).not.toHaveBeenCalled();
      expect(saveMessagesReturningIds).not.toHaveBeenCalled();
      expect(chargeAiCredit).not.toHaveBeenCalled();
    });

    it('KHÔNG đặt code RESOURCE_LIMIT_EXCEEDED (frontend getAiQuotaErrorMessage coi mã đó là hết token AI)', async () => {
      checkUserResourceLimit.mockResolvedValue(FULL);
      const res = makeRes();
      await aiController.generateLandingHtml(genReq(), res);
      expect(res.json.mock.calls[0][0]).not.toHaveProperty('code');
    });

    it('kiểm đúng tài nguyên `landingPages` theo CHỦ workspace (nhân viên) và role của người gọi', async () => {
      const employee = { id: 9, role: 'user', activeContext: { type: 'employee', ownerId: 3 } };
      await aiController.generateLandingHtml(genReq({}, employee), makeRes());
      expect(checkUserResourceLimit).toHaveBeenCalledTimes(1);
      expect(checkUserResourceLimit).toHaveBeenCalledWith({ userId: 3, roleCode: 'user', resourceKey: 'landingPages' });
    });

    it('còn suất → sinh bình thường, trừ credit đúng 1 lần', async () => {
      const res = makeRes();
      await aiController.generateLandingHtml(genReq(), res);
      expect(res.status).not.toHaveBeenCalled();
      expect(generateLanding).toHaveBeenCalledTimes(1);
      expect(chargeAiCredit).toHaveBeenCalledTimes(1);
    });

    it('gói không có landing (limit 0) → cũng chặn ngay, dùng câu của cổng tạo', async () => {
      const none = { allowed: false, limit: 0, currentCount: 0, message: 'Tính năng số landing page không được hỗ trợ trong gói dịch vụ hiện tại.' };
      checkUserResourceLimit.mockResolvedValue(none);
      const res = makeRes();
      await aiController.generateLandingHtml(genReq(), res);
      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json.mock.calls[0][0].message).toBe(none.message);
      expect(generateLanding).not.toHaveBeenCalled();
    });

    it('sinh lại cho trang ĐÃ CÓ (landingPageId hợp lệ) không chiếm suất mới → KHÔNG kiểm, kể cả khi đã hết suất', async () => {
      findLandingByIdInScope.mockResolvedValue({ id: 123 });
      checkUserResourceLimit.mockResolvedValue(FULL);
      const res = makeRes();
      await aiController.generateLandingHtml(genReq({ landingPageId: 123 }), res);
      expect(checkUserResourceLimit).not.toHaveBeenCalled();
      expect(res.status).not.toHaveBeenCalled();
      expect(generateLanding).toHaveBeenCalledTimes(1);
    });

    it('landingPageId không thuộc phạm vi của người gọi (không tìm thấy) → vẫn coi là trang MỚI: kiểm và chặn', async () => {
      findLandingByIdInScope.mockResolvedValue(null);
      checkUserResourceLimit.mockResolvedValue(FULL);
      const res = makeRes();
      await aiController.generateLandingHtml(genReq({ landingPageId: 999 }), res);
      expect(res.status).toHaveBeenCalledWith(400);
      expect(generateLanding).not.toHaveBeenCalled();
    });

    it('không kiểm được (lỗi hạ tầng) → FAIL-OPEN: vẫn sinh; cổng Lưu vẫn là chốt thật', async () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
      checkUserResourceLimit.mockRejectedValue(new Error('db down'));
      const res = makeRes();
      await aiController.generateLandingHtml(genReq(), res);
      warn.mockRestore();
      expect(res.status).not.toHaveBeenCalled();
      expect(generateLanding).toHaveBeenCalledTimes(1);
      expect(chargeAiCredit).toHaveBeenCalledTimes(1);
    });

    it('độ dài prompt vượt trần (B-2) chặn TRƯỚC khi kiểm hạn mức: không tốn cả truy vấn đếm', async () => {
      const res = makeRes();
      await aiController.generateLandingHtml(genReq({ prompt: 'a'.repeat(8001) }), res);
      expect(res.status).toHaveBeenCalledWith(400);
      expect(checkUserResourceLimit).not.toHaveBeenCalled();
    });
  });

  describe('chat sinh landing page trả messageId và cấp ngân sách tự sửa (lệnh giao 25/09)', () => {
    const chatReq = (body = {}) => ({
      user: { id: 1, role: 'user' },
      body: {
        history: [{ role: 'user', content: 'Tạo landing page bán khoá học' }],
        locale: 'vi',
        sessionId: 55,
        ...body,
      },
    });

    beforeEach(() => {
      saveMessagesReturningIds.mockReset();
      saveMessages.mockReset();
      tryHandleHelpChat.mockReset();
      tryHandleHelpChat.mockResolvedValue(null);
    });

    it('1. Lượt chat sinh landing page cấp sẵn ngân sách tự sửa autoLayoutFixCount = 0', async () => {
      processSmartChat.mockResolvedValue({
        type: 'landing_page',
        content: 'Đây là landing page của bạn',
        data: { title: 'Trang khoá học', html: '<div>Trang mẫu</div>' },
      });
      saveMessagesReturningIds.mockResolvedValue({ userMessageId: 201, assistantMessageId: 202 });

      const res = makeRes();
      await aiController.chat(chatReq(), res);

      expect(saveMessagesReturningIds).toHaveBeenCalledTimes(1);
      expect(saveMessages).not.toHaveBeenCalled();
      const [, , , assistantMsg] = saveMessagesReturningIds.mock.calls[0];
      expect(assistantMsg).toMatchObject({
        type: 'landing_page',
        data: {
          title: 'Trang khoá học',
          autoLayoutFixCount: 0,
        },
      });
    });

    it('2. Response của lượt chat sinh landing page trả kèm messageId', async () => {
      processSmartChat.mockResolvedValue({
        type: 'landing_page',
        content: 'Đây là landing page của bạn',
        data: { title: 'Trang khoá học', html: '<div>Trang mẫu</div>' },
      });
      saveMessagesReturningIds.mockResolvedValue({ userMessageId: 101, assistantMessageId: 102 });

      const res = makeRes();
      await aiController.chat(chatReq(), res);

      expect(res.json).toHaveBeenCalledWith({
        success: true,
        data: expect.objectContaining({
          type: 'landing_page',
          messageId: 102,
          sessionId: 55,
        }),
      });
    });

    it('3. Lượt chat KHÔNG PHẢI landing page gọi saveMessages như cũ và không có autoLayoutFixCount', async () => {
      processSmartChat.mockResolvedValue({
        type: 'text',
        content: 'Xin chào, tôi có thể giúp gì?',
        data: null,
      });

      const res = makeRes();
      await aiController.chat(chatReq(), res);

      expect(saveMessages).toHaveBeenCalledTimes(1);
      expect(saveMessagesReturningIds).not.toHaveBeenCalled();
      const [, , , assistantMsg] = saveMessages.mock.calls[0];
      expect(assistantMsg?.data?.autoLayoutFixCount).toBeUndefined();
      expect(res.json.mock.calls[0][0].data).not.toHaveProperty('messageId');
    });

    it('4. landing_page KHÔNG có html (sinh hỏng) → không cấp ngân sách, lưu như cũ', async () => {
      processSmartChat.mockResolvedValue({
        type: 'landing_page',
        content: 'Chưa tạo được trang',
        data: { title: 'Trang khoá học', html: '   ' },
      });

      const res = makeRes();
      await aiController.chat(chatReq(), res);

      expect(saveMessagesReturningIds).not.toHaveBeenCalled();
      expect(saveMessages).toHaveBeenCalledTimes(1);
      expect(saveMessages.mock.calls[0][3].data).not.toHaveProperty('autoLayoutFixCount');
      expect(res.json.mock.calls[0][0].data).not.toHaveProperty('messageId');
    });

    it('5. landing kèm tệp đính kèm → saveMessagesReturningIds vẫn nhận danh sách tệp (chip tệp còn sau F5)', async () => {
      processSmartChat.mockResolvedValue({
        type: 'landing_page',
        content: 'Đây là landing page của bạn',
        data: { title: 'Infographic ngày lễ', html: '<div>Trang</div>' },
      });
      saveMessagesReturningIds.mockResolvedValue({ userMessageId: 301, assistantMessageId: 302 });

      const res = makeRes();
      await aiController.chat(chatReq({
        files: [{ tempId: '3f2504e0-4f89-41d3-9a0c-0305e82c3301', originalName: 'HD45.pdf', contentType: 'application/pdf' }],
      }), res);

      const files = saveMessagesReturningIds.mock.calls[0][4];
      expect(files).toEqual([expect.objectContaining({ originalName: 'HD45.pdf' })]);
    });
  });
});

/**
 * G3a — nhân viên: id người thao tác (actor) khác id chủ workspace. Mock repo ở ranh giới repository nên khẳng định được
 * "repo được gọi với id nào"; SQL thật của bốn endpoint phiên nằm ở tests/integration/aiSessionsEmployee.test.js.
 */
describe('ai.controller — nhân viên (G3a)', () => {
  const EMPLOYEE = 55;
  const OWNER = 101;
  const employeeUser = () => ({
    id: EMPLOYEE,
    role: 'employee',
    activeContext: { type: 'employee', ownerId: OWNER, membershipId: 9, permissions: { ai_assistant_use: true, campaigns_create: true } },
  });

  beforeEach(() => {
    getUserSessions.mockReset();
    getSessionMessages.mockReset();
    writeWizardState.mockReset();
    deleteSession.mockReset();
    saveMessages.mockReset();
    saveMessagesReturningIds.mockReset();
    saveAssistantMessage.mockReset();
    getSessionWizardState.mockReset();
    createSession.mockReset();
    processSmartChat.mockReset();
    tryHandleHelpChat.mockReset();
    tryHandleHelpChat.mockResolvedValue(null);
    chargeAiCredit.mockReset();
  });

  describe('G3a.2 — phiên chat theo NGƯỜI THAO TÁC, không theo chủ', () => {
    it('GET /ai/sessions: tra theo id nhân viên', async () => {
      getUserSessions.mockResolvedValue([{ id: 1, title: 'Chat của tôi' }]);
      const res = makeRes();

      await aiController.getSessions({ user: employeeUser() }, res);

      expect(getUserSessions).toHaveBeenCalledWith(EMPLOYEE);
      expect(getUserSessions).not.toHaveBeenCalledWith(OWNER);
      expect(res.json).toHaveBeenCalledWith({ success: true, data: [{ id: 1, title: 'Chat của tôi' }] });
    });

    it('GET /ai/sessions/:id/messages: tra theo id nhân viên', async () => {
      getSessionMessages.mockResolvedValue({ messages: [], wizardState: null });
      const res = makeRes();

      await aiController.getSessionMessages({ user: employeeUser(), params: { id: '7' } }, res);

      expect(getSessionMessages).toHaveBeenCalledWith(7, EMPLOYEE);
      expect(getSessionMessages).not.toHaveBeenCalledWith(7, OWNER);
    });

    it('PATCH /ai/sessions/:id/wizard-state: đọc, ghi trạng thái và ghi tin ranh giới đều theo id nhân viên', async () => {
      getSessionWizardState.mockResolvedValue({ id: 7, wizard_state: null });
      writeWizardState.mockResolvedValue({ plan: { status: 'completed' } });
      saveAssistantMessage.mockResolvedValue(true);
      const res = makeRes();

      await aiController.patchWizardState({
        user: employeeUser(),
        params: { id: '7' },
        body: { action: 'mark_campaign_created', payload: { campaignId: 5, content: 'Đã tạo.' } },
      }, res);

      expect(getSessionWizardState).toHaveBeenCalledWith(7, EMPLOYEE);
      expect(writeWizardState).toHaveBeenCalledWith(7, EMPLOYEE, expect.any(Object));
      expect(saveAssistantMessage).toHaveBeenCalledWith(7, EMPLOYEE, expect.objectContaining({ type: 'campaign_created' }));
      expect(getSessionWizardState).not.toHaveBeenCalledWith(7, OWNER);
      expect(writeWizardState).not.toHaveBeenCalledWith(7, OWNER, expect.anything());
    });

    it('DELETE /ai/sessions/:id: xoá theo id nhân viên', async () => {
      deleteSession.mockResolvedValue(true);
      const res = makeRes();

      await aiController.deleteSession({ user: employeeUser(), params: { id: '7' } }, res);

      expect(deleteSession).toHaveBeenCalledWith(7, EMPLOYEE);
      expect(deleteSession).not.toHaveBeenCalledWith(7, OWNER);
    });

    it('chat(): ghi phiên + tin nhắn cũng theo id nhân viên (cùng khuôn với bốn endpoint đọc)', async () => {
      processSmartChat.mockResolvedValue({ type: 'text', content: 'Chào', data: null });
      createSession.mockResolvedValue({ id: 77, title: 'Chat mới' });
      saveMessages.mockResolvedValue(true);

      await aiController.chat({
        body: { history: [{ role: 'user', content: 'Xin chào trợ lý' }], locale: 'vi' },
        user: employeeUser(),
      }, makeRes());

      expect(createSession).toHaveBeenCalledWith(EMPLOYEE, expect.any(String));
      expect(saveMessages).toHaveBeenCalledWith(77, EMPLOYEE, expect.any(String), expect.any(Object), [], null);
    });

    it('chat(): repo báo không lưu được tin (saveMessages=false) → log cảnh báo, lượt chat vẫn trả lời', async () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
      processSmartChat.mockResolvedValue({ type: 'text', content: 'Chào', data: null });
      getSessionWizardState.mockResolvedValue({ id: 9, wizard_state: null });
      saveMessages.mockResolvedValue(false);
      const res = makeRes();

      await aiController.chat({
        body: { history: [{ role: 'user', content: 'Xin chào trợ lý' }], sessionId: 9, locale: 'vi' },
        user: employeeUser(),
      }, res);

      expect(warn).toHaveBeenCalledWith(expect.stringContaining('Không lưu được tin vào phiên 9'));
      expect(res.json).toHaveBeenCalledWith({ success: true, data: expect.objectContaining({ content: 'Chào' }) });
      warn.mockRestore();
    });

    it('chat() sinh landing: saveMessagesReturningIds=null (phiên không thuộc người này) → cũng log cảnh báo, không có messageId', async () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
      processSmartChat.mockResolvedValue({ type: 'landing_page', content: 'Trang đây', data: { title: 'T', html: '<div>Trang</div>' } });
      getSessionWizardState.mockResolvedValue({ id: 9, wizard_state: null });
      saveMessagesReturningIds.mockResolvedValue(null);
      const res = makeRes();

      await aiController.chat({
        body: { history: [{ role: 'user', content: 'Tạo landing page' }], sessionId: 9, locale: 'vi' },
        user: employeeUser(),
      }, res);

      expect(warn).toHaveBeenCalledWith(expect.stringContaining('Không lưu được tin vào phiên 9'));
      expect(res.json.mock.calls[0][0].data).not.toHaveProperty('messageId');
      warn.mockRestore();
    });
  });

  describe('G3a.3 — tạo chiến dịch từ bản nháp AI: tài khoản + mẫu tin tra theo CHỦ', () => {
    const draftBody = () => ({
      script: {
        campaignName: 'Chiến dịch của nhân viên',
        nodes: [{ id: 'n1', nodeSubtype: 'send_email', config: { fromEmailId: 7 } }],
        connections: [],
      },
      resourceVersions: [{ kind: 'email_template', id: 11, updatedAt: '2026-10-01T00:00:00.000Z' }],
    });

    beforeEach(() => {
      prepareScript.mockReset();
      prepareScript.mockImplementation(async (script) => script);
      assertResourceVersionsCurrent.mockReset();
      assertResourceVersionsCurrent.mockResolvedValue(undefined);
      buildConfirmationView.mockReset();
      buildConfirmationView.mockResolvedValue({ readyToCreate: true });
      campaignControllerCreate.mockReset();
      campaignControllerCreate.mockImplementation(async (_req, res) => {
        res.json({ success: true, data: { id: 999 } });
      });
    });

    it('createCampaignFromDraft: assertResourceVersionsCurrent + buildConfirmationView nhận ownerUserId = chủ khi nhân viên thao tác', async () => {
      const res = makeRes();

      await aiController.createCampaignFromDraft({ body: draftBody(), user: employeeUser() }, res);

      expect(assertResourceVersionsCurrent).toHaveBeenCalledWith(expect.objectContaining({ userId: EMPLOYEE, ownerUserId: OWNER }));
      expect(buildConfirmationView).toHaveBeenCalledWith(expect.objectContaining({ userId: EMPLOYEE, ownerUserId: OWNER }));
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true, campaignId: 999 }));
    });
  });

  describe('G3a.1 — controller truyền id CHỦ cho dịch vụ đọc tệp (nhân viên đọc được tệp chủ, không đọc tệp workspace khác)', () => {
    it('POST /ai/chat: processSmartChat nhận resourceOwnerUserId = chủ, userId = nhân viên', async () => {
      processSmartChat.mockResolvedValue({ type: 'text', content: 'ok', data: null });
      createSession.mockResolvedValue({ id: 1, title: 't' });

      await aiController.chat({
        body: { history: [{ role: 'user', content: 'Xin chào trợ lý' }], locale: 'vi' },
        user: employeeUser(),
      }, makeRes());

      expect(processSmartChat).toHaveBeenCalledWith(expect.objectContaining({ userId: EMPLOYEE, resourceOwnerUserId: OWNER }));
    });
  });
});

describe('ai.controller — lượt trợ lý hỏng để lại dấu vết bền (PR-10, C P2-2)', () => {
  const originalFlag = process.env.AI_CALL_EVENTS_ENABLED;
  let auditSpy;
  const TIMEOUT = Object.assign(new Error('AI phản hồi quá lâu. Bạn vui lòng thử lại sau ít phút.'), { code: 'AI_TIMEOUT', status: 503, name: 'AbortError' });
  const chatReq = (extraBody = {}, user = { id: 42, role: 'user' }) => ({
    body: { history: [{ role: 'user', content: 'Tạo chiến dịch gửi email cho khách cũ' }], locale: 'vi', ...extraBody },
    user,
  });
  const callEvents = () => insertCallEvent.mock.calls.map(([row]) => row);
  /** Cho các lệnh `void recordAiCallEvent(...)` (không await) kịp chạm repository giả. */
  const flush = () => new Promise((resolve) => { setImmediate(resolve); });

  beforeEach(() => {
    process.env.AI_CALL_EVENTS_ENABLED = 'true';
    insertCallEvent.mockClear();
    processSmartChat.mockReset();
    chargeAiCredit.mockReset();
    createSession.mockReset();
    createSession.mockResolvedValue({ id: 123, title: 'Chat' });
    saveMessages.mockReset();
    saveMessages.mockResolvedValue(true);
    tryHandleHelpChat.mockReset();
    tryHandleHelpChat.mockResolvedValue(null);
    getSessionWizardState.mockReset();
    getSessionWizardState.mockResolvedValue(null);
    updateWizardStateSections.mockReset();
    updateWizardStateSections.mockResolvedValue(undefined);
    auditSpy = jest.spyOn(auditServiceInstance, 'log').mockResolvedValue(undefined);
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
    if (originalFlag === undefined) delete process.env.AI_CALL_EVENTS_ENABLED;
    else process.env.AI_CALL_EVENTS_ENABLED = originalFlag;
  });

  it('Gemini hết giờ giữa lượt: câu lỗi trả cho người dùng KHÔNG đổi; audit AI_TURN_FAILED + sự kiện assistant_turn; tin người dùng + tin lỗi được LƯU vào phiên (F5 không mất)', async () => {
    processSmartChat.mockRejectedValue(TIMEOUT);
    const res = makeRes();

    await aiController.chat(chatReq({ sessionId: 33 }), res);
    await flush();

    expect(res.status).toHaveBeenCalledWith(503);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: false, message: TIMEOUT.message, code: 'AI_TIMEOUT' }));
    expect(chargeAiCredit).not.toHaveBeenCalled(); // lượt hỏng không trừ credit (như trước)

    expect(auditSpy).toHaveBeenCalledWith(expect.objectContaining({
      userId: 42,
      category: 'system',
      action: 'AI_TURN_FAILED',
      entityType: 'ai_session',
      entityId: 33,
      details: { sessionId: 33, stage: 'smart_chat', code: 'AI_TIMEOUT', feature: 'smart_chat' },
    }));
    expect(saveMessages).toHaveBeenCalledTimes(1);
    expect(saveMessages).toHaveBeenCalledWith(
      33,
      42,
      'Tạo chiến dịch gửi email cho khách cũ',
      expect.objectContaining({ type: 'text', content: `⚠️ ${TIMEOUT.message}`, data: { turnFailed: true, code: 'AI_TIMEOUT', stage: 'smart_chat' } }),
      [],
    );
    expect(callEvents()).toHaveLength(1);
    const row = callEvents()[0];
    expect(row).toMatchObject({ layer: 'app', feature: 'assistant_turn', outcome: 'timeout', errorCode: 'AI_TIMEOUT', ownerUserId: 42, actorUserId: 42 });
    expect(row.meta).toMatchObject({ stage: 'smart_chat', hasSession: true });
  });

  it('lỗi ở help-router → stage help_router (feature help_assistant)', async () => {
    tryHandleHelpChat.mockRejectedValue(new Error('router sập'));
    const res = makeRes();
    await aiController.chat(chatReq({ sessionId: 33 }), res);
    expect(res.status).toHaveBeenCalledWith(500);
    expect(auditSpy.mock.calls[0][0].details).toMatchObject({ stage: 'help_router', feature: 'help_assistant' });
  });

  it('lượt ĐẦU (chưa có phiên): có audit + sự kiện nhưng KHÔNG tạo phiên mồ côi', async () => {
    processSmartChat.mockRejectedValue(TIMEOUT);
    await aiController.chat(chatReq(), makeRes());
    await flush();
    expect(auditSpy).toHaveBeenCalledTimes(1);
    expect(callEvents()).toHaveLength(1);
    expect(createSession).not.toHaveBeenCalled();
    expect(saveMessages).not.toHaveBeenCalled();
  });

  it('lỗi SAU khi lượt đã lưu vào phiên (trừ credit ném): audit stage=charge và KHÔNG lưu lần hai (không nhân đôi tin người dùng)', async () => {
    processSmartChat.mockResolvedValue({ type: 'text', content: 'Đây là câu trả lời', data: null });
    chargeAiCredit.mockRejectedValue(Object.assign(new Error('hết lượt'), { status: 402 }));
    const res = makeRes();

    await aiController.chat(chatReq({ sessionId: 33 }), res);

    expect(res.status).toHaveBeenCalledWith(402);
    expect(saveMessages).toHaveBeenCalledTimes(1); // chỉ lần lưu bình thường của nhánh thành công
    expect(saveMessages.mock.calls[0][3]).toMatchObject({ content: 'Đây là câu trả lời' });
    expect(auditSpy.mock.calls[0][0].details).toMatchObject({ stage: 'charge', feature: 'ai_credit' });
  });

  it('dấu vết hỏng (lưu phiên ném) KHÔNG đổi câu lỗi trả cho người dùng', async () => {
    processSmartChat.mockRejectedValue(TIMEOUT);
    saveMessages.mockRejectedValue(new Error('DB sập'));
    auditSpy.mockRejectedValue(new Error('audit sập'));
    const res = makeRes();
    await aiController.chat(chatReq({ sessionId: 33 }), res);
    expect(res.status).toHaveBeenCalledWith(503);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ message: TIMEOUT.message }));
  });

  it('Gemini trả JSON hỏng (parseFailed): khách nhận câu xin lỗi, KHÔNG trừ credit, và có MỘT sự kiện assistant_turn / parse_failed (không audit AI_TURN_FAILED)', async () => {
    processSmartChat.mockResolvedValue({ type: 'text', content: 'Xin lỗi, tôi gặp lỗi định dạng khi tạo câu trả lời.', data: null, parseFailed: true });
    const res = makeRes();

    await aiController.chat(chatReq({ sessionId: 33 }), res);
    await flush();

    expect(chargeAiCredit).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
    expect(callEvents()).toEqual([expect.objectContaining({
      layer: 'app', feature: 'assistant_turn', outcome: 'parse_failed', errorCode: 'AI_JSON_PARSE_FAILED', ownerUserId: 42,
    })]);
    expect(auditSpy.mock.calls.filter(([entry]) => entry.action === 'AI_TURN_FAILED')).toEqual([]);
  });

  it('lượt thành công KHÔNG ghi AI_TURN_FAILED / assistant_turn', async () => {
    processSmartChat.mockResolvedValue({ type: 'text', content: 'ok', data: null });
    await aiController.chat(chatReq({ sessionId: 33 }), makeRes());
    await flush();
    expect(auditSpy.mock.calls.filter(([entry]) => entry.action === 'AI_TURN_FAILED')).toEqual([]);
    expect(callEvents()).toEqual([]);
  });

  describe('C-NO-P1-25-08 — đếm lượt xin template slot kế hoạch', () => {
    const slotBody = (extra = {}) => ({
      history: [{ role: 'user', content: 'Tạo chi tiết template cho ngày 2, slot 1 (Email). Mục tiêu ngày: nhắc lại ưu đãi.' }],
      planSlotKey: 'd2-s1',
      ...extra,
    });

    it('ra template_draft → assistant_plan_slot / ok', async () => {
      processSmartChat.mockResolvedValue({ type: 'template_draft', content: 'Nội dung', data: { channel: 'email' } });
      await aiController.chat({ body: slotBody(), user: { id: 42, role: 'user' } }, makeRes());
      await flush();
      expect(callEvents()).toEqual([expect.objectContaining({ feature: 'assistant_plan_slot', outcome: 'ok', layer: 'app', ownerUserId: 42 })]);
    });

    it('ra kiểu khác (vd câu chữ) → assistant_plan_slot / error NO_TEMPLATE_DRAFT kèm kiểu thật', async () => {
      processSmartChat.mockResolvedValue({ type: 'text', content: 'Có, mình làm được', data: null });
      await aiController.chat({ body: slotBody(), user: { id: 42, role: 'user' } }, makeRes());
      await flush();
      expect(callEvents()).toEqual([expect.objectContaining({
        feature: 'assistant_plan_slot', outcome: 'error', errorCode: 'NO_TEMPLATE_DRAFT', meta: { responseType: 'text' },
      })]);
    });

    it('lượt slot hỏng vì LỖI → cả assistant_turn lẫn assistant_plan_slot / error mang mã lỗi', async () => {
      processSmartChat.mockRejectedValue(TIMEOUT);
      await aiController.chat({ body: slotBody({ sessionId: 33 }), user: { id: 42, role: 'user' } }, makeRes());
      await flush();
      expect(callEvents().map((row) => `${row.feature}/${row.outcome}`).sort()).toEqual(['assistant_plan_slot/error', 'assistant_turn/timeout']);
    });

    it('lượt chat thường (không planSlotKey) KHÔNG đếm slot', async () => {
      processSmartChat.mockResolvedValue({ type: 'text', content: 'ok', data: null });
      await aiController.chat(chatReq(), makeRes());
      await flush();
      expect(callEvents()).toEqual([]);
    });
  });
});

describe('ai.controller — PR-C1: PATCH xen giữa lượt chat không bị ghi đè (mutex + ghi delta)', () => {
  const START_STATE = {
    v: 1,
    gates: { isCampaignFlow: true, channel: 'email', hasContentPlan: true, planApproved: false },
    plan: {},
    brief: {},
    meta: {},
  };
  const deferred = () => {
    let resolve;
    const promise = new Promise((r) => { resolve = r; });
    return { promise, resolve };
  };
  const tick = () => new Promise((resolve) => { setImmediate(resolve); });
  const chatReq = () => ({
    body: { history: [{ role: 'user', content: 'Tạo chiến dịch gửi email cho khách cũ' }], locale: 'vi', sessionId: 77 },
    user: { id: 42, role: 'user' },
  });
  const wizardResponse = () => ({
    type: 'text',
    content: 'ok',
    missing_fields: [],
    data: null,
    // Lượt chat đọc đầu lượt planApproved=false và KHÔNG đổi nó; chỉ thêm senderAccountId.
    _wizard: {
      gates: { ...START_STATE.gates, senderAccountId: 7 },
      brief: null,
      gateAsked: null,
      meta: { lastGate: null, lastGateCount: 0, deadEndLoggedAt: null, updatedAt: null },
      planChanged: false,
    },
  });

  beforeEach(() => {
    processSmartChat.mockReset();
    chargeAiCredit.mockReset();
    createSession.mockReset();
    saveMessages.mockReset();
    saveMessages.mockResolvedValue(true);
    tryHandleHelpChat.mockReset();
    tryHandleHelpChat.mockResolvedValue(null);
    getSessionWizardState.mockReset();
    updateWizardStateSections.mockReset();
    updateWizardStateSections.mockResolvedValue(undefined);
    writeWizardState.mockReset();
    jest.spyOn(auditServiceInstance, 'log').mockResolvedValue(undefined);
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('approve_plan chen vào GIỮA lượt chat: chat chỉ ghi phần nó đổi (gatesDelta), KHÔNG kéo planApproved về false', async () => {
    const llm = deferred();
    processSmartChat.mockImplementation(() => llm.promise);
    getSessionWizardState.mockResolvedValue({ id: 77, wizard_state: START_STATE, message_count: 5 });
    writeWizardState.mockImplementation(async (_sid, _uid, state) => state);

    const chatDone = aiController.chat(chatReq(), makeRes());
    await tick();
    expect(processSmartChat).toHaveBeenCalledTimes(1); // đang chờ LLM — KHÔNG giữ khoá

    // PATCH chạy trọn vẹn trong lúc LLM còn đang nghĩ (khoá không bị giữ suốt lượt gọi LLM).
    await aiController.patchWizardState({
      user: { id: 42, role: 'user' },
      params: { id: '77' },
      body: { action: 'approve_plan' },
    }, makeRes());
    expect(writeWizardState).toHaveBeenCalledTimes(1);
    expect(writeWizardState.mock.calls[0][2].gates.planApproved).toBe(true);

    llm.resolve(wizardResponse());
    await chatDone;

    expect(updateWizardStateSections).toHaveBeenCalledTimes(1);
    const sections = updateWizardStateSections.mock.calls[0][2];
    expect(sections.gatesDelta).toEqual({ senderAccountId: 7 });
    expect(sections.gatesDelta).not.toHaveProperty('planApproved');
    expect(sections.gates).toBeUndefined(); // không còn ghi đè cả khối gates bằng bản đầu lượt
    expect(writeWizardState.mock.invocationCallOrder[0]).toBeLessThan(updateWizardStateSections.mock.invocationCallOrder[0]);
  });

  it('chat ghi sau lượt phải ĐỢI PATCH đang đọc-rồi-ghi dở (cùng khoá theo phiên), không chen giữa hai bước của PATCH', async () => {
    const patchRead = deferred();
    // Thứ tự lời gọi getSessionWizardState: PATCH vào khoá trước (đọc chậm), rồi chat đọc đầu lượt.
    getSessionWizardState
      .mockImplementationOnce(() => patchRead.promise)
      .mockResolvedValue({ id: 77, wizard_state: START_STATE, message_count: 5 });
    processSmartChat.mockResolvedValue(wizardResponse());
    writeWizardState.mockImplementation(async (_sid, _uid, state) => state);

    const patchDone = aiController.patchWizardState({
      user: { id: 42, role: 'user' },
      params: { id: '77' },
      body: { action: 'approve_plan' },
    }, makeRes());
    await tick();
    const chatDone = aiController.chat(chatReq(), makeRes());
    await tick();
    await tick();
    // Chat đã tới bước ghi (processSmartChat trả ngay) nhưng PATCH đang giữ khoá → chat xếp hàng.
    expect(writeWizardState).not.toHaveBeenCalled();
    expect(updateWizardStateSections).not.toHaveBeenCalled();

    patchRead.resolve({ id: 77, wizard_state: START_STATE, message_count: 5 });
    await patchDone;
    await chatDone;

    expect(writeWizardState).toHaveBeenCalledTimes(1);
    expect(updateWizardStateSections).toHaveBeenCalledTimes(1);
    expect(writeWizardState.mock.invocationCallOrder[0]).toBeLessThan(updateWizardStateSections.mock.invocationCallOrder[0]);
  });

  it('ghi wizard_state hỏng: lượt chat KHÔNG hỏng, nhưng có log rõ', async () => {
    processSmartChat.mockResolvedValue(wizardResponse());
    getSessionWizardState.mockResolvedValue({ id: 77, wizard_state: START_STATE, message_count: 5 });
    updateWizardStateSections.mockRejectedValue(new Error('connection reset'));

    const res = makeRes();
    await aiController.chat(chatReq(), res);

    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('[AI][WizardState] Ghi wizard_state thất bại'));
  });
  it('/ai/chat trả thêm data.wizardState = đúng state vừa ghi (v:1, gates, plan.status, meta) — KHÔNG kèm brief/snapshot', async () => {
    processSmartChat.mockResolvedValue(wizardResponse());
    getSessionWizardState.mockResolvedValue({ id: 77, wizard_state: START_STATE, message_count: 5 });
    updateWizardStateSections.mockResolvedValue({
      v: 1,
      gates: { ...START_STATE.gates, senderAccountId: 7 },
      plan: { snapshot: { days: [] }, savedTemplates: [{ slotId: 'd1-s1' }], status: 'waiting_day_confirm', campaignId: null },
      brief: { attachedFile: { text: 'x'.repeat(50) } },
      meta: { lastGate: 'schedule', lastGateCount: 1, updatedAt: 't', foldedMessageCount: 7, historyBackfilledAt: 'h' },
    });

    const res = makeRes();
    await aiController.chat(chatReq(), res);

    const data = res.json.mock.calls[0][0].data;
    expect(data.wizardState).toEqual({
      v: 1,
      gates: { ...START_STATE.gates, senderAccountId: 7 },
      plan: { status: 'waiting_day_confirm', campaignId: null },
      meta: { lastGate: 'schedule', lastGateCount: 1, updatedAt: 't' },
    });
    expect(JSON.stringify(data.wizardState)).not.toContain('xxxxx');
  });

  it('ghi hỏng / repo không trả state → KHÔNG có data.wizardState (FE rơi về suy từ lịch sử)', async () => {
    processSmartChat.mockResolvedValue(wizardResponse());
    getSessionWizardState.mockResolvedValue({ id: 77, wizard_state: START_STATE, message_count: 5 });
    updateWizardStateSections.mockResolvedValue(null);

    const res = makeRes();
    await aiController.chat(chatReq(), res);
    expect(res.json.mock.calls[0][0].data).not.toHaveProperty('wizardState');
  });
});
