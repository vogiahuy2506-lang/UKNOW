import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import {
  HiOutlineCurrencyDollar,
  HiOutlineFire,
  HiOutlineRefresh,
  HiOutlineSparkles,
} from 'react-icons/hi';
import api from '../../../services/api';
import Customer360Drawer from './Customer360Drawer';

function formatVnd(amount) {
  const n = Number(amount) || 0;
  if (n <= 0) return '0đ';
  return `${n.toLocaleString('vi-VN')}đ`;
}

function TempBadge({ temp, score }) {
  if (temp === 'hot') {
    return (
      <span className="inline-flex items-center gap-0.5 rounded-full bg-orange-100 dark:bg-orange-950/50 text-[#B84312] dark:text-orange-300 px-2 py-0.5 text-[10px] font-bold">
        🔥 Nóng ({score})
      </span>
    );
  }
  if (temp === 'warm') {
    return (
      <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/50 px-2 py-0.5 text-[10px] font-semibold">
        🌤 Ấm ({score})
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-0.5 rounded-full bg-[#F3EDE4] dark:bg-dk-raised text-[#66625B] dark:text-dk-text2 px-2 py-0.5 text-[10px] font-medium">
      ❄️ Lạnh ({score})
    </span>
  );
}

/**
 * Bảng Phễu Chốt Đơn (CRM Kanban Pipeline) — kéo thả khách qua 6 giai đoạn & theo dõi doanh thu VNĐ.
 */
export default function CrmPipelineBoard() {
  const [board, setBoard] = useState({ columns: [], summary: null });
  const [loading, setLoading] = useState(true);
  const [scoring, setScoring] = useState(false);
  const [draggedCustomer, setDraggedCustomer] = useState(null);
  const [drawerCustomer, setDrawerCustomer] = useState(null);

  const loadBoard = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/customers/pipeline');
      if (data?.success && data?.data) {
        setBoard(data.data);
      }
    } catch {
      toast.error('Không thể tải bảng phễu chốt đơn');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBoard();
  }, [loadBoard]);

  const handleRecalculateScores = async () => {
    setScoring(true);
    try {
      const { data } = await api.post('/customers/recalculate-scores');
      toast.success(`Đã chấm lại điểm tiềm năng cho ${data?.data?.updated || 0} khách hàng!`);
      await loadBoard();
    } catch {
      toast.error('Không thể chấm điểm lúc này');
    } finally {
      setScoring(false);
    }
  };

  const handleMoveStage = async (customer, targetStage) => {
    if (!customer || customer.pipelineStage === targetStage) return;
    try {
      await api.patch(`/customers/${customer.id}/pipeline`, { stage: targetStage });
      toast.success(`Đã chuyển "${customer.fullName}" sang bước mới`);
      await loadBoard();
    } catch {
      toast.error('Không thể chuyển giai đoạn lúc này');
    }
  };

  const handleEditDealValue = async (customer) => {
    const raw = window.prompt(
      `Nhập giá trị cơ hội dự kiến (VNĐ) cho "${customer.fullName}":`,
      String(customer.dealValue || 0)
    );
    if (raw === null) return;
    const digits = Number(String(raw).replace(/[^\d]/g, '')) || 0;
    try {
      await api.patch(`/customers/${customer.id}/pipeline`, { dealValue: digits });
      toast.success(`Đã cập nhật giá trị đơn: ${formatVnd(digits)}`);
      await loadBoard();
    } catch {
      toast.error('Không thể cập nhật giá trị đơn');
    }
  };

  const summary = board.summary;

  return (
    <div className="space-y-4">
      {/* Thanh tổng quan doanh thu & hành động nhanh */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface p-4">
        <div className="flex flex-wrap items-center gap-5">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#8A8177] dark:text-dk-muted">
              Tổng giá trị đang theo dõi
            </p>
            <p className="text-lg font-extrabold text-[#2C2825] dark:text-dk-text tabular-nums">
              {formatVnd(summary?.totalPipelineValue)}
            </p>
          </div>
          <div className="h-8 w-px bg-[#ECE6DC] dark:bg-dk-border hidden sm:block" />
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#8A8177] dark:text-dk-muted">
              Đã chốt đơn ({summary?.wonCount || 0})
            </p>
            <p className="text-lg font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
              {formatVnd(summary?.wonValue)}
            </p>
          </div>
          <div className="h-8 w-px bg-[#ECE6DC] dark:bg-dk-border hidden sm:block" />
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#8A8177] dark:text-dk-muted">
              Khách nóng cần chốt
            </p>
            <p className="text-lg font-extrabold text-[#E85A1B] tabular-nums flex items-center gap-1">
              <HiOutlineFire className="w-5 h-5" />
              {summary?.hotCount || 0}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={scoring}
            onClick={handleRecalculateScores}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#F5CBB6] dark:border-orange-800/60 bg-[#FFF4EE] dark:bg-orange-950/40 hover:bg-[#FFE6D9] dark:hover:bg-orange-950/70 px-3.5 py-1.5 text-xs font-semibold text-[#B84312] dark:text-orange-300 disabled:opacity-50 transition-colors"
          >
            <HiOutlineSparkles className="w-4 h-4" />
            <span>{scoring ? 'Đang chấm điểm...' : 'Chấm lại điểm khách nóng'}</span>
          </button>
          <button
            type="button"
            onClick={loadBoard}
            className="p-2 rounded-full border border-[#ECE6DC] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-raised text-[#57514A] dark:text-dk-text2 hover:border-[#E85A1B] hover:text-[#E85A1B]"
            title="Tải lại bảng phễu"
          >
            <HiOutlineRefresh className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* 6 cột Kanban kéo-thả */}
      {loading ? (
        <div className="rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface p-10 text-center text-sm text-[#8A8177] dark:text-dk-muted">
          Đang tải bảng phễu chốt đơn...
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6 gap-3">
          {board.columns.map((col) => (
            <div
              key={col.key}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (draggedCustomer) {
                  handleMoveStage(draggedCustomer, col.key);
                  setDraggedCustomer(null);
                }
              }}
              className="flex flex-col rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-inset min-h-[340px]"
            >
              <div className="p-3 border-b border-[#ECE6DC] dark:border-dk-border bg-white/80 dark:bg-dk-surface rounded-t-2xl">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: col.color }}
                    />
                    <h3 className="text-xs font-bold text-[#2C2825] dark:text-dk-text truncate">
                      {col.label}
                    </h3>
                  </div>
                  <span className="rounded-full bg-[#FBF8F3] dark:bg-dk-raised border border-[#ECE6DC] dark:border-dk-border px-2 py-0.5 text-[10px] font-bold text-[#57514A] dark:text-dk-text2">
                    {col.count}
                  </span>
                </div>
                <p className="text-[11px] font-semibold text-[#66625B] dark:text-dk-text2 mt-1 tabular-nums">
                  {formatVnd(col.totalValue)}
                </p>
              </div>

              <div className="flex-1 p-2 space-y-2 overflow-y-auto max-h-[520px]">
                {col.items.length === 0 ? (
                  <p className="py-6 text-center text-[11px] text-[#8A8177] dark:text-dk-muted">
                    Kéo thả khách vào đây
                  </p>
                ) : (
                  col.items.map((cust) => (
                    <div
                      key={cust.id}
                      draggable
                      onDragStart={() => setDraggedCustomer(cust)}
                      onClick={() => setDrawerCustomer(cust)}
                      className="rounded-xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface p-2.5 shadow-2xs hover:border-[#E85A1B] cursor-grab active:cursor-grabbing transition-colors space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-1.5">
                        <p className="text-xs font-bold text-[#2C2825] dark:text-dk-text truncate">
                          {cust.fullName}
                        </p>
                        <TempBadge temp={cust.leadTemperature} score={cust.leadScore} />
                      </div>
                      {(cust.phone || cust.email) && (
                        <p className="text-[11px] text-[#66625B] dark:text-dk-text2 truncate">
                          {cust.phone || cust.email}
                        </p>
                      )}
                      <div className="flex items-center justify-between gap-1 pt-1 border-t border-[#F3EDE4] dark:border-dk-border">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleEditDealValue(cust);
                          }}
                          className="inline-flex items-center gap-0.5 text-[11px] font-bold text-[#E85A1B] hover:underline"
                          title="Bấm để sửa giá trị đơn dự kiến"
                        >
                          <HiOutlineCurrencyDollar className="w-3.5 h-3.5" />
                          <span>{formatVnd(cust.dealValue)}</span>
                        </button>
                        <span className="text-[10px] text-[#8A8177] truncate max-w-[80px]">
                          {cust.source}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {drawerCustomer && (
        <Customer360Drawer
          customer={drawerCustomer}
          onClose={() => setDrawerCustomer(null)}
        />
      )}
    </div>
  );
}
