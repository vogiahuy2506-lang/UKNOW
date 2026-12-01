import { useState, useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  HiOutlineMail,
  HiOutlineChatAlt2,
  HiOutlineUserGroup,
  HiOutlinePlay,
  HiOutlineRefresh,
  HiOutlineCheckCircle,
  HiOutlineArrowsExpand,
} from 'react-icons/hi';
import { FaTelegramPlane, FaWhatsapp } from 'react-icons/fa';
import { FLOWS, getFlowNodeCount } from '../../../features/hero/campaignFlowData';
import { RippleButton } from '../../../components/animate-ui';
import { SPRING_SNAPPY, SPRING_SMOOTH, EASE_OUT_EXPO } from '../../../lib/motion';

const CHANNEL_TABS = [
  { key: 'email', label: 'Email', icon: HiOutlineMail, accent: 'text-orange-600 dark:text-orange-400' },
  { key: 'zalo', label: 'Zalo cá nhân', icon: HiOutlineChatAlt2, accent: 'text-emerald-600 dark:text-emerald-400' },
  { key: 'zalo_group', label: 'Zalo nhóm', icon: HiOutlineUserGroup, accent: 'text-violet-600 dark:text-violet-400' },
  { key: 'telegram', label: 'Telegram', icon: FaTelegramPlane, accent: 'text-sky-600 dark:text-sky-400' },
  { key: 'whatsapp', label: 'WhatsApp', icon: FaWhatsapp, accent: 'text-green-600 dark:text-green-400' },
];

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
    port: 'bg-indigo-500',
  },
  amber: {
    topBar: 'bg-amber-500',
    badge: 'bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400',
    activeBorder: 'border-amber-500 ring-4 ring-amber-500/15',
    port: 'bg-amber-500',
  },
  orange: {
    topBar: 'bg-orange-500',
    badge: 'bg-orange-50 dark:bg-orange-950/50 text-orange-600 dark:text-orange-400',
    activeBorder: 'border-orange-500 ring-4 ring-orange-500/15',
    port: 'bg-orange-500',
  },
  blue: {
    topBar: 'bg-sky-500',
    badge: 'bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400',
    activeBorder: 'border-sky-500 ring-4 ring-sky-500/15',
    port: 'bg-sky-500',
  },
  green: {
    topBar: 'bg-emerald-500',
    badge: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400',
    activeBorder: 'border-emerald-500 ring-4 ring-emerald-500/15',
    port: 'bg-emerald-500',
  },
  violet: {
    topBar: 'bg-violet-500',
    badge: 'bg-violet-50 dark:bg-violet-950/50 text-violet-600 dark:text-violet-400',
    activeBorder: 'border-violet-500 ring-4 ring-violet-500/15',
    port: 'bg-violet-500',
  },
};

/**
 * Sơ đồ mô phỏng luồng node chiến dịch trực quan ngay trên HeroPage:
 *  - 5 kênh thật trên 1 hàng tab gọn gàng: Email, Zalo cá nhân, Zalo nhóm, Telegram, WhatsApp
 *  - Grid 5 cột vừa khít khung, không bị cắt trái/phải hay thanh cuộn ngang
 *  - Bấm "Chạy mô phỏng" để xem xung thực thi chạy qua từng node trên canvas chấm bi
 */
export default function CampaignFlowLauncher({ t }) {
  const [activeChannel, setActiveChannel] = useState('email');
  const [simIndex, setSimIndex] = useState(-1);
  const [isRunning, setIsRunning] = useState(false);
  const [selectedNodeIdx, setSelectedNodeIdx] = useState(2);
  const timerRef = useRef(null);

  const flow = FLOWS[activeChannel] || FLOWS.email;
  const nodes = flow.nodes;
  const isFinished = simIndex >= nodes.length;
  const inspectedNode = nodes[selectedNodeIdx] || nodes[0];

  const stopTimer = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => () => stopTimer(), []);

  const handleSelectChannel = (key) => {
    stopTimer();
    setIsRunning(false);
    setSimIndex(-1);
    setActiveChannel(key);
    setSelectedNodeIdx(2);
  };

  const runSimulation = () => {
    stopTimer();
    setIsRunning(true);
    setSimIndex(0);
    setSelectedNodeIdx(0);
    let step = 0;
    timerRef.current = setInterval(() => {
      step += 1;
      setSimIndex(step);
      if (step < nodes.length) {
        setSelectedNodeIdx(step);
      }
      if (step >= nodes.length) {
        stopTimer();
        setIsRunning(false);
      }
    }, 900);
  };

  const openModal = () => {
    window.dispatchEvent(new CustomEvent('open-campaign-flow', { detail: { flowKey: activeChannel } }));
  };

  return (
    <div>
      {/* Header */}
      <div className="text-center mb-8">
        <span className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-orange-100 dark:bg-orange-950/40 text-orange-700 dark:text-orange-300 rounded-full text-xs font-bold uppercase tracking-wider mb-4">
          <span className="w-1.5 h-1.5 rounded-full bg-orange-500 animate-pulse" />
          {t('heroPage.campaignDemoBadge') || 'Mô phỏng'}
        </span>
        <h2 className="text-2xl sm:text-3xl md:text-4xl font-bold tracking-tight text-slate-900 dark:text-dk-text mb-3">
          {t('heroPage.campaignDemoTitle') || 'Chiến dịch chạy như thế nào?'}
        </h2>
        <p className="text-slate-600 dark:text-dk-text2 max-w-2xl mx-auto text-sm sm:text-base">
          {t('heroPage.campaignDemoSubtitle') || 'Xem chi tiết các bước (node) mà mỗi chiến dịch sẽ chạy trong hệ thống FounderAI.'}
        </p>
      </div>

      {/* Interactive Workflow Studio Frame */}
      <div className="rounded-3xl border border-slate-200/90 dark:border-dk-border bg-white dark:bg-dk-surface shadow-xl overflow-hidden">
        {/* Top Toolbar: 1 hàng tab gọn + nút chạy mô phỏng */}
        <div className="px-4 sm:px-5 py-3 border-b border-slate-200/80 dark:border-dk-border bg-slate-50/80 dark:bg-dk-raised/60 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-1 overflow-x-auto pb-1 lg:pb-0">
            {CHANNEL_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeChannel === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => handleSelectChannel(tab.key)}
                  className={`relative inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs sm:text-[13px] font-medium whitespace-nowrap transition-colors ${
                    active
                      ? 'text-slate-900 dark:text-dk-text font-semibold'
                      : 'text-slate-600 dark:text-dk-text2 hover:text-slate-900 dark:hover:text-dk-text'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="flow-channel-pill"
                      transition={SPRING_SNAPPY}
                      className="absolute inset-0 rounded-xl bg-white dark:bg-dk-surface border border-slate-200/80 dark:border-dk-border shadow-xs"
                    />
                  )}
                  <span className="relative z-10 inline-flex items-center gap-1.5">
                    <Icon className={`w-4 h-4 shrink-0 ${active ? tab.accent : ''}`} />
                    <span>{tab.label}</span>
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between lg:justify-end gap-2.5 shrink-0">
            <span className="text-xs font-mono px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-dk-raised text-slate-600 dark:text-dk-text2">
              {getFlowNodeCount(activeChannel)} node
            </span>
            <RippleButton
              onClick={runSimulation}
              className="px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl shadow-sm shadow-orange-500/20 whitespace-nowrap"
            >
              {isFinished ? (
                <>
                  <HiOutlineRefresh className="w-4 h-4" />
                  <span>Chạy lại</span>
                </>
              ) : (
                <>
                  <HiOutlinePlay className="w-4 h-4" />
                  <span>{isRunning ? 'Đang chạy...' : 'Chạy mô phỏng'}</span>
                </>
              )}
            </RippleButton>
            <button
              type="button"
              onClick={openModal}
              title="Mở rộng sơ đồ"
              aria-label="Mở rộng sơ đồ"
              className="p-2 rounded-xl border border-slate-200 dark:border-dk-border bg-white dark:bg-dk-surface text-slate-600 dark:text-dk-text2 hover:text-slate-900 dark:hover:text-dk-text hover:bg-slate-50 dark:hover:bg-dk-raised transition-colors"
            >
              <HiOutlineArrowsExpand className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Dotted Node-Graph Canvas — 5-col responsive grid, NO horizontal clipping */}
        <div
          className="relative px-4 sm:px-6 py-8 bg-slate-50/50 dark:bg-dk-inset"
          style={{
            backgroundImage: 'radial-gradient(rgba(148, 163, 184, 0.35) 1px, transparent 1px)',
            backgroundSize: '20px 20px',
          }}
        >
          {/* Horizontal backbone wire connecting all 5 nodes on desktop */}
          <div
            aria-hidden="true"
            className="hidden lg:block absolute left-14 right-14 top-1/2 -translate-y-1/2 h-0.5 bg-slate-200 dark:bg-dk-border-strong z-0"
          >
            <motion.div
              className="h-full bg-gradient-to-r from-orange-500 to-emerald-500 rounded-full"
              initial={{ width: '0%' }}
              animate={{
                width:
                  simIndex < 0
                    ? '0%'
                    : isFinished
                    ? '100%'
                    : `${Math.min(100, (simIndex / Math.max(1, nodes.length - 1)) * 100)}%`,
              }}
              transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            />
          </div>

          <div className="relative z-10 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3.5 items-stretch">
            {nodes.map((node, i) => {
              const Icon = node.icon;
              const style = NODE_STYLE[node.color] || NODE_STYLE.indigo;
              const isNodeActive = simIndex === i;
              const isNodeCompleted = simIndex > i || isFinished;
              const isSelected = selectedNodeIdx === i;

              return (
                <motion.button
                  key={`${activeChannel}-${node.id}`}
                  type="button"
                  whileHover={{ y: -2 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => setSelectedNodeIdx(i)}
                  className={`relative text-left rounded-2xl border bg-white dark:bg-dk-surface overflow-hidden shadow-sm transition-all flex flex-col justify-between ${
                    isNodeActive
                      ? style.activeBorder
                      : isNodeCompleted
                      ? 'border-emerald-300 dark:border-emerald-700'
                      : isSelected
                      ? 'border-orange-400 dark:border-orange-500 ring-2 ring-orange-500/15'
                      : 'border-slate-200/90 dark:border-dk-border hover:border-slate-300 dark:hover:border-dk-border-strong'
                  }`}
                >
                  {/* Colored top accent bar like real flow nodes */}
                  <div className={`h-1 w-full ${isNodeCompleted ? 'bg-emerald-500' : style.topBar}`} />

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

                      <div className="text-[13px] font-bold text-slate-900 dark:text-dk-text leading-snug mb-1">
                        {node.label}
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-dk-muted leading-relaxed line-clamp-2">
                        {node.desc}
                      </p>
                    </div>

                    <div className="mt-3 pt-2 border-t border-slate-100 dark:border-dk-border flex items-center justify-between text-[10px]">
                      <span className="font-mono text-slate-400 dark:text-dk-muted">
                        #{String(i + 1).padStart(2, '0')}
                      </span>
                      {isNodeActive ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-orange-600 dark:text-orange-400">
                          <span className="w-1.5 h-1.5 rounded-full bg-orange-500 animate-ping" />
                          Đang chạy
                        </span>
                      ) : isNodeCompleted ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                          <HiOutlineCheckCircle className="w-3.5 h-3.5" />
                          Xong
                        </span>
                      ) : (
                        <span className="text-slate-400 dark:text-dk-muted">Sẵn sàng</span>
                      )}
                    </div>
                  </div>
                </motion.button>
              );
            })}
          </div>
        </div>

        {/* Bottom Inspector + Live Simulation Result */}
        <div className="px-4 sm:px-6 py-4 border-t border-slate-200/80 dark:border-dk-border bg-white dark:bg-dk-surface">
          <AnimatePresence mode="wait">
            {isFinished ? (
              <motion.div
                key="results"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={SPRING_SMOOTH}
                className="flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="flex items-center gap-2.5">
                  <HiOutlineCheckCircle className="w-5 h-5 text-emerald-500 shrink-0" />
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-slate-900 dark:text-dk-text">{flow.title}</span>
                      <span className="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 text-[10px] font-semibold">
                        {t('heroPage.campaignFlow.sampleData') || 'Số liệu minh hoạ'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-dk-muted">{t('heroPage.campaignFlow.sampleDataNote')}</p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  {flow.stats.map((stat) => (
                    <div
                      key={stat.label}
                      className="px-3.5 py-2 rounded-xl border border-slate-200/80 dark:border-dk-border bg-slate-50/70 dark:bg-dk-raised text-center min-w-[84px]"
                    >
                      <div className="text-[10px] text-slate-500 dark:text-dk-muted">{stat.label}</div>
                      <div className="text-sm font-bold text-slate-900 dark:text-dk-text tabular-nums">{stat.value}</div>
                    </div>
                  ))}
                </div>
              </motion.div>
            ) : (
              <motion.div
                key={`node-${inspectedNode?.id}`}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={EASE_OUT_EXPO}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-dk-raised font-mono font-semibold text-slate-700 dark:text-dk-text shrink-0">
                    Node #{String(selectedNodeIdx + 1).padStart(2, '0')}
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-dk-text shrink-0">{inspectedNode?.label}:</span>
                  <span className="text-slate-600 dark:text-dk-text2 truncate">{inspectedNode?.desc}</span>
                </div>
                <span className="text-[11px] text-slate-400 dark:text-dk-muted shrink-0">
                  Bấm vào từng node hoặc nhấn &ldquo;Chạy mô phỏng&rdquo;
                </span>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
