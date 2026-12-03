import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  HiOutlineCalendar,
  HiOutlineChevronLeft,
  HiOutlineChevronRight,
  HiOutlineClock,
  HiOutlinePlay,
} from 'react-icons/hi';
import { useI18n } from '../../../i18n';
import { getCampaignTypeMeta } from '../../../utils/campaignTypeDisplay';

const WEEKDAYS_VI = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
const WEEKDAYS_EN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const toDateKey = (date) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const parseEventDate = (raw) => {
  if (!raw) return null;
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

/**
 * Lịch gửi chiến dịch theo tháng: hiển thị lịch chạy sắp tới (`schedules`) và chiến dịch theo ngày tạo/cập nhật.
 */
const CampaignCalendarView = ({
  campaigns = [],
  schedules = [],
  onOpenScheduleDetailModal,
}) => {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const [cursorDate, setCursorDate] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  const todayKey = useMemo(() => toDateKey(new Date()), []);

  const eventsByDay = useMemo(() => {
    const map = new Map();
    const pushEvent = (key, event) => {
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(event);
    };

    schedules.forEach((sch) => {
      const dt = parseEventDate(sch.nextRunAt || sch.scheduledAt || sch.runAt || sch.createdAt);
      if (!dt) return;
      pushEvent(toDateKey(dt), {
        id: `sch-${sch.id}`,
        kind: 'schedule',
        title: sch.campaignName || sch.name || `Schedule #${sch.id}`,
        campaignId: sch.campaignId,
        campaignType: sch.campaignType || 'email',
        timeLabel: dt.toLocaleTimeString(isEn ? 'en-US' : 'vi-VN', { hour: '2-digit', minute: '2-digit' }),
        isActive: sch.isEnabled !== false && sch.status !== 'paused',
        raw: sch,
      });
    });

    campaigns.forEach((camp) => {
      const dt = parseEventDate(camp.nextRunAt || camp.scheduledAt || camp.updatedAt || camp.createdAt);
      if (!dt) return;
      pushEvent(toDateKey(dt), {
        id: `camp-${camp.id}`,
        kind: 'campaign',
        title: camp.campaignName || `Campaign #${camp.id}`,
        campaignId: camp.id,
        campaignType: camp.campaignType || 'email',
        status: camp.status,
        timeLabel: dt.toLocaleTimeString(isEn ? 'en-US' : 'vi-VN', { hour: '2-digit', minute: '2-digit' }),
        raw: camp,
      });
    });

    return map;
  }, [campaigns, schedules, isEn]);

  const calendarDays = useMemo(() => {
    const year = cursorDate.getFullYear();
    const month = cursorDate.getMonth();
    const firstDayOfMonth = new Date(year, month, 1);
    const lastDayOfMonth = new Date(year, month + 1, 0);

    // Monday = 0 ... Sunday = 6
    const startOffset = (firstDayOfMonth.getDay() + 6) % 7;
    const totalCells = Math.ceil((startOffset + lastDayOfMonth.getDate()) / 7) * 7;

    const cells = [];
    for (let i = 0; i < totalCells; i += 1) {
      const dayNumber = i - startOffset + 1;
      const date = new Date(year, month, dayNumber);
      const inCurrentMonth = date.getMonth() === month;
      const key = toDateKey(date);
      cells.push({
        date,
        key,
        day: date.getDate(),
        inCurrentMonth,
        isToday: key === todayKey,
        events: eventsByDay.get(key) || [],
      });
    }
    return cells;
  }, [cursorDate, eventsByDay, todayKey]);

  const monthLabel = useMemo(
    () =>
      cursorDate.toLocaleDateString(isEn ? 'en-US' : 'vi-VN', {
        month: 'long',
        year: 'numeric',
      }),
    [cursorDate, isEn]
  );

  const shiftMonth = (delta) => {
    setCursorDate((prev) => new Date(prev.getFullYear(), prev.getMonth() + delta, 1));
  };

  const resetToday = () => {
    const now = new Date();
    setCursorDate(new Date(now.getFullYear(), now.getMonth(), 1));
  };

  const weekdays = isEn ? WEEKDAYS_EN : WEEKDAYS_VI;

  return (
    <div className="bg-white dark:bg-dk-surface rounded-2xl border border-slate-200/80 dark:border-dk-border shadow-sm overflow-hidden">
      {/* Calendar Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-100 dark:border-dk-border">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-orange-50 dark:bg-orange-950/30 border border-orange-200/70 dark:border-orange-900/50 flex items-center justify-center text-orange-600 dark:text-orange-400">
            <HiOutlineCalendar className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-dk-text capitalize">
              {monthLabel}
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-dk-text2">
              {isEn
                ? `${schedules.length} schedules · ${campaigns.length} campaigns`
                : `${schedules.length} lịch chạy · ${campaigns.length} chiến dịch`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => shiftMonth(-1)}
            className="p-2 rounded-xl border border-slate-200 dark:border-dk-border text-slate-600 dark:text-dk-text2 hover:bg-slate-50 dark:hover:bg-dk-raised transition-colors"
            title={isEn ? 'Previous month' : 'Tháng trước'}
          >
            <HiOutlineChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={resetToday}
            className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-dk-border text-xs font-semibold text-slate-700 dark:text-dk-text hover:bg-slate-50 dark:hover:bg-dk-raised transition-colors"
          >
            {isEn ? 'Today' : 'Hôm nay'}
          </button>
          <button
            type="button"
            onClick={() => shiftMonth(1)}
            className="p-2 rounded-xl border border-slate-200 dark:border-dk-border text-slate-600 dark:text-dk-text2 hover:bg-slate-50 dark:hover:bg-dk-raised transition-colors"
            title={isEn ? 'Next month' : 'Tháng sau'}
          >
            <HiOutlineChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Weekday Row */}
      <div className="grid grid-cols-7 border-b border-slate-100 dark:border-dk-border bg-slate-50/70 dark:bg-dk-inset/60">
        {weekdays.map((day) => (
          <div
            key={day}
            className="py-2 text-center text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-dk-text2"
          >
            {day}
          </div>
        ))}
      </div>

      {/* Month Grid */}
      <div className="grid grid-cols-7 divide-x divide-y divide-slate-100 dark:divide-dk-border/70">
        {calendarDays.map((cell) => (
          <div
            key={cell.key}
            className={`min-h-[108px] p-2 transition-colors ${
              cell.inCurrentMonth
                ? 'bg-white dark:bg-dk-surface'
                : 'bg-slate-50/60 dark:bg-dk-inset/40 opacity-60'
            }`}
          >
            <div className="flex items-center justify-between mb-1.5">
              <span
                className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-semibold ${
                  cell.isToday
                    ? 'bg-orange-500 text-white shadow-xs'
                    : 'text-slate-700 dark:text-dk-text2'
                }`}
              >
                {cell.day}
              </span>
              {cell.events.length > 0 && (
                <span className="text-[10px] font-medium text-slate-400 dark:text-dk-muted">
                  {cell.events.length}
                </span>
              )}
            </div>

            <div className="space-y-1">
              {cell.events.slice(0, 3).map((ev) => {
                const typeMeta = getCampaignTypeMeta(ev.campaignType);
                if (ev.kind === 'schedule' && onOpenScheduleDetailModal) {
                  return (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => onOpenScheduleDetailModal(ev.raw)}
                      className={`w-full text-left px-1.5 py-1 rounded-lg text-[11px] font-medium truncate flex items-center gap-1 border transition-colors ${
                        ev.isActive
                          ? 'bg-orange-50/80 dark:bg-orange-950/30 border-orange-200/70 dark:border-orange-900/50 text-orange-800 dark:text-orange-300 hover:bg-orange-100/80 dark:hover:bg-orange-950/50'
                          : 'bg-slate-100 dark:bg-dk-raised border-slate-200 dark:border-dk-border text-slate-600 dark:text-dk-text2'
                      }`}
                      title={`${ev.timeLabel} · ${ev.title}`}
                    >
                      <HiOutlineClock className="w-3 h-3 shrink-0" />
                      <span className="truncate">{ev.timeLabel} {ev.title}</span>
                    </button>
                  );
                }

                return (
                  <Link
                    key={ev.id}
                    to={`/app/campaigns/${ev.campaignId}/edit`}
                    className="block px-1.5 py-1 rounded-lg text-[11px] font-medium truncate bg-slate-50 dark:bg-dk-raised border border-slate-200/70 dark:border-dk-border text-slate-700 dark:text-dk-text hover:border-orange-300 dark:hover:border-orange-500/40 transition-colors"
                    title={`${typeMeta?.label || ''} · ${ev.title}`}
                  >
                    <span className="inline-flex items-center gap-1 truncate max-w-full">
                      <HiOutlinePlay className="w-3 h-3 shrink-0 text-emerald-500" />
                      <span className="truncate">{ev.title}</span>
                    </span>
                  </Link>
                );
              })}

              {cell.events.length > 3 && (
                <p className="text-[10px] font-semibold text-slate-400 dark:text-dk-muted px-1">
                  +{cell.events.length - 3} {isEn ? 'more' : 'nữa'}
                </p>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default CampaignCalendarView;
