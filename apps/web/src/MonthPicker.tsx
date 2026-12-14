import { Icon } from './icons';

const MONTHS = Array.from({ length: 12 }, (_, index) => {
  const code = String(index + 1).padStart(2, '0');
  const label = new Intl.DateTimeFormat('es-AR', { month: 'long', timeZone: 'UTC' }).format(new Date('2000-' + code + '-01T00:00:00Z'));
  return { code, label };
});
const YEARS = Array.from({ length: 100 }, (_, index) => String(2000 + index));

function adjacentMonth(month: string, change: number) {
  const value = new Date(month + '-01T00:00:00Z');
  value.setUTCMonth(value.getUTCMonth() + change);
  return value.toISOString().slice(0, 7);
}

export function MonthPicker({ month, choose, monthLabel, yearLabel }: {
  month: string; choose: (month: string) => void; monthLabel: string; yearLabel: string;
}) {
  return <div className="planner-month-control">
    <button type="button" className="icon-button previous-month" aria-label="Mes anterior" disabled={month === '2000-01'}
      onClick={() => choose(adjacentMonth(month, -1))}><Icon name="chevron" size={18} /></button>
    <label className="compact-control">
      <select aria-label={monthLabel} value={month.slice(5)} onChange={event => choose(month.slice(0, 5) + event.target.value)}>
        {MONTHS.map(item => <option key={item.code} value={item.code}>{item.label}</option>)}
      </select>
    </label>
    <label className="compact-control">
      <select aria-label={yearLabel} value={month.slice(0, 4)} onChange={event => choose(event.target.value + month.slice(4))}>
        {YEARS.map(year => <option key={year}>{year}</option>)}
      </select>
    </label>
    <button type="button" className="icon-button" aria-label="Mes siguiente" disabled={month === '2099-12'}
      onClick={() => choose(adjacentMonth(month, 1))}><Icon name="chevron" size={18} /></button>
  </div>;
}
