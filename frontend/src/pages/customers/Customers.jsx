import { Link, useSearchParams } from 'react-router-dom';
import { HiOutlinePaperAirplane, HiOutlineUsers } from 'react-icons/hi';
import { useI18n } from '../../i18n';
import PageContainer from '../../components/common/PageContainer';
import AllCustomersTab from '../../features/customers/components/AllCustomersTab';
import CampaignListTab from '../../features/customers/components/CampaignListTab';
import CrmPipelineBoard from '../../features/customers/components/CrmPipelineBoard';
import SmartSegmentsPanel from '../../features/customers/components/SmartSegmentsPanel';
import { appPath } from '../../utils/hostMode';

const TABS = [
  { key: 'all', i18nKey: 'customers.tabs.all' },
  { key: 'pipeline', label: 'Phễu chốt đơn' },
  { key: 'segments', label: 'Phân khúc thông minh' },
  { key: 'campaigns', i18nKey: 'customers.tabs.campaigns' },
];
const VALID_TAB_KEYS = TABS.map((item) => item.key);

/**
 * `/app/customers` — hai cách xem khách: "Tất cả khách" (mặc định, toàn bộ khách của không gian làm việc)
 * và "Theo chiến dịch" (chọn chiến dịch → `/app/customers/:campaignId`). Tab nằm trên URL (`?tab=campaigns`)
 * để F5 / chia sẻ link giữ nguyên.
 */
const Customers = () => {
  const { t } = useI18n();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = VALID_TAB_KEYS.includes(searchParams.get('tab')) ? searchParams.get('tab') : 'all';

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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-full bg-[#F3EFE8] dark:bg-dk-raised border border-[#ECE6DC] dark:border-dk-border" role="tablist">
          {TABS.map((item) => (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={tab === item.key}
              onClick={() => selectTab(item.key)}
              className={`px-4 py-1.5 rounded-full text-xs sm:text-sm font-semibold transition-all ${
                tab === item.key
                  ? 'bg-white dark:bg-dk-surface text-[#E85A1B] dark:text-orange-400 border border-[#F5CBB6] dark:border-orange-800/60 shadow-sm'
                  : 'text-[#57514A] dark:text-dk-text2 hover:text-[#2C2825] dark:hover:text-dk-text'
              }`}
            >
              {item.i18nKey ? t(item.i18nKey) : item.label}
            </button>
          ))}
        </div>
        <Link
          to={appPath('/landing-leads')}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-semibold bg-white dark:bg-dk-surface border border-[#ECE6DC] dark:border-dk-border text-[#57514A] dark:text-dk-text2 hover:border-[#E85A1B]/50 hover:text-[#E85A1B] transition-colors whitespace-nowrap"
        >
          Khách từ Biểu mẫu / Landing →
        </Link>
      </div>
      {tab === 'all' && <AllCustomersTab />}
      {tab === 'pipeline' && <CrmPipelineBoard />}
      {tab === 'segments' && <SmartSegmentsPanel />}
      {tab === 'campaigns' && <CampaignListTab />}
    </PageContainer>
  );
};

export default Customers;
