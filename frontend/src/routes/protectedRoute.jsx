import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

/**
 * Guards routes that need a logged-in user.
 * Optional allowedRoles, e.g. <ProtectedRoute allowedRoles={['admin']} />
 *
 * This only controls what the UI shows. The backend still checks
 * the token and role on every request.
 */
export default function ProtectedRoute({ allowedRoles }) {
  const { isAuthenticated, role } = useAuth();
  const location = useLocation();

  // Not logged in: go to login, remembering where the user wanted to go.
  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  // Logged in, but this role may not open this page.
  if (allowedRoles && !allowedRoles.includes(role)) {
    return <Navigate to="/" replace state={{ accessDenied: true }} />;
  }

  // Allowed: render the child route.
  return <Outlet />;
}
