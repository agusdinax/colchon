import { Link } from 'react-router-dom';
import { localDate, money, monthLabel, useResource } from './client';
import { CurrencyOptions } from './forms';
import { PlanningNotices } from './PlanningPage';
import { Icon } from './icons';
import { MonthPicker } from './MonthPicker';
import { Empty, MovementList, Notice } from './ui';
import type { Category, Currency, Dashboard, Kind, Movement, User } from './types';

export function DashboardPage({ user, currency, setCurrency, month, setMonth, categories, revision, refresh, add, edit }: {
  user: User; currency: Currency; setCurrency: (value: Currency) => void; month: string; setMonth: (value: string) => void;
  categories: Category[]; revision: number; refresh: () => void; add: (kind: Kind) => void; edit: (item: Movement) => void;
}) {
  const resource = useResource<Dashboard>('/dashboard?' + new URLSearchParams({ month, currency }), revision);
  const data = resource?.data;
  const current = localDate(user.timeZone).slice(0, 7);
  return <>
    <header className="page-heading">
      <div><h1>Hola, {user.name.split(' ')[0]}</h1><p>Así viene tu plata en {monthLabel(month)}.</p></div>
      <div className="filters">
        <Link className="button neutral" to="/reportes"><Icon name="report" size={18} /> Ver reporte</Link>
        <MonthPicker month={month} choose={setMonth} monthLabel="Mes del panel" yearLabel="Año del panel" />
        {month !== current && <button type="button" className="button neutral" onClick={() => setMonth(current)}>Este mes</button>}
        <label className="compact-control"><select aria-label="Moneda del panel" value={currency} onChange={event => setCurrency(event.target.value as Currency)}><CurrencyOptions /></select></label>
      </div>
    </header>
    <section className="dashboard-grid" aria-label="Resumen financiero">
      {data ? (
        <div className="balance-card">
          <span className="balance-label"><Icon name="wallet" size={19} /> Saldo registrado</span>
          <strong className="balance-amount">{money(data.balance, currency)}</strong>
          <p>Reservado <strong>{money(data.reserved, currency)}</strong></p>
          <p>Disponible para gastar <strong>{money(data.available, currency)}</strong></p>
          <img src="/brand/isotipo.svg" alt="" />
        </div>
      ) : <Notice error={resource?.error} retry={refresh} />}
      <section className="panel tile-panel quick-actions" aria-labelledby="quick-actions-heading">
        <h2 id="quick-actions-heading">Carga rápida</h2>
        <button type="button" className="quick-button" onClick={() => add('EXPENSE')}><span className="tile lavender"><Icon name="up" size={18} /></span> Registrar gasto <Icon name="chevron" size={17} /></button>
        <button type="button" className="quick-button" onClick={() => add('INCOME')}><span className="tile lime"><Icon name="down" size={18} /></span> Registrar ingreso <Icon name="chevron" size={17} /></button>
      </section>
    </section>
    {data && (
      <section className="details-grid">
        <div className="panel tile-panel">
          <header className="section-head"><h2>Movimientos recientes</h2><Link to="/movimientos" className="text-button">Ver todos <Icon name="arrow" size={17} /></Link></header>
          {data.recent.length ? <MovementList items={data.recent} categories={categories} accounts={data.accounts} onEdit={edit} />
            : <Empty title="Todavía no hay movimientos" details="Cargá un ingreso o gasto para empezar a ver tu actividad."
              action={<button className="button neutral" onClick={() => add('EXPENSE')}><Icon name="plus" size={18} /> Agregar movimiento</button>} />}
        </div>
        <div className="side-stack">
          <div className="stats-grid">
            <article className="panel stat"><span className="tile lime"><Icon name="down" /></span><span>Ingresos del mes</span><strong>{money(data.income, currency)}</strong></article>
            <article className="panel stat"><span className="tile lavender"><Icon name="up" /></span><span>Gastos generales</span><strong>{money(data.expense, currency)}</strong></article>
            <article className="panel stat planned-stat"><span className="tile lavender"><Icon name="calendar" /></span><span>Pagos planificados</span><strong>{money(data.plannedPaid, currency)}</strong></article>
          </div>
          <PlanningNotices revision={revision} retry={refresh} />
          <div className="panel tile-panel">
            <header className="section-head"><h2>Mis cuentas</h2><Link className="text-button" to="/cuentas">Ver cuentas <Icon name="arrow" size={17} /></Link></header>
            {data.accounts.length ? <ul className="accounts-mini">
              {data.accounts.map(item => <li key={item.id}><span className="tile lime"><Icon name={item.icon} size={18} /></span><strong>{item.name}</strong><b>{money(item.balance, currency)}</b></li>)}
            </ul> : <p className="muted">Todavía no tenés cuentas en {currency}.</p>}
          </div>
        </div>
      </section>
    )}
  </>;
}
