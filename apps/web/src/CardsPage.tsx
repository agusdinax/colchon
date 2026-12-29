import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { parseMinor } from '../../../packages/domain/money.js';
import { api, localDate, message, money, monthLabel, shortDate, useResource } from './client';
import { CurrencyOptions } from './forms';
import { Icon } from './icons';
import { MonthPicker } from './MonthPicker';
import { INVALID_SPLIT_MESSAGE, PaymentSplitFields, usePaymentSplit } from './PaymentSplitFields';
import { PlanForm } from './PlanningPage';
import { invitationStatus, SharePlanDialog } from './PlanningSharing';
import { paymentStatusLabels } from './PlannedPaymentCard';
import { Empty, Modal, Notice } from './ui';
import type { CreditCard, CreditCardWithStatement, Currency, PlannedPayment, User } from './types';

type CardAction = { mode: 'card'; card?: CreditCard } | { mode: 'plan' | 'link'; card: CreditCard } | { mode: 'split' | 'share'; statement: PlannedPayment };

function whenDue(month: string, dueDay: number) {
  const [year, number] = month.split('-').map(Number);
  const days = new Date(Date.UTC(year, number, 0)).getUTCDate();
  return month + '-' + String(Math.min(days, dueDay)).padStart(2, '0');
}

function planLink(payment: PlannedPayment) {
  return '/planificar?' + new URLSearchParams({
    mes: payment.dueDate.slice(0, 7), moneda: payment.currency, pago: payment.id,
  });
}

export function CardsPage({ user, revision, refresh }: { user: User; revision: number; refresh: () => void }) {
  const [params, setParams] = useSearchParams();
  const selected = params.get('mes') ?? '';
  const month = /^20\d{2}-(0[1-9]|1[0-2])$/.test(selected) ? selected : localDate(user.timeZone).slice(0, 7);
  const resource = useResource<CreditCardWithStatement[]>('/cards?month=' + month, revision);
  const [action, setAction] = useState<CardAction>();
  const close = () => setAction(undefined);
  const done = () => { close(); refresh(); };

  return <>
    <header className="page-heading">
      <div>
        <Link className="text-button credit-card-back" to="/cuentas"><Icon name="chevron" size={15} /> Cuentas</Link>
        <h1>Tarjetas</h1>
        <p>Consultá cierres, vencimientos y resúmenes planificados.</p>
      </div>
      <button className="button primary" onClick={() => setAction({ mode: 'card' })}><Icon name="plus" size={18} /> Nueva tarjeta</button>
    </header>
    <div className="filters planning-filters">
      <MonthPicker month={month} choose={mes => setParams({ mes })} monthLabel="Mes del resumen" yearLabel="Año del resumen" />
    </div>
    {!resource?.data ? <Notice error={resource?.error} retry={refresh} /> : resource.data.length === 0
      ? <Empty title="Todavía no tenés tarjetas" details="Agregá una tarjeta para planificar el pago de su resumen." />
      : <div className="credit-card-grid">
        {resource.data.map(card => {
          const statement = card.statement;
          const active = statement && statement.status !== 'CANCELLED';
          return <article className="panel credit-card-panel" key={card.id}>
            <header className="credit-card-heading">
              <span className="tile lavender"><Icon name="card" /></span>
              <div><h2>{card.name}</h2><small>{[card.issuer, card.lastFour && ('•••• ' + card.lastFour), card.currency].filter(Boolean).join(' · ')}</small></div>
              <button className="icon-button" aria-label={'Editar ' + card.name} onClick={() => setAction({ mode: 'card', card })}><Icon name="edit" size={17} /></button>
            </header>
            {card.description && <p className="credit-card-description">{card.description}</p>}
            <dl className="credit-card-dates">
              <div><dt>Cierre habitual</dt><dd>Día {card.closingDay}</dd></div>
              <div><dt>Vencimiento habitual</dt><dd>Día {card.dueDay}</dd></div>
            </dl>
            <div className="credit-card-statement">
              <h3>Resumen de {monthLabel(month)}</h3>
              {active ? <>
                <div className="credit-card-total">
                  <strong>{money(statement.totalMinor, statement.currency)}</strong>
                  <span className={'payment-status payment-' + statement.status.toLowerCase()}>{(statement.shared && statement.status === 'PAID' ? 'Tu parte pagada' : paymentStatusLabels[statement.status])}</span>
                </div>
                {statement.shared && <p className="muted">Tu parte {money(statement.shareMinor, statement.currency)}
                  {statement.otherMinor !== undefined && ' · Otra parte ' + money(statement.otherMinor, statement.currency)}
                </p>}
                {statement.invitation && <p className="muted">{invitationStatus[statement.invitation.state]}</p>}
                <p className="muted">Vence el {shortDate(statement.dueDate)}{statement.paidDate ? ' · Pagado el ' + shortDate(statement.paidDate) : ''}</p>
                <div className="credit-card-actions">
                  <Link to={planLink(statement)} className="text-button">Ver en Planificar <Icon name="arrow" size={16} /></Link>
                  {statement.shared ? <button className="button neutral" onClick={() => setAction({ mode: 'share', statement })}>
                    <Icon name="share" size={17} /> Compartir resumen
                  </button> : statement.status !== 'PAID' && <button className="button neutral" onClick={() => setAction({ mode: 'split', statement })}>
                    Dividir resumen
                  </button>}
                </div>
              </> : <>
                {statement ? <p className="muted">El gasto anterior se canceló.</p> : <p className="muted">Falta planificar el pago de este resumen.</p>}
                <div className="credit-card-actions">
                  <button className="button primary" onClick={() => setAction({ mode: 'plan', card })}>Planificar resumen</button>
                  <button className="button neutral" onClick={() => setAction({ mode: 'link', card })}>Vincular gasto existente</button>
                </div>
              </>}
            </div>
          </article>;
        })}
      </div>}
    {action?.mode === 'card' && <CardForm card={action.card} currency={user.currency} close={close} done={done} />}
    {action?.mode === 'plan' && <StatementForm card={action.card} month={month} close={close} done={done} />}
    {action?.mode === 'link' && <LinkStatementForm card={action.card} month={month} close={close} done={done} />}
    {action?.mode === 'split' && <PlanForm original={action.statement} date={action.statement.dueDate}
      currency={action.statement.currency} startDivided close={close} done={done} />}
    {action?.mode === 'share' && <SharePlanDialog payment={action.statement} close={close} refresh={refresh} />}
  </>;
}

function CardForm({ card, currency, close, done }: {
  card?: CreditCard; currency: Currency; close: () => void; done: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const { name, description, issuer, lastFour, closingDay, dueDay, currency } = Object.fromEntries(form);
    const details = { name, description, issuer, lastFour, closingDay: Number(closingDay), dueDay: Number(dueDay) };
    setBusy(true);
    setError('');
    try {
      await api('/cards' + (card ? '/' + card.id : ''), {
        method: card ? 'PATCH' : 'POST', data: card ? details : { ...details, currency },
      });
      done();
    } catch (error) { setError(message(error)); }
    finally { setBusy(false); }
  }

  return <Modal title={card ? 'Editar tarjeta' : 'Nueva tarjeta'} close={() => !busy && close()}>
    <form className="form-stack" onSubmit={submit}>
      <label>Nombre<input name="name" required maxLength={64} defaultValue={card?.name} autoFocus /></label>
      <label>Descripción de la tarjeta <small>Opcional</small><textarea name="description" rows={2} maxLength={500}
        defaultValue={card?.description} placeholder="Ej. La uso para compras del hogar" /></label>
      <label>Emisor <small>Opcional</small><input name="issuer" maxLength={64} defaultValue={card?.issuer} /></label>
      <label>Últimos cuatro dígitos <small>Opcional</small><input name="lastFour" inputMode="numeric"
        pattern="[0-9]{4}" maxLength={4} autoComplete="off" defaultValue={card?.lastFour} /></label>
      {!card && <label>Moneda<select name="currency" defaultValue={currency}><CurrencyOptions /></select></label>}
      <div className="planning-form-row">
        <label>Día de cierre<input name="closingDay" type="number" min="1" max="31" required defaultValue={card?.closingDay} /></label>
        <label>Día de vencimiento<input name="dueDay" type="number" min="1" max="31" required defaultValue={card?.dueDay} /></label>
      </div>
      {error && <p className="notice error" role="alert">{error}</p>}
      <button className="button primary stretch" disabled={busy}>{busy ? 'Guardando…' : 'Guardar tarjeta'}</button>
    </form>
  </Modal>;
}

function StatementForm({ card, month, close, done }: {
  card: CreditCard; month: string; close: () => void; done: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [amount, setAmount] = useState('');
  const inputMinor = parseMinor(amount, card.currency);
  const split = usePaymentSplit(inputMinor, card.currency);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (!inputMinor) return setError('Ingresá un importe mayor a cero.');
    if (!split.valid) return setError(INVALID_SPLIT_MESSAGE);
    setBusy(true);
    setError('');
    try {
      await api('/cards/' + card.id + '/statements', { method: 'POST', data: {
        statementMonth: month, ...split.fields(form), dueDate: form.get('dueDate'),
        description: form.get('description'), reminderDays: Number(form.get('reminderDays')),
      } });
      done();
    } catch (error) { setError(message(error)); }
    finally { setBusy(false); }
  }

  return <Modal title="Planificar resumen" close={() => !busy && close()}>
    <form className="form-stack" onSubmit={submit}>
      <p>{card.name} · {monthLabel(month)}</p>
      <label>{split.custom ? 'Cuánto pago yo' : 'Importe total'} {card.currency}<input name="total" inputMode="decimal" required autoFocus placeholder="0,00" maxLength={21}
        value={amount} onChange={event => setAmount(event.target.value)} /></label>
      <label>Fecha de vencimiento<input name="dueDate" type="date" required min="2000-01-01" max="2099-12-31"
        defaultValue={whenDue(month, card.dueDay)} /></label>
      <label>Cuándo avisarte<select name="reminderDays" aria-label="Cuándo avisarte" defaultValue="3">
        <option value="0">El día del vencimiento</option><option value="1">Un día antes</option>
        <option value="3">Tres días antes</option><option value="7">Siete días antes</option>
      </select></label>
      <label>Descripción del resumen <small>Opcional</small><textarea name="description" rows={2} maxLength={500} /></label>
      <PaymentSplitFields split={split} currency={card.currency} />
      {error && <p className="notice error" role="alert">{error}</p>}
      <button className="button primary stretch" disabled={busy}>{busy ? 'Guardando…' : 'Agregar a Planificar'}</button>
    </form>
  </Modal>;
}

function LinkStatementForm({ card, month, close, done }: {
  card: CreditCard; month: string; close: () => void; done: () => void;
}) {
  const [lookupMonth, setLookupMonth] = useState(month);
  const [revision, setRevision] = useState(0);
  const resource = useResource<PlannedPayment[]>('/planning/payments?month=' + lookupMonth, revision);
  const options = resource?.data?.filter(item => item.currency === card.currency && !item.cardId && item.status !== 'CANCELLED');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const paymentId = new FormData(event.currentTarget).get('paymentId');
    setBusy(true);
    setError('');
    try {
      await api('/cards/' + card.id + '/statements', { method: 'POST', data: { statementMonth: month, paymentId } });
      done();
    } catch (error) { setError(message(error)); }
    finally { setBusy(false); }
  }

  return <Modal title="Vincular gasto existente" close={() => !busy && close()}>
    <form className="form-stack" onSubmit={submit}>
      <p>{card.name} · Resumen de {monthLabel(month)}</p>
      <p>Mes de vencimiento del gasto</p>
      <MonthPicker month={lookupMonth} choose={setLookupMonth} monthLabel="Mes de vencimiento del gasto" yearLabel="Año de vencimiento del gasto" />
      {!options ? <Notice error={resource?.error} retry={() => setRevision(value => value + 1)} />
        : options.length ? <label>Gasto planificado<select key={lookupMonth} aria-label="Gasto planificado" name="paymentId" required defaultValue="">
          <option value="">Elegí un gasto</option>
          {options.map(item => <option key={item.id} value={item.id}>{item.name} · {shortDate(item.dueDate)} · {money(item.totalMinor, item.currency)}</option>)}
        </select></label> : <p className="notice">En ese mes no hay gastos en {card.currency} disponibles para vincular.</p>}
      {error && <p className="notice error" role="alert">{error}</p>}
      <button className="button primary stretch" disabled={busy || !options?.length}>{busy ? 'Vinculando…' : 'Vincular al resumen'}</button>
    </form>
  </Modal>;
}
