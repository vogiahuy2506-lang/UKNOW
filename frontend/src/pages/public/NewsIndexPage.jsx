import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  HiOutlineArrowRight,
  HiOutlineCalendar,
  HiOutlineNewspaper,
  HiOutlineSearch,
  HiOutlineSparkles,
  HiOutlineUser,
} from 'react-icons/hi';
import {
  listPublicNews,
  NEWS_CATEGORIES,
  getNewsCategoryMeta,
  formatNewsDate,
} from '../../services/news.service';
import { useI18n } from '../../i18n';
import PublicFooter from './components/PublicFooter';
import { EASE_OUT_EXPO } from '../../lib/motion';

export default function NewsIndexPage() {
  const { t, locale } = useI18n();
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [category, setCategory] = useState('all');
  const [searchInput, setSearchInput] = useState('');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    document.title = t('news.pageTitle');
  }, [t]);

  useEffect(() => {
    let cancelled = false;
    const fetchNews = async () => {
      setLoading(true);
      try {
        const res = await listPublicNews({
          category: category !== 'all' ? category : undefined,
          q: query || undefined,
          page,
          limit: 9,
        });
        if (!cancelled) {
          const data = res?.data?.result || {};
          setItems(data.items || []);
          setTotal(data.total || 0);
          setTotalPages(data.totalPages || 1);
        }
      } catch {
        if (!cancelled) {
          setItems([]);
          setTotal(0);
          setTotalPages(1);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    fetchNews();
    return () => {
      cancelled = true;
    };
  }, [category, query, page]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setPage(1);
    setQuery(searchInput.trim());
  };

  const handleCategoryChange = (key) => {
    setCategory(key);
    setPage(1);
  };

  const showFeaturedHero = category === 'all' && !query && page === 1 && items.length > 0 && items[0].is_featured;
  const featuredArticle = showFeaturedHero ? items[0] : null;
  const gridArticles = showFeaturedHero ? items.slice(1) : items;

  return (
    <div className="min-h-screen flex flex-col bg-white dark:bg-dk-bg text-slate-900 dark:text-dk-text transition-colors">
      {/* Header */}
      <section className="relative px-4 sm:px-6 pt-10 pb-8 md:pt-14 md:pb-10 bg-gradient-to-b from-orange-50/70 via-white to-white dark:from-dk-surface/60 dark:via-dk-bg dark:to-dk-bg border-b border-slate-100 dark:border-dk-border">
        <div className="max-w-6xl mx-auto text-center">
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={EASE_OUT_EXPO}
            className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-orange-100/80 dark:bg-orange-950/40 border border-orange-200/70 dark:border-orange-800/40 text-orange-700 dark:text-orange-300 text-xs font-semibold mb-4"
          >
            <HiOutlineSparkles className="w-3.5 h-3.5" />
            <span>{t('news.badge')}</span>
          </motion.div>

          <motion.h1
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...EASE_OUT_EXPO, delay: 0.04 }}
            className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-slate-900 dark:text-dk-text mb-3"
          >
            {t('news.headingPrefix')} <span className="text-orange-600 dark:text-orange-400">{t('news.headingHighlight')}</span>
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...EASE_OUT_EXPO, delay: 0.08 }}
            className="text-slate-600 dark:text-dk-text2 text-sm sm:text-base max-w-2xl mx-auto mb-7 leading-relaxed"
          >
            {t('news.subtitle')}
          </motion.p>

          {/* Search & Category filters */}
          <form onSubmit={handleSearchSubmit} className="max-w-xl mx-auto mb-6">
            <div className="relative flex items-center">
              <HiOutlineSearch className="w-5 h-5 text-slate-400 absolute left-4 pointer-events-none" />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  if (!e.target.value.trim()) {
                    setQuery('');
                    setPage(1);
                  }
                }}
                placeholder={t('news.searchPlaceholder')}
                className="w-full h-12 pl-11 pr-28 rounded-xl border border-slate-200 dark:border-dk-border bg-white dark:bg-dk-surface text-sm text-slate-900 dark:text-dk-text placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-400 shadow-sm"
              />
              <button
                type="submit"
                className="absolute right-1.5 h-9 px-4 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold transition-colors"
              >
                {t('news.searchButton')}
              </button>
            </div>
          </form>

          <div className="flex flex-wrap items-center justify-center gap-2">
            {NEWS_CATEGORIES.map((cat) => {
              const active = category === cat.key;
              return (
                <button
                  key={cat.key}
                  type="button"
                  onClick={() => handleCategoryChange(cat.key)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all ${
                    active
                      ? 'bg-slate-900 text-white dark:bg-orange-500 dark:text-white shadow-sm'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-dk-surface dark:text-dk-text2 dark:hover:bg-dk-raised border border-slate-200/70 dark:border-dk-border'
                  }`}
                >
                  {t(`news.categories.${cat.key}`)}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-10 space-y-10">
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div key={n} className="rounded-2xl border border-slate-200 dark:border-dk-border bg-white dark:bg-dk-surface overflow-hidden animate-pulse">
                <div className="h-44 bg-slate-200 dark:bg-dk-raised" />
                <div className="p-5 space-y-3">
                  <div className="h-4 w-24 bg-slate-200 dark:bg-dk-raised rounded" />
                  <div className="h-5 w-full bg-slate-200 dark:bg-dk-raised rounded" />
                  <div className="h-4 w-3/4 bg-slate-200 dark:bg-dk-raised rounded" />
                </div>
              </div>
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 dark:border-dk-border bg-slate-50/70 dark:bg-dk-surface/50 py-16 px-6 text-center">
            <div className="w-12 h-12 rounded-2xl bg-orange-100 dark:bg-orange-950/40 text-orange-600 dark:text-orange-400 flex items-center justify-center mx-auto mb-4">
              <HiOutlineNewspaper className="w-6 h-6" />
            </div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-dk-text mb-1">{t('news.emptyTitle')}</h2>
            <p className="text-sm text-slate-500 dark:text-dk-text2 max-w-md mx-auto">
              {query || category !== 'all' ? t('news.emptyFiltered') : t('news.emptyDefault')}
            </p>
          </div>
        ) : (
          <>
            {/* Featured Article */}
            {featuredArticle && (
              <Link
                to={`/tin-tuc/${featuredArticle.slug}`}
                className="group grid grid-cols-1 lg:grid-cols-12 rounded-2xl border border-slate-200/90 dark:border-dk-border bg-white dark:bg-dk-surface overflow-hidden shadow-sm hover:shadow-xl transition-all duration-200"
              >
                <div className="lg:col-span-6 bg-slate-100 dark:bg-dk-raised overflow-hidden aspect-video lg:aspect-auto min-h-[240px]">
                  <img
                    src={featuredArticle.cover_image_url || '/og-cover.png'}
                    alt={featuredArticle.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                </div>
                <div className="lg:col-span-6 p-6 sm:p-8 flex flex-col justify-center">
                  <div className="flex flex-wrap items-center gap-2 mb-3">
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-orange-500 text-white">
                      {t('news.featuredBadge')}
                    </span>
                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${getNewsCategoryMeta(featuredArticle.category, t).badgeClass}`}>
                      {getNewsCategoryMeta(featuredArticle.category, t).label}
                    </span>
                  </div>
                  <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-dk-text group-hover:text-orange-600 dark:group-hover:text-orange-400 transition-colors mb-3 leading-snug">
                    {featuredArticle.title}
                  </h2>
                  {featuredArticle.summary && (
                    <p className="text-sm text-slate-600 dark:text-dk-text2 leading-relaxed mb-5 line-clamp-3">
                      {featuredArticle.summary}
                    </p>
                  )}
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-dk-muted pt-4 border-t border-slate-100 dark:border-dk-border">
                    <div className="flex items-center gap-4">
                      <span className="inline-flex items-center gap-1.5">
                        <HiOutlineUser className="w-3.5 h-3.5" />
                        {featuredArticle.author_name || 'FounderAI Team'}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <HiOutlineCalendar className="w-3.5 h-3.5" />
                        {formatNewsDate(featuredArticle.published_at || featuredArticle.created_at, locale)}
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1 font-semibold text-orange-600 dark:text-orange-400">
                      {t('news.readMore')}
                      <HiOutlineArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                    </span>
                  </div>
                </div>
              </Link>
            )}

            {/* Articles Grid */}
            {gridArticles.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {gridArticles.map((article) => {
                  const catMeta = getNewsCategoryMeta(article.category, t);
                  return (
                    <Link
                      key={article.id}
                      to={`/tin-tuc/${article.slug}`}
                      className="group flex flex-col rounded-2xl border border-slate-200/90 dark:border-dk-border bg-white dark:bg-dk-surface overflow-hidden shadow-sm hover:shadow-lg hover:-translate-y-0.5 transition-all duration-200"
                    >
                      <div className="aspect-video bg-slate-100 dark:bg-dk-raised overflow-hidden">
                        <img
                          src={article.cover_image_url || '/og-cover.png'}
                          alt={article.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      </div>
                      <div className="p-5 flex-1 flex flex-col">
                        <div className="flex items-center justify-between gap-2 mb-2.5">
                          <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${catMeta.badgeClass}`}>
                            {catMeta.label}
                          </span>
                          <span className="text-xs text-slate-400 dark:text-dk-muted">
                            {formatNewsDate(article.published_at || article.created_at, locale)}
                          </span>
                        </div>
                        <h3 className="text-base font-bold text-slate-900 dark:text-dk-text group-hover:text-orange-600 dark:group-hover:text-orange-400 transition-colors mb-2 line-clamp-2 leading-snug">
                          {article.title}
                        </h3>
                        <p className="text-xs sm:text-sm text-slate-600 dark:text-dk-text2 line-clamp-3 leading-relaxed flex-1 mb-4">
                          {article.summary || ''}
                        </p>
                        <div className="flex items-center justify-between text-xs pt-3 border-t border-slate-100 dark:border-dk-border">
                          <span className="text-slate-500 dark:text-dk-muted truncate">
                            {article.author_name || 'FounderAI Team'}
                          </span>
                          <span className="inline-flex items-center gap-1 font-semibold text-orange-600 dark:text-orange-400 shrink-0">
                            {t('news.readMore')}
                            <HiOutlineArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                          </span>
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="flex items-center justify-center gap-2 pt-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-dk-border bg-white dark:bg-dk-surface text-xs font-semibold disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-dk-raised transition-colors"
                >
                  {t('news.prevPage')}
                </button>
                <span className="text-xs text-slate-500 dark:text-dk-text2 px-2">
                  {t('news.pageInfo', { page, totalPages, total })}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-dk-border bg-white dark:bg-dk-surface text-xs font-semibold disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-dk-raised transition-colors"
                >
                  {t('news.nextPage')}
                </button>
              </div>
            )}
          </>
        )}

        {/* Bottom CTA */}
        <section className="rounded-3xl bg-slate-950 dark:bg-dk-raised border border-slate-800 p-8 sm:p-10 text-white flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="max-w-xl text-center md:text-left">
            <h2 className="text-xl sm:text-2xl font-bold mb-2">{t('news.ctaTitle')}</h2>
            <p className="text-sm text-slate-300 leading-relaxed">{t('news.ctaDesc')}</p>
          </div>
          <Link
            to="/register"
            className="shrink-0 inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-gradient-to-r from-orange-500 to-orange-600 hover:from-orange-600 hover:to-orange-700 text-white text-sm font-semibold shadow-lg shadow-orange-500/25 transition-all"
          >
            <span>{t('news.ctaButton')}</span>
            <HiOutlineArrowRight className="w-4 h-4" />
          </Link>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
