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
