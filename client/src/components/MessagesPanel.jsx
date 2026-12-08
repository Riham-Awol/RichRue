import { useEffect, useState } from 'react';
import { Card, Input, Button, Space, App, Row, Col } from 'antd';
import { ReloadOutlined, SaveOutlined } from '@ant-design/icons';
import { api } from '../api/client.js';
import { CopyButton } from './common.jsx';

const ITEMS = [
  { key: 'recruiter', label: 'Message to a recruiter' },
  { key: 'email', label: 'Email application', subject: true },
  { key: 'linkedin', label: 'LinkedIn connection note (max 300 characters)', max: 300 },
  { key: 'intro', label: 'Short professional introduction' },
  { key: 'referral', label: 'Referral request' },
  { key: 'followUp', label: 'Follow-up email', subject: true },
];

export default function MessagesPanel({ pkg, onChange }) {
  const { message } = App.useApp();
  const [m, setM] = useState(pkg.messages);
  const [busy, setBusy] = useState('');
  useEffect(() => setM(pkg.messages), [pkg.messages]);
  const dirty = JSON.stringify(m) !== JSON.stringify(pkg.messages);
  const save = async () => { setBusy('save'); try { const d = await api(`/packages/${pkg._id}`, { method: 'PUT', body: { messages: m } }); onChange(d.package); message.success('Messages saved'); } catch (e) { message.error(e.message); } finally { setBusy(''); } };
  const regen = async () => { setBusy('regen'); try { const d = await api(`/packages/${pkg._id}/regenerate`, { method: 'POST', body: { part: 'messages' } }); onChange(d.package); if (d.warning) message.warning(d.warning); } catch (e) { message.error(e.message); } finally { setBusy(''); } };

  return (
    <>
      <Space style={{ marginBottom: 12 }} wrap>
        <Button type="primary" icon={<SaveOutlined />} disabled={!dirty} loading={busy === 'save'} onClick={save}>Save edits</Button>
        <Button icon={<ReloadOutlined />} loading={busy === 'regen'} onClick={regen}>Regenerate</Button>
      </Space>
      <Row gutter={[16, 16]}>
        {ITEMS.map((it) => {
          const v = m[it.key];
          const body = it.subject ? v?.body : v;
          const full = it.subject ? `Subject: ${v?.subject}\n\n${v?.body}` : v;
          return (
            <Col xs={24} lg={12} key={it.key}>
              <Card size="small" title={it.label} extra={<CopyButton text={full} />} style={{ height: '100%' }}>
                {it.subject && <Input addonBefore="Subject" value={v?.subject} onChange={(e) => setM({ ...m, [it.key]: { ...v, subject: e.target.value } })} style={{ marginBottom: 8 }} suffix={<CopyButton text={v?.subject} />} />}
                <Input.TextArea value={body} maxLength={it.max} showCount={!!it.max} autoSize={{ minRows: 4, maxRows: 14 }}
                  onChange={(e) => setM({ ...m, [it.key]: it.subject ? { ...v, body: e.target.value } : e.target.value })} />
              </Card>
            </Col>
          );
        })}
      </Row>
    </>
  );
}
