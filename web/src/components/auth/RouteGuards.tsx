import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { Card, Spinner } from '../ui';
import { useAuthStore } from '../../stores/authStore';

function AuthLoadingScreen() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-surface-page px-4">
      <Card className="w-full max-w-sm text-center">
        <div className="flex justify-center py-2">
          <Spinner label="Restoring session..." />
        </div>
      </Card>
    </div>
  );
}

export interface ProtectedRouteProps {
  allowGuest?: boolean;
}

export function ProtectedRoute({ allowGuest = true }: ProtectedRouteProps) {
  const status = useAuthStore((s) => s.status);
  const location = useLocation();

  if (status === 'loading') {
    return <AuthLoadingScreen />;
  }

  if (status === 'unauthenticated') {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  if (!allowGuest && status === 'guest') {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  return <Outlet />;
}

export function PublicAuthRoute() {
  const status = useAuthStore((s) => s.status);

  if (status === 'loading') {
    return <AuthLoadingScreen />;
  }

  if (status === 'authenticated') {
    return <Navigate to="/" replace />;
  }

  return <Outlet />;
}
