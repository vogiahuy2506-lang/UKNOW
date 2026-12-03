import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const mockQuery = jest.fn();
jest.unstable_mockModule('../../../config/database.js', () => ({
  default: { query: mockQuery },
}));

const { getWebsiteTrafficStats } = await import('../adminTraffic.service.js');

describe('adminTraffic.service', () => {
  beforeEach(() => {
    mockQuery.mockReset();
  });

  it('aggregates summary, deltas, dailySeries, topPages, topSources, topReferrers and devices', async () => {
    mockQuery
      .mockResolvedValueOnce({
        rows: [{
          views: 120,
          unique_visitors: 80,
          clicks: 24,
          submits: 6,
          prev_views: 100,
          prev_unique_visitors: 64,
          prev_clicks: 20,
        }],
      })
      .mockResolvedValueOnce({
        rows: [{ day: '2026-12-01', views: 50, unique_visitors: 35, clicks: 10 }],
      })
      .mockResolvedValueOnce({
        rows: [{ slug: 'l', views: 90, unique_visitors: 60, clicks: 20 }],
      })
      .mockResolvedValueOnce({
        rows: [{ source: 'facebook', medium: 'paid', campaign: 'zoom', views: 60, unique_visitors: 45 }],
      })
      .mockResolvedValueOnce({
        rows: [{ referrer: 'https://facebook.com', views: 40 }],
      })
      .mockResolvedValueOnce({
        rows: [
          { device: 'mobile', views: 75 },
          { device: 'desktop', views: 45 },
        ],
      });

    const data = await getWebsiteTrafficStats({ days: 7 });

    expect(data.days).toBe(7);
    expect(data.summary).toEqual({
      views: 120,
      viewsDelta: 20,
      uniqueVisitors: 80,
      uniqueVisitorsDelta: 25,
      clicks: 24,
      clicksDelta: 20,
      submits: 6,
      ctr: 20,
    });
    expect(data.dailySeries).toHaveLength(1);
    expect(data.topPages[0]).toEqual({ slug: 'l', views: 90, uniqueVisitors: 60, clicks: 20 });
    expect(data.topSources[0].source).toBe('facebook');
    expect(data.topReferrers[0].referrer).toBe('https://facebook.com');
    expect(data.devices).toEqual([
      { device: 'mobile', views: 75 },
      { device: 'desktop', views: 45 },
    ]);
  });
});
