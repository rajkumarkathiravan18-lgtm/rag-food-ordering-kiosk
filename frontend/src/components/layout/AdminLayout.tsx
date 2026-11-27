import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { cn } from '../../lib/utils';
import { MeshBackground } from './MeshBackground';

const link = ({ isActive }: { isActive: boolean }) =>
  cn('rounded-[10px] px-3 py-2 text-sm font-bold text-saffron-ink no-underline', isActive ? 'bg-saffron-ink text-saffron' : 'hover:bg-saffron-ink/10');

export function AdminLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const owner = user?.role === 'owner';
  return (
    <div className="min-h-screen">
      <MeshBackground />
      <header className="bar">
        <div className="wrap">
          <NavLink to={owner ? '/dashboard' : `/stores/${user?.store_id ?? ''}/orders`} className="logo" aria-label="Crunchbox admin home">
            <i aria-hidden="true" />Crunchbox
          </NavLink>
          <nav aria-label="Main" className="flex flex-wrap gap-1">
            {owner && <NavLink to="/dashboard" className={link}>Dashboard</NavLink>}
            {owner && <NavLink to="/stores" className={link}>Stores</NavLink>}
            {!owner && user?.store_id && <NavLink to={`/stores/${user.store_id}/orders`} className={link}>Orders</NavLink>}
            {!owner && user?.store_id && <NavLink to={`/stores/${user.store_id}/menu`} className={link}>Menu</NavLink>}
            <NavLink to="/settings" className={link}>Settings</NavLink>
          </nav>
          <div className="bar-actions">
            <NavLink to="/profile" className="bar-btn inline-flex items-center no-underline" aria-label="Your profile">
              {user?.full_name || user?.email}
            </NavLink>
            <button type="button" className="bar-btn" onClick={async () => { await logout(); navigate('/login'); }}>Sign out</button>
          </div>
        </div>
      </header>
      <main className="wrap pb-16 pt-7">
        <Outlet />
      </main>
    </div>
  );
}
