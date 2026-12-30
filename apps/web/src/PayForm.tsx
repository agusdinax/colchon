import { useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { parseMinor } from '../../../packages/domain/money.js';
import { api, message, minorInput, money, requestId } from './client';
import { Modal } from './ui';
import type { Account, Category, PaymentReceipt, PlannedPayment } from './types';

export function PayForm({ payment, today, accounts, categories, close, done, path, unrecorded, receipt, corrected }: {
  payment: Pick<PlannedPayment, 'name' | 'currency' | 'shareMinor' | 'paidMinor' | 'shared' | 'reservation'>;
  path: string; unrecorded?: number; receipt?: PaymentReceipt; today: string; accounts: Account[]; categories: Category[];
  close: () => void; done: (payment?: PlannedPayment) => void;
  corrected?: () => void;
}) {
  const matchingAccounts = accounts.filter(item => item.currency === payment.currency);
  const expenses = categories.filter(item => item.kind === 'EXPENSE');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [correction, setCorrection] = useState<'delete' | 'reserve'>();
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
        if (corrected && payment.paidMinor >= payment.shareMinor && amountMinor < receipt.amountMinor) corrected();
        else done();
      } else {
        done(await api<PlannedPayment>(path, { method: 'POST', data: { ...data, requestId: attempt.current.id } }));
      }
    } catch (error) { setError(message(error)); }
    finally { setBusy(false); }
  }

  async function confirmCorrection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const accountId = new FormData(event.currentTarget).get('accountId');
    setBusy(true);
    setError('');
    try {
      if (correction === 'reserve') await api(path + '/reservation', { method: 'POST', data: { accountId } });
      else await api(path, { method: 'DELETE' });
      corrected?.();
    } catch (error) { setError(message(error)); }
    finally { setBusy(false); }
  }

  if (receipt && correction) {
    const reserve = correction === 'reserve';
    const receiptAccount = accounts.find(item => item.id === receipt.accountId);
    const refunded = money(receipt.amountMinor, payment.currency);
    const totalReserved = money(receipt.amountMinor + (payment.reservation?.amountMinor ?? 0), payment.currency);
    return <Modal title={reserve ? 'Convertir pago en reserva' : 'Eliminar pago registrado'} close={() => !busy && close()}>
      <form className="form-stack" onSubmit={confirmCorrection}>
        <p>Se quitará el pago de <strong>{refunded}</strong> y el importe volverá al saldo de {receiptAccount?.name ?? 'la cuenta original'}.
          El vencimiento se actualizará con lo que falta pagar.</p>
        {reserve && <>
          <p>Se reservarán <strong>{totalReserved}</strong> para {payment.name} en la cuenta que elijas.</p>
          {payment.reservation?.transferId && <small>La reserva dejará de estar vinculada a la transferencia anterior.</small>}
          <label>Cuenta para la reserva<select aria-label="Cuenta para la reserva" name="accountId" defaultValue={receipt.accountId} required>
            {matchingAccounts.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select></label>
        </>}
        {error && <p className="notice error" role="alert">{error}</p>}
        <button className={'button stretch ' + (reserve ? 'primary' : 'danger')} disabled={busy}>
          {busy ? 'Guardando…' : reserve ? 'Confirmar conversión' : 'Confirmar eliminación'}
        </button>
        <button type="button" className="button neutral" disabled={busy} onClick={() => { setCorrection(undefined); setError(''); }}>Volver</button>
      </form>
    </Modal>;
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
        {receipt && corrected && <div className="form-actions">
          <button type="button" className="text-button" disabled={busy} onClick={() => { setCorrection('reserve'); setError(''); }}>Convertir en reserva</button>
          <button type="button" className="text-button danger-text" disabled={busy} onClick={() => { setCorrection('delete'); setError(''); }}>Eliminar pago</button>
        </div>}
      </> : <p className="notice">Para registrar el pago, creá primero una cuenta en {payment.currency}. <Link className="text-button" onClick={close} to="/cuentas">Ir a Cuentas</Link></p>}
    </form>
  </Modal>;
}
