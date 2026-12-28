import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import ChannelDisconnectBanner from './ChannelDisconnectBanner';
import zaloSettingsApiService from '../../features/settings/services/zaloSettingsApi.service';
import { useAuthStore } from '../../stores/authStore';

vi.mock('../../features/settings/services/zaloSettingsApi.service', () => ({
  default: {
    listAccounts: vi.fn(),
  },
}));

describe('ChannelDisconnectBanner', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    useAuthStore.setState({
      user: { id: 10, role: 'user', roleCode: 'user' },
      activeContext: { type: 'owner' },
    });
  });

  it('hiện cảnh báo khi có tài khoản Zalo needs_reauth và bỏ qua tài khoản logged_out', async () => {
    zaloSettingsApiService.listAccounts.mockResolvedValue({
      data: {
        data: {
          items: [
            { id: 1, displayName: 'Zalo Shop 1', status: 'needs_reauth', isActive: true },
            { id: 2, displayName: 'Zalo Cu', status: 'logged_out', isActive: true },
          ],
        },
      },
    });

    render(
      <MemoryRouter initialEntries={['/app/campaigns']}>
        <ChannelDisconnectBanner />
      </MemoryRouter>
    );

    const banner = await screen.findByTestId('channel-disconnect-banner');
    expect(banner).toHaveTextContent('Zalo Shop 1');
    expect(banner).not.toHaveTextContent('Zalo Cu');
    expect(banner).toHaveTextContent('Kết nối lại ngay');
  });

  it('ẩn banner khi đang ở trang Quản lý kênh gửi', async () => {
    zaloSettingsApiService.listAccounts.mockResolvedValue({
      data: {
        data: {
          items: [{ id: 1, displayName: 'Zalo Shop 1', status: 'disconnected', isActive: true }],
        },
      },
    });

    render(
      <MemoryRouter initialEntries={['/app/settings/channels']}>
        <ChannelDisconnectBanner />
      </MemoryRouter>
    );

    await waitFor(() => expect(zaloSettingsApiService.listAccounts).toHaveBeenCalled());
    expect(screen.queryByTestId('channel-disconnect-banner')).toBeNull();
  });

  it('không gọi API đối với admin hoặc nhân viên', async () => {
    useAuthStore.setState({
      user: { id: 1, role: 'admin', roleCode: 'admin' },
      activeContext: { type: 'owner' },
    });

    render(
      <MemoryRouter initialEntries={['/app/admin']}>
        <ChannelDisconnectBanner />
      </MemoryRouter>
    );

    expect(zaloSettingsApiService.listAccounts).not.toHaveBeenCalled();
    expect(screen.queryByTestId('channel-disconnect-banner')).toBeNull();
  });

  it('cho phép ẩn cảnh báo trong ngày', async () => {
    zaloSettingsApiService.listAccounts.mockResolvedValue({
      data: {
        data: {
          items: [{ id: 1, displayName: 'Zalo Shop 1', status: 'needs_reauth', isActive: true }],
        },
      },
    });

    render(
      <MemoryRouter initialEntries={['/app/campaigns']}>
        <ChannelDisconnectBanner />
      </MemoryRouter>
    );

    await screen.findByTestId('channel-disconnect-banner');
    fireEvent.click(screen.getByRole('button', { name: /ẩn cảnh báo/i }));
    expect(screen.queryByTestId('channel-disconnect-banner')).toBeNull();
  });
});
