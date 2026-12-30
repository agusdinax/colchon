import { useState } from 'react';
import { Link } from 'react-router-dom';
import { money, monthLabel, shortDate, useResource } from './client';
import { CurrencyOptions } from './forms';
import { Icon } from './icons';
import { MonthPicker } from './MonthPicker';
import { Notice } from './ui';
import type { Category, Currency, Cursor, Dashboard, Kind, MovementPage, PlannedPayment, SharedPlanning } from './types';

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
  const plannedPaid = BigInt(data.plannedPaid);
  const balance = BigInt(data.balance);
  const walletTotal = expense + plannedPaid + (balance < 0n ? -balance : balance);
  const payments = [
    ...plans.filter(p => p.currency === currency && p.status !== 'CANCELLED'),
    ...shared.accepted.filter(p => p.currency === currency && p.ownerStatus !== 'CANCELLED')
      .map(p => ({ ...p, paidMinor: p.otherPaidMinor ?? 0 })),
  ].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const due = payments.reduce((sum, p) => sum + BigInt(p.shareMinor), 0n);
  const paid = payments.reduce((sum, p) => sum + BigInt(Math.min(p.paidMinor, p.shareMinor)), 0n);
  const pending = due - paid;
  const reservedForMonth = payments.reduce((sum, p) => sum
    + BigInt(Math.min(p.reservation?.amountMinor ?? 0, Math.max(0, p.shareMinor - p.paidMinor))), 0n);
  const completed = payments.filter(p => p.paidMinor >= p.shareMinor).length;
  const categoryNames = new Map(categories.map(c => [c.id, c.name]));
  return <>
    <section className="planning-summary" aria-label="Movimientos del mes y saldo actual">
      <article className="panel stat"><span className="tile lime"><Icon name="wallet" /></span><span>Saldo actual</span><strong>{format(balance)}</strong></article>
      <article className="panel stat"><span className="tile lavender"><Icon name="salary" /></span><span>Ingresos del mes</span><strong>{format(data.income)}</strong></article>
      <article className="panel stat"><span className="tile lavender"><Icon name="cart" /></span><span>Gastos generales</span><strong>{format(expense)}</strong></article>
      <article className="panel stat"><span className="tile lavender"><Icon name="calendar" /></span><span>Pagos planificados</span><strong>{format(plannedPaid)}</strong></article>
    </section>
    <div className="report-grid">
      {(['INCOME', 'EXPENSE'] as const).map(kind => {
        const income = kind === 'INCOME';
        const rows = income ? data.incomeByCategory : data.expensesByCategory;
        const label = income ? 'ingreso' : 'gasto';
        return <section className="panel report-block" key={kind}>
          <h2>{income ? 'Ingresos' : 'Gastos generales'} por categoría</h2>
          {rows.length ? <small>Abrí una categoría para ver sus movimientos.</small> : <p>Sin {label}s registrados en este mes.</p>}
          {rows.map(row => {
            const share = percent(BigInt(row.amount), income ? BigInt(data.income) : expense);
            const categoryId = row.categoryId ?? 'none';
            const name = categoryNames.get(categoryId) ?? 'Sin categoría';
            const query = new URLSearchParams({ month, currency, kind, categoryId });
            if (!income) query.set('planned', 'false');
            return <CategoryDetail key={categoryId} name={name} accounts={data.accounts}
              query={query.toString()}
              kind={kind} amount={format(row.amount)} share={share} count={row.count} />;
          })}
        </section>;
      })}
      <section className="panel report-block report-payments">
        <h2>Salidas y billetera</h2>
        <small>El saldo actual refleja todos los movimientos registrados.</small>
        {([['Gastos generales', expense], ['Pagos planificados', plannedPaid], ['Saldo actual', balance]] as const).map(([label, value]) =>
          <div key={label}>
            <div className="report-line"><span>{label}</span><strong>{format(value)}</strong></div>
            <div className="report-track"><div className={value < 0n ? 'negative' : label === 'Saldo actual' ? 'available' : ''}
              style={{ width: percent(value < 0n ? -value : value, walletTotal) + '%' }} /></div>
          </div>)}
        <div className="report-line"><span>Ingresos menos salidas del mes</span><strong>{format(BigInt(data.income) - expense - plannedPaid)}</strong></div>
        {data.accounts.map(account => <div className="report-line" key={account.id}><span>{account.name}</span><b>{format(account.balance)}</b></div>)}
        <div className="report-line"><span>Reservado en todos los meses</span><strong>{format(data.reserved)}</strong></div>
        <div className="report-line"><span>Disponible para gastar</span><strong>{format(data.available)}</strong></div>
        <div className="report-result">
          <div className="report-line"><span>Disponible tras pagar lo pendiente del mes</span><strong>{format(BigInt(data.available) - (pending - reservedForMonth))}</strong></div>
          <small>Descuenta del disponible lo que todavía falta separar para {monthLabel(month)}.</small>
        </div>
      </section>
      <section className="panel report-block report-payments">
        <div className="report-line"><h2>Mis pagos planificados</h2><Link className="button neutral" to={'/planificar?mes=' + month + '&moneda=' + currency}>Ver planificación</Link></div>
        <small>Vencimientos del mes. El total de pagos planificados del resumen usa la fecha en que pagaste.</small>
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

function CategoryDetail({ name, accounts, query, kind, amount, share, count }: {
  name: string; accounts: Dashboard['accounts']; query: string; kind: Kind; amount: string; share: number; count: number;
}) {
  const [open, setOpen] = useState(false);
  const label = kind === 'INCOME' ? 'ingreso' : 'gasto';
  return <details className="report-category" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>
      <strong>{amount}</strong><b>{name}</b>
      <div className="report-track"><div className={kind === 'INCOME' ? 'available' : ''} style={{ width: share + '%' }} /></div>
      <div className="report-line"><small>{count} {label}{count === 1 ? '' : 's'}</small><small>{share.toLocaleString('es-AR')} %</small></div>
    </summary>
    {open && <CategoryMovements query={query} accounts={accounts} name={name} />}
  </details>;
}

function CategoryMovements({ query, accounts, name }: { query: string; accounts: Dashboard['accounts']; name: string }) {
  const [pages, setPages] = useState<Cursor[]>([]);
  const [retry, setRetry] = useState(0);
  const cursor = pages.at(-1);
  const params = new URLSearchParams(query);
  if (cursor) {
    params.set('beforeId', cursor.id);
    params.set('beforeDate', cursor.date);
  }
  const result = useResource<MovementPage>('/transactions?' + params, retry);
  if (!result?.data) return <Notice error={result?.error} retry={() => setRetry(value => value + 1)} />;
  const { items, next } = result.data;
  return <>
    {items.map(item => <div className="report-line report-payment" key={item.id}>
      <div><b>{item.description || name}</b>
        <small>{shortDate(item.date)} · {accounts.find(account => account.id === item.accountId)?.name ?? 'Cuenta no disponible'}</small>
      </div>
      <strong>{money(item.amountMinor, item.currency)}</strong>
    </div>)}
    {(cursor || next) && <div className="report-line">
      {cursor && <button className="button neutral" onClick={() => setPages(pages.slice(0, -1))}>Anterior</button>}
      {next && <button className="button neutral" onClick={() => setPages([...pages, next])}>Siguiente</button>}
    </div>}
  </>;
}
