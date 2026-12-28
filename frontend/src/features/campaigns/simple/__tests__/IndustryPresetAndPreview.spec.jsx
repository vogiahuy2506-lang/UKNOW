import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { CustomPanel } from '../ContentStep';
import { renderSampleMessageText } from '../SimpleMessagePhonePreview';

vi.mock('../../../ai/AiMessageWriter', () => ({
  default: () => <div data-testid="mock-ai-writer" />,
}));

const t = (key) => key;

describe('SimpleCampaign — IndustryPresetPicker & Live Phone Preview', () => {
  it('renderSampleMessageText thay biến {{name}} thành tên mẫu Nguyễn Minh Anh', () => {
    expect(renderSampleMessageText('Chào {{name}}, mời {{ten}} ghé shop!')).toBe(
      'Chào Nguyễn Minh Anh, mời Nguyễn Minh Anh ghé shop!'
    );
  });

  it('bấm 1 mẫu ngành điền sẵn tiêu đề (Email) + nội dung và hiện ngay trên khung xem trước điện thoại', () => {
    const patchContent = vi.fn();
    const { rerender } = render(
      <CustomPanel
        isEmail
        channel="email"
        content={{ mode: 'custom', subject: '', body: '' }}
        patchContent={patchContent}
        t={t}
        idPrefix="simple-content"
      />
    );

    expect(screen.getByTestId('simple-industry-presets')).toBeInTheDocument();
    expect(screen.getByTestId('simple-phone-preview')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('simple-preset-spa'));
    expect(patchContent).toHaveBeenCalledTimes(1);
    const patch = patchContent.mock.calls[0][0];
    expect(patch.subject).toContain('{{name}}');
    expect(patch.body).toContain('{{name}}');

    rerender(
      <CustomPanel
        isEmail
        channel="email"
        content={{ mode: 'custom', subject: patch.subject, body: patch.body }}
        patchContent={patchContent}
        t={t}
        idPrefix="simple-content"
      />
    );

    const preview = screen.getByTestId('simple-phone-preview');
    expect(preview.textContent).toContain('Nguyễn Minh Anh');
    expect(preview.textContent).not.toContain('Chào {{name}}');
  });
});
