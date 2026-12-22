import { useNavigate } from 'react-router-dom';
import { Button, Card, Descriptions, Tag } from 'antd';
import { LockOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { useAuth } from '../../context/AuthContext.jsx';

const roleLabel = (role) => String(role || '')
  .split('_')
  .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
  .join(' ');

const MyAccount = () => {
  const { user, activeBranch } = useAuth();
  const navigate = useNavigate();
  if (!user) return null;

  const branches = user.assignedBranches || [];
  const permissionCount = (user.permissions || []).includes('*')
    ? 'Full access'
    : `${(user.permissions || []).length} permissions`;

  return (
    <div className="max-w-3xl">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-lg font-bold text-gray-800 m-0">My Account</h2>
          <p className="text-xs text-gray-500 m-0">Your sign-in details. To change your role or access, ask an Owner.</p>
        </div>
        <Button icon={<LockOutlined />} onClick={() => navigate('/change-password')}>Change Password</Button>
      </div>

      <Card>
        <div className="flex items-center gap-4 mb-5">
          <div className="flex items-center justify-center w-14 h-14 rounded-full bg-[#FF5F03] text-white text-xl font-semibold">
            {(user.name || 'U').charAt(0).toUpperCase()}
          </div>
          <div>
            <div className="text-base font-semibold text-gray-800">{user.name}</div>
            <Tag color="orange" className="mt-1">{roleLabel(user.role)}</Tag>
            <Tag color={user.status === 'Active' ? 'green' : 'default'}>{user.status}</Tag>
          </div>
        </div>

        <Descriptions column={1} bordered size="small" labelStyle={{ width: 180 }}>
          <Descriptions.Item label="Email">{user.email || '-'}</Descriptions.Item>
          <Descriptions.Item label="Username">{user.username || '-'}</Descriptions.Item>
          <Descriptions.Item label="Mobile">{user.phone || '-'}</Descriptions.Item>
          <Descriptions.Item label="Role">{roleLabel(user.role)}</Descriptions.Item>
          <Descriptions.Item label="Access">{permissionCount}</Descriptions.Item>
          <Descriptions.Item label="Active branch">
            {activeBranch ? `${activeBranch.branchCode ? `${activeBranch.branchCode} — ` : ''}${activeBranch.name}` : '-'}
          </Descriptions.Item>
          <Descriptions.Item label="Assigned branches">
            {branches.length
              ? branches.map((branch) => <Tag key={branch._id}>{branch.name}</Tag>)
              : '-'}
          </Descriptions.Item>
          <Descriptions.Item label="Member since">
            {user.joinDate || user.createdAt ? dayjs(user.joinDate || user.createdAt).format('DD MMM YYYY') : '-'}
          </Descriptions.Item>
          <Descriptions.Item label="Last sign-in">
            {user.lastLogin ? dayjs(user.lastLogin).format('DD MMM YYYY, hh:mm A') : '-'}
          </Descriptions.Item>
        </Descriptions>
      </Card>
    </div>
  );
};

export default MyAccount;
