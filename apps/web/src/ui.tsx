import { createContext, useContext, useId, useState, type FormEvent, type ReactNode } from 'react';
import { Dialog, DialogContent, DialogTitle } from '@mui/material';
import { Brand, Icon } from './icons';
import { api, message, money, shortDate } from './client';
import type { Account, Category, Movement, ThemeMode } from './types';

export function Notice({ error, retry }: { error?: unknown; retry?: () => void }) {
  return error
    ? <div className="notice error" role="alert">{message(error)} {retry && <button className="text-button" onClick={retry}>Reintentar</button>}</div>
    : <div className="notice" role="status">Cargando…</div>;
}

export const ThemeContext = createContext<ThemeMode>('system');

export function Modal({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const theme = useContext(ThemeContext);
  return <Dialog open data-theme={theme} onClose={close} fullWidth maxWidth="xs" aria-labelledby="modal-title" slotProps={{ paper: { className: 'modal-paper' } }}>
    <DialogTitle id="modal-title" className="modal-title">{title}<button className="icon-button" onClick={close} aria-label="Cerrar"><Icon name="close" /></button></DialogTitle>
    <DialogContent>{children}</DialogContent>
  </Dialog>;
}

export function AuthScreen({ signedIn }: { signedIn: () => void }) {
  const [registering, setRegistering] = useState(window.location.pathname === '/registro');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError(undefined);
    try {
      await api(registering ? '/auth/register' : '/auth/login', { method: 'POST', data });
      signedIn();
    } catch (error) { setError(error); }
    finally { setBusy(false); }
  }
  return <main className="auth-shell" data-theme="light">
    <section className="auth-brand">
      <Brand inverse />
      <div className="auth-intro">
        <div className="auth-orbit"><img src="/brand/isotipo.svg" alt="" /></div>
        <h1>Tu plata,<br />con respaldo<span>.</span></h1>
        <p>Organizá tus ingresos y gastos, y tené claro cuánto tenés disponible.</p>
      </div>
      <span className="auth-privacy"><Icon name="lock" size={17} /> Tu espacio es privado.</span>
    </section>
    <section className="auth-side">
      <div className="auth-form">
        <div className="mobile-brand"><Brand /></div>
        <h2>{registering ? 'Creá tu cuenta' : 'Ingresá a Colchón'}</h2>
        <p>{registering ? 'Empezá a organizar tu plata.' : 'Entrá a tu espacio personal.'}</p>
        <form key={String(registering)} onSubmit={submit}>
          {registering && <label>Nombre<input name="name" autoComplete="given-name" required maxLength={64} /></label>}
          <label>Correo electrónico<input name="email" type="email" autoComplete="email" required maxLength={254} /></label>
          <label>Contraseña<input name="password" type="password" autoComplete={registering ? 'new-password' : 'current-password'} required minLength={12} maxLength={128} />
            {registering && <small>Usá al menos 12 caracteres.</small>}</label>
          {Boolean(error) && <Notice error={error} />}
          <button className="button primary stretch" disabled={busy}>{busy ? 'Un momento…' : registering ? 'Crear cuenta' : 'Ingresar'} <Icon name="arrow" size={18} /></button>
        </form>
        <p className="auth-switch">{registering ? '¿Ya tenés cuenta?' : '¿Primera vez en Colchón?'}{' '}
          <button disabled={busy} className="text-button" onClick={() => { setRegistering(!registering); setError(undefined); }}>
            {registering ? 'Ingresá' : 'Creá tu cuenta'}
          </button>
        </p>
      </div>
    </section>
  </main>;
}

export function Empty({ title, details, action }: { title: string; details: string; action?: ReactNode }) {
  return <div className="empty-state">
    <div className="empty-icon"><Icon name="movements" /></div>
    <strong>{title}</strong><p>{details}</p>{action}
  </div>;
}

export function MovementList({ items, categories, accounts, onEdit }: {
  items: Movement[]; categories: Category[]; accounts: Account[]; onEdit: (movement: Movement) => void;
}) {
  const listId = useId();
  const accountsById = new Map(accounts.map(account => [account.id, account]));
  return <ul className="movement-list">
    {items.map(item => {
      const income = item.kind === 'INCOME';
      const transfer = item.kind === 'TRANSFER';
      const selected = categories.find(entry => entry.id === item.categoryId);
      const planned = Boolean(item.plannedPaymentId);
      const type = transfer ? 'Transferencia' : planned ? 'Pago planificado' : income ? 'Ingreso' : 'Gasto';
      const title = item.description || (transfer ? type : selected?.name ?? type);
      const detail = transfer ? type : planned ? [type, selected?.name].filter(Boolean).join(' · ') : selected?.name ?? 'Sin categoría';
      const account = accountsById.get(item.accountId);
      const destination = item.destinationAccountId && accountsById.get(item.destinationAccountId);
      const accountLabel = listId + '-account-' + item.id;
      return <li key={item.id}><button onClick={() => onEdit(item)}
        aria-label={(planned ? 'Ver pago ' : 'Editar ') + title}
        aria-describedby={account || transfer ? accountLabel : undefined}>
        <span className={'tile ' + (income ? 'lime' : 'lavender')}><Icon name={transfer ? 'movements' : selected?.icon ?? (income ? 'down' : 'up')} size={18} /></span>
        <span className="movement-label">
          <strong>{title}</strong>
          <small>{detail} · {shortDate(item.date)}</small>
          {transfer ? <small className="movement-account" id={accountLabel}>
            <Icon name={account?.icon ?? 'wallet'} size={14} />
            <span>Desde {account?.name ?? 'cuenta de origen'} a {destination ? destination.name : 'cuenta de destino'}</span>
          </small> : account && <small className="movement-account" id={accountLabel}>
            <Icon name={account.icon} size={14} /><span>{income ? 'Ingresó en ' : 'Desde '}{account.name}</span>
          </small>}
        </span>
        <strong className={'movement-amount ' + (income ? 'income-text' : '')}>{transfer ? '' : income ? '+' : '−'}{money(item.amountMinor, item.currency)}</strong>
        <span className="row-arrow"><Icon name="chevron" size={17} /></span>
      </button></li>;
    })}
  </ul>;
}
