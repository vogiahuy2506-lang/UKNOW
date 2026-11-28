import { useState } from 'react';
import {
  HiOutlineCode,
  HiOutlineLink,
  HiOutlineClipboardCopy,
  HiOutlineChat,
  HiOutlineX,
  HiOutlineColorSwatch,
  HiOutlineExternalLink,
  HiOutlineCheckCircle,
  HiOutlineDuplicate,
  HiOutlineShoppingBag,
  HiOutlineChevronRight,
} from 'react-icons/hi';
import toast from 'react-hot-toast';
import chatbotApi from '../../features/chatbot/services/chatbotApi.service';
import { ChannelModal } from './ChannelModals';
import ShareChatbotModal from '../../components/marketplace/ShareChatbotModal';
import MarketplaceListingModal from '../../components/marketplace/MarketplaceListingModal';
import { useChannelAvailability } from '../../hooks/queries/useChannelAvailability';
import ChannelUnavailableModal from '../../components/common/ChannelUnavailableModal';
import ChannelLockBadge from '../../components/common/ChannelLockBadge';
import { useAuthStore } from '../../stores/authStore';
import { useI18n } from '../../i18n';

// Tên 3 cách đưa chatbot lên website (04/10/2026, S-04/phần b): dùng chữ thường ngày thay cho thuật ngữ kỹ thuật.
const EMBED_OPTIONS = [
  {
    id: 'script',
    titleKey: 'chatbot.studio.embedScriptTitle',
    tooltipKey: 'chatbot.studio.embedScriptTip',
    icon: HiOutlineChat,
    iconClass: 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400',
  },
  {
    id: 'iframe',
    titleKey: 'chatbot.studio.embedIframeTitle',
    tooltipKey: 'chatbot.studio.embedIframeTip',
    icon: HiOutlineCode,
    iconClass: 'bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400',
  },
  {
    id: 'public_link',
    titleKey: 'chatbot.studio.embedLinkTitle',
    tooltipKey: 'chatbot.studio.embedLinkTip',
    icon: HiOutlineLink,
    iconClass: 'bg-primary-50 dark:bg-primary-950/40 text-primary-600 dark:text-primary-400',
  },
];

// Kênh nhắn tin còn dùng được trong Studio. Facebook Messenger được khôi phục 05/10/2026 (trước đó gỡ 21/09/2026
// vì chưa có FACEBOOK_APP_ID/SECRET nên nút OAuth luôn báo lỗi); Zalo OA vẫn gỡ vì chưa từng có một lần nối nào.
// `countField` đọc số tài khoản đang bật từ API danh sách chatbot.
const CHANNEL_TILES = [
  {
    key: 'zalo_oa',
    title: 'Zalo OA',
    tooltipKey: 'chatbot.studio.tipZaloOa',
    icon: 'OA',
    iconClass: 'bg-blue-600 text-white shadow-sm',
    countField: 'zalo_oa_count',
    availabilityKey: 'zalo_oa',
  },
  {
    key: 'facebook',
    title: 'Facebook',
    tooltipKey: 'chatbot.studio.tipFacebook',
    icon: 'f',
    iconClass: 'bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400',
    countField: 'facebook_count',
  },
  {
    key: 'zalo_personal',
    titleKey: 'chatbot.studio.channelZaloPersonal',
    tooltipKey: 'chatbot.studio.tipZaloPersonal',
    icon: 'Z',
    iconClass: 'bg-orange-50 dark:bg-orange-950/40 text-orange-600 dark:text-orange-400',
    countField: 'zalo_personal_count',
    availabilityKey: 'zalo',
  },
  {
    key: 'whatsapp',
    title: 'WhatsApp',
    tooltipKey: 'chatbot.studio.tipWhatsApp',
    icon: 'W',
    iconClass: 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400',
    countField: 'whatsapp_count',
    availabilityKey: 'whatsapp',
  },
  {
    key: 'telegram_personal',
    title: 'Telegram',
    tooltipKey: 'chatbot.studio.tipTelegram',
    icon: 'T',
    iconClass: 'bg-sky-50 dark:bg-sky-950/40 text-sky-600 dark:text-sky-400',
    countField: 'telegram_count',
    availabilityKey: 'telegram',
  },
];

// `locked` (11/10/2026): kênh chưa có trong gói / gói hết hạn — ô VẪN hiện nhưng mờ + ổ khoá, bấm mở modal gợi ý mua
// (không dùng `disabled` thật vì phải nhận lượt bấm). Khác `disabled` (đã đăng bán, chỉ đọc).
function SquareTile({ onClick, iconBg, children, tooltip, label, sublabel, sublabelOn = false, disabled = false, locked = false, testId }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={tooltip}
      disabled={disabled}
      data-testid={testId}
      aria-disabled={locked ? 'true' : undefined}
      className={`group relative w-full min-h-[78px] bg-white dark:bg-dk-raised rounded-xl border border-slate-200 dark:border-dk-border transition-all flex flex-col items-center justify-center gap-1 px-1.5 py-2 ${
        disabled ? 'opacity-70 cursor-default' : 'hover:border-primary-300 dark:hover:border-primary-500/50 hover:bg-primary-50/30 dark:hover:bg-primary-950/20'
      } ${locked ? 'opacity-60' : ''}`}
    >
      {locked && <ChannelLockBadge className="absolute top-1.5 right-1.5" />}
      <div className={`w-9 h-9 rounded-lg flex items-center justify-center font-bold transition-transform ${disabled ? '' : 'group-hover:scale-110'} ${iconBg}`}>
        {children}
      </div>
      <span className="text-[11px] font-medium text-slate-600 dark:text-dk-text group-hover:text-primary-700 dark:group-hover:text-primary-400 text-center leading-tight px-1 truncate w-full">
        {label}
      </span>
      {sublabel && (
        <span className={`text-[10px] leading-tight text-center truncate w-full px-1 ${sublabelOn ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400 dark:text-dk-muted'}`}>
          {sublabel}
        </span>
      )}
    </button>
  );
}

export default function DeployTab({
  chatbot,
  onOpenWidgetSettings,
  onUpdate,
}) {
  const { t } = useI18n();
  // 11/10/2026 (PLAN_KENH_KHONG_AN_KHOA_VA_GOI_Y_MUA) — gói không có Zalo/Telegram/WhatsApp (trần tài khoản 0) hoặc gói hết hạn:
  // ô kênh đó VẪN hiện nhưng mờ + khoá, bấm mở modal gợi ý mua slot / gia hạn (trước đây ẩn hẳn nên khách không biết có kênh).
  // Chỉ khoá vì "không có kênh" / "hết hạn": hết lượt GỬI trong kỳ không chặn việc kết nối tài khoản cho chatbot nên không khoá.
  // KHÔNG dùng `visible`: ô kênh ở đây xưa nay không phụ thuộc cờ hệ thống của chiến dịch (không truyền fetchAdapterChannels).
  const channelAvailability = useChannelAvailability();
  const [lockedChannelModal, setLockedChannelModal] = useState(null);
  const [embedModal, setEmbedModal] = useState(null); // 'script' | 'iframe' | 'public_link' | null
  const [channelModal, setChannelModal] = useState(null); // 'zalo_personal' | 'whatsapp' | 'telegram_personal' | null
  const [shareModal, setShareModal] = useState(false);
  const [marketplaceModal, setMarketplaceModal] = useState(false);

  // Nhân viên chỉ thấy phần mình đủ quyền dùng (S-15): Kênh cần `chatbot_channels_manage`, Marketplace cần
  // `marketplace_manage`, "Gửi bản sao" chỉ chủ tài khoản (route requireSelfContext).
  // Trước đây các ô vẫn hiện rồi báo lỗi chung chung khi bấm.
  const activeContext = useAuthStore((state) => state.activeContext);
  const isEmployee = activeContext?.type === 'employee';
  const hasPermission = (key) => !isEmployee || activeContext?.permissions?.[key] === true;
  const canManageChannels = hasPermission('chatbot_channels_manage');
  const canSendCopy = !isEmployee;
  const canSell = hasPermission('marketplace_manage');
  // Công tắc link theo số thứ tự ghi vào chính chatbot → cùng quyền sửa chatbot (PUT /custom-chatbots/:id/public-numeric-id).
  const canManageBots = hasPermission('chatbots_manage');

  // Sau khi đóng hộp kênh / đăng bán: lấy lại số tài khoản đang bật + trạng thái listing để chữ dưới ô và dòng
  // "Đang chạy: …" ở đầu khung chat đúng ngay, không phải F5. Lỗi thì giữ nguyên số cũ.
  const refreshBot = async () => {
    if (!onUpdate || !chatbot?.id) return;
    try {
      const res = await chatbotApi.listChatbots();
      const fresh = (Array.isArray(res?.data) ? res.data : []).find((b) => String(b.id) === String(chatbot.id));
      if (fresh) onUpdate({ ...chatbot, ...fresh });
    } catch {
      // giữ nguyên
    }
  };

  if (!chatbot) {
    return (
      <div className="flex items-center justify-center h-full text-slate-400 dark:text-dk-muted text-sm">
        {t('chatbot.studio.selectBotForDeployView')}
      </div>
    );
  }

  const listingStatus = chatbot.marketplace_listing_status || null;
  const isTileLocked = (tile) => {
    const reason = tile.availabilityKey ? channelAvailability[tile.availabilityKey]?.reason : null;
    return reason === 'not_in_plan' || reason === 'plan_expired';
  };
  const channelTiles = CHANNEL_TILES;

  return (
    <div className="flex flex-col h-full">
      {/* Header: MỘT tiêu đề (bản cũ lặp chữ "Triển khai" hai lần + một biểu tượng bảng màu không nhãn — S-09) */}
      <div className="px-5 pt-5 pb-3 shrink-0">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-dk-text">{t('chatbot.studio.deployTitle')}</h3>
      </div>

      <div className="flex-1 overflow-y-auto px-5 pb-5 space-y-5">
        {/* Trên website */}
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-dk-muted px-1 mb-2">
            {t('chatbot.studio.deployWebTitle')}
          </p>
          <div className="grid grid-cols-3 gap-2">
            {EMBED_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              return (
                <SquareTile
                  key={opt.id}
                  onClick={() => setEmbedModal(opt.id)}
                  iconBg={opt.iconClass}
                  tooltip={t(opt.tooltipKey)}
                  label={t(opt.titleKey)}
                >
                  <Icon className="w-5 h-5" />
                </SquareTile>
              );
            })}
          </div>
          {/* Đổi màu/vị trí/lời mời: một dòng CÓ CHỮ ngay dưới 3 ô (trước là biểu tượng bảng màu chỉ hiện chữ khi rê chuột) */}
          <button
            type="button"
            onClick={() => onOpenWidgetSettings?.()}
            className="mt-2 w-full inline-flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs font-medium text-primary-700 dark:text-primary-300 bg-primary-50/60 dark:bg-primary-950/30 hover:bg-primary-50 dark:hover:bg-primary-950/50 transition-colors"
          >
            <span className="inline-flex items-center gap-2">
              <HiOutlineColorSwatch className="w-4 h-4 shrink-0" />
              {t('chatbot.studio.deployAppearanceLink')}
            </span>
            <HiOutlineChevronRight className="w-3.5 h-3.5 shrink-0" />
          </button>
        </div>

        {/* Trên ứng dụng nhắn tin */}
        {canManageChannels && channelTiles.length > 0 && (
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-dk-muted px-1 mb-2">
              {t('chatbot.studio.deployMessengerTitle')}
            </p>
            {/* 4 ô kênh (Facebook + Zalo cá nhân + WhatsApp + Telegram) nên xuống 2 cột: 3 cột sẽ đẩy ô
                thứ 4 xuống hàng lẻ. */}
            <div className="grid grid-cols-2 gap-2">
              {channelTiles.map((tile) => {
                const count = Number(chatbot[tile.countField]) || 0;
                const locked = isTileLocked(tile);
                const tileLabel = tile.titleKey ? t(tile.titleKey) : tile.title;
                return (
                  <SquareTile
                    key={tile.key}
                    testId={`deploy-channel-${tile.key}`}
                    locked={locked}
                    onClick={() => (locked ? setLockedChannelModal(tile.availabilityKey) : setChannelModal(tile.key))}
                    iconBg={tile.iconClass}
                    tooltip={locked ? t('channelUnavailable.lockedTip', { channel: tileLabel }) : (tile.tooltipKey ? t(tile.tooltipKey) : (tile.tooltip || tileLabel))}
                    label={tileLabel}
                    sublabel={locked
                      ? t('channelUnavailable.lockedBadge')
                      : (count > 0 ? t('chatbot.studio.tileOn', { count }) : t('chatbot.studio.tileOff'))}
                    sublabelOn={!locked && count > 0}
                  >
                    <span className="text-base">{tile.icon}</span>
                  </SquareTile>
                );
              })}
            </div>
          </div>
        )}

        {/* Sao chép & bán */}
        {(canSendCopy || canSell) && (
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-dk-muted px-1 mb-2">
              {t('chatbot.studio.deployCopySellTitle')}
            </p>
            <div className="grid grid-cols-2 gap-2">
              {canSendCopy && (
                <SquareTile
                  onClick={() => setShareModal(true)}
                  iconBg="bg-orange-50 dark:bg-orange-950/40 text-orange-600 dark:text-orange-400"
                  tooltip={t('chatbot.studio.shareCopyTip')}
                  label={t('chatbot.studio.shareCopyTitle')}
                >
                  <HiOutlineDuplicate className="w-5 h-5" />
                </SquareTile>
              )}
              {canSell && (
                <SquareTile
                  onClick={() => setMarketplaceModal(true)}
                  iconBg="bg-violet-50 dark:bg-violet-950/40 text-violet-600 dark:text-violet-400"
                  tooltip={listingStatus ? t('chatbot.studio.marketplaceListedTip') : t('chatbot.studio.marketplaceSellTip')}
                  label={listingStatus
                    ? t(listingStatus === 'published' ? 'chatbot.studio.marketplaceSoldTitle' : 'chatbot.studio.marketplaceListedTitle')
                    : t('chatbot.studio.marketplaceSellTitle')}
                  disabled={Boolean(listingStatus)}
                >
                  <HiOutlineShoppingBag className="w-5 h-5" />
                </SquareTile>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Embed modal */}
      {embedModal && (
        <EmbedModal
          kind={embedModal}
          chatbot={chatbot}
          canToggleNumericLink={canManageBots}
          onChatbotChange={onUpdate}
          onClose={() => setEmbedModal(null)}
          onOpenWidgetSettings={() => {
            const k = embedModal;
            setEmbedModal(null);
            onOpenWidgetSettings?.(k);
          }}
        />
      )}

      {/* Kênh chưa dùng được: giải thích + gợi ý mua */}
      {lockedChannelModal && (
        <ChannelUnavailableModal
          channel={lockedChannelModal}
          info={channelAvailability[lockedChannelModal]}
          onClose={() => setLockedChannelModal(null)}
        />
      )}

      {/* Channel modal */}
      {channelModal && (
        <ChannelModal
          key={channelModal + ':' + (chatbot?.id || '')}
          open
          channel={channelModal}
          chatbot={chatbot}
          onClose={() => {
            setChannelModal(null);
            refreshBot();
          }}
        />
      )}

      {/* Gửi bản sao */}
      {shareModal && (
        <ShareChatbotModal
          open={shareModal}
          chatbot={chatbot}
          onClose={() => setShareModal(false)}
          onSuccess={() => setShareModal(false)}
        />
      )}

      {/* Đăng bán trên Marketplace */}
      {marketplaceModal && (
        <MarketplaceListingModal
          open={marketplaceModal}
          chatbot={chatbot}
          onClose={() => setMarketplaceModal(false)}
          onSuccess={() => {
            setMarketplaceModal(false);
            refreshBot();
          }}
        />
      )}
    </div>
  );
}

/* ─── Modal riêng cho từng dạng nhúng ───────────────────────────────────── */

// Chiều cao mã nhúng iFrame theo embed_size (Giao diện Widget). Khớp SIZES trong WidgetSettingsModal.
const EMBED_HEIGHTS = { small: 480, medium: 600, large: 760 };

function EmbedModal({ kind, chatbot, onClose, onOpenWidgetSettings, canToggleNumericLink = false, onChatbotChange }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  // Công tắc "link theo số thứ tự" chỉ dành cho chatbot cũ còn cờ allow_public_numeric_id = true (migration 284); chatbot mới
  // không có lựa chọn này. Chốt lúc mở hộp: tắt xong cờ thành false nhưng công tắc vẫn hiện để chủ bật lại nếu lỡ tay.
  const [numericLinkAvailable] = useState(() => chatbot.allow_public_numeric_id === true);
  const [numericLinkBusy, setNumericLinkBusy] = useState(false);
  const numericLinkOn = chatbot.allow_public_numeric_id === true;
  const baseUrl = typeof window !== 'undefined' ? window.location.origin : '';
  const widgetKey = chatbot.widget_key || chatbot.id;
  // Link công khai và iFrame cùng dùng origin hiện tại + widget_key (S-24). Bản cũ: link ghi cứng https://founderai.biz, iFrame
  // dùng id số tuần tự (/chat/<id>, dễ dò). Mọi bot đều có widget_key (bản sao được sinh key từ S-03).
  const publicUrl = `${baseUrl}/chat/${widgetKey}`;

  const scriptCode = `<script>
  window.customChatbotConfig = {
    token: '${widgetKey}',
    baseUrl: '${baseUrl}'
  };
</script>
<script src="${baseUrl}/widget.js" defer></script>`;

  const iframeHeight = EMBED_HEIGHTS[chatbot.embed_size] || EMBED_HEIGHTS.medium;
  const iframeCode = `<iframe
  src="${publicUrl}"
  width="100%"
  height="${iframeHeight}"
  style="border:none;border-radius:12px;"
  title="${chatbot.name}"
></iframe>`;

  const titles = {
    script: t('chatbot.studio.embedScriptModalTitle'),
    iframe: t('chatbot.studio.embedIframeModalTitle'),
    public_link: t('chatbot.studio.embedLinkModalTitle'),
  };
  const descs = {
    script: t('chatbot.studio.embedDescScript'),
    iframe: t('chatbot.studio.embedDescIframe'),
    public_link: t('chatbot.studio.embedDescLink'),
  };

  const codeMap = { script: scriptCode, iframe: iframeCode };
  const code = codeMap[kind];

  // Chờ clipboard thật sự ghi xong: trình duyệt chặn (http, iframe, quyền) thì báo lỗi chứ không nói "Đã copy" (S-23).
  const handleCopy = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      toast.error(t('chatbot.studio.copyFailed'));
      return;
    }
    setCopied(true);
    toast.success(t('chatbot.studio.fbCopied'));
    setTimeout(() => setCopied(false), 2000);
  };

  const handleOpen = () => {
    if (kind === 'public_link') {
      window.open(publicUrl, '_blank', 'noopener');
    }
  };

  const handleToggleNumericLink = async () => {
    if (numericLinkBusy) return;
    const next = !numericLinkOn;
    setNumericLinkBusy(true);
    try {
      const res = await chatbotApi.setPublicNumericId(chatbot.id, next);
      if (!res?.success || !res.data) throw new Error('numeric link toggle failed');
      // Server có thể đổi khoá (chatbot_<số> → khoá ngẫu nhiên): cập nhật chatbot để link/mã nhúng hiện đúng khoá mới ngay.
      onChatbotChange?.({ ...chatbot, ...res.data });
      toast.success(t(next ? 'chatbot.studio.numericLinkOnDone' : 'chatbot.studio.numericLinkOffDone'));
    } catch {
      toast.error(t('chatbot.studio.numericLinkFailed'));
    } finally {
      setNumericLinkBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4">
      <div className="bg-white dark:bg-dk-surface rounded-xl shadow-xl w-full max-w-lg overflow-hidden border border-slate-200 dark:border-dk-border">
        <div className="px-5 py-4 flex items-center justify-between border-b border-slate-100 dark:border-dk-border">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-dk-text truncate">{titles[kind]}</h3>
            <p className="text-xs text-slate-500 dark:text-dk-text2 mt-0.5 truncate">{chatbot.name}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-md flex items-center justify-center text-slate-400 dark:text-dk-muted hover:text-slate-700 dark:hover:text-dk-text hover:bg-slate-100 dark:hover:bg-dk-raised"
          >
            <HiOutlineX className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-5 space-y-4">
          <p className="text-xs text-slate-600 dark:text-dk-text">{descs[kind]}</p>

          {kind === 'public_link' ? (
            <div className="space-y-3">
              <div className="flex items-center gap-2 px-3 py-2.5 bg-slate-50 dark:bg-dk-raised rounded-lg border border-slate-200 dark:border-dk-border">
                <HiOutlineLink className="w-4 h-4 text-slate-400 dark:text-dk-muted shrink-0" />
                <input
                  type="text"
                  readOnly
                  value={publicUrl}
                  className="flex-1 bg-transparent text-sm text-slate-700 dark:text-dk-text outline-none font-mono"
                />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCopy(publicUrl)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-primary-500 hover:bg-primary-600 text-white text-sm font-semibold rounded-lg transition-colors"
                >
                  {copied ? <HiOutlineCheckCircle className="w-4 h-4" /> : <HiOutlineClipboardCopy className="w-4 h-4" />}
                  {copied ? t('chatbot.studio.fbCopied') : t('chatbot.studio.copyUrl')}
                </button>
                <button
                  type="button"
                  onClick={handleOpen}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 border border-slate-200 dark:border-dk-border text-slate-700 dark:text-dk-text hover:bg-slate-50 dark:hover:bg-dk-raised text-sm font-semibold rounded-lg transition-colors"
                >
                  <HiOutlineExternalLink className="w-4 h-4" />
                  {t('chatbot.studio.openLink')}
                </button>
              </div>
            </div>
          ) : (
            <div>
              <label className="text-xs font-medium text-slate-700 dark:text-dk-text block mb-1.5">
                {kind === 'script' ? t('chatbot.studio.scriptCodeLabel') : t('chatbot.studio.iframeCodeLabel')}
              </label>
              <pre className="bg-slate-900 text-slate-100 rounded-lg p-3 text-[11px] font-mono leading-relaxed overflow-x-auto max-h-48">
                {code}
              </pre>
              <button
                type="button"
                onClick={() => handleCopy(code)}
                className="mt-3 w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-primary-500 hover:bg-primary-600 text-white text-sm font-semibold rounded-lg transition-colors"
              >
                {copied ? <HiOutlineCheckCircle className="w-4 h-4" /> : <HiOutlineClipboardCopy className="w-4 h-4" />}
                {copied ? t('chatbot.studio.fbCopied') : t('chatbot.studio.copyCode')}
              </button>
            </div>
          )}

          {/* Link/mã nhúng cũ theo số thứ tự: chỉ chatbot cũ, chỉ người sửa được chatbot */}
          {numericLinkAvailable && canToggleNumericLink && (
            <div className="flex items-start gap-3 px-3 py-2.5 bg-amber-50/60 dark:bg-amber-950/20 rounded-lg border border-amber-200 dark:border-amber-800/60">
              <div className="flex-1 min-w-0">
                <p className="text-xs font-medium text-slate-800 dark:text-dk-text">{t('chatbot.studio.numericLinkLabel')}</p>
                <p className="text-[11px] text-slate-600 dark:text-dk-text2 mt-0.5">{t('chatbot.studio.numericLinkDesc')}</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={numericLinkOn}
                aria-label={t('chatbot.studio.numericLinkLabel')}
                data-testid="numeric-link-switch"
                disabled={numericLinkBusy}
                onClick={handleToggleNumericLink}
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors disabled:opacity-60 ${
                  numericLinkOn ? 'bg-primary-500' : 'bg-slate-300 dark:bg-dk-strong'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    numericLinkOn ? 'translate-x-4' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>
          )}

          {/* Widget custom hint */}
          {(kind === 'script' || kind === 'iframe' || kind === 'public_link') && (
            <div className="flex items-start gap-3 px-3 py-2.5 bg-primary-50/50 dark:bg-primary-950/40 rounded-lg border border-primary-100 dark:border-primary-800">
              <HiOutlineColorSwatch className="w-4 h-4 text-primary-600 dark:text-primary-400 mt-0.5 shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-xs text-slate-700 dark:text-dk-text">
                  {t('chatbot.studio.widgetCustomHint')}
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenWidgetSettings}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white dark:bg-dk-surface border border-primary-200 dark:border-primary-800 text-primary-700 dark:text-primary-300 text-xs font-medium hover:bg-primary-100 dark:hover:bg-primary-950/60 transition-colors shrink-0"
              >
                {t('chatbot.studio.customizeBtn')}
              </button>
            </div>
          )}
        </div>

        <div className="px-5 py-3 bg-slate-50 dark:bg-dk-raised border-t border-slate-100 dark:border-dk-border flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-dk-text hover:bg-slate-200 dark:hover:bg-dk-strong rounded-lg transition-colors"
          >
            {t('chatbot.studio.close')}
          </button>
        </div>
      </div>
    </div>
  );
}
