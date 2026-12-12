import { useState, type FormEvent } from 'react';
import { api, message } from './client';
import { Modal } from './ui';

export function PartPaymentDialog({ name, path, paidDate, today, own, close, done }: {
  name: string; path: string; paidDate?: string; today: string; own: boolean;
  close: () => void; done: () => void;
}) {
  const [paid, setPaid] = useState(true);
  const [date, setDate] = useState(paidDate ?? today);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api(path, { method: 'PATCH', data: { date: paid ? date : null } });
      done();
    } catch (error) { setError(message(error)); }
    finally { setBusy(false); }
  }

  return <Modal title={own ? 'Estado de mi parte' : 'Estado de la otra parte'} close={() => !busy && close()}>
    <form className="form-stack" onSubmit={submit}>
      <p>{name}</p>
      <label>Estado<select aria-label="Estado del pago" value={paid ? 'paid' : 'pending'}
        onChange={event => setPaid(event.target.value === 'paid')}>
        <option value="paid">{own ? 'Pagué o entregué el dinero' : 'Pagó o entregó el dinero'}</option>
        <option value="pending">Pendiente</option>
      </select></label>
      {paid && <label>Fecha de pago o entrega<input type="date" min="2000-01-01" max={today} required
        value={date} onChange={event => setDate(event.target.value)} /></label>}
      <p className="muted">Esto actualiza la planificación. Los movimientos se registran por separado.</p>
      {error && <p className="notice error" role="alert">{error}</p>}
      <button className="button primary stretch" disabled={busy}>{busy ? 'Guardando…' : 'Guardar estado'}</button>
    </form>
  </Modal>;
}
