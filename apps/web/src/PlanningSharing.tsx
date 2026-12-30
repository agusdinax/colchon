import { useState, type FormEvent } from 'react';
import { api, message, money, shortDate, useResource } from './client';
import { PlannedPaymentCard } from './PlannedPaymentCard';
import { PaymentHistory } from './PaymentHistory';
import { PayForm } from './PayForm';
import { ReservePaymentForm } from './ReservePaymentForm';
import { Icon } from './icons';
import { Modal, Notice } from './ui';
import type { Account, Category, Currency, IncomingInvitation, InvitationState, PlannedPayment, PlanningStatus, SharedPlanning } from './types';

export const invitationStatus: Record<InvitationState, string> = {
  INVITED: 'Invitación pendiente', ACCEPTED: 'Invitación aceptada', DECLINED: 'Invitación rechazada',
};

export function SharePlanDialog({ payment, close, refresh }: { payment: PlannedPayment; close: () => void; refresh: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const current = payment.invitation;

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError('');
    try {
      await api('/planning/payments/' + payment.id + '/share', { method: 'POST', data });
      refresh();
      close();
    } catch (error) { setError(message(error)); }
    finally { setBusy(false); }
  }

  async function revoke() {
    setBusy(true);
    setError('');
    try {
      await api('/planning/payments/' + payment.id + '/share', { method: 'DELETE' });
      refresh();
      close();
    } catch (error) { setError(message(error)); }
    finally { setBusy(false); }
  }

  return <Modal title={'Compartir ' + payment.name} close={() => !busy && close()}>
    {current ? <div className="form-stack">
      <p>{invitationStatus[current.state]} para <strong>{current.recipientEmail}</strong>.</p>
      {error && <p className="notice error" role="alert">{error}</p>}
      <button className="button danger" disabled={busy} onClick={revoke}>Quitar acceso</button>
    </div> : <form className="form-stack" onSubmit={send}>
      <p>La otra persona verá la invitación en Planificar. Al aceptarla podrá ver este gasto, su descripción, el vencimiento y cuánto le toca.</p>
      <label>Correo de su cuenta de Colchón<input name="email" type="email" required maxLength={254} autoFocus /></label>
      {error && <p className="notice error" role="alert">{error}</p>}
      <button className="button primary" disabled={busy}>{busy ? 'Guardando…' : 'Enviar invitación'}</button>
    </form>}
  </Modal>;
}

export function SharedPlanningPanel({ today, revision, accounts, categories, refreshSummary, showMonth }: {
  today: string; revision: number; accounts: Account[]; categories: Category[]; refreshSummary: () => void; showMonth: (month: string, currency: Currency, paymentId?: string) => void;
}) {
  const [localRevision, setLocalRevision] = useState(0);
  const reload = () => setLocalRevision(value => value + 1);
  const resource = useResource<SharedPlanning>('/planning/shared', revision + localRevision, 15_000);
  const [busy, setBusy] = useState('');
  const [history, setHistory] = useState<SharedPlanning['accepted'][number]>();
  const [paymentStatus, setPaymentStatus] = useState<SharedPlanning['accepted'][number]>();
  const [reservation, setReservation] = useState<SharedPlanning['accepted'][number]>();

  const [feedback, setFeedback] = useState<{ text: string; error?: boolean }>();
  const accepted = resource?.data?.accepted ?? [];

  const sent = resource?.data?.sent ?? [];

  async function respond(item: IncomingInvitation, accept: boolean) {
    setBusy(item.id);
    setFeedback(undefined);
    try {
      await api('/planning/shared/' + item.id + '/respond', { method: 'POST', data: { accept } });
      setFeedback({ text: accept ? 'Invitación aceptada.' : 'Invitación rechazada.' });
      if (accept) { showMonth(item.dueDate.slice(0, 7), item.currency); refreshSummary(); }
      reload();
    } catch (error) { setFeedback({ text: message(error), error: true }); }
    finally { setBusy(''); }
  }

  return <section className="panel tile-panel shared-planning">
    <header className="section-head">
      <h2><Icon name="share" size={19} /> Gastos compartidos</h2>
      <button type="button" className="text-button" onClick={reload}>Actualizar compartidos</button>
    </header>
    {!resource?.data ? <Notice error={resource?.error} retry={reload} /> : <>
      {resource.data.invitations.length > 0 && <>
        <h3>Invitaciones</h3>
        <ul>{resource.data.invitations.map(item => <li className="incoming-invitation" key={item.id}>
          <span><strong>{item.name}</strong><small>Invitación de {item.senderName} · Vence el {shortDate(item.dueDate)}</small></span>
          <div className="planned-actions">
            <button className="button neutral" disabled={Boolean(busy)} onClick={() => respond(item, false)}>Rechazar<span className="sr-only"> {item.name}</span></button>
            <button className="button primary" disabled={Boolean(busy)} onClick={() => respond(item, true)}>Aceptar<span className="sr-only"> {item.name}</span></button>
          </div>
        </li>)}</ul>
      </>}
      {sent.length > 0 && <>
        <h3>Compartidos por mí</h3>
        <ul>{sent.map(item => <li className="incoming-invitation" key={item.id}>
          <span><strong>{item.name}</strong><small>{item.recipientEmail} · {invitationStatus[item.state]}</small></span>
          <button type="button" className="text-button" onClick={() => showMonth(item.dueDate.slice(0, 7), item.currency, item.paymentId)}>Ver gasto</button>
        </li>)}</ul>
      </>}
      {accepted.length > 0 && <h3>Compartidos conmigo</h3>}
      {accepted.length ? <ul className="payment-card-list">{accepted.map(item => {
        const cancelled = item.ownerStatus === 'CANCELLED';
        const outstanding: PlanningStatus = item.dueDate < today ? 'OVERDUE' : 'PENDING';
        return <PlannedPaymentCard key={item.id} name={item.name} description={item.description}
          currency={item.currency} dueDate={item.dueDate} totalMinor={item.totalMinor}
          details={<small>{item.currency} · {item.dueDate.slice(0, 4)}</small>}
          parts={[
            {
              label: 'Mi parte', amountMinor: item.shareMinor,
              status: cancelled ? 'CANCELLED' : item.otherPaidDate && item.otherPaidMinor === item.shareMinor ? 'PAID' : outstanding,
              paidDate: item.otherPaidDate, paidMinor: item.otherPaidMinor,
              reservation: item.reservation && { ...item.reservation, accountName: accounts.find(account => account.id === item.reservation?.accountId)?.name },
            },
            { label: item.senderName, amountMinor: item.totalMinor - item.shareMinor, status: item.ownerStatus === 'PENDING' ? outstanding : item.ownerStatus, paidDate: item.ownerPaidDate, paidMinor: item.ownerPaidMinor },
          ]}
          actions={!cancelled && <>
            {item.otherLedgerPaidMinor < item.shareMinor && <button className="button neutral" onClick={() => setPaymentStatus(item)}>
              Registrar mi pago<span className="sr-only"> de {item.name}</span>
            </button>}
            {(item.reservation || (item.otherPaidMinor ?? 0) < item.shareMinor) && <button className="button neutral" onClick={() => setReservation(item)}>
              {item.reservation ? 'Editar reserva' : 'Reservar plata'}<span className="sr-only"> de {item.name}</span>
            </button>}
            {item.otherLedgerPaidMinor > 0 && <button className="button neutral" onClick={() => setHistory(item)}>
              Editar mis pagos<span className="sr-only"> de {item.name}</span>
            </button>}
          </>} />;
      })}</ul> : !sent.length && !resource.data.invitations.length && <p className="muted">Todavía no tenés gastos compartidos ni invitaciones.</p>}
    </>}
    {history && <PaymentHistory payment={{ ...history, shared: true, paidMinor: history.otherLedgerPaidMinor }}
      path={'/planning/shared/' + history.id + '/receipts'} today={today} accounts={accounts} categories={categories}
      close={() => setHistory(undefined)} done={() => { setHistory(undefined); reload(); refreshSummary(); }} />}
    {paymentStatus && <PayForm payment={{ ...paymentStatus, shared: true, paidMinor: paymentStatus.otherLedgerPaidMinor }}
      path={'/planning/shared/' + paymentStatus.id + '/pay'} today={today} accounts={accounts} categories={categories}
      unrecorded={Math.max(0, (paymentStatus.otherPaidMinor ?? 0) - paymentStatus.otherLedgerPaidMinor)}
      close={() => setPaymentStatus(undefined)} done={() => { setPaymentStatus(undefined); reload(); refreshSummary(); }} />}
    {reservation && <ReservePaymentForm name={reservation.name} currency={reservation.currency}
      pending={reservation.shareMinor - reservation.otherLedgerPaidMinor}
      reservation={reservation.reservation} path={'/planning/shared/' + reservation.id + '/reservation'}
      close={() => setReservation(undefined)} done={() => { setReservation(undefined); reload(); refreshSummary(); }} />}
    {feedback && <p className={'notice' + (feedback.error ? ' error' : '')} role={feedback.error ? 'alert' : 'status'}>{feedback.text}</p>}
  </section>;
}
