import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useI18n } from '../../i18n';
import PageHeader from '../../components/common/PageHeader';
import MessagingWorkspaceTabs from '../../features/campaigns/components/MessagingWorkspaceTabs';
import {
  HiOutlinePlus,
  HiOutlineSearch,
  HiOutlineDotsVertical,
  HiOutlinePlay,
  HiOutlinePause,
  HiOutlineTrash,
  HiOutlinePencil,
  HiOutlineDuplicate,
  HiOutlineMail,
  HiOutlineChat,
  HiOutlineCheckCircle,
  HiOutlineXCircle,
  HiOutlineShoppingBag,
  HiOutlineClock,
  HiOutlineEye,
  HiOutlineRefresh,
  HiOutlineViewList,
  HiOutlineUserGroup,
  HiOutlinePencilAlt,
  HiOutlineX,
  HiCheck,
  HiOutlineChevronLeft,
  HiOutlineChevronRight,
  HiOutlineCalendar,
  HiOutlineSparkles,
  HiOutlinePaperAirplane,
} from 'react-icons/hi';
import { FaTelegramPlane, FaWhatsapp } from 'react-icons/fa';
import { getCampaignTypeMeta } from '../../utils/campaignTypeDisplay';
import {
  formatCampaignDateTime,
  formatCampaignDateTimeShort,
  formatCampaignDateShort,
} from '../../features/campaigns/utils/campaignDateTime.helpers';
import { getActiveRunPause, getRunPauseI18nKey } from '../../features/campaigns/utils/campaignQuotaPause.helpers';
import { formatDeliveryFailureReason } from '../../features/campaigns/utils/deliveryFailureReason.helpers';
import { useAuthStore } from '../../stores/authStore';
import { useChannelAvailability } from '../../hooks/queries/useChannelAvailability';
import ChannelUnavailableModal from '../../components/common/ChannelUnavailableModal';
import ChannelLockBadge from '../../components/common/ChannelLockBadge';
import campaignApiService from '../../features/campaigns/services/campaignApi.service';
import CampaignMarketplaceModal from '../../components/campaigns/CampaignMarketplaceModal';
import CampaignCalendarView from '../../features/campaigns/components/CampaignCalendarView';
import CampaignShareModal from '../../features/campaigns/components/CampaignShareModal';
import CampaignDuplicateModal from '../../features/campaigns/components/CampaignDuplicateModal';
import useCampaignRunController from '../../features/campaigns/hooks/useCampaignRunController';
import useCampaignRunDerivedData from '../../features/campaigns/hooks/useCampaignRunDerivedData';
import CampaignRunLogsPanel from '../../features/campaigns/components/CampaignRunLogsPanel';
import CampaignRunModals from '../../features/campaigns/components/CampaignRunModals';
import CampaignSchedulesTable from '../../features/campaigns/components/CampaignSchedulesTable';
import CreateMethodModal from '../../features/campaigns/simple/CreateMethodModal';
import CampaignTestSendModal from '../../features/campaigns/components/CampaignTestSendModal';

/**
 * Xác định chiến dịch có đang chạy hay không dựa trên số lượt chạy đang thực thi.
 *
 * Luồng hoạt động:
 * 1. Ép kiểu `runningCount` về number để tránh lệch kiểu dữ liệu từ API.
 * 2. Trả về `true` khi số lượt chạy > 0, ngược lại trả về `false`.
 *
 * @param {object} campaign Dữ liệu chiến dịch đang hiển thị trong bảng.
 * @returns {boolean} Trạng thái chiến dịch có đang chạy hay không.
 */
const isCampaignCurrentlyRunning = (campaign) => Number(campaign?.runningCount || 0) > 0;

// Nút biểu tượng (Lên lịch / Nhật ký) trong cột Hành động. KHÔNG dùng `.btn`: index.css định nghĩa
// `.btn` SAU `@tailwind utilities` nên padding/cỡ chữ của nó thắng `px-3 text-xs` ở cùng độ ưu tiên.
const ROW_ICON_BUTTON_BASE_CLASS =
  'inline-flex items-center justify-center w-9 h-9 md:w-8 md:h-8 rounded-lg border transition-colors';
const ROW_ICON_BUTTON_IDLE_CLASS =
  'bg-white dark:bg-dk-surface text-slate-600 dark:text-dk-text border-slate-300 dark:border-dk-border/80 hover:bg-slate-50 dark:hover:bg-dk-raised';
const ROW_ICON_BUTTON_CLASS = `${ROW_ICON_BUTTON_BASE_CLASS} ${ROW_ICON_BUTTON_IDLE_CLASS}`;

const Campaigns = () => {
  const { t } = useI18n();
  const user = useAuthStore((state) => state.user);
  const activeContext = useAuthStore((state) => state.activeContext) || user?.activeContext;
  const isAdmin = String(user?.roleCode || '').trim().toLowerCase() === 'admin';
  const isOwner = !activeContext || activeContext.type === 'self';
  const canRun = activeContext?.type !== 'employee' || activeContext?.permissions?.campaigns_run === true;
  const canEditSchedules = activeContext?.type !== 'employee' || activeContext?.permissions?.campaigns_create === true;

  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();

  const rawTab = searchParams.get('tab');
  const activeTab = rawTab === 'schedules' ? 'schedules' : rawTab === 'calendar' ? 'calendar' : 'campaigns';
  const rawStateParam = searchParams.get('state') || 'all';
  const stateFilter = ['all', 'running', 'scheduled', 'inactive', 'draft'].includes(rawStateParam) ? rawStateParam : 'all';

  const [campaigns, setCampaigns] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, total: 0, totalPages: 1 });
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [originTab, setOriginTab] = useState('self_created'); // 'self_created' | 'marketplace_purchased' | 'shared_with_me'
  const [scheduledCampaignSearch, setScheduledCampaignSearch] = useState('');
  const [activeMenu, setActiveMenu] = useState(null);
  const [menuPosition, setMenuPosition] = useState({ top: 0, left: 0 });
  const menuButtonRefs = useRef({});
  const [duplicateModal, setDuplicateModal] = useState({ show: false, campaign: null });
  const [showCreateModal, setShowCreateModal] = useState(false);
  // Hộp chọn cách tạo (Từng bước / Sơ đồ khối) mở từ nút "Tạo"; modal chọn loại ở trên chỉ còn là nhánh "Sơ đồ khối".
  const [showCreateMethodModal, setShowCreateMethodModal] = useState(false);
  const [testSendModal, setTestSendModal] = useState({ show: false, campaign: null });
  const [isCreatingCampaign, setIsCreatingCampaign] = useState(false);
  const [showShareModal, setShowShareModal] = useState({ show: false, campaign: null });
  const [approveModal, setApproveModal] = useState({ show: false, campaign: null });
  const [isApproving, setIsApproving] = useState(false);
  const [rejectModal, setRejectModal] = useState({ show: false, campaign: null, reason: '' });
  const [isRejecting, setIsRejecting] = useState(false);
  const [marketplaceModal, setMarketplaceModal] = useState({ show: false, campaign: null });
  const [createCampaignForm, setCreateCampaignForm] = useState({
    campaignName: '',
    campaignType: 'email',
  });
  // 11/10/2026 — KHÔNG ẩn loại chiến dịch theo gói nữa: mọi loại có kênh `visible` đều vẽ ra, loại có kênh chưa dùng được
  // (gói không có kênh / hết hạn / hết lượt) mờ + khoá, bấm mở modal giải thích + gợi ý mua. Telegram/WhatsApp chỉ ẩn khi cờ
  // HỆ THỐNG tắt (không bán được); backend cũ thiếu trường thì hook gọi GET /campaigns/channels như trước (lỗi/404 -> ẩn).
  const channelAvailability = useChannelAvailability({ fetchAdapterChannels: () => campaignApiService.getChannels(), ignoreQuota: true });
  const telegramChannelEnabled = channelAvailability.telegram.visible;
  const whatsappChannelEnabled = channelAvailability.whatsapp.visible;
  const [lockedChannelModal, setLockedChannelModal] = useState(null);

  const createCampaignChannels = [
    {
      id: 'email',
      channel: 'email',
      name: t('campaigns.email'),
      icon: HiOutlineMail,
      iconBg: 'bg-blue-50 text-blue-600 border border-blue-100/80',
      selectedIconBg: 'bg-blue-600 text-white',
      visible: true,
    },
    {
      id: 'zalo',
      channel: 'zalo',
      name: t('campaigns.zaloChannel'),
      icon: HiOutlineChat,
      iconBg: 'bg-sky-50 text-sky-600 border border-sky-100/80',
      selectedIconBg: 'bg-sky-600 text-white',
      visible: true,
    },
    {
      id: 'telegram',
      channel: 'telegram',
      name: t('campaigns.telegram'),
      icon: FaTelegramPlane,
      iconBg: 'bg-sky-50 text-sky-500 border border-sky-100/80',
      selectedIconBg: 'bg-sky-500 text-white',
      visible: telegramChannelEnabled,
    },
    {
      id: 'whatsapp',
      channel: 'whatsapp',
      name: t('campaigns.whatsapp'),
      icon: FaWhatsapp,
      iconBg: 'bg-emerald-50 text-emerald-600 border border-emerald-100/80',
      selectedIconBg: 'bg-emerald-600 text-white',
      visible: whatsappChannelEnabled,
    },
  ].filter((c) => Boolean(c.visible));

  const runController = useCampaignRunController({
    onCampaignsChanged: () => fetchCampaigns(),
  });

  const { workspaceLogs, filteredSchedules } = useCampaignRunDerivedData({
    selectedRunDetail: runController.selectedRunDetail,
    flowOrderByNodeId: runController.flowOrderByNodeId,
    schedules: runController.schedules,
    scheduledCampaignSearch,
  });

  useEffect(() => {
    fetchCampaigns();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chỉ refetch theo filter/page/origin/state
  }, [pagination.page, statusFilter, typeFilter, originTab, stateFilter]);

  useEffect(() => {
    if (!location.state?.openCreateCampaignModal) return;
    openCreateModal();
    navigate(location.pathname, { replace: true, state: {} });
    // openCreateModal giờ đọc trạng thái kênh (chọn sẵn loại dùng được) nên đổi mỗi lần vẽ; thêm vào deps sẽ chạy lại effect
    // khi chưa kịp xoá location.state. Chỉ cần chạy khi điều hướng mang cờ mở modal.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname, location.state, navigate]);

  const fetchCampaigns = async () => {
    setIsLoading(true);
    try {
      const stateQuery = stateFilter !== 'all' ? stateFilter : undefined;
      if (originTab === 'shared_with_me') {
        // Fetch shared campaigns
        const params = {
          page: pagination.page,
          limit: 10,
          ...(search && { search }),
          ...(statusFilter && { status: statusFilter }),
          ...(stateQuery && { state: stateQuery }),
        };
        const response = await campaignApiService.getSharedWithMe(params);
        setCampaigns(response.data.data.items);
        setPagination(response.data.data.pagination);
      } else {
        const params = {
          page: pagination.page,
          limit: 10,
          origin: originTab,
          ...(search && { search }),
          ...(statusFilter && { status: statusFilter }),
          ...(typeFilter && { type: typeFilter }),
          ...(stateQuery && { state: stateQuery }),
        };

        const response = await campaignApiService.getCampaigns(params);
        setCampaigns(response.data.data.items);
        setPagination(response.data.data.pagination);
      }
    } catch (error) {
      toast.error(t('campaigns.loadFailed'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleSearch = (e) => {
    e.preventDefault();
    setPagination((prev) => ({ ...prev, page: 1 }));
    fetchCampaigns();
  };

  const handleTabChange = (tabKey) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (tabKey === 'schedules') {
        next.set('tab', 'schedules');
      } else {
        next.delete('tab');
      }
      return next;
    });
    if (tabKey !== 'campaigns') {
      runController.closeCampaignLogs();
    }
  };

  const handleStateChange = (newState) => {
    setPagination((prev) => ({ ...prev, page: 1 }));
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (newState && newState !== 'all') {
        next.set('state', newState);
      } else {
        next.delete('state');
      }
      return next;
    });
  };

  const handlePublish = async (id) => {
    try {
      await campaignApiService.publishCampaign(id);
      toast.success(t('campaigns.activateSuccess'));
      fetchCampaigns();
    } catch (error) {
      // Ưu tiên lý do cụ thể từ server. Preflight trả về những câu nói rõ phải sửa gì
      // ("Chiến dịch không có node gửi tin nhắn nào."); nuốt chúng rồi hiện câu chung chung
      // khiến người dùng không biết vì sao hỏng — đúng thứ Đợt A sinh ra để chấm dứt.
      const serverMessage = String(error?.response?.data?.message || '').trim();
      toast.error(serverMessage || t('campaigns.activateFailed'));
    }
    setActiveMenu(null);
  };

  const handlePause = async (id) => {
    const selectedCampaign = campaigns.find((campaign) => Number(campaign.id) === Number(id));
    const hasRunningCampaignRun = isCampaignCurrentlyRunning(selectedCampaign);

    if (hasRunningCampaignRun) {
      toast.error(t('campaigns.runningCampaignBlock'));
      setActiveMenu(null);
      return;
    }

    try {
      await campaignApiService.pauseCampaign(id);
      toast.success(t('campaigns.pauseSuccess'));
      fetchCampaigns();
    } catch (error) {
      toast.error(t('campaigns.pauseFailed'));
    }
    setActiveMenu(null);
  };

  const handleDelete = async (id) => {
    if (!confirm(t('campaigns.confirmDelete'))) return;

    try {
      await campaignApiService.deleteCampaign(id);
      toast.success(t('campaigns.deleteSuccess'));
      fetchCampaigns();
    } catch (error) {
      toast.error(t('campaigns.deleteFailed'));
    }
    setActiveMenu(null);
  };

  const openDuplicateModal = (campaign) => {
    setDuplicateModal({ show: true, campaign });
    setActiveMenu(null);
  };

  const closeDuplicateModal = () => {
    setDuplicateModal({ show: false, campaign: null });
  };

  // Share modal handlers
  const openShareModal = (campaign) => {
    setShowShareModal({ show: true, campaign });
    setActiveMenu(null);
  };

  const closeShareModal = () => {
    setShowShareModal({ show: false, campaign: null });
  };

  const handleApprove = async () => {
    if (!approveModal.campaign) return;
    setIsApproving(true);
    try {
      await campaignApiService.approveCampaign(approveModal.campaign.id);
      toast.success(t('campaigns.approveSuccess'));
      setApproveModal({ show: false, campaign: null });
      fetchCampaigns();
    } catch (error) {
      toast.error(error.response?.data?.message || t('campaigns.approveFailed'));
    } finally {
      setIsApproving(false);
    }
  };

  const handleReject = async () => {
    if (!rejectModal.campaign) return;
    setIsRejecting(true);
    try {
      await campaignApiService.rejectCampaign(rejectModal.campaign.id, {
        reason: rejectModal.reason?.trim() || undefined,
      });
      toast.success(t('campaigns.rejectSuccess'));
      setRejectModal({ show: false, campaign: null, reason: '' });
      fetchCampaigns();
    } catch (error) {
      toast.error(error.response?.data?.message || t('campaigns.rejectFailed'));
    } finally {
      setIsRejecting(false);
    }
  };

  const openCreateModal = () => {
    // Loại mặc định = loại đầu tiên có kênh dùng được (Email khoá vì hết lượt thì chọn sẵn Zalo...); không có loại nào
    // dùng được (vd gói hết hạn) thì giữ 'email' — bấm tạo sẽ mở modal giải thích thay vì tạo.
    const firstUsable = createCampaignChannels.find((c) => channelAvailability[c.channel]?.available !== false);
    setCreateCampaignForm({
      campaignName: '',
      campaignType: firstUsable?.id || 'email',
    });
    setShowCreateModal(true);
  };

  const closeCreateModal = () => {
    setShowCreateModal(false);
  };

  const openCreateMethodModal = () => setShowCreateMethodModal(true);
  const closeCreateMethodModal = () => setShowCreateMethodModal(false);

  const campaignBasePath = location.pathname.startsWith('/app/') ? '/app/campaigns' : '/campaigns';

  const handleAskAiCreateCampaign = () => {
    setShowCreateMethodModal(false);
    navigate('/assistant', {
      state: {
        initialPrompt:
          'Giúp mình dựng 1 chiến dịch gửi tin chăm sóc khách hàng hiệu quả. Hỏi nhanh mục tiêu và tệp khách rồi lên sẵn kịch bản để mình duyệt nhé.',
      },
    });
  };

  const handleAskAiAnalyzeCampaign = (campaign) => {
    setActiveMenu(null);
    navigate('/assistant', {
      state: {
        initialPrompt: `Phân tích giúp mình kết quả chiến dịch "${campaign.campaignName}" (ID: ${campaign.id}). Chỉ rõ lý do tin lỗi nếu có, khung giờ gửi phù hợp và viết lại giúp mình 1 phiên bản nội dung thu hút hơn.`,
      },
    });
  };

  const handleCreateStepByStep = () => {
    setShowCreateMethodModal(false);
    navigate(`${campaignBasePath}/simple`);
  };

  const handleCreateWithBlocks = () => {
    setShowCreateMethodModal(false);
    openCreateModal();
  };

  const handleCreateCampaign = async () => {
    if (!createCampaignForm.campaignName.trim()) {
      toast.error(t('campaigns.enterCampaignName'));
      return;
    }

    // Chặn tạo chiến dịch loại có kênh đang khoá (vd mọi kênh đều khoá nên loại mặc định vẫn là khoá) — nói rõ vì sao.
    const selectedType = createCampaignChannels.find((c) => c.id === createCampaignForm.campaignType);
    if (selectedType && channelAvailability[selectedType.channel]?.available === false) {
      setLockedChannelModal(selectedType.channel);
      return;
    }

    try {
      setIsCreatingCampaign(true);
      const response = await campaignApiService.createCampaign({
        campaignName: createCampaignForm.campaignName.trim(),
        description: '',
        campaignType: createCampaignForm.campaignType,
        flowJson: { nodes: [], edges: [] },
        nodes: [],
        connections: [],
      });
      const createdCampaignId = response.data?.data?.id;
      if (!createdCampaignId) {
        throw new Error(t('errors.serverError'));
      }
      setShowCreateModal(false);
      navigate(`/app/campaigns/${createdCampaignId}?tab=settings`);
      toast.success(t('campaigns.createSuccess'));
    } catch (error) {
      if (!error._upgradeToastShown) {
        toast.error(error.response?.data?.message || t('campaigns.createFailed'));
      }
    } finally {
      setIsCreatingCampaign(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <MessagingWorkspaceTabs />
      <PageHeader
        icon={HiOutlineViewList}
        title={t('campaigns.title')}
        subtitle={
          isAdmin
            ? t('campaigns.adminDescription')
            : t('campaigns.userDescription')
        }
        actions={
          activeTab === 'campaigns' && originTab === 'self_created' && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleAskAiCreateCampaign}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full border border-[#F5CBB6] dark:border-orange-800/60 bg-[#FFF4EE] dark:bg-orange-950/30 hover:bg-[#FFE9DC] dark:hover:bg-orange-950/50 text-[#E85A1B] dark:text-orange-300 text-sm font-semibold transition-colors"
                data-testid="campaigns-ask-ai-create"
              >
                <HiOutlineSparkles className="w-4 h-4" />
                <span>Nhờ AI tạo trong 30 giây</span>
              </button>
              <button
                onClick={openCreateMethodModal}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] text-white text-sm font-semibold transition-colors shrink-0"
              >
                <HiOutlinePlus className="w-4 h-4" />
                <span>{t('campaigns.create')}</span>
              </button>
            </div>
          )
        }
      />

      {/* Live Health Strip — tóm tắt tình trạng vận hành & lối tắt Theo dõi gửi tin */}
      {(() => {
        const runningTotal = campaigns.filter(
          (c) => runController.isCampaignRunningById(c.id) || isCampaignCurrentlyRunning(c)
        ).length;
        const activeSchedulesTotal = Array.isArray(runController.schedules)
          ? runController.schedules.filter((s) => s.isEnabled !== false && s.status !== 'paused').length
          : 0;
        const failedCampaignsTotal = campaigns.filter((c) => Number(c.failedCount || 0) > 0).length;
        return (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-surface px-4 py-3 text-xs">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[#57514A] dark:text-dk-text2">
              <span className="inline-flex items-center gap-2 font-medium">
                <span className={`h-2 w-2 rounded-full ${runningTotal > 0 ? 'bg-emerald-500 animate-pulse' : 'bg-[#C9BFB2] dark:bg-dk-strong'}`} />
                Đang chạy: <strong className="text-[#2C2825] dark:text-dk-text">{runningTotal}</strong>
              </span>
              <span className="inline-flex items-center gap-2 font-medium">
                <HiOutlineClock className="h-3.5 w-3.5 text-[#E85A1B]" />
                Lịch hẹn đang bật: <strong className="text-[#2C2825] dark:text-dk-text">{activeSchedulesTotal}</strong>
              </span>
              {failedCampaignsTotal > 0 && (
                <span className="inline-flex items-center gap-1.5 font-medium text-rose-600 dark:text-rose-400">
                  <span className="h-2 w-2 rounded-full bg-rose-500" />
                  Cần xem lại lỗi: <strong>{failedCampaignsTotal}</strong>
                </span>
              )}
            </div>
            <Link
              to="/delivery-monitor"
              className="inline-flex items-center gap-1 font-semibold text-[#E85A1B] hover:text-[#D14C12] dark:text-orange-400 dark:hover:text-orange-300 transition-colors"
            >
              <span>Mở bảng theo dõi gửi tin →</span>
            </Link>
          </div>
        );
      })()}

      {/* Main Tabs: Chiến dịch (?tab=campaigns) vs Lịch chạy (?tab=schedules) */}
      <div className="inline-flex flex-wrap gap-1 p-1 rounded-xl bg-[#FBF8F3] dark:bg-dk-inset border border-[#ECE6DC] dark:border-dk-border w-fit">
        <button
          type="button"
          onClick={() => handleTabChange('campaigns')}
          className={`px-3.5 py-1.5 text-xs sm:text-sm font-medium rounded-lg transition-colors flex items-center gap-2 ${
            activeTab === 'campaigns'
              ? 'bg-white dark:bg-dk-raised text-[#2C2825] dark:text-dk-text shadow-2xs border border-[#E7DFD3]/80 dark:border-dk-border'
              : 'text-[#66625B] dark:text-dk-text2 hover:text-[#2C2825] dark:hover:text-dk-text'
          }`}
        >
          <HiOutlineViewList className={`w-4 h-4 ${activeTab === 'campaigns' ? 'text-[#E85A1B]' : ''}`} aria-hidden="true" />
          <span>{t('campaigns.tabCampaigns')}</span>
        </button>
        <button
          type="button"
          onClick={() => handleTabChange('schedules')}
          className={`px-3.5 py-1.5 text-xs sm:text-sm font-medium rounded-lg transition-colors flex items-center gap-2 ${
            activeTab === 'schedules'
              ? 'bg-white dark:bg-dk-raised text-[#2C2825] dark:text-dk-text shadow-2xs border border-[#E7DFD3]/80 dark:border-dk-border'
              : 'text-[#66625B] dark:text-dk-text2 hover:text-[#2C2825] dark:hover:text-dk-text'
          }`}
        >
          <HiOutlineClock className={`w-4 h-4 ${activeTab === 'schedules' ? 'text-[#E85A1B]' : ''}`} aria-hidden="true" />
          <span>{t('campaigns.tabSchedules')}</span>
        </button>
        <button
          type="button"
          onClick={() => handleTabChange('calendar')}
          className={`px-3.5 py-1.5 text-xs sm:text-sm font-medium rounded-lg transition-colors flex items-center gap-2 ${
            activeTab === 'calendar'
              ? 'bg-white dark:bg-dk-raised text-[#2C2825] dark:text-dk-text shadow-2xs border border-[#E7DFD3]/80 dark:border-dk-border'
              : 'text-[#66625B] dark:text-dk-text2 hover:text-[#2C2825] dark:hover:text-dk-text'
          }`}
        >
          <HiOutlineCalendar className={`w-4 h-4 ${activeTab === 'calendar' ? 'text-[#E85A1B]' : ''}`} aria-hidden="true" />
          <span>Lịch gửi</span>
        </button>
      </div>

      {activeTab === 'calendar' ? (
        <CampaignCalendarView
          campaigns={campaigns}
          schedules={runController.schedules}
          onOpenScheduleDetailModal={runController.openScheduleDetailModal}
        />
      ) : activeTab === 'schedules' ? (
        <CampaignSchedulesTable
          schedules={runController.schedules}
          filteredSchedules={filteredSchedules}
          scheduledCampaignSearch={scheduledCampaignSearch}
          onScheduledCampaignSearchChange={setScheduledCampaignSearch}
          isCampaignRunningById={runController.isCampaignRunningById}
          getWeeklyDayLabel={runController.getWeeklyDayLabel}
          getWeeklyDayFromCron={runController.getWeeklyDayFromCron}
          getScheduleTypeLabel={runController.getScheduleTypeLabel}
          getScheduleStatusClassName={runController.getScheduleStatusClassName}
          getScheduleStatusLabel={runController.getScheduleStatusLabel}
          isReadonlyOnceSchedule={runController.isReadonlyOnceSchedule}
          onOpenScheduleDetailModal={runController.openScheduleDetailModal}
          onDeleteSchedule={runController.handleDeleteSchedule}
          onToggleSchedule={runController.handleToggleSchedule}
          canEdit={canEditSchedules}
        />
      ) : (
        <>
          {/* Subheader Toolbar: Origin Selector + Operational State Pills */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            {/* Origin Tabs */}
            <div className="inline-flex rounded-full bg-[#F3EFE8] dark:bg-dk-inset p-1 border border-[#ECE6DC] dark:border-dk-border shrink-0">
              <button
                type="button"
                onClick={() => {
                  setOriginTab('self_created');
                  setPagination((prev) => ({ ...prev, page: 1 }));
                }}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all ${
                  originTab === 'self_created'
                    ? 'bg-white dark:bg-dk-surface text-[#E85A1B] dark:text-orange-400 border border-[#F5CBB6] dark:border-orange-800/60 shadow-sm'
                    : 'text-[#57514A] dark:text-dk-text2 hover:text-[#2C2825] dark:hover:text-dk-text'
                }`}
              >
                {t('campaigns.selfCreated') || 'Tự tạo'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setOriginTab('marketplace_purchased');
                  setPagination((prev) => ({ ...prev, page: 1 }));
                }}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all ${
                  originTab === 'marketplace_purchased'
                    ? 'bg-white dark:bg-dk-surface text-[#E85A1B] dark:text-orange-400 border border-[#F5CBB6] dark:border-orange-800/60 shadow-sm'
                    : 'text-[#57514A] dark:text-dk-text2 hover:text-[#2C2825] dark:hover:text-dk-text'
                }`}
              >
                {t('campaigns.purchased') || 'Đã mua từ Marketplace'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setOriginTab('shared_with_me');
                  setPagination((prev) => ({ ...prev, page: 1 }));
                }}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all ${
                  originTab === 'shared_with_me'
                    ? 'bg-white dark:bg-dk-surface text-[#E85A1B] dark:text-orange-400 border border-[#F5CBB6] dark:border-orange-800/60 shadow-sm'
                    : 'text-[#57514A] dark:text-dk-text2 hover:text-[#2C2825] dark:hover:text-dk-text'
                }`}
              >
                {t('campaigns.sharedWithMe') || 'Được chia sẻ'}
              </button>
            </div>

            {/* Operational State Filter Pills (?state=) */}
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { key: 'all', label: t('campaigns.operationAll') },
                { key: 'running', label: t('campaigns.operationRunning'), dot: 'bg-emerald-500' },
                { key: 'scheduled', label: t('campaigns.operationScheduled'), dot: 'bg-blue-500' },
                { key: 'inactive', label: t('campaigns.operationInactive'), dot: 'bg-amber-500' },
                { key: 'draft', label: t('campaigns.operationDraft'), dot: 'bg-slate-400' },
              ].map((item) => {
                const isSelected = stateFilter === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => handleStateChange(item.key)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs transition-all ${
                      isSelected
                        ? 'bg-[#E85A1B] text-white shadow-sm font-semibold'
                        : 'bg-white dark:bg-dk-surface hover:bg-[#FBF8F3] dark:hover:bg-dk-raised text-[#57514A] dark:text-dk-text2 hover:text-[#2C2825] dark:hover:text-dk-text font-medium border border-[#ECE6DC] dark:border-dk-border/60'
                    }`}
                  >
                    {item.dot && !isSelected && (
                      <span className={`w-1.5 h-1.5 rounded-full ${item.dot}`} aria-hidden="true" />
                    )}
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Filters Bar: Search + Status + Type in a single neat row */}
          <div className="rounded-2xl border border-[#ECE6DC] dark:border-dk-border/90 bg-white dark:bg-dk-surface p-3.5 shadow-sm flex flex-col md:flex-row items-stretch md:items-center gap-3">
            {/* Search */}
            <form onSubmit={handleSearch} className="flex-1 min-w-[200px]">
              <div className="relative flex items-center">
                <span className="absolute left-3.5 flex items-center text-[#8A8177] dark:text-dk-muted pointer-events-none" aria-hidden="true">
                  <HiOutlineSearch className="w-4 h-4" />
                </span>
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t('campaigns.searchPlaceholder')}
                  className="w-full pl-9 pr-8 py-2 text-xs bg-[#FBF8F3] dark:bg-dk-inset hover:bg-[#F3EFE8]/70 dark:hover:bg-dk-bg focus:bg-white dark:focus:bg-dk-inset border border-[#E5DDD0] dark:border-dk-border rounded-full text-[#2C2825] dark:text-dk-text placeholder:text-[#8A8177] dark:placeholder:text-dk-muted focus:outline-none focus:border-[#E85A1B] focus:ring-2 focus:ring-[#E85A1B]/15 transition-all"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearch('');
                      fetchCampaigns(1, statusFilter, '', typeFilter, stateFilter);
                    }}
                    className="absolute right-2.5 text-slate-400 hover:text-slate-600 dark:hover:text-dk-text p-0.5 rounded-full hover:bg-slate-200/60 dark:hover:bg-dk-raised transition-colors"
                  >
                    <HiOutlineX className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </form>

            {/* Status & Type Dropdowns */}
            <div className="flex items-center gap-2 shrink-0">
              {/* Status filter */}
              <div className="w-full sm:w-44">
                <select
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setPagination((prev) => ({ ...prev, page: 1 }));
                  }}
                  className="w-full px-3 py-2 text-xs font-semibold bg-white dark:bg-dk-inset border border-slate-200 dark:border-dk-border rounded-xl text-slate-700 dark:text-dk-text focus:outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20 shadow-2xs cursor-pointer"
                >
                  <option value="">{t('campaigns.allStatuses')}</option>
                  <option value="pending_owner_approval">{t('campaigns.pendingOwnerApproval')}</option>
                  <option value="draft">{t('campaigns.draft')}</option>
                  <option value="active">{t('campaigns.active')}</option>
                  <option value="paused">{t('campaigns.paused')}</option>
                </select>
              </div>

              {/* Type filter */}
              <div className="w-full sm:w-40">
                <select
                  value={typeFilter}
                  onChange={(e) => {
                    setTypeFilter(e.target.value);
                    setPagination((prev) => ({ ...prev, page: 1 }));
                  }}
                  className="w-full px-3 py-2 text-xs font-semibold bg-white dark:bg-dk-inset border border-slate-200 dark:border-dk-border rounded-xl text-slate-700 dark:text-dk-text focus:outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20 shadow-2xs cursor-pointer"
                >
                  <option value="">{t('campaigns.allTypes')}</option>
                  <option value="email">{t('campaigns.email')}</option>
                  <option value="zalo">{t('campaigns.zaloPersonal')}</option>
                  <option value="zalo_group">{t('campaigns.zaloGroup')}</option>
                  {telegramChannelEnabled && <option value="telegram">{t('campaigns.telegram')}</option>}
                  {telegramChannelEnabled && <option value="telegram_group">{t('campaigns.telegramGroup')}</option>}
                  {whatsappChannelEnabled && <option value="whatsapp">{t('campaigns.whatsapp')}</option>}
                  {/* Chiến dịch đa kênh do AI tạo (+ Telegram cũ 28–29/09) có loại 'mixed' và nhãn "Đa kênh" ở cột Loại — phải lọc được (C-10). */}
                  <option value="mixed">{t('campaigns.multiChannel')}</option>
                </select>
              </div>
            </div>
          </div>

          {/* Table */}
          <div className="rounded-2xl border border-slate-200/90 dark:border-dk-border/90 bg-white dark:bg-dk-surface shadow-2xs overflow-hidden">
            {isLoading ? (
              <div className="flex flex-col items-center justify-center py-16 gap-3">
                <div className="w-7 h-7 border-2 border-orange-500 border-t-transparent rounded-full animate-spin" />
                <p className="text-xs text-slate-500 dark:text-dk-text2 font-medium">Đang tải danh sách chiến dịch…</p>
              </div>
            ) : campaigns.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-center px-4">
                <div className="w-14 h-14 rounded-2xl bg-orange-50 dark:bg-orange-950/30 border border-orange-200/60 dark:border-orange-900/50 flex items-center justify-center text-orange-400 mb-3 shadow-xs">
                  <HiOutlinePlus className="w-7 h-7" />
                </div>
                <h3 className="text-sm font-semibold text-slate-700 dark:text-dk-text">{t('campaigns.noCampaigns')}</h3>
                <p className="text-xs text-slate-400 dark:text-dk-muted mt-1 max-w-sm leading-relaxed">{t('campaigns.startFirst')}</p>
                {originTab === 'self_created' && (
                  <button
                    onClick={openCreateMethodModal}
                    className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] text-white text-xs font-semibold transition-colors"
                  >
                    <HiOutlinePlus className="w-4 h-4" />
                    <span>{t('campaigns.createFirst')}</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto w-full">
                {/* Bảng 5 cột (10/10/2026): Loại + Người tạo gộp vào ô tên, Trạng thái + Vận hành xếp dọc,
                    Ngày tạo thành dòng phụ của Cập nhật. Vừa ~1210px không cần cuộn ngang; màn hẹp cuộn trong khung. */}
                <table className="min-w-[880px] w-full divide-y divide-slate-100 dark:divide-dk-border/80">
                  <thead className="bg-slate-50/80 dark:bg-dk-surface/70">
                    <tr>
                      <th className="px-5 py-3.5 text-left text-[11px] font-bold text-slate-500 dark:text-dk-text2 uppercase tracking-wider whitespace-nowrap">{t('campaigns.campaignName')}</th>
                      <th className="px-4 py-3.5 text-left text-[11px] font-bold text-slate-500 dark:text-dk-text2 uppercase tracking-wider whitespace-nowrap">{t('common.status')}</th>
                      <th className="px-4 py-3.5 text-left text-[11px] font-bold text-slate-500 dark:text-dk-text2 uppercase tracking-wider whitespace-nowrap">{t('campaigns.updatedAt')}</th>
                      <th className="px-4 py-3.5 text-center text-[11px] font-bold text-slate-500 dark:text-dk-text2 uppercase tracking-wider whitespace-nowrap" title={t('campaigns.completedRunsHint')}>{t('campaigns.completedRuns')}</th>
                      <th className="w-px px-5 py-3.5 text-right text-[11px] font-bold text-slate-500 dark:text-dk-text2 uppercase tracking-wider whitespace-nowrap">{t('common.actions')}</th>
                    </tr>
                  </thead>
                  <tbody className="bg-white dark:bg-dk-surface divide-y divide-slate-100 dark:divide-dk-border/80">
                    {campaigns.map((campaign) => {
                      const isRunning =
                        runController.isCampaignRunningById(campaign.id) ||
                        isCampaignCurrentlyRunning(campaign);
                      // Review Claude 12/09: hook nhận ID (`getCampaignKey = (campaignId) => String(campaignId)`),
                      // truyền cả object thì khoá thành "[object Object]" → runningRun luôn null → nút Dừng
                      // luôn báo "không tìm thấy lượt chạy". Các trường liên tục / tạm dừng hạn mức nằm trong
                      // `runMetadata`, đọc qua helper như trang Chạy chiến dịch cũ (CampaignRunMainTabs cũ :155-164).
                      const campaignKey = runController.getCampaignKey(campaign.id);
                      const runningRun = runController.runningRunByCampaign[campaignKey] || null;
                      const isContinuous = Boolean(runningRun?.runMetadata?.continuousMode);
                      const pollIntervalMs = Number.parseInt(runningRun?.runMetadata?.pollIntervalMs, 10);
                      const pollIntervalMinutes = Number.isFinite(pollIntervalMs)
                        ? Math.max(1, Math.round(pollIntervalMs / 60000))
                        : null;
                      const activePause = getActiveRunPause(runningRun?.runMetadata);
                      const hasSchedules = Number(campaign.enabledScheduleCount || 0) > 0;
                      // PR-8a (UI nói thật) Việc 3 — chiến dịch chỉ có lượt failed (chưa từng
                      // running/completed thành công) vẫn phải có nút Nhật ký để xem lỗi.
                      const hasRuns =
                        Number(campaign.runningCount || 0) > 0 ||
                        Number(campaign.completedCount || 0) > 0 ||
                        Number(campaign.failedCount || 0) > 0;
                      const isShowingLogs = runController.isShowingLogsForCampaign(campaign.id);
                      const runId = Number.parseInt(runningRun?.id, 10);
                      const isStopping = Number.isFinite(runId) && runController.stoppingRunIds.has(runId);
                      const typeMeta = getCampaignTypeMeta(campaign.campaignType);
                      const typeKey = String(campaign.campaignType || '').trim().toLowerCase();
                      let TypeIcon = null;
                      if (typeKey === 'email') TypeIcon = HiOutlineMail;
                      else if (typeKey === 'zalo') TypeIcon = HiOutlineChat;
                      else if (typeKey === 'zalo_group') TypeIcon = HiOutlineUserGroup;
                      else if (typeKey.includes('telegram')) TypeIcon = FaTelegramPlane;
                      else if (typeKey === 'whatsapp') TypeIcon = FaWhatsapp;
                      else if (typeKey === 'mixed') TypeIcon = HiOutlinePencilAlt;
                      const creatorName = campaign.createdBy?.name || campaign.createdBy || 'Unknown';

                      return (
                        <tr key={campaign.id} className="hover:bg-slate-50/70 dark:hover:bg-dk-raised/60 transition-colors">
                          <td className="px-5 py-3.5 min-w-[240px] max-w-[420px]">
                            <div className="flex flex-col gap-1.5">
                              {/* Tên có thể rất dài: cắt 2 dòng, `title` giữ tên đầy đủ (không nowrap kẻo đẩy bảng rộng ra). */}
                              <Link
                                to={`/app/campaigns/${campaign.id}`}
                                title={campaign.campaignName}
                                className="font-semibold text-slate-900 dark:text-dk-text hover:text-orange-600 dark:hover:text-orange-400 transition-colors inline-flex max-w-full items-start gap-1.5 group text-sm"
                              >
                                <span className="min-w-0 line-clamp-2 break-words group-hover:underline">{campaign.campaignName}</span>
                                {campaign.origin === 'marketplace_purchased' && (
                                  <span className="inline-flex shrink-0 items-center whitespace-nowrap px-2 py-0.5 rounded text-[11px] font-semibold bg-[#FFF4EE] dark:bg-orange-950 text-[#B84312] dark:text-orange-300 border border-[#F5CBB6] dark:border-orange-800/60">
                                    {t('campaigns.marketplace') || 'Marketplace'}
                                  </span>
                                )}
                                {campaign.origin === 'shared_received' && (
                                  <span className="inline-flex shrink-0 items-center whitespace-nowrap px-2 py-0.5 rounded text-[11px] font-semibold bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60">
                                    {t('campaigns.shared') || 'Được chia sẻ'}
                                  </span>
                                )}
                              </Link>
                              {/* Dòng phụ: loại chiến dịch · người tạo */}
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                                <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${typeMeta.className}`}>
                                  {TypeIcon && <TypeIcon className="w-3 h-3 shrink-0" aria-hidden="true" />}
                                  <span>{typeMeta.label}</span>
                                </span>
                                <span className="inline-flex min-w-0 items-center gap-1.5" title={`${t('campaigns.createdBy')}: ${creatorName}`}>
                                  <span className="w-5 h-5 bg-[#E85A1B] rounded-full flex items-center justify-center shrink-0">
                                    <span className="text-white text-[10px] font-bold">{(campaign.createdBy?.name || 'A')[0]?.toUpperCase()}</span>
                                  </span>
                                  <span className="text-xs font-medium text-slate-600 dark:text-dk-text2 truncate max-w-[140px]">{creatorName}</span>
                                </span>
                              </div>
                              {Number(campaign.failedCount || 0) > 0 && campaign.lastFailedRun && (() => {
                                const rawErr = campaign.lastFailedRun.label || campaign.lastFailedRun.errorMessage || '';
                                const friendly = formatDeliveryFailureReason(rawErr, rawErr);
                                return (
                                  <p
                                    title={rawErr}
                                    className="text-xs text-rose-500 dark:text-rose-400 flex items-start gap-1 leading-snug"
                                  >
                                    <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0 mt-1" />
                                    <span className="min-w-0 line-clamp-2 break-words">
                                      {t('campaigns.lastRunFailed', {
                                        label: friendly.label,
                                      })}
                                    </span>
                                  </p>
                                );
                              })()}
                            </div>
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="flex flex-col items-start gap-1.5">
                              {campaign.status === 'active' ? (
                                <span className="inline-flex items-center gap-1.5 whitespace-nowrap px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/60 shadow-2xs">
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                  <span>{t('campaigns.active')}</span>
                                </span>
                              ) : campaign.status === 'draft' ? (
                                <span className="inline-flex items-center gap-1.5 whitespace-nowrap px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 dark:bg-dk-raised text-slate-600 dark:text-dk-text border border-slate-200 dark:border-dk-border shadow-2xs">
                                  <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
                                  <span>{t('campaigns.draft')}</span>
                                </span>
                              ) : campaign.status === 'paused' ? (
                                <span className="inline-flex items-center gap-1.5 whitespace-nowrap px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800/60 shadow-2xs">
                                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                                  <span>{t('campaigns.paused')}</span>
                                </span>
                              ) : campaign.status === 'pending_owner_approval' ? (
                                <span className="inline-flex items-center gap-1.5 whitespace-nowrap px-2.5 py-1 rounded-full text-xs font-semibold bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200/80 dark:border-blue-800/60 shadow-2xs">
                                  <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                                  <span>{t('campaigns.pendingOwnerApproval')}</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center whitespace-nowrap px-2.5 py-1 rounded-full text-xs font-medium bg-slate-100 dark:bg-dk-raised text-slate-700 dark:text-dk-text border border-slate-200 dark:border-dk-border">
                                  {campaign.status}
                                </span>
                              )}
                              {/* Vận hành: chip cỡ nhỏ hơn chip trạng thái, đặt ngay dưới */}
                              {isRunning ? (
                                <div className="flex flex-col items-start gap-1">
                                  <span className="inline-flex items-center gap-1 whitespace-nowrap px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-600/25 dark:ring-emerald-500/40 shadow-2xs">
                                    <HiOutlineRefresh className="w-3 h-3 animate-spin text-emerald-600 dark:text-emerald-400" />
                                    <span>{t('campaigns.operationRunning')}</span>
                                  </span>
                                  {isContinuous && (
                                    <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium pl-1">
                                      {pollIntervalMinutes
                                        ? t('campaignRun.continuousRunningEvery', { interval: pollIntervalMinutes })
                                        : t('campaignRun.continuousRunning')}
                                    </span>
                                  )}
                                  {activePause && (
                                    <>
                                      <span className="badge badge-warning max-w-[240px] text-xs font-normal">
                                        {t(getRunPauseI18nKey(activePause), {
                                          until: formatCampaignDateTime(activePause.untilIso),
                                          account: activePause.accountName || t('campaignRun.zaloAccountFallback'),
                                        })}
                                      </span>
                                      {activePause.kind === 'plan_quota' && (
                                        <Link
                                          to="/app/topup"
                                          className="text-xs font-medium text-orange-600 dark:text-orange-400 hover:text-orange-800 dark:hover:text-orange-300 hover:underline pl-1"
                                        >
                                          {t('campaignRun.buyTopup')}
                                        </Link>
                                      )}
                                    </>
                                  )}
                                </div>
                              ) : hasSchedules ? (
                                <button
                                  type="button"
                                  onClick={() => runController.openCampaignSchedulesSummaryModal(campaign)}
                                  className="inline-flex items-center gap-1 whitespace-nowrap px-2 py-0.5 rounded-full text-[11px] font-medium bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200/80 dark:border-blue-800/60 hover:bg-blue-100 dark:hover:bg-blue-900/50 transition-colors shadow-2xs"
                                  title={t('campaignRun.viewSchedules')}
                                >
                                  <HiOutlineClock className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                                  <span>
                                    {t('campaigns.operationScheduledCount', { count: campaign.enabledScheduleCount })}
                                  </span>
                                </button>
                              ) : (
                                <span className="inline-flex items-center gap-1.5 whitespace-nowrap px-2 py-0.5 rounded-full text-[11px] text-slate-500 dark:text-dk-text2 bg-slate-50/80 dark:bg-dk-surface border border-slate-200/60 dark:border-dk-border">
                                  <span className="w-1.5 h-1.5 rounded-full bg-slate-300 dark:bg-dk-strong" />
                                  <span>{t('campaigns.inactive')}</span>
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <div className="text-xs font-medium text-slate-700 dark:text-dk-text tabular-nums">
                              {formatCampaignDateTimeShort(campaign.updatedAt)}
                            </div>
                            <div
                              className="mt-0.5 text-[11px] text-slate-500 dark:text-dk-text2 tabular-nums"
                              title={`${t('campaigns.createdAt')}: ${formatCampaignDateTime(campaign.createdAt)}`}
                            >
                              {t('campaigns.createdOnShort', { date: formatCampaignDateShort(campaign.createdAt) })}
                            </div>
                          </td>
                          <td className="px-4 py-3.5 text-center text-sm font-semibold text-slate-700 dark:text-dk-text tabular-nums whitespace-nowrap">
                            {campaign.completedCount ?? 0}
                          </td>
                          <td className="px-5 py-3.5 w-px whitespace-nowrap text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              {/* Nút hành động vận hành: Chạy/Dừng giữ chữ, Lịch + Nhật ký thu thành nút biểu tượng (có title + aria-label) */}
                              {campaign.status === 'active' && canRun && (
                                <>
                                  {isRunning ? (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (!runningRun?.id) {
                                          toast.error(t('campaignRun.runNotFound'));
                                          return;
                                        }
                                        runController.openStopRunConfirmModal(runningRun);
                                      }}
                                      disabled={isStopping || !runningRun?.id}
                                      className="inline-flex items-center justify-center gap-1 whitespace-nowrap px-3 py-1.5 rounded-lg text-xs font-semibold bg-red-500 text-white hover:bg-red-600 active:bg-red-700 disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
                                      title={t('campaignRun.stopRun')}
                                    >
                                      <HiOutlinePause className="w-3.5 h-3.5" />
                                      <span>
                                        {isStopping ? t('campaignRun.stopping') : t('campaignRun.stop')}
                                      </span>
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => runController.openRunConfirmModal(campaign)}
                                      className="inline-flex items-center justify-center gap-1 whitespace-nowrap px-3 py-1.5 rounded-lg text-xs font-semibold bg-orange-500 text-white hover:bg-orange-600 active:bg-orange-700 transition-colors"
                                      title={t('campaignRun.runNow')}
                                    >
                                      <HiOutlinePlay className="w-3.5 h-3.5" />
                                      <span>{t('campaignRun.runNow')}</span>
                                    </button>
                                  )}

                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (isRunning) {
                                        toast.error(t('campaignRun.cannotScheduleWhileRunning'));
                                        return;
                                      }
                                      runController.openScheduleModal(campaign);
                                    }}
                                    className={ROW_ICON_BUTTON_CLASS}
                                    title={t('campaignRun.setupSchedule')}
                                    aria-label={t('campaignRun.schedule')}
                                  >
                                    <HiOutlineClock className="w-4 h-4" />
                                  </button>
                                </>
                              )}

                              {hasRuns && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => runController.toggleCampaignLogs(campaign)}
                                    className={`${ROW_ICON_BUTTON_BASE_CLASS} ${
                                      isShowingLogs
                                        ? 'bg-blue-600 text-white border-blue-600 hover:bg-blue-700'
                                        : ROW_ICON_BUTTON_IDLE_CLASS
                                    }`}
                                    title={isShowingLogs ? t('campaignRun.hideLog') : t('campaignRun.viewLog')}
                                    aria-label={t('campaigns.logs')}
                                    aria-pressed={isShowingLogs}
                                  >
                                    <HiOutlineEye className="w-4 h-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleAskAiAnalyzeCampaign(campaign)}
                                    className={ROW_ICON_BUTTON_CLASS}
                                    title="Nhờ Trợ lý AI phân tích kết quả chiến dịch này"
                                    aria-label="Nhờ AI phân tích"
                                  >
                                    <HiOutlineSparkles className="w-4 h-4 text-[#E85A1B]" />
                                  </button>
                                </>
                              )}

                              {campaign.status === 'pending_owner_approval' && isOwner && (
                                <div className="flex items-center gap-1 mr-1">
                                  <button
                                    type="button"
                                    onClick={() => setApproveModal({ show: true, campaign })}
                                    className="px-2.5 py-1 text-xs font-semibold rounded bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-emerald-200 dark:border-emerald-800 transition-colors"
                                    title={t('campaigns.approve')}
                                  >
                                    {t('campaigns.approve')}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setRejectModal({ show: true, campaign, reason: '' })}
                                    className="px-2.5 py-1 text-xs font-semibold rounded bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/60 border border-red-200 dark:border-red-800 transition-colors"
                                    title={t('campaigns.reject')}
                                  >
                                    {t('campaigns.reject')}
                                  </button>
                                </div>
                              )}
                              <div className="relative inline-block">
                                <button
                                  ref={(el) => { menuButtonRefs.current[campaign.id] = el; }}
                                  onClick={(e) => {
                                    const id = campaign.id;
                                    if (activeMenu === id) {
                                      setActiveMenu(null);
                                      return;
                                    }
                                    const rect = e.currentTarget.getBoundingClientRect();
                                    setMenuPosition({
                                      top: rect.bottom + 4,
                                      left: Math.min(rect.right - 192, window.innerWidth - 208),
                                    });
                                    setActiveMenu(id);
                                  }}
                                  className="p-1 rounded hover:bg-gray-100 dark:hover:bg-dk-raised transition-colors"
                                >
                                  <HiOutlineDotsVertical className="w-5 h-5 text-gray-400 dark:text-dk-muted" />
                                </button>

                                {activeMenu === campaign.id && createPortal(
                                  <>
                                    <div
                                      className="fixed inset-0 z-[99]"
                                      aria-hidden
                                      onClick={() => setActiveMenu(null)}
                                    />
                                    <div
                                      className="fixed w-48 bg-white dark:bg-dk-surface rounded-xl shadow-xl border border-gray-200 dark:border-dk-border py-1 z-[100]"
                                      style={{ top: menuPosition.top, left: menuPosition.left }}
                                      onClick={(e) => e.stopPropagation()}
                                    >
                                      {campaign.status === 'pending_owner_approval' && isOwner && (
                                        <>
                                          <button
                                            onClick={() => {
                                              setActiveMenu(null);
                                              setApproveModal({ show: true, campaign });
                                            }}
                                            className="w-full flex items-center px-4 py-2 text-sm font-medium text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
                                          >
                                            <HiOutlineCheckCircle className="w-4 h-4 mr-3" />
                                            {t('campaigns.approve')}
                                          </button>
                                          <button
                                            onClick={() => {
                                              setActiveMenu(null);
                                              setRejectModal({ show: true, campaign, reason: '' });
                                            }}
                                            className="w-full flex items-center px-4 py-2 text-sm font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                                          >
                                            <HiOutlineXCircle className="w-4 h-4 mr-3" />
                                            {t('campaigns.reject')}
                                          </button>
                                        </>
                                      )}
                                      <button
                                        onClick={() => navigate(`${campaignBasePath}/${campaign.id}`)}
                                        className="w-full flex items-center px-4 py-2 text-sm text-gray-700 dark:text-dk-text hover:bg-gray-100 dark:hover:bg-dk-raised"
                                      >
                                        <HiOutlinePencil className="w-4 h-4 mr-3" />
                                        {t('common.edit')}
                                      </button>
                                      {(typeKey === 'email' || typeKey === 'zalo' || typeKey === 'mixed') && (
                                        <button
                                          onClick={() => {
                                            setActiveMenu(null);
                                            setTestSendModal({ show: true, campaign });
                                          }}
                                          className="w-full flex items-center px-4 py-2 text-sm text-[#E85A1B] dark:text-orange-400 hover:bg-[#FFF4EE] dark:hover:bg-orange-950/30"
                                        >
                                          <HiOutlinePaperAirplane className="w-4 h-4 mr-3 rotate-45" />
                                          Gửi thử cho tôi
                                        </button>
                                      )}
                                      {hasRuns && (
                                        <button
                                          onClick={() => handleAskAiAnalyzeCampaign(campaign)}
                                          className="w-full flex items-center px-4 py-2 text-sm text-[#E85A1B] dark:text-orange-400 hover:bg-[#FFF4EE] dark:hover:bg-orange-950/30"
                                        >
                                          <HiOutlineSparkles className="w-4 h-4 mr-3" />
                                          Nhờ AI phân tích
                                        </button>
                                      )}
                                      {campaign.status === 'active' && (
                                        <button
                                          onClick={() => handlePause(campaign.id)}
                                          className="w-full flex items-center px-4 py-2 text-sm text-yellow-600 dark:text-amber-400 hover:bg-yellow-50 dark:hover:bg-amber-950/30"
                                        >
                                          <HiOutlinePause className="w-4 h-4 mr-3" />
                                          {t('campaigns.pause')}
                                        </button>
                                      )}
                                      {campaign.status === 'paused' && (
                                        <button
                                          onClick={() => handlePublish(campaign.id)}
                                          className="w-full flex items-center px-4 py-2 text-sm text-green-600 dark:text-emerald-400 hover:bg-green-50 dark:hover:bg-emerald-950/30"
                                        >
                                          <HiOutlinePlay className="w-4 h-4 mr-3" />
                                          {t('campaigns.resumeSchedule')}
                                        </button>
                                      )}
                                      {/* Share - only for self-created campaigns */}
                                      {campaign.origin === 'self_created' && (
                                        <button
                                          onClick={() => openShareModal(campaign)}
                                          className="w-full flex items-center px-4 py-2 text-sm text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/30"
                                        >
                                          <HiOutlineMail className="w-4 h-4 mr-3" />
                                          {t('campaigns.share') || 'Chia sẻ'}
                                        </button>
                                      )}
                                      {/* Marketplace - only for self-created campaigns */}
                                      {(!campaign.origin || campaign.origin === 'self_created') && (
                                        <button
                                          onClick={() => {
                                            setActiveMenu(null);
                                            setMarketplaceModal({ show: true, campaign });
                                          }}
                                          className="w-full flex items-center px-4 py-2 text-sm text-[#E85A1B] dark:text-orange-300 hover:bg-[#FFF4EE] dark:hover:bg-orange-950"
                                        >
                                          <HiOutlineShoppingBag className="w-4 h-4 mr-3" />
                                          Đăng Marketplace
                                        </button>
                                      )}
                                      {/* Duplicate - only for self-created campaigns (not marketplace, not shared) */}
                                      {originTab !== 'shared_with_me' && (!campaign.origin || campaign.origin === 'self_created') && (
                                        <button
                                          onClick={() => openDuplicateModal(campaign)}
                                          className="w-full flex items-center px-4 py-2 text-sm text-gray-700 dark:text-dk-text hover:bg-gray-100 dark:hover:bg-dk-raised"
                                        >
                                          <HiOutlineDuplicate className="w-4 h-4 mr-3" />
                                          {t('campaigns.duplicate')}
                                        </button>
                                      )}
                                      <button
                                        onClick={() => handleDelete(campaign.id)}
                                        className="w-full flex items-center px-4 py-2 text-sm text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                                      >
                                        <HiOutlineTrash className="w-4 h-4 mr-3" />
                                        {t('common.delete')}
                                      </button>
                                    </div>
                                  </>,
                                  document.body
                                )}
                              </div>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Pagination */}
            {pagination.totalPages > 1 && (
              <div className="flex items-center justify-between px-6 py-4 border-t border-slate-100 dark:border-dk-border/80 bg-slate-50/50 dark:bg-dk-bg">
                <p className="text-xs text-slate-500 dark:text-dk-text2 font-medium">
                  {t('common.showing')} {campaigns.length} / {pagination.total} {t('common.results')}
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPagination((prev) => ({ ...prev, page: prev.page - 1 }))}
                    disabled={pagination.page <= 1}
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-dk-border text-slate-600 dark:text-dk-text hover:bg-slate-100 dark:hover:bg-dk-raised disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    <HiOutlineChevronLeft className="w-4 h-4" />
                  </button>
                  <span className="text-xs font-semibold text-slate-700 dark:text-dk-text">
                    {pagination.page} / {pagination.totalPages}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPagination((prev) => ({ ...prev, page: prev.page + 1 }))}
                    disabled={pagination.page >= pagination.totalPages}
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-dk-border text-slate-600 dark:text-dk-text hover:bg-slate-100 dark:hover:bg-dk-raised disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    <HiOutlineChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Panel Nhật ký chiến dịch */}
          <CampaignRunLogsPanel
            selectedCampaignForLogs={runController.selectedCampaignForLogs}
            isLoadingRunDetail={runController.isLoadingRunDetail}
            selectedRunDetail={runController.selectedRunDetail}
            workspaceLogs={workspaceLogs}
            selectedExecutionLogId={runController.selectedExecutionLogId}
            onSelectExecutionLogId={runController.setSelectedExecutionLogId}
            campaignRunHistory={runController.campaignRunHistory}
            onViewRunDetail={runController.handleViewRunDetail}
          />
        </>
      )}

      <CampaignDuplicateModal
        campaign={duplicateModal.campaign}
        open={duplicateModal.show}
        onClose={closeDuplicateModal}
        onDone={fetchCampaigns}
      />

      <CreateMethodModal
        open={showCreateMethodModal}
        onClose={closeCreateMethodModal}
        onAskAi={handleAskAiCreateCampaign}
        onStepByStep={handleCreateStepByStep}
        onBlocks={handleCreateWithBlocks}
      />

      <CampaignTestSendModal
        open={testSendModal.show}
        campaign={testSendModal.campaign}
        onClose={() => setTestSendModal({ show: false, campaign: null })}
      />

      {showCreateModal && createPortal(
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200"
          onKeyDown={(e) => {
            if (e.key === 'Escape' && !isCreatingCampaign) closeCreateModal();
          }}
        >
          <div className="absolute inset-0" onClick={closeCreateModal} />
          <div className="relative bg-white dark:bg-dk-surface rounded-2xl shadow-2xl border border-slate-100 dark:border-dk-border max-w-2xl w-full overflow-hidden transform transition-all duration-200">
            {/* Header */}
            <div className="px-6 py-5 border-b border-slate-100 dark:border-dk-border/80 flex items-start justify-between bg-gradient-to-b from-slate-50/70 dark:from-dk-bg to-white dark:to-dk-surface">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-orange-50 dark:bg-orange-950/40 border border-orange-200/80 dark:border-orange-800/60 flex items-center justify-center text-orange-600 dark:text-orange-400 shadow-xs shrink-0">
                  <HiOutlinePencilAlt className="w-5 h-5" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-900 dark:text-dk-text leading-snug">{t('campaigns.createModalTitle')}</h3>
                  <p className="text-xs text-slate-500 dark:text-dk-text2 mt-0.5">
                    {t('campaigns.createModalSubtitle') || 'Thiết lập tên và kênh tương tác để khởi tạo kịch bản'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeCreateModal}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-dk-text p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-dk-raised transition-colors"
                aria-label={t('common.close') || 'Đóng'}
              >
                <HiOutlineX className="w-5 h-5" />
              </button>
            </div>

            {/* Body */}
            <div className="p-6 space-y-5">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-sm font-semibold text-slate-700 dark:text-dk-text">
                    {t('campaigns.campaignName')}
                  </label>
                  <span className="text-[11px] font-medium text-slate-400 dark:text-dk-muted uppercase tracking-wide">
                    {t('common.required') || 'Bắt buộc'}
                  </span>
                </div>
                <input
                  type="text"
                  value={createCampaignForm.campaignName}
                  onChange={(e) => setCreateCampaignForm((prev) => ({ ...prev, campaignName: e.target.value }))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !isCreatingCampaign && createCampaignForm.campaignName.trim()) {
                      e.preventDefault();
                      handleCreateCampaign();
                    }
                  }}
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-50/60 dark:bg-dk-inset hover:bg-white dark:hover:bg-dk-surface focus:bg-white dark:focus:bg-dk-inset border border-slate-200 dark:border-dk-border rounded-xl text-slate-900 dark:text-dk-text placeholder:text-slate-400 dark:placeholder:text-dk-muted focus:outline-none focus:border-orange-500 focus:ring-4 focus:ring-orange-500/10 transition-all shadow-xs"
                  placeholder={t('campaigns.campaignNamePlaceholder')}
                  autoFocus
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-sm font-semibold text-slate-700 dark:text-dk-text">
                    {t('campaigns.campaignType')}
                  </label>
                  <span className="text-xs text-slate-400 dark:text-dk-muted font-normal">
                    {t('campaigns.selectOneChannel') || 'Chọn 1 kênh'}
                  </span>
                </div>

                <div className={`grid gap-2.5 ${'grid-cols-2'}`}>
                  {createCampaignChannels.map((ch) => {
                    const isLocked = channelAvailability[ch.channel]?.available === false;
                    const isSelected = createCampaignForm.campaignType === ch.id;
                    const Icon = ch.icon;
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        data-testid={`create-campaign-type-${ch.id}`}
                        aria-disabled={isLocked ? 'true' : undefined}
                        title={isLocked ? t('channelUnavailable.lockedTip', { channel: ch.name }) : undefined}
                        onClick={() => {
                          if (isLocked) {
                            setLockedChannelModal(ch.channel);
                            return;
                          }
                          setCreateCampaignForm((prev) => ({ ...prev, campaignType: ch.id }));
                        }}
                        className={`group relative flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border text-left transition-all ${
                          isSelected && !isLocked
                            ? 'border-orange-500 bg-orange-50/70 dark:bg-orange-950/40 shadow-sm shadow-orange-500/10 ring-1 ring-orange-500/30 text-orange-950 dark:text-orange-200 font-semibold'
                            : 'border-slate-200 dark:border-dk-border bg-white dark:bg-dk-bg hover:border-slate-300 dark:hover:border-dk-border hover:bg-slate-50/80 dark:hover:bg-dk-surface text-slate-700 dark:text-dk-text shadow-xs'
                        } ${isLocked ? 'opacity-60' : ''}`}
                      >
                        <span
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors shadow-xs ${
                            isSelected ? ch.selectedIconBg : ch.iconBg
                          }`}
                          aria-hidden="true"
                        >
                          <Icon className="w-4 h-4" />
                        </span>
                        <span className="text-sm font-medium leading-snug whitespace-nowrap">
                          {ch.name}
                        </span>
                        {isLocked ? (
                          <ChannelLockBadge className="absolute top-2 right-2" />
                        ) : isSelected && (
                          <span
                            className="absolute top-2 right-2 w-4 h-4 rounded-full bg-orange-500 text-white flex items-center justify-center shadow-xs"
                            aria-hidden="true"
                          >
                            <HiCheck className="w-2.5 h-2.5 stroke-[2.5]" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="px-6 py-4 bg-slate-50/80 dark:bg-dk-bg border-t border-slate-100 dark:border-dk-border/80 flex items-center justify-end gap-3 rounded-b-2xl">
              <button
                type="button"
                onClick={closeCreateModal}
                className="btn btn-secondary px-4 py-2.5 rounded-xl text-sm font-medium hover:bg-slate-100 transition-colors"
                disabled={isCreatingCampaign}
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                onClick={handleCreateCampaign}
                className="btn btn-primary px-5 py-2.5 rounded-xl text-sm font-semibold shadow-md shadow-orange-500/20 hover:shadow-orange-500/30 transition-all flex items-center gap-2"
                disabled={isCreatingCampaign}
              >
                {isCreatingCampaign ? (
                  <>
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" aria-hidden="true" />
                    <span>{t('campaigns.creating')}</span>
                  </>
                ) : (
                  t('campaigns.createAndDesign')
                )}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {lockedChannelModal && (
        <ChannelUnavailableModal
          channel={lockedChannelModal}
          info={channelAvailability[lockedChannelModal]}
          onClose={() => setLockedChannelModal(null)}
        />
      )}

      <CampaignShareModal
        campaign={showShareModal.campaign}
        open={showShareModal.show}
        onClose={closeShareModal}
      />

      {/* Modal Duyệt chiến dịch */}
      {approveModal.show && approveModal.campaign && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => !isApproving && setApproveModal({ show: false, campaign: null })}
          />
          <div className="relative bg-white dark:bg-dk-surface rounded-xl shadow-xl max-w-md w-full p-6 space-y-4 border border-transparent dark:border-dk-border">
            <div className="flex items-center gap-3 text-emerald-600 dark:text-emerald-400">
              <div className="w-10 h-10 rounded-full bg-emerald-100 dark:bg-emerald-950/40 flex items-center justify-center shrink-0">
                <HiOutlineCheckCircle className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-semibold text-gray-900 dark:text-dk-text">
                {t('campaigns.approveConfirmTitle')}
              </h3>
            </div>
            {/* C-28 — không bao giờ nói "0 người nhận": API đã trả số ước tính cho chiến dịch chờ duyệt; nếu vẫn
                không biết (người nhận lấy từ nguồn dữ liệu lúc chạy) thì bỏ hẳn con số thay vì in số 0 sai. */}
            {(() => {
              const recipientCount = Number(approveModal.campaign.totalCustomers) || 0;
              return (
                <>
                  <p className="text-sm text-gray-600 dark:text-dk-text">
                    {recipientCount > 0
                      ? t('campaigns.approveConfirmMessage', {
                          name: approveModal.campaign.campaignName,
                          count: recipientCount.toLocaleString('vi-VN'),
                        })
                      : t('campaigns.approveConfirmMessageNoCount', {
                          name: approveModal.campaign.campaignName,
                        })}
                  </p>
                  <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-lg text-xs text-amber-800 dark:text-amber-200">
                    ⚠️{' '}
                    {recipientCount > 0 && (
                      <>
                        {t('campaigns.approveRecipientsLabel')}{' '}
                        <strong>{recipientCount.toLocaleString('vi-VN')}</strong>.{' '}
                      </>
                    )}
                    {t('campaigns.approveStartsImmediately')}
                  </div>
                </>
              );
            })()}
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setApproveModal({ show: false, campaign: null })}
                disabled={isApproving}
                className="btn btn-secondary"
              >
                {t('campaigns.cancel')}
              </button>
              <button
                type="button"
                onClick={handleApprove}
                disabled={isApproving}
                className="btn btn-primary bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600"
              >
                {isApproving ? t('common.processing') || 'Đang xử lý...' : t('campaigns.confirmApproveAndSend')}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Modal Từ chối chiến dịch */}
      {rejectModal.show && rejectModal.campaign && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => !isRejecting && setRejectModal({ show: false, campaign: null, reason: '' })}
          />
          <div className="relative bg-white dark:bg-dk-surface rounded-xl shadow-xl max-w-md w-full p-6 space-y-4 border border-transparent dark:border-dk-border">
            <div className="flex items-center gap-3 text-red-600 dark:text-red-400">
              <div className="w-10 h-10 rounded-full bg-red-100 dark:bg-red-950/40 flex items-center justify-center shrink-0">
                <HiOutlineXCircle className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-semibold text-gray-900 dark:text-dk-text">
                {t('campaigns.rejectConfirmTitle')}
              </h3>
            </div>
            <p className="text-sm text-gray-600 dark:text-dk-text">
              {t('campaigns.rejectConfirmMessage', {
                name: rejectModal.campaign.campaignName,
              })}
            </p>
            <div>
              <label className="block text-xs font-medium text-gray-700 dark:text-dk-text mb-1">
                Lý do từ chối (tùy chọn)
              </label>
              <input
                type="text"
                value={rejectModal.reason}
                onChange={(e) => setRejectModal((prev) => ({ ...prev, reason: e.target.value }))}
                placeholder={t('campaigns.rejectReasonPlaceholder')}
                className="input w-full text-sm"
              />
            </div>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setRejectModal({ show: false, campaign: null, reason: '' })}
                disabled={isRejecting}
                className="btn btn-secondary"
              >
                {t('campaigns.cancel')}
              </button>
              <button
                type="button"
                onClick={handleReject}
                disabled={isRejecting}
                className="btn btn-primary bg-red-600 hover:bg-red-700 text-white border-red-600"
              >
                {isRejecting ? t('common.processing') || 'Đang xử lý...' : t('campaigns.confirmReject')}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Modal Marketplace */}
      {marketplaceModal.show && marketplaceModal.campaign && (
        <CampaignMarketplaceModal
          open={marketplaceModal.show}
          campaign={marketplaceModal.campaign}
          onClose={() => setMarketplaceModal({ show: false, campaign: null })}
          onSuccess={() => fetchCampaigns()}
        />
      )}

      {/* Modals chạy và lên lịch chiến dịch */}
      <CampaignRunModals
        weeklyDayOptions={runController.weeklyDayOptions}
        showRunConfirmModal={runController.showRunConfirmModal}
        closeRunConfirmModal={runController.closeRunConfirmModal}
        runConfirmCampaign={runController.runConfirmCampaign}
        runNameInput={runController.runNameInput}
        setRunNameInput={runController.setRunNameInput}
        runContinuousMode={runController.runContinuousMode}
        setRunContinuousMode={runController.setRunContinuousMode}
        runPollIntervalMinutes={runController.runPollIntervalMinutes}
        setRunPollIntervalMinutes={runController.setRunPollIntervalMinutes}
        isRunResumeLocked={runController.isRunResumeLocked}
        runResumeMode={runController.runResumeMode}
        setRunResumeMode={runController.setRunResumeMode}
        runResumeFromId={runController.runResumeFromId}
        setRunResumeFromId={runController.setRunResumeFromId}
        continuousResumeRunOptions={runController.continuousResumeRunOptions}
        isLoadingContinuousResumeOptions={runController.isLoadingContinuousResumeOptions}
        shouldShowRunContinuousOptions={!runController.isZaloGroupCampaign(runController.runConfirmCampaign)}
        isSubmittingRun={runController.isSubmittingRun}
        handleRunNow={runController.handleRunNow}
        stopRunConfirmTarget={runController.stopRunConfirmTarget}
        closeStopRunConfirmModal={runController.closeStopRunConfirmModal}
        handleConfirmStopRun={runController.handleConfirmStopRun}
        stoppingRunIds={runController.stoppingRunIds}
        showScheduleModal={runController.showScheduleModal}
        selectedCampaign={runController.selectedCampaign}
        closeScheduleModal={runController.closeScheduleModal}
        scheduleForm={runController.scheduleForm}
        setScheduleForm={runController.setScheduleForm}
        scheduleFormError={runController.scheduleFormError}
        scheduleOverlapSuggestions={runController.scheduleOverlapSuggestions}
        runEstimate={runController.runEstimate}
        scheduleEstimate={runController.scheduleEstimate}
        handleSaveSchedule={runController.handleSaveSchedule}
        showScheduleDetailModal={runController.showScheduleDetailModal}
        selectedSchedule={runController.selectedSchedule}
        closeScheduleDetailModal={runController.closeScheduleDetailModal}
        getWeeklyDayLabel={runController.getWeeklyDayLabel}
        getWeeklyDayFromCron={runController.getWeeklyDayFromCron}
        getScheduleTypeLabel={runController.getScheduleTypeLabel}
        getScheduleStatusClassName={runController.getScheduleStatusClassName}
        getScheduleStatusLabel={runController.getScheduleStatusLabel}
        scheduleRuns={runController.scheduleRuns}
        handleToggleSchedule={runController.handleToggleSchedule}
        isReadonlyOnceSchedule={runController.isReadonlyOnceSchedule}
        campaignSchedulesModalCampaign={runController.campaignSchedulesModalCampaign}
        closeCampaignSchedulesSummaryModal={runController.closeCampaignSchedulesSummaryModal}
        allSchedules={runController.schedules}
        canEditSchedules={canEditSchedules}
      />

    </div>
  );
};

export default Campaigns;
