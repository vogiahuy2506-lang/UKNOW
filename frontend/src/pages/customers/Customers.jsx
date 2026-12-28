import { Link, useSearchParams } from 'react-router-dom';
import { HiOutlinePaperAirplane, HiOutlineUsers } from 'react-icons/hi';
import { useI18n } from '../../i18n';
import PageContainer from '../../components/common/PageContainer';
import AllCustomersTab from '../../features/customers/components/AllCustomersTab';
import CampaignListTab from '../../features/customers/components/CampaignListTab';
import { appPath } from '../../utils/hostMode';

const TABS = ['all', 'campaigns'];

/**
 * `/app/customers` — hai cách xem khách: "Tất cả khách" (mặc định, toàn bộ khách của không gian làm việc)
 * và "Theo chiến dịch" (chọn chiến dịch → `/app/customers/:campaignId`). Tab nằm trên URL (`?tab=campaigns`)
 * để F5 / chia sẻ link giữ nguyên.
 */
const Customers = () => {
  const { t } = useI18n();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = TABS.includes(searchParams.get('tab')) ? searchParams.get('tab') : 'all';

  const selectTab = (key) => {
    setSearchParams(key === 'all' ? {} : { tab: key }, { replace: true });
  };

  return (
    <PageContainer
      icon={HiOutlineUsers}
      title={t('customers.title')}
      subtitle={t('customers.subtitle')}
      actions={(
        <Link
          to={appPath('/campaigns/simple')}
          className="inline-flex items-center gap-1.5 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] px-4 py-2 text-xs sm:text-sm font-semibold text-white shadow-sm transition-colors"
        >
          <HiOutlinePaperAirplane className="h-4 w-4 rotate-45" aria-hidden="true" />
          Gửi tin cho khách
        </Link>
      )}
    >
      <div className="flex gap-1 border-b border-slate-200 dark:border-dk-border" role="tablist">
        {TABS.map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => selectTab(key)}
            className={`-mb-px border-b-2 px-4 py-2 text-sm font-semibold transition-colors ${
              tab === key
                ? 'border-orange-500 text-orange-600 dark:text-orange-400'
                : 'border-transparent text-slate-500 dark:text-dk-text2 hover:text-slate-700 dark:hover:text-dk-text'
            }`}
          >
            {t(`customers.tabs.${key}`)}
          </button>
        ))}
        <Link
          to={appPath('/landing-leads')}
          className="-mb-px border-b-2 border-transparent px-4 py-2 text-sm font-semibold text-slate-500 dark:text-dk-text2 hover:text-[#E85A1B] transition-colors whitespace-nowrap"
        >
          Khách từ Biểu mẫu / Landing →
        </Link>
      </div>
      {tab === 'all' ? <AllCustomersTab /> : <CampaignListTab />}
    </PageContainer>
  );
};

export default Customers;
