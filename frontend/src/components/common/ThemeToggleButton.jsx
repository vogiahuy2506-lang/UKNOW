import { useThemeStore } from '../../stores/themeStore';
import { useI18n } from '../../i18n';
import { ThemeTogglerButton } from '../animate-ui/buttons/ThemeTogglerButton';

/**
 * Nút đổi giao diện sáng / tối — dùng chung cho thanh trên của app (`layout/admin/Header`) và các
 * thanh điều hướng công khai (HeroNavbar, AuthLayout, DocsLayout, PolicyLayout...).
 *
 * `variant`:
 *  - `default`: nền theo giao diện hiện tại (thanh trắng khi sáng, thanh dk-* khi tối).
 *  - `onDark`: đặt trên nền LUÔN tối (panel trái AuthLayout phủ trên video) — chữ/hover sáng cố định.
 */
export default function ThemeToggleButton({ className = '', variant = 'default' }) {
  const { t } = useI18n();
  const { isDark, toggleTheme } = useThemeStore();
  const label = isDark ? t('header.switchToLight') : t('header.switchToDark');

  return (
    <ThemeTogglerButton
      isDark={isDark}
      onToggle={toggleTheme}
      label={label}
      variant={variant}
      className={className}
    />
  );
}
