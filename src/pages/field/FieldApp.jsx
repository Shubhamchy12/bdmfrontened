// Routes of the Sales Executive web app, mounted at /field/* outside the admin layout.
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import FieldLayout, { FieldMore } from './FieldLayout.jsx';
import FieldHome from './FieldHome.jsx';
import FieldVisits from './FieldVisits.jsx';
import { FieldChat, FieldDealers, FieldLeads } from './FieldPeople.jsx';
import { FieldCollections, FieldExpenses } from './FieldMoney.jsx';
import { FieldFollowUps, FieldOrders, FieldQuotations } from './FieldSales.jsx';
import { FieldAttendance, FieldLocation, FieldRoute } from './FieldTracking.jsx';
import { FieldPerformance, FieldTargets } from './FieldProgress.jsx';

function Gate({ permission, children }) {
  const { hasPermission } = useAuth();
  return !permission || hasPermission(permission) ? children : <Navigate to="/field" replace />;
}

export default function FieldApp() {
  const { hasPermission } = useAuth();
  // The field app is for people who do field work (the Sales Executive role and anyone
  // given the SE app permission). Everyone else goes back to the normal dashboard.
  if (!hasPermission('sales.executive.app')) return <Navigate to="/dashboard" replace />;
  return (
    <FieldLayout>
      <Routes>
        <Route index element={<FieldHome />} />
        <Route path="more" element={<FieldMore />} />
        <Route path="leads" element={<Gate permission="lead.app"><FieldLeads /></Gate>} />
        <Route path="visits" element={<Gate permission="se.route.plan"><FieldVisits /></Gate>} />
        <Route path="dealers" element={<Gate permission="se.dealer.insights"><FieldDealers /></Gate>} />
        <Route path="attendance" element={<Gate permission="se.attendance.view"><FieldAttendance /></Gate>} />
        <Route path="location" element={<Gate permission="se.attendance.view"><FieldLocation /></Gate>} />
        <Route path="route" element={<FieldRoute />} />
        <Route path="expenses" element={<FieldExpenses />} />
        <Route path="collections" element={<Gate permission="se.collections.view"><FieldCollections /></Gate>} />
        <Route path="quotations" element={<Gate permission="quotation.management"><FieldQuotations /></Gate>} />
        <Route path="orders" element={<Gate permission="sales.order.dashboard"><FieldOrders /></Gate>} />
        <Route path="follow-ups" element={<FieldFollowUps />} />
        <Route path="targets" element={<Gate permission="se.targets.view"><FieldTargets /></Gate>} />
        <Route path="chat" element={<Gate permission="se.dealer.insights"><FieldChat /></Gate>} />
        <Route path="performance" element={<FieldPerformance />} />
        <Route path="*" element={<Navigate to="/field" replace />} />
      </Routes>
    </FieldLayout>
  );
}
