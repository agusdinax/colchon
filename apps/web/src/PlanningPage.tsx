import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { parseMinor } from '../../../packages/domain/money.js';
import { api, localDate, message, minorInput, money, monthLabel, shortDate, useResource } from './client';
import { CurrencyOptions } from './forms';
import { invitationStatus, SharedPlanningPanel, SharePlanDialog } from './PlanningSharing';
import { PlannedPaymentCard } from './PlannedPaymentCard';
import { PartPaymentDialog } from './PartPaymentDialog';
import { Icon } from './icons';
import { Empty, Modal, Notice } from './ui';
import type { Account, Category, Currency, PlannedMonth, PlannedPayment, PlanningAlerts, PlanningStatus, User } from './types';

function adjacentMonth(month: string, change: number) {
  const value = new Date(month + '-01T00:00:00Z');
  value.setUTCMonth(value.getUTCMonth() + change);
  return value.toISOString().slice(0, 7);
}

const MONTHS = Array.from({ length: 12 }, (_, index) => {
  const code = String(index + 1).padStart(2, '0');
  const label = new Intl.DateTimeFormat('es-AR', { month: 'long', timeZone: 'UTC' }).format(new Date('2000-' + code + '-01T00:00:00Z'));
  return { code, label };
});
const YEARS = Array.from({ length: 100 }, (_, index) => String(2000 + index));

const PAYMENT_FILTERS = [
  ['todos', 'Todos'],
  ['pendientes', 'Pendientes'],
  ['pagados', 'Pagados'],
  ['cancelados', 'Cancelados'],
] as const;

function paymentGroup(item: PlannedPayment) {
  if (item.status === 'CANCELLED') return 'cancelados';
  return item.status === 'PAID' && (!item.shared || item.otherPaidDate) ? 'pagados' : 'pendientes';
}

function otherStatus(item: PlannedPayment, today: string): PlanningStatus {
  if (item.status === 'CANCELLED') return 'CANCELLED';
  if (item.otherPaidDate) return 'PAID';
  return item.dueDate < today ? 'OVERDUE' : 'PENDING';
}

export function PlanningNotices({ revision, retry }: { revision: number; retry: () => void }) {
  const resource = useResource<PlanningAlerts>('/planning/alerts', revision);
  if (!resource?.data) return <Notice error={resource?.error} retry={retry} />;
  const { items, total } = resource.data;
  return <section className="panel tile-panel planning-notices">
    <header className="section-head">
      <h2><Icon name="bell" size={20} /> Avisos de pago</h2>
      <Link className="text-button" to="/planificar">Planificar <Icon name="arrow" size={16} /></Link>
    </header>
    {items.length ? <>
      <ul className="alert-list">
        {items.map(item => <li key={item.id}>
          <Link to={'/planificar?mes=' + item.dueDate.slice(0, 7) + '&moneda=' + item.currency}>
            <span><strong>{item.name}</strong><small>{item.status === 'OVERDUE' ? 'Venció el ' : 'Vence el '}{shortDate(item.dueDate)}</small></span>
            <b>{money(item.shareMinor, item.currency)}</b>
          </Link>
        </li>)}
      </ul>
      {total > items.length && <p className="muted">{total - items.length} avisos más en tu planificación.</p>}
    </> : <p className="muted">No tenés vencimientos para recordar hoy.</p>}
  </section>;
}

export function PlanningPage({ user, accounts, categories, revision, refresh }: {
  user: User; accounts: Account[]; categories: Category[]; revision: number; refresh: () => void;
}) {
  const today = localDate(user.timeZone);
  const [params, setParams] = useSearchParams();
  const selectedMonth = params.get('mes') ?? '';
  const selectedCurrency = params.get('moneda');
  const selectedFilter = PAYMENT_FILTERS.find(([value]) => value === params.get('filtro'))?.[0] ?? 'todos';
  const month = /^20\d{2}-(0[1-9]|1[0-2])$/.test(selectedMonth) ? selectedMonth : today.slice(0, 7);
  const currency = selectedCurrency === 'ARS' || selectedCurrency === 'USD' || selectedCurrency === 'USDT' ? selectedCurrency : user.currency;
  const resource = useResource<PlannedPayment[]>('/planning/payments?month=' + month, revision);
  const [monthsRevision, setMonthsRevision] = useState(0);
  const plannedMonths = useResource<PlannedMonth[]>('/planning/months', revision + monthsRevision);
  const [active, setActive] = useState<{ mode: 'edit' | 'pay' | 'share' | 'other'; payment?: PlannedPayment }>();
  const items = resource?.data?.filter(item => item.currency === currency);
  const visible = items?.filter(item => selectedFilter === 'todos' || paymentGroup(item) === selectedFilter);
  const pending = items?.filter(item => item.status === 'PENDING' || item.status === 'OVERDUE') ?? [];
  const paid = items?.filter(item => item.status === 'PAID') ?? [];
  const sum = (records: PlannedPayment[]) => records.reduce((total, item) => total + BigInt(item.shareMinor), 0n).toString();

  function openMonth(mes: string, moneda = currency) {
    setParams({ mes, moneda });
  }
  function filterPayments(filter: string) {
    setParams({ mes: month, moneda: currency, ...(filter === 'todos' ? {} : { filtro: filter }) }, { replace: true });
  }
  function openPlannedMonth(mes: string) {
    const available = plannedMonths?.data?.find(item => item.month === mes)?.currencies ?? [];
    openMonth(mes, available.includes(currency) ? currency : available[0] ?? currency);
  }
  function close() { setActive(undefined); }
  function done(payment?: PlannedPayment) {
    if (payment) {
      const next = new URLSearchParams({ mes: payment.dueDate.slice(0, 7), moneda: payment.currency });
      if (paymentGroup(payment) === selectedFilter) next.set('filtro', selectedFilter);
      setParams(next);
    }
    refresh();
    close();
  }

  return <>
    <header className="page-heading">
      <div><h1>Planificar</h1><p>Organizá qué tenés que pagar y cuánto te toca en {monthLabel(month)}.</p></div>
      <button className="button primary" onClick={() => setActive({ mode: 'edit' })}><Icon name="plus" size={19} /> Planificar gasto</button>
    </header>
    <div className="filters planning-filters">
      <div className="planner-month-control">
        <button type="button" className="icon-button previous-month" aria-label="Mes anterior" disabled={month === '2000-01'}
          onClick={() => openMonth(adjacentMonth(month, -1))}><Icon name="chevron" size={18} /></button>
        <label className="compact-control">
          <select aria-label="Mes de planificación" value={month.slice(5)} onChange={event => openMonth(month.slice(0, 5) + event.target.value)}>
            {MONTHS.map(item => <option key={item.code} value={item.code}>{item.label}</option>)}
          </select>
        </label>
        <label className="compact-control">
          <select aria-label="Año de planificación" value={month.slice(0, 4)} onChange={event => openMonth(event.target.value + month.slice(4))}>
            {YEARS.map(year => <option key={year}>{year}</option>)}
          </select>
        </label>
        <button type="button" className="icon-button" aria-label="Mes siguiente" disabled={month === '2099-12'}
          onClick={() => openMonth(adjacentMonth(month, 1))}><Icon name="chevron" size={18} /></button>
      </div>
      {month !== today.slice(0, 7) && <button className="button neutral" onClick={() => setParams({ mes: today.slice(0, 7), moneda: currency })}>Este mes</button>}
      <label className="compact-control"><select aria-label="Moneda de planificación" value={currency}
        onChange={event => setParams({ mes: month, moneda: event.target.value })}><CurrencyOptions /></select></label>
      {Boolean(plannedMonths?.data?.length) && <label className="compact-control planned-month-shortcut">
        <select aria-label="Meses con gastos planificados" value="" onChange={event => event.target.value && openPlannedMonth(event.target.value)}>
          <option value="">Ir a un mes con gastos</option>
          {plannedMonths?.data?.map(item => <option key={item.month} value={item.month}>{monthLabel(item.month)}</option>)}
        </select>
      </label>}
    </div>
    {!items ? <Notice error={resource?.error} retry={refresh} /> : <>
      <section className="planning-summary" aria-label="Resumen de planificación">
        <article className="panel stat"><span className="tile lavender"><Icon name="calendar" /></span><span>Mi parte del mes</span><strong>{money(sum([...pending, ...paid]), currency)}</strong></article>
        <article className="panel stat"><span className="tile lavender"><Icon name="bell" /></span><span>Me falta pagar</span><strong>{money(sum(pending), currency)}</strong></article>
        <article className="panel stat"><span className="tile lime"><Icon name="wallet" /></span><span>Ya pagué</span><strong>{money(sum(paid), currency)}</strong></article>
      </section>
      <section className="panel tile-panel planning-list">
        <header className="planning-list-head">
          <h2>Gastos del mes</h2>
          {items.length > 0 && <div className="payment-list-filters" role="group" aria-label="Filtrar gastos del mes">
            {PAYMENT_FILTERS.map(([value, label]) => <button type="button" key={value} aria-pressed={selectedFilter === value}
              onClick={() => filterPayments(value)}>{label}</button>)}
          </div>}
        </header>
        {visible?.length ? <ul className="payment-card-list">{visible.map(item => {
          const canPay = item.status === 'PENDING' || item.status === 'OVERDUE';
          const canShare = item.invitation || (item.shared && item.status !== 'CANCELLED');
          const canMarkOther = item.shared && item.status !== 'CANCELLED';
          return <PlannedPaymentCard key={item.id} name={item.name} description={item.description}
            currency={item.currency} totalMinor={item.totalMinor} dueDate={item.dueDate}
            parts={[
              { label: 'Mi parte', amountMinor: item.shared ? item.shareMinor : undefined, status: item.status, paidDate: item.paidDate },
              ...(item.shared ? [{
                label: item.payWith || 'Otra parte', amountMinor: item.otherMinor,
                status: otherStatus(item, today), paidDate: item.otherPaidDate,
              }] : []),
            ]}
            details={(item.invitation || (item.alert && item.status !== 'OVERDUE')) && <>
              {item.invitation && <small><Icon name="share" size={13} /> {invitationStatus[item.invitation.state]}</small>}
              {item.alert && item.status !== 'OVERDUE' && <small className="payment-alert"><Icon name="bell" size={14} /> Aviso activo</small>}
            </>}
            actions={(canPay || canShare || canMarkOther) && <>
              {canPay && <button className="button primary" onClick={() => setActive({ mode: 'pay', payment: item })}>
                Registrar pago<span className="sr-only"> de {item.name}</span>
              </button>}
              {canMarkOther && <button className="button neutral" onClick={() => setActive({ mode: 'other', payment: item })}
                aria-label={(item.otherPaidDate ? 'Cambiar estado de la otra parte de ' : 'Marcar otra parte como pagada de ') + item.name}>
                {item.otherPaidDate ? 'Editar su pago' : 'Pagó su parte'}
              </button>}
              <div className="payment-card-tools">
                {canShare && <button className="icon-button" aria-label={'Compartir ' + item.name} title="Compartir"
                  onClick={() => setActive({ mode: 'share', payment: item })}><Icon name="share" size={18} /></button>}
                {canPay && <button className="icon-button" aria-label={'Editar ' + item.name} title="Editar"
                  onClick={() => setActive({ mode: 'edit', payment: item })}><Icon name="edit" size={18} /></button>}
              </div>
            </>} />;
        })}</ul> : items.length > 0
          ? <Empty title="No hay gastos con ese estado" details="Probá con otro filtro."
            action={<button className="button neutral" onClick={() => filterPayments('todos')}>Ver todos</button>} />
          : <Empty title="Todavía no hay gastos planificados" details="Agregá lo que tenés que pagar este mes y cuándo vence."
            action={<button className="button neutral" onClick={() => setActive({ mode: 'edit' })}><Icon name="plus" size={18} /> Agregar gasto</button>} />}
      </section>
    </>}
    <SharedPlanningPanel month={month} currency={currency} today={today} revision={revision}
      showMonth={(mes, moneda) => { openMonth(mes, moneda); setMonthsRevision(value => value + 1); }} />
    {active?.mode === 'other' && active.payment && <PartPaymentDialog name={active.payment.name}
      path={'/planning/payments/' + active.payment.id + '/other-payment'} paidDate={active.payment.otherPaidDate}
      today={today} own={false} close={close} done={() => done()} />}
    {active?.mode === 'share' && active.payment && <SharePlanDialog payment={active.payment} close={close} refresh={refresh} />}
    {active?.mode === 'edit' && <PlanForm original={active.payment} date={month === today.slice(0, 7) ? today : month + '-01'} currency={currency} close={close} done={done} />}
    {active?.mode === 'pay' && active.payment && <PayForm payment={active.payment} today={today} accounts={accounts} categories={categories} close={close} done={done} />}
  </>;
}

function PlanForm({ original, date, currency, close, done }: {
  original?: PlannedPayment; date: string; currency: Currency; close: () => void; done: (payment?: PlannedPayment) => void;
}) {
  const [shared, setShared] = useState(original?.shared ?? false);
  const [splitMode, setSplitMode] = useState(original?.splitMode ?? 'EQUAL');
  const [otherAmount, setOtherAmount] = useState(original?.splitMode === 'CUSTOM' && original.otherMinor !== undefined
    ? minorInput(original.otherMinor, original.currency) : '');
  const [chosenCurrency, setCurrency] = useState(original?.currency ?? currency);
  const [amount, setAmount] = useState(original ? minorInput(original.totalMinor, original.currency) : '');
  const [reminder, setReminder] = useState(original?.reminderDays ?? 3);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [cancel, setCancel] = useState(false);
  const minor = parseMinor(amount, chosenCurrency);
  const isCustom = shared && splitMode === 'CUSTOM';
  const customAmount = isCustom ? parseMinor(otherAmount, chosenCurrency) : null;
  const otherMinor = minor && shared ? (isCustom ? customAmount : Math.floor(minor / 2)) : null;
  const validSplit = minor !== null && otherMinor !== null && otherMinor > 0 && otherMinor < minor;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (!minor) return setError('Ingresá un importe mayor a cero con los decimales de la moneda elegida.');
    if (shared && !validSplit) return setError('La parte de la otra persona debe ser mayor a cero y menor al total.');
    setBusy(true);
    setError('');
    try {
      const data = {
        name: form.get('name'), description: form.get('description'), totalMinor: minor, currency: chosenCurrency, shared,
        payWith: form.get('payWith') ?? '', dueDate: form.get('dueDate'), reminderDays: reminder,
        otherMinor: isCustom ? customAmount : undefined,
      };
      const payment = await api<PlannedPayment>('/planning/payments' + (original ? '/' + original.id : ''), {
        method: original ? 'PATCH' : 'POST', data
      });
      done(payment);
    } catch (error) { setError(message(error)); }
    finally { setBusy(false); }
  }

  async function cancelPayment() {
    if (!original) return;
    setBusy(true);
    setError('');
    try {
      await api('/planning/payments/' + original.id, { method: 'DELETE' });
      done();
    } catch (error) { setError(message(error)); }
    finally { setBusy(false); }
  }

  return <Modal title={original ? 'Editar gasto planificado' : 'Planificar gasto'} close={() => !busy && close()}>
    {cancel ? <div className="form-stack">
      <p>¿Querés cancelar {original?.name}? Se quitará del total pendiente.</p>
      {error && <p className="notice error" role="alert">{error}</p>}
      <button className="button danger" disabled={busy} onClick={cancelPayment}>Sí, cancelar gasto</button>
      <button className="button neutral" disabled={busy} onClick={() => setCancel(false)}>Volver</button>
    </div> : <form className="form-stack" onSubmit={submit}>
      <label>Qué tenés que pagar<input name="name" required maxLength={120} placeholder="Ej. Alquiler" defaultValue={original?.name} autoFocus /></label>
      <label>Descripción <small>Opcional</small><textarea name="description" rows={2} maxLength={500}
        placeholder="Ej. Incluye expensas" defaultValue={original?.description} /></label>
      <div className="planning-form-row">
        <label>Importe total<input inputMode="decimal" required maxLength={21} placeholder="0,00" value={amount} onChange={event => setAmount(event.target.value)} /></label>
        <label>Moneda<select aria-label="Moneda" value={chosenCurrency} onChange={event => setCurrency(event.target.value as Currency)}><CurrencyOptions /></select></label>
      </div>
      <label>Fecha de vencimiento<input type="date" name="dueDate" required min="2000-01-01" max="2099-12-31" defaultValue={original?.dueDate ?? date} /></label>
      <label>Cuándo avisarte<select aria-label="Cuándo avisarte" value={reminder} onChange={event => setReminder(Number(event.target.value))}>
        <option value={0}>El día del vencimiento</option><option value={1}>Un día antes</option><option value={3}>Tres días antes</option><option value={7}>Siete días antes</option>
      </select></label>
      <label className="check-label"><input type="checkbox" checked={shared} onChange={event => setShared(event.target.checked)} /> Dividir este gasto</label>
      {shared && <>
        <label>Cómo se divide<select aria-label="Cómo se divide" value={splitMode} onChange={event => setSplitMode(event.target.value as 'EQUAL' | 'CUSTOM')}>
          <option value="EQUAL">Mitad y mitad (50/50)</option><option value="CUSTOM">Importe personalizado</option>
        </select></label>
        {isCustom && <label>Cuánto paga la otra persona<input inputMode="decimal" required maxLength={21} placeholder="0,00"
          value={otherAmount} onChange={event => setOtherAmount(event.target.value)} /></label>}
        <label>Con quién <small>Opcional</small><input name="payWith" maxLength={80} defaultValue={original?.payWith} /></label>
        {validSplit && <p className="notice">Mi parte <strong>{money(minor - otherMinor, chosenCurrency)}</strong> · Otra parte <strong>{money(otherMinor, chosenCurrency)}</strong></p>}
        <small>Si invitás a otra cuenta, podrá ver el gasto y su descripción.</small></>}
      {error && <p className="notice error" role="alert">{error}</p>}
      <button className="button primary stretch" disabled={busy}>{busy ? 'Guardando…' : 'Guardar gasto planificado'}</button>
      {original && <button type="button" className="text-button danger-text" disabled={busy} onClick={() => { setError(''); setCancel(true); }}>Cancelar este gasto</button>}
    </form>}
  </Modal>;
}

function PayForm({ payment, today, accounts, categories, close, done }: {
  payment: PlannedPayment; today: string; accounts: Account[]; categories: Category[];
  close: () => void; done: (payment: PlannedPayment) => void;
}) {
  const matchingAccounts = accounts.filter(item => item.currency === payment.currency);
  const expenses = categories.filter(item => item.kind === 'EXPENSE');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const data = Object.fromEntries(new FormData(event.currentTarget));
      done(await api<PlannedPayment>('/planning/payments/' + payment.id + '/pay', { method: 'POST', data }));
    } catch (error) { setError(message(error)); }
    finally { setBusy(false); }
  }

  return <Modal title="Registrar pago realizado" close={() => !busy && close()}>
    <form className="form-stack" onSubmit={submit}>
      <p>Vas a registrar <strong>{money(payment.shareMinor, payment.currency)}</strong> de {payment.name} como gasto{payment.shared ? ' por tu parte' : ''}.</p>
      {matchingAccounts.length ? <>
        <label>Cuenta<select aria-label="Cuenta" name="accountId" required>{matchingAccounts.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Categoría<select aria-label="Categoría" name="categoryId" required defaultValue=""><option value="">Elegí una categoría</option>
          {expenses.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Fecha del pago<input type="date" name="date" required min="2000-01-01" max={today} defaultValue={today} /></label>
        {error && <p className="notice error" role="alert">{error}</p>}
        <button className="button primary stretch" disabled={busy}>{busy ? 'Guardando…' : 'Confirmar pago'}</button>
      </> : <p className="notice">Para registrar el pago, creá primero una cuenta en {payment.currency}. <Link className="text-button" onClick={close} to="/cuentas">Ir a Cuentas</Link></p>}
    </form>
  </Modal>;
}
