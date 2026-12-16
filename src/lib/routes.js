export function isAdminRoute(pathname) {
  const normalized = String(pathname || '/').replace(/\/+$/, '') || '/';
  return normalized === '/admin' || normalized.startsWith('/admin/');
}
