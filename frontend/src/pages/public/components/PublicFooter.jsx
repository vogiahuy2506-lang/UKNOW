import { Link } from 'react-router-dom';
import AppLink from '../../../components/common/AppLink';
import { useI18n } from '../../../i18n';
import founderaiLogo from '../../../assets/icons/founderai-logo.png';

export default function PublicFooter() {
  const { t } = useI18n();

  const legalLinks = [
    { href: '/privacy-policy', label: t('footer.privacyPolicy') },
    { href: '/public-dpa', label: t('footer.dpaPolicy') },
    { href: '/terms', label: t('footer.termsOfService') },
    { href: '/service-terms', label: t('footer.serviceTerms') },
    { href: '/rights-and-duties', label: t('footer.rightsAndDuties') },
  ];

  const commerceLinks = [
    { href: '/pricing-policy', label: t('footer.pricingPolicy') },
    { href: '/payment-policy', label: t('footer.paymentPolicy') },
    { href: '/service-delivery-policy', label: t('footer.serviceDeliveryPolicy') },
    { href: '/refund-policy', label: t('footer.refundPolicy') },
    { href: '/complaint-policy', label: t('footer.complaintPolicy') },
    { href: '/support', label: t('footer.supportPolicy') },
  ];

  return (
    <footer className="relative bg-[#0F1115] dark:bg-dk-inset text-slate-300 border-t border-white/10">
      {/* Subtle warm amber editorial top accent line */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-0 inset-x-0 h-px bg-gradient-to-r from-transparent via-[#E85A1B]/50 to-transparent"
      />

      <div className="max-w-[1160px] mx-auto px-6 py-16">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-10 lg:gap-12">
          {/* Cột 1: Brand + Pháp nhân DIGISO */}
          <div className="md:col-span-5 space-y-5">
            <Link to="/" className="flex items-center gap-2.5 w-fit group">
              <img src={founderaiLogo} alt="FounderAI" className="w-9 h-9 object-contain shrink-0" />
              <span className="font-editorial text-xl font-semibold tracking-[-0.02em] text-white group-hover:text-orange-300 transition-colors">
                FounderAI
              </span>
            </Link>

            <p className="text-slate-300/90 text-sm leading-relaxed max-w-md">
              {t('footer.publicBrandDesc')}
            </p>

            <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-4 space-y-1.5 text-xs text-slate-400 leading-relaxed max-w-lg">
              <p className="font-semibold text-slate-200">{t('footer.companyName')}</p>
              <p>{t('footer.companyAddress')}</p>
              <p>{t('footer.companyRep')}</p>
              <p>{t('footer.companyLicense')}</p>
              <p className="pt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-200 font-medium">
                <span className="font-mono tabular-nums">{t('footer.companyPhone')}</span>
                <span className="text-slate-600">·</span>
                <a href="mailto:info@digiso.vn" className="hover:text-[#E85A1B] transition-colors">
                  info@digiso.vn
                </a>
              </p>
            </div>
          </div>

          {/* Cột 2: Sản phẩm */}
          <div className="md:col-span-2">
            <h4 className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-slate-500 mb-4">
              Sản phẩm
            </h4>
            <ul className="space-y-3 text-sm text-slate-300">
              <li><Link to="/" className="hover:text-white transition-colors">{t('navbar.home')}</Link></li>
              <li><Link to="/pricing" className="hover:text-white transition-colors">{t('footer.pricing')}</Link></li>
              <li><Link to="/tin-tuc" className="hover:text-white transition-colors">{t('news.navLabel')}</Link></li>
              <li><Link to="/contact" className="hover:text-white transition-colors">{t('footer.contact')}</Link></li>
              <li><AppLink to="/" className="text-orange-300 hover:text-orange-200 font-medium transition-colors">Vào Workspace →</AppLink></li>
            </ul>
          </div>

          {/* Cột 3: Pháp lý & Chính sách thương mại */}
          <div className="md:col-span-5">
            <h4 className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-slate-500 mb-4">
              {t('footer.policies')}
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2.5">
              <ul className="space-y-2.5 text-sm text-slate-400">
                {legalLinks.map((item) => (
                  <li key={item.href}>
                    <a href={item.href} className="hover:text-white transition-colors leading-relaxed block">
                      {item.label}
                    </a>
                  </li>
                ))}
              </ul>
              <ul className="space-y-2.5 text-sm text-slate-400">
                {commerceLinks.map((item) => (
                  <li key={item.href}>
                    <a href={item.href} className="hover:text-white transition-colors leading-relaxed block">
                      {item.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Bar: Copyright + Quick Nav + Logo BCT (clear of floating chat widget) */}
      <div className="border-t border-white/10 bg-[#0A0C0F] dark:bg-dk-inset">
        <div className="max-w-[1160px] mx-auto px-6 pt-5 pb-24 sm:pb-6 lg:pr-52 flex flex-col sm:flex-row items-center justify-between gap-4">
          <p className="text-xs text-slate-500 text-center sm:text-left">
            {t('footer.publicBottomCopyright')}
          </p>

          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-slate-400">
            <Link to="/pricing" className="hover:text-white transition-colors">{t('footer.pricing')}</Link>
            <Link to="/tin-tuc" className="hover:text-white transition-colors">{t('news.navLabel')}</Link>
            <Link to="/contact" className="hover:text-white transition-colors">{t('footer.contact')}</Link>
            <AppLink to="/register" className="hover:text-white transition-colors">{t('footer.register')}</AppLink>
            <AppLink to="/login" className="hover:text-white transition-colors">{t('footer.login')}</AppLink>
            <a
              href="https://online.gov.vn/nen-tang/145bbf19-7882-4268-8ec1-3af7e73ae5b5"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center hover:opacity-90 transition-opacity"
              title="Đã thông báo với Bộ Công Thương"
            >
              <img
                src="/logo-bct.png"
                alt="Đã thông báo Bộ Công Thương"
                className="h-9 w-auto object-contain"
              />
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
