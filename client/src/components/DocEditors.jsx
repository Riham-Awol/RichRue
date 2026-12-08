import { useEffect, useState } from 'react';
import { Card, Input, Button, Space, Select, Row, Col, App, Divider, Typography, Tag, Tooltip } from 'antd';
import { DownloadOutlined, SaveOutlined, PlusOutlined, DeleteOutlined, ReloadOutlined, EyeOutlined } from '@ant-design/icons';
import { api, docDownload } from '../api/client.js';

const lines = (a) => (a || []).join('\n');
const toLines = (s) => String(s || '').split('\n').map((x) => x.trim()).filter(Boolean);

export function DownloadButtons({ doc }) {
  if (!doc) return null;
  return (
    <Space wrap>
      <Button icon={<DownloadOutlined />} href={docDownload(doc._id, 'pdf')}>PDF</Button>
      <Button icon={<DownloadOutlined />} href={docDownload(doc._id, 'docx')}>DOCX</Button>
      <Button icon={<EyeOutlined />} href={`${docDownload(doc._id, 'pdf')}&inline=1`} target="_blank">Preview</Button>
    </Space>
  );
}

/** Structured, fully editable CV. */
export function CvEditor({ doc, onSaved, onRegenerate, regenerating }) {
  const { message } = App.useApp();
  const [cv, setCv] = useState(doc.content);
  const [name, setName] = useState(doc.name);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  useEffect(() => { setCv(doc.content); setName(doc.name); setDirty(false); }, [doc._id, doc.updatedAt]); // eslint-disable-line react-hooks/exhaustive-deps

  const upd = (patch) => { setCv((c) => ({ ...c, ...patch })); setDirty(true); };
  const updList = (key, i, patch) => upd({ [key]: cv[key].map((x, j) => (j === i ? { ...x, ...patch } : x)) });
  const delItem = (key, i) => upd({ [key]: cv[key].filter((_, j) => j !== i) });

  const save = async () => {
    setSaving(true);
    try {
      const d = await api(`/documents/${doc._id}`, { method: 'PUT', body: { content: cv, name } });
      message.success('CV saved');
      setDirty(false);
      onSaved?.(d.document);
    } catch (e) { message.error(e.message); } finally { setSaving(false); }
  };

  const h = cv.header || {};
  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <Space wrap>
          <Input value={name} onChange={(e) => { setName(e.target.value); setDirty(true); }} style={{ width: 320, maxWidth: '100%' }} />
          <Tag>v{doc.version}</Tag>{doc.source && <Tag color={doc.source === 'ai' ? 'green' : 'default'}>{doc.source === 'ai' ? 'AI-tailored' : doc.source}</Tag>}
        </Space>
        <Space wrap>
          {onRegenerate && <Tooltip title="Creates a new version; this one stays in CV Builder"><Button icon={<ReloadOutlined />} loading={regenerating} onClick={onRegenerate}>Regenerate</Button></Tooltip>}
          <Button type="primary" icon={<SaveOutlined />} loading={saving} onClick={save} disabled={!dirty}>Save</Button>
          {!dirty && <DownloadButtons doc={doc} />}
        </Space>
      </div>
      {dirty && <Typography.Text type="warning">Unsaved changes – save before downloading.</Typography.Text>}
      <Card size="small" title="Header">
        <Row gutter={12}>
          {[['name', 'Name'], ['location', 'Location'], ['email', 'Email'], ['phone', 'Phone'], ['linkedin', 'LinkedIn'], ['github', 'GitHub'], ['portfolio', 'Portfolio']].map(([k, l]) => (
            <Col xs={24} md={k === 'name' ? 12 : 6} key={k} style={{ marginBottom: 8 }}>
              <div className="am-stat-label">{l}</div>
              <Input value={h[k]} onChange={(e) => upd({ header: { ...h, [k]: e.target.value } })} placeholder={k === 'email' || k === 'phone' || k === 'linkedin' ? 'Add in My Career Profile' : ''} />
            </Col>
          ))}
          <Col xs={24}><div className="am-stat-label">Headline</div><Input value={cv.headline} onChange={(e) => upd({ headline: e.target.value })} /></Col>
        </Row>
      </Card>
      <Card size="small" title="Professional summary"><Input.TextArea value={cv.summary} onChange={(e) => upd({ summary: e.target.value })} autoSize={{ minRows: 3, maxRows: 8 }} /></Card>
      <Card size="small" title="Technical skills" extra={<Button size="small" icon={<PlusOutlined />} onClick={() => upd({ skills: [...cv.skills, { category: 'New category', items: [] }] })}>Category</Button>}>
        {cv.skills.map((g, i) => (
          <Row gutter={8} key={i} style={{ marginBottom: 8 }} align="middle">
            <Col xs={24} md={6}><Input value={g.category} onChange={(e) => updList('skills', i, { category: e.target.value })} /></Col>
            <Col xs={20} md={17}><Select mode="tags" style={{ width: '100%' }} value={g.items} onChange={(v) => updList('skills', i, { items: v })} /></Col>
            <Col xs={4} md={1}><Button type="text" danger icon={<DeleteOutlined />} onClick={() => delItem('skills', i)} aria-label="Remove category" /></Col>
          </Row>
        ))}
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>Only list skills you genuinely have. Drag order: first items appear first in the CV.</Typography.Text>
      </Card>
      <Card size="small" title="Experience">
        {cv.experience.map((e, i) => (
          <div key={e.id || i} style={{ marginBottom: 16 }}>
            <Row gutter={8}>
              <Col xs={24} md={6}><Input addonBefore="Title" value={e.title} onChange={(x) => updList('experience', i, { title: x.target.value })} /></Col>
              <Col xs={24} md={6}><Input addonBefore="Company" value={e.company} onChange={(x) => updList('experience', i, { company: x.target.value })} /></Col>
              <Col xs={12} md={7}><Input addonBefore="Dates" value={e.dates} onChange={(x) => updList('experience', i, { dates: x.target.value })} /></Col>
              <Col xs={10} md={4}><Input placeholder="Location" value={e.location} onChange={(x) => updList('experience', i, { location: x.target.value })} /></Col>
              <Col xs={2} md={1}><Button type="text" danger icon={<DeleteOutlined />} onClick={() => delItem('experience', i)} aria-label="Remove" /></Col>
            </Row>
            <Input.TextArea style={{ marginTop: 6 }} value={lines(e.bullets)} onChange={(x) => updList('experience', i, { bullets: toLines(x.target.value) })} autoSize={{ minRows: 2, maxRows: 10 }} placeholder="One bullet per line" />
          </div>
        ))}
      </Card>
      <Card size="small" title="Projects">
        {cv.projects.map((p, i) => (
          <div key={p.id || i} style={{ marginBottom: 16 }}>
            <Row gutter={8}>
              <Col xs={24} md={8}><Input addonBefore="Name" value={p.name} onChange={(x) => updList('projects', i, { name: x.target.value })} /></Col>
              <Col xs={24} md={8}><Select mode="tags" style={{ width: '100%' }} placeholder="Technologies" value={p.technologies} onChange={(v) => updList('projects', i, { technologies: v })} /></Col>
              <Col xs={22} md={7}><Input placeholder="Link" value={p.link} onChange={(x) => updList('projects', i, { link: x.target.value })} /></Col>
              <Col xs={2} md={1}><Button type="text" danger icon={<DeleteOutlined />} onClick={() => delItem('projects', i)} aria-label="Remove" /></Col>
            </Row>
            <Input.TextArea style={{ marginTop: 6 }} value={lines(p.bullets)} onChange={(x) => updList('projects', i, { bullets: toLines(x.target.value) })} autoSize={{ minRows: 1, maxRows: 8 }} placeholder="One bullet per line" />
          </div>
        ))}
      </Card>
      <Card size="small" title="Education, certifications & languages">
        {cv.education.map((e, i) => (
          <Row gutter={8} key={i} style={{ marginBottom: 8 }}>
            <Col xs={24} md={8}><Input addonBefore="Degree" value={e.degree} onChange={(x) => updList('education', i, { degree: x.target.value })} /></Col>
            <Col xs={24} md={10}><Input addonBefore="Institution" value={e.institution} onChange={(x) => updList('education', i, { institution: x.target.value })} /></Col>
            <Col xs={24} md={6}><Input addonBefore="Dates" value={e.dates} onChange={(x) => updList('education', i, { dates: x.target.value })} /></Col>
          </Row>
        ))}
        <Divider style={{ margin: '8px 0' }} />
        <div className="am-stat-label">Certifications (one per line: name — issuer — date)</div>
        <Input.TextArea value={(cv.certifications || []).map((c) => [c.name, c.issuer, c.date].filter(Boolean).join(' — ')).join('\n')} autoSize={{ minRows: 1, maxRows: 6 }}
          onChange={(x) => upd({ certifications: toLines(x.target.value).map((l) => { const [n, is, d] = l.split(' — '); return { name: n, issuer: is || '', date: d || '' }; }) })} />
        <div className="am-stat-label" style={{ marginTop: 8 }}>Languages</div>
        <Select mode="tags" style={{ width: '100%' }} value={cv.languages} onChange={(v) => upd({ languages: v })} />
      </Card>
    </Space>
  );
}

export function LetterEditor({ doc, onSaved, onRegenerate, regenerating }) {
  const { message } = App.useApp();
  const [text, setText] = useState(doc.content);
  const [name, setName] = useState(doc.name);
  const [saving, setSaving] = useState(false);
  useEffect(() => { setText(doc.content); setName(doc.name); }, [doc._id, doc.updatedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = text !== doc.content || name !== doc.name;
  const save = async () => {
    setSaving(true);
    try { const d = await api(`/documents/${doc._id}`, { method: 'PUT', body: { content: text, name } }); message.success('Cover letter saved'); onSaved?.(d.document); } catch (e) { message.error(e.message); } finally { setSaving(false); }
  };
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return (
    <Space direction="vertical" size={12} style={{ width: '100%' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <Space wrap><Input value={name} onChange={(e) => setName(e.target.value)} style={{ width: 320, maxWidth: '100%' }} /><Tag>v{doc.version}</Tag>{doc.source && <Tag color={doc.source === 'ai' ? 'green' : 'default'}>{doc.source === 'ai' ? 'AI-written' : doc.source}</Tag>}</Space>
        <Space wrap>
          {onRegenerate && <Button icon={<ReloadOutlined />} loading={regenerating} onClick={onRegenerate}>Regenerate</Button>}
          <Button type="primary" icon={<SaveOutlined />} loading={saving} disabled={!dirty} onClick={save}>Save</Button>
          {!dirty && <DownloadButtons doc={doc} />}
        </Space>
      </div>
      <Input.TextArea value={text} onChange={(e) => setText(e.target.value)} autoSize={{ minRows: 18, maxRows: 40 }} style={{ fontSize: 15, lineHeight: 1.6 }} />
      <Typography.Text type="secondary">{words} words{words > 420 ? ' – consider trimming to under 400.' : ''}</Typography.Text>
    </Space>
  );
}
