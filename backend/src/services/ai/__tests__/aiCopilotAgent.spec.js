import { describe, it, expect } from '@jest/globals';
import { extractQuickReplies, buildSmartSessionTitle } from '../aiCopilotAgent.service.js';
import { COPILOT_TOOL_DECLARATIONS } from '../aiCopilotTools.service.js';

describe('aiCopilotAgent & aiCopilotTools', () => {
  it('extractQuickReplies tách đúng 3 nút gợi ý 1 chạm và bỏ thẻ khỏi nội dung', () => {
    const raw = 'Mình đã dựng xong kịch bản 3 tin Zalo cho shop.\n[quick_replies: "Đồng ý gửi ngay" | "Viết ngắn gọn hơn" | "Đổi sang 9h sáng mai"]';
    const { cleanText, quickReplies } = extractQuickReplies(raw);
    expect(cleanText).toBe('Mình đã dựng xong kịch bản 3 tin Zalo cho shop.');
    expect(quickReplies).toEqual([
      'Đồng ý gửi ngay',
      'Viết ngắn gọn hơn',
      'Đổi sang 9h sáng mai',
    ]);
  });

  it('extractQuickReplies giữ nguyên văn bản khi không có marker', () => {
    const { cleanText, quickReplies } = extractQuickReplies('Chào bạn, shop hôm nay có 12 khách mới.');
    expect(cleanText).toBe('Chào bạn, shop hôm nay có 12 khách mới.');
    expect(quickReplies).toEqual([]);
  });

  it('buildSmartSessionTitle ưu tiên tên hành động vừa tạo và rút gọn câu hỏi dài', () => {
    expect(buildSmartSessionTitle('Viết mẫu tin', [{ kind: 'template_saved', name: 'Ưu đãi cuối tuần' }]))
      .toBe('Mẫu tin: Ưu đãi cuối tuần');
    expect(buildSmartSessionTitle('Tạo form spa', [{ kind: 'form_created', title: 'Đăng ký tư vấn Spa' }]))
      .toBe('Biểu mẫu: Đăng ký tư vấn Spa');
    expect(buildSmartSessionTitle('Cho mình xem báo cáo nhanh tình hình shop hôm nay nhé'))
      .toBe('Xem báo cáo nhanh tình hình shop hôm');
  });

  it('COPILOT_TOOL_DECLARATIONS khai báo đủ 14 công cụ cốt lõi', () => {
    const names = COPILOT_TOOL_DECLARATIONS.map((t) => t.name);
    expect(names).toEqual(expect.arrayContaining([
      'get_workspace_snapshot',
      'query_customers',
      'get_campaign_performance',
      'get_inbox_summary',
      'save_message_template',
      'draft_campaign_scenario',
      'patch_campaign_scenario_step',
      'remember_shop_preference',
      'create_lead_form',
      'add_or_tag_customer',
      'toggle_campaign_status',
      'draft_inbox_replies',
      'update_business_profile',
      'start_landing_page_generation',
    ]));
  });
});
