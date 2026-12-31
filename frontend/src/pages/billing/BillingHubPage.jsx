import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { HiOutlineCurrencyDollar, HiOutlineTag, HiOutlineClipboardList } from 'react-icons/hi';
import PageHeader from '../../components/common/PageHeader';
import { appPath } from '../../utils/hostMode';
import { shouldHideExternalBilling } from '../../utils/nativePlatform';
import { useI18n } from '../../i18n';
import { useAuthStore } from '../../stores/authStore';
import { useUpgradeModalStore } from '../../stores/upgradeModalStore';
import { getMyProfile } from '../../features/auth/services/authApi.service';
import PlanSection from '../../features/billing/PlanSection';
import SavedInvoiceProfileSection from '../../features/billing/SavedInvoiceProfileSection';
import OrderHistoryTab from '../../features/billing/OrderHistoryTab';
import ResourceLocksTab from '../../features/billing/ResourceLocksTab';

const BillingHubPage = () => {
  const { t } = useI18n();
  const [searchParams] = useSearchParams();
  const syncBillingFromProfile = useAuthStore((s) => s.syncBillingFromProfile);
  const openUpgradeModal = useUpgradeModalStore((s) => s.openUpgradeModal);
  const user = useAuthStore((s) => s.user);
  const isUserAdmin = user?.role === 'user';
  const [profileData, setProfileData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const tabParam = searchParams.get('tab');
  const initialTab = tabParam === 'locks' || tabParam === 'orders' ? tabParam : 'overview';
  const [activeTab, setActiveTab] = useState(initialTab);

  useEffect(() => {
    const tab = searchParams.get('tab');
    if (tab === 'locks' || tab === 'orders' || tab === 'overview') {
      setActiveTab(tab);
    }
  }, [searchParams]);

  useEffect(() => {
    let cancelled = false;

    // MainLayout gọi GET /users/profile (fetchAiCredits) đúng lúc trang này cũng
    // gọi. Interceptor gộp request trong services/api.js huỷ request trùng URL
    // đang bay, nên khi mở thẳng /app/billing thì lần tải đầu bị huỷ oan và
    // trang báo "Không tải được thông tin gói" dù API vẫn trả 200. Thử lại một
    // nhịp là qua; sửa gốc nằm ở interceptor — nên dùng chung promise đang bay
    // thay vì huỷ cái cũ.
    const loadProfile = async () => {
      for (let attempt = 0; ; attempt += 1) {
        try {
          return await getMyProfile();
        } catch (err) {
          if (cancelled || err?.code !== 'ERR_CANCELED' || attempt >= 2) throw err;
          await new Promise((resolve) => { setTimeout(resolve, 300); });
        }
      }
    };

    (async () => {
      setIsLoading(true);
      setError('');
      try {
        const response = await loadProfile();
        const nextProfile = response?.data || null;
        if (cancelled || !nextProfile) return;
        setProfileData(nextProfile);
        syncBillingFromProfile(nextProfile);
      } catch (err) {
        if (!cancelled) {
          setError(err?.response?.data?.message || t('billingHub.loadFailed'));
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [syncBillingFromProfile, t]);

  if (isLoading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center text-sm text-slate-500 dark:text-dk-text2">
        {t('common.loading')}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        icon={HiOutlineClipboardList}
        title={t('billingHub.title')}
        subtitle={t('billingHub.subtitle')}
      />

      {error && (
        <p className="rounded-lg border border-red-100 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 px-3 py-2 text-sm text-red-600 dark:text-red-400">{error}</p>
      )}

      <div className="inline-flex items-center gap-1 p-1 rounded-full bg-[#F4EFE6] dark:bg-dk-raised border border-[#E5DDD0] dark:border-dk-border">
        {[
          { key: 'overview', label: t('billingHub.tabOverview') },
          { key: 'locks', label: t('billingHub.tabLocks') },
          { key: 'orders', label: t('billingHub.tabOrders') },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveTab(tab.key)}
            className={`px-4 py-1.5 rounded-full text-xs sm:text-sm font-semibold transition-colors ${
              activeTab === tab.key
                ? 'bg-[#E85A1B] text-white dark:bg-orange-500'
                : 'text-[#66625B] dark:text-dk-text2 hover:text-[#2C2825] dark:hover:text-dk-text'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'orders' ? (
        <OrderHistoryTab isUserAdmin={isUserAdmin} t={t} />
      ) : activeTab === 'locks' ? (
        <ResourceLocksTab t={t} />
      ) : (
        <div className="space-y-6">
          <PlanSection data={profileData} t={t} />
          <SavedInvoiceProfileSection />

          {/* Warm Sunlit Upgrade / Topup Strip — ẩn nút mua ngoài khi chạy trong iOS App Store shell (Guideline 3.1.1) */}
          {shouldHideExternalBilling() ? (
            <div className="rounded-3xl bg-[#FFF7ED] dark:bg-dk-surface border border-[#F5CBB6] dark:border-dk-border p-6 text-[#2C2825] dark:text-dk-text">
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#E85A1B] dark:text-orange-400 mb-1">
                QUẢN LÝ GÓI DỊCH VỤ
              </p>
              <p className="text-sm text-[#6B645C] dark:text-dk-text2 leading-relaxed">
                Bạn có thể xem toàn bộ hạn mức đang dùng tại đây. Để thay đổi gói hoặc gia hạn, vui lòng truy cập tài khoản của bạn trên trình duyệt web FounderAI.
              </p>
            </div>
          ) : (
            <div className="rounded-3xl bg-[#FFF7ED] dark:bg-dk-surface border border-[#F5CBB6] dark:border-dk-border p-6 sm:p-7 text-[#2C2825] dark:text-dk-text flex flex-col md:flex-row md:items-center justify-between gap-5">
              <div className="max-w-lg">
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#E85A1B] dark:text-orange-400 mb-1.5">
                  MỞ RỘNG HẠN MỨC LINH HOẠT
                </p>
                <h3 className="font-editorial text-xl sm:text-2xl font-semibold text-[#2C2825] dark:text-dk-text">
                  Cần thêm lượt gửi Zalo, AI credit hoặc kênh mới?
                </h3>
                <p className="text-xs sm:text-sm text-[#6B645C] dark:text-dk-text2 mt-1">
                  Mua thêm đúng phần bạn cần mà không phải đổi gói, hoặc nâng gói bất kỳ lúc nào.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <Link
                  to={appPath('/topup')}
                  className="inline-flex items-center justify-center gap-2 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] px-5 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-sm transition-colors"
                >
                  <HiOutlineCurrencyDollar className="h-4 w-4" />
                  {t('billingHub.ctaTopup')}
                </Link>
                <button
                  type="button"
                  onClick={() => openUpgradeModal()}
                  className="inline-flex items-center justify-center gap-2 rounded-full border border-[#E5DDD0] dark:border-dk-border bg-white dark:bg-dk-raised hover:bg-[#FBF8F3] dark:hover:bg-dk-strong px-5 py-2.5 text-xs sm:text-sm font-semibold text-[#2C2825] dark:text-dk-text transition-colors"
                >
                  <HiOutlineTag className="h-4 w-4 text-[#E85A1B]" />
                  {t('billingHub.ctaUpgrade')}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default BillingHubPage;
