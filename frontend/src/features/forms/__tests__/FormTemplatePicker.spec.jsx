import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { I18nProvider } from '../../../i18n';
import FormTemplatePicker from '../components/FormTemplatePicker';

vi.mock('../services/formAdminApi.service', () => ({
  aiDraftForm: vi.fn(),
}));

const renderPicker = (props = {}) => {
  const onSelect = vi.fn();
  const onAiDraft = vi.fn();
  const onBack = vi.fn();
  const utils = render(
    <I18nProvider>
      <FormTemplatePicker onSelect={onSelect} onAiDraft={onAiDraft} onBack={onBack} {...props} />
    </I18nProvider>
  );
  return { onSelect, onAiDraft, onBack, ...utils };
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('FormTemplatePicker — quy trình 2 lối đi (Thủ công 3 bước vs AI 1 Prompt)', () => {
  it('màn đầu hiển thị đủ 2 lối đi (Thủ công & AI), nút quay lại và thanh mở nhanh 5 mẫu', () => {
    const { onBack } = renderPicker();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Tạo Biểu mẫu mới');
    expect(screen.getByTestId('choose-mode-manual')).toBeInTheDocument();
    expect(screen.getByTestId('choose-mode-ai')).toBeInTheDocument();

    for (const id of ['consult', 'booking', 'payment', 'survey', 'blank']) {
      expect(screen.getByTestId(`form-template-${id}`)).toBeInTheDocument();
    }

    fireEvent.click(screen.getByRole('button', { name: /Quay về danh sách Biểu mẫu/i }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('nhân viên (isEmployee=true) bị khoá mẫu thu tiền VietQR và có câu giải thích', () => {
    renderPicker({ isEmployee: true });
    expect(screen.getByTestId('form-template-payment')).toBeDisabled();
    expect(screen.getByText(/Chỉ chủ tài khoản đổi được thông tin nhận tiền/i)).toBeInTheDocument();
  });

  it('lối đi Thủ công đi đủ 3 bước và đổ bản nháp vào onAiDraft', () => {
    const { onAiDraft } = renderPicker();
    fireEvent.click(screen.getByTestId('choose-mode-manual'));
    expect(screen.getByText(/Bước 1 \/ 3/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Tiếp tục/i }));
    expect(screen.getByText(/Bước 2 \/ 3/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Tiếp tục/i }));
    expect(screen.getByText(/Bước 3 \/ 3/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Tạo biểu mẫu & mở trình sửa/i }));
    expect(onAiDraft).toHaveBeenCalledTimes(1);
    const draft = onAiDraft.mock.calls[0][0];
    expect(draft.fields.length).toBeGreaterThanOrEqual(2);
    expect(draft.theme?.primaryColor).toBeTruthy();
  });

  it('lối đi AI hiện 1 ô prompt duy nhất + 4 ví dụ bấm điền sẵn', () => {
    renderPicker();
    fireEvent.click(screen.getByTestId('choose-mode-ai'));
    const input = screen.getByTestId('form-ai-description');
    expect(input).toBeInTheDocument();
    expect(screen.getByTestId('form-ai-draft-submit')).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: /Đặt lịch Spa/i }));
    expect(input.value).toContain('Spa');
    expect(screen.getByTestId('form-ai-draft-submit')).not.toBeDisabled();
  });
});
