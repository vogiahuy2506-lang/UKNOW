import { appPath } from './hostMode';

export const getPostAuthPath = (user, activeContext) => {
  const role = user?.role || user?.roleCode;
  if (role === 'admin' || role === 'super_admin') return '/admin';
  const home = appPath('/');
  if (activeContext?.type === 'employee') return home;
  if (user?.active_plan_id) return home;
  if (Array.isArray(user?.memberships) && user.memberships.length > 0) return home;
  return home;
};
