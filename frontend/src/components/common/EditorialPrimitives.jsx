/**
 * Bộ component nền Warm Editorial × Dark Contrast dùng chung cho toàn bộ trang người dùng (/app).
 * Đồng bộ 1:1 ngôn ngữ thị giác với Landing Page:
 * - Nền giấy ấm #FBF8F3, thẻ trắng nổi #FFFFFF viền mảnh #ECE6DC, tiêu đề .font-editorial,
 *   nút pill 9999px, tiết chế cam #E85A1B và tương phản tối #2C2825.
 */

export function EditorialCard({ children, className = '', padding = 'p-5 sm:p-6' }) {
  return (
    <div
      className={`rounded-2xl bg-white dark:bg-dk-surface border border-[#ECE6DC] dark:border-dk-border shadow-sm ${padding} ${className}`.trim()}
    >
      {children}
    </div>
  );
}

export function EditorialSectionLabel({ children, className = '' }) {
  return (
    <div
      className={`inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#6B645C] dark:text-dk-muted ${className}`.trim()}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-[#E85A1B]" aria-hidden="true" />
      <span>{children}</span>
    </div>
  );
}

export function EditorialStatCard({ label, value, hint, icon: Icon, accent = false, className = '' }) {
  return (
    <div
      className={`rounded-2xl border p-4 sm:p-5 transition-colors ${
        accent
          ? 'bg-[#FFF7ED] dark:bg-dk-surface border-[#F5CBB6] dark:border-dk-border text-[#2C2825] dark:text-dk-text'
          : 'bg-white dark:bg-dk-surface border-[#ECE6DC] dark:border-dk-border text-[#2C2825] dark:text-dk-text'
      } ${className}`.trim()}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className={`text-xs font-medium ${accent ? 'text-[#9A3412] dark:text-orange-300' : 'text-[#6B645C] dark:text-dk-text2'}`}>
            {label}
          </p>
          <p className="font-editorial text-2xl sm:text-3xl font-semibold tracking-tight tabular-nums mt-1.5">
            {value}
          </p>
          {hint && (
            <p className={`text-[11px] mt-1 ${accent ? 'text-[#9A3412]/80 dark:text-dk-muted' : 'text-[#8A8177] dark:text-dk-muted'}`}>
              {hint}
            </p>
          )}
        </div>
        {Icon && (
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              accent
                ? 'bg-[#E85A1B] text-white'
                : 'bg-[#FFF3EC] dark:bg-orange-950/40 text-[#E85A1B] dark:text-orange-400'
            }`}
          >
            <Icon className="w-5 h-5" aria-hidden="true" />
          </div>
        )}
      </div>
    </div>
  );
}

export function EditorialTabs({ tabs = [], activeKey, onChange, className = '' }) {
  return (
    <div
      role="tablist"
      className={`inline-flex flex-wrap items-center gap-1 p-1 rounded-full bg-[#F3EFE8] dark:bg-dk-raised border border-[#ECE6DC] dark:border-dk-border ${className}`.trim()}
    >
      {tabs.map((tab) => {
        const isActive = tab.key === activeKey;
        const Icon = tab.icon;
        return (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(tab.key)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all ${
              isActive
                ? 'bg-white dark:bg-dk-surface text-[#E85A1B] dark:text-orange-400 border border-[#F5CBB6] dark:border-orange-800/60 shadow-sm'
                : 'text-[#57514A] dark:text-dk-text2 hover:text-[#2C2825] dark:hover:text-dk-text border border-transparent'
            }`}
          >
            {Icon && <Icon className="w-3.5 h-3.5" aria-hidden="true" />}
            <span>{tab.label}</span>
            {tab.count != null && (
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] tabular-nums ${
                  isActive
                    ? 'bg-[#FFF3EC] text-[#C2410C] dark:bg-orange-950/50 dark:text-orange-300'
                    : 'bg-white dark:bg-dk-surface text-[#6B645C] dark:text-dk-muted'
                }`}
              >
                {tab.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function EditorialEmptyState({ icon: Icon, title, description, action, className = '' }) {
  return (
    <div
      className={`rounded-3xl bg-white dark:bg-dk-surface border border-[#ECE6DC] dark:border-dk-border px-6 py-12 text-center flex flex-col items-center justify-center ${className}`.trim()}
    >
      {Icon && (
        <div className="w-12 h-12 rounded-2xl bg-[#FBF8F3] dark:bg-dk-raised border border-[#ECE6DC] dark:border-dk-border flex items-center justify-center text-[#E85A1B] dark:text-orange-400 mb-4">
          <Icon className="w-6 h-6" aria-hidden="true" />
        </div>
      )}
      <h3 className="font-editorial text-xl font-semibold text-[#2C2825] dark:text-dk-text">
        {title}
      </h3>
      {description && (
        <p className="text-sm text-[#6B645C] dark:text-dk-text2 max-w-md mt-1.5">
          {description}
        </p>
      )}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
