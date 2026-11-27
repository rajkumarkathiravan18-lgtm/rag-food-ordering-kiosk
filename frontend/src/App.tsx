import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from './components/ProtectedRoute';
import { AdminLayout } from './components/layout/AdminLayout';
import { Loading } from './components/ui/States';
import { AuthProvider, useAuth } from './context/AuthContext';
import { DashboardPage } from './pages/admin/DashboardPage';
import { LoginPage } from './pages/admin/LoginPage';
import { MenuAdminPage } from './pages/admin/MenuAdminPage';
import { MenuImportPage } from './pages/admin/MenuImportPage';
import { MenuItemFormPage } from './pages/admin/MenuItemFormPage';
import { OAuthPage } from './pages/admin/OAuthPage';
import { OfferFormPage } from './pages/admin/OfferFormPage';
import { OffersPage } from './pages/admin/OffersPage';
import { OrderDetailPage } from './pages/admin/OrderDetailPage';
import { OrdersBoardPage } from './pages/admin/OrdersBoardPage';
import { ProfilePage } from './pages/admin/ProfilePage';
import { RegisterPage } from './pages/admin/RegisterPage';
import { SettingsPage } from './pages/admin/SettingsPage';
import { StoreDetailPage } from './pages/admin/StoreDetailPage';
import { StoreFormPage } from './pages/admin/StoreFormPage';
import { StoresPage } from './pages/admin/StoresPage';
import { BoardPage } from './pages/kiosk/BoardPage';
import { KioskShell } from './pages/kiosk/KioskShell';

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
        <Route path="/stores/:id/orders" element={<OrdersBoardPage />} />
        <Route path="/stores/:id/orders/:orderId" element={<OrderDetailPage />} />
      </Route>
      <Route path="/" element={<RootRedirect />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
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
