import {
  HiOutlineChartBar,
  HiOutlineChatAlt2,
  HiOutlineGlobeAlt,
  HiOutlineBookmarkAlt,
  HiOutlineInboxIn,
  HiOutlineSparkles,
} from 'react-icons/hi';

const PLAYBOOKS = [
  {
    id: 'today-overview',
    icon: HiOutlineChartBar,
    title: 'Báo cáo tình hình hôm nay',
    desc: 'Xem nhanh khách mới, liên hệ chờ xử lý, chiến dịch & trang bán hàng',
    prompt: 'Cho mình xem báo cáo nhanh tình hình kinh doanh hôm nay và gợi ý 1 việc nên làm ngay nhé.',
  },
  {
    id: 'after-purchase',
    icon: HiOutlineChatAlt2,
    title: 'Chăm khách sau mua (3 bước)',
    desc: 'Dựng sẵn chuỗi 3 tin Zalo cảm ơn, hỏi thăm & ưu đãi quay lại',
    prompt: 'Dựng giúp mình kịch bản 3 tin Zalo chăm sóc khách sau khi mua: ngày 1 cảm ơn, ngày 3 hỏi thăm trải nghiệm, ngày 7 tặng ưu đãi quay lại.',
  },
  {
    id: 'create-landing',
    icon: HiOutlineGlobeAlt,
    title: 'Thiết kế trang bán hàng',
    desc: 'AI dựng trang giới thiệu sản phẩm/dịch vụ kèm form nhận khách',
    prompt: 'Giúp mình thiết kế một trang bán hàng đẹp mắt, có phần lợi ích, đánh giá khách hàng và biểu mẫu đăng ký nhận tư vấn nhé.',
  },
  {
    id: 'save-promo-template',
    icon: HiOutlineBookmarkAlt,
    title: 'Viết & gửi thử mẫu tin ưu đãi',
    desc: 'AI viết tự nhiên, lưu Thư viện nội dung & gửi thử về máy kiểm tra',
    prompt: 'Viết giúp mình 1 mẫu tin Zalo thông báo ưu đãi cuối tuần thật tự nhiên rồi lưu luôn vào Thư viện nội dung giúp mình nhé.',
  },
  {
    id: 'inbox-replies',
    icon: HiOutlineInboxIn,
    title: 'Kiểm tra liên hệ & gợi ý trả lời',
    desc: 'Đọc các khách mới để lại thông tin và soạn sẵn câu trả lời lịch sự',
    prompt: 'Kiểm tra giúp mình các liên hệ khách để lại chưa xử lý gần đây và gợi ý câu trả lời ngắn gọn, tự nhiên cho từng khách nhé.',
  },
  {
    id: 'audit-landing',
    icon: HiOutlineSparkles,
    title: 'Chấm điểm & tối ưu trang bán hàng',
    desc: 'AI đọc trang bán hàng gần nhất, chấm điểm chuyển đổi & chỉ cách sửa',
    prompt: 'Chấm điểm tối ưu chuyển đổi cho trang bán hàng gần nhất của mình và chỉ ra 3 điểm nên sửa để tăng khách đăng ký nhé.',
  },
];

/**
 * 6 Playbook 1 chạm dành cho người low-tech: bấm 1 phát AI tự tra dữ liệu doanh nghiệp,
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
