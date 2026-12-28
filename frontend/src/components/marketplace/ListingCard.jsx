/* eslint-disable react-refresh/only-export-components */
import { HiOutlineStar, HiOutlineEye, HiOutlineShoppingCart, HiOutlineClock, HiOutlineMail, HiOutlineChat, HiOutlineTemplate } from 'react-icons/hi';

export const CATEGORY_STYLES = {
  email: { bg: 'bg-orange-100 dark:bg-orange-950/40', text: 'text-orange-700 dark:text-orange-300', label: 'Email' },
  zalo_personal: { bg: 'bg-orange-100 dark:bg-orange-950/40', text: 'text-orange-700 dark:text-orange-300', label: 'Zalo cá nhân' },
  zalo_group: { bg: 'bg-amber-100 dark:bg-amber-950/40', text: 'text-amber-700 dark:text-amber-300', label: 'Zalo nhóm' },
  facebook: { bg: 'bg-blue-100 dark:bg-blue-950/40', text: 'text-blue-700 dark:text-blue-300', label: 'Facebook' },
  telegram: { bg: 'bg-sky-100 dark:bg-sky-950/40', text: 'text-sky-700 dark:text-sky-300', label: 'Telegram' },
  sms: { bg: 'bg-gray-100 dark:bg-dk-raised', text: 'text-gray-700 dark:text-dk-text', label: 'SMS' },
  default: { bg: 'bg-gray-100 dark:bg-dk-raised', text: 'text-gray-700 dark:text-dk-text', label: 'Khác' },
};

export const TYPE_STYLES = {
  campaign: { bg: 'bg-orange-50 dark:bg-orange-950/40', text: 'text-orange-600 dark:text-orange-400', label: 'Chiến dịch', Icon: HiOutlineMail },
  chatbot: { bg: 'bg-purple-50 dark:bg-purple-950/40', text: 'text-purple-600 dark:text-purple-400', label: 'Chatbot', Icon: HiOutlineChat },
  landing_page: { bg: 'bg-blue-50 dark:bg-blue-950/40', text: 'text-blue-600 dark:text-blue-400', label: 'Landing Page', Icon: HiOutlineTemplate },
};

const formatNumber = (n) => {
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n ?? 0);
};

const renderStars = (rating) => {
  const fullStars = Math.floor(rating || 0);
  return (
    <div className="flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((star) => (
        <HiOutlineStar
          key={star}
          className={`w-3.5 h-3.5 ${star <= fullStars ? 'text-amber-400 fill-amber-400' : 'text-gray-200 dark:text-dk-border-strong'}`}
        />
      ))}
    </div>
  );
};

const defaultLabels = {
  free: 'Miễn phí',
  creditsShort: 'credits',
  noDescription: 'Không có mô tả',
  viewLabel: 'Xem chi tiết',
};

const ListingCard = ({
  listing,
  view = 'grid',
  onClick,
  labels = {},
}) => {
  const typeStyle = TYPE_STYLES[listing.resource_type] || TYPE_STYLES.campaign;
  const TypeIcon = typeStyle.Icon || HiOutlineTemplate;
  const l = { ...defaultLabels, ...labels };

  const handleCardClick = (e) => {
    if (!onClick) return;
    e?.preventDefault();
    e?.stopPropagation();
    onClick(listing.id, e);
  };

  // Grid view
  if (view === 'grid') {
    return (
      <div
        className="group bg-white dark:bg-dk-surface rounded-2xl overflow-hidden border border-[#ECE6DC] dark:border-dk-border hover:border-[#F5CBB6] dark:hover:border-orange-800/60 hover:shadow-md transition-all duration-200 cursor-pointer flex flex-col"
        onClick={onClick ? handleCardClick : undefined}
      >
        {/* Header */}
        <div className="p-5 bg-white dark:bg-dk-surface flex flex-col flex-1">
          {/* Type badge */}
          <div className="mb-3">
            <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[11px] font-semibold rounded-full ${typeStyle.bg} ${typeStyle.text}`}>
              <TypeIcon className="w-3.5 h-3.5" />
              {typeStyle.label}
            </span>
          </div>

          {/* Title */}
          <h3 className="font-semibold text-[#2C2825] dark:text-dk-text line-clamp-2 mb-2 group-hover:text-[#E85A1B] dark:group-hover:text-orange-400 transition-colors">
            {listing.title}
          </h3>

          {/* Description */}
          <p className="text-xs sm:text-sm text-[#6B645C] dark:text-dk-text2 line-clamp-2 flex-1 leading-relaxed">
            {listing.description || l.noDescription}
          </p>

          {/* Rating - pushed to bottom */}
          <div className="flex items-center gap-2 mt-3.5 pt-3 border-t border-[#F0EAE0] dark:border-dk-border">
            {renderStars(listing.rating_avg)}
            <span className="text-xs text-[#6B645C] dark:text-dk-text2">
              {typeof listing.rating_avg === 'number' ? listing.rating_avg.toFixed(1) : '0.0'}
              <span className="ml-1">({listing.rating_count || 0})</span>
            </span>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-[#FBF8F3] dark:bg-dk-raised border-t border-[#F0EAE0] dark:border-dk-border">
          <div className="flex items-center justify-between">
            {/* Stats */}
            <div className="flex items-center gap-3 text-xs text-[#6B645C] dark:text-dk-text2">
              <span className="flex items-center gap-1">
                <HiOutlineEye className="w-3.5 h-3.5" />
                {formatNumber(listing.view_count || 0)}
              </span>
              <span className="flex items-center gap-1">
                <HiOutlineShoppingCart className="w-3.5 h-3.5" />
                {formatNumber(listing.purchase_count || 0)}
              </span>
            </div>

            {/* Price */}
            <div className="text-xs font-semibold">
              {listing.price_credits > 0 ? (
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#FFF3EC] dark:bg-orange-950/50 text-[#C2410C] dark:text-orange-300 border border-[#F5CBB6] dark:border-orange-800/50">
                  {listing.price_credits} {l.creditsShort}
                </span>
              ) : (
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/50">
                  {l.free}
                </span>
              )}
            </div>
          </div>

          {/* Seller & Date */}
          <div className="flex items-center justify-between mt-3 pt-2.5 border-t border-[#ECE6DC] dark:border-dk-border">
            <span className="text-[11px] text-[#8A8177] dark:text-dk-muted truncate">
              {listing.seller_name || 'Người dùng ẩn danh'}
            </span>
            {listing.created_at && (
              <span className="text-[11px] text-[#8A8177] dark:text-dk-muted flex items-center gap-1 shrink-0">
                <HiOutlineClock className="w-3 h-3" />
                {new Date(listing.created_at).toLocaleDateString('vi-VN', { day: '2-digit', month: 'short' })}
              </span>
            )}
          </div>
        </div>
      </div>
    );
  }

  // List view
  return (
    <div
      className="p-4 bg-white dark:bg-dk-surface hover:bg-gray-50 dark:hover:bg-dk-raised transition-colors cursor-pointer border-b border-gray-100 dark:border-dk-border last:border-b-0"
      onClick={onClick ? handleCardClick : undefined}
    >
      <div className="flex items-center gap-4">
        {/* Icon */}
        <div className={`flex-shrink-0 w-12 h-12 rounded-xl flex items-center justify-center ${typeStyle.bg} ${typeStyle.text}`}>
          <TypeIcon className="w-6 h-6" />
        </div>

        {/* Info */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <span className={`px-2 py-0.5 text-xs font-medium rounded ${typeStyle.bg} ${typeStyle.text}`}>
              {typeStyle.label}
            </span>
          </div>
          <h3 className="font-semibold text-gray-900 dark:text-dk-text line-clamp-1 group-hover:text-orange-600 dark:group-hover:text-orange-400 transition-colors">
            {listing.title}
          </h3>
          <p className="text-sm text-gray-500 dark:text-dk-text2 line-clamp-1 mt-0.5">
            {listing.description || l.noDescription}
          </p>
        </div>

        {/* Rating */}
        <div className="hidden md:flex flex-col items-center gap-1 flex-shrink-0 w-24">
          <div className="flex items-center">{renderStars(listing.rating_avg)}</div>
          <span className="text-xs text-gray-500 dark:text-dk-text2">
            {typeof listing.rating_avg === 'number' ? listing.rating_avg.toFixed(1) : '0.0'} ({listing.rating_count || 0})
          </span>
        </div>

        {/* Stats */}
        <div className="hidden lg:flex items-center gap-4 text-sm text-gray-500 dark:text-dk-text2 flex-shrink-0">
          <span className="flex items-center gap-1">
            <HiOutlineEye className="w-4 h-4" />
            {formatNumber(listing.view_count || 0)}
          </span>
          <span className="flex items-center gap-1">
            <HiOutlineShoppingCart className="w-4 h-4" />
            {formatNumber(listing.purchase_count || 0)}
          </span>
        </div>

        {/* Price */}
        <div className="w-28 text-right flex-shrink-0">
          {listing.price_credits > 0 ? (
            <span className="text-orange-600 dark:text-orange-400 font-semibold text-sm">
              {listing.price_credits} {l.creditsShort}
            </span>
          ) : (
            <span className="text-emerald-600 dark:text-emerald-400 font-semibold text-sm">{l.free}</span>
          )}
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            onClick={handleCardClick}
            className="btn btn-sm btn-outline"
          >
            {l.viewLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ListingCard;
