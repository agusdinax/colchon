import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { parseMinor } from '../../../packages/domain/money.js';
import { api, localDate, message, minorInput, money, monthLabel, shortDate, useResource } from './client';
import { CurrencyOptions } from './forms';
import { invitationStatus, SharedPlanningPanel, SharePlanDialog } from './PlanningSharing';
import { PlannedPaymentCard } from './PlannedPaymentCard';
import { INVALID_SPLIT_MESSAGE, PaymentSplitFields, usePaymentSplit } from './PaymentSplitFields';
import { PaymentHistory } from './PaymentHistory';
import { PayForm } from './PayForm';
import { ReservePaymentForm } from './ReservePaymentForm';
import { MonthPicker } from './MonthPicker';
import { PartPaymentDialog } from './PartPaymentDialog';
import { Icon } from './icons';
import { Empty, Modal, Notice } from './ui';
import type { Account, Category, Currency, PlannedPayment, PlanningAlerts, PlanningStatus, SharedPlanning, User } from './types';

const PAYMENT_FILTERS = [
  ['todos', 'Todos'],
  ['pendientes', 'Pendientes'],
  ['pagados', 'Pagados'],
  ['cancelados', 'Cancelados'],
] as const;

function nextDueDate(date: string) {
  const [year, month, day] = date.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(day, lastDay))).toISOString().slice(0, 10);
}

function paymentGroup(item: PlannedPayment) {
  if (item.status === 'CANCELLED') return 'cancelados';
  return item.status === 'PAID' && (!item.shared || item.otherPaidMinor === item.otherMinor) ? 'pagados' : 'pendientes';
}

function otherStatus(item: PlannedPayment, today: string): PlanningStatus {
  if (item.status === 'CANCELLED') return 'CANCELLED';
  if (item.otherPaidDate && item.otherPaidMinor === item.otherMinor) return 'PAID';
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
  const targetId = params.get('pago');
  const selectedFilter = PAYMENT_FILTERS.find(([value]) => value === params.get('filtro'))?.[0] ?? 'todos';
  const month = /^20\d{2}-(0[1-9]|1[0-2])$/.test(selectedMonth) ? selectedMonth : today.slice(0, 7);
  const currency = selectedCurrency === 'ARS' || selectedCurrency === 'USD' || selectedCurrency === 'USDT' ? selectedCurrency : user.currency;
  const [planRevision, setPlanRevision] = useState(0);
  const resource = useResource<PlannedPayment[]>('/planning/payments?month=' + month, revision + planRevision);
  const [sharedRevision, setSharedRevision] = useState(0);
  const sharedMonth = useResource<SharedPlanning>('/planning/shared?month=' + month, revision + sharedRevision, 15_000);
  const [active, setActive] = useState<{ mode: 'duplicate' | 'edit' | 'pay' | 'reserve' | 'share' | 'other' | 'history'; payment?: PlannedPayment }>();
  const items = resource?.data?.filter(item => item.currency === currency);
  const visible = items?.filter(item => selectedFilter === 'todos' || paymentGroup(item) === selectedFilter);
  const pending = items?.filter(item => item.status === 'PENDING' || item.status === 'OVERDUE') ?? [];
  const recorded = items?.filter(item => item.status !== 'CANCELLED') ?? [];
  const received = sharedMonth?.data?.accepted.filter(item => item.currency === currency && item.ownerStatus !== 'CANCELLED') ?? [];
  const amounts = [
    ...recorded,
    ...received.map(item => ({ ...item, paidMinor: item.otherPaidMinor ?? 0 })),
  ];
  const sum = (amount: (item: typeof amounts[number]) => number) =>
    amounts.reduce((total, item) => total + BigInt(amount(item)), 0n).toString();

  useEffect(() => {
    if (targetId && resource?.data) document.getElementById('pago-' + targetId)?.scrollIntoView({ block: 'nearest' });
  }, [targetId, resource?.data]);

  function openMonth(mes: string, moneda = currency) {
    setParams({ mes, moneda });
  }
  function filterPayments(filter: string) {
    setParams({ mes: month, moneda: currency, ...(filter === 'todos' ? {} : { filtro: filter }) }, { replace: true });
  }
  function close() { setActive(undefined); }
  function showSavedPayment(payment: PlannedPayment) {
    const next = new URLSearchParams({ mes: payment.dueDate.slice(0, 7), moneda: payment.currency });
    if (paymentGroup(payment) === selectedFilter) next.set('filtro', selectedFilter);
    setParams(next);
  }
  function done(payment?: PlannedPayment) {
    if (payment) showSavedPayment(payment);
    refresh();
    close();
  }
  function reserveSavedPayment(payment: PlannedPayment) {
    showSavedPayment(payment);
    setPlanRevision(value => value + 1);
    setActive({ mode: 'reserve', payment });
  }

  return <>
    <header className="page-heading">
      <div><h1>Planificar</h1><p>Organizá qué tenés que pagar y cuánto te toca en {monthLabel(month)}.</p></div>
      <button className="button primary" onClick={() => setActive({ mode: 'edit' })}><Icon name="plus" size={19} /> Planificar gasto</button>
    </header>
    <div className="filters planning-filters">
      <MonthPicker month={month} choose={openMonth} monthLabel="Mes de planificación" yearLabel="Año de planificación" />
      {month !== today.slice(0, 7) && <button className="button neutral" onClick={() => setParams({ mes: today.slice(0, 7), moneda: currency })}>Este mes</button>}
      <label className="compact-control"><select aria-label="Moneda de planificación" value={currency}
        onChange={event => setParams({ mes: month, moneda: event.target.value })}><CurrencyOptions /></select></label>
    </div>
    {!items ? <Notice error={resource?.error} retry={refresh} /> : <>
      {sharedMonth?.data ? <section className="planning-summary" aria-label="Resumen de planificación">
        <article className="panel stat"><span className="tile lavender"><Icon name="calendar" /></span><span>Total del mes</span><strong>{money(sum(item => item.totalMinor), currency)}</strong></article>
        <article className="panel stat">
          <span className="tile lavender"><Icon name="wallet" /></span><span>Mi total</span>
          <strong>{money(sum(item => item.shareMinor), currency)}</strong>
        </article>
        <article className="panel stat">
          <span className="tile lavender"><Icon name="share" /></span><span>Parte de los demás</span>
          <strong>{money(sum(item => item.totalMinor - item.shareMinor), currency)}</strong>
        </article>
        <article className="panel stat">
          <span className="tile lime"><Icon name="bell" /></span><span>Me falta pagar</span>
          <strong>{money(sum(item => Math.max(0, item.shareMinor - item.paidMinor)), currency)}</strong>
          <small>Ya pagué {money(sum(item => item.paidMinor), currency)}</small>
          <small>Reservado {money(sum(item => item.reservation?.amountMinor ?? 0), currency)}</small>
          <small>Falta separar {money(sum(item => Math.max(0, item.shareMinor - item.paidMinor - (item.reservation?.amountMinor ?? 0))), currency)}</small>
        </article>
      </section> : <Notice error={sharedMonth?.error} retry={() => setSharedRevision(value => value + 1)} />}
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
          const canDuplicate = !item.dueDate.startsWith('2099-12') && item.statementMonth !== '2099-12';
          const canShare = item.invitation || (item.shared && item.status !== 'CANCELLED');
          const canMarkOther = item.shared && item.status !== 'CANCELLED';
          return <PlannedPaymentCard key={item.id} id={'pago-' + item.id} highlighted={targetId === item.id} name={item.name} description={item.description}
            currency={item.currency} totalMinor={item.totalMinor} dueDate={item.dueDate}
            parts={[
              {
                label: 'Mi parte', amountMinor: item.shared ? item.shareMinor : undefined,
                status: item.status, paidDate: item.paidDate, paidMinor: item.paidMinor,
                reservation: item.reservation && { ...item.reservation, accountName: accounts.find(account => account.id === item.reservation?.accountId)?.name },
              },
              ...(item.shared ? [{
                label: item.payWith || 'Otra parte', amountMinor: item.otherMinor,
                status: otherStatus(item, today), paidDate: item.otherPaidDate, paidMinor: item.otherPaidMinor,
              }] : []),
            ]}
            details={(item.cardId || item.invitation || (item.alert && item.status !== 'OVERDUE')) && <>
              {item.cardId && <Link className="card-statement-link" to={'/tarjetas?mes=' + item.statementMonth}>
                <Icon name="card" size={14} /> Resumen de tarjeta
              </Link>}
              {item.invitation && <small><Icon name="share" size={13} /> {invitationStatus[item.invitation.state]}</small>}
              {item.alert && item.status !== 'OVERDUE' && <small className="payment-alert"><Icon name="bell" size={14} /> Aviso activo</small>}
            </>}
            actions={(canDuplicate || canPay || canShare || canMarkOther || item.paidMinor > 0) && <>
              {canPay && <button className="button primary" onClick={() => setActive({ mode: 'pay', payment: item })}>
                Registrar pago<span className="sr-only"> de {item.name}</span>
              </button>}
              {canPay && <button className="button neutral" onClick={() => setActive({ mode: 'reserve', payment: item })}>
                {item.reservation ? 'Editar reserva' : 'Reservar plata'}<span className="sr-only"> de {item.name}</span>
              </button>}
              {item.paidMinor > 0 && <button className="button neutral" onClick={() => setActive({ mode: 'history', payment: item })}>
                Editar mis pagos<span className="sr-only"> de {item.name}</span>
              </button>}
              {canMarkOther && <button className="button neutral" onClick={() => setActive({ mode: 'other', payment: item })}
                aria-label={(item.otherPaidDate ? 'Cambiar estado de la otra parte de ' : 'Marcar otra parte como pagada de ') + item.name}>
                {item.otherPaidDate ? 'Editar su pago' : 'Pagó su parte'}
              </button>}
              {canDuplicate && <button className="button neutral" onClick={() => setActive({ mode: 'duplicate', payment: item })}>
                <Icon name="calendar" size={16} /> Duplicar al mes siguiente<span className="sr-only"> {item.name}</span>
              </button>}
              <div className="payment-card-tools">
                {canShare && <button className="icon-button" aria-label={'Compartir ' + item.name} title="Compartir"
                  onClick={() => setActive({ mode: 'share', payment: item })}><Icon name="share" size={18} /></button>}
                {item.status !== 'CANCELLED' && <button className="icon-button" aria-label={'Editar ' + item.name} title="Editar"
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
    <SharedPlanningPanel today={today} revision={revision} accounts={accounts} categories={categories}
      refreshSummary={() => setSharedRevision(value => value + 1)}
      showMonth={(mes, moneda, pago) => setParams({ mes, moneda, ...(pago ? { pago } : {}) })} />
    {active?.mode === 'history' && active.payment && <PaymentHistory payment={active.payment}
      path={'/planning/payments/' + active.payment.id + '/receipts'} accounts={accounts} categories={categories}
      today={today} close={close} done={removed => {
        if (removed && selectedFilter === 'pagados') filterPayments('pendientes');
        done();
      }} />}
    {active?.mode === 'other' && active.payment && <PartPaymentDialog name={active.payment.name}
      path={'/planning/payments/' + active.payment.id + '/other-payment'} paidDate={active.payment.otherPaidDate}
      today={today} own={false} currency={active.payment.currency} totalMinor={active.payment.otherMinor ?? 0}
      paidMinor={active.payment.otherPaidMinor ?? 0} close={close} done={() => done()} />}
    {active?.mode === 'share' && active.payment && <SharePlanDialog payment={active.payment} close={close} refresh={refresh} />}
    {active?.mode === 'duplicate' && active.payment && <PlanForm template={active.payment}
      date={nextDueDate(active.payment.dueDate)} currency={currency} close={close} done={done} />}
    {active?.mode === 'edit' && <PlanForm original={active.payment} date={month === today.slice(0, 7) ? today : month + '-01'}
      currency={currency} close={close} done={done} reserve={reserveSavedPayment} />}
    {active?.mode === 'pay' && active.payment && <PayForm payment={active.payment} path={'/planning/payments/' + active.payment.id + '/pay'} today={today} accounts={accounts} categories={categories} close={close} done={done} />}
    {active?.mode === 'reserve' && active.payment && <ReservePaymentForm name={active.payment.name} currency={active.payment.currency}
      pending={active.payment.shareMinor - active.payment.paidMinor} reservation={active.payment.reservation}
      path={'/planning/payments/' + active.payment.id + '/reservation'} close={close} done={() => done()} />}
  </>;
}

export function PlanForm({ original, template, date, currency, close, done, reserve, startDivided }: {
  original?: PlannedPayment; template?: PlannedPayment; startDivided?: boolean; date: string; currency: Currency; close: () => void; done: (payment?: PlannedPayment) => void;
  reserve?: (payment: PlannedPayment) => void;
}) {
  const initial = original ?? template;
  const statementMonth = template?.cardId && template.statementMonth
    ? nextDueDate(template.statementMonth + '-01').slice(0, 7) : undefined;
  const [chosenCurrency, setCurrency] = useState(initial?.currency ?? currency);
  const [amount, setAmount] = useState(initial ? minorInput(initial.shared && initial.splitMode === 'CUSTOM' ? initial.shareMinor : initial.totalMinor, initial.currency) : '');
  const [reminder, setReminder] = useState(initial?.reminderDays ?? 3);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [cancel, setCancel] = useState(false);
  const settled = original?.status === 'PAID';
  const minor = parseMinor(amount, chosenCurrency);
  const split = usePaymentSplit(minor, chosenCurrency, initial, startDivided);
  const myShare = split.shared ? split.shares?.mine : minor;
  const excess = original?.reservation && myShare && chosenCurrency === original.currency
    ? original.reservation.amountMinor - Math.max(0, myShare - original.paidMinor) : 0;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (!minor) return setError('Ingresá un importe mayor a cero con los decimales de la moneda elegida.');
    if (!split.valid) return setError(INVALID_SPLIT_MESSAGE);
    setBusy(true);
    setError('');
    try {
      const data = {
        description: form.get('description'),
        ...split.fields(form), dueDate: form.get('dueDate'), reminderDays: reminder,
      };
      const payment = statementMonth && template
        ? await api<PlannedPayment>('/cards/' + template.cardId + '/statements', {
            method: 'POST', data: { ...data, statementMonth },
          })
        : await api<PlannedPayment>('/planning/payments' + (original ? '/' + original.id : ''), {
            method: original ? 'PATCH' : 'POST', data: { ...data, name: form.get('name'), currency: chosenCurrency },
          });
      if (reserve && (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'reserve') reserve(payment);
      else done(payment);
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

  return <Modal title={template ? 'Duplicar al mes siguiente' : original ? 'Editar gasto planificado' : 'Planificar gasto'} close={() => !busy && close()}>
    {cancel ? <div className="form-stack">
      <p>¿Querés cancelar {original?.name}? Se quitará del total pendiente.</p>
      {error && <p className="notice error" role="alert">{error}</p>}
      <button className="button danger" disabled={busy} onClick={cancelPayment}>Sí, cancelar gasto</button>
      <button className="button neutral" disabled={busy} onClick={() => setCancel(false)}>Volver</button>
    </div> : <form className="form-stack" onSubmit={submit}>
      {statementMonth && <p>Resumen de {monthLabel(statementMonth)} · {template?.name}</p>}
      {template?.invitation && <small>Para invitar de nuevo a la otra persona, completá su correo.</small>}
      {!statementMonth && <label>Qué tenés que pagar<input name="name" required maxLength={120} placeholder="Ej. Alquiler" defaultValue={initial?.name} autoFocus /></label>}
      <label>Descripción <small>Opcional</small><textarea name="description" rows={2} maxLength={500}
        placeholder="Ej. Incluye expensas" defaultValue={initial?.description} /></label>
      <div className="planning-form-row">
        <label>{split.custom ? 'Cuánto pago yo' : 'Importe total'}<input inputMode="decimal" required disabled={settled} maxLength={21} placeholder="0,00" value={amount} onChange={event => setAmount(event.target.value)} /></label>
        <label>Moneda<select aria-label="Moneda" disabled={settled || Boolean(initial?.cardId)} value={chosenCurrency} onChange={event => setCurrency(event.target.value as Currency)}><CurrencyOptions /></select></label>
      </div>
      <label>Fecha de vencimiento<input type="date" name="dueDate" required min="2000-01-01" max="2099-12-31" defaultValue={original?.dueDate ?? date} /></label>
      <label>Cuándo avisarte<select aria-label="Cuándo avisarte" value={reminder} onChange={event => setReminder(Number(event.target.value))}>
        <option value={0}>El día del vencimiento</option><option value={1}>Un día antes</option><option value={3}>Tres días antes</option><option value={7}>Siete días antes</option>
      </select></label>
      {settled
        ? <><input type="hidden" name="payWith" value={original.payWith} /><small>Para corregir un importe registrado, entrá en Editar mis pagos.</small></>
        : <PaymentSplitFields split={split} currency={chosenCurrency} payWith={initial?.payWith} invitation={original?.invitation} />}
      {excess > 0 && <p className="notice">Al guardar, se liberarán {money(excess, chosenCurrency)} de la reserva.</p>}
      {error && <p className="notice error" role="alert">{error}</p>}
      <button className="button primary stretch" disabled={busy}>{busy ? 'Guardando…' : 'Guardar gasto planificado'}</button>
      {original && !settled && reserve && <button type="submit" className="button neutral" value="reserve" disabled={busy}>
        {original.reservation ? 'Guardar y editar reserva' : 'Guardar y reservar plata'}
      </button>}
      {original && !settled && <button type="button" className="text-button danger-text" disabled={busy} onClick={() => { setError(''); setCancel(true); }}>Cancelar este gasto</button>}
    </form>}
  </Modal>;
}

