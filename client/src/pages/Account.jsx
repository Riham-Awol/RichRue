import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, Row, Col, Progress, Tag, Button, Form, Input, Space, App, Modal, Alert, Typography, Descriptions, Skeleton } from 'antd';
import { DownloadOutlined, LogoutOutlined, DeleteOutlined, LockOutlined } from '@ant-design/icons';
import { api } from '../api/client.js';
import { useAuth } from '../auth.jsx';
import { PageHeader } from '../components/common.jsx';

function UsageRow({ label, used = 0, limit }) {
  const pct = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><span>{label}</span><span style={{ fontVariantNumeric: 'tabular-nums' }}>{used}{limit == null ? ' · unlimited' : ` / ${limit}`}</span></div>
      {limit != null && <Progress percent={pct} showInfo={false} size="small" strokeColor={pct >= 90 ? '#A3452F' : '#4F7A5C'} />}
    </div>
  );
}

export default function Account() {
  const { message, modal } = App.useApp();
  const { reload, logout } = useAuth();
  const nav = useNavigate();
  const [data, setData] = useState(null);
  const [pw] = Form.useForm();
  const [name, setName] = useState('');
  const [del, setDel] = useState({ open: false, password: '', confirm: '', loading: false });
  const load = () => api('/account').then((d) => { setData(d); setName(d.user.name); });
  useEffect(() => { load(); }, []);
  if (!data) return <Skeleton active />;
  const { user, plan, usage, metrics, plans } = data;

  const saveName = async () => { try { await api('/account', { method: 'PUT', body: { name } }); message.success('Name saved'); reload(); } catch (e) { message.error(e.message); } };
  const signOutAll = () => modal.confirm({
    title: 'Sign out on every device?', content: 'All sessions, including this one, will end. You will need to sign in again.', okText: 'Sign out everywhere',
    onOk: async () => { await api('/auth/logout-all', { method: 'POST' }); await logout(); nav('/login', { replace: true }); },
  });
  const deleteAccount = async () => {
    setDel({ ...del, loading: true });
    try {
      await api('/account', { method: 'DELETE', body: user.hasPassword ? { password: del.password } : { confirm: del.confirm } });
      await logout();
      nav('/', { replace: true });
    } catch (e) { message.error(e.message); setDel((d) => ({ ...d, loading: false })); }
  };

  return (
    <>
      <PageHeader title="Account & Plan" subtitle="Your sign-in details, plan usage, data export and account deletion." />
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={12}>
          <Card title="Account">
            <Descriptions column={1} size="small" items={[
              { key: 'e', label: 'Email', children: <Space>{user.email}{user.emailVerified ? <Tag color="green">Verified</Tag> : <Tag color="gold">Not verified</Tag>}</Space> },
              { key: 'r', label: 'Account type', children: user.role === 'owner' ? 'Platform owner' : user.role === 'admin' ? 'Administrator' : 'Member' },
              { key: 's', label: 'Sign-in methods', children: [user.hasPassword && 'Password', user.google && 'Google'].filter(Boolean).join(', ') },
              { key: 'c', label: 'Member since', children: new Date(user.createdAt).toLocaleDateString() },
            ]} />
            <Space.Compact style={{ width: '100%', maxWidth: 420, marginTop: 12 }}>
              <Input value={name} onChange={(e) => setName(e.target.value)} aria-label="Display name" />
              <Button onClick={saveName} disabled={name.trim().length < 2 || name === user.name}>Save name</Button>
            </Space.Compact>
          </Card>
          <Card title={<span><LockOutlined /> Security</span>} style={{ marginTop: 16 }}>
            <Form form={pw} layout="vertical" style={{ maxWidth: 420 }} onFinish={async (v) => { try { await api('/auth/password', { method: 'POST', body: v }); message.success('Password changed. Other devices were signed out.'); pw.resetFields(); reload(); } catch (e) { message.error(e.message); } }}>
              {user.hasPassword && <Form.Item name="currentPassword" label="Current password" rules={[{ required: true }]}><Input.Password autoComplete="current-password" /></Form.Item>}
              <Form.Item name="newPassword" label={user.hasPassword ? 'New password' : 'Add a password (optional – you sign in with Google)'} rules={[{ required: true, min: 10, message: 'At least 10 characters' }]}><Input.Password autoComplete="new-password" /></Form.Item>
              <Button htmlType="submit">{user.hasPassword ? 'Change password' : 'Add password'}</Button>
            </Form>
            <Button style={{ marginTop: 16 }} icon={<LogoutOutlined />} onClick={signOutAll}>Sign out on all devices</Button>
          </Card>
        </Col>
        <Col xs={24} lg={12}>
          <Card title="Plan & usage this month" extra={<Tag color="green">{plan.name}</Tag>}>
            {Object.entries(metrics).map(([k, label]) => <UsageRow key={k} label={label} used={usage[k] || 0} limit={plan.limits?.[k]} />)}
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>Limits reset on the 1st of each month. When the AI allowance is used up, ApplyMate keeps working with its rule-based engine and templates.</Typography.Text>
          </Card>
          {user.role === 'user' && plans.length > 1 && (
            <Card title="Plans" style={{ marginTop: 16 }}>
              <Row gutter={[12, 12]}>
                {plans.map((p) => (
                  <Col xs={24} md={8} key={p.id}>
                    <Card size="small" style={{ height: '100%', borderColor: p.id === plan.id ? '#4F7A5C' : undefined }} title={p.name}
                      extra={p.id === plan.id ? <Tag color="green">Current</Tag> : null}>
                      <div style={{ fontWeight: 650, marginBottom: 6 }}>{p.priceMonthly ? `$${p.priceMonthly}/month` : p.id === 'free' ? 'Free' : 'Price not set'}</div>
                      <div style={{ color: '#6B6F72', fontSize: 13 }}>{p.description}</div>
                      <div style={{ fontSize: 13, marginTop: 6 }}>{p.limits.analyses ?? 'Unlimited'} analyses · {p.limits.packages ?? 'Unlimited'} packages / month</div>
                      {p.id !== plan.id && p.id !== 'free' && !p.available && <Tag style={{ marginTop: 8 }}>Not available yet</Tag>}
                    </Card>
                  </Col>
                ))}
              </Row>
              {!data.paymentsConfigured && <Alert style={{ marginTop: 12 }} type="info" showIcon message="Paid plans are not on sale yet. Online payments will be switched on once the platform owner sets up a payment provider." />}
            </Card>
          )}
          <Card title="Your data" style={{ marginTop: 16 }}>
            <Typography.Paragraph>Download everything ApplyMate stores about you: account, career profile, jobs, documents, applications, answers, uploads, usage and support history.</Typography.Paragraph>
            <Button icon={<DownloadOutlined />} href="/api/account/export">Download my data (JSON)</Button>
            <Alert style={{ marginTop: 16 }} type="error" showIcon={false}
              message={<strong>Delete account</strong>}
              description={<>
                <div>Permanently deletes your account and all of your data, including uploaded files. This cannot be undone.</div>
                {user.role === 'owner'
                  ? <Typography.Text type="secondary">The owner account cannot be deleted from here.</Typography.Text>
                  : <Button danger style={{ marginTop: 8 }} icon={<DeleteOutlined />} onClick={() => setDel({ ...del, open: true })}>Delete my account…</Button>}
              </>} />
          </Card>
        </Col>
      </Row>
      <Modal open={del.open} title="Delete your account permanently?" okText="Delete everything" okButtonProps={{ danger: true, loading: del.loading, disabled: user.hasPassword ? !del.password : del.confirm !== 'DELETE' }}
        onOk={deleteAccount} onCancel={() => setDel({ open: false, password: '', confirm: '', loading: false })}>
        <p>All of your data will be removed. Consider downloading it first.</p>
        {user.hasPassword
          ? <Input.Password placeholder="Enter your password to confirm" value={del.password} onChange={(e) => setDel({ ...del, password: e.target.value })} autoComplete="current-password" />
          : <Input placeholder='Type DELETE to confirm' value={del.confirm} onChange={(e) => setDel({ ...del, confirm: e.target.value })} />}
      </Modal>
    </>
  );
}
