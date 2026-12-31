import { describe, it, expect } from '@jest/globals';
import {
  AUTOMATION_RECIPES,
  buildUtmDestinationUrl,
  buildCmoRecommendationsFromMetrics,
} from '../marketingHub.service.js';

describe('marketingHub.service', () => {
  it('cung cấp đủ 6 kịch bản Automation 1 chạm', () => {
    expect(AUTOMATION_RECIPES).toHaveLength(6);
    expect(AUTOMATION_RECIPES.map((r) => r.key)).toContain('welcome_new_lead');
    expect(AUTOMATION_RECIPES.map((r) => r.key)).toContain('winback_dormant_30d');
  });

  it('gắn đúng UTM params vào link đích và chặn URL không hợp lệ', () => {
    const url = buildUtmDestinationUrl('https://demo.founderai.biz/bang-gia', {
      utmSource: 'tiktok',
      utmMedium: 'bio',
      utmCampaign: 'tet-2026',
    });
    expect(url).toContain('utm_source=tiktok');
    expect(url).toContain('utm_medium=bio');
    expect(url).toContain('utm_campaign=tet-2026');

    expect(() => buildUtmDestinationUrl('javascript:alert(1)')).toThrow(/https?:\/\//);
  });

  it('sinh tối đa 3 hành động ưu tiên thực tế từ Giám đốc AI CMO', () => {
    const recs = buildCmoRecommendationsFromMetrics({
      hotUnwonCount: 8,
      dormant30dCount: 15,
      lowConversionLanding: { id: 12, title: 'Bảng giá Spa', views: 140 },
      activeDealsValue: 12000000,
      activeAutomationCount: 0,
    });
    expect(recs).toHaveLength(3);
    expect(recs[0].id).toBe('hot_leads_followup');
    expect(recs[0].title).toContain('8 khách nóng');
    expect(recs[1].id).toBe('optimize_landing');
  });
});
