export const ADMIN_MENUS = [
  { id: 1, key: 'dashboard', label: 'Dashboard' },
  { id: 2, key: 'orders', label: 'Orders' },
  { id: 3, key: 'sell-requests', label: 'Sell Gift Cards' },
  { id: 4, key: 'users', label: 'User Accounts' },
  { id: 5, key: 'sub-admins', label: 'Sub-Admins' },
  { id: 6, key: 'disputes', label: 'Disputes' },
  { id: 7, key: 'woohoo-sync', label: 'Sync Woohoo' },
  { id: 8, key: 'categories', label: 'Categories' },
  { id: 9, key: 'stores', label: 'Stores' },
  { id: 10, key: 'gift-card-catalog', label: 'Gift Cards' },
  { id: 11, key: 'banners', label: 'Promo Banners' },
  { id: 12, key: 'coupons', label: 'Coupons' },
  { id: 13, key: 'wallets', label: 'Wallets' },
  { id: 14, key: 'cashback-earnings', label: 'Earnings Ledger' },
];

export const normalizeMenuId = (val) => {
  if (typeof val === 'number' && Number.isInteger(val)) return val;
  const num = Number(val);
  if (Number.isInteger(num) && num > 0) return num;
  const str = String(val || '').trim().toLowerCase();
  const matched = ADMIN_MENUS.find(
    (m) => m.key.toLowerCase() === str || m.label.toLowerCase() === str
  );
  return matched ? matched.id : null;
};

export const getMenuLabel = (idOrKey) => {
  const numId = normalizeMenuId(idOrKey);
  const found = ADMIN_MENUS.find((m) => m.id === numId);
  return found ? found.label : String(idOrKey || '');
};

export const hasMenuAccess = (user, tabKey) => {
  if (!user) return false;
  if (Number(user.role) === 1) return true;
  if (tabKey === 'profile') return true;
  const rawAccess = user.menu_access;
  if (!Array.isArray(rawAccess) || rawAccess.length === 0) return true;
  const normalizedSet = new Set(rawAccess.map(normalizeMenuId).filter(Boolean));
  const targetMenu = ADMIN_MENUS.find((m) => m.key === tabKey);
  if (!targetMenu) return true;
  return normalizedSet.has(targetMenu.id);
};
