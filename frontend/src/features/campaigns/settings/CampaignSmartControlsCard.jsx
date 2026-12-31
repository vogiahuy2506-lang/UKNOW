import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { HiOutlinePaperAirplane, HiOutlineSparkles, HiOutlineTrash } from 'react-icons/hi';
import campaignApiService from '../services/campaignApi.service';
import CampaignTestSendModal from '../components/CampaignTestSendModal';

const TRIGGER_LABELS = {
  form_submitted: 'Khi có khách điền Biểu mẫu',
  tag_added: 'Khi khách được gắn thẻ',
  customer_inactivity: 'Nhắc khách chưa tương tác',
};

/**
 * Khối "Điều khiển thông minh" trong màn Thiết lập chiến dịch đã tạo:
 * - Gửi thử về máy của tôi trước khi chạy thật
 * - Bật/tắt "Tự dừng gửi tiếp nếu khách đã trả lời"
 * - Xem / thêm / xoá sự kiện tự chạy (Biểu mẫu · Thẻ khách · Nhắc tái mua)
 */
export default function CampaignSmartControlsCard({
  campaignId,
  campaignName,
  campaignType,
  initialStopOnReply = false,
}) {
  const [stopOnReply, setStopOnReply] = useState(Boolean(initialStopOnReply));
  const [savingStop, setSavingStop] = useState(false);
  const [showTestModal, setShowTestModal] = useState(false);

  const [triggers, setTriggers] = useState([]);
  const [addingTrigger, setAddingTrigger] = useState(false);
  const [newTriggerType, setNewTriggerType] = useState('form_submitted');
  const [newTriggerVal, setNewTriggerVal] = useState('');
  const [savingTrigger, setSavingTrigger] = useState(false);

  useEffect(() => {
    if (!campaignId || typeof campaignApiService?.getEventTriggers !== 'function') return undefined;
    let active = true;
    const req = campaignApiService.getEventTriggers(campaignId);
    if (!req || typeof req.then !== 'function') return undefined;
    req
      .then((res) => {
        if (!active) return;
        const rows = res?.data?.data;
        if (Array.isArray(rows)) setTriggers(rows);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [campaignId]);

  const handleToggleStopOnReply = async (checked) => {
    setStopOnReply(checked);
    if (!campaignId || typeof campaignApiService?.updateCampaign !== 'function') return;
    try {
      setSavingStop(true);
      await campaignApiService.updateCampaign(campaignId, { stopOnReply: checked });
      toast.success(checked ? 'Đã bật tự dừng khi khách trả lời.' : 'Đã tắt tự dừng khi khách trả lời.');
    } catch (err) {
      setStopOnReply(!checked);
      toast.error(err?.response?.data?.message || 'Không thể lưu cài đặt lúc này.');
    } finally {
      setSavingStop(false);
    }
  };

  const handleAddTrigger = async (e) => {
    e.preventDefault();
    if (!campaignId || typeof campaignApiService?.saveEventTrigger !== 'function') return;
    const raw = String(newTriggerVal || '').trim();
    const triggerConfig =
      newTriggerType === 'tag_added'
        ? { tagName: raw }
        : newTriggerType === 'customer_inactivity'
          ? { inactiveDays: Math.max(1, Number(raw) || 14) }
          : {};
    try {
      setSavingTrigger(true);
      const res = await campaignApiService.saveEventTrigger(campaignId, {
        triggerType: newTriggerType,
        triggerConfig,
        isActive: true,
        cooldownHours: 24,
      });
      const created = res?.data?.data;
      if (created) setTriggers((prev) => [...prev, created]);
      setNewTriggerVal('');
      setAddingTrigger(false);
      toast.success('Đã thêm sự kiện tự động cho chiến dịch!');
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Không thể thêm sự kiện tự động.');
    } finally {
      setSavingTrigger(false);
    }
  };

  const handleDeleteTrigger = async (triggerId) => {
    if (!campaignId || typeof campaignApiService?.deleteEventTrigger !== 'function') return;
    try {
      await campaignApiService.deleteEventTrigger(campaignId, triggerId);
      setTriggers((prev) => prev.filter((item) => item.id !== triggerId));
      toast.success('Đã xoá sự kiện tự động.');
    } catch {
      toast.error('Không thể xoá sự kiện lúc này.');
    }
  };

  const isTestableChannel = ['email', 'zalo', 'mixed'].includes(String(campaignType || '').toLowerCase());

  return (
    <section
      className="rounded-2xl border border-[#ECE6DC] bg-white p-4 shadow-2xs dark:border-dk-border dark:bg-dk-surface space-y-4"
      data-testid="campaign-smart-controls-card"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-[#2C2825] dark:text-dk-text flex items-center gap-1.5">
          <HiOutlineSparkles className="h-4 w-4 text-[#E85A1B]" />
          <span>Điều khiển thông minh</span>
        </h3>
        {isTestableChannel && (
          <button
            type="button"
            onClick={() => setShowTestModal(true)}
            className="inline-flex items-center gap-1 rounded-full border border-[#F5CBB6] bg-[#FFF4EE] px-3 py-1 text-xs font-semibold text-[#E85A1B] hover:bg-[#FFE9DC] dark:border-orange-800/60 dark:bg-orange-950/30 dark:text-orange-300 transition-colors"
            data-testid="settings-test-send-btn"
          >
            <HiOutlinePaperAirplane className="h-3.5 w-3.5 rotate-45" />
            <span>Gửi thử cho tôi</span>
          </button>
        )}
      </div>

      {/* Auto-Stop on Reply */}
      <label className="flex cursor-pointer items-start justify-between gap-3 rounded-xl border border-[#F0EAE0] bg-[#FBF8F3]/70 p-3 dark:border-dk-border dark:bg-dk-inset/60">
        <div>
          <p className="text-xs font-semibold text-[#2C2825] dark:text-dk-text">
            Tự dừng gửi tiếp nếu khách đã trả lời
          </p>
          <p className="mt-0.5 text-[11px] text-[#66625B] dark:text-dk-text2">
            Khi khách nhắn lại trong Hộp thư, tự bỏ qua các tin nhắc kế tiếp.
          </p>
        </div>
        <input
          type="checkbox"
          disabled={savingStop}
          checked={stopOnReply}
          onChange={(e) => handleToggleStopOnReply(e.target.checked)}
          className="mt-0.5 h-4 w-4 shrink-0 rounded border-[#D8CEC0] text-[#E85A1B] focus:ring-[#E85A1B]"
        />
      </label>

      {/* Event-driven triggers list */}
      <div className="space-y-2 border-t border-[#F0EAE0] pt-3 dark:border-dk-border">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-[#2C2825] dark:text-dk-text">
            Tự chạy theo hành vi khách ({triggers.length})
          </p>
          <button
            type="button"
            onClick={() => setAddingTrigger((p) => !p)}
            className="text-xs font-semibold text-[#E85A1B] hover:underline dark:text-orange-400"
          >
            {addingTrigger ? 'Đóng' : '+ Thêm sự kiện'}
          </button>
        </div>

        {triggers.length > 0 && (
          <ul className="space-y-1.5">
            {triggers.map((tr) => (
              <li
                key={tr.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-[#ECE6DC] bg-[#FBF8F3]/60 px-3 py-2 text-xs dark:border-dk-border dark:bg-dk-inset"
              >
                <span className="text-[#2C2825] dark:text-dk-text truncate">
                  {TRIGGER_LABELS[tr.trigger_type] || tr.trigger_type}
                  {tr.trigger_config?.tagName ? `: "${tr.trigger_config.tagName}"` : ''}
                  {tr.trigger_config?.inactiveDays ? `: sau ${tr.trigger_config.inactiveDays} ngày` : ''}
                </span>
                <button
                  type="button"
                  onClick={() => handleDeleteTrigger(tr.id)}
                  className="rounded-lg p-1 text-[#8A8177] hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/30"
                  title="Xoá sự kiện"
                >
                  <HiOutlineTrash className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}

        {addingTrigger && (
          <form onSubmit={handleAddTrigger} className="space-y-2 rounded-xl border border-[#ECE6DC] bg-[#FBF8F3]/80 p-3 dark:border-dk-border dark:bg-dk-inset">
            <select
              value={newTriggerType}
              onChange={(e) => setNewTriggerType(e.target.value)}
              className="w-full rounded-lg border border-[#E5DDD0] bg-white px-2.5 py-1.5 text-xs text-[#2C2825] focus:border-[#E85A1B] focus:outline-none dark:border-dk-border dark:bg-dk-surface dark:text-dk-text"
            >
              <option value="form_submitted">Khi có khách điền Biểu mẫu</option>
              <option value="tag_added">Khi khách được gắn thẻ</option>
              <option value="customer_inactivity">Nhắc khách sau X ngày chưa tương tác</option>
            </select>
            {newTriggerType !== 'form_submitted' && (
              <input
                type={newTriggerType === 'customer_inactivity' ? 'number' : 'text'}
                min={1}
                value={newTriggerVal}
                onChange={(e) => setNewTriggerVal(e.target.value)}
                placeholder={newTriggerType === 'tag_added' ? 'Tên thẻ (VD: Quan tâm)' : 'Số ngày (VD: 14)'}
                className="w-full rounded-lg border border-[#E5DDD0] bg-white px-2.5 py-1.5 text-xs text-[#2C2825] focus:border-[#E85A1B] focus:outline-none dark:border-dk-border dark:bg-dk-surface dark:text-dk-text"
              />
            )}
            <button
              type="submit"
              disabled={savingTrigger}
              className="w-full rounded-full bg-[#E85A1B] py-1.5 text-xs font-semibold text-white hover:bg-[#D14C12] disabled:opacity-60"
            >
              {savingTrigger ? 'Đang lưu...' : 'Lưu sự kiện tự động'}
            </button>
          </form>
        )}
      </div>

      <CampaignTestSendModal
        open={showTestModal}
        campaign={{ id: campaignId, campaignName, campaignType }}
        onClose={() => setShowTestModal(false)}
      />
    </section>
  );
}
