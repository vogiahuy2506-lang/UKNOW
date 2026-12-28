import React from 'react';
import { HiOutlineDocumentText } from 'react-icons/hi';

/**
 * 6 mẫu tin nhắn gợi ý theo ngành cho người dùng ít rành công nghệ.
 * Bấm 1 lần để điền sẵn tiêu đề (nếu là Email) và nội dung có sẵn biến {{name}}.
 */
export const INDUSTRY_PRESETS = [
  {
    id: 'spa',
    label: 'Spa & Làm đẹp',
    subject: 'Ưu đãi chăm sóc da cuối tuần dành riêng cho {{name}}',
    body:
      'Chào {{name}},\n\n'
      + 'Cảm ơn chị đã tin tưởng sử dụng dịch vụ tại bên em thời gian qua. Cuối tuần này bên em đang có suất ưu đãi 20% liệu trình chăm sóc da chuyên sâu dành riêng cho khách hàng thân thiết.\n\n'
      + 'Chị nhắn lại khung giờ thuận tiện để em giữ lịch trước cho mình nhé!',
  },
  {
    id: 'education',
    label: 'Đào tạo & Khoá học',
    subject: 'Thư mời tham dự buổi chia sẻ & khai giảng khoá mới',
    body:
      'Chào {{name}},\n\n'
      + 'Bên em sắp khai giảng khoá mới vào tuần tới với lịch học thực hành trực tiếp, dễ áp dụng ngay. Hiện lớp chỉ còn 5 suất đăng ký sớm kèm tài liệu hướng dẫn chi tiết.\n\n'
      + 'Anh/chị phản hồi tin nhắn này để bên em gửi lịch học cụ thể nhé!',
  },
  {
    id: 'retail',
    label: 'Bán lẻ & Shop',
    subject: 'Mẫu mới về kệ + quà tặng cuối tuần cho {{name}}',
    body:
      'Chào {{name}},\n\n'
      + 'Shop vừa về lô hàng mới rất hợp phong cách lần trước mình chọn. Từ nay đến Chủ Nhật, khách cũ đặt hàng sẽ được miễn phí giao hàng tận nơi và tặng kèm voucher giảm 10%.\n\n'
      + 'Mình nhắn "XEM MẪU" để shop gửi ảnh thực tế ngay nhé!',
  },
  {
    id: 'realestate',
    label: 'Bất động sản',
    subject: 'Cập nhật giỏ hàng đẹp & lịch xem thực tế cuối tuần',
    body:
      'Chào anh/chị {{name}},\n\n'
      + 'Em xin phép gửi cập nhật nhanh 3 căn vị trí đẹp, pháp lý rõ ràng vừa ra giỏ hàng tuần này đúng tiêu chí anh/chị từng quan tâm.\n\n'
      + 'Cuối tuần này anh/chị có tiện ghé xem thực tế không ạ? Em hỗ trợ gửi bảng tính chi tiết trước qua tin nhắn này.',
  },
  {
    id: 'clinic',
    label: 'Phòng khám & Dịch vụ',
    subject: 'Nhắc lịch kiểm tra định kỳ dành cho {{name}}',
    body:
      'Chào {{name}},\n\n'
      + 'Đã đến kỳ kiểm tra định kỳ sau lần thăm khám trước của mình. Để tránh phải chờ đợi lâu, anh/chị có thể nhắn lại ngày và khung giờ mong muốn để bên em đặt lịch ưu tiên trước.\n\n'
      + 'Chúc anh/chị nhiều sức khoẻ!',
  },
  {
    id: 'retention',
    label: 'Chăm sóc khách cũ',
    subject: 'Lời cảm ơn & quà tri ân nhỏ gửi tới {{name}}',
    body:
      'Chào {{name}},\n\n'
      + 'Cảm ơn anh/chị đã đồng hành cùng bên em thời gian qua. Không biết sản phẩm/dịch vụ lần trước anh/chị sử dụng có hài lòng không ạ?\n\n'
      + 'Nếu cần hỗ trợ thêm điều gì, anh/chị cứ nhắn trực tiếp tại đây, bên em luôn sẵn sàng hỗ trợ ngay.',
  },
];

export default function IndustryPresetPicker({ isEmail, activePresetId, onSelectPreset, onInsertNameToken }) {
  return (
    <div
      className="rounded-xl border border-[#ECE6DC] bg-[#FBF8F3] p-3 dark:border-dk-border dark:bg-dk-surface"
      data-testid="simple-industry-presets"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-[#181614] dark:text-dk-text">
          <HiOutlineDocumentText className="h-4 w-4 text-[#E85A1B]" aria-hidden="true" />
          <span>Mẫu gợi ý theo ngành (bấm 1 lần để điền sẵn)</span>
        </div>
        {onInsertNameToken && (
          <button
            type="button"
            onClick={onInsertNameToken}
            data-testid="simple-insert-name-token"
            className="inline-flex items-center gap-1 rounded-full border border-[#ECE6DC] bg-white px-2.5 py-1 text-[11px] font-medium text-[#57514A] transition-colors hover:border-[#E85A1B] hover:text-[#E85A1B] dark:border-dk-border dark:bg-dk-raised dark:text-dk-text2 dark:hover:border-orange-400 dark:hover:text-orange-300"
          >
            + Chèn tên khách {'{{name}}'}
          </button>
        )}
      </div>

      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {INDUSTRY_PRESETS.map((preset) => {
          const isActive = activePresetId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              data-testid={`simple-preset-${preset.id}`}
              onClick={() => onSelectPreset({
                id: preset.id,
                body: preset.body,
                ...(isEmail ? { subject: preset.subject } : {}),
              })}
              className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                isActive
                  ? 'border-[#E85A1B] bg-[#E85A1B] text-white'
                  : 'border-[#ECE6DC] bg-white text-[#181614] hover:border-[#E85A1B]/50 hover:bg-[#FEF3C7]/40 dark:border-dk-border dark:bg-dk-raised dark:text-dk-text dark:hover:border-orange-400/60'
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
