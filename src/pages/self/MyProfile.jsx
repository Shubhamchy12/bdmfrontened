import { useEffect, useState } from 'react';
import { Alert, Card, Descriptions, Spin, Tabs, Tag } from 'antd';
import selfService from '../../services/selfService.js';
import CheckInCard from './CheckInCard.jsx';
import MyAttendance from './MyAttendance.jsx';
import MyLeaves from './MyLeaves.jsx';
import MySalary from './MySalary.jsx';
import { formatDate } from './format.js';
import { useAuth } from '../../context/AuthContext.jsx';

const show = (value) => (value === undefined || value === null || value === '' ? '—' : value);

const branchLabel = (b) => (b && typeof b === 'object' ? `${b.name || ''}${b.branchCode ? ` (${b.branchCode})` : ''}` : '');
const companyLabel = (c) => (c && typeof c === 'object' ? c.tradeName || c.legalName || c.name || '' : '');

function LoginOnlyProfile({ user }) {
  if (!user) return <Alert type="error" showIcon message="Could not load your profile. Please log in again." />;
  const branches = (user.assignedBranches || []).map(branchLabel).filter(Boolean);
  const companies = [...new Set([
    ...(user.assignedCompanies || user.companies || []).map(companyLabel),
    ...(user.assignedBranches || []).map((b) => companyLabel(b?.company)),
  ].filter(Boolean))];
  return (
    <div className="space-y-3">
      <h1 className="text-lg font-semibold text-gray-800">My Profile</h1>
      <Card size="small" title="Login Account">
        <Descriptions size="small" column={{ xs: 1, sm: 2, lg: 3 }} bordered>
          <Descriptions.Item label="Name">{show(user.name)}</Descriptions.Item>
          <Descriptions.Item label="Username">{show(user.username)}</Descriptions.Item>
          <Descriptions.Item label="Role">{show(String(user.role || '').replace(/_/g, ' '))}</Descriptions.Item>
          <Descriptions.Item label="Mobile">{show(user.phone)}</Descriptions.Item>
          <Descriptions.Item label="Email">{show(user.email)}</Descriptions.Item>
          <Descriptions.Item label="Status"><Tag color={user.isActive === false ? 'default' : 'green'}>{user.isActive === false ? 'Inactive' : 'Active'}</Tag></Descriptions.Item>
          <Descriptions.Item label="Company">{companies.length ? companies.join(', ') : '—'}</Descriptions.Item>
          <Descriptions.Item label="Branch" span={2}>{branches.length ? branches.join(', ') : '—'}</Descriptions.Item>
        </Descriptions>
      </Card>
      <Alert type="info" showIcon message="Employee details (joining date, salary, bank, attendance) tabhi dikhengi jab HR aapke login ko Employee Master mein kisi employee se link karega." />
    </div>
  );
}

export default function MyProfile() {
  const { user: authUser } = useAuth();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);
  const [tab, setTab] = useState('attendance');
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await selfService.getProfile();
        if (active && res?.success) setData(res.data);
      } catch {
        // The API client already shows the error.
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, []);

  if (loading) return <div className="flex justify-center py-16"><Spin /></div>;
  // No Employee record linked to this login (or no self-service access): still show
  // the login account details instead of an empty page.
  if (!data || !data.linked) return <LoginOnlyProfile user={authUser} />;

  const { employee: emp, user } = data;

  const details = (
    <div className="space-y-3">
      <Card size="small" title="Employee Details">
        <Descriptions size="small" column={{ xs: 1, sm: 2, lg: 3 }} bordered>
          <Descriptions.Item label="Name">{show(emp.name)}</Descriptions.Item>
          <Descriptions.Item label="Employee Code">{show(emp.empId)}</Descriptions.Item>
          <Descriptions.Item label="Status"><Tag color={emp.status === 'Active' ? 'green' : 'default'}>{show(emp.status)}</Tag></Descriptions.Item>
          <Descriptions.Item label="Designation">{show(emp.designation)}</Descriptions.Item>
          <Descriptions.Item label="Department">{show(emp.department)}</Descriptions.Item>
          <Descriptions.Item label="Employment Type">{show(emp.employmentType)}</Descriptions.Item>
          <Descriptions.Item label="Branch">{show(emp.branch)}{emp.branchCode ? ` (${emp.branchCode})` : ''}</Descriptions.Item>
          <Descriptions.Item label="Company">{emp.companies?.length ? emp.companies.join(', ') : '—'}</Descriptions.Item>
          <Descriptions.Item label="Date of Joining">{formatDate(emp.dateOfJoining)}</Descriptions.Item>
          <Descriptions.Item label="Reporting Manager">{show(emp.reportingManager)}</Descriptions.Item>
          <Descriptions.Item label="Shift">{show(emp.shift)}</Descriptions.Item>
          <Descriptions.Item label="Work Location">{show(emp.workLocation)}</Descriptions.Item>
        </Descriptions>
      </Card>

      <Card size="small" title="Contact">
        <Descriptions size="small" column={{ xs: 1, sm: 2, lg: 3 }} bordered>
          <Descriptions.Item label="Mobile">{show(emp.mobile)}</Descriptions.Item>
          <Descriptions.Item label="Alternate Mobile">{show(emp.alternateMobile)}</Descriptions.Item>
          <Descriptions.Item label="Email">{show(emp.email)}</Descriptions.Item>
          <Descriptions.Item label="Emergency Contact">{show(emp.emergencyContact)}</Descriptions.Item>
          <Descriptions.Item label="Address" span={2}>{show(emp.address)}</Descriptions.Item>
        </Descriptions>
      </Card>

      <Card size="small" title="Bank & Identity (masked)">
        <Descriptions size="small" column={{ xs: 1, sm: 2, lg: 3 }} bordered>
          <Descriptions.Item label="PAN">{show(emp.pan)}</Descriptions.Item>
          <Descriptions.Item label="Bank">{show(emp.bank?.bankName)}</Descriptions.Item>
          <Descriptions.Item label="Account Holder">{show(emp.bank?.accountHolderName)}</Descriptions.Item>
          <Descriptions.Item label="Account Number">{show(emp.bank?.accountNumber)}</Descriptions.Item>
          <Descriptions.Item label="IFSC">{show(emp.bank?.ifscCode)}</Descriptions.Item>
        </Descriptions>
      </Card>

      {user && (
        <Card size="small" title="Login Account">
          <Descriptions size="small" column={{ xs: 1, sm: 2, lg: 3 }} bordered>
            <Descriptions.Item label="Username">{show(user.username)}</Descriptions.Item>
            <Descriptions.Item label="Login Email">{show(user.email)}</Descriptions.Item>
            <Descriptions.Item label="Login Phone">{show(user.phone)}</Descriptions.Item>
            <Descriptions.Item label="Role">{show(String(user.role || '').replace(/_/g, ' '))}</Descriptions.Item>
          </Descriptions>
        </Card>
      )}
    </div>
  );

  const refresh = () => setRefreshKey((k) => k + 1);

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-full bg-orange-50 text-lg font-bold text-[#FF5F03]">
          {String(emp.name || '?').charAt(0).toUpperCase()}
        </div>
        <div>
          <h1 className="text-lg font-semibold text-gray-800 leading-tight">{emp.name}</h1>
          <div className="text-xs text-slate-500">{[emp.empId, emp.designation, emp.department].filter(Boolean).join(' · ')}</div>
        </div>
      </div>

      <CheckInCard onChange={refresh} />

      <div className="rounded-xl border border-slate-200 bg-white px-4 pb-4">
        <Tabs
          activeKey={tab}
          onChange={setTab}
          items={[
            { key: 'attendance', label: 'My Attendance', children: <MyAttendance embedded refreshKey={refreshKey} /> },
            { key: 'leave', label: 'Leave', children: <MyLeaves onChange={refresh} /> },
            { key: 'salary', label: 'Salary & Slips', children: <MySalary embedded /> },
            { key: 'profile', label: 'Profile Details', children: details },
          ]}
        />
      </div>
    </div>
  );
}
