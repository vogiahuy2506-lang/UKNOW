import { useEffect, useState, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { FaCheck, FaArrowRight, FaCog, FaClock, FaExclamationTriangle } from 'react-icons/fa';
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
import { getHostMode, appUrl } from '../../../utils/hostMode.js';
import {
  isContactPlan,
  isFreePlan,
  getPlanCtaLabel,
  getTranslatedPlanName,
  getTranslatedPlanDescription,
  getTranslatedFeature,
} from '../../../utils/planTranslation.util';



import darkSculptureBg from '../../../assets/editorial/dark-sculpture-bg.jpg';

const TIER_INDEX_LABELS = ['01 · KHỞI ĐẦU', '02 · PHỔ BIẾN', '03 · MỞ RỘNG', '04 · DOANH NGHIỆP'];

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

export default function PricingSection({ embedded = false, compact = false, glass = false, onBeforeNavigate = null }) {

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
  const { data: rawPlans = EMPTY_PLANS, isLoading: loading, isError, refetch } = usePlansQuery();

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
        if (profile) {
          updateUser({
            ...user,
            ...profile,
            hasConsented: Boolean(user?.hasConsented || profile?.hasConsented),
            consentVersionOutdated: user?.hasConsented ? false : Boolean(profile?.consentVersionOutdated),
          });
        }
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

  const redirectToAppAuthForPricing = useCallback(() => {
    const isAppHost = typeof window !== 'undefined' && getHostMode(window.location.hostname) === 'app';
    if (!isAppHost && typeof window !== 'undefined') {
      const target = appUrl('/login?redirect=/pricing');
      if (/^https?:\/\//i.test(target)) {
        window.location.href = target;
        return;
      }
    }
    navigate('/login?redirect=/pricing');
  }, [navigate]);

  const openCustomBuilder = async () => {
    if (!isAuthenticated) {
      redirectToAppAuthForPricing();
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
      redirectToAppAuthForPricing();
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
        onBeforeNavigate?.();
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
    onBeforeNavigate?.();
    navigate('/checkout', { state: { plan, billingPeriod, resolution } });
  };

  if (loading) {
    return (
      <div className="py-20 flex justify-center">
        <div className="w-8 h-8 border-4 border-orange-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const sectionPadding = compact
    ? 'pb-6 md:pb-8'
    : embedded
      ? 'pt-8 pb-8 md:pt-10 md:pb-20'
      : 'py-12 md:py-16';

  return (
    <section
      id="pricing"
      className={`${sectionPadding} bg-[#FBF8F3] dark:bg-dk-bg relative overflow-hidden transition-colors`}
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 relative z-10">
        {!embedded && (
          <AnimatedSection className="text-center mb-10">
            <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-white dark:bg-dk-raised border border-[#E7DFD3] dark:border-dk-border text-[#451A03] dark:text-orange-300 text-xs font-medium mb-4">
              <span className="w-1.5 h-1.5 rounded-full bg-[#E85A1B]" />
              <span>{t('pricing.heroBadge')}</span>
            </div>

            <h2
              className="font-editorial text-[#141413] dark:text-dk-text mb-3 tracking-[-0.025em] font-semibold"
              style={{ fontSize: 'clamp(30px, 4.4vw, 48px)', lineHeight: 1.08 }}
            >
              {t('pricing.heroTitlePrefix')}{' '}
              <em className="italic font-normal text-[#E85A1B]">{t('pricing.heroTitleHighlight')}</em>
            </h2>

            <p className="text-[#66625B] dark:text-dk-text2 text-sm sm:text-base max-w-2xl mx-auto leading-relaxed">
              {t('pricing.heroSubtitle')}
            </p>
          </AnimatedSection>
        )}

        {/* Pending scheduled plan change banner */}
        {pendingChange && (
          <div className="max-w-3xl mx-auto mb-6 rounded-xl border border-amber-300 dark:border-amber-800 bg-[#FEF3C7]/60 dark:bg-amber-950/30 p-4 flex items-start gap-4 shadow-sm">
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
          <div className="max-w-3xl mx-auto mb-6 rounded-xl border-2 border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 p-5 flex items-start gap-4 shadow-sm">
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

        {/* Billing period toggle — Warm Editorial Pill */}
        {hasYearlyPricing && (
          <div className={`flex justify-center ${compact ? 'mb-4' : 'mb-5'}`}>
            <div className="inline-flex items-center rounded-full p-1 gap-1 bg-[#F2ECE1] dark:bg-dk-raised border border-[#E5DDD0] dark:border-dk-border">
              <button
                type="button"
                onClick={() => setBillingPeriod('monthly')}
                className={`px-5 py-2 rounded-full text-xs sm:text-sm font-semibold transition-colors ${
                  billingPeriod === 'monthly'
                    ? 'bg-[#E85A1B] text-white dark:bg-orange-500'
                    : 'text-[#66625B] dark:text-dk-text2 hover:text-[#141413] dark:hover:text-dk-text'
                }`}
              >
                {t('pricing.billingMonthly')}
              </button>
              <button
                type="button"
                onClick={() => setBillingPeriod('yearly')}
                className={`px-5 py-2 rounded-full text-xs sm:text-sm font-semibold transition-colors flex items-center gap-2 ${
                  billingPeriod === 'yearly'
                    ? 'bg-[#E85A1B] text-white dark:bg-orange-500'
                    : 'text-[#66625B] dark:text-dk-text2 hover:text-[#141413] dark:hover:text-dk-text'
                }`}
              >
                <span>{t('pricing.billingYearly')}</span>
                {billingPeriod !== 'yearly' && (
                  <span className="bg-[#E85A1B] text-white text-[10px] font-bold px-2 py-0.5 rounded-full leading-none">
                    {t('pricing.saveLabel')}
                  </span>
                )}
              </button>
            </div>
          </div>
        )}

        <p className={`text-center text-xs font-mono text-[#78726A] dark:text-dk-muted ${compact ? 'mb-5' : 'mb-8'}`}>
          {t('pricing.taxNoteKct')}
        </p>

        {/* Layout responsive: 1/2/3/4 cột tự cân đối để không bị lẻ card */}
        {plans.length === 0 ? (
          <div className="max-w-lg mx-auto rounded-2xl border border-stone-200/90 dark:border-dk-border bg-[#FBF9F6] dark:bg-dk-surface px-6 py-10 text-center">
            <p className="text-sm font-semibold text-slate-900 dark:text-dk-text mb-1.5">
              {isError
                ? 'Không tải được bảng giá lúc này'
                : 'Bảng giá đang được cập nhật'}
            </p>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-dk-text2 mb-5">
              Vui lòng thử tải lại hoặc liên hệ đội ngũ FounderAI để nhận tư vấn gói phù hợp.
            </p>
            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => refetch()}
                className="px-4 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-sm font-semibold transition-colors"
              >
                Tải lại bảng giá
              </button>
              <a
                href="/contact"
                className="px-4 py-2 rounded-xl border border-stone-300 dark:border-dk-border bg-white dark:bg-dk-raised text-slate-700 dark:text-dk-text text-sm font-medium hover:border-orange-300 transition-colors"
              >
                Liên hệ tư vấn
              </a>
            </div>
          </div>
        ) : (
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

            const isFeaturedDark = !isCurrentPlanCard && (plan.is_popular || (plans.length >= 3 && index === 1));
            const tierLabel = TIER_INDEX_LABELS[index] || `0${index + 1} · GÓI DỊCH VỤ`;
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
              <AnimatedSection key={plan.id} delay={index * 70}>
                <div className={`group relative h-full rounded-3xl overflow-hidden flex flex-col transition-all duration-200 ${
                  isFeaturedDark
                    ? 'bg-[#0F1115] text-white border border-white/15 shadow-[0_24px_56px_-20px_rgba(15,17,21,0.35)]'
                    : isCurrentPlanCard
                      ? 'bg-white dark:bg-dk-surface text-[#141413] dark:text-dk-text border border-[#E85A1B]/50 ring-1 ring-[#E85A1B]/15'
                      : 'bg-white dark:bg-dk-surface text-[#141413] dark:text-dk-text border border-[#ECE6DC] dark:border-dk-border hover:border-[#D9CFC0] dark:hover:border-orange-700/60'
                }`}>
                  {isFeaturedDark && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 opacity-20"
                      style={{
                        backgroundImage: `url(${darkSculptureBg})`,
                        backgroundSize: 'cover',
                        backgroundPosition: 'center',
                      }}
                    />
                  )}

                  <div className="relative z-10 p-6 sm:p-7 flex-1 flex flex-col">
                    {/* Top meta row: Tier label or Current / Popular badge */}
                    <div className="flex items-center justify-between gap-2 mb-5">
                      <span className={`font-mono text-[10px] tracking-[0.14em] uppercase ${
                        isFeaturedDark ? 'text-[#FF8A50]' : 'text-[#8A847A] dark:text-dk-muted'
                      }`}>
                        {tierLabel}
                      </span>
                      {isCurrentPlanCard ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60 text-[10px] font-semibold">
                          <FaCheck className="w-2.5 h-2.5" />
                          <span>{t('pricing.currentPlanBadge')}</span>
                        </span>
                      ) : isFeaturedDark ? (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#E85A1B] text-white text-[10px] font-semibold">
                          Khuyên dùng
                        </span>
                      ) : null}
                    </div>

                    {/* Plan name + description */}
                    <div className="mb-5">
                      <h3 className={`font-editorial text-2xl font-semibold tracking-[-0.02em] mb-1.5 ${
                        isFeaturedDark ? 'text-white' : 'text-[#141413] dark:text-dk-text'
                      }`}>
                        {planName}
                      </h3>
                      <p className={`text-xs sm:text-[13px] leading-relaxed min-h-[38px] ${
                        isFeaturedDark ? 'text-stone-400' : 'text-[#66625B] dark:text-dk-text2'
                      }`}>
                        {planDescription}
                      </p>
                      {isCurrentPlanCard && (
                        <p className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400 mt-1.5">
                          {currentPlanExpiryText
                            ? t('pricing.currentPlanMeta', { date: currentPlanExpiryText })
                            : t('pricing.currentPlanNoExpiry')}
                        </p>
                      )}
                    </div>

                    {/* Price */}
                    <div className={`mb-6 pb-6 border-b ${
                      isFeaturedDark ? 'border-white/10' : 'border-[#F0EAE0] dark:border-dk-border'
                    }`}>
                      {isCustom ? (
                        activePlanIsCustom ? (
                          <div>
                            {billingPeriod === 'yearly' && myCustomPlan?.priceYearly ? (
                              <div>
                                <div className="flex items-baseline gap-1.5">
                                  <span className={`font-editorial text-3xl sm:text-[34px] font-semibold tracking-tight tabular-nums ${isFeaturedDark ? 'text-white' : 'text-[#141413] dark:text-dk-text'}`}>
                                    {fmtVnd(myCustomPlan.priceYearly)}
                                  </span>
                                </div>
                                <div className={`text-xs mt-1 ${isFeaturedDark ? 'text-stone-400' : 'text-[#78726A] dark:text-dk-muted'}`}>
                                  {t('pricing.perYear')} · ≈ {fmtVnd(Math.round(Number(myCustomPlan.priceYearly) / 12))} / tháng
                                </div>
                              </div>
                            ) : (
                              <div className="flex items-baseline gap-1.5">
                                <span className={`font-editorial text-3xl sm:text-[34px] font-semibold tracking-tight tabular-nums ${isFeaturedDark ? 'text-white' : 'text-[#141413] dark:text-dk-text'}`}>
                                  {fmtVnd(activePlanPrice || myCustomPlan?.price || 0)}
                                </span>
                                <span className={`text-xs font-mono ${isFeaturedDark ? 'text-stone-400' : 'text-[#78726A] dark:text-dk-muted'}`}>
                                  {t('pricing.perMonth')}
                                </span>
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className={`font-editorial text-2xl sm:text-3xl font-semibold tracking-tight ${isFeaturedDark ? 'text-white' : 'text-[#141413] dark:text-dk-text'}`}>
                            {t('customPlan.priceLabel')}
                          </div>
                        )
                      ) : hasPromotion ? (
                        <div>
                          <div className="flex items-center gap-2 mb-1">
                            <span className={`text-xs line-through font-mono ${isFeaturedDark ? 'text-stone-500' : 'text-[#8A847A] dark:text-dk-muted'}`}>
                              {fmtVnd(rawPlanPrice)}
                            </span>
                            <span className="bg-[#E85A1B] text-white text-[10px] font-bold px-2 py-0.5 rounded-full leading-none">
                              -{fmtVnd(promotion.discountAmount)}
                            </span>
                          </div>
                          <div className="flex items-baseline gap-1.5">
                            <span className={`font-editorial text-3xl sm:text-[34px] font-semibold tracking-tight tabular-nums ${isFeaturedDark ? 'text-white' : 'text-[#141413] dark:text-dk-text'}`}>
                              {fmtVnd(promotedPrice)}
                            </span>
                            <span className={`text-xs font-mono ${isFeaturedDark ? 'text-stone-400' : 'text-[#78726A] dark:text-dk-muted'}`}>
                              {billingPeriod === 'yearly' ? t('pricing.perYear') : t('pricing.perMonth')}
                            </span>
                          </div>
                        </div>
                      ) : billingPeriod === 'yearly' && plan.price_yearly ? (
                        <div>
                          <div className="flex items-baseline gap-1.5">
                            <span className={`font-editorial text-3xl sm:text-[34px] font-semibold tracking-tight tabular-nums ${isFeaturedDark ? 'text-white' : 'text-[#141413] dark:text-dk-text'}`}>
                              {fmtVnd(plan.price_yearly)}
                            </span>
                            <span className={`text-xs font-mono ${isFeaturedDark ? 'text-stone-400' : 'text-[#78726A] dark:text-dk-muted'}`}>
                              {t('pricing.perYear')}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 mt-1.5">
                            <span className={`text-xs font-mono ${isFeaturedDark ? 'text-stone-400' : 'text-[#78726A] dark:text-dk-muted'}`}>
                              ≈ {fmtVnd(Math.round(Number(plan.price_yearly) / 12))} / tháng
                            </span>
                            {calcSavings(plan.price, plan.price_yearly) > 0 && (
                              <span className="bg-[#E85A1B] text-white text-[10px] font-bold px-2 py-0.5 rounded-full leading-none">
                                -{calcSavings(plan.price, plan.price_yearly)}%
                              </span>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-baseline gap-1.5">
                          <span className={`font-editorial text-3xl sm:text-[34px] font-semibold tracking-tight tabular-nums ${isFeaturedDark ? 'text-white' : 'text-[#141413] dark:text-dk-text'}`}>
                            {fmtVnd(plan.price)}
                          </span>
                          <span className={`text-xs font-mono ${isFeaturedDark ? 'text-stone-400' : 'text-[#78726A] dark:text-dk-muted'}`}>
                            {t('pricing.perMonth')}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Features */}
                    <ul className="space-y-3 flex-1 mb-7">
                      {features.map((feature, i) => {
                        const featureText = (typeof feature === 'object' && feature !== null)
                          ? (feature[locale] || getTranslatedFeature(feature.vi || feature.en || '', t, locale))
                          : getTranslatedFeature(feature, t, locale);
                        return (
                          <li key={i} className="flex items-start gap-2.5">
                            <FaCheck className={`w-3 h-3 shrink-0 mt-1 ${
                              isFeaturedDark ? 'text-[#FF8A50]' : 'text-[#E85A1B] dark:text-orange-400'
                            }`} />
                            <span className={`text-[13.5px] leading-snug ${
                              isFeaturedDark ? 'text-stone-200' : 'text-[#4A4640] dark:text-dk-text2'
                            }`}>
                              {featureText}
                            </span>
                          </li>
                        );
                      })}
                    </ul>

                    {/* CTA */}
                    <button
                      type="button"
                      onClick={ctaButtonAction}
                      disabled={ctaButtonDisabled}
                      title={ctaButtonTitle}
                      className={`w-full h-11 inline-flex items-center justify-center gap-2 px-5 rounded-full font-semibold text-sm transition-colors disabled:opacity-60 disabled:cursor-not-allowed ${
                        isCurrentPlanCard
                          ? 'bg-[#F4EFE6] hover:bg-[#EAE1D3] text-[#141413] dark:bg-dk-raised dark:text-dk-text border border-[#E5DDD0] dark:border-dk-border'
                          : isFeaturedDark
                            ? 'bg-[#E85A1B] hover:bg-[#D14C12] text-white'
                            : 'bg-[#141413] hover:bg-[#E85A1B] text-white dark:bg-orange-500 dark:hover:bg-orange-600'
                      }`}
                    >
                      <span>{activatingPlanId === plan.id ? t('pricing.activating') : ctaButtonText}</span>
                      <FaArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
                    </button>
                  </div>
                </div>
              </AnimatedSection>
            );
          })}
        </div>
        )}

        {!compact && (
          <p className="text-center text-xs font-mono text-[#78726A] dark:text-dk-muted mt-10">
            Tất cả các gói đều bao gồm SSL miễn phí, sao lưu hàng ngày và hỗ trợ kỹ thuật 1-1.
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
