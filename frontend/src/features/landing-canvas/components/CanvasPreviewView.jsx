import { useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { HiOutlineExternalLink } from 'react-icons/hi';
import { DEVICES } from '../utils/deviceFrameConfig.js';
import { INSPECTOR_BRIDGE_SCRIPT } from '../utils/canvasInspectorBridge.js';
import { useI18n } from '../../../i18n';

/**
 * Khung xem trước tinh gọn (không còn thanh công cụ lặp lại):
 * - Render iframe ở đúng độ phân giải thật (1280×800 Máy tính, 390×844 Điện thoại)
 * - Tự động scale mượt vừa khít chiều rộng khung nhìn — tuyệt đối không đè chữ hay nút
 * - Bấm trực tiếp vào chữ, ảnh hoặc nút trên trang để chỉnh sửa ngay qua postMessage an toàn (không allow-same-origin).
 */
export default function CanvasPreviewView({
  srcDoc,
  viewport,
  zoom = 1,
  publicUrl,
  rawHtml = '',
  onSelectElement,
  onInlineHtmlChange,
}) {
  const tc = useI18n('landingCanvas.canvasPreview');
  const iframeRef = useRef(null);
  const hostRef = useRef(null);
  const [hostWidth, setHostWidth] = useState(0);

  const device = viewport || DEVICES.desktop;
  const deviceWidth = Number(device.width) || 1280;
  const deviceHeight = Number(device.height) || 800;

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return undefined;
    const measure = () => setHostWidth(el.clientWidth || 0);
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(() => measure());
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const autoScale = useMemo(() => {
    if (!hostWidth || hostWidth <= 0) return Math.min(1, zoom || 1);
    const available = Math.max(240, hostWidth - 16);
    const fit = Math.min(1, available / deviceWidth);
    return Math.max(0.25, Math.min(1.25, fit * (zoom || 1)));
  }, [hostWidth, deviceWidth, zoom]);

  const frameWidth = Math.round(deviceWidth * autoScale);
  const frameHeight = Math.round(deviceHeight * autoScale);
  const bridgeActive = Boolean(onSelectElement || onInlineHtmlChange);

  const effectiveSrcDoc = useMemo(() => {
    if (!bridgeActive || !srcDoc) return srcDoc;
    if (/<\/body>/i.test(srcDoc)) {
      return srcDoc.replace(/<\/body>/i, `${INSPECTOR_BRIDGE_SCRIPT}</body>`);
    }
    return `${srcDoc}${INSPECTOR_BRIDGE_SCRIPT}`;
  }, [bridgeActive, srcDoc]);

  useEffect(() => {
    if (!bridgeActive) return undefined;
    const handleMessage = (event) => {
      if (!iframeRef.current || event.source !== iframeRef.current.contentWindow) return;
      const data = event.data;
      if (!data) return;
      if (data.type === 'founderai:el-select' && onSelectElement) {
        onSelectElement(data.element || null);
      } else if (data.type === 'founderai:inline-text-edit' && onInlineHtmlChange) {
        const oldText = String(data.oldText || '').trim();
        const newText = String(data.newText || '').trim();
        if (!oldText || !newText || oldText === newText) return;
        if (rawHtml && rawHtml.includes(oldText)) {
          onInlineHtmlChange(rawHtml.replace(oldText, newText));
          toast.success('Đã cập nhật chữ trực tiếp trên trang!');
        }
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [bridgeActive, rawHtml, onInlineHtmlChange, onSelectElement]);

  return (
    <div ref={hostRef} className="flex flex-col items-center gap-1.5 w-full">
      {/* Thanh siêu nhỏ tinh tế — chỉ hiện thông số gọn + Mở tab mới khi đã có link */}
      <div className="flex items-center justify-between gap-2 w-full px-1 text-[11px] text-[#9B9186] dark:text-dk-muted select-none">
        <span className="tabular-nums">{deviceWidth} × {deviceHeight}</span>
        {publicUrl ? (
          <a
            href={publicUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-semibold text-[#E85A1B] hover:underline"
          >
            <HiOutlineExternalLink className="w-3.5 h-3.5" />
            <span>{tc('openNewTab')}</span>
          </a>
        ) : null}
      </div>

      {/* Khung trang thật với Auto-Scale CSS Transform */}
      <div
        className="relative bg-white rounded-2xl shadow-sm border border-[#E5DDD0] dark:border-dk-border overflow-hidden"
        style={{
          width: `${frameWidth}px`,
          height: `${frameHeight}px`,
        }}
      >
        <iframe
          ref={iframeRef}
          title="Landing preview"
          // KHÔNG allow-same-origin: giữ sandbox nguyên vẹn chống lộ token
          sandbox="allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox"
          srcDoc={effectiveSrcDoc}
          className="border-0 block bg-white"
          style={{
            width: `${deviceWidth}px`,
            height: `${deviceHeight}px`,
            transform: `scale(${autoScale})`,
            transformOrigin: 'top left',
          }}
        />
      </div>
    </div>
  );
}
