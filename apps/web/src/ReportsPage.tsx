import { Link } from 'react-router-dom';
import { money, monthLabel, shortDate, useResource } from './client';
import { CurrencyOptions } from './forms';
import { Icon } from './icons';
import { MonthPicker } from './MonthPicker';
import { Notice } from './ui';
import type { Category, Currency, Dashboard, PlannedPayment, SharedPlanning } from './types';

function percent(value: bigint, total: bigint) {
  return total > 0n ? Number((value * 1000n + total / 2n) / total) / 10 : 0;
}

export function ReportsPage({ month, setMonth, currency, setCurrency, categories, revision, refresh }: {
  month: string; setMonth: (month: string) => void; currency: Currency; setCurrency: (currency: Currency) => void;
  categories: Category[]; revision: number; refresh: () => void;
}) {
  const ledger = useResource<Dashboard>('/dashboard?' + new URLSearchParams({ month, currency }), revision);
  const plans = useResource<PlannedPayment[]>('/planning/payments?month=' + month, revision);
  const shared = useResource<SharedPlanning>('/planning/shared?month=' + month, revision);
  return <>
    <header className="page-heading">
      <div><h1>Reportes</h1><p>Tus movimientos y vencimientos de {monthLabel(month)}.</p></div>
      <div className="filters">
        <MonthPicker month={month} choose={setMonth} monthLabel="Mes del reporte" yearLabel="Año del reporte" />
        <label className="compact-control"><select aria-label="Moneda del reporte" value={currency}
          onChange={event => setCurrency(event.target.value as Currency)}><CurrencyOptions /></select></label>
      </div>
    </header>
    {ledger?.data && plans?.data && shared?.data
      ? <Report data={ledger.data} plans={plans.data} shared={shared.data} categories={categories} month={month} currency={currency} />
      : <Notice error={ledger?.error ?? plans?.error ?? shared?.error} retry={refresh} />}
  </>;
}

export function Report({ data, plans, shared, categories, month, currency }: {
  data: Dashboard; plans: PlannedPayment[]; shared: SharedPlanning; categories: Category[]; month: string; currency: Currency;
}) {
  const format = (value: bigint | string | number) => money(String(value), currency);
  const expense = BigInt(data.expense);
  const balance = BigInt(data.balance);
  const payments = [
    ...plans.filter(p => p.currency === currency && p.status !== 'CANCELLED'),
    ...shared.accepted.filter(p => p.currency === currency && p.ownerStatus !== 'CANCELLED')
      .map(p => ({ ...p, paidMinor: p.otherPaidMinor ?? 0 })),
  ].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const due = payments.reduce((sum, p) => sum + BigInt(p.shareMinor), 0n);
  const paid = payments.reduce((sum, p) => sum + BigInt(Math.min(p.paidMinor, p.shareMinor)), 0n);
  const pending = due - paid;
  const completed = payments.filter(p => p.paidMinor >= p.shareMinor).length;
  const categoryNames = new Map(categories.map(c => [c.id, c.name]));
  return <>
    <section className="planning-summary" aria-label="Movimientos del mes y saldo actual">
      <article className="panel stat"><span className="tile lime"><Icon name="wallet" /></span><span>Saldo actual</span><strong>{format(balance)}</strong></article>
      <article className="panel stat"><span className="tile lavender"><Icon name="salary" /></span><span>Ingresos del mes</span><strong>{format(data.income)}</strong></article>
      <article className="panel stat"><span className="tile lavender"><Icon name="cart" /></span><span>Gastado en el mes</span><strong>{format(expense)}</strong></article>
      <article className="panel stat"><span className="tile lime"><Icon name="report" /></span><span>Ingresos menos gastos</span><strong>{format(BigInt(data.income) - expense)}</strong></article>
    </section>
    <div className="report-grid">
      <section className="panel report-block">
        <h2>Gastos por categoría</h2>
        <small>Según la fecha de cada movimiento.</small>
        {data.expensesByCategory.length === 0 && <p>Sin gastos registrados en este mes.</p>}
        {data.expensesByCategory.map(row => {
          const share = percent(BigInt(row.amount), expense);
          return <div key={row.categoryId}>
            <div className="report-line"><b>{categoryNames.get(row.categoryId) ?? 'Sin categoría'}</b><strong>{format(row.amount)}</strong></div>
            <div className="report-track"><div style={{ width: share + '%' }} /></div>
            <div className="report-line"><small>{row.count} {row.count === 1 ? 'gasto' : 'gastos'}</small><small>{share.toLocaleString('es-AR')} %</small></div>
          </div>;
        })}
      </section>
      <section className="panel report-block">
        <h2>Gastos y billetera</h2>
        <small>El saldo actual ya incluye los gastos registrados de todos los meses.</small>
        {([['Gastado en el mes', expense], ['Saldo actual', balance]] as const).map(([label, value]) =>
          <div key={label}>
            <div className="report-line"><span>{label}</span><strong>{format(value)}</strong></div>
            <div className="report-track"><div className={value < 0n ? 'negative' : label === 'Saldo actual' ? 'available' : ''}
              style={{ width: percent(value < 0n ? -value : value, expense + (balance < 0n ? -balance : balance)) + '%' }} /></div>
          </div>)}
        {data.accounts.map(account => <div className="report-line" key={account.id}><span>{account.name}</span><b>{format(account.balance)}</b></div>)}
        <div className="report-result">
          <div className="report-line"><span>Saldo tras pagar lo pendiente</span><strong>{format(balance - pending)}</strong></div>
          <small>Descuenta solo tu parte pendiente de los vencimientos de {monthLabel(month)}.</small>
        </div>
      </section>
      <section className="panel report-block report-payments">
        <div className="report-line"><h2>Mis pagos planificados</h2><Link className="button neutral" to={'/planificar?mes=' + month + '&moneda=' + currency}>Ver planificación</Link></div>
        <small>Por fecha de vencimiento. Los pagos registrados en Movimientos ya están incluidos en los gastos.</small>
        {payments.length === 0 ? <p>Sin vencimientos para este mes.</p> : <>
          <div>
            <div className="report-line"><b>Ya pagué {format(paid)}</b><b>Me falta pagar {format(pending)}</b></div>
            <div className="report-track"><div className="available" style={{ width: percent(paid, due) + '%' }} /></div>
            <small>{completed} de {payments.length} pagos completos · Mi total {format(due)}</small>
          </div>
          {payments.map(p => <div className="report-line report-payment" key={p.id}>
            <div><b>{p.name}</b><small>Vence el {shortDate(p.dueDate)}</small></div>
            <div><b>{p.paidMinor >= p.shareMinor ? 'Pagado' : p.paidMinor ? 'Pago parcial' : 'Pendiente'}</b>
              <small>{format(p.paidMinor)} de {format(p.shareMinor)}</small></div>
          </div>)}
        </>}
      </section>
    </div>
  </>;
}
