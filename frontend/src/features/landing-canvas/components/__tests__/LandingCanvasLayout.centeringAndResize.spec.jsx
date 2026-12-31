import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import LandingCanvasLayout from '../LandingCanvasLayout.jsx';

vi.mock('../../../../i18n', () => ({
  useI18n: (namespace = null) => {
    const t = (key) => {
      if (namespace === 'landingCanvas.chat') {
        if (key === 'title') return 'AI Assistant';
        if (key === 'send') return 'Gửi';
        if (key === 'placeholder') return 'Mô tả thay đổi bạn muốn…';
        if (key === 'initialBadge') return 'Trợ lý AI Thiết kế Landing Page';
        if (key === 'initialTitle') return 'Bạn muốn tạo Landing Page gì hôm nay?';
        if (key === 'generatePage') return 'Tạo trang';
        if (key === 'quickPicks.saas.name') return 'SaaS / Phần mềm';
        if (key === 'quickPicks.course.name') return 'Khóa học online';
        if (key === 'pasteHtml') return 'Dán mã HTML';
        if (key === 'templateGallery') return 'Thư viện mẫu';
      }
      return namespace ? `${namespace}.${key}` : key;
    };
    if (namespace) return t;
    return { t, locale: 'vi' };
  },
}));

vi.mock('../../landing-pages/services/landingPagesAdminApi.service.js', () => ({
  generateLandingHtmlWithAi: vi.fn(),
  editLandingHtmlWithAi: vi.fn(),
}));

vi.mock('../../../storage/useStorageQuota', () => ({
  default: () => ({ usage: null }),
}));

vi.mock('../../../storage/storageEvents', () => ({
  notifyStorageQuotaRefresh: vi.fn(),
}));

describe('LandingCanvasLayout — Centered Chat & Resizable Panel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('khi form.htmlContent rỗng và chưa có tin nhắn → hiển thị giao diện studio ở giữa trang', () => {
    const form = { title: 'Trang mới', htmlContent: '', slug: 'trang-moi' };
    const setForm = vi.fn();

    render(
      <LandingCanvasLayout
        form={form}
        setForm={setForm}
        editingId={null}
        saving={false}
        onClose={vi.fn()}
        onSave={vi.fn()}
        activeModalTab={null}
        onOpenSettingTab={vi.fn()}
        onOpenTemplateGallery={vi.fn()}
        onOpenVisualEditor={vi.fn()}
        onOpenVersionHistory={vi.fn()}
        onOpenSaveTemplate={vi.fn()}
        onOpenImportHtml={vi.fn()}
      />
    );

    // Kiểm tra màn hình khởi tạo 30 giây thân thiện cho người low-tech
    expect(screen.getByText('Tạo trang đẹp trong 30 giây')).toBeDefined();
    expect(screen.getByText('Bạn muốn tạo trang bán hàng cho sản phẩm nào?')).toBeDefined();
    expect(screen.getByText('Tạo trang ngay')).toBeDefined();
    expect(screen.getByText('Bán sản phẩm / dịch vụ')).toBeDefined();
    expect(screen.getByText('Hoặc chọn từ mẫu có sẵn')).toBeDefined();
    expect(screen.getByText('Nhập mã HTML có sẵn')).toBeDefined();
  });

  it('khi form.htmlContent đã có nội dung → lùi về bên trái, xuất hiện thanh resizer và khu vực preview', () => {
    const form = {
      title: 'Trang đã có nội dung',
      htmlContent: '<div><h1>Trang giới thiệu sản phẩm</h1></div>',
      slug: 'trang-da-co-noi-dung',
    };
    const setForm = vi.fn();

    render(
      <LandingCanvasLayout
        form={form}
        setForm={setForm}
        editingId="lp-123"
        saving={false}
        onClose={vi.fn()}
        onSave={vi.fn()}
        activeModalTab={null}
        onOpenSettingTab={vi.fn()}
        onOpenTemplateGallery={vi.fn()}
        onOpenVisualEditor={vi.fn()}
        onOpenVersionHistory={vi.fn()}
        onOpenSaveTemplate={vi.fn()}
        onOpenImportHtml={vi.fn()}
      />
    );

    // Không còn màn hình khởi tạo giữa trang
    expect(screen.queryByText('Bạn muốn tạo trang bán hàng cho sản phẩm nào?')).toBeNull();

    // Xuất hiện 2 tab tinh gọn bên trái: Nội dung & Màu · Nhờ AI sửa
    expect(screen.getByText('Nội dung & Màu')).toBeDefined();
    expect(screen.getAllByText('Nhờ AI sửa').length).toBeGreaterThan(0);

    // Xuất hiện thanh resizer phân cách
    const resizer = screen.getByRole('separator');
    expect(resizer).toBeDefined();
    expect(resizer.getAttribute('title')).toContain('Kéo để thay đổi kích thước khung chat');
  });

  it('thanh resizer cho phép kéo thay đổi độ rộng và lưu vào localStorage', () => {
    const form = {
      title: 'Trang test kéo',
      htmlContent: '<p>Nội dung trang</p>',
      slug: 'trang-test-keo',
    };

    render(
      <LandingCanvasLayout
        form={form}
        setForm={vi.fn()}
        editingId="lp-999"
        saving={false}
        onClose={vi.fn()}
        onSave={vi.fn()}
        activeModalTab={null}
        onOpenSettingTab={vi.fn()}
        onOpenTemplateGallery={vi.fn()}
        onOpenVisualEditor={vi.fn()}
        onOpenVersionHistory={vi.fn()}
        onOpenSaveTemplate={vi.fn()}
        onOpenImportHtml={vi.fn()}
      />
    );

    const resizer = screen.getByRole('separator');

    // Giả lập mousedown, mousemove, mouseup
    fireEvent.mouseDown(resizer, { preventDefault: vi.fn() });
    fireEvent.mouseMove(window, { clientX: 520 });
    fireEvent.mouseUp(window);

    // Giá trị được lưu vào localStorage
    const savedWidth = localStorage.getItem('founder_ai_landing_canvas_chat_width');
    expect(savedWidth).toBeDefined();

    // Double click để reset về mặc định 320
    fireEvent.doubleClick(resizer);
    expect(localStorage.getItem('founder_ai_landing_canvas_chat_width')).toBe('320');
  });

  it('khi lùi vào bên trái (form đã có nội dung) → tự động dispatch app:collapse-sidebar', () => {
    const collapseSpy = vi.fn();
    window.addEventListener('app:collapse-sidebar', collapseSpy);

    const form = {
      title: 'Trang có sẵn nội dung',
      htmlContent: '<div>Nội dung</div>',
      slug: 'trang-co-san',
    };

    render(
      <LandingCanvasLayout
        form={form}
        setForm={vi.fn()}
        editingId="lp-888"
        saving={false}
        onClose={vi.fn()}
        onSave={vi.fn()}
        activeModalTab={null}
        onOpenSettingTab={vi.fn()}
        onOpenTemplateGallery={vi.fn()}
        onOpenVisualEditor={vi.fn()}
        onOpenVersionHistory={vi.fn()}
        onOpenSaveTemplate={vi.fn()}
        onOpenImportHtml={vi.fn()}
      />
    );

    expect(collapseSpy).toHaveBeenCalled();
    window.removeEventListener('app:collapse-sidebar', collapseSpy);
  });
});
