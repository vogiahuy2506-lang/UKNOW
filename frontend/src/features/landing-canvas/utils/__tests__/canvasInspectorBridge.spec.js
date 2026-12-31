import { describe, it, expect } from 'vitest';
import {
  INSPECTOR_BRIDGE_SCRIPT,
  applyInspectorPatchToHtml,
} from '../canvasInspectorBridge.js';

describe('canvasInspectorBridge', () => {
  it('chứa postMessage an toàn để chọn phần tử và sửa chữ trực tiếp', () => {
    expect(INSPECTOR_BRIDGE_SCRIPT).toContain('founderai:el-select');
    expect(INSPECTOR_BRIDGE_SCRIPT).toContain('founderai:inline-text-edit');
  });

  it('cập nhật chữ, link href và inline style vào HTML chính xác', () => {
    const html = '<section><a href="/old" class="cta-btn">Đăng ký ngay</a><img src="/old.png" /></section>';
    const patchedLink = applyInspectorPatchToHtml(
      html,
      { tag: 'a', text: 'Đăng ký ngay', href: '/old' },
      { text: 'Xem bảng giá', href: '/bang-gia', backgroundColor: '#E85A1B', borderRadius: '999px' }
    );
    expect(patchedLink).toContain('Xem bảng giá');
    expect(patchedLink).toContain('href="/bang-gia"');
    expect(patchedLink).toContain('background-color:#E85A1B');
    expect(patchedLink).toContain('border-radius:999px');

    const patchedImg = applyInspectorPatchToHtml(
      patchedLink,
      { tag: 'img', src: '/old.png' },
      { src: 'https://cdn.founderai.biz/hero.jpg' }
    );
    expect(patchedImg).toContain('https://cdn.founderai.biz/hero.jpg');
  });
});
