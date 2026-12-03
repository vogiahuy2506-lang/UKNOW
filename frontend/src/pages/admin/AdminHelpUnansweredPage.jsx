import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { HiOutlineQuestionMarkCircle, HiOutlineDocumentAdd } from 'react-icons/hi';
import PageHeader from '../../components/common/PageHeader';
import Skeleton from '../../components/common/Skeleton';
import { useI18n } from '../../i18n';
import help from '../../services/help.service';

const formatDate = (v) => {
  if (!v) return '—';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('vi-VN') + ' ' + d.toLocaleTimeString('vi-VN');
};

const formatSimilarity = (v) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return '—';
  return `${Math.round(n * 100)}%`;
};

/**
 * Danh sách câu hỏi hướng dẫn AI chưa trả lời được (backlog viết bài mới).
 * Gộp theo câu hỏi giống nhau, sắp theo số lần hỏi giảm dần (từ backend).
 */
export default function AdminHelpUnansweredPage() {
  const { t } = useI18n();
  const [rows, setRows] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  const load = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await help.adminListUnansweredHelp(100);
      setRows(res.data?.result || []);
    } catch (err) {
      toast.error(err?.response?.data?.message || t('adminHelp.loadFailed'));
    } finally {
      setIsLoading(false);
    }
  }, [t]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-6">
      <PageHeader
        icon={HiOutlineQuestionMarkCircle}
        title={t('adminHelp.unansweredTitle')}
        subtitle={t('adminHelp.unansweredSubtitle')}
      />

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-dk-border dark:bg-dk-surface">
        {isLoading ? (
          <div className="p-6 space-y-3">
            <Skeleton className="h-10 rounded-xl" />
            <Skeleton className="h-10 rounded-xl" />
            <Skeleton className="h-10 rounded-xl" />
          </div>
        ) : rows.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 p-14 text-slate-400 dark:text-dk-muted">
            <HiOutlineQuestionMarkCircle className="h-10 w-10" />
            <p>{t('adminHelp.unansweredEmpty')}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-100 text-sm dark:divide-dk-border">
              <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500 dark:bg-dk-raised dark:text-dk-text2">
                <tr>
                  <th className="px-5 py-3">{t('adminHelp.question')}</th>
                  <th className="px-5 py-3">{t('adminHelp.askCount')}</th>
                  <th className="px-5 py-3">{t('adminHelp.topSimilarity')}</th>
                  <th className="px-5 py-3">{t('adminHelp.lastAsked')}</th>
                  <th className="px-5 py-3 text-right">Hành động</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-dk-border">
                {rows.map((row, idx) => (
                  <tr key={idx}>
                    <td className="px-5 py-4 max-w-md text-slate-800 dark:text-dk-text">{row.question}</td>
                    <td className="px-5 py-4 font-medium text-slate-700 dark:text-dk-text">{row.ask_count}</td>
                    <td className="px-5 py-4 text-slate-500 dark:text-dk-text2">{formatSimilarity(row.avg_similarity)}</td>
                    <td className="px-5 py-4 text-slate-500 dark:text-dk-text2">{formatDate(row.last_asked_at)}</td>
                    <td className="px-5 py-4 text-right whitespace-nowrap">
                      <Link
                        to={`/admin/help-articles/new?title=${encodeURIComponent(row.question || '')}`}
                        className="inline-flex items-center gap-1 text-xs font-medium text-primary-600 hover:text-primary-700 dark:text-primary-400 hover:underline"
                      >
                        <HiOutlineDocumentAdd className="w-4 h-4" />
                        Tạo bài Help
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
