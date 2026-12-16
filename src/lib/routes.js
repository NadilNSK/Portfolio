export function isAdminRoute(pathname) {
  const normalized = (String(pathname || '/').replace(/\/+$/, '') || '/').toLowerCase();
  return normalized === '/admin' || normalized.startsWith('/admin/');
}
