import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import toast from 'react-hot-toast';
import { ToastCard } from '../SystemToaster';

vi.mock('react-hot-toast', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    default: {
      ...actual.default,
      dismiss: vi.fn(),
    },
  };
});

describe('SystemToaster / ToastCard', () => {
  it('hiển thị toast thành công và nút đóng gọi toast.dismiss', () => {
    render(
      <ToastCard
        t={{
          id: 't-ok',
          type: 'success',
          visible: true,
          message: 'Đã lưu thành công',
        }}
      />
    );

    expect(screen.getByRole('status')).toHaveTextContent('Đã lưu thành công');
    fireEvent.click(screen.getByRole('button', { name: 'Đóng thông báo' }));
    expect(toast.dismiss).toHaveBeenCalledWith('t-ok');
  });

  it('hiển thị toast lỗi với role="alert"', () => {
    render(
      <ToastCard
        t={{
          id: 't-err',
          type: 'error',
          visible: true,
          message: 'Không thể kết nối máy chủ',
        }}
      />
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Không thể kết nối máy chủ');
  });

  it('toast loading ẩn nút đóng; toast custom render nguyên nội dung custom', () => {
    const { rerender } = render(
      <ToastCard
        t={{
          id: 't-load',
          type: 'loading',
          visible: true,
          message: 'Đang xử lý...',
        }}
      />
    );

    expect(screen.queryByRole('button', { name: 'Đóng thông báo' })).toBeNull();

    rerender(
      <ToastCard
        t={{
          id: 't-custom',
          type: 'custom',
          visible: true,
          message: () => <div data-testid="custom-toast-body">Custom UI</div>,
        }}
      />
    );

    expect(screen.getByTestId('custom-toast-body')).toHaveTextContent('Custom UI');
  });
});
