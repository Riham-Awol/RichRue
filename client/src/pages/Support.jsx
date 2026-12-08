import { useEffect, useState } from 'react';
import { Card, Form, Input, Select, Button, List, Tag, Space, App, Typography, Alert, Collapse, InputNumber, Empty, Radio } from 'antd';
import { CustomerServiceOutlined, SafetyOutlined } from '@ant-design/icons';
import { api } from '../api/client.js';
import { PageHeader } from '../components/common.jsx';

const CAT_LABEL = { account: 'Account & sign-in', billing: 'Plans & billing', bug: 'Something is broken', 'ai-output': 'Generated content', 'data-privacy': 'Privacy & my data', other: 'Other' };
const STATUS = { open: ['gold', 'Open'], in_progress: ['blue', 'In progress'], closed: ['default', 'Closed'] };

function Ticket({ t, reload }) {
  const { message } = App.useApp();
  const [reply, setReply] = useState('');
  const [hours, setHours] = useState(24);
  const send = async () => { try { await api(`/support/${t._id}/reply`, { method: 'POST', body: { text: reply } }); setReply(''); reload(); } catch (e) { message.error(e.message); } };
  const access = async (h) => { try { await api(`/support/${t._id}/access`, { method: 'POST', body: { hours: h } }); message.success(h ? `Support can view your career data for ${h} hours` : 'Access revoked'); reload(); } catch (e) { message.error(e.message); } };
  return (
    <Space direction="vertical" style={{ width: '100%' }} size={12}>
      {t.messages.map((m, i) => (
        <div key={i} className={`am-bubble-row ${m.from === 'user' ? 'me' : ''}`}>
          <div className={`am-bubble ${m.from === 'user' ? 'me' : ''}`}>
            <div className="am-pre">{m.text}</div>
            <div style={{ fontSize: 11, opacity: 0.7, marginTop: 4 }}>{m.from === 'user' ? 'You' : (m.by || 'Support')} · {new Date(m.at).toLocaleString()}</div>
          </div>
        </div>
      ))}
      <Space.Compact style={{ width: '100%' }}>
        <Input.TextArea value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Write a reply" autoSize={{ minRows: 1, maxRows: 5 }} />
        <Button type="primary" disabled={!reply.trim()} onClick={send}>Send</Button>
      </Space.Compact>
      <Card size="small" title={<span><SafetyOutlined /> Support access to your data</span>}>
        {t.accessActive ? (
          <Space direction="vertical">
            <span>Support can view your career profile and application list until <strong>{new Date(t.access.expiresAt).toLocaleString()}</strong>.</span>
            <Button danger onClick={() => access(0)}>Revoke access now</Button>
          </Space>
        ) : (
          <Space wrap>
            <span>Support cannot see your profile or documents. If they need to, you can allow read-only access for</span>
            <InputNumber min={1} max={168} value={hours} onChange={setHours} addonAfter="hours" style={{ width: 140 }} />
            <Button onClick={() => access(hours)}>Allow access</Button>
          </Space>
        )}
        {t.accessLog?.length > 0 && (
          <div style={{ marginTop: 12 }}>
            <div className="am-stat-label">Access log</div>
            <List size="small" dataSource={t.accessLog} renderItem={(l) => <List.Item>{new Date(l.createdAt).toLocaleString()} · viewed your data · reason: “{l.reason}”</List.Item>} />
          </div>
        )}
      </Card>
    </Space>
  );
}

export default function Support() {
  const { message } = App.useApp();
  const [data, setData] = useState(null);
  const [form] = Form.useForm();
  const [sending, setSending] = useState(false);
  const load = () => api('/support').then(setData);
  useEffect(() => { load(); }, []);
  const submit = async (v) => {
    setSending(true);
    try { await api('/support', { method: 'POST', body: { ...v, grantAccessHours: v.grant === 'yes' ? 48 : 0 } }); form.resetFields(); message.success('Request sent'); load(); } catch (e) { message.error(e.message); } finally { setSending(false); }
  };
  return (
    <>
      <PageHeader title="Help & Support" subtitle="Ask a question or report a problem. Your private data stays private unless you choose to share it for a request." />
      <Card title={<span><CustomerServiceOutlined /> New request</span>} style={{ marginBottom: 16 }}>
        <Form form={form} layout="vertical" onFinish={submit} initialValues={{ category: 'other', grant: 'no' }} style={{ maxWidth: 720 }}>
          <Form.Item name="category" label="Topic"><Select options={Object.entries(CAT_LABEL).map(([value, label]) => ({ value, label }))} /></Form.Item>
          <Form.Item name="subject" label="Subject" rules={[{ required: true, min: 3 }]}><Input maxLength={160} /></Form.Item>
          <Form.Item name="message" label="Describe the problem" rules={[{ required: true, min: 10, message: 'Please describe the problem (at least 10 characters)' }]}><Input.TextArea autoSize={{ minRows: 4, maxRows: 10 }} maxLength={5000} /></Form.Item>
          <Form.Item name="grant" label="May support view your career data to help with this request?" extra="Read-only, for 48 hours, and every view is logged here with the reason. You can revoke it at any time.">
            <Radio.Group options={[{ value: 'no', label: 'No' }, { value: 'yes', label: 'Yes, for 48 hours' }]} optionType="button" />
          </Form.Item>
          <Button type="primary" htmlType="submit" loading={sending}>Send request</Button>
        </Form>
      </Card>
      <Card title="Your requests">
        {!data ? null : data.tickets.length === 0 ? <Empty description="No requests yet" /> : (
          <Collapse items={data.tickets.map((t) => ({
            key: t._id,
            label: <Space wrap><strong>{t.subject}</strong><Tag color={STATUS[t.status]?.[0]}>{STATUS[t.status]?.[1]}</Tag><Tag>{CAT_LABEL[t.category]}</Tag>{t.accessActive && <Tag color="orange">Data access granted</Tag>}<Typography.Text type="secondary">{new Date(t.createdAt).toLocaleDateString()}</Typography.Text></Space>,
            children: <Ticket t={t} reload={load} />,
          }))} />
        )}
      </Card>
      <Alert style={{ marginTop: 16 }} type="info" showIcon message="You can also download or delete all your data yourself under Account & Plan." />
    </>
  );
}
