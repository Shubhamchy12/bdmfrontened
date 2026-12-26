import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Badge, Button, Dropdown, Modal, Tag } from 'antd';
import {
  AimOutlined, AppstoreOutlined, ArrowLeftOutlined, BarChartOutlined, CalendarOutlined, CarOutlined,
  CheckSquareOutlined, DollarOutlined, EnvironmentOutlined, FileTextOutlined, HistoryOutlined, HomeOutlined,
  LogoutOutlined, MessageOutlined, ShopOutlined, ShoppingCartOutlined, TeamOutlined, TrophyOutlined, WalletOutlined,
  DesktopOutlined,
} from '@ant-design/icons';
import { useAuth } from '../../context/AuthContext.jsx';
import fieldService from '../../services/fieldService.js';
import useFieldTracking, { TRACKING_LABEL } from '../../components/field/useFieldTracking.js';
import LeadAlertPopup from '../../components/crm/LeadAlertPopup.jsx';
import { AUTO_SELFIE_KEY_PREFIX, StartDayButton } from './DayActions.jsx';

// Forget "camera already shown this sign-in" so the next login opens it again.
const clearAutoSelfieFlags = () => {
  try {
    Object.keys(sessionStorage).filter((k) => k.startsWith(AUTO_SELFIE_KEY_PREFIX)).forEach((k) => sessionStorage.removeItem(k));
  } catch { /* storage unavailable */ }
};

/** The 14 sections of the Sales Executive web dashboard, plus Home. */
export const FIELD_SECTIONS = [
  { key: 'home', path: '/field', label: 'Home', icon: HomeOutlined },
  { key: 'leads', path: '/field/leads', label: 'My Leads', icon: TeamOutlined, permission: 'lead.app' },
  { key: 'visits', path: '/field/visits', label: "Today's Visits", icon: CarOutlined, permission: 'se.route.plan' },
  { key: 'dealers', path: '/field/dealers', label: 'Dealers', icon: ShopOutlined, permission: 'se.dealer.insights' },
  { key: 'attendance', path: '/field/attendance', label: 'Attendance', icon: CheckSquareOutlined, permission: 'se.attendance.view' },
  { key: 'location', path: '/field/location', label: 'Live Location', icon: AimOutlined, permission: 'se.attendance.view' },
  { key: 'route', path: '/field/route', label: 'Route History', icon: HistoryOutlined, permission: 'sales.executive.app' },
  { key: 'expenses', path: '/field/expenses', label: 'Expenses', icon: WalletOutlined, permission: 'sales.executive.app' },
  { key: 'collections', path: '/field/collections', label: 'Collections', icon: DollarOutlined, permission: 'se.collections.view' },
  { key: 'quotations', path: '/field/quotations', label: 'Quotations', icon: FileTextOutlined, permission: 'quotation.management' },
  { key: 'orders', path: '/field/orders', label: 'Orders', icon: ShoppingCartOutlined, permission: 'sales.order.dashboard' },
  { key: 'followups', path: '/field/follow-ups', label: 'Follow-ups', icon: CalendarOutlined, permission: 'sales.executive.app' },
  { key: 'targets', path: '/field/targets', label: 'Sales Targets', icon: TrophyOutlined, permission: 'se.targets.view' },
  { key: 'chat', path: '/field/chat', label: 'Dealer Chat', icon: MessageOutlined, permission: 'se.dealer.insights' },
  { key: 'performance', path: '/field/performance', label: 'My Performance', icon: BarChartOutlined, permission: 'sales.executive.app' },
];

const BOTTOM_TABS = ['home', 'visits', 'leads', 'dealers'];

const FieldContext = createContext(null);
export const useField = () => useContext(FieldContext);

const DAY_STATUS = {
  not_started: { text: 'Day not started', color: 'default' },
  on_duty: { text: 'On duty', color: 'blue' },
  on_visit: { text: 'On a visit', color: 'orange' },
  day_ended: { text: 'Day ended', color: 'purple' },
};

export default function FieldLayout({ children }) {
  const { user, logout, hasPermission } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [day, setDay] = useState(null);
  const [loadingDay, setLoadingDay] = useState(true);
  const [dayError, setDayError] = useState('');
  const [unread, setUnread] = useState(0);
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);

  const sections = useMemo(() => FIELD_SECTIONS.filter((s) => !s.permission || hasPermission(s.permission)), [hasPermission]);

  const refreshDay = useCallback(async ({ quiet = false } = {}) => {
    if (!quiet) setLoadingDay(true);
    try {
      const res = await fieldService.day(undefined, { trail: false, silent: quiet });
      setDay(res.data);
      setDayError('');
      return res.data;
    } catch (e) {
      setDayError(e.message || 'Could not load your day.');
      return null;
    } finally {
      setLoadingDay(false);
    }
  }, []);

  useEffect(() => { refreshDay(); }, [refreshDay]);
  // Keep counts fresh while the app is open, quietly.
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === 'visible') refreshDay({ quiet: true }); }, 120000);
    return () => clearInterval(t);
  }, [refreshDay]);
  useEffect(() => {
    if (!hasPermission('se.dealer.insights') && !hasPermission('sales.executive.app')) return undefined;
    const load = () => fieldService.unreadCount().then((r) => setUnread(r?.data?.count || 0)).catch(() => {});
    load();
    const t = setInterval(load, 60000);
    return () => clearInterval(t);
  }, [hasPermission]);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);

  const attendance = day?.attendance || null;
  const onDuty = Boolean(attendance?.punchIn && !attendance?.punchOut);
  const tracking = useFieldTracking({ enabled: onDuty, activeVisit: day?.activeVisit || null });

  const current = [...sections].sort((a, b) => b.path.length - a.path.length).find((s) => location.pathname === s.path || location.pathname.startsWith(`${s.path}/`)) || sections[0];
  const isHome = location.pathname === '/field' || location.pathname === '/field/';
  const dayStatus = DAY_STATUS[day?.status?.status] || DAY_STATUS.not_started;
  const trackLabel = TRACKING_LABEL[tracking.state] || TRACKING_LABEL.off;

  const value = useMemo(() => ({ day, loadingDay, dayError, refreshDay, tracking, onDuty, attendance, sections, unread, setUnread }),
    [day, loadingDay, dayError, refreshDay, tracking, onDuty, attendance, sections, unread]);

  const menu = {
    items: [
      {
        key: 'web',
        icon: <DesktopOutlined />,
        label: 'Open full web app',
        // Location sharing only runs inside the field app, so say so before leaving it.
        onClick: () => (onDuty
          ? Modal.confirm({
            title: 'Leave the field app?',
            content: 'Location sharing pauses while you are in the full web app. Come back here to resume it. Quotations and orders can be handled here without leaving.',
            okText: 'Open full web app',
            cancelText: 'Stay here',
            onOk: () => navigate('/se-app/leads'),
          })
          : navigate('/se-app/leads')),
      },
      { key: 'logout', icon: <LogoutOutlined />, label: 'Sign out', danger: true, onClick: () => { clearAutoSelfieFlags(); logout(); } },
    ],
  };

  const navItem = (s, compact = false) => {
    const Icon = s.icon;
    const showBadge = s.key === 'chat' && unread > 0;
    return (
      <NavLink
        key={s.key}
        to={s.path}
        end={s.path === '/field'}
        className={({ isActive }) => (compact
          ? `flex flex-1 flex-col items-center justify-center gap-0.5 py-1.5 text-[11px] ${isActive ? 'text-[#FF5F03]' : 'text-gray-500'}`
          : `flex items-center gap-3 rounded-lg px-3 py-2 text-sm ${isActive ? 'bg-orange-50 font-semibold text-[#FF5F03]' : 'text-gray-700 hover:bg-gray-50'}`)}
      >
        <Badge count={showBadge ? unread : 0} size="small" offset={[4, -2]}><Icon style={{ fontSize: compact ? 20 : 16 }} /></Badge>
        <span>{s.label}</span>
      </NavLink>
    );
  };

  return (
    <FieldContext.Provider value={value}>
      <div className="flex min-h-screen bg-gray-50">
        {/* Desktop / tablet: every section on the left */}
        <aside className="sticky top-0 hidden h-screen w-60 flex-shrink-0 overflow-y-auto border-r border-gray-200 bg-white p-3 lg:block">
          <div className="mb-4 px-2">
            <div className="text-lg font-bold text-[#FF5F03]">BDM Field</div>
            <div className="truncate text-xs text-gray-500">{user?.name} · Market Executive</div>
          </div>
          <nav className="space-y-0.5">{sections.map((s) => navItem(s))}</nav>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 border-b border-gray-200 bg-white/95 backdrop-blur">
            <div className="mx-auto flex max-w-5xl items-center gap-2 px-3 py-2">
              {!isHome && (
                <Button type="text" icon={<ArrowLeftOutlined />} aria-label="Back" onClick={() => navigate(-1)} className="lg:hidden" />
              )}
              <div className="min-w-0 flex-1">
                <div className="truncate text-base font-semibold text-gray-800">{isHome ? `Hi, ${user?.name?.split(' ')[0] || 'there'}` : current?.label}</div>
                <div className="flex flex-wrap items-center gap-1">
                  <Tag color={dayStatus.color} className="!m-0 !text-[10px]">{dayStatus.text}</Tag>
                  {onDuty && (
                    <Tag color={trackLabel.color} className="!m-0 cursor-pointer !text-[10px]" icon={<EnvironmentOutlined />} onClick={() => navigate('/field/location')}>
                      {trackLabel.text}
                    </Tag>
                  )}
                  {!online && <Tag color="red" className="!m-0 !text-[10px]">No internet</Tag>}
                </div>
              </div>
              <Dropdown menu={menu} trigger={['click']} placement="bottomRight">
                <Button shape="circle" className="!bg-orange-50 !text-[#FF5F03]">{(user?.name || '?').slice(0, 1).toUpperCase()}</Button>
              </Dropdown>
            </div>
          </header>

          <main className="mx-auto w-full max-w-5xl flex-1 px-3 pb-24 pt-3 lg:pb-6">{children}</main>

          {/* Phone: bottom tabs */}
          <nav className="fixed inset-x-0 bottom-0 z-30 flex border-t border-gray-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
            {BOTTOM_TABS.map((k) => sections.find((s) => s.key === k)).filter(Boolean).map((s) => navItem(s, true))}
            <NavLink to="/field/more" className={({ isActive }) => `flex flex-1 flex-col items-center justify-center gap-0.5 py-1.5 text-[11px] ${isActive ? 'text-[#FF5F03]' : 'text-gray-500'}`}>
              <Badge dot={unread > 0}><AppstoreOutlined style={{ fontSize: 20 }} /></Badge>
              <span>More</span>
            </NavLink>
          </nav>
        </div>
        <LeadAlertPopup />
        {/* Accounts' reply to an enquiry no longer pops up: it shows on the quotation line. */}
        {/* Opens the attendance selfie camera by itself after sign-in, on whichever field
            page the executive lands, if today's day has not started yet. */}
        {hasPermission('se.attendance.view') && <StartDayButton autoStart hideButton userId={user?._id} />}
      </div>
    </FieldContext.Provider>
  );
}

/** "More" page on phones: every section as a grid tile. */
export function FieldMore() {
  const { sections, unread } = useField();
  return (
    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
      {sections.filter((s) => s.key !== 'home').map((s) => {
        const Icon = s.icon;
        return (
          <NavLink key={s.key} to={s.path} className="flex flex-col items-center gap-1 rounded-xl border border-gray-200 bg-white px-2 py-4 text-center text-xs text-gray-700 active:bg-orange-50">
            <Badge count={s.key === 'chat' ? unread : 0} size="small"><Icon style={{ fontSize: 24, color: '#FF5F03' }} /></Badge>
            <span>{s.label}</span>
          </NavLink>
        );
      })}
    </div>
  );
}
