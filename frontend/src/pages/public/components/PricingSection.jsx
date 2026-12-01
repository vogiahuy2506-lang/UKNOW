import { useEffect, useState, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { FaCheckCircle, FaCheck, FaCrown, FaRocket, FaBolt, FaArrowRight, FaCog, FaClock, FaExclamationTriangle } from 'react-icons/fa';
import AnimatedSection from '../../../components/AnimatedSection';
import { useAuthStore } from '../../../stores/authStore';
import { getMyProfile } from '../../../features/auth/services/authApi.service';
import { usePlansQuery } from '../../../hooks/queries/usePlansQuery';
import { getActivePromotions } from '../../../services/promotion.service';
import { useI18n } from '../../../i18n';
import CustomPlanBuilder from '../../../features/billing/CustomPlanBuilder';
import { toast } from 'react-hot-toast';
import checkoutApiService from '../../../features/checkout/services/checkoutApi.service';
import { getMyCustomPlan } from '../../../services/customPlan.service';
import { resolvePlanChange } from '../../../utils/planChange.util';
import {
  isContactPlan,
  isFreePlan,
  getPlanCtaLabel,
  getTranslatedPlanName,
  getTranslatedPlanDescription,
  getTranslatedFeature,
} from '../../../utils/planTranslation.util';



// Solid styles — đồng bộ với giao diện tổng thể (ContactPage, HeroPage)
// Tất cả card cùng style border trắng, không có "phổ biến nhất" nổi bật riêng.
const CARD_STYLES = [
  {
    wrapper: 'bg-white dark:bg-dk-surface border border-slate-200/90 dark:border-dk-border hover:border-orange-300/90 dark:hover:border-orange-500/50 shadow-sm hover:shadow-xl',
    title: 'text-slate-900 dark:text-dk-text',
    price: 'text-slate-900 dark:text-dk-text',
    unit: 'text-slate-500 dark:text-dk-muted',
    feature: 'text-slate-600 dark:text-dk-text2',
    featureIcon: 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400',
    button: 'bg-slate-900 dark:bg-dk-strong text-white hover:bg-orange-600 dark:hover:bg-orange-600 shadow-sm hover:shadow-md hover:shadow-orange-500/20',
    iconBg: 'bg-orange-50 dark:bg-orange-950/40 border border-orange-100 dark:border-orange-900/40',
    icon: FaRocket,
  },
  {
    wrapper: 'bg-white dark:bg-dk-surface border border-slate-200/90 dark:border-dk-border hover:border-orange-300/90 dark:hover:border-orange-500/50 shadow-sm hover:shadow-xl',
    title: 'text-slate-900 dark:text-dk-text',
    price: 'text-slate-900 dark:text-dk-text',
    unit: 'text-slate-500 dark:text-dk-muted',
    feature: 'text-slate-600 dark:text-dk-text2',
    featureIcon: 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400',
    button: 'bg-slate-900 dark:bg-dk-strong text-white hover:bg-orange-600 dark:hover:bg-orange-600 shadow-sm hover:shadow-md hover:shadow-orange-500/20',
    iconBg: 'bg-orange-50 dark:bg-orange-950/40 border border-orange-100 dark:border-orange-900/40',
    icon: FaCrown,
  },
  {
    wrapper: 'bg-white dark:bg-dk-surface border border-slate-200/90 dark:border-dk-border hover:border-orange-300/90 dark:hover:border-orange-500/50 shadow-sm hover:shadow-xl',
    title: 'text-slate-900 dark:text-dk-text',
    price: 'text-slate-900 dark:text-dk-text',
    unit: 'text-slate-500 dark:text-dk-muted',
    feature: 'text-slate-600 dark:text-dk-text2',
    featureIcon: 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400',
    button: 'bg-slate-900 dark:bg-dk-strong text-white hover:bg-orange-600 dark:hover:bg-orange-600 shadow-sm hover:shadow-md hover:shadow-orange-500/20',
    iconBg: 'bg-orange-50 dark:bg-orange-950/40 border border-orange-100 dark:border-orange-900/40',
    icon: FaBolt,
  },
];

/**
 * Section hiển thị bảng giá. Tự fetch plans từ API.
 *
 * Props:
 * - embedded (boolean): ẩn phần hero (badge + heading + subtitle) để nhúng vào trang có hero riêng.
 * - compact  (boolean): thu nhỏ padding/spacing để fit trong 1 viewport.
 */
// ĐÃ kèm sẵn 'đ' — đừng nối thêm <span>đ</span> ở JSX, sẽ ra "299.000đđ".
const fmtVnd = (n) => Number(n || 0).toLocaleString('vi-VN') + 'đ';

const calcSavings = (monthly, yearly) => {
  const pct = Math.round((Number(monthly) * 12 - Number(yearly)) / (Number(monthly) * 12) * 100);
  return pct > 0 ? pct : 0;
};


const EMPTY_PLANS = [];

export default function PricingSection({ embedded = false, compact = false, glass = false }) {

  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const { isAuthenticated, user, activeContext, updateUser } = useAuthStore();
  const isEmployee = activeContext?.type === 'employee';
  const activePlanId = user?.activePlanId;
  const activePlanIsCustom = Boolean(user?.activePlanIsCustom);
  const activePlanPrice = user?.activePlanPrice;
  const currentPlanId = isAuthenticated && activeContext?.type === 'self'
    ? (user?.active_plan_id ?? user?.activePlanId ?? null)
    : null;
  const subscriptionExpiresAt = isAuthenticated && activeContext?.type === 'self'
    ? (user?.subscription_expires_at ?? user?.subscriptionExpiresAt ?? null)
    : null;
  const activeBillingPeriod = user?.activeBillingPeriod || 'monthly';
  const { data: rawPlans = EMPTY_PLANS, isLoading: loading } = usePlansQuery();

  const plans = useMemo(() => {
    return (rawPlans || [])
      .filter((p) => p.is_active)
      .sort((a, b) => {
        const aContact = isContactPlan(a);
        const bContact = isContactPlan(b);
        if (aContact !== bContact) return aContact ? 1 : -1;
        return Number(a.price || 0) - Number(b.price || 0);
      });
  }, [rawPlans]);

  const [billingPeriod, setBillingPeriod] = useState('monthly');
  const [promotionsByPlanCode, setPromotionsByPlanCode] = useState({});
  const [showCustomBuilder, setShowCustomBuilder] = useState(false);
  const [activatingPlanId, setActivatingPlanId] = useState(null);
  const [myCustomPlan, setMyCustomPlan] = useState(null);
  const [customPlanInfo, setCustomPlanInfo] = useState(null);
  const [pendingChange, setPendingChange] = useState(null);
  const [dayLossWarningPlan, setDayLossWarningPlan] = useState(null);
  const [planResolutions, setPlanResolutions] = useState({});

  const fetchScheduledChange = useCallback(async () => {
    if (!isAuthenticated || isEmployee) {
      setPendingChange(null);
      return;
    }
    try {
      const { data } = await checkoutApiService.getScheduledChange();
      setPendingChange(data?.scheduledChange || null);
    } catch {
      setPendingChange(null);
    }
  }, [isAuthenticated, isEmployee]);

  useEffect(() => {
    fetchScheduledChange();
  }, [fetchScheduledChange]);

  // Single Source of Truth: Fetch dynamic plan change resolutions directly from BE
  useEffect(() => {
    if (!isAuthenticated || isEmployee || !plans.length) {
      setPlanResolutions((prev) => (Object.keys(prev).length === 0 ? prev : {}));
      return;
    }

    let cancelled = false;
    const fetchResolutions = async () => {
      const standardPlans = plans.filter((p) => !isContactPlan(p));
      const results = await Promise.all(
        standardPlans.map(async (plan) => {
          try {
            const { data } = await checkoutApiService.resolvePlanChange({
              planId: plan.id,
              planCode: plan.code,
              billingPeriod,
            });
            return { planId: plan.id, resolution: data?.resolution };
          } catch {
            return { planId: plan.id, resolution: null };
          }
        })
      );
      if (!cancelled) {
        const map = {};
        results.forEach(({ planId, resolution }) => {
          if (resolution) map[planId] = resolution;
        });
        setPlanResolutions(map);
      }
    };
    fetchResolutions();
    return () => { cancelled = true; };
  }, [isAuthenticated, isEmployee, plans, billingPeriod, pendingChange, currentPlanId, subscriptionExpiresAt, activeBillingPeriod]);

  const currentPlan = useMemo(() => {
    if (!currentPlanId) return null;
    const found = plans.find((p) => Number(p.id) === Number(currentPlanId));
    if (found) return found;
    if (customPlanInfo) return customPlanInfo;
    return { id: currentPlanId, price: activePlanPrice || 0 };
  }, [currentPlanId, plans, customPlanInfo, activePlanPrice]);


  // Store `user` chỉ được nạp lúc đăng nhập — nếu admin gán/đổi gói trong lúc khách
  // đang có phiên đăng nhập cũ, active_plan_id trong store bị cũ (badge "Gói hiện tại"
  // trên thẻ gói sai) cho tới khi họ đăng nhập lại. Banner trên cùng luôn đúng vì nó
  // tự gọi getMyProfile() riêng (effect bên dưới) — hai nguồn lệch nhau gây ra hiện
  // tượng "F5 một lần chưa thấy, F5 lần hai mới thấy". Làm mới store 1 lần khi vào
  // trang để cả hai nơi hiển thị cùng một nguồn ngay từ lần F5 đầu.
  useEffect(() => {
    if (!isAuthenticated) return;
    let cancelled = false;
    (async () => {
      try {
        const { data } = await getMyProfile();
        if (cancelled) return;
        const profile = data?.data || data;
        // Gộp chứ không ghi đè: /users/profile không trả `memberships` — updateUser(profile)
        // trần sẽ bị normalizeUser mặc định về [] và xoá mất danh sách workspace nhân viên.
        if (profile) updateUser({ ...user, ...profile });
      } catch {
        // im lặng — không phải lỗi chặn, trang vẫn dùng dữ liệu store cũ
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated]);

  // Nếu user đã có plan mà plan đó không có trong list public (gói custom / gói cũ
  // đã bị soft-delete), fetch /users/profile để biết tên gói và hiển thị banner
  // "Bạn đang dùng gói ..." thay vì để trống — chỉ chạy sau khi plans đã load.
  useEffect(() => {
    if (!currentPlanId || loading) return;
    const matched = plans.some((p) => Number(p.id) === Number(currentPlanId));
    if (matched) {
      setCustomPlanInfo(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const { data } = await getMyProfile();
        if (cancelled) return;
        const profile = data?.data || data || {};
        setCustomPlanInfo({
          id: profile.activePlanId ?? currentPlanId,
          name: profile.activePlanName || null,
          code: profile.activePlanCode || null,
          price: profile.activePlanPrice ?? null,
        });
      } catch {
        if (!cancelled) setCustomPlanInfo({ id: currentPlanId });
      }
    })();
    return () => { cancelled = true; };
  }, [currentPlanId, plans, loading]);

  useEffect(() => {
    const loadPromotions = async () => {
      try {
        const { data } = await getActivePromotions({ billingPeriod });
        setPromotionsByPlanCode(data?.data?.byPlanCode || {});
      } catch {
        setPromotionsByPlanCode({});
      }
    };
    loadPromotions();
  }, [billingPeriod]);

  useEffect(() => {
    if (!isAuthenticated || !activePlanIsCustom || isEmployee) {
      setMyCustomPlan(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const { data } = await getMyCustomPlan();
        if (!cancelled && data?.data) {
          setMyCustomPlan(data.data);
        }
      } catch (err) {
        console.warn('Failed to load my custom plan', err);
      }
    })();
    return () => { cancelled = true; };
  }, [isAuthenticated, activePlanIsCustom, isEmployee]);

  const hasYearlyPricing = plans.some(p => !isContactPlan(p) && p.price_yearly);

  const handleCloseCustomBuilder = useCallback(() => {
    setShowCustomBuilder(false);
  }, []);

  const openCustomBuilder = async () => {
    if (!isAuthenticated) {
      navigate('/login');
      return;
    }
    if (isEmployee) return;
    if (activePlanIsCustom && !myCustomPlan) {
      try {
        const { data } = await getMyCustomPlan();
        if (data?.data) {
          setMyCustomPlan(data.data);
        }
      } catch {
        toast.error(t('customPlan.loadConfigFailed'));
        return;
      }
    }
    setShowCustomBuilder(true);
  };

  const handlePlanClick = async (plan, bypassWarning = false) => {
    if (isContactPlan(plan)) {
      openCustomBuilder();
      return;
    }
    if (!isAuthenticated) {
      navigate('/login');
      return;
    }

    let resolution = planResolutions[plan.id];
    if (isAuthenticated && !isEmployee && !isContactPlan(plan)) {
      try {
        const { data } = await checkoutApiService.resolvePlanChange({
          planId: plan.id,
          planCode: plan.code,
          billingPeriod,
        });
        if (data?.resolution) {
          resolution = data.resolution;
        }
      } catch {
        // Fallback to local
      }
    }

    if (!resolution) {
      resolution = resolvePlanChange({
        currentPlan,
        currentBillingPeriod: activeBillingPeriod,
        subscriptionExpiresAt,
        targetPlan: plan,
        targetBillingPeriod: billingPeriod,
        pendingChange,
        now: new Date(),
      });
    }

    if (resolution.action === 'blocked') {
      toast.error(resolution.message || t('pricing.actionBlocked'));
      return;
    }

    if (!bypassWarning && resolution.action === 'upgrade_now' && resolution.daysRemaining >= 1) {
      setDayLossWarningPlan({
        plan,
        daysRemaining: Math.ceil(resolution.daysRemaining),
      });
      return;
    }

    // Gói miễn phí (dùng thử): kích hoạt ngay, không đưa qua trang thanh toán.
    // Backend vẫn là nơi chặn thật (1 lượt/tài khoản, không cho hạ gói giữa kỳ).
    if (isFreePlan(plan)) {
      if (activatingPlanId) return;
      setActivatingPlanId(plan.id);
      try {
        const { data } = await checkoutApiService.activateFreePlan({
          planCode: plan.code,
          billingPeriod,
        });
        if (!data?.success) throw new Error(data?.message);
        navigate('/payment-success', {
          replace: true,
          state: { orderCode: data.result.orderCode, fromCheckout: true },
        });
      } catch (err) {
        toast.error(
          err?.response?.data?.message
          || err?.message
          || t('pricing.trialActivateFailed')
        );
      } finally {
        setActivatingPlanId(null);
      }
      return;
    }
    navigate('/checkout', { state: { plan, billingPeriod, resolution } });
  };

  if (loading) {
    return (
      <div className="py-20 flex justify-center">
        <div className="w-8 h-8 border-4 border-orange-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const styleSet = CARD_STYLES;

  const sectionPadding = compact
    ? 'pb-6 md:pb-8'
    : embedded
      ? 'pt-8 pb-8 md:pt-10 md:pb-20'
      : 'py-12 md:py-16';

  return (
    <section
      id="pricing"
      className={`${sectionPadding} bg-white dark:bg-dk-bg relative overflow-hidden transition-colors`}
    >
      {/* Dot grid background — match ContactPage / HeroPage */}
      <div className="absolute inset-0 opacity-[0.3] pointer-events-none" style={{
        backgroundImage: 'radial-gradient(#94a3b8 1px, transparent 1px)',
        backgroundSize: '24px 24px'
      }} />

      <div className="max-w-6xl mx-auto px-6 relative z-10">
        {!embedded && (
          <AnimatedSection className="text-center mb-8">
            {/* Badge — match HeroPage style */}
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-slate-100 dark:bg-dk-raised text-slate-700 dark:text-dk-text2 text-sm font-medium mb-5 border border-transparent">
              <span className="w-2 h-2 rounded-full bg-orange-500" />
              <span>{t('pricing.heroBadge')}</span>
            </div>

            <h2
              className="text-slate-900 dark:text-dk-text mb-4"
              style={{ fontSize: 'clamp(28px, 5vw, 48px)', lineHeight: 1.15, fontWeight: 600 }}
            >
              {t('pricing.heroTitlePrefix')}{' '}
              <span className="text-orange-500">{t('pricing.heroTitleHighlight')}</span>
            </h2>

            <p className="text-slate-600 dark:text-dk-text2 text-base md:text-lg max-w-2xl mx-auto leading-relaxed">
              {t('pricing.heroSubtitle')}
            </p>
          </AnimatedSection>
        )}

        {/* Pending scheduled plan change banner */}
        {pendingChange && (
          <div className="max-w-3xl mx-auto mb-6 rounded-xl border border-amber-300 dark:border-amber-800 bg-gradient-to-br from-amber-50 dark:from-amber-950/40 to-orange-50/40 dark:to-orange-950/40 p-4 flex items-start gap-4 shadow-sm">
            <div className="w-8 h-8 rounded-full bg-amber-500 text-white flex items-center justify-center shrink-0 mt-0.5">
              <FaClock className="w-4 h-4" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-amber-900 dark:text-amber-300 uppercase tracking-wide">
                  {t('pricing.pendingChangeBannerTitle')}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-dk-text2 mt-0.5">
                {t('pricing.pendingChangeBannerDesc', {
                  planName: pendingChange.plan_name,
                  period: pendingChange.billing_period === 'yearly' ? t('pricing.billingYearly') : t('pricing.billingMonthly'),
                  date: new Date(pendingChange.activate_after).toLocaleDateString(locale === 'vi' ? 'vi-VN' : 'en-US', { day: '2-digit', month: '2-digit', year: 'numeric' }),
                })}
              </p>
            </div>
          </div>
        )}

        {/* Current plan banner — chỉ hiện khi user đang dùng plan không có trong list public
            (gói custom / gói cũ đã soft-delete). Khi match card → card tự highlight, không cần banner. */}
        {customPlanInfo && (
          <div className={`max-w-3xl mx-auto mb-6 rounded-xl border-2 border-emerald-300 dark:border-emerald-800 bg-gradient-to-br from-emerald-50 dark:from-emerald-950/40 to-white dark:to-dk-surface p-5 flex items-start gap-4 shadow-sm`}>
            <div className="w-10 h-10 shrink-0 rounded-full bg-emerald-500 text-white flex items-center justify-center">
              <FaCheck className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap mb-1">
                <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-500 text-white text-[10px] font-bold uppercase tracking-wider">
                  {t('pricing.currentPlanBadge')}
                </span>
                {customPlanInfo.name && (
                  <span className="text-sm font-bold text-slate-900 dark:text-dk-text truncate">{customPlanInfo.name}</span>
                )}
                {customPlanInfo.code && (
                  <span className="text-xs text-emerald-700 dark:text-emerald-300 font-mono">{customPlanInfo.code}</span>
                )}
              </div>
              <p className="text-sm text-slate-600 dark:text-dk-text2 leading-relaxed mb-3">
                {customPlanInfo.code?.toLowerCase() === 'custom' || !customPlanInfo.code
                  ? t('pricing.customPlanBannerDesc')
                  : t('pricing.currentPlanNoExpiry')}
              </p>
              <button
                onClick={() => navigate('/app/billing')}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition-colors"
              >
                <FaCog className="w-3.5 h-3.5" />
                {t('pricing.customPlanBannerCta')}
              </button>
            </div>
          </div>
        )}

        {/* Billing period toggle */}
        {hasYearlyPricing && (
          <div className={`flex justify-center ${compact ? 'mb-4' : 'mb-6'}`}>
            <div className="inline-flex items-center rounded-full p-1 gap-1 bg-slate-100 dark:bg-dk-raised border border-slate-200 dark:border-dk-border">
              <button
                onClick={() => setBillingPeriod('monthly')}
                className={`px-5 py-2 rounded-full text-sm font-semibold transition-all ${
                  billingPeriod === 'monthly'
                    ? 'bg-white dark:bg-dk-surface text-slate-900 dark:text-dk-text shadow-sm'
                    : 'text-slate-500 dark:text-dk-muted hover:text-slate-700 dark:hover:text-dk-text'
                }`}
              >
                {t('pricing.billingMonthly')}
              </button>
              <button
                onClick={() => setBillingPeriod('yearly')}
                className={`px-5 py-2 rounded-full text-sm font-semibold transition-all flex items-center gap-2 ${
                  billingPeriod === 'yearly'
                    ? 'bg-white dark:bg-dk-surface text-slate-900 dark:text-dk-text shadow-sm'
                    : 'text-slate-500 dark:text-dk-muted hover:text-slate-700 dark:hover:text-dk-text'
                }`}
              >
                {t('pricing.billingYearly')}
                {billingPeriod !== 'yearly' && (
                  <span className="bg-emerald-500 text-white text-[10px] font-black px-1.5 py-0.5 rounded-full leading-none">
                    {t('pricing.saveLabel')}
                  </span>
                )}
              </button>
            </div>
          </div>
        )}

        <p className={`text-center text-xs text-slate-500 dark:text-dk-muted ${compact ? 'mb-4' : 'mb-6'}`}>
          {t('pricing.taxNoteKct')}
        </p>

        {/* Layout responsive: 1/2/3/4 cột tự cân đối để không bị lẻ card */}
        <div className={`grid ${compact ? 'gap-4' : 'gap-5'} mx-auto items-stretch ${
          plans.length === 1 ? 'grid-cols-1 max-w-md' :
          plans.length === 2 ? 'grid-cols-1 md:grid-cols-2 max-w-4xl' :
          plans.length === 4 ? 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 max-w-7xl' :
          'grid-cols-1 md:grid-cols-3 max-w-6xl'
        }`}>
          {plans.map((plan, index) => {
            const isCustom = isContactPlan(plan);
            const isCurrentCustom = isAuthenticated && !isEmployee && isCustom && activePlanIsCustom;
            const isOwnerCustomForEmployee = isAuthenticated && isEmployee && isCustom && activePlanIsCustom;
            const isCurrentStandard = isAuthenticated
              && !isCustom
              && !activePlanIsCustom
              && Number(plan.id) === Number(activePlanId)
              && billingPeriod === activeBillingPeriod;
            const isCurrentStandardPlan = isAuthenticated
              && activeContext?.type === 'self'
              && !isCustom
              && currentPlanId != null
              && Number(plan.id) === Number(currentPlanId)
              && billingPeriod === activeBillingPeriod;
            const isCurrentPlan = isCurrentCustom || isCurrentStandard || isOwnerCustomForEmployee || isCurrentStandardPlan;
            const planCode = String(plan.code || '').toLowerCase();
            const promotion = promotionsByPlanCode[planCode];
            const hasPromotion = !isCustom && promotion?.discountAmount > 0;

            const resolution = (!isAuthenticated || isEmployee || isCustom)
              ? { action: 'upgrade_now', amountToPay: 0, code: null, daysRemaining: 0 }
              : (planResolutions[plan.id] || resolvePlanChange({
                  currentPlan,
                  currentBillingPeriod: activeBillingPeriod,
                  subscriptionExpiresAt,
                  targetPlan: plan,
                  targetBillingPeriod: billingPeriod,
                  pendingChange,
                  now: new Date(),
                }));

            const isCurrentPlanCard = isCurrentPlan || (isAuthenticated && !isCustom && resolution.action === 'blocked' && resolution.code === 'SAME_PLAN');

            let ctaButtonText = '';
            let ctaButtonDisabled = activatingPlanId === plan.id;
            let ctaButtonAction = () => handlePlanClick(plan);
            let ctaButtonTitle = undefined;

            if (isCurrentPlanCard) {
              ctaButtonText = t('pricing.managePlan');
              ctaButtonAction = () => navigate('/app/billing');
            } else if (resolution.action === 'blocked') {
              ctaButtonDisabled = true;
              ctaButtonTitle = resolution.message || undefined;
              if (resolution.code === 'YEARLY_TO_MONTHLY') {
                ctaButtonText = t('pricing.yearlyToMonthlyBlocked');
              } else if (resolution.code === 'PENDING_DOWNGRADE') {
                ctaButtonText = t('pricing.pendingDowngradeBlocked');
              } else {
                ctaButtonText = t('pricing.currentPlan');
              }
            } else if (resolution.action === 'upgrade_pending') {
              ctaButtonText = t('pricing.upgradePending');
            } else if (resolution.action === 'schedule') {
              ctaButtonText = t('pricing.scheduleChange');
            } else {
              // upgrade_now
              if (currentPlan && subscriptionExpiresAt && new Date(subscriptionExpiresAt) > new Date()) {
                if (billingPeriod === 'yearly' && activeBillingPeriod === 'monthly') {
                  ctaButtonText = t('pricing.upgradeToYearly');
                } else {
                  ctaButtonText = t('pricing.upgradeNow');
                }
              } else {
                ctaButtonText = hasPromotion ? t('pricing.claimOffer') : getPlanCtaLabel(plan, t);
              }
            }

            const style = styleSet[index % styleSet.length];
            const PlanIcon = style.icon;
            const features = Array.isArray(plan.features)
              ? plan.features
              : JSON.parse(plan.features || '[]');
            const planName = getTranslatedPlanName(plan, t);
            const planDescription = getTranslatedPlanDescription(plan, t, locale);
            const rawPlanPrice = billingPeriod === 'yearly' && plan.price_yearly
              ? Number(plan.price_yearly)
              : Number(plan.price || 0);
            const promotedPrice = hasPromotion ? Number(promotion.finalAmount ?? rawPlanPrice) : rawPlanPrice;
            const _discountPct = hasPromotion && rawPlanPrice > 0
              ? Math.round(promotion.discountAmount / rawPlanPrice * 100)
              : 0;

            const currentPlanExpiryText = isCurrentStandardPlan && subscriptionExpiresAt
              ? new Date(subscriptionExpiresAt).toLocaleDateString(locale === 'vi' ? 'vi-VN' : 'en-US', { day: '2-digit', month: '2-digit', year: 'numeric' })
              : null;

            return (
              <AnimatedSection key={plan.id} delay={index * 80}>
                <div className={`group relative h-full rounded-2xl overflow-hidden flex flex-col transition-all duration-200 hover:-translate-y-0.5 ${
                  isCurrentPlanCard
                    ? 'bg-gradient-to-b from-emerald-50/80 via-white to-white dark:from-emerald-950/30 dark:via-dk-surface dark:to-dk-surface border-2 border-emerald-500/80 dark:border-emerald-500/60 shadow-lg shadow-emerald-500/10'
                    : style.wrapper
                }`}>
                  {/* Top accent strip */}
                  <div className={`h-1 w-full ${
                    isCurrentPlanCard
                      ? 'bg-gradient-to-r from-emerald-500 to-teal-500'
                      : 'bg-gradient-to-r from-orange-500/70 via-amber-400/70 to-orange-500/70 opacity-0 group-hover:opacity-100 transition-opacity duration-200'
                  }`} />

                  <div className="p-6 flex-1 flex flex-col">
                    {/* Current plan inline badge */}
                    {isCurrentPlanCard && (
                      <div className="mb-3">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 text-[11px] font-bold uppercase tracking-wider">
                          <FaCheck className="w-2.5 h-2.5" />
                          <span>{t('pricing.currentPlanBadge')}</span>
                        </span>
                      </div>
                    )}

                    {/* Plan name + icon */}
                    <div className="mb-4">
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <h3 className={`text-lg font-bold tracking-tight ${style.title}`}>{planName}</h3>
                        <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                          isCurrentPlanCard
                            ? 'bg-emerald-100 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/50'
                            : style.iconBg
                        }`}>
                          <PlanIcon className={`w-4 h-4 ${isCurrentPlanCard ? 'text-emerald-600 dark:text-emerald-400' : 'text-orange-500'}`} />
                        </div>
                      </div>
                      <p className={`text-xs leading-relaxed min-h-[36px] ${style.unit}`}>{planDescription}</p>
                      {isCurrentPlanCard && currentPlanExpiryText && (
                        <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium mt-1.5">
                          {t('pricing.currentPlanMeta', { date: currentPlanExpiryText })}
                        </p>
                      )}
                      {isCurrentPlanCard && !currentPlanExpiryText && (
                        <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium mt-1.5">
                          {t('pricing.currentPlanNoExpiry')}
                        </p>
                      )}
                    </div>

                    {/* Price */}
                    <div className="mb-5 pb-5 border-b border-slate-100 dark:border-dk-border">
                      {isCustom ? (
                        activePlanIsCustom ? (
                          <div>
                            {billingPeriod === 'yearly' && myCustomPlan?.priceYearly ? (
                              <div>
                                <div className="flex items-baseline gap-1">
                                  <span className={`text-2xl sm:text-3xl font-extrabold tracking-tight tabular-nums ${style.price}`}>
                                    {fmtVnd(myCustomPlan.priceYearly)}
                                  </span>
                                </div>
                                <div className={`text-xs mt-0.5 ${style.unit}`}>{t('pricing.perYear')}</div>
                                <div className="flex items-center gap-1.5 mt-1">
                                  <span className={`text-xs ${style.unit}`}>
                                    ≈ {fmtVnd(Math.round(Number(myCustomPlan.priceYearly) / 12))} / tháng
                                  </span>
                                </div>
                              </div>
                            ) : (
                              <div className="flex items-baseline gap-1">
                                <span className={`text-2xl sm:text-3xl font-extrabold tracking-tight tabular-nums ${style.price}`}>
                                  {fmtVnd(activePlanPrice || myCustomPlan?.price || 0)}
                                </span>
                                <span className={`text-xs font-medium ${style.unit}`}>{t('pricing.perMonth')}</span>
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className={`text-2xl font-extrabold tracking-tight ${style.price}`}>
                            {t('customPlan.priceLabel')}
                          </div>
                        )
                      ) : hasPromotion ? (
                        <div>
                          <div className="flex items-center gap-1.5 mb-1">
                            <span className={`text-xs line-through ${style.unit}`}>{fmtVnd(rawPlanPrice)}</span>
                            <span className="bg-emerald-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full leading-none">
                              -{fmtVnd(promotion.discountAmount)}
                            </span>
                          </div>
                          <div className="flex items-baseline gap-1">
                            <span className={`text-2xl sm:text-3xl font-extrabold tracking-tight tabular-nums ${style.price}`}>
                              {fmtVnd(promotedPrice)}
                            </span>
                            <span className={`text-xs font-medium ${style.unit}`}>
                              {billingPeriod === 'yearly' ? t('pricing.perYear') : t('pricing.perMonth')}
                            </span>
                          </div>
                        </div>
                      ) : billingPeriod === 'yearly' && plan.price_yearly ? (
                        <div>
                          <div className="flex items-baseline gap-1">
                            <span className={`text-2xl sm:text-3xl font-extrabold tracking-tight tabular-nums ${style.price}`}>
                              {fmtVnd(plan.price_yearly)}
                            </span>
                          </div>
                          <div className={`text-xs mt-0.5 ${style.unit}`}>{t('pricing.perYear')}</div>
                          <div className="flex items-center gap-1.5 mt-1">
                            <span className={`text-xs ${style.unit}`}>
                              ≈ {fmtVnd(Math.round(Number(plan.price_yearly) / 12))} / tháng
                            </span>
                            {calcSavings(plan.price, plan.price_yearly) > 0 && (
                              <span className="bg-emerald-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full leading-none">
                                -{calcSavings(plan.price, plan.price_yearly)}%
                              </span>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-baseline gap-1">
                          <span className={`text-2xl sm:text-3xl font-extrabold tracking-tight tabular-nums ${style.price}`}>
                            {fmtVnd(plan.price)}
                          </span>
                          <span className={`text-xs font-medium ${style.unit}`}>{t('pricing.perMonth')}</span>
                        </div>
                      )}
                    </div>

                    {/* Features */}
                    <ul className="space-y-2.5 flex-1 mb-6">
                      {features.map((feature, i) => {
                        const featureText = (typeof feature === 'object' && feature !== null)
                          ? (feature[locale] || getTranslatedFeature(feature.vi || feature.en || '', t, locale))
                          : getTranslatedFeature(feature, t, locale);
                        return (
                          <li key={i} className="flex items-start gap-2.5">
                            <div className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${style.featureIcon}`}>
                              <FaCheckCircle className="w-2.5 h-2.5" />
                            </div>
                            <span className={`text-[13px] leading-snug ${style.feature}`}>{featureText}</span>
                          </li>
                        );
                      })}
                    </ul>

                    {/* CTA */}
                    <button
                      onClick={ctaButtonAction}
                      disabled={ctaButtonDisabled}
                      title={ctaButtonTitle}
                      className={`w-full h-11 inline-flex items-center justify-center gap-2 px-4 rounded-xl font-semibold text-sm transition-all duration-150 active:scale-[0.99] disabled:opacity-60 disabled:cursor-not-allowed ${
                        isCurrentPlanCard
                          ? 'bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white shadow-md shadow-emerald-500/20'
                          : style.button
                      }`}
                    >
                      <span>{activatingPlanId === plan.id ? t('pricing.activating') : ctaButtonText}</span>
                      <FaArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                    </button>
                  </div>
                </div>
              </AnimatedSection>
            );
          })}
        </div>

        {!compact && (
          <p className="text-center text-sm text-slate-500 dark:text-dk-muted mt-10">
            Tất cả các gói đều bao gồm SSL miễn phí, backup hàng ngày và hỗ trợ kỹ thuật.
          </p>
        )}
      </div>

      {/* Day Loss Warning Modal */}
      {dayLossWarningPlan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white dark:bg-dk-surface border border-transparent rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3 text-amber-600 dark:text-amber-400">
              <div className="w-10 h-10 rounded-full bg-amber-100 dark:bg-amber-950/40 flex items-center justify-center shrink-0">
                <FaExclamationTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400" />
              </div>
              <h3 className="text-base font-bold text-slate-900 dark:text-dk-text">
                {t('pricing.dayLossWarningTitle')}
              </h3>
            </div>
            <p className="text-sm text-slate-600 dark:text-dk-text2 leading-relaxed">
              {t('pricing.dayLossWarningDesc', { days: dayLossWarningPlan.daysRemaining })}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDayLossWarningPlan(null)}
                className="px-4 py-2 rounded-lg text-xs font-semibold border border-slate-200 dark:border-dk-border text-slate-600 dark:text-dk-text2 hover:bg-slate-50 dark:hover:bg-dk-raised transition-colors"
              >
                {t('pricing.dayLossWarningCancel')}
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = dayLossWarningPlan.plan;
                  setDayLossWarningPlan(null);
                  handlePlanClick(target, true);
                }}
                className="px-4 py-2 rounded-lg text-xs font-bold bg-orange-600 text-white hover:bg-orange-700 transition-colors shadow-sm"
              >
                {t('pricing.dayLossWarningConfirm')}
              </button>
            </div>
          </div>
        </div>
      )}

      <CustomPlanBuilder
        open={showCustomBuilder}
        onClose={handleCloseCustomBuilder}
        billingPeriod={myCustomPlan?.customConfig?.billingPeriod || billingPeriod}
        initialQuantities={myCustomPlan?.customConfig?.quantities || (typeof myCustomPlan?.customConfig === 'object' ? myCustomPlan.customConfig : null)}
        reusePlanId={myCustomPlan?.customConfig ? myCustomPlan.id : null}
        glass={glass}
      />
    </section>
  );
}
