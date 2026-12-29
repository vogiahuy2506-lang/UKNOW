import { Link } from 'react-router-dom';
import { marketingUrl } from '../../utils/hostMode';
import { isNativeApp, openExternalUrl } from '../../utils/nativePlatform';

/**
 * Link điều hướng về các trang Marketing / Landing Page chuẩn tách domain:
 * - Trong App Mobile Native (Capacitor): mở bằng in-app browser để không làm rời khỏi WebView bundle.
 * - Trên domain ứng dụng (`app.founderai.biz`, `app.localhost`): render `<a href="https://founderai.biz/...">`
 * - Trên domain marketing (`founderai.biz`, `localhost`): render `<Link to="...">` SPA mượt.
 */
export default function MarketingLink({ to, children, onClick, ...rest }) {
  const resolved = marketingUrl(to);
  if (/^https?:\/\//i.test(resolved)) {
    const handleClick = (e) => {
      onClick?.(e);
      if (isNativeApp()) {
        e.preventDefault();
        openExternalUrl(resolved);
      }
    };
    return (
      <a href={resolved} onClick={handleClick} {...rest}>
        {children}
      </a>
    );
  }
  return (
    <Link to={resolved} onClick={onClick} {...rest}>
      {children}
    </Link>
  );
}
