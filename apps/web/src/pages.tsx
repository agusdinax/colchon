import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api, message, money, useResource } from './client';
import { accountKinds, CurrencyOptions } from './forms';
import { Icon } from './icons';
import { MonthPicker } from './MonthPicker';
import { Empty, MovementList, Notice } from './ui';
import type { Account, AccountBalance, Category, Currency, Cursor, Movement, MovementKind, MovementPage, Profile, SessionInfo, User } from './types';

export function MovementsPage({ categories, accounts, edit, add, revision, currentMonth }: {
  categories: Category[]; accounts: Account[]; edit: (item: Movement) => void; add: () => void; revision: number; currentMonth: string;
}) {
  const [kind, setKind] = useState<MovementKind | 'PLANNED' | ''>('');
  const [currency, setCurrency] = useState<Currency | ''>('');
  const [month, setMonth] = useState(currentMonth);
  const params = new URLSearchParams();
  if (kind === 'PLANNED') params.set('planned', 'true');
  else if (kind) params.set('kind', kind);
  if (kind === 'EXPENSE') params.set('planned', 'false');
  if (currency) params.set('currency', currency);
  if (month) params.set('month', month);
  const key = params.toString();
  return <>
    <header className="page-heading">
      <div><h1>Movimientos</h1><p>Revisá lo que entra y lo que sale de tus cuentas.</p></div>
      <div className="filters movement-period">
        <MonthPicker month={month || currentMonth} choose={setMonth} monthLabel="Mes de movimientos" yearLabel="Año de movimientos" />
        <div className="movement-period-actions">
          {month !== currentMonth && <button type="button" className="button neutral" onClick={() => setMonth(currentMonth)}>Este mes</button>}
          <button type="button" className="button neutral" aria-pressed={!month} onClick={() => setMonth('')}>Todos los meses</button>
        </div>
      </div>
    </header>
    <section className="panel tile-panel">
      <div className="filters list-filters movement-list-filters">
        <label>Tipo<select value={kind} onChange={event => setKind(event.target.value as typeof kind)}>
          <option value="">Todos</option><option value="INCOME">Ingresos</option><option value="EXPENSE">Gastos generales</option>
          <option value="PLANNED">Pagos planificados</option>
          <option value="TRANSFER">Transferencias</option>
        </select></label>
        <label>Moneda<select value={currency} onChange={event => setCurrency(event.target.value as Currency | '')}>
          <option value="">Todas</option><CurrencyOptions />
        </select></label>
      </div>
      <MovementResults key={key + ':' + revision} query={key} categories={categories} accounts={accounts} edit={edit} add={add} />
    </section>
  </>;
}

function MovementResults({ query, categories, accounts, edit, add }: { query: string; categories: Category[]; accounts: Account[]; edit: (item: Movement) => void; add: () => void }) {
  const [extra, setExtra] = useState<{ items: Movement[]; next: Cursor | null }>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const resource = useResource<MovementPage>('/transactions?' + query, revision);
  if (!resource?.data) return <Notice error={resource?.error} retry={() => setRevision(value => value + 1)} />;
  const items = [...resource.data.items, ...(extra?.items ?? [])];
  const next = extra ? extra.next : resource.data.next;
  async function more() {
    if (!next) return;
    const params = new URLSearchParams(query);
    params.set('beforeId', next.id);
    params.set('beforeDate', next.date);
    setBusy(true);
    setError('');
    try {
      const result = await api<MovementPage>('/transactions?' + params);
      setExtra({ items: [...(extra?.items ?? []), ...result.items], next: result.next });
    } catch (error) { setError(message(error)); }
    finally { setBusy(false); }
  }
  return <>
    {items.length ? <MovementList items={items} categories={categories} accounts={accounts} onEdit={edit} />
      : <Empty title="No hay movimientos" details="Probá otros filtros o registrá un movimiento." action={<button className="button neutral" onClick={add}>Agregar movimiento</button>} />}
    {error && <p className="notice error" role="alert">{error}</p>}
    {next && <button className="button neutral more-button" disabled={busy} onClick={more}>{busy ? 'Cargando…' : 'Cargar más'}</button>}
  </>;
}

export function AccountsPage({ revision, refresh, add, transfer, editAccount }: {
  revision: number; refresh: () => void; add: () => void; transfer: () => void; editAccount: (account: Account) => void;
}) {
  const resource = useResource<AccountBalance[]>('/accounts/balances', revision);
  return <>
    <header className="page-heading">
      <div><h1>Mis cuentas</h1><p>Consultá el saldo registrado en cada cuenta.</p></div>
      <div className="credit-card-actions">
        <Link className="button neutral" to="/tarjetas"><Icon name="card" size={18} /> Tarjetas</Link>
        <button className="button neutral" onClick={transfer}><Icon name="movements" size={18} /> Transferir</button>
        <button className="button neutral" onClick={add}><Icon name="plus" size={18} /> Nueva cuenta</button>
      </div>
    </header>
    {!resource?.data ? <Notice error={resource?.error} retry={refresh} /> : <div className="collection-grid">
      {resource.data.map(item => <article className="panel collection-card account-card" key={item.id}>
        <div className="category-card-head">
          <span className="tile lime"><Icon name={item.icon} /></span>
          <button className="button neutral" aria-label={'Editar cuenta ' + item.name}
            onClick={() => editAccount(item)}><Icon name="edit" size={18} /> Editar</button>
        </div>
        <h2>{item.name}</h2><p>{accountKinds[item.kind]} · {item.currency}</p>
        <div className="account-card-balance">
          <small>Saldo actual</small><strong>{money(item.balance, item.currency)}</strong>
          {item.reserved !== '0' && <>
            <small>Reservado {money(item.reserved, item.currency)}</small>
            <small>Disponible {money(item.available, item.currency)}</small>
          </>}
        </div>
      </article>)}
    </div>}
  </>;
}

export function CategoriesPage({ categories, add, changeIcon }: {
  categories: Category[]; add: () => void; changeIcon: (category: Category) => void;
}) {
  return <>
    <header className="page-heading">
      <div><h1>Categorías</h1><p>Agrupá tus movimientos para encontrarlos más fácil.</p></div>
      <button className="button neutral" onClick={add}><Icon name="plus" size={18} /> Nueva categoría</button>
    </header>
    <div className="collection-grid">
      {categories.map(item => <article className="panel collection-card" key={item.id}>
        <div className="category-card-head">
          <span className={'tile ' + (item.kind === 'INCOME' ? 'lime' : 'lavender')}><Icon name={item.icon} /></span>
          <button className="icon-button" aria-label={'Cambiar icono de ' + item.name}
            title="Cambiar icono" onClick={() => changeIcon(item)}><Icon name="edit" size={18} /></button>
        </div>
        <h2>{item.name}</h2><p>{item.kind === 'INCOME' ? 'Ingreso' : 'Gasto'}</p>
      </article>)}
    </div>
  </>;
}

export function SettingsPage({ user, update }: { user: User; update: (profile: Profile) => void }) {
  const [saving, setSaving] = useState('');
  const [notices, setNotices] = useState<Record<string, { message: string; error?: boolean }>>({});
  const [revision, setRevision] = useState(0);
  const sessions = useResource<SessionInfo[]>('/auth/sessions', revision);
  const zones = [...new Set([user.timeZone, 'America/Argentina/Buenos_Aires', 'America/Santiago', 'America/Montevideo', 'America/Sao_Paulo', 'UTC', ...Intl.supportedValuesOf('timeZone')])];

  function notify(section: string, message: string, error?: boolean) {
    setNotices(current => ({ ...current, [section]: { message, error } }));
  }

  function feedback(section: string) {
    const notice = notices[section];
    return notice && <p className={'notice ' + (notice.error ? 'error' : '')} role={notice.error ? 'alert' : 'status'}>{notice.message}</p>;
  }

  async function submit(event: FormEvent<HTMLFormElement>, section: 'profile' | 'password') {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    if (section === 'password' && data.replacement !== data.confirmation) {
      notify(section, 'Las contraseñas nuevas no coinciden.', true);
      return;
    }
    delete data.confirmation;
    setSaving(section);
    try {
      if (section === 'profile') {
        update(await api<Profile>('/auth/me', { method: 'PATCH', data }));
        notify(section, 'Guardamos tus preferencias.');
      } else {
        await api('/auth/password', { method: 'POST', data });
        form.reset();
        setRevision(value => value + 1);
        notify(section, 'Cambiamos tu contraseña y cerramos las otras sesiones.');
      }
    } catch (error) { notify(section, message(error), true); }
    finally { setSaving(''); }
  }

  async function revoke(id: string) {
    setSaving(id);
    try {
      await api('/auth/sessions/' + id, { method: 'DELETE' });
      setRevision(value => value + 1);
      notify('sessions', 'Cerramos esa sesión.');
    } catch (error) { notify('sessions', message(error), true); }
    finally { setSaving(''); }
  }

  return <>
    <header className="page-heading"><div><h1>Mi perfil</h1><p>Administrá tus preferencias y la seguridad de tu cuenta.</p></div></header>
    <div className="settings-grid">
      <section className="panel tile-panel">
        <h2>Preferencias</h2>
        <form className="form-stack" onSubmit={event => submit(event, 'profile')}>
          <label>Correo electrónico<input readOnly value={user.email} /></label>
          <label>Nombre<input name="name" required maxLength={64} defaultValue={user.name} /></label>
          <label>Moneda predeterminada<select name="currency" defaultValue={user.currency}><CurrencyOptions /></select></label>
          <label>Zona horaria<select name="timeZone" defaultValue={user.timeZone}>{zones.map(zone => <option key={zone}>{zone}</option>)}</select></label>
          <label>Tema<select name="theme" defaultValue={user.theme}><option value="system">Del sistema</option><option value="light">Claro</option><option value="dark">Oscuro</option></select></label>
          {feedback('profile')}
          <button className="button primary" disabled={Boolean(saving)}>Guardar preferencias</button>
        </form>
      </section>
      <div className="side-stack">
        <section className="panel tile-panel">
          <h2>Cambiar contraseña</h2>
          <form className="form-stack" onSubmit={event => submit(event, 'password')}>
            <label>Contraseña actual<input name="current" type="password" autoComplete="current-password" required minLength={12} maxLength={128} /></label>
            <label>Nueva contraseña<input name="replacement" type="password" autoComplete="new-password" required minLength={12} maxLength={128} /></label>
            <label>Repetí la nueva contraseña<input name="confirmation" type="password" autoComplete="new-password" required minLength={12} maxLength={128} /></label>
            {feedback('password')}
            <button className="button neutral" disabled={Boolean(saving)}>Cambiar contraseña</button>
          </form>
        </section>
        <section className="panel tile-panel">
          <h2>Sesiones activas</h2>
          {!sessions?.data ? <Notice error={sessions?.error} retry={() => setRevision(value => value + 1)} /> : <ul className="session-list">
            {sessions.data.map(item => <li key={item.id}>
              <span>{item.current ? 'Sesión actual' : new Date(item.createdAt).toLocaleString('es-AR', { timeZone: user.timeZone })}</span>
              {!item.current && <button className="text-button" disabled={Boolean(saving)} onClick={() => revoke(item.id)}>Cerrar sesión</button>}
            </li>)}
          </ul>}
          {feedback('sessions')}
        </section>
      </div>
    </div>
  </>;
}
