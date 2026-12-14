import { useState, type FormEvent } from 'react';
import { parseMinor } from '../../../packages/domain/money.js';
import type { Currency } from './types';
import { api, message, minorInput, money } from './client';
import { Modal } from './ui';

export function PartPaymentDialog({ name, path, paidDate, today, own, currency, totalMinor, paidMinor, close, done }: {
  name: string; path: string; paidDate?: string; today: string; own: boolean; currency: Currency; totalMinor: number; paidMinor: number;
  close: () => void; done: () => void;
}) {
  const [state, setState] = useState(paidMinor > 0 && paidMinor < totalMinor ? 'partial' : 'paid');
  const [amount, setAmount] = useState(paidMinor ? minorInput(paidMinor, currency) : '');
  const partialMinor = parseMinor(amount, currency);
  const [date, setDate] = useState(paidDate ?? today);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state === 'partial' && (!partialMinor || partialMinor >= totalMinor)) {
      return setError('Ingresá un importe mayor a cero y menor al total de esta parte.');
    }
    setBusy(true);
    setError('');
    try {
      await api(path, { method: 'PATCH', data: { date: state === 'pending' ? null : date, amountMinor: state === 'partial' ? partialMinor : undefined } });
      done();
    } catch (error) { setError(message(error)); }
    finally { setBusy(false); }
  }

  return <Modal title={own ? 'Estado de mi parte' : 'Estado de la otra parte'} close={() => !busy && close()}>
    <form className="form-stack" onSubmit={submit}>
      <p>{name}</p>
      <p>Total de esta parte <strong>{money(totalMinor, currency)}</strong></p>
      <label>Estado<select aria-label="Estado del pago" value={state} onChange={event => setState(event.target.value)}>
        <option value="paid">{own ? 'Pagué el total' : 'Pagó el total'}</option>
        <option value="partial">Pago parcial</option>
        <option value="pending">Pendiente</option>
      </select></label>
      {state === 'partial' && <label>Importe pagado hasta ahora<input inputMode="decimal" value={amount} required
        onChange={event => setAmount(event.target.value)} /></label>}
      {state === 'partial' && partialMinor && partialMinor < totalMinor && <p>Falta pagar <strong>{money(totalMinor - partialMinor, currency)}</strong></p>}
      {state !== 'pending' && <label>Fecha de pago o entrega<input type="date" min="2000-01-01" max={today} required
        value={date} onChange={event => setDate(event.target.value)} /></label>}
      <p className="muted">Esto actualiza la planificación. Los movimientos se registran por separado.</p>
      {error && <p className="notice error" role="alert">{error}</p>}
      <button className="button primary stretch" disabled={busy}>{busy ? 'Guardando…' : 'Guardar estado'}</button>
    </form>
  </Modal>;
}
