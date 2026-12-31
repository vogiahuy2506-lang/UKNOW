import React from 'react';
import {
  HiOutlineArrowLeft,
  HiOutlineCheck,
  HiOutlineChevronDown,
  HiOutlineChevronUp,
  HiOutlineClipboardCopy,
  HiOutlineExclamation,
  HiOutlineHome,
  HiOutlineRefresh,
} from 'react-icons/hi';
import { I18nContext } from '../i18n';

const FALLBACK_TRANSLATIONS = {
  vi: {
    badge: 'Tạm gián đoạn hiển thị',
    title: 'Trang vừa gặp sự cố nhỏ',
    message: 'Dữ liệu của bạn vẫn an toàn. Bạn chỉ cần tải lại trang hoặc quay về trang chủ để tiếp tục công việc.',
    updateHint: 'Hệ thống vừa có bản cập nhật mới — bấm Tải lại trang để sử dụng phiên bản mới nhất.',
    reload: 'Tải lại trang',
    goHome: 'Về trang chủ',
    goBack: 'Quay lại trang trước',
    showDetails: 'Xem chi tiết kỹ thuật (gửi đội hỗ trợ)',
    hideDetails: 'Ẩn chi tiết kỹ thuật',
    copyDetails: 'Sao chép lỗi',
    copied: 'Đã sao chép',
    unknownError: 'Lỗi hiển thị không xác định',
  },
  en: {
    badge: 'Temporary display issue',
    title: 'This page hit a small snag',
    message: 'Your data is safe. Simply reload the page or return to the homepage to continue.',
    updateHint: 'A new version was just released — click Reload page to get the latest update.',
    reload: 'Reload page',
    goHome: 'Go to homepage',
    goBack: 'Go back',
    showDetails: 'Technical details (for support)',
    hideDetails: 'Hide technical details',
    copyDetails: 'Copy error',
    copied: 'Copied',
    unknownError: 'Unknown display error',
  },
};

function detectFallbackLang() {
  if (typeof window === 'undefined') return 'vi';
  try {
    const saved = window.localStorage?.getItem('lang') || window.localStorage?.getItem('i18n_lang');
    if (saved && saved.toLowerCase().startsWith('en')) return 'en';
  } catch {
    // Ignore storage access errors
  }
  const docLang = typeof document !== 'undefined' ? document.documentElement?.lang : '';
  if (docLang && docLang.toLowerCase().startsWith('en')) return 'en';
  return 'vi';
}

function isChunkLoadError(error) {
  const msg = String(error?.message || error || '');
  return /Failed to fetch dynamically imported module|Importing a module script failed|Loading chunk|ChunkLoadError/i.test(msg);
}

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      showDetails: false,
      copied: false,
    };
    this._copyTimer = null;
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('Error caught by boundary:', error, errorInfo);
  }

  componentWillUnmount() {
    if (this._copyTimer) {
      clearTimeout(this._copyTimer);
    }
  }

  handleReload = () => {
    this.setState({ hasError: false, error: null, showDetails: false });
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  handleGoHome = () => {
    this.setState({ hasError: false, error: null, showDetails: false });
    if (typeof window !== 'undefined') {
      window.location.href = '/';
    }
  };

  handleGoBack = () => {
    this.setState({ hasError: false, error: null, showDetails: false });
    if (typeof window !== 'undefined') {
      if (window.history.length > 1) {
        window.history.back();
      } else {
        window.location.href = '/';
      }
    }
  };

  handleCopyDetails = async (detailText) => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(detailText);
      }
      this.setState({ copied: true });
      if (this._copyTimer) clearTimeout(this._copyTimer);
      this._copyTimer = setTimeout(() => {
        this.setState({ copied: false });
      }, 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  render() {
    if (this.state.hasError) {
      return (
        <I18nContext.Consumer>
          {(context) => {
            const lang = context?.lang === 'en' ? 'en' : detectFallbackLang();
            const fallbackDict = FALLBACK_TRANSLATIONS[lang] || FALLBACK_TRANSLATIONS.vi;
            const tr = (field) => {
              const key = `errorBoundary.${field}`;
              if (context?.t) {
                const translated = context.t(key);
                if (translated && translated !== key) return translated;
              }
              return fallbackDict[field] || field;
            };

            const chunkError = isChunkLoadError(this.state.error);
            const rawMessage = this.state.error?.message || tr('unknownError');
            const currentUrl = typeof window !== 'undefined' ? window.location.href : '';
            const detailText = [
              `Error: ${this.state.error?.name || 'Error'}: ${rawMessage}`,
              currentUrl ? `URL: ${currentUrl}` : '',
              `Time: ${new Date().toISOString()}`,
            ]
              .filter(Boolean)
              .join('\n');

            return (
              <div className="min-h-screen flex flex-col items-center justify-center bg-[#FBF8F3] dark:bg-dk-bg px-4 py-10 text-[#2C2825] dark:text-dk-text">
                <div className="w-full max-w-lg">
                  {/* Subtle Brand Header */}
                  <div className="flex items-center justify-center gap-2 mb-5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#E85A1B]" />
                    <span className="text-sm font-semibold tracking-tight text-[#6B635B] dark:text-dk-text2">
                      Founder AI
                    </span>
                  </div>

                  {/* Main Warm Editorial Card */}
                  <section className="rounded-3xl bg-white dark:bg-dk-surface border border-[#ECE6DC] dark:border-dk-border shadow-[0_20px_50px_-20px_rgba(44,40,37,0.12)] overflow-hidden">
                    <div className="h-1 w-full bg-[#E85A1B]" />

                    <div className="px-6 sm:px-8 pt-8 pb-7 text-center">
                      <div className="mx-auto w-14 h-14 rounded-2xl bg-[#FFF4EE] dark:bg-orange-950/40 border border-[#F5D6C6] dark:border-orange-900/50 text-[#E85A1B] flex items-center justify-center mb-4">
                        <HiOutlineExclamation className="w-7 h-7" />
                      </div>

                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-[#FFF4EE] dark:bg-orange-950/40 text-[#C2410C] dark:text-orange-300 border border-[#F5D6C6] dark:border-orange-900/50 mb-3">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#E85A1B]" />
                        {tr('badge')}
                      </span>

                      <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#2C2825] dark:text-dk-text">
                        {tr('title')}
                      </h1>

                      <p className="mt-2.5 text-sm leading-relaxed text-[#6B635B] dark:text-dk-text2 max-w-md mx-auto">
                        {chunkError ? tr('updateHint') : tr('message')}
                      </p>

                      {/* Primary & Secondary Actions */}
                      <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-2.5">
                        <button
                          type="button"
                          onClick={this.handleReload}
                          className="w-full sm:w-auto min-w-[160px] h-11 px-6 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] active:scale-[0.99] text-white text-sm font-semibold shadow-sm transition-all inline-flex items-center justify-center gap-2"
                        >
                          <HiOutlineRefresh className="w-4 h-4" />
                          <span>{tr('reload')}</span>
                        </button>

                        <button
                          type="button"
                          onClick={this.handleGoHome}
                          className="w-full sm:w-auto min-w-[150px] h-11 px-5 rounded-full bg-[#FBF8F3] dark:bg-dk-raised border border-[#E2D9CC] dark:border-dk-border hover:bg-[#F3ECE1] dark:hover:bg-dk-border/60 text-[#2C2825] dark:text-dk-text text-sm font-semibold transition-colors inline-flex items-center justify-center gap-2"
                        >
                          <HiOutlineHome className="w-4 h-4 text-[#7D756D] dark:text-dk-text2" />
                          <span>{tr('goHome')}</span>
                        </button>
                      </div>

                      <div className="mt-4">
                        <button
                          type="button"
                          onClick={this.handleGoBack}
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#7D756D] dark:text-dk-text2 hover:text-[#E85A1B] transition-colors"
                        >
                          <HiOutlineArrowLeft className="w-3.5 h-3.5" />
                          <span>{tr('goBack')}</span>
                        </button>
                      </div>
                    </div>

                    {/* Collapsible Technical Details */}
                    <div className="border-t border-[#F0EAE0] dark:border-dk-border bg-[#FAF7F2] dark:bg-dk-raised/40 px-6 sm:px-8 py-3.5">
                      <button
                        type="button"
                        onClick={() => this.setState((prev) => ({ showDetails: !prev.showDetails }))}
                        className="w-full flex items-center justify-between text-xs font-medium text-[#7D756D] dark:text-dk-text2 hover:text-[#2C2825] dark:hover:text-dk-text transition-colors"
                      >
                        <span>{this.state.showDetails ? tr('hideDetails') : tr('showDetails')}</span>
                        {this.state.showDetails ? (
                          <HiOutlineChevronUp className="w-4 h-4" />
                        ) : (
                          <HiOutlineChevronDown className="w-4 h-4" />
                        )}
                      </button>

                      {this.state.showDetails && (
                        <div className="mt-3 space-y-2.5 text-left">
                          <pre className="p-3 rounded-xl bg-white dark:bg-dk-surface border border-[#E7DFD3] dark:border-dk-border text-[11px] leading-relaxed text-[#575049] dark:text-dk-text2 overflow-x-auto whitespace-pre-wrap break-words font-mono">
                            {detailText}
                          </pre>
                          <div className="flex justify-end">
                            <button
                              type="button"
                              onClick={() => this.handleCopyDetails(detailText)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white dark:bg-dk-surface border border-[#E2D9CC] dark:border-dk-border hover:border-[#E85A1B]/50 text-xs font-medium text-[#575049] dark:text-dk-text2 hover:text-[#E85A1B] transition-colors"
                            >
                              {this.state.copied ? (
                                <>
                                  <HiOutlineCheck className="w-3.5 h-3.5 text-emerald-600" />
                                  <span className="text-emerald-700 dark:text-emerald-400">{tr('copied')}</span>
                                </>
                              ) : (
                                <>
                                  <HiOutlineClipboardCopy className="w-3.5 h-3.5" />
                                  <span>{tr('copyDetails')}</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </section>
                </div>
              </div>
            );
          }}
        </I18nContext.Consumer>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
