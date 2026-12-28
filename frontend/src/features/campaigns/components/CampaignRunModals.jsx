import { useEffect, useRef } from 'react';
import {
  HiOutlineCalendar,
  HiOutlineExclamation,
  HiOutlineX,
} from 'react-icons/hi';
import { useI18n } from '../../../i18n';
import FullScreenOverlay from '../../../components/FullScreenOverlay';
import CampaignEstimatePanel from './CampaignEstimatePanel';
import {
  formatCampaignDateTime,
  getTodayDateInHanoiForInput,
} from '../utils/campaignDateTime.helpers';
import { formatDeliveryFailureReason } from '../utils/deliveryFailureReason.helpers';
import {
  buildScheduleActivateCampaignNotice,
  filterSchedulesByCampaignId,
  formatScheduleRunClockFromCron,
  getScheduleCampaignNotActiveWarning,
  getSchedulePatternSummaryVi,
  getScheduleRunTimingFieldLabelVi,
  resolveScheduleUiTimingDate,
  scheduleCreationWillActivateCampaign,
} from '../utils/campaignRunSchedule.helpers';

/**
 * Sinh nhãn giờ chạy hiển thị trên modal (đọc 2 trường đầu của cron 5 phần).
 *
 * @param {string} cronExpression biểu thức cron
 * @returns {string} dạng «Lúc HH:mm» hoặc «—» nếu không parse được
 */
const scheduleClockUiLabel = (cronExpression, t) => {
  const clock = formatScheduleRunClockFromCron(cronExpression);
  return clock ? t('campaignRunModals.atTime', { time: clock }) : '—';
};

/**
 * Giá trị hiển thị cho cột thời gian chạy (lịch 1 lần: suy từ cron + ngày tạo khi có thể).
 *
 * @param {object} schedule bản ghi lịch chạy
 * @returns {string}
 */
const getScheduleNextRunUiLabel = (schedule, t) => {
  const at = resolveScheduleUiTimingDate(schedule);
  if (!at) return t('campaignRunModals.undetermined');
  return formatCampaignDateTime(at);
};

// Khối lỗi của hộp Đặt lịch: role="alert" để trình đọc màn hình đọc, và tự cuộn vào tầm nhìn trong vùng cuộn của
// modal (người dùng bấm Lưu ở cuối form thì khối lỗi ở đầu form có thể nằm ngoài khung nhìn).
const ScheduleFormErrorBlock = ({ message, suggestions }) => {
  const ref = useRef(null);
  useEffect(() => {
    ref.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }, [message]);
  return (
    <div ref={ref} role="alert" className="rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/40 text-red-700 dark:text-red-300 text-sm px-4 py-3">
      <p>{message}</p>
      {suggestions.length > 0 && (
        <ul className="mt-2 list-disc pl-5 space-y-0.5" data-testid="schedule-overlap-suggestions">
          {suggestions.map((suggestion) => (
            <li key={suggestion}>{suggestion}</li>
          ))}
        </ul>
      )}
    </div>
  );
};

const CampaignRunModals = ({
  weeklyDayOptions,
  showRunConfirmModal,
  closeRunConfirmModal,
  runConfirmCampaign,
  runNameInput,
  setRunNameInput,
  runContinuousMode,
  setRunContinuousMode,
  runPollIntervalMinutes,
  setRunPollIntervalMinutes,
  isRunResumeLocked = false,
  runResumeMode,
  setRunResumeMode,
  runResumeFromId,
  setRunResumeFromId,
  continuousResumeRunOptions,
  isLoadingContinuousResumeOptions,
  shouldShowRunContinuousOptions = true,
  isSubmittingRun,
  handleRunNow,
  stopRunConfirmTarget,
  closeStopRunConfirmModal,
  handleConfirmStopRun,
  stoppingRunIds,
  showScheduleModal,
  selectedCampaign,
  closeScheduleModal,
  scheduleForm,
  setScheduleForm,
  scheduleFormError = null,
  scheduleOverlapSuggestions = [],
  runEstimate = null,
  scheduleEstimate = null,
  handleSaveSchedule,
  showScheduleDetailModal,
  selectedSchedule,
  closeScheduleDetailModal,
  getWeeklyDayLabel,
  getWeeklyDayFromCron,
  getScheduleTypeLabel,
  getScheduleStatusClassName,
  getScheduleStatusLabel,
  scheduleRuns,
  handleToggleSchedule,
  isReadonlyOnceSchedule,
  campaignSchedulesModalCampaign = null,
  closeCampaignSchedulesSummaryModal,
  allSchedules = [],
  canEditSchedules = true,
}) => {
  const { t } = useI18n();
  return (
    <>
    {showRunConfirmModal && (
      <FullScreenOverlay isOpen={showRunConfirmModal}>
        <div className="bg-white dark:bg-dk-surface rounded-xl shadow-xl w-full max-w-md mx-4 max-h-[90vh] flex flex-col border border-transparent dark:border-dk-border text-gray-900 dark:text-dk-text">
          <div className="flex items-center justify-between p-6 border-b border-gray-200 dark:border-dk-border">
            <h3 className="text-lg font-semibold text-gray-900 dark:text-dk-text">{t('campaignRunModals.confirmRunCampaign')}</h3>
            <button onClick={closeRunConfirmModal} className="p-1 hover:bg-gray-100 dark:hover:bg-dk-raised text-gray-500 dark:text-dk-text2 rounded-lg">
              <HiOutlineX className="w-5 h-5" />
            </button>
          </div>
          <div className="p-6 space-y-4 min-h-0 flex-1 overflow-y-auto">
            <p className="text-sm text-gray-600 dark:text-dk-text">
              {t('campaignRunModals.aboutToRunCampaign')} <span className="font-semibold text-gray-900 dark:text-dk-text">{runConfirmCampaign?.campaignName}</span>.
            </p>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-dk-text mb-1">{t('campaignRunModals.runName')}</label>
              <input
                type="text"
                value={runNameInput}
                onChange={(e) => setRunNameInput(e.target.value)}
                className="input dark:bg-dk-raised dark:border-dk-border dark:text-dk-text"
                placeholder={t('campaignRunModals.runNamePlaceholder')}
                disabled={isRunResumeLocked}
              />
            </div>
            {shouldShowRunContinuousOptions && (
              <div className="rounded-lg border border-gray-200 dark:border-dk-border bg-transparent dark:bg-dk-raised/30 p-3 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <label htmlFor="run-continuous-mode" className="text-sm font-medium text-gray-700 dark:text-dk-text">
                    {t('campaignRunModals.continuousMode')}
                  </label>
                  <input
                    id="run-continuous-mode"
                    type="checkbox"
                    checked={Boolean(runContinuousMode)}
                    onChange={(e) => setRunContinuousMode(e.target.checked)}
                    className="w-4 h-4 text-primary-600 rounded dark:border-dk-border-strong dark:bg-dk-raised focus:ring-primary-500"
                  />
                </div>
                {runContinuousMode && (
                  <div className="space-y-3">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 dark:text-dk-text mb-1">
                        {t('campaignRunModals.scanIntervalMinutes')}
                      </label>
                      <input
                        type="number"
                        min={1}
                        step={1}
                        value={runPollIntervalMinutes}
                        onChange={(e) => setRunPollIntervalMinutes(e.target.value)}
                        className="input dark:bg-dk-raised dark:border-dk-border dark:text-dk-text"
                        disabled={isRunResumeLocked}
                      />
                      <p className="text-xs text-gray-500 dark:text-dk-text2 mt-1">
                        {t('campaignRunModals.scanIntervalHint')}
                      </p>
                      {isRunResumeLocked && (
                        <p className="text-xs text-amber-600 dark:text-amber-400 mt-1">
                          {t('campaignRunModals.resumeLockedHint')}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <label htmlFor="run-resume-mode" className="text-sm font-medium text-gray-700 dark:text-dk-text">
                        {t('campaignRunModals.resumeContinuous')}
                      </label>
                      <input
                        id="run-resume-mode"
                        type="checkbox"
                        checked={Boolean(runResumeMode)}
                        onChange={(e) => setRunResumeMode(e.target.checked)}
                        className="w-4 h-4 text-primary-600 rounded dark:border-dk-border-strong dark:bg-dk-raised focus:ring-primary-500"
                      />
                    </div>
                    {runResumeMode && (
                      <div>
                        <label className="block text-sm font-medium text-gray-700 dark:text-dk-text mb-1">
                          {t('campaignRunModals.selectContinuousRun')}
                        </label>
                        <select
                          value={runResumeFromId}
                          onChange={(e) => setRunResumeFromId(e.target.value)}
                          className="input dark:bg-dk-raised dark:border-dk-border dark:text-dk-text"
                          disabled={isLoadingContinuousResumeOptions}
                        >
                          <option value="">
                            {isLoadingContinuousResumeOptions
                              ? t('campaignRunModals.loadingContinuousRuns')
                              : t('campaignRunModals.selectContinuous')}
                          </option>
                          {(Array.isArray(continuousResumeRunOptions) ? continuousResumeRunOptions : []).map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.label}
                            </option>
                          ))}
                        </select>
                        {!isLoadingContinuousResumeOptions && (!continuousResumeRunOptions || continuousResumeRunOptions.length === 0) && (
                          <p className="text-xs text-amber-600 dark:text-amber-400 mt-1">
                            {t('campaignRunModals.noContinuousRuns')}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
            {runEstimate && <CampaignEstimatePanel status={runEstimate.status} estimate={runEstimate.estimate} t={t} />}
          </div>
          <div className="flex justify-end gap-3 p-6 border-t border-gray-200 dark:border-dk-border bg-gray-50 dark:bg-dk-bg rounded-b-xl">
            <button onClick={closeRunConfirmModal} className="btn btn-secondary dark:bg-dk-raised dark:border-dk-border dark:text-dk-text dark:hover:bg-dk-strong" disabled={isSubmittingRun}>
              {t('campaignRunModals.cancel')}
            </button>
            <button onClick={handleRunNow} className="btn btn-primary" disabled={isSubmittingRun}>
              {isSubmittingRun ? t('campaignRunModals.running') : t('campaignRunModals.confirmingRun')}
            </button>
          </div>
        </div>
      </FullScreenOverlay>
    )}

    {stopRunConfirmTarget && (
      <FullScreenOverlay isOpen={Boolean(stopRunConfirmTarget)}>
        <div className="bg-white dark:bg-dk-surface rounded-xl shadow-xl w-full max-w-md mx-4 border border-transparent dark:border-dk-border text-gray-900 dark:text-dk-text">
          <div className="flex items-center justify-between p-6 border-b border-gray-200 dark:border-dk-border">
            <h3 className="text-lg font-semibold text-gray-900 dark:text-dk-text">{t('campaignRunModals.confirmStopRun')}</h3>
            <button onClick={closeStopRunConfirmModal} className="p-1 hover:bg-gray-100 dark:hover:bg-dk-raised text-gray-500 dark:text-dk-text2 rounded-lg">
              <HiOutlineX className="w-5 h-5" />
            </button>
          </div>
          <div className="p-6 space-y-4">
            <div className="flex items-start gap-3 rounded-lg border border-red-100 dark:border-red-900/40 bg-red-50 dark:bg-red-950/30 p-3">
              <HiOutlineExclamation className="w-5 h-5 text-red-600 dark:text-red-400 mt-0.5 shrink-0" />
              <div className="text-sm text-red-700 dark:text-red-300">
                <p className="font-medium">{t('campaignRunModals.aboutToStopRun')}</p>
                <p className="mt-1">
                  {t('campaignRunModals.stopRunHint')}
                </p>
              </div>
            </div>
            <div className="text-sm text-gray-600 dark:text-dk-text space-y-1">
              <p>
                <span className="font-medium text-gray-900 dark:text-dk-text">{t('campaignRunModals.runName2')}</span>{' '}
                {String(stopRunConfirmTarget?.runName || '').trim() || `#${stopRunConfirmTarget?.id}`}
              </p>
              <p>
                <span className="font-medium text-gray-900 dark:text-dk-text">{t('campaignRunModals.runId')}</span> {stopRunConfirmTarget?.id}
              </p>
            </div>
          </div>
          <div className="flex justify-end gap-3 p-6 border-t border-gray-200 dark:border-dk-border bg-gray-50 dark:bg-dk-bg rounded-b-xl">
            <button
              onClick={closeStopRunConfirmModal}
              className="btn btn-secondary dark:bg-dk-raised dark:border-dk-border dark:text-dk-text dark:hover:bg-dk-strong"
              disabled={stoppingRunIds.has(Number(stopRunConfirmTarget?.id))}
            >
              {t('campaignRunModals.cancel')}
            </button>
            <button
              onClick={handleConfirmStopRun}
              className="btn btn-danger"
              disabled={stoppingRunIds.has(Number(stopRunConfirmTarget?.id))}
            >
              {stoppingRunIds.has(Number(stopRunConfirmTarget?.id)) ? t('campaignRunModals.stopping') : t('campaignRunModals.confirmingStop')}
            </button>
          </div>
        </div>
      </FullScreenOverlay>
    )}

    {showScheduleModal && (
      <FullScreenOverlay isOpen={showScheduleModal}>
        <div className="bg-white dark:bg-dk-surface rounded-xl shadow-xl w-full max-w-2xl mx-4 max-h-[90vh] flex flex-col border border-transparent dark:border-dk-border text-gray-900 dark:text-dk-text">
          <div className="flex items-center justify-between p-6 border-b border-gray-200 dark:border-dk-border">
            <h3 className="text-lg font-semibold text-gray-900 dark:text-dk-text">
              {t('campaignRunModals.setupSchedule')} - {selectedCampaign?.campaignName}
            </h3>
            <button onClick={closeScheduleModal} className="p-1 hover:bg-gray-100 dark:hover:bg-dk-raised text-gray-500 dark:text-dk-text2 rounded-lg">
              <HiOutlineX className="w-5 h-5" />
            </button>
          </div>

          <div className="p-6 space-y-4 min-h-0 flex-1 overflow-y-auto">
            {scheduleCreationWillActivateCampaign(selectedCampaign?.status, scheduleForm.enabled) && (
              <div className="rounded-lg bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/40 text-blue-800 dark:text-blue-300 text-sm px-4 py-3">
                {buildScheduleActivateCampaignNotice(selectedCampaign?.status, t)}
              </div>
            )}
            {scheduleFormError && (
              <ScheduleFormErrorBlock message={scheduleFormError} suggestions={scheduleOverlapSuggestions} />
            )}
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-dk-text mb-1">
                {t('campaignRunModals.scheduleName')}
              </label>
              <input
                type="text"
                value={scheduleForm.scheduleName}
                onChange={(e) => setScheduleForm({ ...scheduleForm, scheduleName: e.target.value })}
                className="input dark:bg-dk-raised dark:border-dk-border dark:text-dk-text"
                placeholder={t('campaignRunModals.scheduleNamePlaceholder')}
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-dk-text mb-1">
                {t('campaignRunModals.scheduleType')}
              </label>
              <select
                value={scheduleForm.scheduleType}
                onChange={(e) =>
                  setScheduleForm({
                    ...scheduleForm,
                    scheduleType: e.target.value,
                    weeklyDay: e.target.value === 'weekly' ? (scheduleForm.weeklyDay || '1') : scheduleForm.weeklyDay,
                  })
                }
                className="input dark:bg-dk-raised dark:border-dk-border dark:text-dk-text"
              >
                <option value="once">{t('campaignRunModals.runOnce')}</option>
                <option value="daily">{t('campaignRunModals.daily')}</option>
                <option value="weekly">{t('campaignRunModals.weekly')}</option>
                <option value="monthly">{t('campaignRunModals.monthly')}</option>
                <option value="custom">{t('campaignRunModals.customEveryNDays')}</option>
                <option value="after_delay">{t('campaignRunModals.customAfterDelay')}</option>
              </select>
            </div>

            {scheduleForm.scheduleType === 'weekly' && (
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-dk-text mb-1">
                  {t('campaignRunModals.runOnDay')}
                </label>
                <select
                  value={scheduleForm.weeklyDay || '1'}
                  onChange={(e) => setScheduleForm({ ...scheduleForm, weeklyDay: e.target.value })}
                  className="input dark:bg-dk-raised dark:border-dk-border dark:text-dk-text"
                >
                  {weeklyDayOptions.map((day) => (
                    <option key={day.value} value={day.value}>
                      {day.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {scheduleForm.scheduleType === 'once' && (
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-dk-text mb-1">
                  {t('campaignRunModals.runDate')}
                </label>
                <input
                  type="date"
                  value={scheduleForm.scheduleDate}
                  onChange={(e) => setScheduleForm({ ...scheduleForm, scheduleDate: e.target.value })}
                  className="input dark:bg-dk-raised dark:border-dk-border dark:text-dk-text"
                  min={getTodayDateInHanoiForInput()}
                />
              </div>
            )}

            {(scheduleForm.scheduleType === 'custom') && (
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-dk-text mb-1">
                  {t('campaignRunModals.everyNthDay')}
                </label>
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={scheduleForm.customIntervalDays}
                  onChange={(e) => setScheduleForm({ ...scheduleForm, customIntervalDays: e.target.value })}
                  className="input dark:bg-dk-raised dark:border-dk-border dark:text-dk-text"
                  placeholder={t('campaignRunModals.exampleValue')}
                />
              </div>
            )}

            {(scheduleForm.scheduleType === 'after_delay') && (
              <div className="space-y-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-dk-text mb-1">
                    {t('campaignRunModals.runAfterDelay')}
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="number"
                      min={1}
                      step={1}
                      value={scheduleForm.delayValue}
                      onChange={(e) => setScheduleForm({ ...scheduleForm, delayValue: e.target.value })}
                      className="input dark:bg-dk-raised dark:border-dk-border dark:text-dk-text"
                      placeholder={t('campaignRunModals.exampleValue')}
                    />
                    <select
                      value={scheduleForm.delayUnit}
                      onChange={(e) => setScheduleForm({ ...scheduleForm, delayUnit: e.target.value })}
                      className="input dark:bg-dk-raised dark:border-dk-border dark:text-dk-text"
                    >
                      <option value="minutes">{t('campaignRunModals.minutes')}</option>
                      <option value="hours">{t('campaignRunModals.hours')}</option>
                      <option value="days">{t('campaignRunModals.days')}</option>
                    </select>
                  </div>
                </div>
                {scheduleForm.delayPreviewAt ? (
                  <p className="text-xs text-gray-500 dark:text-dk-text2">
                    {t('campaignRunModals.estimatedRunTime')} {formatCampaignDateTime(scheduleForm.delayPreviewAt)}
                  </p>
                ) : (
                  <p className="text-xs text-amber-600 dark:text-amber-400">
                    {t('campaignRunModals.enterValidTime')}
                  </p>
                )}
              </div>
            )}

            {scheduleForm.scheduleType !== 'after_delay' && (
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-dk-text mb-1">
                  {t('campaignRunModals.runTime')}
                </label>
                <input
                  type="time"
                  value={scheduleForm.scheduleTime}
                  onChange={(e) => setScheduleForm({ ...scheduleForm, scheduleTime: e.target.value })}
                  className="input dark:bg-dk-raised dark:border-dk-border dark:text-dk-text"
                />
              </div>
            )}

            <div className="flex items-center">
              <input
                type="checkbox"
                id="enabled"
                checked={scheduleForm.enabled}
                onChange={(e) => setScheduleForm({ ...scheduleForm, enabled: e.target.checked })}
                className="w-4 h-4 text-primary-600 rounded dark:border-dk-border-strong dark:bg-dk-raised focus:ring-primary-500"
              />
              <label htmlFor="enabled" className="ml-2 text-sm text-gray-700 dark:text-dk-text">
                {t('campaignRunModals.enableSchedule')}
              </label>
            </div>
            {scheduleEstimate && <CampaignEstimatePanel status={scheduleEstimate.status} estimate={scheduleEstimate.estimate} t={t} />}
          </div>

          <div className="flex justify-end gap-3 p-6 border-t border-gray-200 dark:border-dk-border bg-gray-50 dark:bg-dk-bg rounded-b-xl">
            <button onClick={closeScheduleModal} className="btn btn-secondary dark:bg-dk-raised dark:border-dk-border dark:text-dk-text dark:hover:bg-dk-strong">
              {t('campaignRunModals.cancel')}
            </button>
            <button onClick={handleSaveSchedule} className="btn btn-primary">
              <HiOutlineCalendar className="w-4 h-4 mr-2" />
              {scheduleCreationWillActivateCampaign(selectedCampaign?.status, scheduleForm.enabled)
                ? t('campaignRunModals.activateAndCreateSchedule')
                : t('campaignRunModals.createSchedule')}
            </button>
          </div>
        </div>
      </FullScreenOverlay>
    )}

    {showScheduleDetailModal && selectedSchedule && (
      <FullScreenOverlay isOpen={showScheduleDetailModal}>
        <div className="bg-white dark:bg-dk-surface rounded-xl shadow-xl w-full max-w-4xl mx-4 max-h-[90vh] overflow-y-auto border border-transparent dark:border-dk-border text-gray-900 dark:text-dk-text">
          <div className="flex items-center justify-between p-6 border-b border-gray-200 dark:border-dk-border sticky top-0 bg-white dark:bg-dk-surface z-10">
            <h3 className="text-lg font-semibold text-gray-900 dark:text-dk-text">
              {t('campaignRunModals.scheduleDetails')} - {selectedSchedule.scheduleName}
            </h3>
            <button onClick={closeScheduleDetailModal} className="p-1 hover:bg-gray-100 dark:hover:bg-dk-raised text-gray-500 dark:text-dk-text2 rounded-lg">
              <HiOutlineX className="w-5 h-5" />
            </button>
          </div>

          <div className="p-6 space-y-6">
            <div className="bg-gray-50 dark:bg-dk-raised/40 rounded-lg p-4 space-y-2 border border-gray-200 dark:border-dk-border">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-sm text-gray-500 dark:text-dk-text2">{t('campaignRunModals.campaign')}</p>
                  <p className="font-medium text-gray-900 dark:text-dk-text">{selectedSchedule.campaignName}</p>
                </div>
                <div>
                  <p className="text-sm text-gray-500 dark:text-dk-text2">{t('campaignRunModals.scheduleType2')}</p>
                  <p className="font-medium text-gray-900 dark:text-dk-text">
                    {selectedSchedule.scheduleType === 'weekly'
                      ? `${t('campaignRunModals.weekly')} (${getWeeklyDayLabel(getWeeklyDayFromCron(selectedSchedule.cronExpression))})`
                      : getScheduleTypeLabel(selectedSchedule.scheduleType, t)}
                  </p>
                </div>
                <div>
                  <p className="text-sm text-gray-500 dark:text-dk-text2">{t('campaignRunModals.runHour')}</p>
                  <p className="font-medium text-gray-900 dark:text-dk-text">
                    {scheduleClockUiLabel(selectedSchedule.cronExpression, t)}
                  </p>
                </div>
                <div>
                  <p className="text-sm text-gray-500 dark:text-dk-text2">{t('campaignRunModals.cronExpression')}</p>
                  <code className="text-xs bg-white dark:bg-dk-surface px-2 py-1 rounded border border-gray-200 dark:border-dk-border text-gray-800 dark:text-dk-text">{selectedSchedule.cronExpression}</code>
                </div>
                <div>
                  <p className="text-sm text-gray-500 dark:text-dk-text2">{t('campaignRunModals.status')}</p>
                  <span className={`badge ${getScheduleStatusClassName(selectedSchedule)}`}>
                    {getScheduleStatusLabel(selectedSchedule, t)}
                  </span>
                </div>
                <div>
                  <p className="text-sm text-gray-500 dark:text-dk-text2">{t('campaignRunModals.runCount')}</p>
                  <p className="font-medium text-gray-900 dark:text-dk-text">{selectedSchedule.runCount || 0} {t('campaignRunModals.times')}</p>
                </div>
                <div>
                  <p className="text-sm text-gray-500 dark:text-dk-text2">{t('campaignRunModals.lastRun')}</p>
                  <p className="font-medium text-gray-900 dark:text-dk-text">
                    {selectedSchedule.lastRunAt
                      ? formatCampaignDateTime(selectedSchedule.lastRunAt)
                      : t('campaignRunModals.neverRun')}
                  </p>
                </div>
                <div>
                  <p className="text-sm text-gray-500 dark:text-dk-text2">{getScheduleRunTimingFieldLabelVi(selectedSchedule)}</p>
                  <p className="font-medium text-gray-900 dark:text-dk-text">
                    {getScheduleNextRunUiLabel(selectedSchedule, t)}
                  </p>
                </div>
              </div>
            </div>

            <div>
              <h4 className="text-base font-semibold text-gray-900 dark:text-dk-text mb-3">{t('campaignRunModals.runHistory')}</h4>

              {scheduleRuns.length === 0 ? (
                <div className="text-center py-8 text-gray-500 dark:text-dk-text2">
                  {t('campaignRunModals.noRunHistory')}
                </div>
              ) : (
                <div className="overflow-x-auto border border-gray-200 dark:border-dk-border rounded-lg">
                  <table className="w-full">
                    <thead className="bg-gray-50 dark:bg-dk-raised/60 border-b border-gray-200 dark:border-dk-border">
                      <tr>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 dark:text-dk-text2 uppercase">{t('campaignRunModals.startTime')}</th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 dark:text-dk-text2 uppercase">{t('campaignRunModals.status')}</th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 dark:text-dk-text2 uppercase">{t('campaignRunModals.recipient')}</th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 dark:text-dk-text2 uppercase">{t('campaignRunModals.success')}</th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-amber-600 uppercase">Bỏ qua</th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 dark:text-dk-text2 uppercase">{t('campaignRunModals.failed')}</th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 dark:text-dk-text2 uppercase">{t('campaignRunModals.completed')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-200 dark:divide-dk-border">
                      {scheduleRuns.map((run) => (
                        <tr key={run.id} className="hover:bg-gray-50 dark:hover:bg-dk-raised/40">
                          <td className="px-4 py-3 text-sm text-gray-900 dark:text-dk-text">
                            {formatCampaignDateTime(run.startedAt)}
                          </td>
                          <td className="px-4 py-3">
                            <span className={`badge ${
                              run.status === 'completed' ? 'badge-success' :
                              run.status === 'running' ? 'badge-warning' :
                              run.status === 'failed' ? 'badge-error' :
                              'badge-gray'
                            }`}>
                              {run.status === 'completed' ? t('campaignRunModals.completed') :
                               run.status === 'running' ? t('campaignRunModals.inProgress') :
                                run.status === 'failed' ? t('campaignRunModals.failed') :
                               run.status}
                            </span>
                            {run.status === 'failed' && run.errorMessage && (() => {
                              const friendly = formatDeliveryFailureReason(run.errorMessage, run.errorMessage);
                              return (
                                <p
                                  title={run.errorMessage}
                                  className="mt-1 text-xs text-red-600 dark:text-red-400 max-w-[16rem] break-words"
                                >
                                  {friendly.label}
                                </p>
                              );
                            })()}
                            {run.status === 'running' && (run.runMetadata?.zaloDeferredReason || run.runMetadata?.quotaDeferredUntil || run.runMetadata?.zaloOutboundResumeEffectiveAt || run.runMetadata?.zaloOutboundDeferredUntil) && (
                              <p className="mt-1 text-xs text-amber-600 dark:text-amber-400 max-w-[16rem] break-words">
                                {`Tạm chờ: ${run.runMetadata?.zaloDeferredReason || 'đến giờ/hạn mức gửi tiếp'}${(run.runMetadata?.zaloOutboundResumeEffectiveAt || run.runMetadata?.zaloOutboundDeferredUntil || run.runMetadata?.quotaDeferredUntil) ? ` (dự kiến ${formatCampaignDateTime(run.runMetadata?.zaloOutboundResumeEffectiveAt || run.runMetadata?.zaloOutboundDeferredUntil || run.runMetadata?.quotaDeferredUntil)})` : ''}`}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3 text-sm text-gray-900 dark:text-dk-text">
                            {run.status === 'running' && !run.totalRecipients ? '—' : (run.totalRecipients || 0)}
                          </td>
                          <td className="px-4 py-3 text-sm text-green-600 dark:text-green-400">
                            {run.sendStats ? (run.sendStats.sent || 0) : (run.successfulSends || 0)}
                          </td>
                          <td className="px-4 py-3 text-sm text-amber-600 dark:text-amber-400">
                            {run.skippedSends || 0}
                          </td>
                          <td className="px-4 py-3 text-sm text-red-600 dark:text-red-400">
                            {run.sendStats ? (run.sendStats.failed || 0) : (run.failedSends || 0)}
                          </td>
                          <td className="px-4 py-3 text-sm text-gray-500 dark:text-dk-text2">
                            {formatCampaignDateTime(run.completedAt)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          <div className="flex justify-end gap-3 p-6 border-t border-gray-200 dark:border-dk-border bg-gray-50 dark:bg-dk-bg">
            <button
              onClick={() => handleToggleSchedule(selectedSchedule.id, selectedSchedule.enabled)}
              className={`btn ${
                isReadonlyOnceSchedule(selectedSchedule)
                  ? 'btn-secondary opacity-60 cursor-not-allowed dark:bg-dk-raised dark:border-dk-border dark:text-dk-text'
                  : selectedSchedule.enabled
                    ? 'btn-secondary dark:bg-dk-raised dark:border-dk-border dark:text-dk-text dark:hover:bg-dk-strong'
                    : 'btn-primary'
              }`}
              disabled={isReadonlyOnceSchedule(selectedSchedule)}
            >
              {isReadonlyOnceSchedule(selectedSchedule)
                ? getScheduleStatusLabel(selectedSchedule, t)
                : selectedSchedule.enabled
                  ? t('campaignRunModals.disableSchedule')
                  : t('campaignRunModals.enableSchedule2')}
            </button>
            <button onClick={closeScheduleDetailModal} className="btn btn-secondary dark:bg-dk-raised dark:border-dk-border dark:text-dk-text dark:hover:bg-dk-strong">
              {t('campaignRunModals.close')}
            </button>
          </div>
        </div>
      </FullScreenOverlay>
    )}

    {campaignSchedulesModalCampaign && (
      <FullScreenOverlay isOpen={Boolean(campaignSchedulesModalCampaign)}>
        <div className="bg-white dark:bg-dk-surface rounded-xl shadow-xl w-full max-w-lg mx-4 max-h-[85vh] overflow-y-auto border border-transparent dark:border-dk-border text-gray-900 dark:text-dk-text">
          <div className="flex items-center justify-between p-6 border-b border-gray-200 dark:border-dk-border sticky top-0 bg-white dark:bg-dk-surface z-10">
            <div>
              <h3 className="text-lg font-semibold text-gray-900 dark:text-dk-text">{t('campaignRunModals.configuredSchedules')}</h3>
              <p className="text-sm text-gray-600 dark:text-dk-text2 mt-0.5">
                {campaignSchedulesModalCampaign.campaignName}
                {campaignSchedulesModalCampaign.id != null && (
                  <span className="text-gray-400 dark:text-dk-muted"> · ID {String(campaignSchedulesModalCampaign.id)}</span>
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={closeCampaignSchedulesSummaryModal}
              className="p-1 hover:bg-gray-100 dark:hover:bg-dk-raised text-gray-500 dark:text-dk-text2 rounded-lg"
              aria-label={t('campaignRunModals.closeAria')}
            >
              <HiOutlineX className="w-5 h-5" />
            </button>
          </div>

          <div className="p-6 space-y-4">
            {(() => {
              const list = filterSchedulesByCampaignId(allSchedules, campaignSchedulesModalCampaign.id);
              if (list.length === 0) {
                return (
                  <p className="text-sm text-gray-500 dark:text-dk-text2 text-center py-6">
                    {t('campaignRunModals.noSchedulesForCampaign')}
                  </p>
                );
              }
              return (
                <ul className="space-y-3">
                  {list.map((sch) => {
                    const pattern = getSchedulePatternSummaryVi(sch, getWeeklyDayFromCron, getWeeklyDayLabel, t);
                    const runTimesRaw = Number(sch?.runCount);
                    const runTimes = Number.isFinite(runTimesRaw) && runTimesRaw >= 0 ? runTimesRaw : 0;
                    const notActiveWarning = getScheduleCampaignNotActiveWarning(sch, t);
                    return (
                      <li
                        key={sch.id}
                        className="rounded-lg border border-gray-200 dark:border-dk-border bg-gray-50 dark:bg-dk-raised/40 p-4 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="font-medium text-gray-900 dark:text-dk-text text-sm">{sch.scheduleName}</p>
                          <span className={`badge shrink-0 ${getScheduleStatusClassName(sch)}`}>
                            {getScheduleStatusLabel(sch, t)}
                          </span>
                        </div>
                        <p className="text-sm text-gray-600 dark:text-dk-text">{pattern}</p>
                        <p className="text-sm text-gray-800 dark:text-dk-text">
                          <span className="font-medium">{t('campaignRunModals.runs')}</span> {runTimes} {t('campaignRunModals.times')}
                        </p>
                        <p className="text-sm text-gray-800 dark:text-dk-text">
                          <span className="font-medium">{getScheduleRunTimingFieldLabelVi(sch, t)}:</span>{' '}
                          {getScheduleNextRunUiLabel(sch, t)}
                        </p>
                        {notActiveWarning && (
                          <p className="text-xs text-amber-600 dark:text-amber-400 font-medium">{notActiveWarning}</p>
                        )}
                        {canEditSchedules && (
                          <div
                            className="flex items-center gap-2 pt-1"
                            title={isReadonlyOnceSchedule(sch) ? t('campaignRun.scheduleLockedOneTimeTooltip') : undefined}
                          >
                            <button
                              type="button"
                              role="switch"
                              aria-checked={Boolean(sch.enabled)}
                              aria-label={sch.enabled ? t('campaignRun.disableSchedule') : t('campaignRun.enableSchedule2')}
                              disabled={isReadonlyOnceSchedule(sch)}
                              onClick={() => {
                                if (isReadonlyOnceSchedule(sch)) return;
                                handleToggleSchedule(sch.id, sch.enabled);
                              }}
                              className={`relative inline-flex h-6 w-11 flex-shrink-0 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-primary-500 focus:ring-offset-2 ${
                                isReadonlyOnceSchedule(sch) ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
                              } ${sch.enabled ? 'bg-primary-600' : 'bg-gray-200 dark:bg-dk-strong'}`}
                            >
                              <span
                                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                                  sch.enabled ? 'translate-x-6' : 'translate-x-1'
                                }`}
                              />
                            </button>
                            <span
                              className={`text-xs font-medium select-none ${
                                isReadonlyOnceSchedule(sch) ? 'text-gray-400 dark:text-dk-muted' : 'text-gray-700 dark:text-dk-text'
                              }`}
                            >
                              {sch.enabled ? t('campaignRun.switchOn') : t('campaignRun.switchOff')}
                            </span>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              );
            })()}
          </div>

          <div className="flex justify-end gap-3 p-6 border-t border-gray-200 dark:border-dk-border bg-gray-50 dark:bg-dk-bg rounded-b-xl">
            <button type="button" onClick={closeCampaignSchedulesSummaryModal} className="btn btn-secondary dark:bg-dk-raised dark:border-dk-border dark:text-dk-text dark:hover:bg-dk-strong">
              {t('campaignRunModals.close')}
            </button>
          </div>
        </div>
      </FullScreenOverlay>
    )}
  </>
  );
};

export default CampaignRunModals;
