import { useEffect, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Card, Tabs, Row, Col, Table, Tag, Button, Select, Input, Space, App, Switch, InputNumber, Modal, Typography, Alert, Descriptions, Radio, Collapse, Empty, Tooltip, Skeleton } from 'antd';
import { ReloadOutlined, EyeOutlined, LockOutlined } from '@ant-design/icons';
import { api } from '../api/client.js';
import { useAuth } from '../auth.jsx';
import { PageHeader } from '../components/common.jsx';
import { DailyChart } from '../components/charts.jsx';

const usd = (n) => `$${(n || 0).toFixed(n >= 100 ? 0 : 2)}`;
const fmtNum = (n) => (n || 0).toLocaleString();

function Kpi({ label, value, hint }) {
  return (
    <Card size="small" styles={{ body: { padding: 14 } }}>
      <div className="am-stat-label">{label}</div>
      <div className="am-stat-value" style={{ fontSize: 24 }}>{value}</div>
      {hint && <div className="am-stat-label" style={{ fontSize: 12 }}>{hint}</div>}
    </Card>
  );
}

function Overview() {
  const [d, setD] = useState(null);
  const load = () => api('/admin/overview').then(setD);
  useEffect(() => { load(); }, []);
  if (!d) return <Skeleton active />;
  const s = d.system;
  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <Row gutter={[12, 12]}>
        <Col xs={12} md={6} xl={3}><Kpi label="Users" value={fmtNum(d.users.total)} hint={`${d.users.suspended} suspended`} /></Col>
        <Col xs={12} md={6} xl={3}><Kpi label="New (7 days)" value={fmtNum(d.users.new7)} hint={`${d.users.new30} in 30 days`} /></Col>
        <Col xs={12} md={6} xl={3}><Kpi label="Active (7 days)" value={fmtNum(d.users.active7)} hint={`${d.users.active30} in 30 days`} /></Col>
        <Col xs={12} md={6} xl={3}><Kpi label="Job analyses" value={fmtNum(d.totals.jobAnalyses)} /></Col>
        <Col xs={12} md={6} xl={3}><Kpi label="CVs generated" value={fmtNum(d.totals.cvs)} /></Col>
        <Col xs={12} md={6} xl={3}><Kpi label="Cover letters" value={fmtNum(d.totals.coverLetters)} /></Col>
        <Col xs={12} md={6} xl={3}><Kpi label="AI cost this month" value={usd(d.ai.costUsd)} hint={`last month ${usd(d.ai.prevMonthCostUsd)} · estimate`} /></Col>
        <Col xs={12} md={6} xl={3}><Kpi label="Errors (7 days)" value={fmtNum(d.errors7)} hint={`${d.ai.failed} failed AI calls this month`} /></Col>
      </Row>
      <Row gutter={[12, 12]}>
        <Col xs={24} md={8}><Card size="small" title="Registrations per day (30 days)"><DailyChart data={d.daily.registrations} label="Registrations" /></Card></Col>
        <Col xs={24} md={8}><Card size="small" title="Jobs analysed per day"><DailyChart data={d.daily.analyses} label="Job analyses" /></Card></Col>
        <Col xs={24} md={8}><Card size="small" title="Documents generated per day"><DailyChart data={d.daily.documents} label="Documents" /></Card></Col>
      </Row>
      <Row gutter={[12, 12]}>
        <Col xs={24} lg={14}>
          <Card size="small" title={`AI usage – ${d.ai.month}`} extra={<Button size="small" icon={<ReloadOutlined />} onClick={load}>Refresh</Button>}>
            <Descriptions size="small" column={{ xs: 1, md: 3 }} items={[
              { key: 'c', label: 'Requests', children: fmtNum(d.ai.calls) },
              { key: 'i', label: 'Input tokens', children: fmtNum(d.ai.inputTokens) },
              { key: 'o', label: 'Output tokens', children: fmtNum(d.ai.outputTokens) },
            ]} />
            {d.ai.unpriced > 0 && <Alert type="warning" showIcon style={{ margin: '8px 0' }} message={`${d.ai.unpriced} request(s) used a model without a price in Settings → AI pricing; their cost is not included.`} />}
            <Table size="small" rowKey="op" pagination={false} dataSource={d.ai.byOp} scroll={{ x: 520 }} columns={[
              { title: 'Feature (endpoint)', dataIndex: 'op', ellipsis: true },
              { title: 'Requests', dataIndex: 'calls', align: 'right', width: 90 },
              { title: 'Failed', dataIndex: 'failed', align: 'right', width: 80 },
              { title: 'Est. cost', dataIndex: 'costUsd', align: 'right', width: 100, render: usd },
            ]} locale={{ emptyText: 'No AI requests this month' }} />
          </Card>
        </Col>
        <Col xs={24} lg={10}>
          <Card size="small" title="System">
            <Descriptions size="small" column={1} items={[
              { key: 'ai', label: 'AI', children: s.ai.enabled ? <Tag color="green">{s.ai.model}</Tag> : <Tooltip title={s.ai.reason}><Tag color="orange">Off – rule-based mode</Tag></Tooltip> },
              { key: 'm', label: 'Email delivery', children: s.email ? <Tag color="green">SMTP configured</Tag> : <Tag color="orange">Not configured – emails go to the server log</Tag> },
              { key: 'g', label: 'Google sign-in', children: s.google ? <Tag color="green">Enabled</Tag> : <Tag>Not configured</Tag> },
              { key: 'db', label: 'Database', children: s.database === 'mongodb' ? 'MongoDB' : 'Built-in file database' },
              { key: 'a', label: 'Form-filling browser', children: s.automationAvailable === false ? 'Not available on this host (serverless) – users apply with the copy-and-paste kit' : s.automationHeadless ? 'Headless (users complete CAPTCHAs on the employer site)' : 'Visible window' },
              { key: 'p', label: 'Users by plan', children: Object.entries(d.users.byPlan).map(([k, v]) => <Tag key={k}>{k}: {v}</Tag>) },
              { key: 'sp', label: 'Open support requests', children: d.totals.openSupport },
            ]} />
          </Card>
        </Col>
      </Row>
    </Space>
  );
}

function Users({ isOwner, plans }) {
  const { message, modal } = App.useApp();
  const [rows, setRows] = useState(null);
  const [q, setQ] = useState('');
  const load = () => api(`/admin/users${q ? `?q=${encodeURIComponent(q)}` : ''}`).then((d) => setRows(d.users));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const patch = async (u, body, msg) => { try { await api(`/admin/users/${u.id}`, { method: 'PATCH', body }); message.success(msg); load(); } catch (e) { message.error(e.message); } };
  const suspend = (u) => modal.confirm({ title: `Suspend ${u.email}?`, content: 'They are signed out immediately and cannot sign in until reactivated. Their data is kept.', okText: 'Suspend', okButtonProps: { danger: true }, onOk: () => patch(u, { status: 'suspended' }, 'Account suspended') });
  return (
    <Card size="small">
      <Alert type="info" showIcon style={{ marginBottom: 12 }} icon={<LockOutlined />} message="Account metadata and usage only. Users' career profiles, CVs and answers are not shown here. To help with a support request, the user can grant temporary access from their support request." />
      <Space style={{ marginBottom: 12 }} wrap>
        <Input.Search placeholder="Search name or email" value={q} onChange={(e) => setQ(e.target.value)} onSearch={load} allowClear style={{ width: 280 }} />
      </Space>
      <Table size="small" rowKey="id" loading={!rows} dataSource={rows || []} scroll={{ x: 1100 }} pagination={{ pageSize: 25, hideOnSinglePage: true }} columns={[
        { title: 'User', render: (_, u) => <div><strong>{u.name || '—'}</strong><div style={{ color: '#6B6F72', fontSize: 12 }}>{u.email}</div></div> },
        { title: 'Role', dataIndex: 'role', width: 130, render: (r, u) => (isOwner && u.role !== 'owner'
          ? <Select size="small" value={r} style={{ width: 110 }} options={[{ value: 'user', label: 'User' }, { value: 'admin', label: 'Admin' }]} onChange={(v) => patch(u, { role: v }, 'Role updated')} />
          : <Tag color={r === 'owner' ? 'green' : r === 'admin' ? 'blue' : undefined}>{r}</Tag>) },
        { title: 'Plan', dataIndex: 'plan', width: 130, render: (p, u) => (u.role === 'owner' ? <Tag>owner</Tag> : <Select size="small" value={p} style={{ width: 110 }} options={Object.entries(plans).map(([id, x]) => ({ value: id, label: x.name }))} onChange={(v) => patch(u, { plan: v }, 'Plan changed')} />) },
        { title: 'Status', width: 140, render: (_, u) => <Space size={4} wrap>{u.status === 'suspended' ? <Tag color="red">Suspended</Tag> : <Tag color="green">Active</Tag>}{!u.emailVerified && <Tag color="gold">Unverified</Tag>}</Space> },
        { title: 'Country', dataIndex: 'country', width: 120 },
        { title: 'Joined', dataIndex: 'createdAt', width: 110, render: (d) => new Date(d).toLocaleDateString() },
        { title: 'Last active', dataIndex: 'lastActiveAt', width: 110, render: (d) => (d ? new Date(d).toLocaleDateString() : '—') },
        { title: 'Usage this month', width: 170, render: (_, u) => <span style={{ fontSize: 12 }}>{u.usage.analyses || 0} analyses · {u.usage.packages || 0} packages · {u.usage.aiCalls || 0} AI</span> },
        { title: 'AI cost', dataIndex: 'aiCostUsd', width: 80, align: 'right', render: usd },
        { title: '', width: 220, render: (_, u) => u.role === 'owner' ? null : (
          <Space size={4} wrap>
            {u.status === 'suspended' ? <Button size="small" onClick={() => patch(u, { status: 'active' }, 'Account reactivated')}>Reactivate</Button> : <Button size="small" danger onClick={() => suspend(u)}>Suspend</Button>}
            <Button size="small" onClick={async () => { await api(`/admin/users/${u.id}/signout`, { method: 'POST' }); message.success('Signed out on all devices'); }}>Sign out</Button>
            {!u.emailVerified && <Button size="small" onClick={() => patch(u, { emailVerified: true }, 'Marked as verified')}>Verify</Button>}
          </Space>
        ) },
      ]} />
    </Card>
  );
}

function SupportAdmin() {
  const { message } = App.useApp();
  const [tickets, setTickets] = useState(null);
  const [reply, setReply] = useState({});
  const [view, setView] = useState({ open: false, ticket: null, reason: '', data: null, loading: false });
  const load = () => api('/admin/support').then((d) => setTickets(d.tickets));
  useEffect(() => { load(); }, []);
  const send = async (t, status) => { try { await api(`/admin/support/${t._id}/reply`, { method: 'POST', body: { text: reply[t._id], status } }); setReply({ ...reply, [t._id]: '' }); load(); } catch (e) { message.error(e.message); } };
  const setStatus = async (t, status) => { await api(`/admin/support/${t._id}`, { method: 'PATCH', body: { status } }); load(); };
  const openData = async () => {
    setView({ ...view, loading: true });
    try { const d = await api(`/admin/support/${view.ticket._id}/user-data`, { method: 'POST', body: { reason: view.reason } }); setView({ ...view, data: d, loading: false }); } catch (e) { message.error(e.message); setView({ ...view, loading: false }); }
  };
  if (!tickets) return <Skeleton active />;
  if (!tickets.length) return <Empty description="No support requests" />;
  return (
    <>
      <Collapse items={tickets.map((t) => ({
        key: t._id,
        label: <Space wrap><strong>{t.subject}</strong><Tag>{t.category}</Tag><Tag color={t.status === 'closed' ? 'default' : t.status === 'open' ? 'gold' : 'blue'}>{t.status}</Tag>{t.accessActive && <Tag color="orange">Data access granted until {new Date(t.access.expiresAt).toLocaleString()}</Tag>}<span style={{ color: '#6B6F72' }}>{t.user?.email}</span></Space>,
        children: (
          <Space direction="vertical" style={{ width: '100%' }}>
            {t.messages.map((m, i) => <div key={i} className={`am-bubble-row ${m.from === 'support' ? 'me' : ''}`}><div className={`am-bubble ${m.from === 'support' ? 'me' : ''}`}><div className="am-pre">{m.text}</div><div style={{ fontSize: 11, opacity: 0.7 }}>{m.from === 'support' ? (m.by || 'Support') : 'User'} · {new Date(m.at).toLocaleString()}</div></div></div>)}
            <Input.TextArea value={reply[t._id] || ''} onChange={(e) => setReply({ ...reply, [t._id]: e.target.value })} autoSize={{ minRows: 2 }} placeholder="Reply to the user" />
            <Space wrap>
              <Button type="primary" disabled={!reply[t._id]?.trim()} onClick={() => send(t, 'in_progress')}>Reply</Button>
              <Button disabled={!reply[t._id]?.trim()} onClick={() => send(t, 'closed')}>Reply and close</Button>
              <Select size="middle" value={t.status} style={{ width: 140 }} onChange={(v) => setStatus(t, v)} options={[{ value: 'open', label: 'Open' }, { value: 'in_progress', label: 'In progress' }, { value: 'closed', label: 'Closed' }]} />
              <Tooltip title={t.accessActive ? '' : 'The user has not granted access for this request'}>
                <Button icon={<EyeOutlined />} disabled={!t.accessActive} onClick={() => setView({ open: true, ticket: t, reason: '', data: null, loading: false })}>View user data…</Button>
              </Tooltip>
            </Space>
          </Space>
        ),
      }))} />
      <Modal open={view.open} width={820} title="User data (read-only, logged)" footer={null} onCancel={() => setView({ open: false, ticket: null, reason: '', data: null, loading: false })}>
        {!view.data ? (
          <Space direction="vertical" style={{ width: '100%' }}>
            <Alert type="warning" showIcon message="The user will see this access and your reason in their support request." />
            <Input.TextArea value={view.reason} onChange={(e) => setView({ ...view, reason: e.target.value })} placeholder="Why do you need to see this data? (at least 10 characters)" autoSize={{ minRows: 2 }} />
            <Button type="primary" disabled={view.reason.trim().length < 10} loading={view.loading} onClick={openData}>Open data</Button>
          </Space>
        ) : (
          <Space direction="vertical" style={{ width: '100%' }}>
            <Typography.Text type="secondary">Access ends {new Date(view.data.expiresAt).toLocaleString()}.</Typography.Text>
            <Descriptions size="small" bordered column={1} items={[
              { key: 'n', label: 'Name', children: view.data.profile?.personal?.fullName },
              { key: 'c', label: 'Country', children: view.data.profile?.personal?.country },
              { key: 's', label: 'Profile status', children: view.data.profile?.profileStatus },
              { key: 'e', label: 'Education', children: (view.data.profile?.education || []).map((e) => `${e.level || e.degree || ''} ${e.field} – ${e.institution}`).join('; ') },
              { key: 'x', label: 'Experience', children: (view.data.profile?.experience || []).map((e) => `${e.title} @ ${e.company}`).join('; ') },
            ]} />
            <Table size="small" rowKey={(r, i) => i} pagination={false} dataSource={view.data.jobs} columns={[{ title: 'Job', dataIndex: 'title' }, { title: 'Company', dataIndex: 'company' }, { title: 'Read by', dataIndex: 'extractionMethod' }, { title: 'AI error', dataIndex: 'aiError' }]} />
            <Table size="small" rowKey={(r, i) => i} pagination={false} dataSource={view.data.applications} columns={[{ title: 'Position', dataIndex: 'position' }, { title: 'Company', dataIndex: 'company' }, { title: 'Status', dataIndex: 'status' }, { title: 'Match', dataIndex: 'matchScore' }]} />
          </Space>
        )}
      </Modal>
    </>
  );
}

function Plans({ settings, reload, isOwner }) {
  const { message } = App.useApp();
  const [plans, setPlans] = useState(settings.plans);
  useEffect(() => setPlans(settings.plans), [settings.plans]);
  const set = (id, path, v) => setPlans((p) => { const n = structuredClone(p); let o = n[id]; for (const k of path.slice(0, -1)) o = o[k]; o[path.at(-1)] = v; return n; });
  const save = async () => { try { await api('/admin/plans', { method: 'PUT', body: { plans } }); message.success('Plans saved'); reload(); } catch (e) { message.error(e.message); } };
  const paid = settings.payments?.configured;
  return (
    <Space direction="vertical" style={{ width: '100%' }} size={12}>
      {!paid && <Alert type="info" showIcon message="Payments are not configured" description="Paid plans cannot be put on sale until a payment provider is set up for this platform. You can still assign Pro or Premium to individual users manually (Users tab), for example as a complimentary upgrade." />}
      <Row gutter={[12, 12]}>
        {Object.entries(plans).map(([id, p]) => (
          <Col xs={24} lg={8} key={id}>
            <Card size="small" title={<Input value={p.name} disabled={!isOwner} onChange={(e) => set(id, ['name'], e.target.value)} style={{ maxWidth: 200 }} />}>
              <Input.TextArea disabled={!isOwner} value={p.description} onChange={(e) => set(id, ['description'], e.target.value)} autoSize style={{ marginBottom: 8 }} />
              {id !== 'free' && (
                <Space wrap style={{ marginBottom: 8 }}>
                  <InputNumber disabled={!isOwner} addonBefore="$" addonAfter="/month" min={0} value={p.priceMonthly} onChange={(v) => set(id, ['priceMonthly'], v)} style={{ width: 180 }} />
                  <Tooltip title={paid ? '' : 'Requires a configured payment provider'}><span><Switch disabled={!isOwner || !paid} checked={p.available} onChange={(v) => set(id, ['available'], v)} /> On sale</span></Tooltip>
                </Space>
              )}
              <div className="am-stat-label">Monthly limits (empty = unlimited)</div>
              {Object.entries(settings.metrics).map(([m, label]) => (
                <div key={m} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, margin: '4px 0' }}>
                  <span style={{ fontSize: 13 }}>{label}</span>
                  <InputNumber size="small" disabled={!isOwner} min={0} value={p.limits[m]} onChange={(v) => set(id, ['limits', m], v)} style={{ width: 100 }} />
                </div>
              ))}
              <div className="am-stat-label" style={{ marginTop: 8 }}>Features</div>
              {Object.keys(p.features).map((f) => (
                <div key={f} style={{ display: 'flex', justifyContent: 'space-between', margin: '4px 0' }}>
                  <span style={{ fontSize: 13 }}>{{ interviewPrep: 'Interview preparation', discovery: 'Job discovery', automation: 'Automatic form filling' }[f] || f}</span>
                  <Switch size="small" disabled={!isOwner} checked={p.features[f]} onChange={(v) => set(id, ['features', f], v)} />
                </div>
              ))}
            </Card>
          </Col>
        ))}
      </Row>
      {isOwner ? <Button type="primary" onClick={save}>Save plans</Button> : <Typography.Text type="secondary">Only the owner can change plans.</Typography.Text>}
    </Space>
  );
}

function PlatformSettings({ settings, reload, isOwner }) {
  const { message } = App.useApp();
  const [s, setS] = useState(settings.settings);
  const [pricing, setPricing] = useState(settings.aiPricing);
  useEffect(() => { setS(settings.settings); setPricing(settings.aiPricing); }, [settings]);
  const save = async () => { try { await api('/admin/settings', { method: 'PUT', body: { ...s, aiPricing: pricing } }); message.success('Settings saved'); reload(); } catch (e) { message.error(e.message); } };
  const ver = s.requireEmailVerification === null || s.requireEmailVerification === undefined ? 'auto' : s.requireEmailVerification ? 'on' : 'off';
  return (
    <Row gutter={[12, 12]}>
      <Col xs={24} lg={12}>
        <Card size="small" title="Access">
          <Space direction="vertical" size={14} style={{ width: '100%' }}>
            <div><Switch disabled={!isOwner} checked={s.registrationOpen} onChange={(v) => setS({ ...s, registrationOpen: v })} /> New registrations open</div>
            <div>
              <div className="am-stat-label">Email verification before using AI features</div>
              <Radio.Group disabled={!isOwner} optionType="button" value={ver} onChange={(e) => setS({ ...s, requireEmailVerification: e.target.value === 'auto' ? null : e.target.value === 'on' })}
                options={[{ value: 'auto', label: 'Automatic (when email is configured)' }, { value: 'on', label: 'Always' }, { value: 'off', label: 'Off' }]} />
            </div>
            <div><div className="am-stat-label">Announcement shown to all users (optional)</div><Input disabled={!isOwner} maxLength={300} value={s.announcement} onChange={(e) => setS({ ...s, announcement: e.target.value })} /></div>
          </Space>
        </Card>
      </Col>
      <Col xs={24} lg={12}>
        <Card size="small" title="AI usage controls">
          <Space direction="vertical" size={14} style={{ width: '100%' }}>
            <div><Switch disabled={!isOwner} checked={s.aiForUsers} onChange={(v) => setS({ ...s, aiForUsers: v })} /> AI features for users (off = rule-based mode for everyone except the owner and admins)</div>
            <div><div className="am-stat-label">Monthly platform AI budget (USD, empty = no cap). When reached, users fall back to rule-based mode.</div><InputNumber disabled={!isOwner} min={0} value={s.monthlyAiBudgetUsd} onChange={(v) => setS({ ...s, monthlyAiBudgetUsd: v })} addonBefore="$" style={{ width: 200 }} /></div>
            <div className="am-stat-label">Price estimates per million tokens (USD)</div>
            <Table size="small" rowKey="model" pagination={false} dataSource={Object.entries(pricing).map(([model, p]) => ({ model, ...p }))} scroll={{ x: 460 }} columns={[
              { title: 'Model', dataIndex: 'model' },
              ...['input', 'output', 'cacheRead'].map((f) => ({ title: f === 'cacheRead' ? 'Cache read' : f[0].toUpperCase() + f.slice(1), dataIndex: f, width: 100, render: (v, r) => <InputNumber size="small" disabled={!isOwner} min={0} step={0.01} value={v} onChange={(nv) => setPricing({ ...pricing, [r.model]: { ...pricing[r.model], [f]: nv } })} style={{ width: 84 }} /> })),
            ]} />
          </Space>
        </Card>
      </Col>
      <Col xs={24}>{isOwner ? <Button type="primary" onClick={save}>Save settings</Button> : <Typography.Text type="secondary">Only the owner can change platform settings.</Typography.Text>}</Col>
    </Row>
  );
}

function Events() {
  const [ev, setEv] = useState(null);
  useEffect(() => { api('/admin/events').then((d) => setEv(d.events)); }, []);
  return <Table size="small" rowKey="_id" loading={!ev} dataSource={ev || []} scroll={{ x: 800 }} pagination={{ pageSize: 25, hideOnSinglePage: true }} columns={[
    { title: 'Time', dataIndex: 'createdAt', width: 170, render: (d) => new Date(d).toLocaleString() },
    { title: 'Type', dataIndex: 'type', width: 100, render: (t) => <Tag color={t === 'error' ? 'red' : t === 'ai_error' ? 'volcano' : 'gold'}>{t}</Tag> },
    { title: 'Status', dataIndex: 'status', width: 70 },
    { title: 'Where', dataIndex: 'op', ellipsis: true },
    { title: 'Message', dataIndex: 'message', ellipsis: true },
    { title: 'User', dataIndex: 'user', width: 80, render: (u) => (u ? <Tooltip title="Last characters of the user id">…{u}</Tooltip> : '—') },
  ]} locale={{ emptyText: 'No errors or failed requests recorded' }} />;
}

function Audit() {
  const [rows, setRows] = useState(null);
  useEffect(() => { api('/admin/audit').then((d) => setRows(d.audit)); }, []);
  return <Table size="small" rowKey="_id" loading={!rows} dataSource={rows || []} scroll={{ x: 700 }} pagination={{ pageSize: 25, hideOnSinglePage: true }} columns={[
    { title: 'Time', dataIndex: 'createdAt', width: 170, render: (d) => new Date(d).toLocaleString() },
    { title: 'Action', dataIndex: 'action', width: 200 },
    { title: 'Reason / details', render: (_, r) => r.reason || (r.details ? JSON.stringify(r.details) : '') , ellipsis: true },
  ]} />;
}

const TABS = ['overview', 'users', 'support', 'plans', 'settings', 'errors', 'audit'];
export default function Admin() {
  const { user } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const tab = TABS.find((t) => loc.pathname.endsWith(`/${t}`)) || 'overview';
  const [settings, setSettings] = useState(null);
  const loadSettings = () => api('/admin/settings').then(setSettings);
  useEffect(() => { loadSettings(); }, []);
  const isOwner = user.role === 'owner';
  return (
    <>
      <PageHeader title="Admin" subtitle="Platform health, users, plans and support. Private career data is never shown here without the user's permission." />
      <Card>
        <Tabs activeKey={tab} onChange={(k) => nav(`/admin/${k}`)} items={[
          { key: 'overview', label: 'Overview', children: tab === 'overview' && <Overview /> },
          { key: 'users', label: 'Users', children: tab === 'users' && settings && <Users isOwner={isOwner} plans={settings.plans} /> },
          { key: 'support', label: 'Support', children: tab === 'support' && <SupportAdmin /> },
          { key: 'plans', label: 'Plans & limits', children: tab === 'plans' && settings && <Plans settings={settings} reload={loadSettings} isOwner={isOwner} /> },
          { key: 'settings', label: 'Platform settings', children: tab === 'settings' && settings && <PlatformSettings settings={settings} reload={loadSettings} isOwner={isOwner} /> },
          { key: 'errors', label: 'Errors', children: tab === 'errors' && <Events /> },
          { key: 'audit', label: 'Audit log', children: tab === 'audit' && <Audit /> },
        ]} />
      </Card>
    </>
  );
}
