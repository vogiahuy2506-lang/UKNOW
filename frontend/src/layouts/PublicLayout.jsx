import { useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import HeroNavbar from '../pages/public/components/HeroNavbar';

export default function PublicLayout() {
  const { pathname, hash } = useLocation();

  useEffect(() => {
    if (!hash) window.scrollTo({ top: 0, behavior: 'auto' });
  }, [pathname, hash]);

  return (
    <div style={{ fontFamily: 'Inter, system-ui, sans-serif' }} className="relative min-h-screen text-slate-900 dark:text-dk-text transition-colors">
      <video
        className="fixed inset-0 w-full h-full object-cover pointer-events-none"
        style={{ zIndex: -1 }}
        src="https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260403_050628_c4e32401-fab4-4a27-b7a8-6e9291cd5959.mp4"
        autoPlay loop muted playsInline preload="auto"
      />

      <HeroNavbar />

      <main>
        <Outlet />
      </main>
    </div>
  );
}

export function PublicLayoutLite() {
  const { pathname, hash } = useLocation();

  useEffect(() => {
    if (!hash) window.scrollTo({ top: 0, behavior: 'auto' });
  }, [pathname, hash]);

  return (
    <div style={{ fontFamily: 'Inter, system-ui, sans-serif' }} className="relative min-h-screen bg-[#FBF8F3] dark:bg-dk-bg text-[#141413] dark:text-dk-text transition-colors">
      <HeroNavbar />

      <main>
        <Outlet />
      </main>
    </div>
  );
}
