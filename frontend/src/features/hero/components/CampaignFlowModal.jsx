import { useState, useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  HiOutlineMail,
  HiOutlineChatAlt2,
  HiOutlineUserGroup,
  HiOutlineCheckCircle,
  HiOutlineLightningBolt,
  HiOutlineRefresh,
} from 'react-icons/hi';
import { FaTelegramPlane, FaWhatsapp } from 'react-icons/fa';
import { useI18n } from '../../../i18n';
import { FLOWS } from '../campaignFlowData';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '../../../components/animate-ui/primitives/Dialog';
import { SPRING_SNAPPY, SPRING_SMOOTH } from '../../../lib/motion';

/**
 * Modal phóng to sơ đồ mô phỏng flow campaign trong hệ thống FounderAI.
 * Dùng Animate UI Dialog + lưới node-graph 5 cột trực quan (Email, Zalo cá nhân, Zalo nhóm, Telegram, WhatsApp).
 */

const NODE_TYPE_LABELS = {
  trigger: 'TRIGGER',
  data: 'DỮ LIỆU',
  action: 'GỬI TIN',
  end: 'KẾT THÚC',
};

const NODE_STYLE = {
  indigo: {
    topBar: 'bg-indigo-500',
    badge: 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400',
    activeBorder: 'border-indigo-500 ring-4 ring-indigo-500/15',
  },
  amber: {
    topBar: 'bg-amber-500',
    badge: 'bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400',
    activeBorder: 'border-amber-500 ring-4 ring-amber-500/15',
  },
  orange: {
    topBar: 'bg-orange-500',
    badge: 'bg-orange-50 dark:bg-orange-950/50 text-orange-600 dark:text-orange-400',
    activeBorder: 'border-orange-500 ring-4 ring-orange-500/15',
  },
  blue: {
    topBar: 'bg-sky-500',
    badge: 'bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400',
    activeBorder: 'border-sky-500 ring-4 ring-sky-500/15',
  },
  green: {
    topBar: 'bg-emerald-500',
    badge: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400',
    activeBorder: 'border-emerald-500 ring-4 ring-emerald-500/15',
  },
  violet: {
    topBar: 'bg-violet-500',
    badge: 'bg-violet-50 dark:bg-violet-950/50 text-violet-600 dark:text-violet-400',
    activeBorder: 'border-violet-500 ring-4 ring-violet-500/15',
  },
};

const CHANNEL_TABS = [
  { key: 'email', label: 'Email', icon: HiOutlineMail, accent: 'text-orange-600 dark:text-orange-400' },
  { key: 'zalo', label: 'Zalo cá nhân', icon: HiOutlineChatAlt2, accent: 'text-emerald-600 dark:text-emerald-400' },
  { key: 'zalo_group', label: 'Zalo nhóm', icon: HiOutlineUserGroup, accent: 'text-violet-600 dark:text-violet-400' },
  { key: 'telegram', label: 'Telegram', icon: FaTelegramPlane, accent: 'text-sky-600 dark:text-sky-400' },
  { key: 'whatsapp', label: 'WhatsApp', icon: FaWhatsapp, accent: 'text-green-600 dark:text-green-400' },
];

function FlowAnimation({ flowKey }) {
  const { t } = useI18n();
  const flow = FLOWS[flowKey] || FLOWS.email;
  const nodes = flow.nodes;
  const [activeIndex, setActiveIndex] = useState(-1);
  const [runSeed, setRunSeed] = useState(0);
  const timerRef = useRef(null);

  useEffect(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    setActiveIndex(-1);
    let i = 0;
    timerRef.current = setInterval(() => {
      setActiveIndex(i);
      i += 1;
      if (i > nodes.length) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    }, 1500);
    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [flowKey, nodes.length, runSeed]);

  const isFinished = activeIndex >= nodes.length;
  const progressPct = Math.min(100, (Math.max(0, activeIndex) / nodes.length) * 100);

  return (
    <div className="space-y-4">
      {/* Flow Status & Progress Header */}
      <div className="rounded-2xl border border-slate-200/80 dark:border-dk-border bg-slate-50/70 dark:bg-dk-raised/60 p-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className={`w-10 h-10 rounded-xl ${flow.iconBg} flex items-center justify-center shrink-0`}>
              {flowKey === 'email' && <HiOutlineMail className={`w-5 h-5 ${flow.iconColor}`} />}
              {flowKey === 'zalo' && <HiOutlineChatAlt2 className={`w-5 h-5 ${flow.iconColor}`} />}
              {flowKey === 'zalo_group' && <HiOutlineUserGroup className={`w-5 h-5 ${flow.iconColor}`} />}
              {flowKey === 'telegram' && <FaTelegramPlane className={`w-5 h-5 ${flow.iconColor}`} />}
              {flowKey === 'whatsapp' && <FaWhatsapp className={`w-5 h-5 ${flow.iconColor}`} />}
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900 dark:text-dk-text truncate">{flow.title}</h3>
              <p className="text-xs text-slate-600 dark:text-dk-text2 truncate">{flow.subtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="text-right">
              <div className="text-[11px] text-slate-500 dark:text-dk-muted">
                {t('heroPage.campaignFlow.executing') || 'Đang thực thi'}
              </div>
              <div className="text-sm font-bold text-slate-900 dark:text-dk-text tabular-nums">
                {Math.min(nodes.length, Math.max(0, activeIndex))} / {nodes.length} {t('heroPage.campaignFlow.nodes') || 'node'}
              </div>
            </div>
            {isFinished && (
              <button
                type="button"
                onClick={() => setRunSeed((s) => s + 1)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-dk-surface border border-slate-200 dark:border-dk-border text-xs font-semibold text-slate-700 dark:text-dk-text hover:bg-slate-50 dark:hover:bg-dk-raised transition-colors"
              >
                <HiOutlineRefresh className="w-3.5 h-3.5" />
                <span>Chạy lại</span>
              </button>
            )}
          </div>
        </div>

        <div className="mt-3 h-1.5 bg-slate-200/80 dark:bg-dk-strong rounded-full overflow-hidden">
          <motion.div
            className={`h-full ${flow.barClass} rounded-full`}
            initial={{ width: '0%' }}
            animate={{ width: `${progressPct}%` }}
            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
          />
        </div>
      </div>

      {/* Dotted Node-Graph Canvas */}
      <div
        className="relative rounded-2xl border border-slate-200/80 dark:border-dk-border bg-slate-50/50 dark:bg-dk-inset p-4 sm:p-5 overflow-hidden"
        style={{
          backgroundImage: 'radial-gradient(rgba(148, 163, 184, 0.35) 1px, transparent 1px)',
          backgroundSize: '20px 20px',
        }}
      >
        <div
          aria-hidden="true"
          className="hidden lg:block absolute left-14 right-14 top-1/2 -translate-y-1/2 h-0.5 bg-slate-200 dark:bg-dk-border-strong z-0"
        >
          <motion.div
            className="h-full bg-gradient-to-r from-orange-500 to-emerald-500 rounded-full"
            initial={{ width: '0%' }}
            animate={{
              width:
                activeIndex < 0
                  ? '0%'
                  : isFinished
                  ? '100%'
                  : `${Math.min(100, (activeIndex / Math.max(1, nodes.length - 1)) * 100)}%`,
            }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          />
        </div>

        <div className="relative z-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-stretch">
          {nodes.map((node, i) => {
            const Icon = node.icon;
            const style = NODE_STYLE[node.color] || NODE_STYLE.indigo;
            const isActive = i === activeIndex;
            const isCompleted = i < activeIndex || isFinished;

            return (
              <div
                key={node.id}
                className={`relative text-left rounded-2xl border bg-white dark:bg-dk-surface overflow-hidden shadow-sm transition-all flex flex-col justify-between ${
                  isActive
                    ? style.activeBorder
                    : isCompleted
                    ? 'border-emerald-300 dark:border-emerald-700'
                    : 'border-slate-200/90 dark:border-dk-border opacity-75'
                }`}
              >
                <div className={`h-1 w-full ${isCompleted ? 'bg-emerald-500' : style.topBar}`} />

                <div className="p-3.5 flex-1 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between gap-1.5 mb-2.5">
                      <div className={`w-8 h-8 rounded-lg ${style.badge} flex items-center justify-center shrink-0`}>
                        <Icon className="w-4 h-4" />
                      </div>
                      <span className="text-[9px] font-bold tracking-wider uppercase px-1.5 py-0.5 rounded bg-slate-100 dark:bg-dk-raised text-slate-500 dark:text-dk-muted">
                        {NODE_TYPE_LABELS[node.type] || 'NODE'}
                      </span>
                    </div>

                    <h4 className="text-[13px] font-bold text-slate-900 dark:text-dk-text leading-snug mb-1">
                      {node.label}
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-dk-muted leading-relaxed">
                      {node.desc}
                    </p>
                  </div>

                  <div className="mt-3 pt-2 border-t border-slate-100 dark:border-dk-border flex items-center justify-between text-[10px]">
                    <span className="font-mono text-slate-400 dark:text-dk-muted">
                      #{String(i + 1).padStart(2, '0')}
                    </span>
                    {isActive ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-orange-600 dark:text-orange-400">
                        <span className="w-1.5 h-1.5 rounded-full bg-orange-500 animate-ping" />
                        Đang chạy
                      </span>
                    ) : isCompleted ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                        <HiOutlineCheckCircle className="w-3.5 h-3.5" />
                        Xong
                      </span>
                    ) : (
                      <span className="text-slate-400 dark:text-dk-muted">Chờ</span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Stats khi hoàn thành */}
      <AnimatePresence>
        {isFinished && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={SPRING_SMOOTH}
            className={`${flow.bgClass} border ${flow.borderClass} rounded-2xl p-4`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <HiOutlineCheckCircle className={`w-4 h-4 ${flow.iconColor}`} />
                <h4 className={`text-xs sm:text-sm font-bold ${flow.textClass}`}>
                  {t('heroPage.campaignFlow.results') || 'Kết quả chiến dịch'}
                </h4>
              </div>
              <span
                data-testid="campaign-flow-sample-badge"
                className="px-2.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 text-[11px] font-semibold"
              >
                {t('heroPage.campaignFlow.sampleData') || 'Số liệu minh hoạ'}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {flow.stats.map((stat) => (
                <div key={stat.label} className="bg-white/85 dark:bg-dk-surface/85 rounded-xl p-2.5 text-center border border-white/60 dark:border-dk-border">
                  <div className="text-[11px] text-slate-500 dark:text-dk-muted leading-tight">{stat.label}</div>
                  <div className={`text-lg font-bold ${flow.textClass} tabular-nums leading-tight mt-0.5`}>
                    {stat.value}
                  </div>
                  {stat.rate && (
                    <div className="text-[10px] text-slate-400 dark:text-dk-muted mt-0.5">{stat.rate}</div>
                  )}
                </div>
              ))}
            </div>

            <p data-testid="campaign-flow-sample-note" className="mt-2.5 text-[11px] leading-snug text-slate-500 dark:text-dk-muted">
              {t('heroPage.campaignFlow.sampleDataNote')}
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function CampaignFlowModal({ open, flowKey, onClose }) {
  const { t } = useI18n();
  const [activeTab, setActiveTab] = useState('email');

  useEffect(() => {
    if (flowKey && FLOWS[flowKey]) {
      setActiveTab(flowKey);
    }
  }, [flowKey]);

  return (
    <Dialog open={Boolean(open)} onOpenChange={(next) => { if (!next) onClose?.(); }}>
      <DialogContent
        className="w-full max-w-5xl p-0 overflow-hidden rounded-3xl border border-slate-200/90 dark:border-dk-border bg-white dark:bg-dk-surface shadow-2xl"
        closeLabel={t('heroPage.campaignFlow.close') || 'Đóng'}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200/80 dark:border-dk-border flex items-center justify-between pr-12 bg-slate-50/70 dark:bg-dk-raised/50">
          <div>
            <DialogTitle className="text-base sm:text-lg font-bold text-slate-900 dark:text-dk-text">
              {t('heroPage.campaignFlow.title') || 'Mô phỏng chiến dịch'}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500 dark:text-dk-muted mt-0.5">
              {t('heroPage.campaignFlow.subtitle') || 'Các node chạy theo flow thật trong hệ thống'}
            </DialogDescription>
          </div>
        </div>

        {/* 5 Channel Tabs trên 1 hàng gọn */}
        <div className="px-6 py-2.5 border-b border-slate-200/70 dark:border-dk-border bg-white dark:bg-dk-surface overflow-x-auto">
          <div className="flex items-center gap-1.5 min-w-max">
            {CHANNEL_TABS.map((tab) => {
              const TabIcon = tab.icon;
              const isActive = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={`relative px-3.5 py-2 rounded-xl text-xs sm:text-[13px] font-medium whitespace-nowrap transition-colors flex items-center gap-1.5 ${
                    isActive
                      ? 'text-slate-900 dark:text-dk-text font-semibold'
                      : 'text-slate-600 dark:text-dk-text2 hover:text-slate-900 dark:hover:text-dk-text'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="modal-flow-tab-pill"
                      transition={SPRING_SNAPPY}
                      className="absolute inset-0 rounded-xl bg-slate-100 dark:bg-dk-raised border border-slate-200/80 dark:border-dk-border"
                    />
                  )}
                  <span className="relative z-10 inline-flex items-center gap-1.5">
                    <TabIcon className={`w-4 h-4 shrink-0 ${isActive ? tab.accent : ''}`} />
                    <span>{tab.label}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 max-h-[70vh] overflow-y-auto custom-scrollbar">
          <FlowAnimation key={activeTab} flowKey={activeTab} />
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-slate-200/80 dark:border-dk-border bg-slate-50/70 dark:bg-dk-inset/50 flex items-center justify-between gap-4">
          <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-dk-muted">
            <HiOutlineLightningBolt className="w-4 h-4 text-orange-500 shrink-0" />
            <span>{t('heroPage.campaignFlow.footerNote') || 'Mô phỏng minh hoạ, có thể khác cấu hình thật'}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 bg-slate-900 dark:bg-dk-strong hover:bg-slate-800 dark:hover:bg-dk-border-strong text-white text-xs sm:text-sm font-semibold rounded-xl transition-colors"
          >
            {t('heroPage.campaignFlow.close') || 'Đóng'}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
