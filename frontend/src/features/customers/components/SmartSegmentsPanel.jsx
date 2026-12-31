import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import {
  HiOutlinePaperAirplane,
  HiOutlineSparkles,
  HiOutlineUserGroup,
} from 'react-icons/hi';
import api from '../../../services/api';
import { appPath } from '../../../utils/hostMode';

/**
 * Phân khúc Khách hàng Thông minh tự cập nhật (Smart Segments kiểu Klaviyo).
 */
export default function SmartSegmentsPanel() {
  const [segments, setSegments] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    api
      .get('/customers/smart-segments')
      .then(({ data }) => {
        if (!cancelled && Array.isArray(data?.data)) setSegments(data.data);
      })
      .catch(() => {
        if (!cancelled) toast.error('Không tải được phân khúc thông minh');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) {
    return (
      <div className="rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface p-8 text-center text-sm text-[#8A8177] dark:text-dk-muted">
        Đang phân tích nhóm khách hàng thông minh...
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
      {segments.map((seg) => (
        <div
          key={seg.key}
          className="flex flex-col justify-between rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface p-4 shadow-2xs hover:border-[#F5CBB6] transition-colors space-y-4"
        >
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="rounded-full bg-[#FFF4EE] dark:bg-orange-950/40 border border-[#F5CBB6] dark:border-orange-800/60 px-2.5 py-0.5 text-[11px] font-bold text-[#B84312] dark:text-orange-300">
                {seg.badge}
              </span>
              <span className="inline-flex items-center gap-1 text-sm font-extrabold text-[#2C2825] dark:text-dk-text tabular-nums">
                <HiOutlineUserGroup className="w-4 h-4 text-[#E85A1B]" />
                {seg.count} khách
              </span>
            </div>
            <h3 className="text-sm font-bold text-[#2C2825] dark:text-dk-text">{seg.title}</h3>
            <p className="text-xs text-[#66625B] dark:text-dk-text2 leading-relaxed">{seg.description}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#F3EDE4] dark:border-dk-border">
            <a
              href={appPath('/campaigns/simple')}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] px-3 py-1.5 text-xs font-semibold text-white transition-colors"
            >
              <HiOutlinePaperAirplane className="w-3.5 h-3.5 rotate-45" />
              <span>Gửi chiến dịch</span>
            </a>
            <a
              href={appPath(`/assistant?prompt=${encodeURIComponent(seg.aiPrompt)}`)}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-full border border-[#F5CBB6] dark:border-orange-800/60 bg-[#FFF4EE] dark:bg-orange-950/40 hover:bg-[#FFE6D9] dark:hover:bg-orange-950/70 px-3 py-1.5 text-xs font-semibold text-[#B84312] dark:text-orange-300 transition-colors"
            >
              <HiOutlineSparkles className="w-3.5 h-3.5" />
              <span>AI chăm sóc</span>
            </a>
          </div>
        </div>
      ))}
    </div>
  );
}
