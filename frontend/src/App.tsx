import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from './components/ProtectedRoute';
import { AdminLayout } from './components/layout/AdminLayout';
import { Loading } from './components/ui/States';
import { AuthProvider, useAuth } from './context/AuthContext';
import { BoardPage } from './pages/kiosk/BoardPage';
import { KioskShell } from './pages/kiosk/KioskShell';

/* Admin pages load on demand so the kiosk bundle stays small. */
const DashboardPage = lazy(() => import('./pages/admin/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const LoginPage = lazy(() => import('./pages/admin/LoginPage').then((m) => ({ default: m.LoginPage })));
const MenuAdminPage = lazy(() => import('./pages/admin/MenuAdminPage').then((m) => ({ default: m.MenuAdminPage })));
const MenuImportPage = lazy(() => import('./pages/admin/MenuImportPage').then((m) => ({ default: m.MenuImportPage })));
const MenuItemFormPage = lazy(() => import('./pages/admin/MenuItemFormPage').then((m) => ({ default: m.MenuItemFormPage })));
const OAuthPage = lazy(() => import('./pages/admin/OAuthPage').then((m) => ({ default: m.OAuthPage })));
const OfferFormPage = lazy(() => import('./pages/admin/OfferFormPage').then((m) => ({ default: m.OfferFormPage })));
const OffersPage = lazy(() => import('./pages/admin/OffersPage').then((m) => ({ default: m.OffersPage })));
const KnowledgePage = lazy(() => import('./pages/admin/KnowledgePage').then((m) => ({ default: m.KnowledgePage })));
const OrderDetailPage = lazy(() => import('./pages/admin/OrderDetailPage').then((m) => ({ default: m.OrderDetailPage })));
const OrdersBoardPage = lazy(() => import('./pages/admin/OrdersBoardPage').then((m) => ({ default: m.OrdersBoardPage })));
const ProfilePage = lazy(() => import('./pages/admin/ProfilePage').then((m) => ({ default: m.ProfilePage })));
const RegisterPage = lazy(() => import('./pages/admin/RegisterPage').then((m) => ({ default: m.RegisterPage })));
const SettingsPage = lazy(() => import('./pages/admin/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const StoreDetailPage = lazy(() => import('./pages/admin/StoreDetailPage').then((m) => ({ default: m.StoreDetailPage })));
const StoreFormPage = lazy(() => import('./pages/admin/StoreFormPage').then((m) => ({ default: m.StoreFormPage })));
const StoresPage = lazy(() => import('./pages/admin/StoresPage').then((m) => ({ default: m.StoresPage })));

export function createQueryClient(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false, retry: 1 } } });
}

function RootRedirect() {
  const { user, isLoading } = useAuth();
  if (isLoading) return <Loading />;
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={user.role === 'staff' && user.store_id ? `/stores/${user.store_id}/orders` : '/dashboard'} replace />;
}

export function AppRoutes() {
  return (
    <Suspense fallback={<div className="wrap"><Loading /></div>}>
    <Routes>
      {/* Kiosk (device key) */}
      <Route path="/k/:slug/board" element={<BoardPage />} />
      <Route path="/k/:slug/*" element={<KioskShell />} />

      {/* Admin (JWT) */}
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/oauth" element={<OAuthPage />} />
      <Route element={<ProtectedRoute><AdminLayout /></ProtectedRoute>}>
        <Route path="/dashboard" element={<ProtectedRoute role="owner"><DashboardPage /></ProtectedRoute>} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/stores" element={<ProtectedRoute role="owner"><StoresPage /></ProtectedRoute>} />
        <Route path="/stores/new" element={<ProtectedRoute role="owner"><StoreFormPage /></ProtectedRoute>} />
        <Route path="/stores/:id" element={<ProtectedRoute role="owner"><StoreDetailPage /></ProtectedRoute>} />
        <Route path="/stores/:id/edit" element={<ProtectedRoute role="owner"><StoreFormPage /></ProtectedRoute>} />
        <Route path="/stores/:id/menu" element={<MenuAdminPage />} />
        <Route path="/stores/:id/menu/new" element={<ProtectedRoute role="owner"><MenuItemFormPage /></ProtectedRoute>} />
        <Route path="/stores/:id/menu/import" element={<ProtectedRoute role="owner"><MenuImportPage /></ProtectedRoute>} />
        <Route path="/stores/:id/menu/:itemId/edit" element={<ProtectedRoute role="owner"><MenuItemFormPage /></ProtectedRoute>} />
        <Route path="/stores/:id/offers" element={<ProtectedRoute role="owner"><OffersPage /></ProtectedRoute>} />
        <Route path="/stores/:id/offers/new" element={<ProtectedRoute role="owner"><OfferFormPage /></ProtectedRoute>} />
        <Route path="/stores/:id/offers/:offerId/edit" element={<ProtectedRoute role="owner"><OfferFormPage /></ProtectedRoute>} />
        <Route path="/stores/:id/knowledge" element={<ProtectedRoute role="owner"><KnowledgePage /></ProtectedRoute>} />
        <Route path="/stores/:id/orders" element={<OrdersBoardPage />} />
        <Route path="/stores/:id/orders/:orderId" element={<OrderDetailPage />} />
      </Route>
      <Route path="/" element={<RootRedirect />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </Suspense>
  );
}

const queryClient = createQueryClient();

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
