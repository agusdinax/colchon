export const CATEGORY_ICONS = Object.freeze(/** @type {const} */ ([
  'category', 'home', 'cart', 'car', 'dining', 'health', 'salary', 'wallet',
  'plane', 'gift', 'bag', 'book', 'phone', 'music', 'pet', 'sport',
]));

const INITIAL_ICONS = Object.freeze({
  Supermercado: 'cart',
  Hogar: 'home',
  Transporte: 'car',
  Salidas: 'dining',
  Salud: 'health',
  Sueldo: 'salary',
});

export function defaultCategoryIcon(name) {
  return Object.hasOwn(INITIAL_ICONS, name) ? INITIAL_ICONS[name] : 'category';
}

export const ACCOUNT_ICONS = Object.freeze(/** @type {const} */ ([
  'wallet', 'cash', 'bank', 'card', 'phone', 'piggy', 'salary', 'home',
]));

const ACCOUNT_DEFAULTS = Object.freeze({ CASH: 'cash', BANK: 'bank', WALLET: 'wallet', OTHER: 'wallet' });

export function defaultAccountIcon(kind) {
  return Object.hasOwn(ACCOUNT_DEFAULTS, kind) ? ACCOUNT_DEFAULTS[kind] : 'wallet';
}
