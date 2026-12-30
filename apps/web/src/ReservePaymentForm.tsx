import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { parseMinor, reservationCapacity } from '../../../packages/domain/money.js';
import { api, message, minorInput, money, RequestError, shortDate, useResource } from './client';
import { Modal, Notice } from './ui';
import type { AccountBalance, Currency, MovementPage, PaymentReservation } from './types';

export function ReservePaymentForm({ name, currency, pending, reservation, path, close, done }: {
  name: string; currency: Currency; pending: number; reservation?: PaymentReservation;
  path: string; close: () => void; done: () => void;
}) {
  const [revision, setRevision] = useState(0);
  const resource = useResource<AccountBalance[]>('/accounts/balances', revision);
  const accounts = resource?.data?.filter(account => account.currency === currency);
  const [accountId, setAccount] = useState(reservation?.accountId ?? '');
  const account = accounts?.find(item => item.id === accountId) ?? accounts?.reduce<AccountBalance | undefined>(
    (best, item) => !best || BigInt(item.available) > BigInt(best.available) ? item : best, undefined,
  );
  const alreadyReserved = reservation && reservation.accountId === account?.id ? reservation.amountMinor : 0;
  const capacity = reservationCapacity(account?.available ?? '0', alreadyReserved);
  const maximum = capacity < BigInt(pending) ? Number(capacity) : pending;
  const suggested = reservation?.amountMinor ?? maximum;
  const [amount, setAmount] = useState<string>();
  const amountValue = amount ?? (suggested > 0 ? minorInput(suggested, currency) : '');
  const amountMinor = parseMinor(amountValue, currency);
  const [transferId, setTransfer] = useState(reservation?.transferId ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!account || !amountMinor || amountMinor > pending) {
      return setError('Ingresá un importe mayor a cero que no supere lo que falta pagar.');
    }
    if (amountMinor > maximum) {
      return setError(maximum > 0
        ? 'Para este pago podés reservar hasta ' + money(maximum, currency) + ' en ' + account.name + '.'
        : account.name + ' tiene el saldo libre agotado para este pago. Elegí otra cuenta.');
    }
    setBusy(true);
    setError('');
    setAccount(account.id);
    setAmount(amountValue);
    try {
      await api(path, { method: 'PUT', data: { accountId: account.id, amountMinor, transferId: transferId || undefined } });
      done();
    } catch (error) {
      if (error instanceof RequestError && error.code === 'INSUFFICIENT_AVAILABLE') setRevision(value => value + 1);
      setError(message(error));
    }
    finally { setBusy(false); }
  }

  async function release() {
    setBusy(true);
    setError('');
    try {
      await api(path, { method: 'DELETE' });
      done();
    } catch (error) { setError(message(error)); }
    finally { setBusy(false); }
  }

  return <Modal title={reservation ? 'Editar reserva' : 'Reservar plata'} close={() => !busy && close()}>
    {!accounts ? <Notice error={resource?.error} retry={() => setRevision(value => value + 1)} /> : account
      ? <form className="form-stack" onSubmit={save}>
        <p>Separá plata para <strong>{name}</strong>. El pago sigue pendiente hasta que lo registres.</p>
        <small>Falta pagar {money(pending, currency)}</small>
        <label>Cuenta<select aria-label="Cuenta" value={account.id} onChange={event => {
          setAccount(event.target.value);
          setTransfer('');
          setError('');
        }} required>
          {accounts.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        <div className="reservation-balances">
          <small>Saldo registrado {money(account.balance, currency)}</small>
          {account.reserved !== '0' && <small>Ya reservado en esta cuenta {money(account.reserved, currency)}</small>}
          {alreadyReserved > 0 && <small>De ese importe, {money(alreadyReserved, currency)} ya está reservado para este pago</small>}
          <small>Disponible para este pago <strong>{money(maximum, currency)}</strong></small>
        </div>
        <label>Importe a reservar<input value={amountValue} onChange={event => {
          setAmount(event.target.value);
          setError('');
        }} inputMode="decimal" required /></label>
        {maximum > 0 && amountMinor !== null && amountMinor > maximum &&
          <button type="button" className="text-button" onClick={() => {
            setAmount(minorInput(maximum, currency));
            setError('');
          }}>Usar {money(maximum, currency)}</button>}
        <ReservationTransfer key={account.id} account={account} value={transferId} choose={setTransfer} />
        {error && <p className="notice error" role="alert">{error}</p>}
        <button className="button primary stretch" disabled={busy}>{busy ? 'Guardando…' : 'Guardar reserva'}</button>
        {reservation && <button type="button" className="button neutral" disabled={busy} onClick={release}>Liberar reserva</button>}
      </form> : <p className="notice">Creá una cuenta en {currency} para reservar plata. <Link className="text-button" to="/cuentas" onClick={close}>Ir a Cuentas</Link></p>}
  </Modal>;
}

function ReservationTransfer({ account, value, choose }: {
  account: AccountBalance; value: string; choose: (id: string) => void;
}) {
  const query = new URLSearchParams({ kind: 'TRANSFER', destinationAccountId: account.id });
  const path = '/transactions?' + query;
  const [revision, setRevision] = useState(0);
  const first = useResource<MovementPage>(path, revision);
  const [extra, setExtra] = useState<MovementPage>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const items = [...(first?.data?.items ?? []), ...(extra?.items ?? [])];
  const next = extra ? extra.next : first?.data?.next;

  async function loadMore() {
    if (!next) return;
    setBusy(true);
    setError('');
    try {
      const cursor = new URLSearchParams({ beforeId: next.id, beforeDate: next.date });
      const page = await api<MovementPage>(path + '&' + cursor);
      setExtra({ items: [...(extra?.items ?? []), ...page.items], next: page.next });
    } catch (error) { setError(message(error)); }
    finally { setBusy(false); }
  }

  return <>
    <label>Vincular transferencia <small>Opcional</small>
      <select aria-label="Vincular transferencia" value={value} onChange={event => choose(event.target.value)}>
        <option value="">Sin vincular</option>
        {value && !items.some(item => item.id === value) && <option value={value}>Transferencia vinculada</option>}
        {items.map(item => <option key={item.id} value={item.id}>
          {item.description || 'Transferencia'} · {shortDate(item.date)} · {money(item.amountMinor, item.currency)}
        </option>)}
      </select>
    </label>
    {Boolean(first?.error) && <Notice error={first?.error} retry={() => setRevision(value => value + 1)} />}
    {error && <small role="alert">{error}</small>}
    {next && <button type="button" className="text-button" onClick={loadMore} disabled={busy}>{busy ? 'Cargando…' : 'Cargar transferencias anteriores'}</button>}
  </>;
}
