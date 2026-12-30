import { useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { parseMinor } from '../../../packages/domain/money.js';
import { api, message, minorInput, money, requestId } from './client';
import { Modal } from './ui';
import type { Account, Category, PaymentReceipt, PlannedPayment } from './types';

export function PayForm({ payment, today, accounts, categories, close, done, path, unrecorded, receipt }: {
  payment: Pick<PlannedPayment, 'name' | 'currency' | 'shareMinor' | 'paidMinor' | 'shared' | 'reservation'>;
  path: string; unrecorded?: number; receipt?: PaymentReceipt; today: string; accounts: Account[]; categories: Category[];
  close: () => void; done: (payment?: PlannedPayment) => void;
}) {
  const matchingAccounts = accounts.filter(item => item.currency === payment.currency);
  const expenses = categories.filter(item => item.kind === 'EXPENSE');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const remaining = payment.shareMinor - payment.paidMinor + (receipt?.amountMinor ?? 0);
  const [amount, setAmount] = useState(minorInput(receipt?.amountMinor ?? remaining, payment.currency));
  const attempt = useRef<{ payload: string; id: string } | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amountMinor = parseMinor(amount, payment.currency);
    if (!amountMinor || amountMinor > remaining) return setError('Ingresá un importe válido que no supere lo pendiente.');
    const fields = new FormData(event.currentTarget);
    const data = { ...Object.fromEntries(fields), categoryId: fields.get('categoryId') || null, amountMinor };
    const payload = JSON.stringify(data);
    if (attempt.current?.payload !== payload) attempt.current = { payload, id: requestId() };
    setBusy(true);
    setError('');
    try {
      if (receipt) {
        await api(path, { method: 'PATCH', data });
        done();
      } else {
        done(await api<PlannedPayment>(path, { method: 'POST', data: { ...data, requestId: attempt.current.id } }));
      }
    } catch (error) { setError(message(error)); }
    finally { setBusy(false); }
  }

  return <Modal title={receipt ? "Editar pago realizado" : "Registrar pago realizado"} close={() => !busy && close()}>
    <form className="form-stack" onSubmit={submit}>
      <p>{receipt ? 'Importe máximo para este pago' : unrecorded ? 'Te falta registrar' : 'Te falta pagar'} <strong>{money(remaining, payment.currency)}</strong> de {payment.name}.</p>
      {Boolean(unrecorded) && <p className="muted">Ya se informaron {money(unrecorded ?? 0, payment.currency)} de pago sin movimiento. Registrá solo el importe que salió de tu cuenta.</p>}
      {!receipt && payment.reservation && <p className="muted">Tenés {money(payment.reservation.amountMinor, payment.currency)} reservados. Al pagar se libera la reserva por el importe registrado.</p>}
      {matchingAccounts.length ? <>
        {(payment.shared || receipt) && <label>Importe de este pago<input inputMode="decimal" required value={amount}
          onChange={event => setAmount(event.target.value)} /></label>}
        <label>Cuenta<select aria-label="Cuenta" name="accountId" required defaultValue={receipt?.accountId ?? payment.reservation?.accountId}>{matchingAccounts.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Categoría <small>Opcional</small><select aria-label="Categoría" name="categoryId" defaultValue={receipt?.categoryId ?? ''}><option value="">Sin categoría</option>
          {expenses.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Fecha del pago<input type="date" name="date" required min="2000-01-01" max={today} defaultValue={receipt?.date ?? today} /></label>
        {error && <p className="notice error" role="alert">{error}</p>}
        <button className="button primary stretch" disabled={busy}>{busy ? 'Guardando…' : receipt ? 'Guardar cambios' : 'Confirmar pago'}</button>
      </> : <p className="notice">Para registrar el pago, creá primero una cuenta en {payment.currency}. <Link className="text-button" onClick={close} to="/cuentas">Ir a Cuentas</Link></p>}
    </form>
  </Modal>;
}
