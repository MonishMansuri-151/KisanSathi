import { Component, Suspense, lazy, useEffect, type ReactNode } from 'react';
import { BrowserRouter, Outlet, Route, Routes } from 'react-router-dom';
import { ProtectedRoute, PublicAuthRoute } from './components/auth/RouteGuards';
import { AppShell } from './components/layout/AppShell';
import { Alert, Button, Card, Spinner } from './components/ui';
import { buildOwnerScope } from './db';
import { HomePage } from './pages/HomePage';
import { PrivacyPolicyPage, TermsPage } from './pages/LegalPages';
import { LoginPage } from './pages/LoginPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { PhoneAuthPage } from './pages/PhoneAuthPage';
import { VerifyOtpPage } from './pages/VerifyOtpPage';
import { useAuthStore } from './stores/authStore';
import { useOfflineStore } from './stores/offlineStore';

const CropDoctorPage = lazy(() =>
  import('./pages/CropDoctorPage').then((m) => ({ default: m.CropDoctorPage }))
);
const DiagnosisResultPage = lazy(() =>
  import('./pages/DiagnosisResultPage').then((m) => ({ default: m.DiagnosisResultPage }))
);
const MarketplacePage = lazy(() =>
  import('./pages/MarketplacePage').then((m) => ({ default: m.MarketplacePage }))
);
const ProductDetailPage = lazy(() =>
  import('./pages/ProductDetailPage').then((m) => ({ default: m.ProductDetailPage }))
);
const MarketplaceComparePage = lazy(() =>
  import('./pages/MarketplaceComparePage').then((m) => ({ default: m.MarketplaceComparePage }))
);
const WeatherPage = lazy(() =>
  import('./pages/WeatherPage').then((m) => ({ default: m.WeatherPage }))
);
const HistoryPage = lazy(() =>
  import('./pages/HistoryPage').then((m) => ({ default: m.HistoryPage }))
);
const DesignSystemPage = lazy(() =>
  import('./pages/DesignSystemPage').then((m) => ({ default: m.DesignSystemPage }))
);

function RouteLoadingFallback() {
  return (
    <div className="flex items-center justify-center py-12">
      <Spinner label="Loading page..." />
    </div>
  );
}

class RouteChunkErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  componentDidCatch() {
    // Prevent uncaught chunk-load crash if a route is requested before SW precache completes.
  }

  render() {
    if (this.state.hasError) {
      return (
        <Card className="space-y-3">
          <Alert variant="warning" title="Page unavailable">
            Unable to load this page right now. Check your connection or reload the app.
          </Alert>
          <Button type="button" variant="primary" onClick={() => window.location.reload()}>
            Reload
          </Button>
        </Card>
      );
    }
    return this.props.children;
  }
}

function ProtectedShellLayout() {
  return (
    <AppShell>
      <RouteChunkErrorBoundary>
        <Suspense fallback={<RouteLoadingFallback />}>
          <Outlet />
        </Suspense>
      </RouteChunkErrorBoundary>
    </AppShell>
  );
}

export function App() {
  const initializeAuth = useAuthStore((s) => s.initializeAuth);
  const authStatus = useAuthStore((s) => s.status);
  const authUid = useAuthStore((s) => s.user?.uid);
  const setOnline = useOfflineStore((s) => s.setOnline);
  const loadInitialOfflineState = useOfflineStore((s) => s.loadInitialState);
  const syncNow = useOfflineStore((s) => s.syncNow);

  useEffect(() => {
    const cleanup = initializeAuth();
    return cleanup;
  }, [initializeAuth]);

  const ownerScope = buildOwnerScope(authStatus === 'authenticated' ? authUid : null);

  useEffect(() => {
    if (authStatus !== 'authenticated' && authStatus !== 'guest') {
      return undefined;
    }
    void loadInitialOfflineState(ownerScope);

    const handleOnline = () => {
      setOnline(true);
      void syncNow({ scope: ownerScope });
    };
    const handleOffline = () => {
      setOnline(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    if (typeof navigator === 'undefined' || navigator.onLine !== false) {
      void syncNow({ scope: ownerScope });
    }

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [authStatus, ownerScope, loadInitialOfflineState, setOnline, syncNow]);

  return (
    <BrowserRouter>
      <Routes>
        <Route element={<PublicAuthRoute />}>
          <Route path="/login" element={<LoginPage mode="login" />} />
          <Route path="/signup" element={<LoginPage mode="signup" />} />
          <Route path="/auth/phone" element={<PhoneAuthPage />} />
          <Route path="/auth/verify-otp" element={<VerifyOtpPage />} />
        </Route>

        <Route path="/privacy" element={<PrivacyPolicyPage />} />
        <Route path="/terms" element={<TermsPage />} />

        <Route element={<ProtectedRoute allowGuest />}>
          <Route element={<ProtectedShellLayout />}>
            <Route path="/" element={<HomePage />} />
            <Route path="/crop-doctor" element={<CropDoctorPage />} />
            <Route path="/diagnosis/:diagnosisId" element={<DiagnosisResultPage />} />
            <Route path="/marketplace" element={<MarketplacePage />} />
            <Route path="/marketplace/products/:productId" element={<ProductDetailPage />} />
            <Route path="/marketplace/compare" element={<MarketplaceComparePage />} />
            <Route path="/weather" element={<WeatherPage />} />
            <Route path="/history" element={<HistoryPage />} />
            <Route path="/design-system" element={<DesignSystemPage />} />
          </Route>
        </Route>

        <Route
          path="*"
          element={
            <div className="min-h-screen bg-surface-page px-4 py-12">
              <NotFoundPage />
            </div>
          }
        />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
