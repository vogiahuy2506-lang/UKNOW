/**
 * Nhãn trạng thái chốt đơn cho Hộp thư (CRM Mini).
 * Dùng chung ở ConversationList, ConversationFilters và ConversationDetails.
 */
export const CRM_TAGS = [
  {
    key: 'new_lead',
    label: 'Khách mới',
    dotClass: 'bg-sky-500',
    pillClass:
      'bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800/60',
  },
  {
    key: 'consulting',
    label: 'Đang tư vấn',
    dotClass: 'bg-amber-500',
    pillClass:
      'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60',
  },
  {
    key: 'quoted',
    label: 'Đã báo giá',
    dotClass: 'bg-orange-500',
    pillClass:
      'bg-orange-50 text-orange-800 border-orange-200 dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-800/60',
  },
  {
    key: 'waiting_payment',
    label: 'Chờ thanh toán',
    dotClass: 'bg-violet-500',
    pillClass:
      'bg-violet-50 text-violet-800 border-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-800/60',
  },
  {
    key: 'won',
    label: 'Đã mua',
    dotClass: 'bg-emerald-500',
    pillClass:
      'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60',
  },
  {
    key: 'follow_up',
    label: 'Cần gọi lại',
    dotClass: 'bg-rose-500',
    pillClass:
      'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/60',
  },
];

export const CRM_TAG_MAP = Object.fromEntries(CRM_TAGS.map((t) => [t.key, t]));

export function getCrmTagMeta(tagKey) {
  return tagKey ? CRM_TAG_MAP[tagKey] || null : null;
}
