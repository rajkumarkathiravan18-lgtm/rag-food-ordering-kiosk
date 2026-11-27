import { NavLink } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { cn } from '../../lib/utils';

export function StoreTabs({ storeId }: { storeId: number }) {
  const { user } = useAuth();
  const owner = user?.role === 'owner';
  const tabs: [string, string, boolean][] = [
    ['Overview', `/stores/${storeId}`, owner],
    ['Menu', `/stores/${storeId}/menu`, true],
    ['Offers', `/stores/${storeId}/offers`, owner],
    ['Knowledge', `/stores/${storeId}/knowledge`, owner],
    ['Orders', `/stores/${storeId}/orders`, true],
  ];
  return (
    <nav aria-label="Store sections" className="tabs">
      {tabs.filter((t) => t[2]).map(([label, to]) => (
        <NavLink
          key={to}
          to={to}
          end={label === 'Overview'}
          className={({ isActive }) => cn('chip inline-flex items-center no-underline', isActive && '!border-ink !bg-ink !text-bg')}
        >
          {label}
        </NavLink>
      ))}
    </nav>
  );
}
