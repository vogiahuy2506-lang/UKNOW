import { describe, it, expect } from '@jest/globals';
import { computeLeadScore, PIPELINE_STAGES } from '../crmPipeline.service.js';

describe('crmPipeline.service — Lead Scoring & Stages', () => {
  it('có đủ 6 giai đoạn phễu chuẩn CRM', () => {
    expect(PIPELINE_STAGES.map((s) => s.key)).toEqual([
      'new',
      'contacted',
      'consulting',
      'negotiating',
      'won',
      'lost',
    ]);
  });

  it('chấm điểm khách nóng (hot >= 70) khi có SĐT, giá trị đơn, đang thương lượng và tương tác gần đây', () => {
    const res = computeLeadScore({
      hasEmail: true,
      hasPhone: true,
      dealValue: 5000000,
      pipelineStage: 'negotiating',
      interactionCount: 3,
      daysSinceActivity: 1,
    });
    expect(res.score).toBeGreaterThanOrEqual(70);
    expect(res.temperature).toBe('hot');
  });

  it('chấm điểm khách lạnh (cold < 35) khi thiếu thông tin và hơn 30 ngày không tương tác', () => {
    const res = computeLeadScore({
      hasEmail: false,
      hasPhone: false,
      dealValue: 0,
      pipelineStage: 'new',
      interactionCount: 0,
      daysSinceActivity: 60,
    });
    expect(res.score).toBeLessThan(35);
    expect(res.temperature).toBe('cold');
  });
});
