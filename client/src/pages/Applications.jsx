import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, Table, Select, Input, Button, Drawer, Form, DatePicker, Space, Timeline, List, Checkbox, Popconfirm, App, Row, Col, Modal, Tag, Empty } from 'antd';
import { PlusOutlined, DeleteOutlined, LinkOutlined, FolderOpenOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { api } from '../api/client.js';
import { PageHeader, StatusTag, ScorePill } from '../components/common.jsx';

function Stat({ label, value }) {
  return <Card size="small"><div className="am-stat-label">{label}</div><div className="am-stat-value">{value}</div></Card>;
}

function Details({ app, statuses, onChange, onDelete }) {
  const { message } = App.useApp();
  const nav = useNavigate();
  const [form] = Form.useForm();
  const [rem, setRem] = useState({ date: null, text: '' });
  useEffect(() => { form.setFieldsValue({ ...app, dateApplied: app.dateApplied ? dayjs(app.dateApplied) : null, interviewAt: app.interviewAt ? dayjs(app.interviewAt) : null }); }, [app._id]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = async (v) => {
    try { const d = await api(`/applications/${app._id}`, { method: 'PUT', body: { ...v, dateApplied: v.dateApplied ? v.dateApplied.toISOString() : null, interviewAt: v.interviewAt ? v.interviewAt.toISOString() : null } }); onChange(d.application); message.success('Saved'); } catch (e) { message.error(e.message); }
  };
  const call = async (fn) => { try { const d = await fn(); onChange(d.application); } catch (e) { message.error(e.message); } };
  return (
    <>
      <Space wrap style={{ marginBottom: 16 }}>
        {app.jobId && <Button type="primary" icon={<FolderOpenOutlined />} onClick={() => nav(`/jobs/${app.jobId}`)}>Open workspace</Button>}
        {app.jobUrl && <Button icon={<LinkOutlined />} href={app.jobUrl} target="_blank">Job posting</Button>}
        <Popconfirm title="Delete this application record?" onConfirm={onDelete}><Button danger icon={<DeleteOutlined />}>Delete</Button></Popconfirm>
      </Space>
      <Form form={form} layout="vertical" onFinish={save}>
        <Row gutter={12}>
          <Col span={12}><Form.Item name="company" label="Company" rules={[{ required: true }]}><Input /></Form.Item></Col>
          <Col span={12}><Form.Item name="position" label="Position" rules={[{ required: true }]}><Input /></Form.Item></Col>
          <Col span={12}><Form.Item name="status" label="Status"><Select options={statuses.map((s) => ({ value: s, label: s }))} /></Form.Item></Col>
          <Col span={12}><Form.Item name="dateApplied" label="Date applied"><DatePicker style={{ width: '100%' }} /></Form.Item></Col>
          <Col span={12}><Form.Item name="location" label="Location"><Input /></Form.Item></Col>
          <Col span={12}><Form.Item name="salary" label="Salary"><Input /></Form.Item></Col>
          <Col span={24}><Form.Item name="jobUrl" label="Job URL"><Input /></Form.Item></Col>
          <Col span={12}><Form.Item name="interviewAt" label="Interview date & time"><DatePicker showTime={{ format: 'HH:mm', minuteStep: 15 }} format="YYYY-MM-DD HH:mm" style={{ width: '100%' }} /></Form.Item></Col>
          <Col span={12}>{app.jobId && <Form.Item label="Preparation"><Button block onClick={() => nav(`/jobs/${app.jobId}`, { state: { tab: 'interview' } })}>Interview prep</Button></Form.Item>}</Col>
          <Col span={12}><Form.Item name="cvVersion" label="CV version"><Input /></Form.Item></Col>
          <Col span={12}><Form.Item name="coverLetterVersion" label="Cover letter version"><Input /></Form.Item></Col>
          <Col span={24}><Form.Item name="notes" label="Notes"><Input.TextArea autoSize={{ minRows: 3, maxRows: 10 }} placeholder="Recruiter name, interview notes, next steps…" /></Form.Item></Col>
        </Row>
        <Button type="primary" htmlType="submit">Save changes</Button>
      </Form>
      <Card size="small" title="Follow-up reminders" style={{ marginTop: 20 }}>
        <List size="small" dataSource={app.reminders || []} locale={{ emptyText: 'No reminders' }} renderItem={(r) => (
          <List.Item actions={[<Button key="d" type="text" size="small" danger icon={<DeleteOutlined />} onClick={() => call(() => api(`/applications/${app._id}/reminders/${r.id}`, { method: 'DELETE' }))} />]}>
            <Checkbox checked={r.done} onChange={(e) => call(() => api(`/applications/${app._id}/reminders/${r.id}`, { method: 'PUT', body: { done: e.target.checked } }))}>
              <span style={{ textDecoration: r.done ? 'line-through' : 'none' }}>{dayjs(r.date).format('D MMM YYYY')} · {r.text}</span>
            </Checkbox>
          </List.Item>
        )} />
        <Space.Compact style={{ width: '100%', marginTop: 8 }}>
          <DatePicker value={rem.date} onChange={(d) => setRem({ ...rem, date: d })} />
          <Input placeholder="e.g. Send follow-up email" value={rem.text} onChange={(e) => setRem({ ...rem, text: e.target.value })} />
          <Button disabled={!rem.date} onClick={() => call(() => api(`/applications/${app._id}/reminders`, { method: 'POST', body: { date: rem.date.toISOString(), text: rem.text } })).then(() => setRem({ date: null, text: '' }))}>Add</Button>
        </Space.Compact>
        <Space style={{ marginTop: 8 }} wrap>
          {[7, 14].map((d) => <Button key={d} size="small" onClick={() => call(() => api(`/applications/${app._id}/reminders`, { method: 'POST', body: { date: dayjs().add(d, 'day').toISOString(), text: 'Follow up on application' } }))}>Follow up in {d} days</Button>)}
        </Space>
      </Card>
      <Card size="small" title="Status history" style={{ marginTop: 20 }}>
        <Timeline items={(app.statusHistory || []).map((h) => ({ children: <span><StatusTag status={h.status} /> <span style={{ color: '#6B6F72' }}>{dayjs(h.at).format('D MMM YYYY, HH:mm')}</span>{h.note && <div style={{ fontSize: 12 }}>{h.note}</div>}</span> }))} />
        {app.submission && <div style={{ fontSize: 13, color: '#6B6F72' }}>Submission: {app.submission.mode} · {app.submission.status}{app.submission.confirmationText && <div className="am-pre">“{app.submission.confirmationText}”</div>}</div>}
      </Card>
    </>
  );
}

export default function Applications() {
  const { message } = App.useApp();
  const [apps, setApps] = useState([]);
  const [statuses, setStatuses] = useState([]);
  const [stats, setStats] = useState(null);
  const [filter, setFilter] = useState([]);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(null);
  const [adding, setAdding] = useState(false);
  const [loading, setLoading] = useState(true);
  const [addForm] = Form.useForm();

  const load = () => Promise.all([api('/applications'), api('/applications/stats')]).then(([a, s]) => { setApps(a.applications); setStatuses(a.statuses); setStats(s); setLoading(false); });
  useEffect(() => { load(); }, []);
  const upsert = (a) => { setApps((x) => x.map((y) => (y._id === a._id ? a : y))); if (open?._id === a._id) setOpen(a); api('/applications/stats').then(setStats); };

  const rows = useMemo(() => apps.filter((a) => (!filter.length || filter.includes(a.status)) && (!q || `${a.company} ${a.position} ${a.location}`.toLowerCase().includes(q.toLowerCase()))), [apps, filter, q]);

  const columns = [
    { title: 'Company', dataIndex: 'company', sorter: (a, b) => a.company.localeCompare(b.company), render: (c, r) => <a onClick={() => setOpen(r)}>{c}</a> },
    { title: 'Position', dataIndex: 'position' },
    { title: 'Location', dataIndex: 'location', responsive: ['lg'], ellipsis: true },
    { title: 'Salary', dataIndex: 'salary', responsive: ['xl'], ellipsis: true },
    { title: 'Applied', dataIndex: 'dateApplied', sorter: (a, b) => new Date(a.dateApplied || 0) - new Date(b.dateApplied || 0), render: (d) => (d ? dayjs(d).format('D MMM YYYY') : '–'), responsive: ['md'], width: 120 },
    { title: 'Match', dataIndex: 'matchScore', sorter: (a, b) => (a.matchScore || 0) - (b.matchScore || 0), render: (s) => <ScorePill score={s} />, width: 100 },
    { title: 'CV / CL', responsive: ['xl'], width: 90, render: (_, r) => <span style={{ color: '#6B6F72' }}>{r.cvVersion || '–'} / {r.coverLetterVersion || '–'}</span> },
    { title: 'Job', dataIndex: 'jobUrl', responsive: ['lg'], render: (u) => (u ? <a href={u} target="_blank" rel="noreferrer"><LinkOutlined /></a> : '–'), width: 64, align: 'center' },
    {
      title: 'Status', dataIndex: 'status', width: 170, filters: statuses.map((s) => ({ text: s, value: s })), onFilter: (v, r) => r.status === v,
      render: (s, r) => <Select size="small" value={s} style={{ width: 150 }} variant="borderless" options={statuses.map((x) => ({ value: x, label: <StatusTag status={x} /> }))}
        onChange={async (v) => { try { const d = await api(`/applications/${r._id}`, { method: 'PUT', body: { status: v } }); upsert(d.application); } catch (e) { message.error(e.message); } }} />,
    },
  ];

  return (
    <>
      <PageHeader title="My applications" subtitle="Every role you've saved, prepared or applied to." extra={<Button type="primary" icon={<PlusOutlined />} onClick={() => setAdding(true)}>Add application</Button>} />
      <Row gutter={[12, 12]} style={{ marginBottom: 16 }}>
        <Col xs={12} md={4}><Stat label="Total" value={stats?.total ?? '–'} /></Col>
        <Col xs={12} md={4}><Stat label="Submitted" value={stats?.submitted ?? '–'} /></Col>
        <Col xs={12} md={4}><Stat label="Interviews" value={stats?.interviews ?? '–'} /></Col>
        <Col xs={12} md={4}><Stat label="Offers" value={stats?.offers ?? '–'} /></Col>
        <Col xs={12} md={4}><Stat label="Rejections" value={stats?.rejections ?? '–'} /></Col>
        <Col xs={12} md={4}><Stat label="Success rate" value={stats ? `${stats.successRate}%` : '–'} /></Col>
      </Row>
      <Card>
        <Space style={{ marginBottom: 12 }} wrap>
          <Input.Search placeholder="Search company, role, location" allowClear onChange={(e) => setQ(e.target.value)} style={{ width: 280 }} />
          <Select mode="multiple" allowClear placeholder="Filter by status" style={{ minWidth: 240 }} value={filter} onChange={setFilter} options={statuses.map((s) => ({ value: s, label: s }))} />
        </Space>
        <Table rowKey="_id" loading={loading} dataSource={rows} columns={columns} scroll={{ x: 700 }} pagination={{ pageSize: 20, hideOnSinglePage: true }}
          locale={{ emptyText: <Empty description="No applications yet – analyze a job or save one from Find Jobs" /> }}
          expandable={{ expandedRowRender: (r) => <span className="am-pre">{r.notes || 'No notes'} {r.reminders?.filter((x) => !x.done).map((x) => <Tag key={x.id} color="gold">⏰ {dayjs(x.date).format('D MMM')} {x.text}</Tag>)}</span> }} />
      </Card>
      <Drawer open={!!open} onClose={() => setOpen(null)} width={Math.min(560, window.innerWidth)} title={open ? `${open.position} · ${open.company}` : ''} destroyOnClose>
        {open && <Details app={open} statuses={statuses} onChange={upsert} onDelete={async () => { await api(`/applications/${open._id}`, { method: 'DELETE' }); setApps((x) => x.filter((y) => y._id !== open._id)); setOpen(null); api('/applications/stats').then(setStats); }} />}
      </Drawer>
      <Modal open={adding} title="Add an application" onCancel={() => setAdding(false)} onOk={() => addForm.submit()} okText="Add">
        <Form form={addForm} layout="vertical" onFinish={async (v) => { try { const d = await api('/applications', { method: 'POST', body: v }); setApps((x) => [d.application, ...x]); setAdding(false); addForm.resetFields(); api('/applications/stats').then(setStats); } catch (e) { message.error(e.message); } }}>
          <Form.Item name="company" label="Company" rules={[{ required: true }]}><Input /></Form.Item>
          <Form.Item name="position" label="Position" rules={[{ required: true }]}><Input /></Form.Item>
          <Form.Item name="jobUrl" label="Job URL"><Input /></Form.Item>
          <Form.Item name="location" label="Location"><Input /></Form.Item>
          <Form.Item name="salary" label="Salary"><Input /></Form.Item>
          <Form.Item name="status" label="Status" initialValue="Saved"><Select options={statuses.map((s) => ({ value: s, label: s }))} /></Form.Item>
        </Form>
      </Modal>
    </>
  );
}
