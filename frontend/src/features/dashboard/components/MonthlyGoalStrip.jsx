import { useState } from 'react';
import { HiOutlineFlag, HiOutlinePencil } from 'react-icons/hi';

const STORAGE_KEY = 'founderai_monthly_marketing_goal_v1';

function readGoal() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { targetLeads: 50, targetRevenue: 50000000 };
    const parsed = JSON.parse(raw);
    return {
      targetLeads: Math.max(1, Number(parsed.targetLeads) || 50),
      targetRevenue: Math.max(1000000, Number(parsed.targetRevenue) || 50000000),
    };
  } catch {
    return { targetLeads: 50, targetRevenue: 50000000 };
  }
}

/**
 * Thanh tiến độ Mục tiêu tháng (Khách hàng mới & Doanh thu chốt đơn).
 */
export default function MonthlyGoalStrip({ actualLeads = 0, actualRevenue = 0 }) {
  const [goal, setGoal] = useState(readGoal);
  const [editing, setEditing] = useState(false);
  const [leadsInput, setLeadsInput] = useState(String(goal.targetLeads));
  const [revInput, setRevInput] = useState(String(goal.targetRevenue));

  const leadPct = Math.min(100, Math.round((Number(actualLeads || 0) / goal.targetLeads) * 100));
  const revPct = Math.min(100, Math.round((Number(actualRevenue || 0) / goal.targetRevenue) * 100));

  const handleSave = (e) => {
    e.preventDefault();
    const next = {
      targetLeads: Math.max(1, Number(String(leadsInput).replace(/[^\d]/g, '')) || 50),
      targetRevenue: Math.max(1000000, Number(String(revInput).replace(/[^\d]/g, '')) || 50000000),
    };
    setGoal(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {}
    setEditing(false);
  };

  return (
    <div className="rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-xl bg-[#FFF4EE] text-[#E85A1B] dark:bg-orange-950/40 dark:text-orange-400">
            <HiOutlineFlag className="w-4 h-4" />
          </span>
          <div>
            <h3 className="text-xs font-bold text-[#2C2825] dark:text-dk-text">Mục tiêu tháng này của bạn</h3>
            <p className="text-[11px] text-[#8A8177] dark:text-dk-muted">Theo dõi nhanh tiến độ khách mới &amp; doanh thu chốt đơn</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setLeadsInput(String(goal.targetLeads));
            setRevInput(String(goal.targetRevenue));
            setEditing((p) => !p);
          }}
          className="inline-flex items-center gap-1 rounded-full border border-[#ECE6DC] bg-[#FBF8F3] hover:border-[#E85A1B] px-3 py-1 text-[11px] font-semibold text-[#57514A] hover:text-[#E85A1B] dark:border-dk-border dark:bg-dk-inset dark:text-dk-text2 transition-colors"
        >
          <HiOutlinePencil className="w-3 h-3" />
          <span>{editing ? 'Đóng' : 'Đặt mục tiêu'}</span>
        </button>
      </div>

      {editing ? (
        <form onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
          <div>
            <label className="block text-[11px] font-semibold text-[#57514A] mb-1">Mục tiêu khách mới / tháng</label>
            <input
              type="number"
              min="1"
              value={leadsInput}
              onChange={(e) => setLeadsInput(e.target.value)}
              className="w-full rounded-xl border border-[#E5DDD0] bg-[#FBF8F3] px-3 py-1.5 text-xs text-[#2C2825] focus:border-[#E85A1B] focus:outline-none dark:border-dk-border dark:bg-dk-inset dark:text-dk-text"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[#57514A] mb-1">Mục tiêu doanh thu (VNĐ)</label>
            <input
              type="number"
              min="1000000"
              step="1000000"
              value={revInput}
              onChange={(e) => setRevInput(e.target.value)}
              className="w-full rounded-xl border border-[#E5DDD0] bg-[#FBF8F3] px-3 py-1.5 text-xs text-[#2C2825] focus:border-[#E85A1B] focus:outline-none dark:border-dk-border dark:bg-dk-inset dark:text-dk-text"
            />
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              className="w-full rounded-full bg-[#E85A1B] hover:bg-[#D14C12] py-2 text-xs font-semibold text-white"
            >
              Lưu mục tiêu
            </button>
          </div>
        </form>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#57514A] dark:text-dk-text2">Khách để lại thông tin</span>
              <span className="font-bold text-[#2C2825] dark:text-dk-text tabular-nums">
                {actualLeads} / {goal.targetLeads} ({leadPct}%)
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-[#F3EFE8] dark:bg-dk-inset overflow-hidden">
              <div className="h-full rounded-full bg-[#E85A1B] transition-all duration-300" style={{ width: `${leadPct}%` }} />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#57514A] dark:text-dk-text2">Doanh thu đã chốt</span>
              <span className="font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                {Number(actualRevenue || 0).toLocaleString('vi-VN')}đ / {goal.targetRevenue.toLocaleString('vi-VN')}đ ({revPct}%)
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-[#F3EFE8] dark:bg-dk-inset overflow-hidden">
              <div className="h-full rounded-full bg-emerald-600 transition-all duration-300" style={{ width: `${revPct}%` }} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
