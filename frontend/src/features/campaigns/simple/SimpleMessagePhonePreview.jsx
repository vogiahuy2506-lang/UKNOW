import React from 'react';
import { HiOutlineDeviceMobile } from 'react-icons/hi';

const SAMPLE_CUSTOMER_NAME = 'Nguyễn Minh Anh';

const CHANNEL_LABELS = {
  email: 'Email khách hàng',
  zalo: 'Tin nhắn Zalo',
  zalo_personal: 'Zalo cá nhân',
  zalo_group: 'Nhóm Zalo',
  zalo_friend: 'Lời mời kết bạn Zalo',
  telegram: 'Telegram',
  whatsapp: 'WhatsApp',
};

/**
 * Thay các biến tên phổ biến bằng tên mẫu để chủ shop thấy đúng tin nhắn khách sẽ nhận.
 */
export function renderSampleMessageText(rawText) {
  if (!rawText) return '';
  return String(rawText)
    .replace(/\{\{\s*(name|full_name|ten|ho_ten|customer_name)\s*\}\}/gi, SAMPLE_CUSTOMER_NAME)
    .replace(/\{\s*(name|full_name|ten|ho_ten)\s*\}/gi, SAMPLE_CUSTOMER_NAME);
}

export default function SimpleMessagePhonePreview({ isEmail, channel, subject, body }) {
  const channelLabel = CHANNEL_LABELS[channel] || 'Tin nhắn khách nhận';
  const renderedSubject = renderSampleMessageText(subject);
  const renderedBody = renderSampleMessageText(body);
  const hasContent = Boolean(renderedBody.trim() || (isEmail && renderedSubject.trim()));

  return (
    <aside
      className="flex flex-col rounded-2xl border border-[#ECE6DC] bg-[#FBF8F3] p-3.5 dark:border-dk-border dark:bg-dk-surface"
      data-testid="simple-phone-preview"
    >
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-[#181614] dark:text-dk-text">
          <HiOutlineDeviceMobile className="h-4 w-4 text-[#E85A1B]" aria-hidden="true" />
          <span>Khách sẽ thấy như thế này</span>
        </div>
        <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-medium text-[#6B645C] border border-[#ECE6DC] dark:border-dk-border dark:bg-dk-raised dark:text-dk-text2">
          {channelLabel}
        </span>
      </div>

      {/* Khung điện thoại phẳng, gọn */}
      <div className="flex flex-1 flex-col overflow-hidden rounded-[22px] border border-[#E2D9CC] bg-white shadow-sm dark:border-dk-border dark:bg-dk-bg">
        {/* Thanh đầu điện thoại */}
        <div className="flex items-center justify-between border-b border-[#F0EAE0] bg-[#FAF7F2] px-3.5 py-2.5 dark:border-dk-border dark:bg-dk-raised">
          <div className="flex items-center gap-2 min-w-0">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#FEF3C7] text-[11px] font-bold text-[#9A3412] dark:bg-orange-950/50 dark:text-orange-300">
              MA
            </span>
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-[#181614] dark:text-dk-text">
                {SAMPLE_CUSTOMER_NAME}
              </p>
              <p className="truncate text-[10px] text-[#7A7269] dark:text-dk-text2">
                Khách hàng mẫu
              </p>
            </div>
          </div>
          <span className="text-[10px] font-mono text-[#8A8177] dark:text-dk-muted">09:30</span>
        </div>

        {/* Nội dung mô phỏng */}
        <div className="flex-1 space-y-2.5 p-3.5 min-h-[180px]">
          {!hasContent ? (
            <div className="flex h-full min-h-[150px] items-center justify-center text-center">
              <p className="max-w-[210px] text-xs leading-relaxed text-[#8A8177] dark:text-dk-muted">
                Nhập nội dung bên trái hoặc bấm chọn 1 mẫu ngành để xem trước tin nhắn hiện trên máy khách.
              </p>
            </div>
          ) : isEmail ? (
            <div className="space-y-2">
              <div className="border-b border-[#F0EAE0] pb-2 dark:border-dk-border">
                <p className="text-[10px] font-medium uppercase tracking-wider text-[#8A8177] dark:text-dk-muted">
                  Tiêu đề Email
                </p>
                <p className="mt-0.5 text-xs font-semibold text-[#181614] dark:text-dk-text">
                  {renderedSubject || '(Chưa nhập tiêu đề)'}
                </p>
              </div>
              <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-[#3A3530] dark:text-dk-text2">
                {renderedBody}
              </p>
            </div>
          ) : (
            <div className="flex flex-col items-end">
              <div className="max-w-[92%] rounded-2xl rounded-tr-sm border border-[#F5D6C3] bg-[#FFF4EC] px-3 py-2.5 text-xs leading-relaxed text-[#181614] dark:border-orange-900/50 dark:bg-orange-950/30 dark:text-dk-text">
                <p className="whitespace-pre-wrap break-words">{renderedBody}</p>
              </div>
              <span className="mt-1 text-[10px] text-[#8A8177] dark:text-dk-muted">
                09:30 • Đã gửi
              </span>
            </div>
          )}
        </div>
      </div>

      <p className="mt-2 text-[11px] text-[#7A7269] dark:text-dk-muted">
        Biến <code className="font-mono text-[#E85A1B]">{'{{name}}'}</code> tự đổi thành tên thật của từng khách khi gửi.
      </p>
    </aside>
  );
}
