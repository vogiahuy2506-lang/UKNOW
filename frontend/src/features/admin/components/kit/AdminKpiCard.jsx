import { Link } from 'react-router-dom';
import { CountingNumber } from '../../../../components/animate-ui/texts/CountingNumber';

/**
 * KPI Card chuẩn cho Superadmin với CountingNumber và hỗ trợ click-through.
 */
export function AdminKpiCard({
  icon: Icon,
  label,
  value,
  numericValue,
  formatter,
  sub,
  delta,
  deltaLabel,
  color = 'text-primary-600 dark:text-primary-400',
  bg = 'bg-primary-50 dark:bg-primary-950/40',
  to,
  testId,
}) {
  const content = (
    <div
      className={`card p-5 flex items-start gap-4 transition-all ${
        to ? 'hover:border-primary-300 dark:hover:border-primary-700 hover:shadow-md cursor-pointer' : ''
      }`}
      data-testid={testId}
    >
      {Icon && (
        <div className={`${bg} rounded-xl p-3 shrink-0`}>
          <Icon className={`w-6 h-6 ${color}`} />
        </div>
      )}
      <div className="min-w-0 flex-1">
        <p className="text-sm text-gray-500 dark:text-dk-text2 truncate">{label}</p>
        <p className="text-2xl font-bold text-gray-900 dark:text-dk-text mt-0.5 tabular-nums">
          {typeof numericValue === 'number' ? (
            <CountingNumber number={numericValue} formatter={formatter} />
          ) : (
            value
          )}
        </p>
        {delta != null && (
          <p
            className={`text-xs mt-0.5 font-medium ${
              delta >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500 dark:text-red-400'
            }`}
          >
            {delta >= 0 ? '+' : ''}
            {delta}% {deltaLabel}
          </p>
        )}
        {sub && <p className="text-xs text-gray-400 dark:text-dk-muted mt-0.5 truncate">{sub}</p>}
      </div>
    </div>
  );

  if (to) {
    return (
      <Link to={to} className="block">
        {content}
      </Link>
    );
  }
  return content;
}
