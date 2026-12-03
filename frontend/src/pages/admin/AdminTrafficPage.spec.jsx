import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../../i18n';
import AdminTrafficPage from './AdminTrafficPage';

const { mockGetTraffic } = vi.hoisted(() => ({ mockGetTraffic: vi.fn() }));

vi.mock('../../features/admin/services/adminStatsApi.service', () => ({
  default: { getTraffic: mockGetTraffic },
}));

vi.mock('recharts', () => {
  const Passthrough = ({ children }) => <div>{children}</div>;
  return {
    ResponsiveContainer: Passthrough,
    AreaChart: ({ data, children }) => <div data-testid="traffic-area-chart" data-points={data.length}>{children}</div>,
    Area: () => null,
    XAxis: () => null,
    YAxis: () => null,
    CartesianGrid: () => null,
    Tooltip: () => null,
  };
});

describe('AdminTrafficPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetTraffic.mockResolvedValue({
      data: {
        data: {
          days: 30,
          summary: {
            views: 1500,
            viewsDelta: 25,
            uniqueVisitors: 920,
            uniqueVisitorsDelta: 15,
            clicks: 210,
            clicksDelta: 10,
            submits: 45,
            ctr: 14,
          },
          dailySeries: [
            { day: '2026-12-01', views: 500, uniqueVisitors: 300, clicks: 70 },
          ],
          topPages: [{ slug: 'l', views: 1200, uniqueVisitors: 750, clicks: 180 }],
          topSources: [{ source: 'facebook', medium: 'paid', campaign: 'zoom', views: 800, uniqueVisitors: 500 }],
          topReferrers: [{ referrer: 'https://facebook.com', views: 600 }],
          devices: [
            { device: 'mobile', views: 1000 },
            { device: 'desktop', views: 500 },
          ],
        },
      },
    });
  });

  it('renders traffic KPIs, chart, top pages and UTM sources', async () => {
    render(
      <MemoryRouter>
        <I18nProvider>
          <AdminTrafficPage />
        </I18nProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('1.500')).toBeInTheDocument());
    expect(screen.getByText('920')).toBeInTheDocument();
    expect(screen.getByTestId('traffic-area-chart')).toHaveAttribute('data-points', '1');
    expect(screen.getByText('Trang chủ (founderai.biz)')).toBeInTheDocument();
    expect(screen.getByText('facebook')).toBeInTheDocument();
    expect(screen.getByText('Mobile')).toBeInTheDocument();
  });
});
