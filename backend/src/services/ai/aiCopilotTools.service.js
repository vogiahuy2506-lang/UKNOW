import db from '../../config/database.js';
import aiCampaignDraftRepository from '../../repositories/ai/aiCampaignDraft.repository.js';
import businessProfileService from './businessProfile.service.js';
import { resolveActorZaloAccessibleIds } from '../campaign/campaignZaloAccess.service.js';
import { isChannelBlockedByPlan } from '../campaign/campaignChannelFlags.util.js';
import campaignQuickSendService from '../campaign/campaignQuickSend.service.js';
import campaignSmartFeaturesService from '../campaign/campaignSmartFeatures.service.js';
import campaignEventTriggerService from '../campaign/campaignEventTrigger.service.js';
import { auditLandingPageCro } from '../../utils/landingPageEnhancements.util.js';
import { generateMultiPageSiteWithAiDirector } from '../landing/aiLandingDirector.service.js';
import landingPageAdminService from '../landingPage/landingPageAdmin.service.js';
import landingPageSubpageService from '../landingPage/landingPageSubpage.service.js';
import landingPageRepository from '../../repositories/landingPage.repository.js';

/**
 * Bộ công cụ (Native Function Calling) cho Founder AI Copilot.
 *
 * Nguyên tắc:
 * - Tác vụ ĐỌC (snapshot, customers, performance, inbox): tự chạy ngầm, trả số liệu thật của workspace.
 * - Tác vụ TẠO NHÁP / LƯU NỘI DUNG (save_message_template, draft_campaign_scenario, patch_campaign_scenario_step):
 *   tự tạo & trả về Action Card để báo kết quả ngay trong khung chat.
 * - KHÔNG BAO GIỜ tự bắn tin nhắn thật ra ngoài cho khách hàng từ tool — mọi kịch bản gửi tin thật
 *   đều đi qua thẻ xác nhận 1 chạm của người dùng.
 * - Luôn tôn trọng `ownerUserId` (ngữ cảnh workspace) và `permissions` (nhân viên vs chủ shop).
 */

export const TOOL_LABELS_VI = {
  get_workspace_snapshot: 'Đang kiểm tra kênh gửi & tình hình hoạt động…',
  query_customers: 'Đang tra danh sách khách hàng…',
  get_campaign_performance: 'Đang xem kết quả các chuỗi gửi tin gần đây…',
  get_inbox_summary: 'Đang kiểm tra hộp thư khách hàng…',
  save_message_template: 'Đang lưu mẫu tin vào Thư viện nội dung…',
  draft_campaign_scenario: 'Đang dựng kịch bản gửi tin hoàn chỉnh…',
  patch_campaign_scenario_step: 'Đang chỉnh sửa bước trong kịch bản…',
  remember_shop_preference: 'Đang ghi nhớ thói quen & giọng văn…',
  create_lead_form: 'Đang tạo biểu mẫu nhận thông tin khách…',
  add_or_tag_customer: 'Đang lưu thông tin khách hàng vào danh bạ…',
  toggle_campaign_status: 'Đang cập nhật trạng thái chuỗi gửi tin…',
  draft_inbox_replies: 'Đang đọc các tin nhắn khách chưa phản hồi…',
  update_business_profile: 'Đang lưu Hồ sơ doanh nghiệp…',
  start_landing_page_generation: 'Đang thiết kế website đa trang bằng Landing Studio AI…',
  send_test_message: 'Đang gửi thử tin nhắn về máy của bạn…',
  get_daily_business_briefing: 'Đang tổng hợp báo cáo kinh doanh hôm nay…',
  manage_campaign_smart_action: 'Đang thực hiện thao tác thông minh cho chiến dịch…',
  audit_or_duplicate_landing_page: 'Đang phân tích & xử lý trang bán hàng…',
};

export const COPILOT_TOOL_DECLARATIONS = [
  {
    name: 'get_workspace_snapshot',
    description:
      'Lấy bức tranh tổng quan tức thời của doanh nghiệp: các tài khoản Zalo/Email đang kết nối, tổng số khách hàng, danh sách biểu mẫu, trang bán hàng (landing page) và số chuỗi tin nhắn gần đây. Luôn gọi hàm này TRƯỚC khi dựng kịch bản gửi tin hoặc khi người dùng hỏi tình hình hôm nay.',
    parameters: {
      type: 'OBJECT',
      properties: {},
    },
  },
  {
    name: 'query_customers',
    description:
      'Tra cứu nhanh số lượng khách hàng trong doanh nghiệp, có thể lọc theo từ khoá (tên, nguồn) hoặc lấy danh sách khách mới nhất để tư vấn chọn nhóm người nhận phù hợp.',
    parameters: {
      type: 'OBJECT',
      properties: {
        search: {
          type: 'STRING',
          description: 'Từ khoá lọc theo tên, email hoặc nguồn (tuỳ chọn).',
        },
        limit: {
          type: 'INTEGER',
          description: 'Số khách mẫu muốn xem (tối đa 10, mặc định 5).',
        },
      },
    },
  },
  {
    name: 'get_campaign_performance',
    description:
      'Xem kết quả các chuỗi gửi tin / chiến dịch gần đây hoặc phân tích chi tiết một chiến dịch cụ thể theo ID (tên, kênh gửi, trạng thái, số tin thành công/lỗi, top lý do lỗi, khung giờ gửi).',
    parameters: {
      type: 'OBJECT',
      properties: {
        campaignId: {
          type: 'INTEGER',
          description: 'ID chiến dịch cụ thể cần phân tích sâu (tuỳ chọn). Nếu có sẽ trả về thêm chi tiết top lý do lỗi và khung giờ gửi.',
        },
        limit: {
          type: 'INTEGER',
          description: 'Số chiến dịch gần nhất muốn xem khi không truyền campaignId (mặc định 5, tối đa 10).',
        },
      },
    },
  },
  {
    name: 'get_inbox_summary',
    description:
      'Xem tóm tắt tình hình hộp thư khách hàng: số cuộc hội thoại đang mở, số liên hệ khách để lại chưa xử lý gần đây.',
    parameters: {
      type: 'OBJECT',
      properties: {},
    },
  },
  {
    name: 'save_message_template',
    description:
      'Lưu trực tiếp một mẫu tin nhắn Zalo hoặc Email vào Thư viện nội dung để dùng ngay. Chỉ gọi khi người dùng yêu cầu lưu mẫu tin hoặc tạo mẫu tin vào thư viện.',
    parameters: {
      type: 'OBJECT',
      properties: {
        channel: {
          type: 'STRING',
          description: 'Kênh của mẫu tin: "zalo" hoặc "email".',
        },
        name: {
          type: 'STRING',
          description: 'Tên ngắn gọn, dễ nhớ của mẫu tin (tiếng Việt).',
        },
        subject: {
          type: 'STRING',
          description: 'Tiêu đề Email (bắt buộc nếu channel là "email", bỏ trống nếu là "zalo").',
        },
        body: {
          type: 'STRING',
          description: 'Nội dung tin nhắn hoàn chỉnh, tự nhiên, đúng giọng văn thương hiệu.',
        },
      },
      required: ['channel', 'name', 'body'],
    },
  },
  {
    name: 'draft_campaign_scenario',
    description:
      'Dựng NGAY một kịch bản gửi tin hoàn chỉnh (One-shot Draft) hiển thị gọn gàng trong khung chat kèm bảng chỉnh sửa trực quan (Canvas). Tự động điền kênh gửi, tài khoản đang kết nối, đối tượng nhận và lịch gửi hợp lý thay vì hỏi người dùng từng bước.',
    parameters: {
      type: 'OBJECT',
      properties: {
        campaignName: {
          type: 'STRING',
          description: 'Tên dễ hiểu của chuỗi tin nhắn (vd: "Chăm sóc khách sau mua 3 ngày").',
        },
        channel: {
          type: 'STRING',
          description: 'Kênh gửi: "zalo" (Zalo cá nhân), "zalo_group" (Nhóm Zalo), hoặc "email".',
        },
        audienceSource: {
          type: 'STRING',
          description: 'Nguồn người nhận: "customers" (khách hàng đã lưu), "form" (người điền biểu mẫu), "zalo_friends" (bạn bè Zalo), hoặc "manual" (tự chọn sau).',
        },
        audienceLabel: {
          type: 'STRING',
          description: 'Mô tả ngắn dễ hiểu về nhóm người nhận (vd: "Khách hàng đã lưu", "Người đăng ký biểu mẫu").',
        },
        formId: {
          type: 'INTEGER',
          description: 'ID biểu mẫu nếu audienceSource là "form" và đã có biểu mẫu phù hợp.',
        },
        scheduleMode: {
          type: 'STRING',
          description: '"once" (gửi 1 lần) hoặc "drip" (chuỗi nhiều ngày).',
        },
        steps: {
          type: 'ARRAY',
          description: 'Danh sách các bước tin nhắn trong kịch bản (từ 1 đến 7 bước).',
          items: {
            type: 'OBJECT',
            properties: {
              dayOffset: {
                type: 'INTEGER',
                description: 'Ngày gửi tính từ ngày bắt đầu (1 = ngày đầu tiên, 2 = ngày hôm sau, 3 = ngày thứ 3...).',
              },
              timeOfDay: {
                type: 'STRING',
                description: 'Giờ gửi đề xuất dạng HH:mm (vd: "09:00", "14:30", "19:30").',
              },
              title: {
                type: 'STRING',
                description: 'Nhãn ngắn của bước (vd: "Lời cảm ơn sau mua", "Gợi ý cách dùng + ưu đãi").',
              },
              subject: {
                type: 'STRING',
                description: 'Tiêu đề email (chỉ cần khi channel là "email").',
              },
              body: {
                type: 'STRING',
                description: 'Nội dung tin nhắn hoàn chỉnh gửi tới khách hàng.',
              },
            },
            required: ['dayOffset', 'body'],
          },
        },
      },
      required: ['campaignName', 'channel', 'steps'],
    },
  },
  {
    name: 'patch_campaign_scenario_step',
    description:
      'Chỉnh sửa cục bộ 1 bước hoặc thông tin chung của kịch bản đang mở mà KHÔNG phải viết lại toàn bộ các bước khác. Dùng khi người dùng bảo "đổi tin ngày 2 ngắn hơn", "thêm mã giảm 10% vào bước 1", "đổi giờ gửi sang 20:00"...',
    parameters: {
      type: 'OBJECT',
      properties: {
        stepIndex: {
          type: 'INTEGER',
          description: 'Số thứ tự bước cần sửa tính từ 1 (1 = bước đầu tiên, 2 = bước thứ hai...). Bỏ qua nếu chỉ đổi tên/kênh/đối tượng.',
        },
        title: { type: 'STRING', description: 'Nhãn mới của bước (tuỳ chọn).' },
        subject: { type: 'STRING', description: 'Tiêu đề email mới (tuỳ chọn).' },
        body: { type: 'STRING', description: 'Nội dung tin nhắn mới của bước (tuỳ chọn).' },
        dayOffset: { type: 'INTEGER', description: 'Ngày gửi mới (tuỳ chọn).' },
        timeOfDay: { type: 'STRING', description: 'Giờ gửi mới dạng HH:mm (tuỳ chọn).' },
        campaignName: { type: 'STRING', description: 'Tên kịch bản mới (tuỳ chọn).' },
        channel: { type: 'STRING', description: 'Kênh gửi mới nếu người dùng muốn đổi ("zalo" | "email" | "zalo_group").' },
      },
    },
  },
  {
    name: 'remember_shop_preference',
    description:
      'Ghi nhớ lâu dài một thói quen, giọng văn, cách xưng hô hoặc quy tắc riêng mà người dùng vừa dặn (vd: "từ sau xưng là bên em", "không dùng emoji", "luôn gửi tin lúc 9h sáng").',
    parameters: {
      type: 'OBJECT',
      properties: {
        category: {
          type: 'STRING',
          description: 'Nhóm ghi nhớ: "tone" (giọng văn/xưng hô), "schedule" (giờ gửi), "channel" (kênh ưu tiên), hoặc "general" (chung).',
        },
        fact: {
          type: 'STRING',
          description: 'Câu ghi nhớ ngắn gọn, rõ ràng (tối đa 160 ký tự).',
        },
      },
      required: ['fact'],
    },
  },
  {
    name: 'create_lead_form',
    description:
      'Tạo ngay một biểu mẫu đăng ký / nhận tư vấn / đặt lịch mới và trả về đường dẫn chia sẻ cho khách điền ngay trong chat.',
    parameters: {
      type: 'OBJECT',
      properties: {
        title: { type: 'STRING', description: 'Tiêu đề biểu mẫu (vd: "Đăng ký nhận tư vấn liệu trình Spa").' },
        description: { type: 'STRING', description: 'Mô tả ngắn hiển thị dưới tiêu đề biểu mẫu.' },
        fields: {
          type: 'ARRAY',
          description: 'Danh sách các trường thông tin khách cần điền.',
          items: {
            type: 'OBJECT',
            properties: {
              label: { type: 'STRING', description: 'Tên trường tiếng Việt (vd: "Họ và tên", "Số điện thoại", "Dịch vụ quan tâm").' },
              type: { type: 'STRING', description: 'Loại ô nhập: "text", "phone", "email", "textarea", hoặc "select".' },
              required: { type: 'BOOLEAN', description: 'Có bắt buộc điền hay không.' },
              options: {
                type: 'ARRAY',
                items: { type: 'STRING' },
                description: 'Danh sách lựa chọn nếu type là "select".',
              },
            },
            required: ['label'],
          },
        },
      },
      required: ['title'],
    },
  },
  {
    name: 'add_or_tag_customer',
    description:
      'Thêm nhanh một khách hàng mới vào danh bạ khách hàng (có thể kèm số điện thoại, email và ghi chú/nhóm).',
    parameters: {
      type: 'OBJECT',
      properties: {
        fullName: { type: 'STRING', description: 'Họ tên khách hàng.' },
        phone: { type: 'STRING', description: 'Số điện thoại khách hàng (tuỳ chọn).' },
        email: { type: 'STRING', description: 'Email khách hàng (tuỳ chọn).' },
        notes: { type: 'STRING', description: 'Ghi chú về khách hàng hoặc nhóm quan tâm (tuỳ chọn).' },
        tagName: { type: 'STRING', description: 'Tên thẻ/nhóm cần gắn cho khách hàng (vd: "VIP", "Quan tâm", "Đã mua").' },
      },
      required: ['fullName'],
    },
  },
  {
    name: 'toggle_campaign_status',
    description:
      'Bật lại ("active") hoặc tạm dừng ("paused") một chuỗi gửi tin / chiến dịch đang có theo tên hoặc ID.',
    parameters: {
      type: 'OBJECT',
      properties: {
        campaignId: { type: 'INTEGER', description: 'ID chiến dịch (nếu biết).' },
        campaignName: { type: 'STRING', description: 'Tên hoặc một phần tên chiến dịch cần bật/tạm dừng.' },
        action: { type: 'STRING', description: '"pause" (tạm dừng) hoặc "resume" (bật lại).' },
      },
      required: ['action'],
    },
  },
  {
    name: 'draft_inbox_replies',
    description:
      'Đọc các liên hệ khách để lại chưa xử lý và các cuộc hội thoại gần đây để tóm tắt và soạn sẵn câu trả lời gợi ý.',
    parameters: {
      type: 'OBJECT',
      properties: {
        limit: { type: 'INTEGER', description: 'Số liên hệ gần nhất muốn xem (mặc định 5, tối đa 10).' },
      },
    },
  },
  {
    name: 'update_business_profile',
    description:
      'Lưu hoặc cập nhật Hồ sơ doanh nghiệp (tên thương hiệu, ngành hàng, tệp khách hàng, giọng văn, mô tả sản phẩm/dịch vụ) khi người dùng giới thiệu về doanh nghiệp trong chat.',
    parameters: {
      type: 'OBJECT',
      properties: {
        companyName: { type: 'STRING', description: 'Tên doanh nghiệp / thương hiệu.' },
        industry: { type: 'STRING', description: 'Ngành hàng kinh doanh (vd: Spa, Thời trang, F&B, Khoá học, Tư vấn).' },
        targetAudience: { type: 'STRING', description: 'Tệp khách hàng chính (vd: nhân viên văn phòng, chủ doanh nghiệp).' },
        tone: { type: 'STRING', description: 'Giọng văn mong muốn (vd: thân thiện, chuyên nghiệp, gần gũi).' },
        extraContext: { type: 'STRING', description: 'Mô tả ngắn về sản phẩm/dịch vụ chính, ưu điểm nổi bật, địa chỉ hoặc ưu đãi.' },
      },
    },
  },
  {
    name: 'start_landing_page_generation',
    description:
      'Trực tiếp thiết kế & lưu trọn bộ Website / Landing Page đa trang bằng công cụ Landing Studio V2 (tự chọn phong cách đúng ngành, tạo ảnh thật bằng AI, dựng đủ các trang con phù hợp yêu cầu kèm biểu mẫu thu khách). Mở được ngay trong Landing Studio để chỉnh sửa hoặc xuất bản 1 chạm. Gọi hàm này ngay khi người dùng nhờ làm landing page / website / trang bán hàng / trang giới thiệu.',
    parameters: {
      type: 'OBJECT',
      properties: {
        title: { type: 'STRING', description: 'Tiêu đề ngắn gọn của trang cần tạo.' },
        prompt: { type: 'STRING', description: 'Mô tả đầy đủ yêu cầu của khách hàng về sản phẩm/dịch vụ, thương hiệu, ưu đãi, các mục hoặc trang con cần có.' },
        industry: {
          type: 'STRING',
          description: 'Tùy chọn mã ngành nếu rõ (spa_wellness, fnb_restaurant, education_course, ecommerce_retail, saas_b2b, real_estate_interior, healthcare_clinic, event_workshop). Bỏ trống để AI tự nhận diện.',
        },
        publish: {
          type: 'BOOLEAN',
          description: 'Đặt true chỉ khi người dùng yêu cầu rõ "xuất bản luôn / công khai luôn"; mặc định false (lưu sẵn nháp để xem trước và xuất bản 1 chạm).',
        },
      },
      required: ['title', 'prompt'],
    },
  },
  {
    name: 'send_test_message',
    description:
      'Gửi thử 1 tin nhắn Zalo hoặc Email về chính số điện thoại / email của chủ tài khoản để kiểm tra hiển thị thực tế trước khi gửi cho khách hàng.',
    parameters: {
      type: 'OBJECT',
      properties: {
        channel: { type: 'STRING', description: '"zalo" hoặc "email".' },
        recipient: { type: 'STRING', description: 'Số điện thoại Zalo hoặc địa chỉ Email nhận tin thử.' },
        message: { type: 'STRING', description: 'Nội dung tin nhắn cần gửi thử.' },
        subject: { type: 'STRING', description: 'Tiêu đề email (chỉ cần khi channel là "email").' },
      },
      required: ['channel', 'recipient', 'message'],
    },
  },
  {
    name: 'get_daily_business_briefing',
    description:
      'Tổng hợp nhanh báo cáo kinh doanh trong 1 lượt: khách mới hôm nay & 7 ngày, liên hệ hộp thư chưa xử lý, số chiến dịch đang chạy/lỗi, số trang bán hàng đang xuất bản. Gọi ngay khi người dùng hỏi "hôm nay tình hình thế nào", "báo cáo buổi sáng", "tổng kết công việc".',
    parameters: {
      type: 'OBJECT',
      properties: {},
    },
  },
  {
    name: 'manage_campaign_smart_action',
    description:
      'Thực hiện hành động thông minh cho một chiến dịch đã có: gửi lại cho nhóm lỗi ("retry_failed"), chuyển gửi Email dự phòng ("fallback_email"), tạo bản nháp nhắc nhẹ người chưa trả lời ("retarget_non_responders"), bật tự dừng khi khách trả lời ("enable_stop_on_reply"), hoặc gắn sự kiện tự chạy ("add_event_trigger").',
    parameters: {
      type: 'OBJECT',
      properties: {
        action: {
          type: 'STRING',
          description: '"retry_failed" | "fallback_email" | "retarget_non_responders" | "enable_stop_on_reply" | "add_event_trigger"',
        },
        campaignId: { type: 'INTEGER', description: 'ID chiến dịch (nếu biết).' },
        campaignName: { type: 'STRING', description: 'Tên chiến dịch để tìm nếu chưa biết ID.' },
        triggerType: { type: 'STRING', description: 'Loại sự kiện khi action là add_event_trigger: "form_submitted" | "tag_added" | "customer_inactivity".' },
        triggerValue: { type: 'STRING', description: 'Tên thẻ hoặc số ngày cho sự kiện tự động.' },
      },
      required: ['action'],
    },
  },
  {
    name: 'audit_or_duplicate_landing_page',
    description:
      'Chấm điểm tối ưu chuyển đổi (CRO Audit) cho một trang bán hàng đang có hoặc nhân bản trang đó thành bản sao mới ngay trong khung chat.',
    parameters: {
      type: 'OBJECT',
      properties: {
        action: { type: 'STRING', description: '"audit" (chấm điểm tối ưu) hoặc "duplicate" (nhân bản trang).' },
        landingPageId: { type: 'INTEGER', description: 'ID trang bán hàng (tuỳ chọn).' },
        titleQuery: { type: 'STRING', description: 'Tên hoặc slug trang bán hàng cần tìm (tuỳ chọn).' },
      },
      required: ['action'],
    },
  },
];

function hasPermission(ctx, perm) {
  if (!ctx?.isEmployee) return true;
  return ctx.permissions?.[perm] === true;
}

function normalizeScenarioChannel(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'email' || s === 'mail') return 'email';
  if (s === 'zalo_group' || s.includes('nhóm') || s.includes('group')) return 'zalo_group';
  return 'zalo';
}

function buildScenarioScript({
  campaignName,
  channel,
  senderAccountId,
  audienceSource,
  formId,
  steps,
}) {
  const isEmail = channel === 'email';
  const isZaloGroup = channel === 'zalo_group';
  const nodes = [];
  const connections = [];

  // 1. Nguồn người nhận
  const sourceNodeId = 'node_audience_1';
  if (audienceSource === 'form' && formId) {
    nodes.push({
      id: sourceNodeId,
      nodeType: 'data',
      nodeSubtype: 'read_form_submissions',
      nodeName: 'Người điền biểu mẫu',
      positionX: 120,
      positionY: 160,
      config: { formId: Number(formId) },
    });
  } else if (audienceSource === 'zalo_friends' && !isEmail) {
    nodes.push({
      id: sourceNodeId,
      nodeType: 'data',
      nodeSubtype: 'get_all_friends',
      nodeName: 'Bạn bè Zalo',
      positionX: 120,
      positionY: 160,
      config: senderAccountId ? { zaloAccountId: Number(senderAccountId) } : {},
    });
  } else {
    nodes.push({
      id: sourceNodeId,
      nodeType: 'data',
      nodeSubtype: 'interested_customers',
      nodeName: 'Khách hàng đã lưu',
      positionX: 120,
      positionY: 160,
      config: {},
    });
  }

  // 2. Bước gửi tin (tương thích 100% với aiCampaignDraftService.autoCreate*Templates)
  let prevId = sourceNodeId;
  steps.forEach((step, idx) => {
    if (idx > 0) {
      const prevDay = Number(steps[idx - 1]?.dayOffset) || 1;
      const curDay = Number(step.dayOffset) || prevDay + 1;
      const delayDays = Math.max(1, curDay - prevDay);
      const delayNodeId = `node_delay_${idx}`;
      nodes.push({
        id: delayNodeId,
        nodeType: 'logic',
        nodeSubtype: 'delay',
        nodeName: `Chờ ${delayDays} ngày`,
        positionX: 120 + idx * 280 - 120,
        positionY: 160,
        config: { delayValue: delayDays, delayUnit: 'days' },
      });
      connections.push({ source: prevId, target: delayNodeId });
      prevId = delayNodeId;
    }

    const sendNodeId = `node_send_${idx + 1}`;
    if (isEmail) {
      nodes.push({
        id: sendNodeId,
        nodeType: 'action',
        nodeSubtype: 'send_email',
        nodeName: step.title || `Email bước ${idx + 1}`,
        positionX: 120 + (idx + 1) * 280,
        positionY: 160,
        config: {
          ...(senderAccountId ? { fromEmailId: Number(senderAccountId) } : {}),
          recipientSource: 'node',
          recipientNodeId: sourceNodeId,
          emailSubject: step.subject || step.title || campaignName,
          emailBody: step.body,
        },
      });
    } else if (isZaloGroup) {
      nodes.push({
        id: sendNodeId,
        nodeType: 'action',
        nodeSubtype: 'send_zalo_group',
        nodeName: step.title || `Tin nhóm bước ${idx + 1}`,
        positionX: 120 + (idx + 1) * 280,
        positionY: 160,
        config: {
          ...(senderAccountId ? { zaloAccountId: Number(senderAccountId) } : {}),
          zaloMessage: step.body,
          zaloSteps: [{ body: step.body, delayValue: 0, delayUnit: 'minutes' }],
        },
      });
    } else {
      nodes.push({
        id: sendNodeId,
        nodeType: 'action',
        nodeSubtype: 'send_zalo_personal',
        nodeName: step.title || `Tin Zalo bước ${idx + 1}`,
        positionX: 120 + (idx + 1) * 280,
        positionY: 160,
        config: {
          ...(senderAccountId ? { zaloAccountId: Number(senderAccountId) } : {}),
          zaloRecipientSource: 'node',
          zaloRecipientNodeId: sourceNodeId,
          zaloMessage: step.body,
          zaloSteps: [{ body: step.body, delayValue: 0, delayUnit: 'minutes' }],
        },
      });
    }
    connections.push({ source: prevId, target: sendNodeId });
    prevId = sendNodeId;
  });

  return {
    campaignName,
    campaignType: isEmail ? 'email' : (isZaloGroup ? 'zalo_group' : 'zalo'),
    description: `Kịch bản ${steps.length} bước dựng bởi Trợ lý Founder AI`,
    nodes,
    connections,
  };
}

/**
 * Thực thi một tool mà Gemini yêu cầu, trả `{ result, actionCard? }`.
 *
 * @param {string} name
 * @param {object} args
 * @param {object} ctx — { ownerUserId, actorUserId, isEmployee, permissions, sessionId, latestScenario }
 */
export async function executeCopilotTool(name, args = {}, ctx = {}) {
  const ownerUserId = Number(ctx.ownerUserId);
  if (!Number.isInteger(ownerUserId) || ownerUserId <= 0) {
    return { result: { error: 'Thiếu ngữ cảnh tài khoản.' } };
  }

  switch (name) {
    case 'get_workspace_snapshot': {
      const accessibleZaloIds = ctx.isEmployee
        ? await resolveActorZaloAccessibleIds({ ownerUserId, actorUserId: ctx.actorUserId }).catch(() => [])
        : null;

      const [zaloRes, emailRes, custRes, formRes, lpRes, campRes] = await Promise.all([
        db.query(
          `SELECT id, display_name, phone, status, is_active
           FROM zalo_settings
           WHERE id_user = $1 AND ($2::bigint[] IS NULL OR id = ANY($2::bigint[]))
           ORDER BY (status = 'connected' AND is_active = true) DESC, id ASC
           LIMIT 10`,
          [ownerUserId, accessibleZaloIds]
        ).catch(() => ({ rows: [] })),
        db.query(
          `SELECT id, name, email, status
           FROM email_settings
           WHERE id_user = $1
           ORDER BY (status = 'active') DESC, id ASC
           LIMIT 10`,
          [ownerUserId]
        ).catch(() => ({ rows: [] })),
        db.query(
          `SELECT COUNT(*)::int AS total,
                  COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '7 days')::int AS new_7d
           FROM customers WHERE id_user = $1`,
          [ownerUserId]
        ).catch(() => ({ rows: [{ total: 0, new_7d: 0 }] })),
        db.query(
          `SELECT id, title, is_published, public_key FROM forms WHERE workspace_owner_id = $1 ORDER BY updated_at DESC LIMIT 8`,
          [ownerUserId]
        ).catch(() => ({ rows: [] })),
        db.query(
          `SELECT id, title, slug, is_published FROM landing_pages WHERE id_user = $1 ORDER BY updated_at DESC LIMIT 6`,
          [ownerUserId]
        ).catch(() => ({ rows: [] })),
        db.query(
          `SELECT COUNT(*)::int AS total,
                  COUNT(*) FILTER (WHERE status = 'active')::int AS active_count
           FROM campaigns WHERE id_user = $1`,
          [ownerUserId]
        ).catch(() => ({ rows: [{ total: 0, active_count: 0 }] })),
      ]);

      const zaloBlocked = isChannelBlockedByPlan('zalo');
      const zaloAccounts = zaloBlocked
        ? []
        : zaloRes.rows.map((r) => ({
            id: Number(r.id),
            name: r.display_name || r.phone || `Zalo #${r.id}`,
            connected: r.status === 'connected' && r.is_active !== false,
          }));
      const emailAccounts = emailRes.rows.map((r) => ({
        id: Number(r.id),
        name: r.name || r.email,
        email: r.email,
        connected: r.status === 'active',
      }));

      return {
        result: {
          channels: {
            zaloAllowedByPlan: !zaloBlocked,
            zaloAccounts,
            connectedZaloCount: zaloAccounts.filter((a) => a.connected).length,
            emailAccounts,
            connectedEmailCount: emailAccounts.filter((a) => a.connected).length,
          },
          customers: {
            total: custRes.rows[0]?.total || 0,
            newLast7Days: custRes.rows[0]?.new_7d || 0,
          },
          forms: formRes.rows.map((f) => ({
            id: Number(f.id),
            title: f.title,
            published: Boolean(f.is_published),
            publicUrl: f.public_key ? `/f/${f.public_key}` : null,
          })),
          landingPages: lpRes.rows.map((p) => ({
            id: Number(p.id),
            title: p.title,
            slug: p.slug,
            published: Boolean(p.is_published),
          })),
          campaigns: {
            total: campRes.rows[0]?.total || 0,
            active: campRes.rows[0]?.active_count || 0,
          },
        },
      };
    }

    case 'query_customers': {
      if (!hasPermission(ctx, 'customers_view')) {
        return { result: { error: 'Tài khoản nhân viên chưa được cấp quyền xem khách hàng.' } };
      }
      const search = String(args.search || '').trim();
      const limit = Math.min(10, Math.max(1, Number(args.limit) || 5));
      const params = [ownerUserId];
      let where = 'WHERE id_user = $1';
      if (search) {
        params.push(`%${search}%`);
        where += ` AND (full_name ILIKE $2 OR email ILIKE $2 OR phone ILIKE $2 OR customer_source ILIKE $2)`;
      }
      const [countRes, listRes] = await Promise.all([
        db.query(`SELECT COUNT(*)::int AS total FROM customers ${where}`, params),
        db.query(
          `SELECT id, full_name, customer_source, created_at
           FROM customers ${where}
           ORDER BY created_at DESC LIMIT ${limit}`,
          params
        ),
      ]);
      return {
        result: {
          matchedTotal: countRes.rows[0]?.total || 0,
          samples: listRes.rows.map((r) => ({
            id: Number(r.id),
            name: r.full_name || 'Khách chưa có tên',
            source: r.customer_source || 'manual',
            createdAt: r.created_at,
          })),
        },
      };
    }

    case 'get_campaign_performance': {
      if (!hasPermission(ctx, 'campaigns_view')) {
        return { result: { error: 'Bạn chưa có quyền xem danh sách chiến dịch.' } };
      }
      const campaignId = Number(args.campaignId) || null;
      if (campaignId) {
        const campRes = await db.query(
          `SELECT c.id, c.campaign_name, c.campaign_type, c.status, c.flow_json, c.updated_at,
                  (SELECT COUNT(*)::int FROM campaign_runs r WHERE r.id_campaign = c.id) AS total_runs
           FROM campaigns c
           WHERE c.id = $1 AND c.id_user = $2
           LIMIT 1`,
          [campaignId, ownerUserId]
        );
        const camp = campRes.rows[0];
        if (!camp) {
          return { result: { error: `Không tìm thấy chiến dịch #${campaignId}.` } };
        }
        const [runsRes, failReasonsRes] = await Promise.all([
          db.query(
            `SELECT id, status, total_recipients, successful_sends, failed_sends, started_at, completed_at
             FROM campaign_runs
             WHERE id_campaign = $1
             ORDER BY started_at DESC NULLS LAST, id DESC
             LIMIT 3`,
            [campaignId]
          ).catch(() => ({ rows: [] })),
          db.query(
            `SELECT COALESCE(NULLIF(TRIM(error_message), ''), 'Lỗi không xác định') AS reason,
                    COUNT(*)::int AS count
             FROM campaign_executions
             WHERE id_campaign = $1 AND status IN ('failed', 'error')
             GROUP BY 1
             ORDER BY count DESC
             LIMIT 5`,
            [campaignId]
          ).catch(() => ({ rows: [] })),
        ]);
        const latestRun = runsRes.rows[0] || null;
        const lastSent = Number(latestRun?.successful_sends) || 0;
        const lastFailed = Number(latestRun?.failed_sends) || 0;
        const totalAttempted = lastSent + lastFailed;
        const successRatePct = totalAttempted > 0 ? Math.round((lastSent / totalAttempted) * 100) : null;
        const startedHourVn = latestRun?.started_at
          ? new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh', hour12: false }).format(new Date(latestRun.started_at))
          : null;
        return {
          result: {
            campaign: {
              id: Number(camp.id),
              name: camp.campaign_name,
              channel: camp.campaign_type,
              status: camp.status,
              totalRuns: camp.total_runs || 0,
              latestRun: latestRun
                ? {
                    runId: Number(latestRun.id),
                    status: latestRun.status,
                    totalRecipients: Number(latestRun.total_recipients) || 0,
                    sent: lastSent,
                    failed: lastFailed,
                    successRatePct,
                    startedAtVn: startedHourVn,
                  }
                : null,
              topFailureReasons: failReasonsRes.rows.map((r) => ({
                reason: String(r.reason).slice(0, 140),
                count: Number(r.count) || 0,
              })),
            },
          },
        };
      }
      const limit = Math.min(10, Math.max(1, Number(args.limit) || 5));
      const { rows } = await db.query(
        `SELECT c.id, c.campaign_name, c.campaign_type, c.status, c.updated_at,
                (SELECT COUNT(*)::int FROM campaign_runs r WHERE r.id_campaign = c.id) AS total_runs,
                (SELECT r.status FROM campaign_runs r WHERE r.id_campaign = c.id ORDER BY r.started_at DESC LIMIT 1) AS last_run_status,
                (SELECT r.successful_sends FROM campaign_runs r WHERE r.id_campaign = c.id ORDER BY r.started_at DESC LIMIT 1) AS last_sent,
                (SELECT r.failed_sends FROM campaign_runs r WHERE r.id_campaign = c.id ORDER BY r.started_at DESC LIMIT 1) AS last_failed
         FROM campaigns c
         WHERE c.id_user = $1
         ORDER BY c.updated_at DESC
         LIMIT $2`,
        [ownerUserId, limit]
      );
      return {
        result: {
          campaigns: rows.map((r) => ({
            id: Number(r.id),
            name: r.campaign_name,
            channel: r.campaign_type,
            status: r.status,
            totalRuns: r.total_runs || 0,
            lastRunStatus: r.last_run_status || null,
            lastSent: Number(r.last_sent) || 0,
            lastFailed: Number(r.last_failed) || 0,
          })),
        },
      };
    }

    case 'get_inbox_summary': {
      const [alertsRes, convRes] = await Promise.all([
        db.query(
          `SELECT COUNT(*)::int AS unhandled
           FROM chatbot_contact_alerts
           WHERE id_user = $1 AND handled_at IS NULL`,
          [ownerUserId]
        ).catch(() => ({ rows: [{ unhandled: 0 }] })),
        db.query(
          `SELECT COUNT(*)::int AS recent_24h
           FROM webchat_conversations
           WHERE id_user = $1 AND updated_at >= NOW() - INTERVAL '24 hours'`,
          [ownerUserId]
        ).catch(() => ({ rows: [{ recent_24h: 0 }] })),
      ]);
      return {
        result: {
          unhandledContactAlerts: alertsRes.rows[0]?.unhandled || 0,
          recentWebchat24h: convRes.rows[0]?.recent_24h || 0,
          inboxLink: '/settings/inbox',
        },
      };
    }

    case 'save_message_template': {
      if (!hasPermission(ctx, 'campaigns_create') && !hasPermission(ctx, 'templates_manage')) {
        return { result: { error: 'Tài khoản của bạn chưa có quyền lưu mẫu tin.' } };
      }
      const channel = String(args.channel || 'zalo').toLowerCase() === 'email' ? 'email' : 'zalo';
      const templateName = String(args.name || '').trim().slice(0, 120) || 'Mẫu tin từ Trợ lý AI';
      const body = String(args.body || '').trim();
      const subject = String(args.subject || templateName).trim().slice(0, 200);
      if (!body) return { result: { error: 'Nội dung mẫu tin đang trống.' } };

      const code = `copilot_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      let created = null;
      if (channel === 'email') {
        created = await aiCampaignDraftRepository.createEmailTemplate({
          userId: ownerUserId,
          name: templateName,
          code,
          subject,
          bodyHtml: body.replace(/\n/g, '<br/>'),
        });
      } else {
        created = await aiCampaignDraftRepository.createZaloTemplate({
          userId: ownerUserId,
          name: templateName,
          code,
          subject: templateName,
          bodyText: body,
        });
      }

      const templateId = Number(created?.id) || null;
      return {
        result: {
          saved: Boolean(templateId),
          templateId,
          channel,
          name: templateName,
          link: '/settings/templates',
        },
        actionCard: templateId
          ? {
              kind: 'template_saved',
              templateId,
              channel,
              name: templateName,
              subject: channel === 'email' ? subject : null,
              body,
              link: '/settings/templates',
            }
          : null,
      };
    }

    case 'draft_campaign_scenario': {
      const channel = normalizeScenarioChannel(args.channel);
      if ((channel === 'zalo' || channel === 'zalo_group') && isChannelBlockedByPlan('zalo')) {
        return {
          result: {
            error: 'Gói hiện tại chưa mở kênh Zalo. Bạn có thể chuyển sang gửi qua Email hoặc nâng cấp gói.',
          },
        };
      }

      const rawSteps = Array.isArray(args.steps) ? args.steps : [];
      const steps = rawSteps
        .slice(0, 7)
        .map((s, idx) => ({
          stepIndex: idx + 1,
          dayOffset: Math.max(1, Number(s?.dayOffset) || idx + 1),
          timeOfDay: String(s?.timeOfDay || '09:00').trim() || '09:00',
          title: String(s?.title || `Bước ${idx + 1}`).trim(),
          subject: channel === 'email' ? String(s?.subject || s?.title || args.campaignName || '').trim() : null,
          body: String(s?.body || '').trim(),
        }))
        .filter((s) => s.body);

      if (steps.length === 0) {
        return { result: { error: 'Kịch bản cần ít nhất 1 tin nhắn có nội dung.' } };
      }

      const campaignName = String(args.campaignName || 'Chuỗi chăm sóc khách hàng').trim().slice(0, 120);
      const audienceSource = String(args.audienceSource || 'customers').trim();
      const audienceLabel = String(args.audienceLabel || (
        audienceSource === 'form'
          ? 'Người điền biểu mẫu'
          : audienceSource === 'zalo_friends'
            ? 'Bạn bè Zalo'
            : 'Khách hàng đã lưu'
      )).trim();
      const scheduleMode = steps.length > 1 || args.scheduleMode === 'drip' ? 'drip' : 'once';

      // Tự động tìm tài khoản gửi mặc định đang kết nối
      let senderAccount = null;
      const missingItems = [];
      if (channel === 'email') {
        const defaultEmailId = await aiCampaignDraftRepository.findDefaultEmailSettingId(ownerUserId).catch(() => null);
        if (defaultEmailId) {
          const { rows } = await db.query(
            `SELECT id, name, email FROM email_settings WHERE id = $1`,
            [defaultEmailId]
          ).catch(() => ({ rows: [] }));
          if (rows[0]) {
            senderAccount = { id: Number(rows[0].id), name: rows[0].name || rows[0].email, channel: 'email' };
          }
        }
        if (!senderAccount) {
          missingItems.push({ key: 'sender', label: 'Chưa kết nối tài khoản Email gửi tin', link: '/settings/channels' });
        }
      } else {
        const accessibleZaloIds = ctx.isEmployee
          ? await resolveActorZaloAccessibleIds({ ownerUserId, actorUserId: ctx.actorUserId }).catch(() => [])
          : null;
        const defaultZaloId = await aiCampaignDraftRepository.findDefaultZaloSettingId(ownerUserId, accessibleZaloIds).catch(() => null);
        if (defaultZaloId) {
          const { rows } = await db.query(
            `SELECT id, display_name, phone FROM zalo_settings WHERE id = $1`,
            [defaultZaloId]
          ).catch(() => ({ rows: [] }));
          if (rows[0]) {
            senderAccount = {
              id: Number(rows[0].id),
              name: rows[0].display_name || rows[0].phone || `Zalo #${rows[0].id}`,
              channel,
            };
          }
        }
        if (!senderAccount) {
          missingItems.push({ key: 'sender', label: 'Chưa kết nối nick Zalo đang hoạt động', link: '/settings/channels' });
        }
      }

      const script = buildScenarioScript({
        campaignName,
        channel,
        senderAccountId: senderAccount?.id || null,
        audienceSource,
        formId: args.formId || null,
        steps,
      });

      const scenario = {
        id: `scn_${Date.now()}`,
        campaignName,
        channel,
        senderAccount,
        audienceSource,
        audienceLabel,
        formId: args.formId ? Number(args.formId) : null,
        scheduleMode,
        steps,
        missingItems,
        readyToRun: missingItems.length === 0,
        canRun: hasPermission(ctx, 'campaigns_run'),
        canCreate: hasPermission(ctx, 'campaigns_create'),
        script,
      };

      return {
        result: {
          drafted: true,
          campaignName,
          channel,
          stepCount: steps.length,
          senderConnected: Boolean(senderAccount),
          senderName: senderAccount?.name || null,
          missingItems,
        },
        actionCard: {
          kind: 'scenario_draft',
          scenario,
        },
      };
    }

    case 'patch_campaign_scenario_step': {
      const base = ctx.latestScenario;
      if (!base || !Array.isArray(base.steps) || base.steps.length === 0) {
        return { result: { error: 'Chưa có kịch bản nào đang mở để chỉnh sửa. Hãy dùng draft_campaign_scenario để tạo mới.' } };
      }

      const nextSteps = base.steps.map((s) => ({ ...s }));
      const stepIndex = Number(args.stepIndex);
      if (Number.isInteger(stepIndex) && stepIndex >= 1 && stepIndex <= nextSteps.length) {
        const target = nextSteps[stepIndex - 1];
        if (args.title != null) target.title = String(args.title).trim() || target.title;
        if (args.subject != null) target.subject = String(args.subject).trim();
        if (args.body != null) target.body = String(args.body).trim() || target.body;
        if (Number.isInteger(Number(args.dayOffset)) && Number(args.dayOffset) >= 1) {
          target.dayOffset = Number(args.dayOffset);
        }
        if (args.timeOfDay != null) target.timeOfDay = String(args.timeOfDay).trim() || target.timeOfDay;
      }

      const nextChannel = args.channel ? normalizeScenarioChannel(args.channel) : base.channel;
      const nextName = args.campaignName ? String(args.campaignName).trim() : base.campaignName;
      const nextScenario = {
        ...base,
        campaignName: nextName,
        channel: nextChannel,
        steps: nextSteps,
        updatedStepIndex: Number.isInteger(stepIndex) ? stepIndex : null,
        script: buildScenarioScript({
          campaignName: nextName,
          channel: nextChannel,
          senderAccountId: base.senderAccount?.id || null,
          audienceSource: base.audienceSource || 'customers',
          formId: base.formId || null,
          steps: nextSteps,
        }),
      };

      return {
        result: {
          patched: true,
          updatedStepIndex: Number.isInteger(stepIndex) ? stepIndex : null,
          campaignName: nextName,
        },
        actionCard: {
          kind: 'scenario_draft',
          scenario: nextScenario,
        },
      };
    }

    case 'remember_shop_preference': {
      const fact = String(args.fact || '').trim().slice(0, 200);
      const category = ['tone', 'schedule', 'channel', 'general'].includes(String(args.category || '').toLowerCase())
        ? String(args.category).toLowerCase()
        : 'general';
      if (!fact) return { result: { error: 'Chưa có nội dung cần ghi nhớ.' } };

      // Phase 3 sẽ tạo bảng `ai_workspace_memories`; trong Phase 1 ghi best-effort nếu bảng đã tồn tại.
      let persisted = false;
      try {
        await db.query(
          `INSERT INTO ai_workspace_memories (id_user, category, content, created_at, updated_at)
           VALUES ($1, $2, $3, NOW(), NOW())`,
          [ownerUserId, category, fact]
        );
        persisted = true;
      } catch {
        persisted = false;
      }

      return {
        result: { remembered: true, persisted, category, fact },
        actionCard: {
          kind: 'memory_saved',
          category,
          fact,
        },
      };
    }

    case 'create_lead_form': {
      if (!hasPermission(ctx, 'forms')) {
        return { result: { error: 'Tài khoản chưa có quyền tạo biểu mẫu.' } };
      }
      const title = String(args.title || 'Biểu mẫu đăng ký nhận tư vấn').trim().slice(0, 180);
      const description = String(args.description || '').trim().slice(0, 500);
      const rawFields = Array.isArray(args.fields) && args.fields.length > 0
        ? args.fields
        : [
            { label: 'Họ và tên', type: 'text', required: true },
            { label: 'Số điện thoại', type: 'phone', required: true },
            { label: 'Nhu cầu quan tâm', type: 'textarea', required: false },
          ];
      const fields = rawFields.slice(0, 12).map((f, idx) => ({
        key: `field_${idx + 1}`,
        label: String(f?.label || `Trường ${idx + 1}`).trim().slice(0, 100),
        type: ['text', 'phone', 'email', 'textarea', 'select'].includes(String(f?.type || '').toLowerCase())
          ? String(f.type).toLowerCase()
          : 'text',
        required: Boolean(f?.required),
        ...(Array.isArray(f?.options) && f.options.length > 0 ? { options: f.options.slice(0, 20).map(String) } : {}),
      }));
      const publicKey = `fm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
      const { rows } = await db.query(
        `INSERT INTO forms (
           workspace_owner_id, created_by_user_id, public_key, title, description, fields, settings, is_published, created_at, updated_at
         )
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, true, NOW(), NOW())
         RETURNING id, public_key, title`,
        [
          ownerUserId,
          ctx.actorUserId || ownerUserId,
          publicKey,
          title,
          description,
          JSON.stringify(fields),
          JSON.stringify({ submitButtonText: 'Gửi đăng ký', thankYouMessage: 'Cảm ơn bạn đã để lại thông tin! Chúng tôi sẽ liên hệ sớm nhất.' }),
        ]
      );
      const created = rows[0];
      const formId = Number(created?.id) || null;
      return {
        result: {
          created: Boolean(formId),
          formId,
          title,
          fieldCount: fields.length,
          publicUrl: created?.public_key ? `/f/${created.public_key}` : null,
          editLink: formId ? `/forms/${formId}/edit` : '/forms',
        },
        actionCard: formId
          ? {
              kind: 'form_created',
              formId,
              title,
              fieldCount: fields.length,
              publicUrl: created?.public_key ? `/f/${created.public_key}` : null,
              editLink: `/forms/${formId}/edit`,
            }
          : null,
      };
    }

    case 'add_or_tag_customer': {
      if (!hasPermission(ctx, 'customers') && !hasPermission(ctx, 'customers_view')) {
        return { result: { error: 'Tài khoản chưa có quyền thêm hoặc gắn thẻ khách hàng.' } };
      }
      const fullName = String(args.fullName || '').trim().slice(0, 150);
      if (!fullName) return { result: { error: 'Cần có họ tên khách hàng.' } };
      const phone = String(args.phone || '').trim().slice(0, 32) || null;
      const email = String(args.email || '').trim().toLowerCase().slice(0, 180) || null;
      const notes = String(args.notes || '').trim().slice(0, 500) || null;
      const tagName = String(args.tagName || '').trim().slice(0, 60) || null;

      // Tìm khách đã tồn tại theo SĐT / Email / Tên để tránh tạo trùng
      let customer = null;
      let isUpdated = false;
      if (phone || email) {
        const existingRes = await db.query(
          `SELECT id, full_name, phone, email, notes
           FROM customers
           WHERE id_user = $1
             AND (($2::text IS NOT NULL AND phone = $2) OR ($3::text IS NOT NULL AND LOWER(email) = $3))
           ORDER BY id DESC
           LIMIT 1`,
          [ownerUserId, phone, email]
        ).catch(() => ({ rows: [] }));
        customer = existingRes.rows[0] || null;
      }

      if (customer?.id) {
        isUpdated = true;
        if (notes) {
          const mergedNotes = customer.notes ? `${customer.notes}\n${notes}`.slice(0, 1000) : notes;
          await db.query(
            `UPDATE customers SET notes = $1, updated_at = NOW() WHERE id = $2 AND id_user = $3`,
            [mergedNotes, customer.id, ownerUserId]
          ).catch(() => {});
        }
      } else {
        const { rows } = await db.query(
          `INSERT INTO customers (
             id_user, workspace_owner_id, created_by, full_name, phone, email, customer_source, notes, created_at, updated_at
           )
           VALUES ($1, $1, $2, $3, $4, $5, 'copilot_chat', $6, NOW(), NOW())
           RETURNING id, full_name, phone, email`,
          [ownerUserId, ctx.actorUserId || ownerUserId, fullName, phone, email, notes]
        );
        customer = rows[0];
      }

      // Gắn thẻ thật vào customer_tags nếu có tagName
      let attachedTag = null;
      if (customer?.id && tagName) {
        try {
          const tagRes = await db.query(
            `SELECT id, name FROM customer_tags WHERE workspace_owner_id = $1 AND LOWER(name) = LOWER($2) LIMIT 1`,
            [ownerUserId, tagName]
          );
          let tagId = tagRes.rows[0]?.id || null;
          if (!tagId) {
            const insTag = await db.query(
              `INSERT INTO customer_tags (workspace_owner_id, name, color, created_at, updated_at)
               VALUES ($1, $2, '#E85A1B', NOW(), NOW())
               RETURNING id, name`,
              [ownerUserId, tagName]
            );
            tagId = insTag.rows[0]?.id || null;
          }
          if (tagId) {
            await db.query(
              `INSERT INTO customer_tag_assignments (customer_id, tag_id, assigned_at)
               VALUES ($1, $2, NOW())
               ON CONFLICT DO NOTHING`,
              [customer.id, tagId]
            );
            attachedTag = tagName;
          }
        } catch {
          attachedTag = null;
        }
      }

      return {
        result: {
          saved: Boolean(customer?.id),
          updatedExisting: isUpdated,
          customerId: Number(customer?.id) || null,
          fullName: customer?.full_name || fullName,
          phone: customer?.phone || phone,
          email: customer?.email || email,
          tagName: attachedTag,
          link: '/customers',
        },
        actionCard: customer?.id
          ? {
              kind: 'customer_saved',
              customerId: Number(customer.id),
              fullName: customer.full_name || fullName,
              phone: customer.phone || phone,
              email: customer.email || email,
              notes,
              tagName: attachedTag,
              updatedExisting: isUpdated,
              link: '/customers',
            }
          : null,
      };
    }

    case 'toggle_campaign_status': {
      if (!hasPermission(ctx, 'campaigns_run')) {
        return { result: { error: 'Bạn chưa có quyền bật hoặc tạm dừng chiến dịch.' } };
      }
      const action = String(args.action || '').toLowerCase() === 'resume' ? 'active' : 'paused';
      const campaignId = Number(args.campaignId);
      const searchName = String(args.campaignName || '').trim();
      let target = null;

      if (Number.isInteger(campaignId) && campaignId > 0) {
        const { rows } = await db.query(
          `SELECT id, campaign_name, status FROM campaigns WHERE id = $1 AND id_user = $2 LIMIT 1`,
          [campaignId, ownerUserId]
        );
        target = rows[0] || null;
      } else if (searchName) {
        const { rows } = await db.query(
          `SELECT id, campaign_name, status FROM campaigns WHERE id_user = $1 AND campaign_name ILIKE $2 ORDER BY updated_at DESC LIMIT 1`,
          [ownerUserId, `%${searchName}%`]
        );
        target = rows[0] || null;
      }
      if (!target) {
        return { result: { error: 'Không tìm thấy chuỗi gửi tin phù hợp trong tài khoản.' } };
      }

      await db.query(
        `UPDATE campaigns SET status = $1, updated_at = NOW() WHERE id = $2 AND id_user = $3`,
        [action, target.id, ownerUserId]
      );
      return {
        result: {
          updated: true,
          campaignId: Number(target.id),
          campaignName: target.campaign_name,
          status: action,
        },
        actionCard: {
          kind: 'campaign_status_updated',
          campaignId: Number(target.id),
          campaignName: target.campaign_name,
          status: action,
          link: `/campaigns/${target.id}`,
        },
      };
    }

    case 'draft_inbox_replies': {
      const limit = Math.min(10, Math.max(1, Number(args.limit) || 5));
      const { rows } = await db.query(
        `SELECT id, contact_name, contact_phone, contact_email, summary, channel, created_at
         FROM chatbot_contact_alerts
         WHERE id_user = $1 AND handled_at IS NULL
         ORDER BY created_at DESC
         LIMIT $2`,
        [ownerUserId, limit]
      ).catch(() => ({ rows: [] }));

      return {
        result: {
          unhandledCount: rows.length,
          contacts: rows.map((r) => ({
            id: Number(r.id),
            name: r.contact_name || 'Khách hàng',
            phone: r.contact_phone || null,
            email: r.contact_email || null,
            summary: r.summary || '',
            channel: r.channel || 'chat',
            createdAt: r.created_at,
          })),
          inboxLink: '/settings/inbox',
        },
      };
    }

    case 'update_business_profile': {
      if (ctx.isEmployee) {
        return { result: { error: 'Chỉ chủ tài khoản mới có quyền cập nhật Hồ sơ doanh nghiệp.' } };
      }
      const existing = await businessProfileService.getProfile(ownerUserId).catch(() => null);
      const merged = {
        company_name: String(args.companyName || existing?.company_name || '').trim().slice(0, 150),
        industry: String(args.industry || existing?.industry || '').trim().slice(0, 120),
        target_audience: String(args.targetAudience || existing?.target_audience || '').trim().slice(0, 500),
        tone: String(args.tone || existing?.tone || '').trim().slice(0, 120),
        extra_context: String(args.extraContext || existing?.extra_context || '').trim().slice(0, 2000),
        brand_color: existing?.brand_color || '#E85A1B',
        logo_url: existing?.logo_url || null,
      };
      await businessProfileService.saveProfile(ownerUserId, merged);
      return {
        result: {
          saved: true,
          companyName: merged.company_name,
          industry: merged.industry,
          link: '/settings/ai-profile',
        },
        actionCard: {
          kind: 'profile_updated',
          companyName: merged.company_name || 'Hồ sơ doanh nghiệp',
          industry: merged.industry,
          tone: merged.tone,
          link: '/settings/ai-profile',
        },
      };
    }

    case 'start_landing_page_generation': {
      if (!hasPermission(ctx, 'landing_pages')) {
        return { result: { error: 'Tài khoản chưa có quyền tạo trang bán hàng.' } };
      }
      const title = String(args.title || 'Trang web mới').trim().slice(0, 140);
      const prompt = String(args.prompt || title).trim().slice(0, 2000);
      const shouldPublish = Boolean(args.publish);

      const generated = await generateMultiPageSiteWithAiDirector({
        brief: prompt,
        industryOverride: args.industry ? String(args.industry).trim() : null,
        ownerUserId,
      });

      const baseSlug = String(generated.slugSuggestion || `trang-${Date.now().toString().slice(-5)}`)
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 48) || `trang-${Date.now().toString().slice(-5)}`;

      let finalSlug = baseSlug;
      try {
        const existingSlug = await landingPageRepository.findBySlugAny(finalSlug);
        if (existingSlug) {
          const suffix = Math.random().toString(36).slice(2, 6);
          finalSlug = `${baseSlug.slice(0, 42)}-${suffix}`;
        }
      } catch {
        // Bỏ qua nếu kiểm tra trùng slug lỗi, landingPageAdminService sẽ tự xử lý
      }

      const authUser = {
        id: ctx.actorUserId || ownerUserId,
        role: ctx.roleCode || ctx.role || 'user',
        workspaceOwnerId: ownerUserId,
        activeContext: ctx.contextType === 'employee'
          ? {
              type: 'employee',
              ownerId: ownerUserId,
              membershipId: ctx.membershipId || null,
              permissions: ctx.permissions || {},
            }
          : { type: 'self' },
      };

      const savedSite = await landingPageAdminService.create(
        {
          slug: finalSlug,
          title: generated.title || title,
          htmlContent: generated.htmlContent,
          isPublished: shouldPublish,
          domainType: 'system',
          pageEnhancements: {
            v2Meta: {
              industry: generated.industry,
              industryLabel: generated.industryLabel,
              pageData: generated.pageData,
              images: generated.images,
            },
          },
        },
        authUser
      );

      const savedId = Number(savedSite?.id);
      const savedSlug = savedSite?.slug || finalSlug;
      const savedTitle = savedSite?.title || generated.title || title;

      const savedSubpages = [];
      if (savedId && Array.isArray(generated.subpages) && generated.subpages.length > 0) {
        for (const sp of generated.subpages) {
          try {
            const createdSub = await landingPageSubpageService.create(
              savedId,
              {
                title: sp.title,
                path: sp.path,
                htmlContent: sp.htmlContent,
                isPublished: true,
              },
              authUser
            );
            savedSubpages.push({
              id: createdSub?.id || null,
              path: createdSub?.path || sp.path,
              title: createdSub?.title || sp.title,
              htmlContent: sp.htmlContent,
            });
          } catch {
            // Giữ trải nghiệm mượt nếu 1 trang con có path trùng
          }
        }
      }

      const pagesForCard = [
        { path: '', title: 'Trang chủ', htmlContent: generated.htmlContent },
        ...savedSubpages,
      ];

      return {
        result: {
          created: true,
          landingPageId: savedId,
          title: savedTitle,
          slug: savedSlug,
          industry: generated.industry,
          industryLabel: generated.industryLabel,
          isPublished: shouldPublish,
          totalPages: pagesForCard.length,
          pages: pagesForCard.map((p) => ({ path: p.path || '/', title: p.title })),
          studioLink: `/landing/${savedId}`,
          publicUrl: `/lp/${savedSlug}`,
        },
        actionCard: {
          kind: 'landing_v2_created',
          landingPageId: savedId,
          title: savedTitle,
          slug: savedSlug,
          industry: generated.industry,
          industryLabel: generated.industryLabel,
          isPublished: shouldPublish,
          studioLink: `/landing/${savedId}`,
          publicUrl: `/lp/${savedSlug}`,
          pages: pagesForCard,
        },
      };
    }

    case 'send_test_message': {
      if (!hasPermission(ctx, 'campaigns_create')) {
        return { result: { error: 'Bạn chưa có quyền gửi thử tin nhắn.' } };
      }
      const channel = String(args.channel || 'zalo').toLowerCase() === 'email' ? 'email' : 'zalo';
      const recipient = String(args.recipient || '').trim();
      const rawMessage = String(args.message || '').trim();
      const subject = String(args.subject || '[Gửi thử từ Trợ lý AI]').trim();
      if (!recipient || !rawMessage) {
        return { result: { error: 'Cần có người nhận và nội dung tin nhắn để gửi thử.' } };
      }
      const renderedMessage = rawMessage
        .replace(/\{\{\s*(ten_khach|full_name|name)\s*\}\}/gi, 'Nguyễn Minh Anh')
        .replace(/\{\{\s*(phone|sdt)\s*\}\}/gi, '0912345678');
      try {
        await campaignQuickSendService.sendQuickTestMessage({
          actorUserId: ctx.actorUserId || ownerUserId,
          workspaceOwnerId: ownerUserId,
          workspaceContext: ctx,
          roleCode: ctx.roleCode || 'user',
          channel,
          recipient,
          message: renderedMessage,
          subject,
        });
        return {
          result: { sent: true, channel, recipient },
          actionCard: {
            kind: 'test_message_sent',
            channel,
            recipient,
            preview: renderedMessage.slice(0, 240),
          },
        };
      } catch (err) {
        return { result: { sent: false, error: err?.message || 'Không thể gửi tin thử lúc này.' } };
      }
    }

    case 'get_daily_business_briefing': {
      const [custRes, inboxRes, campRes, lpRes] = await Promise.all([
        db.query(
          `SELECT COUNT(*)::int AS total,
                  COUNT(*) FILTER (WHERE created_at >= CURRENT_DATE)::int AS today_count,
                  COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '7 days')::int AS week_count
           FROM customers WHERE id_user = $1`,
          [ownerUserId]
        ).catch(() => ({ rows: [{ total: 0, today_count: 0, week_count: 0 }] })),
        db.query(
          `SELECT COUNT(*)::int AS unhandled
           FROM chatbot_contact_alerts WHERE id_user = $1 AND handled_at IS NULL`,
          [ownerUserId]
        ).catch(() => ({ rows: [{ unhandled: 0 }] })),
        db.query(
          `SELECT COUNT(*) FILTER (WHERE status = 'active')::int AS active_count,
                  COUNT(*)::int AS total_count
           FROM campaigns WHERE id_user = $1`,
          [ownerUserId]
        ).catch(() => ({ rows: [{ active_count: 0, total_count: 0 }] })),
        db.query(
          `SELECT COUNT(*) FILTER (WHERE is_published = true)::int AS published_count,
                  COUNT(*)::int AS total_count
           FROM landing_pages WHERE id_user = $1`,
          [ownerUserId]
        ).catch(() => ({ rows: [{ published_count: 0, total_count: 0 }] })),
      ]);

      const briefing = {
        customersTotal: custRes.rows[0]?.total || 0,
        newCustomersToday: custRes.rows[0]?.today_count || 0,
        newCustomers7d: custRes.rows[0]?.week_count || 0,
        unhandledContacts: inboxRes.rows[0]?.unhandled || 0,
        activeCampaigns: campRes.rows[0]?.active_count || 0,
        totalCampaigns: campRes.rows[0]?.total_count || 0,
        publishedLandingPages: lpRes.rows[0]?.published_count || 0,
        totalLandingPages: lpRes.rows[0]?.total_count || 0,
      };
      return {
        result: briefing,
        actionCard: {
          kind: 'daily_briefing_card',
          ...briefing,
        },
      };
    }

    case 'manage_campaign_smart_action': {
      if (!hasPermission(ctx, 'campaigns_create')) {
        return { result: { error: 'Bạn chưa có quyền thao tác cấu hình chiến dịch.' } };
      }
      const action = String(args.action || '').trim();
      let camp = null;
      if (Number(args.campaignId) > 0) {
        const res = await db.query(
          `SELECT id, campaign_name FROM campaigns WHERE id = $1 AND id_user = $2 LIMIT 1`,
          [Number(args.campaignId), ownerUserId]
        );
        camp = res.rows[0] || null;
      } else if (args.campaignName) {
        const res = await db.query(
          `SELECT id, campaign_name FROM campaigns WHERE id_user = $1 AND campaign_name ILIKE $2 ORDER BY updated_at DESC LIMIT 1`,
          [ownerUserId, `%${String(args.campaignName).trim()}%`]
        );
        camp = res.rows[0] || null;
      }
      if (!camp) return { result: { error: 'Không tìm thấy chiến dịch phù hợp.' } };

      if (action === 'enable_stop_on_reply') {
        await db.query(`UPDATE campaigns SET stop_on_reply = true, updated_at = NOW() WHERE id = $1 AND id_user = $2`, [camp.id, ownerUserId]);
        return {
          result: { updated: true, campaignId: Number(camp.id), campaignName: camp.campaign_name, stopOnReply: true },
          actionCard: { kind: 'campaign_status_updated', campaignId: Number(camp.id), campaignName: `${camp.campaign_name} (Đã bật tự dừng khi khách trả lời)`, status: 'active', link: `/campaigns/${camp.id}` },
        };
      }
      if (action === 'add_event_trigger') {
        const tType = String(args.triggerType || 'form_submitted');
        const val = String(args.triggerValue || '').trim();
        const triggerConfig = tType === 'tag_added' ? { tagName: val } : tType === 'customer_inactivity' ? { inactiveDays: Math.max(1, Number(val) || 14) } : {};
        const created = await campaignEventTriggerService.saveCampaignEventTrigger({
          workspaceOwnerId: ownerUserId,
          campaignId: Number(camp.id),
          triggerType: tType,
          triggerConfig,
          isActive: true,
        });
        return { result: { created: true, triggerId: created.id, campaignId: Number(camp.id) } };
      }

      // Các hành động sau lượt chạy cần latest runId
      const runRes = await db.query(
        `SELECT id FROM campaign_runs WHERE id_campaign = $1 ORDER BY started_at DESC NULLS LAST, id DESC LIMIT 1`,
        [camp.id]
      );
      const latestRunId = runRes.rows[0]?.id;
      if (!latestRunId) return { result: { error: `Chiến dịch "${camp.campaign_name}" chưa có lượt chạy nào.` } };

      try {
        if (action === 'retry_failed' || action === 'fallback_email') {
          const out = await campaignSmartFeaturesService.buildRetryFailedCampaign({
            workspaceOwnerId: ownerUserId,
            actorUserId: ctx.actorUserId || ownerUserId,
            runId: latestRunId,
            mode: action === 'fallback_email' ? 'fallback_email' : 'same_channel',
          });
          return {
            result: { created: true, newCampaignId: out.campaign.id, recipientCount: out.recipientCount },
            actionCard: { kind: 'campaign_status_updated', campaignId: out.campaign.id, campaignName: out.campaign.campaign_name, status: 'active', link: `/campaigns/${out.campaign.id}` },
          };
        }
        if (action === 'retarget_non_responders') {
          const out = await campaignSmartFeaturesService.buildRetargetNonRespondersDraft({
            workspaceOwnerId: ownerUserId,
            actorUserId: ctx.actorUserId || ownerUserId,
            runId: latestRunId,
          });
          return {
            result: { created: true, newCampaignId: out.campaign.id, recipientCount: out.recipientCount },
            actionCard: { kind: 'campaign_status_updated', campaignId: out.campaign.id, campaignName: out.campaign.campaign_name, status: 'active', link: `/campaigns/${out.campaign.id}` },
          };
        }
      } catch (err) {
        return { result: { error: err?.message || 'Không thể thực hiện hành động cho lượt chạy này.' } };
      }
      return { result: { error: `Hành động không hỗ trợ: ${action}` } };
    }

    case 'audit_or_duplicate_landing_page': {
      if (!hasPermission(ctx, 'landing_pages')) {
        return { result: { error: 'Bạn chưa có quyền xem hoặc chỉnh sửa trang bán hàng.' } };
      }
      const action = String(args.action || 'audit').toLowerCase();
      let lp = null;
      if (Number(args.landingPageId) > 0) {
        const res = await db.query(
          `SELECT id, slug, title, html_content, custom_config FROM landing_pages WHERE id = $1 AND id_user = $2 LIMIT 1`,
          [Number(args.landingPageId), ownerUserId]
        );
        lp = res.rows[0] || null;
      } else if (args.titleQuery) {
        const q = `%${String(args.titleQuery).trim()}%`;
        const res = await db.query(
          `SELECT id, slug, title, html_content, custom_config FROM landing_pages WHERE id_user = $1 AND (title ILIKE $2 OR slug ILIKE $2) ORDER BY updated_at DESC LIMIT 1`,
          [ownerUserId, q]
        );
        lp = res.rows[0] || null;
      } else {
        const res = await db.query(
          `SELECT id, slug, title, html_content, custom_config FROM landing_pages WHERE id_user = $1 ORDER BY updated_at DESC LIMIT 1`,
          [ownerUserId]
        );
        lp = res.rows[0] || null;
      }
      if (!lp) return { result: { error: 'Chưa tìm thấy trang bán hàng phù hợp.' } };

      if (action === 'duplicate') {
        const suffix = Math.random().toString(36).slice(2, 6);
        const newSlug = `${String(lp.slug || 'trang').slice(0, 80)}-copy-${suffix}`;
        const newTitle = `${lp.title || lp.slug} (Bản sao)`.slice(0, 480);
        const ins = await db.query(
          `INSERT INTO landing_pages (id_user, workspace_owner_id, created_by, slug, title, html_content, is_published, custom_config, created_at, updated_at)
           VALUES ($1, $1, $2, $3, $4, $5, false, $6::jsonb, NOW(), NOW())
           RETURNING id, slug, title`,
          [ownerUserId, ctx.actorUserId || ownerUserId, newSlug, newTitle, lp.html_content || '', JSON.stringify(lp.custom_config || {})]
        );
        const dup = ins.rows[0];
        // Sao chép luôn các trang con (subpages) của Landing Studio V2 nếu có
        try {
          await db.query(
            `INSERT INTO landing_page_subpages (landing_page_id, path, title, html_content, seo_meta, is_published, sort_order, created_at, updated_at)
             SELECT $1, path, title, html_content, seo_meta, is_published, sort_order, NOW(), NOW()
             FROM landing_page_subpages
             WHERE landing_page_id = $2`,
            [dup.id, lp.id]
          );
        } catch {
          // Bỏ qua nếu không có subpages
        }
        return {
          result: { duplicated: true, landingPageId: Number(dup.id), title: dup.title, editLink: `/landing/${dup.id}` },
          actionCard: {
            kind: 'landing_v2_created',
            landingPageId: Number(dup.id),
            title: dup.title,
            slug: dup.slug,
            industryLabel: lp.custom_config?.pageEnhancements?.v2Meta?.industryLabel || 'Bản sao Website',
            isPublished: false,
            studioLink: `/landing/${dup.id}`,
            publicUrl: `/lp/${dup.slug}`,
            pages: [{ path: '', title: 'Trang chủ', htmlContent: lp.html_content || '' }],
          },
        };
      }

      const audit = auditLandingPageCro({
        title: lp.title || lp.slug,
        htmlContent: lp.html_content || '',
        customConfig: lp.custom_config || {},
      });
      return {
        result: { landingPageId: Number(lp.id), title: lp.title || lp.slug, ...audit },
        actionCard: {
          kind: 'landing_cro_audit',
          landingPageId: Number(lp.id),
          title: lp.title || lp.slug,
          score: audit.score,
          strengths: audit.strengths,
          improvements: audit.improvements,
          suggestedPrompt: audit.suggestedPrompt,
          editLink: `/landing/${lp.id}`,
        },
      };
    }

    default:
      return { result: { error: `Không hỗ trợ công cụ: ${name}` } };
  }
}
