import { useEffect, useRef, useState } from 'react';
import { NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { api, requestId, localDate, message, RequestError, useResource } from './client';
import { CardsPage } from './CardsPage';
import { PlanningPage } from './PlanningPage';
import { ReportsPage } from './ReportsPage';
import { DashboardPage } from './DashboardPage';
import { MovementForm, SetupForm } from './forms';
import { Brand, Icon, type IconName } from './icons';
import { AccountsPage, CategoriesPage, MovementsPage, SettingsPage } from './pages';
import { AuthScreen, Notice, ThemeContext } from './ui';
import type { Account, Category, Currency, Movement, MovementKind, Profile } from './types';

const navigation: { path: string; label: string; icon: IconName; desktopOnly?: boolean }[] = [
  { path: '/', label: 'Inicio', icon: 'home' },
  { path: '/planificar', label: 'Planificar', icon: 'calendar' },
  { path: '/reportes', label: 'Reportes', icon: 'report', desktopOnly: true },
  { path: '/movimientos', label: 'Movimientos', icon: 'movements' },
  { path: '/cuentas', label: 'Cuentas', icon: 'wallet' },
  { path: '/tarjetas', label: 'Tarjetas', icon: 'card', desktopOnly: true },
  { path: '/categorias', label: 'Categorías', icon: 'category' },
  { path: '/perfil', label: 'Mi perfil', icon: 'settings' },
];

type ActiveModal = { kind: MovementKind; original?: Movement; key: string } | { type: 'accounts'; original: Account } | { type: 'categories'; original: Category } | 'accounts' | 'categories';

export function App() {
  const [revision, setRevision] = useState(0);
  const [profile, setProfile] = useState<Profile>();
  const navigate = useNavigate();
  const session = useResource<Profile>('/auth/me', revision);
  useEffect(() => { if (session?.data) setProfile(session.data); }, [session]);
  const signedOut = () => { setProfile(undefined); setRevision(value => value + 1); navigate('/'); };
  if (profile) return <Workspace profile={profile} updateProfile={setProfile} signedOut={signedOut} />;
  if (session?.data) return <Workspace profile={session.data} updateProfile={setProfile} signedOut={signedOut} />;
  if (session?.error instanceof RequestError && session.error.status === 401) {
    return <AuthScreen signedIn={() => { setRevision(value => value + 1); navigate('/'); }} />;
  }
  return <main className="boot"><Brand /><Notice error={session?.error} retry={() => setRevision(value => value + 1)} /></main>;
}

function Workspace({ profile, updateProfile, signedOut }: { profile: Profile; updateProfile: (value: Profile) => void; signedOut: () => void }) {
  const { user } = profile;
  const { pathname } = useLocation();
  const workspace = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (workspace.current) workspace.current.scrollTop = 0;
  }, [pathname]);
  const [revision, setRevision] = useState(0);
  const [month, setMonth] = useState(localDate(user.timeZone).slice(0, 7));
  const [currency, setCurrency] = useState<Currency>(user.currency);
  const [modal, setModal] = useState<ActiveModal>();
  const [error, setError] = useState('');
  const [loggingOut, setLoggingOut] = useState(false);
  const accounts = useResource<Account[]>('/accounts', revision);
  const categories = useResource<Category[]>('/categories', revision);
  const resourceError = accounts?.error || categories?.error;
  const refresh = () => setRevision(value => value + 1);
  const add = (kind: MovementKind) => setModal({ kind, key: requestId() });
  const edit = (item: Movement) => setModal({ kind: item.kind, original: item, key: item.id });
  const finish = () => { setModal(undefined); refresh(); };

  useEffect(() => {
    if (resourceError instanceof RequestError && resourceError.status === 401) signedOut();
  }, [resourceError, signedOut]);

  async function logout() {
    setLoggingOut(true);
    setError('');
    try { await api('/auth/logout', { method: 'POST', data: {} }); signedOut(); }
    catch (error) {
      if (error instanceof RequestError && error.status === 401) signedOut();
      else setError(message(error));
    } finally { setLoggingOut(false); }
  }

  return <div className="app-shell" data-theme={user.theme}>
    <a className="skip" href="#main-content">Saltear al contenido</a>
    <aside className="sidebar">
      <NavLink to="/" aria-label="Colchón, inicio"><Brand /></NavLink>
      <nav aria-label="Principal">{navigation.map(item => <NavLink key={item.path} to={item.path} end
        className={({ isActive }) => [
          item.desktopOnly && 'desktop-nav-only',
          isActive && 'active',
          pathname === '/tarjetas' && item.path === '/cuentas' && 'mobile-parent-active',
        ].filter(Boolean).join(' ')}>
        <Icon name={item.icon} size={20} /><span>{item.label}</span>
      </NavLink>)}</nav>
      <div className="sidebar-bottom"><span>Tu plata, con respaldo.</span><button className="text-button" onClick={logout} disabled={loggingOut}><Icon name="logout" size={18} /> Salir</button></div>
      <button className="mobile-add button primary" aria-label="Nuevo movimiento" disabled={!accounts?.data || !categories?.data} onClick={() => add('EXPENSE')}><Icon name="plus" size={26} /></button>
    </aside>
    <div className="workspace" ref={workspace}>
      <header className="topbar">
        <div className="topbar-brand"><NavLink to="/" aria-label="Colchón, inicio"><Brand /></NavLink></div>
        <div className="topbar-actions">
          <button className="button primary add-top" disabled={!accounts?.data || !categories?.data} onClick={() => add('EXPENSE')}><Icon name="plus" size={20} /> Nuevo movimiento</button>
          <NavLink to="/perfil" className="avatar" aria-label="Mi perfil">{user.name.slice(0, 1).toUpperCase()}</NavLink>
        </div>
      </header>
      <main id="main-content" className="main-content" tabIndex={-1}>
        {error && <p role="alert" className="notice error">{error}</p>}
        {accounts?.data && categories?.data ? <Routes>
          <Route index element={<DashboardPage user={user} month={month} setMonth={setMonth} currency={currency} setCurrency={setCurrency}
            categories={categories.data} revision={revision} refresh={refresh} add={add} edit={edit} />} />
          <Route path="/reportes" element={<ReportsPage month={month} setMonth={setMonth} currency={currency} setCurrency={setCurrency}
            categories={categories.data} revision={revision} refresh={refresh} />} />
          <Route path="/planificar" element={<PlanningPage user={user} accounts={accounts.data} categories={categories.data} revision={revision} refresh={refresh} />} />
          <Route path="/movimientos" element={<MovementsPage categories={categories.data} accounts={accounts.data} edit={edit} add={() => add('EXPENSE')} revision={revision} currentMonth={localDate(user.timeZone).slice(0, 7)} />} />
          <Route path="/tarjetas" element={<CardsPage user={user} revision={revision} refresh={refresh} />} />
          <Route path="/cuentas" element={<AccountsPage revision={revision} refresh={refresh}
            add={() => setModal('accounts')} transfer={() => add('TRANSFER')} editAccount={original => setModal({ type: 'accounts', original })} />} />
          <Route path="/categorias" element={<CategoriesPage categories={categories.data}
            add={() => setModal('categories')} changeIcon={original => setModal({ type: 'categories', original })} />} />
          <Route path="/perfil" element={<><SettingsPage user={user} update={value => { updateProfile(value); setCurrency(value.user.currency); }} />
            <button className="button neutral mobile-logout" onClick={logout} disabled={loggingOut}><Icon name="logout" size={18} /> Salir</button></>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes> : <Notice error={resourceError} retry={refresh} />}
      </main>
    </div>
    {modal && accounts?.data && categories?.data && <ThemeContext.Provider value={user.theme}>
      {typeof modal === 'string' ? <SetupForm type={modal} user={user} done={finish} close={() => setModal(undefined)} />
        : 'type' in modal
          ? <SetupForm type={modal.type} user={user} destinations={accounts?.data} original={modal.original} done={finish} close={() => setModal(undefined)} />
          : <MovementForm key={modal.key} initial={modal.kind} original={modal.original} accounts={accounts.data} categories={categories.data}
          user={user} close={() => setModal(undefined)} done={finish} duplicate={movement => setModal({ kind: movement.kind, original: { ...movement, id: '' }, key: requestId() })} />}
    </ThemeContext.Provider>}
  </div>;
}
