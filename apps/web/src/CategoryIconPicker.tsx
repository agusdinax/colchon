import { CATEGORY_ICONS } from '../../../packages/domain/category-icons.js';
import { Icon } from './icons';
import type { CategoryIcon } from './types';

const labels: Record<CategoryIcon, string> = {
  category: 'General', home: 'Hogar', cart: 'Compras', car: 'Transporte',
  dining: 'Comidas', health: 'Salud', salary: 'Trabajo', wallet: 'Plata',
  plane: 'Viajes', gift: 'Regalos', bag: 'Ropa', book: 'Estudio',
  phone: 'Teléfono', music: 'Música', pet: 'Mascotas', sport: 'Deporte',
};

export function CategoryIconPicker({ initial = 'category' }: { initial?: CategoryIcon }) {
  return <fieldset className="category-icon-picker">
    <legend>Icono de la categoría</legend>
    <div className="category-icon-grid">
      {CATEGORY_ICONS.map(icon => <label className="category-icon-option" key={icon}>
        <input className="sr-only" type="radio" name="icon" value={icon} defaultChecked={icon === initial} />
        <span><Icon name={icon} /><small>{labels[icon]}</small></span>
      </label>)}
    </div>
  </fieldset>;
}
