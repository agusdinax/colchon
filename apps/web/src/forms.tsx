import { useRef, useState, type FormEvent } from 'react';
import { parseMinor } from '../../../packages/domain/money.js';
import { api, requestId, localDate, message, minorInput, money } from './client';
import { EntryIconPicker } from './EntryIconPicker';
import { Icon } from './icons';
import { Modal } from './ui';
import type { Account, AccountKind, Category, Currency, Movement, MovementKind, User } from './types';

export const currencies: Currency[] = ['ARS', 'USD', 'USDT'];
export const accountKinds: Record<AccountKind, string> = { CASH: 'Efectivo', BANK: 'Cuenta bancaria', WALLET: 'Billetera virtual', OTHER: 'Otra cuenta' };

export function CurrencyOptions() {
  return <>{currencies.map(item => <option key={item}>{item}</option>)}</>;
}

export function MovementForm({ accounts, categories, user, initial, original, done, close, duplicate }: {
  accounts: Account[]; categories: Category[]; user: User; initial: MovementKind; original?: Movement;
  done: () => void; close: () => void; duplicate: (movement: Movement) => void;
}) {
  const [kind, setKind] = useState(original?.kind ?? initial);
  const [accountId, setAccount] = useState(original?.accountId ?? accounts.find(item => item.currency === user.currency)?.id ?? accounts[0]?.id ?? '');
  const [destinationId, setDestination] = useState(original?.destinationAccountId ?? '');
  const [categoryId, setCategory] = useState(original?.categoryId ?? '');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lastRequest = useRef<{ serialized: string; id: string }>(undefined);
  const transfer = kind === 'TRANSFER';
  const accountLabel = transfer ? 'Cuenta de origen' : 'Cuenta';
  const sourceAccounts = transfer
    ? accounts.filter(source => accounts.some(target => target.id !== source.id && target.currency === source.currency))
    : accounts;
  const account = sourceAccounts.find(item => item.id === accountId) ?? (transfer ? sourceAccounts[0] : undefined);
  const destinations = transfer ? sourceAccounts.filter(item => item.currency === account?.currency && item.id !== account?.id) : [];
  const destination = destinations.find(item => item.id === destinationId);
  const filteredCategories = categories.filter(item => item.kind === kind);
  const currentCategory = filteredCategories.some(item => item.id === categoryId) ? categoryId : '';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!account || (transfer && !destination)) return setError('Revisá las cuentas del movimiento.');
    const fields = new FormData(event.currentTarget);
    const amountMinor = parseMinor(String(fields.get('amount')), account.currency);
    if (!amountMinor) return setError('Ingresá un importe mayor a cero con los decimales de la moneda.');
    const details = { accountId: account.id, kind, amountMinor, description: String(fields.get('description')), date: String(fields.get('date')) };
    const data = destination ? { ...details, destinationAccountId: destination.id } : { ...details, categoryId: currentCategory || null };
    const serialized = JSON.stringify(data);
    if (lastRequest.current?.serialized !== serialized) lastRequest.current = { serialized, id: requestId() };
    setBusy(true);
    setError('');
    try {
      await (original?.id
        ? api('/transactions/' + original.id, { method: 'PATCH', data })
        : api('/transactions', { method: 'POST', data: { ...data, requestId: lastRequest.current.id } }));
      done();
    } catch (error) { setError(message(error)); }
    finally { setBusy(false); }
  }

  async function remove() {
    if (!original?.id) return;
    setBusy(true);
    setError('');
    try {
      await api('/transactions/' + original.id, { method: 'DELETE' });
      done();
    } catch (error) { setError(message(error)); }
    finally { setBusy(false); }
  }

  if (original?.plannedPaymentId && original.id) return <Modal title="Pago planificado" close={close}>
    <div className="form-stack">
      <p>{original.description}</p>
      <p>Este movimiento corresponde a un pago confirmado en tu planificación.</p>
      <button className="button neutral" onClick={close}>Cerrar</button>
    </div>
  </Modal>;

  return <Modal title={original?.id ? 'Editar movimiento' : 'Nuevo movimiento'} close={() => !busy && close()}>
    {confirming ? <div className="form-stack">
      <p>¿Querés eliminar este movimiento? El saldo se va a actualizar.</p>
      {error && <p className="notice error" role="alert">{error}</p>}
      <button className="button danger" disabled={busy} onClick={remove}>Eliminar movimiento</button>
      <button className="button neutral" disabled={busy} onClick={() => setConfirming(false)}>Cancelar</button>
    </div> : <form className="form-stack" onSubmit={submit}>
      <div className="segmented" role="group" aria-label="Tipo de movimiento">
        <button type="button" aria-pressed={kind === 'EXPENSE'} onClick={() => setKind('EXPENSE')}><Icon name="up" size={18} /> Gasto</button>
        <button type="button" aria-pressed={kind === 'INCOME'} onClick={() => setKind('INCOME')}><Icon name="down" size={18} /> Ingreso</button>
        <button type="button" aria-pressed={transfer} onClick={() => setKind('TRANSFER')}><Icon name="movements" size={18} /> Transferencia</button>
      </div>
      <label>Importe {account?.currency}<input name="amount" inputMode="decimal" required maxLength={21} placeholder="0,00" autoFocus defaultValue={original && minorInput(original.amountMinor, original.currency)} /></label>
      {!transfer && <label>Categoría {kind === 'EXPENSE' && <small>Opcional</small>}
        <select aria-label="Categoría" value={currentCategory} onChange={event => setCategory(event.target.value)} required={kind === 'INCOME'}>
        <option value="">{kind === 'INCOME' ? 'Elegí una categoría' : 'Sin categoría'}</option>
        {filteredCategories.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>}
      <label>{accountLabel}<select aria-label={accountLabel} value={account?.id ?? ''} onChange={event => setAccount(event.target.value)} required>
        <option value="" disabled={transfer}>Elegí una cuenta</option>{sourceAccounts.map(item => <option key={item.id} value={item.id}>{item.name} · {item.currency}</option>)}
      </select></label>
      {transfer && <label>Cuenta de destino<select aria-label="Cuenta de destino" value={destination?.id ?? ''} onChange={event => setDestination(event.target.value)} required>
        <option value="">Elegí una cuenta</option>{destinations.map(item => <option key={item.id} value={item.id}>{item.name} · {item.currency}</option>)}
      </select></label>}
      {transfer && !sourceAccounts.length && <p className="notice">Necesitás dos cuentas de la misma moneda para transferir.</p>}
      <label>Fecha<input type="date" name="date" min="2000-01-01" max="2099-12-31" required defaultValue={original?.id ? original.date : localDate(user.timeZone)} /></label>
      <label>Descripción <small>Opcional</small><input name="description" maxLength={120} defaultValue={original?.description} /></label>
      {error && <p className="notice error" role="alert">{error}</p>}
      <button className="button primary stretch" disabled={busy || (transfer && !sourceAccounts.length)}>{busy ? 'Guardando…' : 'Guardar movimiento'}</button>
      {original?.id && <div className="form-actions">
        <button className="text-button" type="button" disabled={busy} onClick={() => duplicate(original)}>Duplicar</button>
        <button className="text-button danger-text" type="button" disabled={busy} onClick={() => { setError(''); setConfirming(true); }}>Eliminar</button>
      </div>}
    </form>}
  </Modal>;
}

export function SetupForm({ type, user, original, destinations = [], done, close }: {
  type: 'accounts' | 'categories'; user: User; original?: Account | Category; destinations?: Account[]; done: () => void; close: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const accounts = type === 'accounts';
  const current = original && 'openingMinor' in original ? original : undefined;
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [moveTo, setMoveTo] = useState('');
  const targets = destinations.filter(item => item.currency === current?.currency && item.id !== current?.id);
  async function removeAccount() {
    if (!current) return;
    setBusy(true);
    setError('');
    try {
      const query = moveTo ? '?moveTo=' + encodeURIComponent(moveTo) : '';
      await api('/accounts/' + current.id + query, { method: 'DELETE' });
      done();
    } catch (error) { setError(message(error)); }
    finally { setBusy(false); }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    const currency = values.currency as Currency;
    const openingMinor = accounts ? parseMinor(String(values.opening || '0'), currency) : 0;
    if (openingMinor === null) return setError('Revisá el saldo inicial y sus decimales.');
    const data = accounts ? { name: values.name, kind: values.kind, currency, openingMinor, icon: values.icon } : values;
    setBusy(true);
    setError('');
    try {
      if (original) await api('/' + type + '/' + original.id, { method: 'PATCH', data: accounts ? data : { icon: values.icon } });
      else await api('/' + type, { method: 'POST', data });
      done();
    }
    catch (error) { setError(message(error)); }
    finally { setBusy(false); }
  }
  if (current && confirmDelete) return <Modal title="Eliminar cuenta" close={() => !busy && close()}>
    <div className="form-stack">
      <p>¿Querés eliminar <strong>{current.name}</strong>? Se quitará su saldo inicial de {money(current.openingMinor, current.currency)}. Esta acción no se puede deshacer.</p>
      {targets.length ? <label>Si hay movimientos, trasladarlos a
        <select disabled={busy} value={moveTo} onChange={event => { setMoveTo(event.target.value); setError(''); }}>
          <option value="">Eliminar solo si no hay movimientos</option>
          {targets.map(item => <option key={item.id} value={item.id}>{item.name} · {item.currency}</option>)}
        </select>
      </label> : <small>Si tiene movimientos, primero creá otra cuenta en {current.currency} para trasladarlos.</small>}
      {error && <p className="notice error" role="alert">{error}</p>}
      <button className="button danger" disabled={busy} onClick={removeAccount}>
        {busy ? 'Eliminando…' : moveTo ? 'Trasladar movimientos y eliminar' : 'Sí, eliminar cuenta'}
      </button>
      <button className="button neutral" disabled={busy} onClick={() => { setConfirmDelete(false); setError(''); setMoveTo(''); }}>Volver</button>
    </div>
  </Modal>;
  const title = current ? 'Editar cuenta' : original ? 'Icono de ' + original.name : accounts ? 'Nueva cuenta' : 'Nueva categoría';
  return <Modal close={() => !busy && close()} title={title}>
    <form className="form-stack" onSubmit={submit}>
      {(!original || accounts) && <>
        <label>Nombre<input name="name" defaultValue={current?.name} required maxLength={64} autoFocus /></label>
        <label>Tipo<select name="kind" defaultValue={current?.kind}>
          {accounts ? Object.entries(accountKinds).map(([key, label]) => <option key={key} value={key}>{label}</option>)
            : <><option value="EXPENSE">Gasto</option><option value="INCOME">Ingreso</option></>}
        </select></label>
      </>}
      {accounts && <>
        <label>Moneda<select name="currency" defaultValue={current?.currency ?? user.currency}><CurrencyOptions /></select></label>
        <label>Saldo inicial<input name="opening" defaultValue={current && minorInput(current.openingMinor, current.currency)} inputMode="decimal" placeholder="0,00" /></label>
      </>}
      {current && <small>El saldo actual se recalcula a partir del saldo inicial y los movimientos. Solo podés cambiar la moneda si no hay movimientos.</small>}
      <EntryIconPicker type={type} initial={original?.icon} />
      {error && <p className="notice error" role="alert">{error}</p>}
      <button className="button primary stretch" disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</button>
      {current && <button type="button" className="text-button danger-text" disabled={busy}
        onClick={() => { setError(''); setConfirmDelete(true); }}>Eliminar cuenta</button>}
    </form>
  </Modal>;
}
