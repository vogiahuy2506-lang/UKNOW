import { useState } from 'react';
import {
  HiOutlineCheckCircle,
  HiOutlineChatAlt2,
  HiOutlineGlobeAlt,
  HiOutlinePaperAirplane,
  HiOutlineShieldCheck,
  HiOutlineSparkles,
} from 'react-icons/hi';

const STAGES = [
  {
    key: 'capture',
    index: '01',
    short: 'Thu khách',
    title: 'Trang đích & Form thu khách tự động',
    desc: 'Mô tả sản phẩm bằng tiếng Việt → có ngay trang bán hàng chuẩn mobile, tự gắn tên miền & SSL.',
    icon: HiOutlineGlobeAlt,
    metricLabel: 'Thời gian dựng trang',
    metricValue: '3 phút',
    feedTitle: 'Khách vừa để lại thông tin',
    rows: [
      { name: 'Nguyễn Minh Anh', sub: '0909 *** 412 · Form Khai giảng T1', badge: 'Đã lưu CRM', time: 'Vừa xong' },
      { name: 'Trần Quang Huy', sub: '0912 *** 884 · Form Nhận ưu đãi 15%', badge: 'Chuyển sang Zalo', time: '2 phút' },
      { name: 'Lê Thảo Vy', sub: '0987 *** 105 · Đặt lịch tư vấn 15:00', badge: 'Đã gửi Email', time: '6 phút' },
    ],
    footerNote: 'Tự động lọc trùng SĐT · Đồng bộ thẳng vào kịch bản chăm sóc',
  },
  {
    key: 'nurture',
    index: '02',
    short: 'Chăm sóc Zalo & Email',
    title: 'Gửi tin đa kênh an toàn, báo lỗi tiếng Việt',
    desc: 'Tự giãn cách chống khoá nick, khách chặn người lạ tự chuyển gửi kết bạn, lỗi Gmail/Zalo báo rõ cách xử lý.',
    icon: HiOutlinePaperAirplane,
    metricLabel: 'Tỷ lệ giao thành công',
    metricValue: '96.4%',
    feedTitle: 'Giám sát lượt gửi hôm nay',
    rows: [
      { name: 'Chiến dịch Zalo cá nhân', sub: '142 / 150 đã gửi · 8 số đã gửi lời mời kết bạn', badge: 'Đang chạy', time: 'Còn ~12p' },
      { name: 'Email chào mừng khách mới', sub: '86 / 86 đã gửi · Tỷ lệ mở 48.2%', badge: 'Hoàn tất', time: 'Hôm nay' },
      { name: '50 nhóm Zalo Tuyển sinh', sub: 'Tự đối soát trạng thái định kỳ 15 phút/lần', badge: 'An toàn', time: 'Tự động' },
    ],
    footerNote: 'Tự mở khoá kết nối treo sau 5 phút · Tự mở chặn số sau 7–30 ngày',
  },
  {
    key: 'close',
    index: '03',
    short: 'AI Inbox chốt đơn',
    title: 'Gom mọi kênh chat & Trợ lý AI trực 24/7',
    desc: 'Zalo, WhatsApp, Telegram, Web Chat về chung một hộp thư. AI tư vấn theo bảng giá shop, nhân viên tiếp quản chỉ 1 chạm.',
    icon: HiOutlineChatAlt2,
    metricLabel: 'Phản hồi trung bình',
    metricValue: '1.2 giây',
    feedTitle: 'Hội thoại đang diễn ra',
    rows: [
      { name: 'Phạm Lan · Zalo', sub: '“Gói này có dùng thử miễn phí không shop?” → AI đã tư vấn', badge: 'AI đang trực', time: 'Vừa xong' },
      { name: 'Hoàng Nam · WhatsApp', sub: '“Gửi anh số tài khoản để chuyển khoản luôn nhé”', badge: 'Cần chốt', time: '1 phút' },
      { name: 'Đỗ Mai · Telegram', sub: '“Cảm ơn shop, mình nhận được tài liệu rồi ạ”', badge: 'Đã xong', time: '9 phút' },
    ],
    footerNote: 'Chuyển mượt giữa AI tự trả lời và nhân viên tiếp quản bất cứ lúc nào',
  },
];

export default function EditorialDarkStage() {
  const [activeKey, setActiveKey] = useState('nurture');
  const stage = STAGES.find((s) => s.key === activeKey) || STAGES[0];

  return (
    <div className="relative rounded-[28px] bg-[#0F1115] border border-white/10 overflow-hidden shadow-[0_32px_80px_-24px_rgba(15,17,21,0.45)] text-left">
      {/* Subtle ambient amber light glow at top-right */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-32 right-0 w-[460px] h-[360px] rounded-full bg-[radial-gradient(circle,rgba(232,90,27,0.22)_0%,transparent_68%)]"
      />

      {/* Top Interactive Stage Switcher */}
      <div className="relative z-10 px-5 sm:px-8 pt-5 pb-4 border-b border-white/10 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-2 overflow-x-auto pb-1 md:pb-0">
          {STAGES.map((item) => {
            const active = item.key === activeKey;
            const Icon = item.icon;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveKey(item.key)}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs sm:text-[13px] font-medium whitespace-nowrap transition-all ${
                  active
                    ? 'bg-[#E85A1B] text-white shadow-[0_0_24px_rgba(232,90,27,0.35)]'
                    : 'bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="font-mono text-[11px] opacity-80">{item.index}</span>
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{item.short}</span>
              </button>
            );
          })}
        </div>

        <div className="hidden md:flex items-center gap-2 text-xs font-mono text-slate-400">
          <span className="w-2 h-2 rounded-full bg-emerald-400" />
          <span>Hệ thống đang vận hành tự động</span>
        </div>
      </div>

      {/* Stage Body: Left Narrative + KPI, Right Live Feed Window */}
      <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-6 p-6 sm:p-8 lg:p-10 items-center">
        <div className="lg:col-span-5 space-y-5">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/5 border border-white/10 text-xs font-mono text-orange-300">
            <HiOutlineSparkles className="w-3.5 h-3.5 text-[#E85A1B]" />
            <span>CHẶNG {stage.index} / 03</span>
          </div>

          <h3 className="font-editorial text-2xl sm:text-3xl text-white leading-[1.18] tracking-[-0.015em]">
            {stage.title}
          </h3>

          <p className="text-sm sm:text-[15px] text-slate-300/90 leading-relaxed">
            {stage.desc}
          </p>

          <div className="pt-2 flex items-center gap-6 border-t border-white/10">
            <div>
              <p className="font-mono text-2xl sm:text-3xl font-semibold text-white tabular-nums">
                {stage.metricValue}
              </p>
              <p className="text-xs text-slate-400 mt-0.5">{stage.metricLabel}</p>
            </div>
            <div className="h-9 w-px bg-white/10" />
            <div className="flex items-center gap-2 text-xs text-slate-300">
              <HiOutlineShieldCheck className="w-4 h-4 text-[#E85A1B] shrink-0" />
              <span>Hiển thị tiếng Việt rõ ràng</span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7">
          <div className="rounded-2xl bg-[#161920] border border-white/10 overflow-hidden">
            <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-white/15" />
                <span className="w-2.5 h-2.5 rounded-full bg-white/15" />
                <span className="w-2.5 h-2.5 rounded-full bg-white/15" />
                <span className="ml-2 text-xs font-medium text-slate-300">{stage.feedTitle}</span>
              </div>
              <span className="font-mono text-[11px] text-slate-400">LIVE</span>
            </div>

            <div className="divide-y divide-white/5">
              {stage.rows.map((row) => (
                <div
                  key={row.name}
                  className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-white/[0.03] transition-colors"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <HiOutlineCheckCircle className="w-4 h-4 text-[#E85A1B] shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="text-[13px] font-medium text-white truncate">{row.name}</p>
                      <p className="text-xs text-slate-400 mt-0.5 leading-snug">{row.sub}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0 pl-7 sm:pl-0">
                    <span className="px-2.5 py-0.5 rounded-full bg-[#E85A1B]/15 border border-[#E85A1B]/30 text-orange-300 text-[11px] font-medium whitespace-nowrap">
                      {row.badge}
                    </span>
                    <span className="font-mono text-[11px] text-slate-500 whitespace-nowrap tabular-nums">
                      {row.time}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <div className="px-4 py-2.5 bg-white/[0.02] border-t border-white/5 text-[11px] text-slate-400 flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-[#E85A1B]" />
              <span>{stage.footerNote}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
