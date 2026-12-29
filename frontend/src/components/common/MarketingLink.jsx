import { Link } from 'react-router-dom';
import { marketingUrl } from '../../utils/hostMode';

/**
 * Link điều hướng về các trang Marketing / Landing Page chuẩn tách domain:
 * - Trên domain ứng dụng (`app.founderai.biz`, `app.localhost`): render `<a href="https://founderai.biz/...">`
 * - Trên domain marketing (`founderai.biz`, `localhost`): render `<Link to="...">` SPA mượt.
 */
export default function MarketingLink({ to, children, ...rest }) {
  const resolved = marketingUrl(to);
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
