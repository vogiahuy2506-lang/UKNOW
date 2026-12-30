import {
  HiOutlineChartBar,
  HiOutlineChatAlt2,
  HiOutlineCalendar,
  HiOutlineBookmarkAlt,
  HiOutlineRefresh,
  HiOutlineSparkles,
} from 'react-icons/hi';

const PLAYBOOKS = [
  {
    id: 'today-overview',
    icon: HiOutlineChartBar,
    title: 'Báo cáo tình hình hôm nay',
    desc: 'Xem nhanh kênh đang bật, khách mới, hộp thư & kết quả gửi tin',
    prompt: 'Cho mình xem báo cáo nhanh tình hình hôm nay: kênh nào đang kết nối, có bao nhiêu khách, hộp thư và các chuỗi gửi tin gần đây ra sao?',
  },
  {
    id: 'after-purchase',
    icon: HiOutlineChatAlt2,
    title: 'Chăm khách sau mua (3 ngày)',
    desc: 'Dựng sẵn chuỗi 3 tin Zalo cảm ơn, hướng dẫn & mời mua lại',
    prompt: 'Dựng giúp mình kịch bản 3 tin Zalo chăm sóc khách sau khi mua hàng: ngày 1 cảm ơn, ngày 3 hỏi thăm trải nghiệm, ngày 7 tặng ưu đãi mua lại.',
  },
  {
    id: 'appointment-remind',
    icon: HiOutlineCalendar,
    title: 'Nhắc lịch hẹn ngày mai',
    desc: 'Soạn tin nhắc lịch ngắn gọn, lịch sự cho khách đã đăng ký',
    prompt: 'Dựng giúp mình tin Zalo nhắc lịch hẹn gửi lúc 09:00 sáng mai cho khách đã đăng ký biểu mẫu, giọng thân thiện ngắn gọn.',
  },
  {
    id: 'save-promo-template',
    icon: HiOutlineBookmarkAlt,
    title: 'Viết & lưu mẫu tin ưu đãi',
    desc: 'AI viết xong tự lưu luôn vào Thư viện nội dung cho bạn',
    prompt: 'Viết giúp mình 1 mẫu tin Zalo thông báo ưu đãi cuối tuần thật tự nhiên rồi lưu luôn vào Thư viện nội dung giúp mình nhé.',
  },
  {
    id: 'winback-old',
    icon: HiOutlineRefresh,
    title: 'Kéo lại khách cũ lâu chưa mua',
    desc: 'Chuỗi 2 tin hỏi thăm nhẹ nhàng + mã giảm giá quay lại',
    prompt: 'Lập giúp mình chuỗi 2 tin nhắn kéo lại khách cũ lâu chưa quay lại mua, giọng gần gũi không bị cảm giác spam.',
  },
  {
    id: 'remember-tone',
    icon: HiOutlineSparkles,
    title: 'Dạy AI giọng văn thương hiệu',
    desc: 'Dặn cách xưng hô, khung giờ hay gửi để AI nhớ cho mọi lần sau',
    prompt: 'Từ giờ trở đi mỗi khi viết tin nhắn cho khách, hãy xưng là "bên em" và gọi khách là "anh/chị", viết ngắn gọn dưới 4 dòng và hạn chế emoji nhé.',
  },
];

/**
 * 6 Playbook 1 chạm dành cho người low-tech: bấm 1 phát AI tự tra dữ liệu shop,
 * tự làm xong rồi báo kết quả ngay trong khung chat.
 */
export default function CopilotPlaybooks({ onSelectPrompt, disabled = false }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
      {PLAYBOOKS.map((item) => {
        const Icon = item.icon;
        return (
          <button
            key={item.id}
            type="button"
            disabled={disabled}
            onClick={() => onSelectPrompt?.(item.prompt)}
            className="text-left group rounded-2xl border border-[#EAE2D6] dark:border-dk-border bg-white dark:bg-dk-surface p-3.5 hover:border-[#E85A1B]/55 hover:bg-[#FFFBF7] dark:hover:bg-dk-raised transition-all disabled:opacity-50"
          >
            <div className="flex items-start gap-2.5">
              <span className="w-8 h-8 rounded-xl bg-[#FFF3EB] dark:bg-dk-inset text-[#E85A1B] flex items-center justify-center shrink-0 group-hover:bg-[#E85A1B] group-hover:text-white transition-colors">
                <Icon className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <p className="text-[13px] font-semibold text-[#2C2825] dark:text-dk-text leading-snug">
                  {item.title}
                </p>
                <p className="text-[11.5px] text-[#7A7369] dark:text-dk-muted mt-0.5 leading-snug">
                  {item.desc}
                </p>
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
}
