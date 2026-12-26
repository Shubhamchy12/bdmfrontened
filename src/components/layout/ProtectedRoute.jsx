import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Button, Result, Spin } from 'antd';
import { useAuth } from '../../context/AuthContext.jsx';

// Shown in place (the URL stays on the page that was opened), so once access is
// granted a plain refresh opens the page instead of staying on /unauthorized.
const AccessDenied = ({ needs }) => {
  const navigate = useNavigate();
  const location = useLocation();
  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-200">
      <Result
        status="403"
        title="Access denied"
        subTitle={(
          <span>
            Your account does not have permission to open <b>{location.pathname}</b>.
            {needs ? <><br /><span className="text-xs text-gray-400">Needs: {needs}</span></> : null}
          </span>
        )}
        extra={<Button type="primary" onClick={() => navigate('/dashboard')}>Go to dashboard</Button>}
      />
    </div>
  );
};

// allowRoles: these roles open the page even without the listed permissions
// (the page itself limits what they see).
const ProtectedRoute = ({ children, requiredPermission, requiredAnyPermissions, requiredRole, requiredRoles, allowRoles }) => {
  const { user, loading, hasPermission, hasAnyPermission, isAuthenticated } = useAuth();

  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen">
        <Spin size="large" tip="Loading..." ><span /></Spin>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (user.mustChangePassword) {
    return <Navigate to="/change-password" replace />;
  }

  if (allowRoles?.includes(user.role)) return children;

  if (requiredRole && user.role !== requiredRole) {
    return <AccessDenied needs={`role ${requiredRole}`} />;
  }

  if (requiredRoles?.length && !requiredRoles.includes(user.role)) {
    return <AccessDenied needs={`role ${requiredRoles.join(' / ')}`} />;
  }

  if (requiredPermission && !hasPermission(requiredPermission)) {
    return <AccessDenied needs={requiredPermission} />;
  }

  if (requiredAnyPermissions?.length && !hasAnyPermission(requiredAnyPermissions)) {
    return <AccessDenied needs={`one of ${requiredAnyPermissions.join(', ')}`} />;
  }

  return children;
};

export default ProtectedRoute;
