import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import aiApi from '../../../services/aiApi';
import {
  HiOutlineX,
  HiOutlinePaperAirplane,
  HiOutlineBookmark,
  HiOutlineSparkles,
  HiOutlineClock,
  HiOutlinePlus,
  HiOutlineTrash,
  HiOutlineExclamationCircle,
} from 'react-icons/hi';

const CHANNEL_LABEL = {
  zalo: 'Zalo cá nhân',
  zalo_group: 'Nhóm Zalo',
  email: 'Email',
};

/**
 * Scenario Canvas Drawer (kiểu ChatGPT Canvas / Claude Artifacts).
 * Cho phép chủ shop xem toàn bộ timeline kịch bản, sửa chữ trực tiếp từng tin nhắn,
 * hoặc bấm 1 chạm nhờ AI tinh chỉnh riêng 1 bước mà không phải viết lại cả chiến dịch.
 */
export default function ScenarioCanvasDrawer({
  scenario,
  onClose,
  onChange,
  onSaveDraft,
  onRunNow,
  onSchedule,
  onQuickAiTweak,
  busyAction = null,
}) {
  const [localScenario, setLocalScenario] = useState(scenario);
  const [viewMode, setViewMode] = useState('edit'); // 'edit' | 'preview'
  const [options, setOptions] = useState({ zaloAccounts: [], emailAccounts: [], forms: [] });
  const [showSchedule, setShowSchedule] = useState(false);
  const [scheduleDateTime, setScheduleDateTime] = useState(() => {
    const d = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T09:00`;
  });

  useEffect(() => {
    setLocalScenario(scenario);
  }, [scenario]);

  useEffect(() => {
    let active = true;
    aiApi.getCopilotOptions?.()
      .then((res) => {
        if (!active || !res?.data) return;
        setOptions({
          zaloAccounts: (res.data.channels?.zaloAccounts || []).filter((a) => a.connected),
          emailAccounts: (res.data.channels?.emailAccounts || []).filter((a) => a.connected),
          forms: res.data.forms || [],
        });
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  if (!localScenario) return null;

  const steps = Array.isArray(localScenario.steps) ? localScenario.steps : [];
  const missing = Array.isArray(localScenario.missingItems) ? localScenario.missingItems : [];
  const isEmail = localScenario.channel === 'email';

  const commitChange = (next) => {
    setLocalScenario(next);
    onChange?.(next);
  };

  const updateStep = (idx, patch) => {
    const nextSteps = steps.map((s, i) => (i === idx ? { ...s, ...patch } : s));
    commitChange({
      ...localScenario,
      steps: nextSteps,
      script: syncStepsIntoScript(localScenario.script, nextSteps, isEmail),
    });
  };

  const addStep = () => {
    const lastDay = steps.length > 0 ? Number(steps[steps.length - 1].dayOffset) || steps.length : 0;
    const nextSteps = [
      ...steps,
      {
        stepIndex: steps.length + 1,
        dayOffset: lastDay + 2,
        timeOfDay: '09:00',
        title: `Bước ${steps.length + 1}`,
        subject: isEmail ? localScenario.campaignName : null,
        body: '',
      },
    ];
    commitChange({
      ...localScenario,
      steps: nextSteps,
      script: syncStepsIntoScript(localScenario.script, nextSteps, isEmail),
    });
  };

  const removeStep = (idx) => {
    if (steps.length <= 1) return;
    const nextSteps = steps
      .filter((_, i) => i !== idx)
      .map((s, i) => ({ ...s, stepIndex: i + 1 }));
    commitChange({
      ...localScenario,
      steps: nextSteps,
      script: syncStepsIntoScript(localScenario.script, nextSteps, isEmail),
    });
  };

  const senderChoices = isEmail ? options.emailAccounts : options.zaloAccounts;

  const handleSenderChange = (accountIdStr) => {
    const accId = Number(accountIdStr);
    const chosen = senderChoices.find((a) => Number(a.id) === accId) || null;
    const nextMissing = chosen
      ? missing.filter((m) => m.key !== 'sender')
      : missing;
    const nextNodes = (localScenario.script?.nodes || []).map((node) => {
      if (node?.nodeType !== 'action') return node;
      const cfg = { ...(node.config || {}) };
      if (isEmail) cfg.fromEmailId = chosen ? chosen.id : undefined;
      else cfg.zaloAccountId = chosen ? chosen.id : undefined;
      return { ...node, config: cfg };
    });
    commitChange({
      ...localScenario,
      senderAccount: chosen ? { id: chosen.id, name: chosen.name, channel: localScenario.channel } : null,
      missingItems: nextMissing,
      readyToRun: nextMissing.length === 0,
      script: { ...(localScenario.script || {}), nodes: nextNodes },
    });
  };

  const handleAudienceChange = (val) => {
    let audienceSource = 'customers';
    let audienceLabel = 'Khách hàng đã lưu';
    let formId = null;
    if (val === 'zalo_friends') {
      audienceSource = 'zalo_friends';
      audienceLabel = 'Bạn bè Zalo';
    } else if (val.startsWith('form:')) {
      audienceSource = 'form';
      formId = Number(val.slice(5)) || null;
      const formObj = options.forms.find((f) => Number(f.id) === formId);
      audienceLabel = formObj ? `Biểu mẫu: ${formObj.title}` : 'Người điền biểu mẫu';
    }
    const nextNodes = (localScenario.script?.nodes || []).map((node) => {
      if (node?.nodeType !== 'data') return node;
      if (audienceSource === 'form' && formId) {
        return { ...node, nodeSubtype: 'read_form_submissions', nodeName: audienceLabel, config: { formId } };
      }
      if (audienceSource === 'zalo_friends') {
        return { ...node, nodeSubtype: 'get_all_friends', nodeName: 'Bạn bè Zalo', config: localScenario.senderAccount?.id ? { zaloAccountId: localScenario.senderAccount.id } : {} };
      }
      return { ...node, nodeSubtype: 'interested_customers', nodeName: 'Khách hàng đã lưu', config: {} };
    });
    commitChange({
      ...localScenario,
      audienceSource,
      audienceLabel,
      formId,
      script: { ...(localScenario.script || {}), nodes: nextNodes },
    });
  };

  return (
    <aside className="fixed inset-x-0 bottom-0 top-12 rounded-t-3xl sm:inset-y-0 sm:left-auto sm:right-0 sm:top-0 sm:rounded-none z-40 w-full sm:max-w-[540px] bg-[#FBF8F3] dark:bg-dk-canvas border-t sm:border-t-0 sm:border-l border-[#E7DFD3] dark:border-dk-border shadow-2xl flex flex-col">
      {/* Header */}
      <div className="px-5 py-4 bg-white dark:bg-dk-surface border-b border-[#ECE6DC] dark:border-dk-border flex items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <span className="text-[11px] font-medium text-[#E85A1B] uppercase tracking-wider">
            Bảng kịch bản · {CHANNEL_LABEL[localScenario.channel] || localScenario.channel}
          </span>
          <input
            type="text"
            value={localScenario.campaignName || ''}
            onChange={(e) => commitChange({
              ...localScenario,
              campaignName: e.target.value,
              script: { ...(localScenario.script || {}), campaignName: e.target.value },
            })}
            className="w-full mt-0.5 text-base font-semibold text-[#2C2825] dark:text-dk-text bg-transparent border-0 p-0 focus:outline-none focus:ring-0"
            placeholder="Tên chuỗi tin nhắn…"
          />
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-2 rounded-full text-[#6B655D] hover:bg-[#F3EDE3] dark:hover:bg-dk-raised transition-colors"
          aria-label="Đóng bảng kịch bản"
        >
          <HiOutlineX className="w-5 h-5" />
        </button>
      </div>

      {/* Thanh cấu hình chọn trực tiếp tại chỗ + nút chuyển Chỉnh sửa / Xem trước điện thoại */}
      <div className="px-5 py-3 bg-[#F7F2E9] dark:bg-dk-raised border-b border-[#ECE6DC] dark:border-dk-border flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          {senderChoices.length > 0 ? (
            <select
              value={localScenario.senderAccount?.id || ''}
              onChange={(e) => handleSenderChange(e.target.value)}
              aria-label="Chọn tài khoản gửi"
              className="rounded-full bg-white dark:bg-dk-inset border border-[#E7DFD3] dark:border-dk-border px-3 py-1 text-xs text-[#2C2825] dark:text-dk-text focus:outline-none focus:border-[#E85A1B]"
            >
              {!localScenario.senderAccount?.id && <option value="">Chọn kênh gửi…</option>}
              {senderChoices.map((acc) => (
                <option key={acc.id} value={acc.id}>{acc.name}</option>
              ))}
            </select>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white dark:bg-dk-inset border border-[#E7DFD3] dark:border-dk-border px-3 py-1 text-[#2C2825] dark:text-dk-text">
              <span className={`w-2 h-2 rounded-full ${localScenario.senderAccount ? 'bg-[#1F7A4D]' : 'bg-[#E85A1B]'}`} />
              {localScenario.senderAccount?.name || 'Chưa kết nối kênh gửi'}
            </span>
          )}
          <select
            value={localScenario.audienceSource === 'form' && localScenario.formId ? `form:${localScenario.formId}` : (localScenario.audienceSource || 'customers')}
            onChange={(e) => handleAudienceChange(e.target.value)}
            aria-label="Chọn nhóm người nhận"
            className="rounded-full bg-white dark:bg-dk-inset border border-[#E7DFD3] dark:border-dk-border px-3 py-1 text-xs text-[#2C2825] dark:text-dk-text focus:outline-none focus:border-[#E85A1B] max-w-[200px]"
          >
            <option value="customers">Khách hàng đã lưu</option>
            {!isEmail && <option value="zalo_friends">Bạn bè Zalo</option>}
            {options.forms.map((f) => (
              <option key={f.id} value={`form:${f.id}`}>Biểu mẫu: {f.title}</option>
            ))}
          </select>
          <span className="inline-flex items-center gap-1 rounded-full bg-white dark:bg-dk-inset border border-[#E7DFD3] dark:border-dk-border px-2.5 py-1 text-[#6B655D] dark:text-dk-muted">
            <HiOutlineClock className="w-3.5 h-3.5" />
            {steps.length} bước
          </span>
        </div>
        <div className="inline-flex rounded-full bg-white dark:bg-dk-inset border border-[#E7DFD3] dark:border-dk-border p-0.5">
          <button
            type="button"
            onClick={() => setViewMode('edit')}
            className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-colors ${viewMode === 'edit' ? 'bg-[#E85A1B] text-white' : 'text-[#6B655D] dark:text-dk-muted hover:text-[#2C2825]'}`}
          >
            Chỉnh sửa
          </button>
          <button
            type="button"
            onClick={() => setViewMode('preview')}
            className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-colors ${viewMode === 'preview' ? 'bg-[#E85A1B] text-white' : 'text-[#6B655D] dark:text-dk-muted hover:text-[#2C2825]'}`}
          >
            Xem trước điện thoại
          </button>
        </div>
      </div>

      {missing.length > 0 && (
        <div className="mx-5 mt-3 rounded-xl border border-[#F5D0B8] dark:border-orange-900/50 bg-[#FFF7F0] dark:bg-dk-inset px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
          <span className="flex items-center gap-2 text-[#9A3412] dark:text-orange-300">
            <HiOutlineExclamationCircle className="w-4 h-4 shrink-0" />
            {missing[0].label}
          </span>
          <Link to={missing[0].link === '/channels' ? '/settings/channels' : (missing[0].link || '/settings/channels')} className="font-semibold text-[#E85A1B] hover:underline shrink-0">
            Kết nối ngay →
          </Link>
        </div>
      )}

      {/* Timeline các bước có thể sửa trực tiếp hoặc xem trước trên điện thoại */}
      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
        {viewMode === 'preview' ? (
          <div className="mx-auto max-w-[340px] rounded-[32px] border-[6px] border-[#3A3530] bg-[#F2F4F7] dark:bg-dk-inset overflow-hidden shadow-xl">
            <div className="px-4 py-3 bg-white dark:bg-dk-surface border-b border-[#E5E7EB] dark:border-dk-border flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold text-[#2C2825] dark:text-dk-text">
                  {localScenario.senderAccount?.name || 'Thương hiệu của bạn'}
                </p>
                <p className="text-[10px] text-[#7A7369] dark:text-dk-muted">
                  Khách nhận mẫu: Anh Minh · {CHANNEL_LABEL[localScenario.channel] || localScenario.channel}
                </p>
              </div>
              <span className="w-2 h-2 rounded-full bg-[#1F7A4D]" />
            </div>
            <div className="p-3.5 space-y-3 min-h-[360px]">
              {steps.map((step, idx) => {
                const previewText = String(step.body || '')
                  .replace(/\{\{\s*(?:name|full_name|ten|ho_ten)\s*\}\}|\[Tên khách hàng\]/gi, 'Anh Minh');
                return (
                  <div key={`prev-${idx}`} className="space-y-1">
                    <p className="text-[10px] text-center text-[#8A847A] dark:text-dk-muted">
                      Ngày {step.dayOffset} · {step.timeOfDay || '09:00'}
                    </p>
                    <div className={`rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-line shadow-sm ${
                      isEmail
                        ? 'bg-white dark:bg-dk-surface border border-[#E5E7EB] dark:border-dk-border text-[#2C2825] dark:text-dk-text'
                        : 'bg-[#E5F2FF] dark:bg-sky-950/60 text-[#1F2937] dark:text-sky-100 rounded-tl-sm'
                    }`}>
                      {isEmail && step.subject && (
                        <p className="font-semibold border-b border-[#EFE9DF] dark:border-dk-border pb-1.5 mb-1.5">
                          {step.subject}
                        </p>
                      )}
                      {previewText}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
        <>
        {steps.map((step, idx) => (
          <div
            key={`canvas-step-${idx}`}
            className="rounded-2xl border border-[#E7DFD3] dark:border-dk-border bg-white dark:bg-dk-surface p-4 shadow-sm"
          >
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-[#FFF3EB] dark:bg-dk-inset text-[#E85A1B] text-xs font-bold">
                  {idx + 1}
                </span>
                <span className="text-xs font-semibold text-[#2C2825] dark:text-dk-text">
                  Ngày
                </span>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={step.dayOffset || 1}
                  onChange={(e) => updateStep(idx, { dayOffset: Math.max(1, Number(e.target.value) || 1) })}
                  className="w-12 rounded-lg border border-[#E5DDD0] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-inset px-2 py-0.5 text-xs text-center text-[#2C2825] dark:text-dk-text"
                />
                <input
                  type="time"
                  value={step.timeOfDay || '09:00'}
                  onChange={(e) => updateStep(idx, { timeOfDay: e.target.value })}
                  className="rounded-lg border border-[#E5DDD0] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-inset px-2 py-0.5 text-xs text-[#2C2825] dark:text-dk-text"
                />
              </div>
              {steps.length > 1 && (
                <button
                  type="button"
                  onClick={() => removeStep(idx)}
                  className="p-1.5 rounded-full text-[#8A847A] hover:text-red-600 hover:bg-red-50 dark:hover:bg-dk-raised transition-colors"
                  title="Xoá bước này"
                >
                  <HiOutlineTrash className="w-4 h-4" />
                </button>
              )}
            </div>

            {isEmail && (
              <input
                type="text"
                value={step.subject || ''}
                onChange={(e) => updateStep(idx, { subject: e.target.value })}
                placeholder="Tiêu đề Email…"
                className="w-full mb-2 rounded-xl border border-[#E5DDD0] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-inset px-3 py-2 text-xs font-medium text-[#2C2825] dark:text-dk-text focus:outline-none focus:border-[#E85A1B]"
              />
            )}

            <textarea
              rows={4}
              value={step.body || ''}
              onChange={(e) => updateStep(idx, { body: e.target.value })}
              placeholder="Nội dung tin nhắn gửi tới khách hàng…"
              className="w-full rounded-xl border border-[#E5DDD0] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-inset px-3 py-2.5 text-sm text-[#2C2825] dark:text-dk-text leading-relaxed focus:outline-none focus:border-[#E85A1B] resize-y"
            />

            {onQuickAiTweak && (
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 text-[11px] text-[#8A847A] dark:text-dk-muted mr-1">
                  <HiOutlineSparkles className="w-3.5 h-3.5 text-[#E85A1B]" />
                  Nhờ AI sửa bước {idx + 1}:
                </span>
                {[
                  { label: 'Ngắn gọn hơn', prompt: `Sửa bước ${idx + 1} viết ngắn gọn, dễ đọc hơn trên điện thoại` },
                  { label: 'Thân thiện hơn', prompt: `Sửa bước ${idx + 1} giọng gần gũi, thân thiện hơn như nhắn cho khách quen` },
                  { label: 'Thêm ưu đãi', prompt: `Sửa bước ${idx + 1} thêm lời mời ưu đãi nhẹ nhàng để khách dễ phản hồi` },
                ].map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => onQuickAiTweak(item.prompt)}
                    className="px-2.5 py-1 rounded-full text-[11px] font-medium border border-[#E5DDD0] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-inset text-[#5C554C] dark:text-dk-muted hover:border-[#E85A1B]/50 hover:text-[#E85A1B] transition-colors"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}

        {steps.length < 7 && (
          <button
            type="button"
            onClick={addStep}
            className="w-full py-2.5 rounded-2xl border border-dashed border-[#D8CFC1] dark:border-dk-border text-xs font-medium text-[#6B655D] dark:text-dk-muted hover:border-[#E85A1B] hover:text-[#E85A1B] flex items-center justify-center gap-1.5 transition-colors"
          >
            <HiOutlinePlus className="w-4 h-4" />
            <span>Thêm bước tin nhắn</span>
          </button>
        )}
        </>
        )}
      </div>

      {/* Footer chốt 1 chạm (có safe-area bottom cho Mobile App) */}
      <div className="px-5 pt-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] bg-white dark:bg-dk-surface border-t border-[#ECE6DC] dark:border-dk-border space-y-2.5">
        {showSchedule && onSchedule && (
          <div className="rounded-xl border border-[#EFE9DF] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-inset p-2.5 flex flex-wrap items-center justify-between gap-2">
            <input
              type="datetime-local"
              value={scheduleDateTime}
              onChange={(e) => setScheduleDateTime(e.target.value)}
              className="rounded-lg border border-[#E5DDD0] dark:border-dk-border bg-white dark:bg-dk-surface px-2.5 py-1.5 text-xs text-[#2C2825] dark:text-dk-text"
            />
            <button
              type="button"
              disabled={Boolean(busyAction) || !scheduleDateTime}
              onClick={() => {
                onSchedule(localScenario, scheduleDateTime);
                setShowSchedule(false);
              }}
              className="px-3.5 py-1.5 rounded-full text-xs font-semibold bg-[#E85A1B] text-white hover:bg-[#D14D13] disabled:opacity-50"
            >
              Xác nhận hẹn giờ
            </button>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-end gap-2">
          {localScenario.canCreate && onSaveDraft && (
            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={() => onSaveDraft(localScenario)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-xs font-medium border border-[#E5DDD0] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-inset text-[#2C2825] dark:text-dk-text hover:border-[#E85A1B]/60 hover:text-[#E85A1B] disabled:opacity-50 transition-colors"
            >
              <HiOutlineBookmark className="w-4 h-4" />
              <span>Lưu bản nháp</span>
            </button>
          )}
          {localScenario.readyToRun && localScenario.canCreate && onSchedule && (
            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={() => setShowSchedule((v) => !v)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-xs font-medium border border-[#E5DDD0] dark:border-dk-border bg-[#FFF7F0] dark:bg-dk-inset text-[#C84A12] dark:text-orange-300 hover:border-[#E85A1B] disabled:opacity-50 transition-colors"
            >
              <HiOutlineClock className="w-4 h-4" />
              <span>Hẹn giờ gửi</span>
            </button>
          )}
          {localScenario.readyToRun && localScenario.canRun && onRunNow && (
            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={() => onRunNow(localScenario)}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full text-xs font-semibold bg-[#E85A1B] text-white hover:bg-[#D14D13] disabled:opacity-50 transition-colors"
            >
              <HiOutlinePaperAirplane className="w-4 h-4 rotate-45" />
              <span>Đồng ý gửi ngay</span>
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}

/** Đồng bộ nội dung user vừa sửa trên Canvas vào script.nodes để bấm Lưu/Chạy gửi đúng bản mới nhất. */
function syncStepsIntoScript(script, steps, isEmail) {
  if (!script || !Array.isArray(script.nodes)) return script;
  let sendIdx = 0;
  const nextNodes = script.nodes.map((node) => {
    const isSend = node?.nodeType === 'action';
    if (!isSend) return node;
    const step = steps[sendIdx];
    sendIdx += 1;
    if (!step) return node;
    const cfg = { ...(node.config || {}) };
    if (isEmail) {
      cfg.emailSubject = step.subject || step.title || script.campaignName;
      cfg.emailBody = step.body;
    } else {
      cfg.zaloMessage = step.body;
      cfg.zaloSteps = [{ body: step.body, delayValue: 0, delayUnit: 'minutes' }];
    }
    return { ...node, nodeName: step.title || node.nodeName, config: cfg };
  });
  return { ...script, nodes: nextNodes };
}
