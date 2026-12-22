import { useState } from 'react';
import { Button, Card, Result } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import { CreateLeadModal } from './LeadManagement.jsx';

// Add-only lead page for staff such as a receptionist: they can enter new leads but see no
// lead list. Needs only the "Create Leads" (lead.create) permission. Uses the same New Lead
// form as Lead Management.
const AddLeadPage = () => {
  const [open, setOpen] = useState(true);
  const [added, setAdded] = useState(0);

  return (
    <div className="p-4 md:p-6">
      <Card>
        <Result
          icon={<PlusOutlined style={{ color: '#FD5C02' }} />}
          title="Add a New Lead"
          subTitle={added ? `${added} lead${added === 1 ? '' : 's'} added in this session.` : 'Enter the customer details to create a lead.'}
          extra={(
            <Button type="primary" size="large" icon={<PlusOutlined />} onClick={() => setOpen(true)}>
              New Lead
            </Button>
          )}
        />
      </Card>
      <CreateLeadModal open={open} onClose={() => setOpen(false)} onSuccess={() => setAdded((n) => n + 1)} />
    </div>
  );
};

export default AddLeadPage;
