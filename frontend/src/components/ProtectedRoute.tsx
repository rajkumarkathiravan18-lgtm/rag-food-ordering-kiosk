import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import type { Role } from '../types';
import { Loading } from './ui/States';

export function ProtectedRoute({ children, role }: { children: ReactNode; role?: Role }) {
  const { user, isLoading } = useAuth();
  const location = useLocation();
  if (isLoading) return <div className="wrap"><Loading /></div>;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (role && user.role !== role) return <Navigate to={user.store_id ? `/stores/${user.store_id}/orders` : '/dashboard'} replace />;
  return <>{children}</>;
}
