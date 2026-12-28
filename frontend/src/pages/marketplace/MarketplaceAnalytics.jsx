import { useState, useEffect } from 'react';
import {
  HiOutlineTrendingUp,
  HiOutlineTrendingDown,
  HiOutlineCurrencyDollar,
  HiOutlineShoppingBag,
  HiOutlineStar,
  HiOutlineEye,
  HiOutlineUser,
  HiOutlineChartBar,
} from 'react-icons/hi';
import PageContainer from '../../components/common/PageContainer';
import api from '../../services/api';

const MarketplaceAnalytics = () => {
  const [stats, setStats] = useState(null);
  const [topSellers, setTopSellers] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    setIsLoading(true);
    try {
      const response = await api.get('/admin/marketplace/stats');
      setStats(response.data.data);
      setTopSellers(response.data.data.topSellers || []);
    } catch (error) {
      console.error('Failed to fetch stats:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const formatNumber = (num) => {
    if (num >= 1000000) return (num / 1000000).toFixed(1) + 'M';
    if (num >= 1000) return (num / 1000).toFixed(1) + 'K';
    return num?.toString() || '0';
  };

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="animate-pulse">
          <div className="h-8 w-64 bg-gray-200 dark:bg-dk-strong rounded mb-6"></div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            {[...Array(4)].map((_, i) => (
              <div key={i} className="card p-6 h-32"></div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const publishedPercent = stats?.totalListings
    ? Math.round((stats.byStatus?.published / stats.totalListings) * 100)
    : 0;

  const avgCreditsPerListing = stats?.totalListings && stats?.totalListings > 0
    ? Math.round(stats.totalRevenue / stats.totalListings)
    : 0;

  return (
    <PageContainer
      icon={HiOutlineChartBar}
      title="Phân tích Marketplace"
      subtitle="Thống kê và insights về hoạt động marketplace"
    >

      {/* Overview Stats */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Listings */}
        <div className="card p-6">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-sm font-medium text-gray-500 dark:text-dk-text2">Tổng Listings</p>
              <p className="text-3xl font-bold text-gray-900 dark:text-dk-text mt-1">{stats?.totalListings || 0}</p>
            </div>
            <div className="p-3 bg-blue-100 dark:bg-blue-950/40 rounded-lg">
              <HiOutlineShoppingBag className="w-6 h-6 text-blue-600 dark:text-blue-400" />
            </div>
          </div>
          <div className="flex items-center gap-4 mt-4 pt-4 border-t border-gray-100 dark:border-dk-border">
            <span className="flex items-center gap-1 text-sm text-green-600 dark:text-green-400">
              <HiOutlineTrendingUp className="w-4 h-4" />
              {stats?.byStatus?.published || 0} đã đăng
            </span>
            <span className="flex items-center gap-1 text-sm text-yellow-600 dark:text-yellow-400">
              <HiOutlineTrendingDown className="w-4 h-4" />
              {stats?.byStatus?.draft || 0} nháp
            </span>
          </div>
        </div>

        {/* Total Revenue */}
        <div className="card p-6">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-sm font-medium text-gray-500 dark:text-dk-text2">Tổng Credits</p>
              <p className="text-3xl font-bold text-amber-600 dark:text-amber-400 mt-1">{formatNumber(stats?.totalRevenue || 0)}</p>
            </div>
            <div className="p-3 bg-amber-100 dark:bg-amber-950/40 rounded-lg">
              <HiOutlineCurrencyDollar className="w-6 h-6 text-amber-600 dark:text-amber-400" />
            </div>
          </div>
          <p className="text-sm text-gray-500 dark:text-dk-text2 mt-4 pt-4 border-t border-gray-100 dark:border-dk-border">
            Tổng credits giao dịch
          </p>
        </div>

        {/* Published */}
        <div className="card p-6">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-sm font-medium text-gray-500 dark:text-dk-text2">Đã Đăng</p>
              <p className="text-3xl font-bold text-green-600 dark:text-green-400 mt-1">{stats?.byStatus?.published || 0}</p>
            </div>
            <div className="p-3 bg-green-100 dark:bg-green-950/40 rounded-lg">
              <HiOutlineStar className="w-6 h-6 text-green-600 dark:text-green-400" />
            </div>
          </div>
          <div className="mt-4 pt-4 border-t border-gray-100 dark:border-dk-border">
            <div className="flex items-center justify-between text-sm mb-1">
              <span className="text-gray-500 dark:text-dk-text2">Tỷ lệ đăng</span>
              <span className="font-medium">{publishedPercent}%</span>
            </div>
            <div className="w-full bg-gray-200 dark:bg-dk-strong rounded-full h-2">
              <div
                className="bg-green-500 h-2 rounded-full transition-all"
                style={{ width: `${publishedPercent}%` }}
              ></div>
            </div>
          </div>
        </div>

        {/* Paused */}
        <div className="card p-6">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-sm font-medium text-gray-500 dark:text-dk-text2">Tạm Dừng</p>
              <p className="text-3xl font-bold text-yellow-600 dark:text-yellow-400 mt-1">{stats?.byStatus?.paused || 0}</p>
            </div>
            <div className="p-3 bg-yellow-100 dark:bg-yellow-950/40 rounded-lg">
              <HiOutlineEye className="w-6 h-6 text-yellow-600 dark:text-yellow-400" />
            </div>
          </div>
          <p className="text-sm text-gray-500 dark:text-dk-text2 mt-4 pt-4 border-t border-gray-100 dark:border-dk-border">
            Listing tạm thời không hiển thị
          </p>
        </div>
      </div>

      {/* Quick Stats Summary — Warm Editorial */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface p-6">
          <p className="text-xs font-medium text-[#78726A] dark:text-dk-text2">Trung bình credits/listing</p>
          <p className="font-editorial text-3xl font-semibold text-[#2C2825] dark:text-dk-text mt-1 tabular-nums">{avgCreditsPerListing}</p>
        </div>

        <div className="rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface p-6">
          <p className="text-xs font-medium text-[#78726A] dark:text-dk-text2">Tỷ lệ đăng thành công</p>
          <p className="font-editorial text-3xl font-semibold text-[#E85A1B] dark:text-orange-400 mt-1 tabular-nums">{publishedPercent}%</p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#E85A1B] p-6 text-white">
          <p className="text-xs font-medium text-stone-400">Top seller</p>
          <p className="font-editorial text-xl font-semibold text-white mt-1 truncate">
            {topSellers[0]?.full_name || topSellers[0]?.username || 'N/A'}
          </p>
        </div>
      </div>

      {/* Top Sellers Table */}
      <div className="card">
        <div className="px-6 py-4 border-b border-gray-200 dark:border-dk-border">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-dk-text">Top người bán</h2>
          <p className="text-sm text-gray-500 dark:text-dk-text2 mt-1">Những người bán có doanh thu cao nhất</p>
        </div>

        {topSellers.length === 0 ? (
          <div className="p-8 text-center text-gray-500 dark:text-dk-text2">
            Chưa có dữ liệu
          </div>
        ) : (
          <div className="table-container">
            <table className="table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Người bán</th>
                  <th>Số listing</th>
                  <th>Doanh thu</th>
                </tr>
              </thead>
              <tbody>
                {topSellers.map((seller, index) => (
                  <tr key={seller.id_user}>
                    <td className="text-gray-400 dark:text-dk-muted">{index + 1}</td>
                    <td>
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 bg-gray-100 dark:bg-dk-raised rounded-full flex items-center justify-center">
                          <HiOutlineUser className="w-4 h-4 text-gray-500 dark:text-dk-text2" />
                        </div>
                        <span className="font-medium">{seller.full_name || seller.username}</span>
                      </div>
                    </td>
                    <td>{seller.listing_count}</td>
                    <td>
                      <span className="text-amber-600 dark:text-amber-400 font-semibold">{seller.total_revenue} credits</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </PageContainer>
  );
};

export default MarketplaceAnalytics;
