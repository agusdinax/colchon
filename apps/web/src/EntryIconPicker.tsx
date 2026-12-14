import { ACCOUNT_ICONS, CATEGORY_ICONS } from '../../../packages/domain/category-icons.js';
import { Icon } from './icons';
import type { AccountIcon, CategoryIcon } from './types';

const labels: Record<CategoryIcon | AccountIcon, string> = {
  category: 'General', home: 'Hogar', cart: 'Compras', car: 'Transporte',
  dining: 'Comidas', health: 'Salud', salary: 'Trabajo', wallet: 'Plata',
  plane: 'Viajes', gift: 'Regalos', bag: 'Ropa', book: 'Estudio',
  phone: 'Teléfono', music: 'Música', pet: 'Mascotas', sport: 'Deporte',
  cash: 'Efectivo', bank: 'Banco', card: 'Tarjeta', piggy: 'Ahorros',
};

export function EntryIconPicker({ type, initial }: {
  type: 'accounts' | 'categories'; initial?: AccountIcon | CategoryIcon;
}) {
  const forAccount = type === 'accounts';
  const options = forAccount ? ACCOUNT_ICONS : CATEGORY_ICONS;
  const selected = initial ?? (forAccount ? 'wallet' : 'category');
  return <fieldset className="category-icon-picker">
    <legend>{forAccount ? 'Icono de la cuenta' : 'Icono de la categoría'}</legend>
    <div className="category-icon-grid">
      {options.map(icon => <label className="category-icon-option" key={icon}>
        <input className="sr-only" type="radio" name="icon" value={icon} defaultChecked={icon === selected} />
        <span><Icon name={icon} /><small>{labels[icon]}</small></span>
      </label>)}
    </div>
  </fieldset>;
}
