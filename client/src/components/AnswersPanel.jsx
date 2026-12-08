import { useState } from 'react';
import { Card, Input, Button, Tag, Space, Alert, App, Checkbox, Select, Typography, Popconfirm } from 'antd';
import { CheckOutlined, PlusOutlined, ReloadOutlined, DeleteOutlined, SaveOutlined } from '@ant-design/icons';
import { api } from '../api/client.js';
import { CopyButton } from './common.jsx';

const STATUS = {
  ready: { color: 'green', label: 'Ready' },
  needs_review: { color: 'gold', label: 'Review' },
  needs_input: { color: 'volcano', label: 'Needs your input' },
};
const SAVE_KEYS = { salary: 'salaryExpectation', availability: 'availability', authorization: 'workAuthorization', hear: 'howDidYouHear' };

function AnswerCard({ pkg, a, onChange }) {
  const { message } = App.useApp();
  const [text, setText] = useState(a.answer);
  const [input, setInput] = useState('');
  const [saveProfile, setSaveProfile] = useState(false);
  const [busy, setBusy] = useState('');
  const call = async (kind, fn) => { setBusy(kind); try { const d = await fn(); onChange(d.package); return d; } catch (e) { message.error(e.message); } finally { setBusy(''); } };
  const dirty = text !== a.answer;

  return (
    <Card size="small" style={{ marginBottom: 12 }} title={<span style={{ whiteSpace: 'normal' }}>{a.question}{a.fromJob && <Tag color="blue" style={{ marginLeft: 8 }}>From posting</Tag>}</span>}
      extra={<Space><Tag color={a.approved ? 'green' : STATUS[a.status]?.color}>{a.approved ? 'Approved' : STATUS[a.status]?.label}</Tag><CopyButton text={text} /></Space>}>
      {a.inputPrompt && !a.approved && <Alert type={a.status === 'needs_input' ? 'warning' : 'info'} showIcon message={a.inputPrompt} style={{ marginBottom: 8 }} />}
      <Input.TextArea value={text} onChange={(e) => setText(e.target.value)} autoSize={{ minRows: 2, maxRows: 14 }} placeholder={a.status === 'needs_input' ? 'Provide the information below, or type the answer yourself.' : ''} />
      {a.status === 'needs_input' && !a.approved && (
        <Space.Compact style={{ width: '100%', marginTop: 8 }}>
          <Input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Your information (e.g. 'Available from 1 February, 2 weeks notice')" />
          <Button loading={busy === 'complete'} disabled={!input.trim()} onClick={() => call('complete', () => api(`/packages/${pkg._id}/answers/${a.id}/complete`, { method: 'POST', body: { input, saveToProfile: saveProfile ? SAVE_KEYS[a.kind] : undefined } })).then((d) => { const n = d?.package.answers.find((x) => x.id === a.id); if (n) setText(n.answer); setInput(''); })}>Use this</Button>
        </Space.Compact>
      )}
      {a.status === 'needs_input' && SAVE_KEYS[a.kind] && <Checkbox style={{ marginTop: 6 }} checked={saveProfile} onChange={(e) => setSaveProfile(e.target.checked)}>Also save as my default in My Career Profile</Checkbox>}
      <Space style={{ marginTop: 8 }} wrap>
        {dirty && <Button size="small" icon={<SaveOutlined />} loading={busy === 'save'} onClick={() => call('save', () => api(`/packages/${pkg._id}`, { method: 'PUT', body: { answers: pkg.answers.map((x) => (x.id === a.id ? { ...x, answer: text } : x)) } }))}>Save edit</Button>}
        <Button size="small" type={a.approved ? 'default' : 'primary'} icon={<CheckOutlined />} disabled={!text.trim()} loading={busy === 'approve'}
          onClick={() => call('approve', () => api(`/packages/${pkg._id}/answers/${a.id}/approve`, { method: 'POST', body: { answer: text } })).then(() => message.success('Approved and saved to your answer library'))}>
          {a.approved ? 'Re-approve' : 'Approve'}
        </Button>
        {a.custom && <Popconfirm title="Remove this question?" onConfirm={() => call('del', () => api(`/packages/${pkg._id}/answers/${a.id}`, { method: 'DELETE' }))}><Button size="small" type="text" danger icon={<DeleteOutlined />}>Remove</Button></Popconfirm>}
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>Source: {a.source}</Typography.Text>
      </Space>
    </Card>
  );
}

export default function AnswersPanel({ pkg, onChange }) {
  const { message } = App.useApp();
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const [regen, setRegen] = useState(false);
  const [filter, setFilter] = useState('all');
  const counts = { needs_input: pkg.answers.filter((a) => a.status === 'needs_input' && !a.approved).length };
  const list = pkg.answers.filter((a) => filter === 'all' || (filter === 'todo' ? !a.approved && a.status !== 'ready' : a.approved));

  return (
    <>
      <Space style={{ marginBottom: 12, width: '100%', justifyContent: 'space-between' }} wrap>
        <Space wrap>
          <Select value={filter} onChange={setFilter} style={{ width: 180 }} options={[{ value: 'all', label: `All (${pkg.answers.length})` }, { value: 'todo', label: 'Needs attention' }, { value: 'approved', label: 'Approved' }]} />
          {counts.needs_input > 0 && <Tag color="volcano">{counts.needs_input} need your input</Tag>}
        </Space>
        <Space wrap>
          <CopyButton size="middle" label="Copy all answers" text={pkg.answers.map((a) => `${a.question}\n${a.answer}`).join('\n\n')} />
          <Button icon={<ReloadOutlined />} loading={regen} onClick={async () => { setRegen(true); try { const d = await api(`/packages/${pkg._id}/regenerate`, { method: 'POST', body: { part: 'answers' } }); onChange(d.package); if (d.warning) message.warning(d.warning); } catch (e) { message.error(e.message); } finally { setRegen(false); } }}>Regenerate unapproved</Button>
        </Space>
      </Space>
      <Space.Compact style={{ width: '100%', marginBottom: 16 }}>
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Add a question from the application form…" onPressEnter={() => q.trim() && document.getElementById('am-addq')?.click()} />
        <Button id="am-addq" type="primary" icon={<PlusOutlined />} loading={adding} disabled={!q.trim()} onClick={async () => { setAdding(true); try { const d = await api(`/packages/${pkg._id}/answers`, { method: 'POST', body: { question: q } }); onChange(d.package); setQ(''); } catch (e) { message.error(e.message); } finally { setAdding(false); } }}>Add & answer</Button>
      </Space.Compact>
      {list.map((a) => <AnswerCard key={`${a.id}-${a.answer?.length}-${a.status}-${a.approved}`} pkg={pkg} a={a} onChange={onChange} />)}
    </>
  );
}
