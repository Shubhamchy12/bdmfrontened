import { useEffect, useState } from 'react';
import { Alert, Card, Descriptions, Spin, Tag } from 'antd';
import selfService from '../../services/selfService.js';
import { NOT_LINKED_TEXT, formatDate } from './format.js';

const show = (value) => (value === undefined || value === null || value === '' ? '—' : value);

export default function MyProfile() {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);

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
  if (!data) return <Alert type="error" showIcon message="Could not load your profile. Please try again." />;
  if (!data.linked) return <Alert type="warning" showIcon message={NOT_LINKED_TEXT} />;

  const { employee: emp, user } = data;

  return (
    <div className="space-y-3">
      <h1 className="text-lg font-semibold text-gray-800">My Profile</h1>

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
}
