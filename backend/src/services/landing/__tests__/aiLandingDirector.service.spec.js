import { describe, it, expect } from '@jest/globals';
import {
  INDUSTRY_LIST,
  detectIndustryFromBrief,
  getIndustryRule,
} from '../industryDesignRules.js';
import { renderIndustryMultiPageSite } from '../industryLandingRenderer.service.js';
import { generateMultiPageSiteWithAiDirector } from '../aiLandingDirector.service.js';

describe('Landing Studio V2 — Industry Design Rules & Multi-Page AI Director', () => {
  it('có đủ 8 hệ thống thiết kế ngành nghề với font tiếng Việt & trang con đặc thù', () => {
    expect(INDUSTRY_LIST).toHaveLength(8);
    expect(getIndustryRule('spa_wellness').servicePage.path).toBe('lieu-trinh');
    expect(getIndustryRule('fnb_restaurant').servicePage.path).toBe('thuc-don');
    expect(getIndustryRule('education_course').servicePage.path).toBe('khoa-hoc');
  });

  it('nhận diện chính xác ngành nghề từ câu mô tả tự nhiên', () => {
    expect(detectIndustryFromBrief('Mình mở tiệm spa trị mụn ở Quận 1')).toBe('spa_wellness');
    expect(detectIndustryFromBrief('Quán cà phê đặc sản và bánh ngọt thủ công')).toBe('fnb_restaurant');
    expect(detectIndustryFromBrief('Khóa học tiếng Anh giao tiếp 1-1 cho người đi làm')).toBe('education_course');
    expect(detectIndustryFromBrief('Thiết kế thi công nội thất căn hộ hiện đại')).toBe('real_estate_interior');
    expect(detectIndustryFromBrief('Phòng khám nha khoa thẩm mỹ uy tín')).toBe('healthcare_clinic');
  });

  it('tự sinh trọn bộ Website 4 trang liên kết chặt chẽ kèm ảnh đúng ngành', async () => {
    const result = await generateMultiPageSiteWithAiDirector({
      brief: 'An Tâm Spa — trị mụn và trẻ hóa da tại Quận 1, gói 990k cho khách mới',
      ownerUserId: 1,
    });

    expect(result.industry).toBe('spa_wellness');
    expect(result.images.hero).toBeTruthy();
    expect(result.images.story).toBeTruthy();
    expect(result.htmlContent).toContain('An Tâm Spa');
    expect(result.htmlContent).toContain('href="/lieu-trinh"');
    expect(result.htmlContent).toContain('href="/gioi-thieu"');
    expect(result.htmlContent).toContain('data-founderai-form="true"');

    // 3 trang con liên kết tự động: /lieu-trinh, /gioi-thieu, /cam-on
    expect(result.subpages.map((p) => p.path)).toEqual(['lieu-trinh', 'gioi-thieu', 'cam-on']);
    expect(result.subpages[0].htmlContent).toContain('Bảng liệu trình');
    expect(result.subpages[2].htmlContent).toContain('Cảm ơn bạn đã đăng ký');
  });

  it('đổi phong cách ngành giữ nguyên nội dung chữ & ảnh', () => {
    const rendered = renderIndustryMultiPageSite({
      pageData: { brandName: 'Studio Kiến Trúc An', heroHeadline: 'Không gian sống tinh tế' },
      industryKey: 'real_estate_interior',
      images: { hero: 'https://example.com/h.jpg', story: 'https://example.com/s.jpg' },
    });
    expect(rendered.htmlContent).toContain('Không gian sống tinh tế');
    expect(rendered.htmlContent).toContain('https://example.com/h.jpg');
    expect(rendered.htmlContent).toContain('#1F4A3E');
    expect(rendered.subpages[0].path).toBe('du-an');
  });
});
