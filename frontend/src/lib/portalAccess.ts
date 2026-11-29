export type PortalRole = 'ADMIN' | 'MANAGER' | 'RECEPTIONIST' | 'TRAINER' | 'MEMBER';

const allowedPaths: Record<PortalRole, readonly string[]> = {
  ADMIN: ['/dashboard/users'],
  MANAGER: [
    '/dashboard',
    '/dashboard/plans',
    '/dashboard/retail',
    '/dashboard/retail-orders',
    '/dashboard/promotions',
    '/dashboard/customers',
    '/dashboard/staff',
    '/dashboard/reports',
    '/dashboard/invoices',
  ],
  RECEPTIONIST: [
    '/dashboard/leads',
    '/dashboard/create-lead',
    '/dashboard/sales',
    '/dashboard/create-sale',
    '/dashboard/pos',
    '/dashboard/retail-orders',
    '/dashboard/purchase-receipts',
    '/dashboard/invoices',
    '/dashboard/schedule',
    '/dashboard/bookings',
    '/dashboard/customers',
    '/dashboard/payment-confirmed',
  ],
  TRAINER: [
    '/dashboard/trainer',
    '/dashboard/workout-builder',
    '/dashboard/schedule',
    '/dashboard/bookings',
    '/dashboard/customers',
  ],
  // Tài khoản Khách hàng / Hội viên sử dụng trực tiếp Trang Khách Hàng (/), không truy cập /dashboard
  MEMBER: [],
};

export function canAccessDashboardPath(role: string | undefined, pathname: string): boolean {
  const normalizedRole = role?.toUpperCase() as PortalRole | undefined;
  const paths = normalizedRole && allowedPaths[normalizedRole];
  if (!paths || paths.length === 0) return false;
  return paths.some((path) => pathname === path || (path !== '/dashboard' && pathname.startsWith(`${path}/`)));
}

export function portalHome(role: string | undefined): string {
  switch (role?.toUpperCase()) {
    case 'ADMIN':
      return '/dashboard/users';
    case 'RECEPTIONIST':
      return '/dashboard/leads';
    case 'TRAINER':
      return '/dashboard/trainer';
    case 'MEMBER':
      return '/';
    default:
      return '/dashboard';
  }
}
