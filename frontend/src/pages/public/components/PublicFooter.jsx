import { Link } from 'react-router-dom';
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
    <footer className="bg-slate-950 dark:bg-dk-inset border-t border-slate-800/90 dark:border-dk-border text-slate-300">
      <div className="max-w-7xl mx-auto px-6 py-14">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-10 lg:gap-12">
          {/* Cột 1: Brand + Pháp nhân DIGISO */}
          <div className="md:col-span-5 space-y-4">
            <Link to="/" className="flex items-center gap-3 w-fit group">
              <img src={founderaiLogo} alt="FounderAI" className="w-10 h-10 object-contain" />
              <span className="text-xl font-bold tracking-tight text-white group-hover:text-orange-400 transition-colors">
                FounderAI
              </span>
            </Link>

            <p className="text-slate-300 text-sm sm:text-[15px] leading-relaxed max-w-md">
              {t('footer.publicBrandDesc')}
            </p>

            <div className="space-y-1.5 text-sm text-slate-400 leading-relaxed max-w-lg pt-1">
              <p className="font-semibold text-slate-200">{t('footer.companyName')}</p>
              <p>{t('footer.companyAddress')}</p>
              <p>{t('footer.companyRep')}</p>
              <p>{t('footer.companyLicense')}</p>
              <p className="pt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-200 font-medium">
                <span>{t('footer.companyPhone')}</span>
                <span className="text-slate-600">·</span>
                <a href="mailto:info@digiso.vn" className="hover:text-orange-400 transition-colors">
                  info@digiso.vn
                </a>
              </p>
            </div>
          </div>

          {/* Cột 2: Toàn bộ 11 Chính sách (chia 2 cột con cho cân đối) */}
          <div className="md:col-span-7">
            <h4 className="font-semibold text-sm uppercase tracking-wider text-white mb-4">
              {t('footer.policies')}
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-3">
              <ul className="space-y-3 text-sm text-slate-300">
                {legalLinks.map((item) => (
                  <li key={item.href}>
                    <a href={item.href} className="hover:text-orange-400 transition-colors leading-relaxed block">
                      {item.label}
                    </a>
                  </li>
                ))}
              </ul>
              <ul className="space-y-3 text-sm text-slate-300">
                {commerceLinks.map((item) => (
                  <li key={item.href}>
                    <a href={item.href} className="hover:text-orange-400 transition-colors leading-relaxed block">
                      {item.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Bar: Copyright + Quick Nav + Logo BCT */}
      <div className="border-t border-slate-800/80 dark:border-dk-border bg-slate-950/60 dark:bg-dk-inset">
        <div className="max-w-7xl mx-auto px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-4">
          <p className="text-sm text-slate-400 text-center sm:text-left">
            {t('footer.publicBottomCopyright')}
          </p>

          <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm text-slate-300">
            <Link to="/pricing" className="hover:text-white transition-colors">{t('footer.pricing')}</Link>
            <Link to="/tin-tuc" className="hover:text-white transition-colors">{t('news.navLabel')}</Link>
            <Link to="/contact" className="hover:text-white transition-colors">{t('footer.contact')}</Link>
            <Link to="/register" className="hover:text-white transition-colors">{t('footer.register')}</Link>
            <Link to="/login" className="hover:text-white transition-colors">{t('footer.login')}</Link>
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
                className="h-10 w-auto object-contain"
              />
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
