import { Navigate, useLocation } from 'react-router-dom';
import { useFarmerAuth } from '@context/FarmerAuthContext';

/** Farmer-portal counterpart to components/common/ProtectedRoute — no RBAC, just
 * "is a farmer logged in", since the portal has exactly one kind of visitor. */
export default function FarmerProtectedRoute({ children }) {
  const { isAuthenticated } = useFarmerAuth();
  const location = useLocation();

  if (!isAuthenticated) {
    return <Navigate to="/" state={{ intent: 'farmer', from: location }} replace />;
  }
  return children;
}
