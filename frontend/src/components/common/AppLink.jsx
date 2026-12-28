import { Link } from 'react-router-dom';
import { appUrl } from '../../utils/hostMode';

/**
 * Link điều hướng chuẩn tách domain:
 * - Trên domain marketing (`founderai.biz`): tự render `<a href="https://app.founderai.biz/...">`
 * - Trên domain ứng dụng (`app.founderai.biz`) hoặc dev local (`localhost`): dùng `<Link to="...">` SPA mượt.
 */
export default function AppLink({ to, children, ...rest }) {
  const resolved = appUrl(to);
  if (/^https?:\/\//i.test(resolved)) {
    return (
      <a href={resolved} {...rest}>
        {children}
      </a>
    );
  }
  return (
    <Link to={resolved} {...rest}>
      {children}
    </Link>
  );
}
