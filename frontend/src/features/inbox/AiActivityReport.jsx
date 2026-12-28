import { useState, useEffect, useCallback, useMemo } from 'react';
import { useI18n } from '../../i18n';
import {
  HiOutlineRefresh,
  HiOutlineChartBar,
  HiOutlineExclamationCircle,
  HiOutlineChatAlt2,
  HiOutlineSearch,
  HiOutlinePlay,
  HiOutlineExternalLink,
  HiOutlineDocumentText,
} from 'react-icons/hi';
import chatbotApi from '../chatbot/services/chatbotApi.service';
import toast from 'react-hot-toast';

function formatTime(isoStr, locale = 'vi') {
  if (!isoStr) return '--:--';
  const d = new Date(isoStr);
  return d.toLocaleTimeString(locale === 'en' ? 'en-US' : 'vi-VN', { hour: '2-digit', minute: '2-digit' });
}

function getTodayString() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export default function AiActivityReport({
  onSelectConversation,
  selectedAccountId = null,
  className = '',
  canManage = true,
  canSummarize = true,
}) {
  const { t, locale } = useI18n();
  const [selectedDate, setSelectedDate] = useState(getTodayString());
  const [reportData, setReportData] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isSummarizing, setIsSummarizing] = useState(false);
  const [isResumingAll, setIsResumingAll] = useState(false);
  const [filterType, setFilterType] = useState('all'); // all | ai_replied | unread | paused | need_human
  const [searchQuery, setSearchQuery] = useState('');

  const fetchReport = useCallback(async (date = selectedDate) => {
    setIsLoading(true);
    try {
      const res = await chatbotApi.getAiActivityReport({
        date,
        accountId: selectedAccountId,
      });
      if (res?.data?.success) {
        setReportData(res.data.data);
      }
    } catch (err) {
      console.error('Failed to fetch AI activity report:', err);
      toast.error(t('inbox.aiReport.fetchError'));
    } finally {
      setIsLoading(false);
    }
  }, [selectedDate, selectedAccountId, t]);

  useEffect(() => {
    fetchReport(selectedDate);
  }, [fetchReport, selectedDate, selectedAccountId]);

  const handleResumeAll = async () => {
    setIsResumingAll(true);
    try {
      const res = await chatbotApi.resumeAllAi();
      if (res?.data?.success) {
        toast.success(t('inbox.aiReport.resumeAllSuccess', { count: res.data.data?.resumedCount || 0 }));
        fetchReport();
      }
    } catch (err) {
      toast.error(t('inbox.aiReport.resumeAllError'));
    } finally {
      setIsResumingAll(false);
    }
  };

  const handleSummarize = async () => {
    setIsSummarizing(true);
    try {
      const res = await chatbotApi.summarizeAiActivity({ date: selectedDate });
      if (res?.data?.success) {
        toast.success(res.data.data?.cached ? t('inbox.aiReport.summarizeSuccessCached') : t('inbox.aiReport.summarizeSuccess'));
        fetchReport();
      }
    } catch (err) {
      toast.error(err?.response?.data?.message || t('inbox.aiReport.summarizeError'));
    } finally {
      setIsSummarizing(false);
    }
  };

  const conversations = useMemo(() => reportData?.conversations || [], [reportData?.conversations]);
  const stats = reportData?.stats || {
    totalConversations: 0,
    totalKhachNhan: 0,
    totalAiTraLoi: 0,
    totalNguoiTraLoi: 0,
    totalChuaDoc: 0,
    totalAiPaused: 0,
    stalePausedCount: 0,
  };

  const filteredConversations = useMemo(() => {
    return conversations.filter((c) => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchName = c.visitorName?.toLowerCase().includes(q);
        const matchSummary = c.summary?.y_chinh?.toLowerCase().includes(q);
        if (!matchName && !matchSummary) return false;
      }

      if (filterType === 'ai_replied') return c.aiTraLoi > 0;
      if (filterType === 'unread') return c.chuaDoc > 0;
      if (filterType === 'paused') return c.aiPaused;
      if (filterType === 'need_human') return c.summary?.can_nguoi_that_khong === true;
      return true;
    });
  }, [conversations, filterType, searchQuery]);

  return (
    <div className={`h-full min-h-0 flex flex-col bg-[#FBF8F3]/50 dark:bg-dk-bg overflow-hidden ${className}`}>
      {/* Top Header */}
      <div className="shrink-0 bg-white dark:bg-dk-surface border-b border-[#ECE6DC] dark:border-dk-border px-4 py-3.5 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[#FFF3EC] dark:bg-orange-950/50 border border-[#F5CBB6] dark:border-orange-800/60 flex items-center justify-center text-[#E85A1B] dark:text-orange-400 shrink-0">
              <HiOutlineChartBar className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="font-editorial text-lg sm:text-xl font-semibold text-[#2C2825] dark:text-dk-text leading-tight">
                {t('inbox.aiReport.title')}
              </h1>
              <p className="text-xs text-[#6B645C] dark:text-dk-text2 mt-0.5">
                {t('inbox.aiReport.subtitle')}
              </p>
            </div>
          </div>

          {/* Action buttons & Date Picker */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center bg-[#F3EFE8] dark:bg-dk-raised p-1 rounded-full border border-[#ECE6DC] dark:border-dk-border text-xs">
              <button
                type="button"
                onClick={() => setSelectedDate(getTodayString())}
                className={`px-3 py-1 rounded-full font-semibold transition-all ${
                  selectedDate === getTodayString()
                    ? 'bg-white dark:bg-dk-surface text-[#E85A1B] dark:text-orange-400 border border-[#F5CBB6] dark:border-orange-800/60 shadow-sm'
                    : 'text-[#57514A] dark:text-dk-text2 hover:text-[#2C2825] dark:hover:text-dk-text border border-transparent'
                }`}
              >
                {t('inbox.aiReport.today')}
              </button>
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="bg-transparent px-2.5 py-0.5 text-xs font-medium text-[#2C2825] dark:text-dk-text focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => fetchReport()}
              disabled={isLoading}
              className="p-2 text-[#6B645C] dark:text-dk-text2 hover:text-[#2C2825] dark:hover:text-dk-text hover:bg-[#FBF8F3] dark:hover:bg-dk-raised rounded-full transition-colors border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface"
              title={t('inbox.aiReport.refreshTitle')}
            >
              <HiOutlineRefresh className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            </button>

            {canSummarize && (
              <button
                type="button"
                onClick={handleSummarize}
                disabled={isSummarizing || conversations.length === 0}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold text-white bg-[#E85A1B] hover:bg-[#D14C12] shadow-sm transition-colors disabled:opacity-50"
              >
                <HiOutlineDocumentText className={`w-4 h-4 ${isSummarizing ? 'animate-spin' : ''}`} />
                <span>{isSummarizing ? t('inbox.aiReport.summarizing') : t('inbox.aiReport.summarizeAi')}</span>
              </button>
            )}
          </div>
        </div>

        {/* Stale Paused Warning Banner */}
        {canManage && stats.stalePausedCount > 0 && (
          <div className="mt-3 p-3 bg-[#FFF7ED] dark:bg-amber-950/30 border border-[#F5CBB6] dark:border-amber-800/60 rounded-2xl flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-[#9A3412] dark:text-amber-300">
              <HiOutlineExclamationCircle className="w-5 h-5 text-[#E85A1B] shrink-0" />
              <span>
                {t('inbox.aiReport.staleWarning', { count: stats.stalePausedCount })}
              </span>
            </div>
            <button
              type="button"
              onClick={handleResumeAll}
              disabled={isResumingAll}
              className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-full bg-[#E85A1B] text-white hover:bg-[#D14C12] transition-colors shadow-sm disabled:opacity-50"
            >
              <HiOutlinePlay className="w-3.5 h-3.5" />
              <span>{isResumingAll ? t('inbox.aiReport.resumingBtn') : t('inbox.aiReport.resumeAllBtn')}</span>
            </button>
          </div>
        )}
      </div>

      {/* KPI Cards */}
      <div className="shrink-0 px-4 py-3.5 sm:px-6 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        <div className="bg-white dark:bg-dk-surface p-3.5 rounded-2xl border border-[#ECE6DC] dark:border-dk-border">
          <p className="text-[11px] font-medium text-[#6B645C] dark:text-dk-text2">{t('inbox.aiReport.kpiConversations')}</p>
          <p className="font-editorial text-2xl font-semibold text-[#2C2825] dark:text-dk-text tabular-nums mt-1">{stats.totalConversations}</p>
        </div>
        <div className="bg-white dark:bg-dk-surface p-3.5 rounded-2xl border border-[#ECE6DC] dark:border-dk-border">
          <p className="text-[11px] font-medium text-[#6B645C] dark:text-dk-text2">{t('inbox.aiReport.kpiIncoming')}</p>
          <p className="font-editorial text-2xl font-semibold text-sky-700 dark:text-sky-400 tabular-nums mt-1">{stats.totalKhachNhan} <span className="font-sans text-[11px] font-normal text-[#8A8177] dark:text-dk-muted">{t('inbox.aiReport.messagesUnit')}</span></p>
        </div>
        <div className="bg-white dark:bg-dk-surface p-3.5 rounded-2xl border border-[#ECE6DC] dark:border-dk-border">
          <p className="text-[11px] font-medium text-[#6B645C] dark:text-dk-text2">{t('inbox.aiReport.kpiAiReplied')}</p>
          <p className="font-editorial text-2xl font-semibold text-[#E85A1B] dark:text-orange-400 tabular-nums mt-1">{stats.totalAiTraLoi} <span className="font-sans text-[11px] font-normal text-[#8A8177] dark:text-dk-muted">{t('inbox.aiReport.messagesUnit')}</span></p>
        </div>
        <div className="bg-white dark:bg-dk-surface p-3.5 rounded-2xl border border-[#ECE6DC] dark:border-dk-border">
          <p className="text-[11px] font-medium text-[#6B645C] dark:text-dk-text2">{t('inbox.aiReport.kpiHumanReplied')}</p>
          <p className="font-editorial text-2xl font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums mt-1">{stats.totalNguoiTraLoi} <span className="font-sans text-[11px] font-normal text-[#8A8177] dark:text-dk-muted">{t('inbox.aiReport.messagesUnit')}</span></p>
        </div>
        <div className="bg-white dark:bg-dk-surface p-3.5 rounded-2xl border border-[#ECE6DC] dark:border-dk-border">
          <p className="text-[11px] font-medium text-[#6B645C] dark:text-dk-text2">{t('inbox.aiReport.kpiUnread')}</p>
          <p className={`font-editorial text-2xl font-semibold tabular-nums mt-1 ${stats.totalChuaDoc > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-[#2C2825] dark:text-dk-text'}`}>
            {stats.totalChuaDoc} <span className="font-sans text-[11px] font-normal text-[#8A8177] dark:text-dk-muted">{t('inbox.aiReport.messagesUnit')}</span>
          </p>
        </div>
        <div className="bg-white dark:bg-dk-surface p-3.5 rounded-2xl border border-[#ECE6DC] dark:border-dk-border">
          <p className="text-[11px] font-medium text-[#6B645C] dark:text-dk-text2">{t('inbox.aiReport.kpiAiPaused')}</p>
          <p className={`font-editorial text-2xl font-semibold tabular-nums mt-1 ${stats.totalAiPaused > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-[#2C2825] dark:text-dk-text'}`}>
            {stats.totalAiPaused} <span className="font-sans text-[11px] font-normal text-[#8A8177] dark:text-dk-muted">{t('inbox.aiReport.peopleUnit')}</span>
          </p>
        </div>
      </div>

      {/* Filter Tabs & Search */}
      <div className="shrink-0 px-4 sm:px-6 pb-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => setFilterType('all')}
            className={`px-3.5 py-1.5 rounded-full font-semibold transition-all ${
              filterType === 'all'
                ? 'bg-[#E85A1B] text-white shadow-sm'
                : 'bg-white dark:bg-dk-raised text-[#57514A] dark:text-dk-text border border-[#ECE6DC] dark:border-dk-border hover:border-[#F5CBB6]'
            }`}
          >
            {t('inbox.aiReport.filterAll', { count: conversations.length })}
          </button>
          <button
            type="button"
            onClick={() => setFilterType('ai_replied')}
            className={`px-3.5 py-1.5 rounded-full font-semibold transition-all ${
              filterType === 'ai_replied'
                ? 'bg-[#FFF3EC] dark:bg-orange-950/40 text-[#C2410C] dark:text-orange-300 border border-[#F5CBB6] dark:border-orange-800'
                : 'bg-white dark:bg-dk-raised text-[#57514A] dark:text-dk-text border border-[#ECE6DC] dark:border-dk-border hover:border-[#F5CBB6]'
            }`}
          >
            {t('inbox.aiReport.filterAiReplied', { count: conversations.filter(c => c.aiTraLoi > 0).length })}
          </button>
          <button
            type="button"
            onClick={() => setFilterType('unread')}
            className={`px-3.5 py-1.5 rounded-full font-semibold transition-all ${
              filterType === 'unread'
                ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                : 'bg-white dark:bg-dk-raised text-[#57514A] dark:text-dk-text border border-[#ECE6DC] dark:border-dk-border hover:border-[#F5CBB6]'
            }`}
          >
            {t('inbox.aiReport.filterUnread', { count: conversations.filter(c => c.chuaDoc > 0).length })}
          </button>
          <button
            type="button"
            onClick={() => setFilterType('paused')}
            className={`px-3.5 py-1.5 rounded-full font-semibold transition-all ${
              filterType === 'paused'
                ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                : 'bg-white dark:bg-dk-raised text-[#57514A] dark:text-dk-text border border-[#ECE6DC] dark:border-dk-border hover:border-[#F5CBB6]'
            }`}
          >
            {t('inbox.aiReport.filterPaused', { count: conversations.filter(c => c.aiPaused).length })}
          </button>
          {reportData?.hasSummaryCache && (
            <button
              type="button"
              onClick={() => setFilterType('need_human')}
              className={`px-3.5 py-1.5 rounded-full font-semibold transition-all ${
                filterType === 'need_human'
                  ? 'bg-[#FFF3EC] dark:bg-orange-950/40 text-[#E85A1B] dark:text-orange-300 border border-[#F5CBB6] dark:border-orange-800'
                  : 'bg-white dark:bg-dk-raised text-[#57514A] dark:text-dk-text border border-[#ECE6DC] dark:border-dk-border hover:border-[#F5CBB6]'
              }`}
            >
              {t('inbox.aiReport.filterNeedHuman', { count: conversations.filter(c => c.summary?.can_nguoi_that_khong).length })}
            </button>
          )}
        </div>

        <div className="relative w-full sm:w-64">
          <HiOutlineSearch className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#8A8177]" />
          <input
            type="text"
            placeholder={t('inbox.aiReport.searchPlaceholder')}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 bg-white dark:bg-dk-surface border border-[#E5DDD0] dark:border-dk-border text-[#2C2825] dark:text-dk-text placeholder:text-[#8A8177] dark:placeholder:text-dk-muted rounded-full text-xs focus:outline-none focus:border-[#E85A1B] focus:ring-2 focus:ring-[#E85A1B]/15"
          />
        </div>
      </div>

      {/* Main Table / List */}
      <div className="flex-1 min-h-0 px-4 sm:px-6 pb-5 overflow-y-auto">
        {isLoading ? (
          <div className="h-64 flex flex-col items-center justify-center text-[#8A8177] gap-2">
            <HiOutlineRefresh className="w-8 h-8 animate-spin text-[#E85A1B]" />
            <p className="text-xs">{t('inbox.aiReport.loadingReport')}</p>
          </div>
        ) : filteredConversations.length === 0 ? (
          <div className="h-64 bg-white dark:bg-dk-surface rounded-3xl border border-[#ECE6DC] dark:border-dk-border flex flex-col items-center justify-center text-center p-6">
            <div className="w-12 h-12 rounded-2xl bg-[#FFF3EC] dark:bg-orange-950/40 border border-[#F5CBB6] flex items-center justify-center text-[#E85A1B] dark:text-orange-400 mb-3">
              <HiOutlineChatAlt2 className="w-6 h-6" />
            </div>
            <p className="font-editorial text-lg font-semibold text-[#2C2825] dark:text-dk-text">{t('inbox.aiReport.emptyTitle')}</p>
            <p className="text-xs text-[#6B645C] dark:text-dk-text2 mt-1">{t('inbox.aiReport.emptySubtitle')}</p>
          </div>
        ) : (
          <div className="bg-white dark:bg-dk-surface rounded-2xl border border-[#ECE6DC] dark:border-dk-border shadow-sm overflow-hidden">
            <div className="divide-y divide-[#F3EFE8] dark:divide-dk-border/80">
              {filteredConversations.map((conv) => {
                const hasSummary = Boolean(conv.summary);
                const needHuman = conv.summary?.can_nguoi_that_khong === true;

                return (
                  <div
                    key={conv.id}
                    className="p-4 hover:bg-[#FBF8F3]/70 dark:hover:bg-dk-raised/60 transition-colors flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                  >
                    {/* Left Column: Info & Message stats */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm text-[#2C2825] dark:text-dk-text truncate">
                          {conv.visitorName}
                        </span>
                        {conv.aiPaused && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                            {t('inbox.aiReport.badgeAiPaused')}
                          </span>
                        )}
                        {conv.chuaDoc > 0 && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                            {t('inbox.aiReport.badgeUnread', { count: conv.chuaDoc })}
                          </span>
                        )}
                      </div>

                      {/* Summary details if available */}
                      {hasSummary ? (
                        <div className="mt-2 space-y-1 bg-[#FFF7ED] dark:bg-orange-950/20 p-3 rounded-2xl border border-[#F5CBB6] dark:border-orange-900/40">
                          <p className="text-xs text-[#2C2825] dark:text-dk-text">
                            <span className="font-semibold text-[#C2410C] dark:text-orange-400">{t('inbox.aiReport.labelMainPoint')}</span> {conv.summary.y_chinh}
                          </p>
                          {conv.summary.khach_muon_gi && (
                            <p className="text-xs text-[#57514A] dark:text-dk-text2">
                              <span className="font-semibold text-[#2C2825] dark:text-dk-text">{t('inbox.aiReport.labelCustomerNeed')}</span> {conv.summary.khach_muon_gi}
                            </p>
                          )}
                          {needHuman && (
                            <div className="inline-flex items-center gap-1 mt-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-rose-100 text-rose-800">
                              <span>{t('inbox.aiReport.labelNeedHuman', { reason: conv.summary.ly_do_can_nguoi || t('inbox.aiReport.defaultNeedHumanReason') })}</span>
                            </div>
                          )}
                        </div>
                      ) : (
                        <p className="text-xs text-[#6B645C] dark:text-dk-text2 mt-1">
                          {t('inbox.aiReport.firstMsg', { time: formatTime(conv.tinDau, locale) })} · {t('inbox.aiReport.lastMsg', { time: formatTime(conv.tinCuoi, locale) })}
                        </p>
                      )}

                      {/* Stat badges */}
                      <div className="flex flex-wrap items-center gap-3 mt-2 text-[11px] text-[#6B645C] dark:text-dk-text2">
                        <span className="inline-flex items-center gap-1">
                          <span className="w-2 h-2 rounded-full bg-sky-500" />
                          {t('inbox.aiReport.statCustomer', { count: conv.khachNhan })}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <span className="w-2 h-2 rounded-full bg-[#E85A1B]" />
                          {t('inbox.aiReport.statAi', { count: conv.aiTraLoi })}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <span className="w-2 h-2 rounded-full bg-emerald-500" />
                          {t('inbox.aiReport.statHuman', { count: conv.nguoiTraLoi })}
                        </span>
                        <span>{t('inbox.aiReport.lastTime', { time: formatTime(conv.tinCuoi, locale) })}</span>
                      </div>
                    </div>

                    {/* Right Column: Open Chat Action */}
                    <div className="shrink-0 flex items-center gap-2 self-end lg:self-center">
                      <button
                        type="button"
                        onClick={() => onSelectConversation?.(conv.id)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold text-[#E85A1B] dark:text-orange-300 bg-[#FFF3EC] dark:bg-orange-950/40 hover:bg-[#E85A1B] hover:text-white border border-[#F5CBB6] dark:border-orange-800 transition-colors"
                      >
                        <HiOutlineExternalLink className="w-3.5 h-3.5" />
                        <span>{t('inbox.aiReport.openConversation')}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
