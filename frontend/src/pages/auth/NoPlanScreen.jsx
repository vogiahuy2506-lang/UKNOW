import { useNavigate } from 'react-router-dom';
import {
  HiOutlineArrowRight,
  HiOutlineHome,
  HiOutlineLockClosed,
  HiOutlineLogout,
  HiOutlineOfficeBuilding,
  HiOutlineUserCircle,
} from 'react-icons/hi';
import { useAuthStore } from '../../stores/authStore';
import { useI18n } from '../../i18n';
import MarketingLink from '../../components/common/MarketingLink';
import { appPath } from '../../utils/hostMode';
import founderaiLogo from '../../assets/icons/founderai-logo.png';
import heroSunlitBg from '../../assets/editorial/hero-sunlit-bg.jpg';

const NoPlanScreen = () => {
  const { t } = useI18n();
  const { logout, user, switchContext } = useAuthStore();
  const navigate = useNavigate();
  const memberships = user?.memberships || [];

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const handleEnterWorkspace = async (ownerId) => {
    await switchContext(ownerId);
    navigate(appPath('/'));
  };

  return (
    <div className="min-h-screen relative flex flex-col bg-[#FBF8F3] dark:bg-dk-bg text-[#2C2825] dark:text-dk-text overflow-x-clip">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[360px] opacity-65 dark:opacity-12"
        style={{
          backgroundImage: `url(${heroSunlitBg})`,
          backgroundSize: 'cover',
          backgroundPosition: 'center top',
          maskImage: 'linear-gradient(to bottom, black 35%, transparent 100%)',
          WebkitMaskImage: 'linear-gradient(to bottom, black 35%, transparent 100%)',
        }}
      />

      <header className="relative z-10 w-full max-w-5xl mx-auto px-4 sm:px-6 pt-5 pb-2 flex items-center justify-between">
        <MarketingLink to="/" className="inline-flex items-center gap-2.5">
          <img src={founderaiLogo} alt="FounderAI" className="w-8 h-8 object-contain shrink-0" />
          <span className="font-editorial font-semibold text-lg tracking-[-0.02em] text-[#2C2825] dark:text-dk-text">
            FounderAI
          </span>
        </MarketingLink>

        <button
          type="button"
          onClick={handleLogout}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white/90 dark:bg-dk-surface border border-[#E7DFD3] dark:border-dk-border text-xs font-semibold text-[#66625B] dark:text-dk-text2 hover:text-red-600 hover:border-red-200 transition-colors"
        >
          <HiOutlineLogout className="w-3.5 h-3.5" />
          <span>{t('noPlan.logout')}</span>
        </button>
      </header>

      <main className="relative z-10 flex-1 flex items-center px-4 py-10 sm:py-16">
        <div className="w-full max-w-5xl mx-auto grid lg:grid-cols-[1.1fr_0.9fr] gap-6 items-stretch">
          {/* Left: Warm Editorial Plan Prompt */}
          <section className="rounded-3xl bg-white dark:bg-dk-surface border border-[#E7DFD3] dark:border-dk-border p-7 sm:p-10 shadow-[0_24px_60px_-28px_rgba(44,40,37,0.12)] flex flex-col justify-between">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full px-3.5 py-1 text-xs font-semibold bg-[#FFF3EC] dark:bg-orange-950/40 border border-[#F5D6C3] dark:border-orange-800 text-[#C84A12] dark:text-orange-300">
                <span className="w-1.5 h-1.5 rounded-full bg-[#E85A1B]" />
                {t('noPlan.accountReady')}
              </div>

              <div className="mt-6 w-12 h-12 rounded-2xl bg-[#FFF3EC] dark:bg-orange-950/40 border border-[#F5D6C3] dark:border-orange-800 flex items-center justify-center">
                <HiOutlineLockClosed className="w-6 h-6 text-[#E85A1B] dark:text-orange-400" />
              </div>

              <h1 className="mt-5 font-editorial text-3xl sm:text-4xl font-semibold leading-[1.12] tracking-[-0.02em] text-[#2C2825] dark:text-dk-text">
                {t('noPlan.title')}
              </h1>
              <p className="mt-4 text-sm sm:text-base leading-relaxed text-[#66625B] dark:text-dk-text2 max-w-xl">
                {t('noPlan.description')}
                {memberships.length > 0
                  ? t('noPlan.descriptionWithMembership')
                  : t('noPlan.descriptionWithoutMembership')}
              </p>
            </div>

            <div className="mt-8 flex flex-col sm:flex-row gap-3">
              <MarketingLink
                to="/pricing"
                className="inline-flex items-center justify-center gap-2 rounded-full px-6 py-3.5 text-sm font-semibold text-white bg-[#E85A1B] hover:bg-[#D14C12] shadow-[0_8px_20px_-8px_rgba(232,90,27,0.5)] transition-colors"
              >
                <span>{t('noPlan.viewPlans')}</span>
                <HiOutlineArrowRight className="w-4 h-4" />
              </MarketingLink>
              <MarketingLink
                to="/"
                className="inline-flex items-center justify-center gap-2 rounded-full border border-[#E5DDD0] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-raised px-6 py-3.5 text-sm font-semibold text-[#524E47] dark:text-dk-text hover:bg-[#F4EFE6] dark:hover:bg-dk-strong transition-colors"
              >
                <HiOutlineHome className="w-4 h-4" />
                <span>{t('noPlan.goHome')}</span>
              </MarketingLink>
            </div>
          </section>

          {/* Right: User & Workspace Switcher */}
          <aside className="rounded-3xl border border-[#E7DFD3] dark:border-dk-border bg-white dark:bg-dk-surface p-6 sm:p-8 flex flex-col justify-between">
            <div>
              <div className="flex items-start gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-[#FFF3EC] dark:bg-orange-950/40 border border-[#F5D6C3] dark:border-orange-800 flex items-center justify-center shrink-0">
                  <HiOutlineUserCircle className="w-6 h-6 text-[#E85A1B] dark:text-orange-400" />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-[#E85A1B] dark:text-orange-400">
                    {t('noPlan.signedInAs')}
                  </p>
                  <h2 className="mt-0.5 font-editorial text-xl font-semibold text-[#2C2825] dark:text-dk-text truncate">
                    {user?.fullName || user?.username || user?.email}
                  </h2>
                  {user?.email && (
                    <p className="mt-0.5 text-xs text-[#78726A] dark:text-dk-text2 truncate">{user.email}</p>
                  )}
                </div>
              </div>

              {memberships.length > 0 ? (
                <div className="mt-6 space-y-2.5">
                  <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-[#8A847A] dark:text-dk-muted">
                    {t('noPlan.enterWorkspace')}
                  </p>
                  {memberships.map((m) => (
                    <button
                      key={m.ownerId}
                      type="button"
                      onClick={() => handleEnterWorkspace(m.ownerId)}
                      className="w-full flex items-center gap-3 p-3.5 rounded-2xl border border-[#F5D6C3] dark:border-orange-800 bg-[#FFF7ED]/70 dark:bg-orange-950/30 hover:bg-[#FFF3EC] dark:hover:bg-orange-950/50 transition-colors text-left group"
                    >
                      <div className="w-10 h-10 rounded-full bg-[#E85A1B] text-white flex items-center justify-center font-semibold text-sm shrink-0">
                        {(m.ownerName || m.ownerUsername || '?')[0].toUpperCase()}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-[#2C2825] dark:text-dk-text truncate">
                          {m.ownerName || m.ownerUsername}
                        </p>
                        <p className="text-xs text-[#66625B] dark:text-dk-text2 flex items-center gap-1">
                          <HiOutlineOfficeBuilding className="w-3.5 h-3.5" />
                          <span>{t('noPlan.employee')}</span>
                        </p>
                      </div>
                      <HiOutlineArrowRight className="w-4 h-4 text-[#E85A1B] group-hover:translate-x-0.5 transition-transform" />
                    </button>
                  ))}
                </div>
              ) : (
                <div className="mt-6 rounded-2xl bg-[#FBF8F3] dark:bg-dk-raised border border-[#ECE6DC] dark:border-dk-border p-4">
                  <p className="text-sm leading-relaxed text-[#66625B] dark:text-dk-text2">
                    {t('noPlan.homeHint')}
                  </p>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleLogout}
              className="mt-6 w-full inline-flex items-center justify-center gap-2 rounded-full border border-[#E5DDD0] dark:border-dk-border bg-white dark:bg-dk-inset px-5 py-2.5 text-sm font-semibold text-[#66625B] dark:text-dk-text2 transition-colors hover:border-red-200 dark:hover:border-red-800 hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-600 dark:hover:text-red-400"
            >
              <HiOutlineLogout className="w-4 h-4" />
              <span>{t('noPlan.logout')}</span>
            </button>
          </aside>
        </div>
      </main>
    </div>
  );
};

export default NoPlanScreen;
