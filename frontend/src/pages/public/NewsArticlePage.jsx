import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  HiOutlineArrowLeft,
  HiOutlineArrowRight,
  HiOutlineCalendar,
  HiOutlineClock,
  HiOutlineEye,
  HiOutlineShare,
  HiOutlineUser,
} from 'react-icons/hi';
import {
  getPublicNewsBySlug,
  getNewsCategoryMeta,
  formatNewsDate,
  estimateReadingMinutes,
} from '../../services/news.service';
import { HELP_ARTICLE_BODY_RICH_CLASS } from '../../constants/helpArticleBodyStyle';
import { useI18n } from '../../i18n';
import PublicFooter from './components/PublicFooter';
import AppLink from '../../components/common/AppLink';

export default function NewsArticlePage() {
  const { t, locale } = useI18n();
  const { slug } = useParams();
  const [article, setArticle] = useState(null);
  const [related, setRelated] = useState([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const loadArticle = async () => {
      setLoading(true);
      setNotFound(false);
      try {
        const res = await getPublicNewsBySlug(slug);
        if (!cancelled) {
          const data = res?.data?.result || {};
          if (!data.article) {
            setNotFound(true);
          } else {
            setArticle(data.article);
            setRelated(data.related || []);
          }
        }
      } catch {
        if (!cancelled) {
          setNotFound(true);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    loadArticle();
    return () => {
      cancelled = true;
    };
  }, [slug]);

  useEffect(() => {
    if (!article) return;
    document.title = article.seo_title || `${article.title} | FounderAI`;
    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc && (article.seo_description || article.summary)) {
      metaDesc.setAttribute('content', article.seo_description || article.summary);
    }
  }, [article]);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success(t('news.copySuccess'));
    } catch {
      toast.error(t('news.copyError'));
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col bg-[#FBF8F3] dark:bg-dk-bg">
        <main className="flex-1 max-w-3xl w-full mx-auto px-4 sm:px-6 pt-28 pb-12 animate-pulse space-y-6">
          <div className="h-4 w-48 bg-[#ECE6DC] dark:bg-dk-raised rounded-full" />
          <div className="h-10 w-3/4 bg-[#ECE6DC] dark:bg-dk-raised rounded-lg" />
          <div className="h-72 bg-[#ECE6DC] dark:bg-dk-raised rounded-3xl" />
          <div className="space-y-3">
            <div className="h-4 w-full bg-[#ECE6DC] dark:bg-dk-raised rounded" />
            <div className="h-4 w-5/6 bg-[#ECE6DC] dark:bg-dk-raised rounded" />
          </div>
        </main>
        <PublicFooter />
      </div>
    );
  }

  if (notFound || !article) {
    return (
      <div className="min-h-screen flex flex-col bg-[#FBF8F3] dark:bg-dk-bg text-[#2C2825] dark:text-dk-text">
        <main className="flex-1 max-w-2xl mx-auto px-4 pt-32 pb-20 text-center">
          <h1 className="font-editorial text-2xl sm:text-3xl font-semibold mb-3">{t('news.notFoundTitle')}</h1>
          <p className="text-sm text-[#66625B] dark:text-dk-text2 mb-6">{t('news.notFoundDesc')}</p>
          <Link
            to="/tin-tuc"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] text-white text-sm font-semibold transition-colors"
          >
            <HiOutlineArrowLeft className="w-4 h-4" />
            <span>{t('news.backToNews')}</span>
          </Link>
        </main>
        <PublicFooter />
      </div>
    );
  }

  const catMeta = getNewsCategoryMeta(article.category, t);
  const readingMinutes = estimateReadingMinutes(article.body_html);
  const formattedViews = Number(article.view_count || 0).toLocaleString(locale === 'en' ? 'en-US' : 'vi-VN');

  return (
    <div className="min-h-screen flex flex-col bg-[#FBF8F3] dark:bg-dk-bg text-[#2C2825] dark:text-dk-text transition-colors">
      <article className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 pt-24 sm:pt-28 pb-14">
        {/* Breadcrumb */}
        <nav className="flex items-center gap-2 text-xs text-[#78726A] dark:text-dk-muted mb-6 flex-wrap">
          <Link to="/" className="hover:text-[#E85A1B] dark:hover:text-orange-400 transition-colors">
            {t('news.breadcrumbHome')}
          </Link>
          <span>/</span>
          <Link to="/tin-tuc" className="hover:text-[#E85A1B] dark:hover:text-orange-400 transition-colors">
            {t('news.breadcrumbNews')}
          </Link>
          <span>/</span>
          <span className="text-[#524E47] dark:text-dk-text2 font-medium truncate">{catMeta.label}</span>
        </nav>

        {/* Editorial Article Header */}
        <header className="mb-8">
          <span className={`inline-block px-3 py-1 rounded-full text-xs font-semibold mb-4 ${catMeta.badgeClass}`}>
            {catMeta.label}
          </span>
          <h1
            className="font-editorial font-semibold tracking-[-0.025em] text-[#2C2825] dark:text-dk-text leading-[1.15] mb-4 text-balance"
            style={{ fontSize: 'clamp(28px, 3.8vw, 44px)' }}
          >
            {article.title}
          </h1>
          {article.summary && (
            <p className="text-base sm:text-lg text-[#66625B] dark:text-dk-text2 leading-relaxed mb-6">
              {article.summary}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4 py-4 border-y border-[#E7DFD3] dark:border-dk-border text-xs text-[#78726A] dark:text-dk-text2">
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5 font-medium text-[#2C2825] dark:text-dk-text">
                <HiOutlineUser className="w-4 h-4 text-[#E85A1B]" />
                {article.author_name || 'FounderAI Team'}
              </span>
              <span className="inline-flex items-center gap-1.5 font-mono">
                <HiOutlineCalendar className="w-4 h-4" />
                {formatNewsDate(article.published_at || article.created_at, locale)}
              </span>
              <span className="inline-flex items-center gap-1.5 font-mono">
                <HiOutlineClock className="w-4 h-4" />
                {t('news.minutesRead', { minutes: readingMinutes })}
              </span>
              <span className="inline-flex items-center gap-1.5 font-mono">
                <HiOutlineEye className="w-4 h-4" />
                {t('news.viewsCount', { count: formattedViews })}
              </span>
            </div>

            <button
              type="button"
              onClick={handleCopyLink}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-[#E5DDD0] dark:border-dk-border bg-white dark:bg-dk-surface hover:bg-[#FFF7ED] hover:border-[#E85A1B]/40 dark:hover:bg-dk-raised text-[#524E47] dark:text-dk-text font-medium transition-colors"
            >
              <HiOutlineShare className="w-3.5 h-3.5 text-[#E85A1B]" />
              <span>{t('news.share')}</span>
            </button>
          </div>
        </header>

        {/* Framed Cover */}
        {article.cover_image_url && (
          <div className="mb-8 rounded-3xl overflow-hidden border border-[#ECE6DC] dark:border-dk-border bg-[#F3ECE1] dark:bg-dk-raised aspect-video">
            <img
              src={article.cover_image_url}
              alt={article.title}
              className="w-full h-full object-cover"
            />
          </div>
        )}

        {/* Paper White Reading Surface */}
        <div className="rounded-3xl bg-white dark:bg-dk-surface border border-[#ECE6DC] dark:border-dk-border p-6 sm:p-10 shadow-[0_12px_36px_-24px_rgba(44,40,37,0.12)]">
          <div
            className={`${HELP_ARTICLE_BODY_RICH_CLASS} text-[#2C2825] dark:text-dk-text2 [&_h2]:font-editorial [&_h2]:text-[#2C2825] [&_h2]:dark:text-dk-text [&_h3]:font-editorial [&_h3]:text-[#2C2825] [&_h3]:dark:text-dk-text [&_h4]:dark:text-dk-text [&_p]:dark:text-dk-text2 [&_li]:dark:text-dk-text2 [&_strong]:dark:text-dk-text [&_blockquote]:border-[#E85A1B] [&_blockquote]:dark:border-dk-border [&_code]:dark:bg-dk-raised [&_code]:dark:text-dk-text [&_img]:rounded-2xl [&_img]:border-[#ECE6DC] [&_img]:dark:border-dk-border [&_th]:dark:bg-dk-raised [&_th]:dark:border-dk-border [&_td]:dark:border-dk-border`}
            dangerouslySetInnerHTML={{ __html: article.body_html || '' }}
          />
        </div>

        {/* Warm Editorial CTA Banner */}
        <div className="mt-10 rounded-3xl bg-white dark:bg-dk-surface border border-[#ECE6DC] dark:border-dk-border p-6 sm:p-8 flex flex-col sm:flex-row items-center justify-between gap-5 shadow-[0_12px_32px_-24px_rgba(44,40,37,0.14)]">
          <div className="text-center sm:text-left">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-[0.14em] text-[#E85A1B] mb-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[#E85A1B]" />
              <span>FOUNDER AI</span>
            </div>
            <h2 className="font-editorial text-xl sm:text-2xl font-semibold text-[#2C2825] dark:text-dk-text mb-1">
              {t('news.articleCtaTitle')}
            </h2>
            <p className="text-sm text-[#66625B] dark:text-dk-text2">{t('news.articleCtaDesc')}</p>
          </div>
          <AppLink
            to="/register"
            className="shrink-0 inline-flex items-center gap-2 px-6 py-3 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] text-white text-sm font-semibold shadow-[0_8px_20px_-8px_rgba(232,90,27,0.5)] transition-colors"
          >
            <span>{t('news.articleCtaButton')}</span>
            <HiOutlineArrowRight className="w-4 h-4" />
          </AppLink>
        </div>

        {/* Related Articles */}
        {related.length > 0 && (
          <section className="mt-12 pt-10 border-t border-[#E7DFD3] dark:border-dk-border">
            <div className="flex items-center justify-between mb-6">
              <h2 className="font-editorial text-2xl font-semibold text-[#2C2825] dark:text-dk-text">
                {t('news.relatedTitle')}
              </h2>
              <Link
                to="/tin-tuc"
                className="text-xs font-semibold text-[#E85A1B] dark:text-orange-400 hover:underline inline-flex items-center gap-1"
              >
                <span>{t('news.viewAll')}</span>
                <HiOutlineArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {related.map((item) => {
                const meta = getNewsCategoryMeta(item.category, t);
                return (
                  <Link
                    key={item.id}
                    to={`/tin-tuc/${item.slug}`}
                    className="group rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface overflow-hidden hover:border-[#E85A1B]/45 transition-all"
                  >
                    <div className="aspect-[16/10] bg-[#F3ECE1] dark:bg-dk-raised overflow-hidden">
                      <img
                        src={item.cover_image_url || '/og-cover.png'}
                        alt={item.title}
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500"
                      />
                    </div>
                    <div className="p-4">
                      <span className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-semibold mb-2 ${meta.badgeClass}`}>
                        {meta.label}
                      </span>
                      <h3 className="font-editorial text-base font-semibold text-[#2C2825] dark:text-dk-text group-hover:text-[#E85A1B] dark:group-hover:text-orange-400 line-clamp-2 leading-snug">
                        {item.title}
                      </h3>
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        )}
      </article>

      <PublicFooter />
    </div>
  );
}
