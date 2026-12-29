import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  HiOutlineArrowRight,
  HiOutlineCalendar,
  HiOutlineClock,
  HiOutlineNewspaper,
  HiOutlineSearch,
  HiOutlineUser,
  HiOutlineX,
} from 'react-icons/hi';
import {
  listPublicNews,
  NEWS_CATEGORIES,
  getNewsCategoryMeta,
  formatNewsDate,
  estimateReadingMinutes,
} from '../../services/news.service';
import { useI18n } from '../../i18n';
import PublicFooter from './components/PublicFooter';
import AppLink from '../../components/common/AppLink';
import { EASE_OUT_EXPO } from '../../lib/motion';
import heroSunlitBg from '../../assets/editorial/hero-sunlit-bg.jpg';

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

  const handleClearSearch = () => {
    setSearchInput('');
    setQuery('');
    setPage(1);
  };

  const handleCategoryChange = (key) => {
    setCategory(key);
    setPage(1);
  };

  const showFeaturedHero =
    category === 'all' && !query && page === 1 && items.length > 0 && items[0].is_featured;
  const featuredArticle = showFeaturedHero ? items[0] : null;
  const gridArticles = showFeaturedHero ? items.slice(1) : items;

  return (
    <div className="min-h-screen flex flex-col bg-[#FBF8F3] dark:bg-dk-bg text-[#2C2825] dark:text-dk-text transition-colors overflow-x-clip">
      {/* ── Editorial Newsroom Masthead ── */}
      <section className="relative px-4 sm:px-6 pt-24 pb-8 md:pt-28 md:pb-10 border-b border-[#ECE6DC] dark:border-dk-border overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-80 opacity-65 dark:opacity-15"
          style={{
            backgroundImage: `url(${heroSunlitBg})`,
            backgroundSize: 'cover',
            backgroundPosition: 'center top',
            maskImage: 'linear-gradient(to bottom, black 45%, transparent 100%)',
            WebkitMaskImage: 'linear-gradient(to bottom, black 45%, transparent 100%)',
          }}
        />

        <div className="max-w-6xl mx-auto relative z-10">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-8">
            <div className="max-w-2xl">
              <motion.div
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={EASE_OUT_EXPO}
                className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-white/95 dark:bg-dk-raised border border-[#E7DFD3] dark:border-dk-border text-[#9A3412] dark:text-orange-300 text-xs font-medium mb-4"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-[#E85A1B]" />
                <span>{t('news.badge')}</span>
              </motion.div>

              <motion.h1
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...EASE_OUT_EXPO, delay: 0.04 }}
                className="font-editorial font-semibold tracking-[-0.025em] text-[#2C2825] dark:text-dk-text mb-3 text-balance"
                style={{ fontSize: 'clamp(34px, 4.4vw, 52px)', lineHeight: 1.08 }}
              >
                {t('news.headingPrefix')}{' '}
                <em className="italic font-normal text-[#E85A1B]">{t('news.headingHighlight')}</em>
              </motion.h1>

              <motion.p
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...EASE_OUT_EXPO, delay: 0.08 }}
                className="text-[#66625B] dark:text-dk-text2 text-sm sm:text-base leading-relaxed"
              >
                {t('news.subtitle')}
              </motion.p>
            </div>

            {/* Search Pill Bar */}
            <form onSubmit={handleSearchSubmit} className="w-full lg:w-[360px] shrink-0">
              <div className="relative flex items-center">
                <HiOutlineSearch className="w-4 h-4 text-[#8A847A] dark:text-dk-muted absolute left-4 pointer-events-none" />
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
                  className="w-full h-11 pl-10 pr-24 rounded-full border border-[#E5DDD0] dark:border-dk-border bg-white dark:bg-dk-surface text-sm text-[#2C2825] dark:text-dk-text placeholder:text-[#9A948A] dark:placeholder:text-dk-muted focus:outline-none focus:ring-2 focus:ring-[#E85A1B]/20 focus:border-[#E85A1B] transition-colors"
                />
                {searchInput && (
                  <button
                    type="button"
                    onClick={handleClearSearch}
                    aria-label="Xoá từ khoá"
                    className="absolute right-[78px] p-1 text-[#8A847A] hover:text-[#2C2825] dark:hover:text-dk-text transition-colors"
                  >
                    <HiOutlineX className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="submit"
                  className="absolute right-1.5 h-8 px-3.5 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] text-white text-xs font-semibold transition-colors"
                >
                  {t('news.searchButton')}
                </button>
              </div>
            </form>
          </div>

          {/* Category Filter Pills — Warm Ember Active State (No Black) */}
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-2 overflow-x-auto pb-1 -mx-4 px-4 sm:mx-0 sm:px-0 sm:flex-wrap">
              {NEWS_CATEGORIES.map((cat) => {
                const active = category === cat.key;
                return (
                  <button
                    key={cat.key}
                    type="button"
                    onClick={() => handleCategoryChange(cat.key)}
                    className={`shrink-0 px-4 py-1.5 rounded-full text-xs font-semibold transition-colors min-h-[34px] border ${
                      active
                        ? 'bg-[#E85A1B] text-white border-[#E85A1B] shadow-[0_6px_16px_-6px_rgba(232,90,27,0.45)]'
                        : 'bg-white text-[#524E47] border-[#E5DDD0] hover:border-[#E85A1B]/40 hover:bg-[#FFF7ED] dark:bg-dk-surface dark:text-dk-text2 dark:border-dk-border dark:hover:bg-dk-raised'
                    }`}
                  >
                    {t(`news.categories.${cat.key}`)}
                  </button>
                );
              })}
            </div>

            {!loading && total > 0 && (
              <span className="hidden sm:inline-block text-xs font-mono text-[#78726A] dark:text-dk-muted">
                {total} bài viết
              </span>
            )}
          </div>
        </div>
      </section>

      {/* ── Main Magazine Content ── */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-10 md:py-12 space-y-10">
        {loading ? (
          <div className="space-y-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 rounded-3xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface overflow-hidden animate-pulse">
              <div className="lg:col-span-7 h-64 lg:h-80 bg-[#F3ECE1] dark:bg-dk-raised" />
              <div className="lg:col-span-5 p-7 space-y-4">
                <div className="h-5 w-28 bg-[#F3ECE1] dark:bg-dk-raised rounded-full" />
                <div className="h-7 w-full bg-[#F3ECE1] dark:bg-dk-raised rounded" />
                <div className="h-4 w-5/6 bg-[#F3ECE1] dark:bg-dk-raised rounded" />
                <div className="h-4 w-2/3 bg-[#F3ECE1] dark:bg-dk-raised rounded" />
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface overflow-hidden animate-pulse"
                >
                  <div className="h-44 bg-[#F3ECE1] dark:bg-dk-raised" />
                  <div className="p-5 space-y-3">
                    <div className="h-4 w-24 bg-[#F3ECE1] dark:bg-dk-raised rounded-full" />
                    <div className="h-5 w-full bg-[#F3ECE1] dark:bg-dk-raised rounded" />
                    <div className="h-4 w-3/4 bg-[#F3ECE1] dark:bg-dk-raised rounded" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-[#D9CFC0] dark:border-dk-border bg-white dark:bg-dk-surface py-16 px-6 text-center">
            <div className="w-12 h-12 rounded-2xl bg-[#FFF3EC] dark:bg-orange-950/40 border border-[#F5D6C3] dark:border-orange-800/50 text-[#E85A1B] dark:text-orange-400 flex items-center justify-center mx-auto mb-4">
              <HiOutlineNewspaper className="w-6 h-6" />
            </div>
            <h2 className="font-editorial text-xl font-semibold text-[#2C2825] dark:text-dk-text mb-1.5">
              {t('news.emptyTitle')}
            </h2>
            <p className="text-sm text-[#66625B] dark:text-dk-text2 max-w-md mx-auto mb-5">
              {query || category !== 'all' ? t('news.emptyFiltered') : t('news.emptyDefault')}
            </p>
            {(query || category !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setCategory('all');
                  setSearchInput('');
                  setQuery('');
                  setPage(1);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#FFF3EC] hover:bg-[#FCE6D8] border border-[#F5D6C3] text-xs font-semibold text-[#C84A12] transition-colors"
              >
                Xem tất cả bài viết
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Featured Lead Story */}
            {featuredArticle && (
              <Link
                to={`/tin-tuc/${featuredArticle.slug}`}
                className="group grid grid-cols-1 lg:grid-cols-12 rounded-3xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface overflow-hidden hover:border-[#E85A1B]/45 transition-all shadow-[0_12px_36px_-24px_rgba(44,40,37,0.16)]"
              >
                <div className="lg:col-span-7 bg-[#F3ECE1] dark:bg-dk-raised overflow-hidden aspect-[16/10] lg:aspect-auto min-h-[260px]">
                  <img
                    src={featuredArticle.cover_image_url || '/og-cover.png'}
                    alt={featuredArticle.title}
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500"
                  />
                </div>
                <div className="lg:col-span-5 p-6 sm:p-8 flex flex-col justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 mb-4">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#E85A1B] text-white">
                        {t('news.featuredBadge')}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${getNewsCategoryMeta(featuredArticle.category, t).badgeClass}`}
                      >
                        {getNewsCategoryMeta(featuredArticle.category, t).label}
                      </span>
                    </div>
                    <h2 className="font-editorial text-2xl sm:text-[30px] font-semibold tracking-[-0.02em] text-[#2C2825] dark:text-dk-text group-hover:text-[#E85A1B] dark:group-hover:text-orange-400 transition-colors mb-3 leading-[1.2]">
                      {featuredArticle.title}
                    </h2>
                    {featuredArticle.summary && (
                      <p className="text-sm text-[#66625B] dark:text-dk-text2 leading-relaxed mb-6 line-clamp-3">
                        {featuredArticle.summary}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#78726A] dark:text-dk-muted pt-4 border-t border-[#F0EAE0] dark:border-dk-border">
                    <div className="flex flex-wrap items-center gap-3.5">
                      <span className="inline-flex items-center gap-1.5 font-medium text-[#524E47] dark:text-dk-text2">
                        <HiOutlineUser className="w-3.5 h-3.5 text-[#E85A1B]" />
                        {featuredArticle.author_name || 'FounderAI Team'}
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono">
                        <HiOutlineCalendar className="w-3.5 h-3.5" />
                        {formatNewsDate(featuredArticle.published_at || featuredArticle.created_at, locale)}
                      </span>
                      {featuredArticle.body_html && (
                        <span className="inline-flex items-center gap-1 font-mono">
                          <HiOutlineClock className="w-3.5 h-3.5" />
                          {t('news.minutesRead', { minutes: estimateReadingMinutes(featuredArticle.body_html) })}
                        </span>
                      )}
                    </div>
                    <span className="inline-flex items-center gap-1 font-semibold text-[#E85A1B] dark:text-orange-400">
                      {t('news.readMore')}
                      <HiOutlineArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                    </span>
                  </div>
                </div>
              </Link>
            )}

            {/* Editorial Articles Grid */}
            {gridArticles.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {gridArticles.map((article) => {
                  const catMeta = getNewsCategoryMeta(article.category, t);
                  return (
                    <Link
                      key={article.id}
                      to={`/tin-tuc/${article.slug}`}
                      className="group flex flex-col rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface overflow-hidden hover:border-[#E85A1B]/45 transition-all hover:shadow-[0_12px_32px_-20px_rgba(44,40,37,0.16)]"
                    >
                      <div className="aspect-[16/10] bg-[#F3ECE1] dark:bg-dk-raised overflow-hidden">
                        <img
                          src={article.cover_image_url || '/og-cover.png'}
                          alt={article.title}
                          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500"
                        />
                      </div>
                      <div className="p-5 flex-1 flex flex-col">
                        <div className="flex items-center justify-between gap-2 mb-3">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${catMeta.badgeClass}`}
                          >
                            {catMeta.label}
                          </span>
                          <span className="text-[11px] font-mono text-[#8A847A] dark:text-dk-muted">
                            {formatNewsDate(article.published_at || article.created_at, locale)}
                          </span>
                        </div>
                        <h3 className="font-editorial text-[19px] font-semibold text-[#2C2825] dark:text-dk-text group-hover:text-[#E85A1B] dark:group-hover:text-orange-400 transition-colors mb-2 line-clamp-2 leading-snug">
                          {article.title}
                        </h3>
                        <p className="text-xs sm:text-sm text-[#66625B] dark:text-dk-text2 line-clamp-3 leading-relaxed flex-1 mb-4">
                          {article.summary || ''}
                        </p>
                        <div className="flex items-center justify-between text-xs pt-3.5 border-t border-[#F0EAE0] dark:border-dk-border">
                          <span className="text-[#78726A] dark:text-dk-muted truncate">
                            {article.author_name || 'FounderAI Team'}
                          </span>
                          <span className="inline-flex items-center gap-1 font-semibold text-[#E85A1B] dark:text-orange-400 shrink-0">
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
                  className="px-4 py-2 rounded-full border border-[#E5DDD0] dark:border-dk-border bg-white dark:bg-dk-surface text-xs font-semibold text-[#524E47] dark:text-dk-text disabled:opacity-40 hover:bg-[#FFF7ED] hover:border-[#E85A1B]/40 dark:hover:bg-dk-raised transition-colors min-h-[38px]"
                >
                  {t('news.prevPage')}
                </button>
                <span className="text-xs font-mono text-[#66625B] dark:text-dk-text2 px-3">
                  {t('news.pageInfo', { page, totalPages, total })}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-4 py-2 rounded-full border border-[#E5DDD0] dark:border-dk-border bg-white dark:bg-dk-surface text-xs font-semibold text-[#524E47] dark:text-dk-text disabled:opacity-40 hover:bg-[#FFF7ED] hover:border-[#E85A1B]/40 dark:hover:bg-dk-raised transition-colors min-h-[38px]"
                >
                  {t('news.nextPage')}
                </button>
              </div>
            )}
          </>
        )}

        {/* Warm Editorial Bottom CTA Card */}
        <section className="rounded-3xl bg-white dark:bg-dk-surface border border-[#ECE6DC] dark:border-dk-border p-8 sm:p-10 shadow-[0_16px_44px_-28px_rgba(44,40,37,0.16)]">
          <div className="flex flex-col md:flex-row items-center justify-between gap-6">
            <div className="max-w-xl text-center md:text-left">
              <div className="inline-flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.14em] text-[#E85A1B] mb-2">
                <span className="w-1.5 h-1.5 rounded-full bg-[#E85A1B]" />
                <span>BẮT ĐẦU VỚI FOUNDER AI</span>
              </div>
              <h2 className="font-editorial text-2xl sm:text-3xl font-semibold tracking-[-0.02em] text-[#2C2825] dark:text-dk-text mb-2">
                {t('news.ctaTitle')}
              </h2>
              <p className="text-sm text-[#66625B] dark:text-dk-text2 leading-relaxed">{t('news.ctaDesc')}</p>
            </div>
            <AppLink
              to="/register"
              className="shrink-0 inline-flex items-center gap-2 px-6 py-3.5 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] text-white text-sm font-semibold shadow-[0_10px_24px_-10px_rgba(232,90,27,0.5)] transition-colors min-h-[46px]"
            >
              <span>{t('news.ctaButton')}</span>
              <HiOutlineArrowRight className="w-4 h-4" />
            </AppLink>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
