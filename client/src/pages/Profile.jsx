import { useEffect, useState } from 'react';
import { Card, Tabs, Grid, Form, Input, Button, Row, Col, List, Modal, Select, Switch, Tag, Space, App, Upload, Alert, Table, Radio, Popconfirm, Image, Progress, Typography, Empty } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined, UploadOutlined, PictureOutlined, GithubOutlined, LinkOutlined } from '@ant-design/icons';
import { api, fileUrl, shrinkImage } from '../api/client.js';
import { useAuth } from '../auth.jsx';
import { PageHeader } from '../components/common.jsx';
import { countryOptions } from '../public/countries.js';

const SECTIONS = {
  experience: {
    title: (x) => `${x.title} · ${x.company}`,
    desc: (x) => [x.startDate || 'start date not set', x.current ? 'Present' : x.endDate].filter(Boolean).join(' – '),
    fields: [['title', 'Job title'], ['company', 'Company / organisation'], ['type', 'Type', 'select', ['Full-time', 'Part-time', 'Internship', 'Volunteer', 'Freelance', 'Contract', 'Apprenticeship']], ['location', 'Location'], ['industry', 'Industry'], ['startDate', 'Start (YYYY-MM)', 'month'], ['endDate', 'End (YYYY-MM)', 'month'], ['current', 'Current role', 'bool'], ['bullets', 'Responsibilities & facts (one per line, only true statements)', 'lines'], ['skills', 'Skills used', 'tags']],
  },
  education: {
    title: (x) => `${x.degree ? `${x.degree} · ` : x.level ? `${x.level} · ` : ''}${x.field}`, desc: (x) => `${x.institution}${x.status === 'current' ? ' · currently studying' : ''}${x.endDate ? ` · ${x.endDate}` : ''}`,
    fields: [['institution', 'Institution'], ['level', 'Level', 'select', ["High school / secondary", 'Vocational certificate / diploma', 'Associate degree', "Bachelor's degree", "Master's degree", 'Doctorate (PhD)', 'Professional qualification', 'Other']], ['degree', 'Degree / qualification name (e.g. BSc)'], ['field', 'Field of study'], ['status', 'Status', 'select', [['completed', 'Completed'], ['current', 'Currently studying']]], ['startDate', 'Start (YYYY-MM)', 'month'], ['endDate', 'Graduation (YYYY-MM)', 'month'], ['location', 'Location'], ['details', 'Details (thesis, honours…)', 'textarea']],
  },
  projects: {
    title: (x) => x.name, desc: (x) => (x.technologies || []).join(', ') || 'Technologies not set',
    fields: [['name', 'Project name'], ['role', 'Your role'], ['technologies', 'Technologies', 'tags'], ['description', 'Description', 'textarea'], ['bullets', 'Facts / features (one per line)', 'lines'], ['githubUrl', 'GitHub repository URL'], ['liveUrl', 'Live / project URL']],
  },
  certifications: { title: (x) => x.name, desc: (x) => [x.issuer, x.date].filter(Boolean).join(' · '), fields: [['name', 'Certification'], ['issuer', 'Issuer'], ['date', 'Date'], ['url', 'Credential URL']] },
  references: { title: (x) => x.name, desc: (x) => [x.title, x.company, x.email, x.phone].filter(Boolean).join(' · '), fields: [['name', 'Name'], ['title', 'Title'], ['company', 'Company'], ['relationship', 'Relationship'], ['email', 'Email'], ['phone', 'Phone']] },
  links: { title: (x) => x.label, desc: (x) => x.url, fields: [['label', 'Label'], ['url', 'URL']] },
  languages: { title: (x) => x.name, desc: (x) => x.proficiency || 'Proficiency not set', fields: [['name', 'Language'], ['proficiency', 'Proficiency (e.g. Native, Fluent)']] },
};

function ItemModal({ open, item, section, onCancel, onSave }) {
  const [form] = Form.useForm();
  useEffect(() => {
    if (open) form.setFieldsValue(Object.fromEntries(SECTIONS[section].fields.map(([k, , t]) => [k, t === 'lines' ? (item?.[k] || []).join('\n') : item?.[k] ?? (t === 'tags' ? [] : t === 'bool' ? false : '')])));
  }, [open, item, section, form]);
  return (
    <Modal open={open} title={item?.id ? 'Edit' : 'Add'} onCancel={onCancel} onOk={() => form.submit()} width={640} destroyOnClose>
      <Form form={form} layout="vertical" onFinish={(v) => {
        const out = { ...item };
        for (const [k, , t] of SECTIONS[section].fields) out[k] = t === 'lines' ? String(v[k] || '').split('\n').map((x) => x.trim()).filter(Boolean) : v[k];
        onSave(out);
      }}>
        {SECTIONS[section].fields.map(([k, l, t, opts]) => (
          <Form.Item key={k} name={k} label={l} valuePropName={t === 'bool' ? 'checked' : 'value'} rules={t === 'month' ? [{ pattern: /^(\d{4}(-\d{2})?)?$/, message: 'Use YYYY-MM' }] : []}>
            {t === 'textarea' || t === 'lines' ? <Input.TextArea autoSize={{ minRows: 2, maxRows: 10 }} /> : t === 'tags' ? <Select mode="tags" tokenSeparators={[',']} /> : t === 'bool' ? <Switch />
              : t === 'select' ? <Select allowClear options={opts.map((o) => (Array.isArray(o) ? { value: o[0], label: o[1] } : { value: o, label: o }))} /> : <Input placeholder={t === 'month' ? 'YYYY-MM' : ''} />}
          </Form.Item>
        ))}
      </Form>
    </Modal>
  );
}

function ListSection({ section, profile, save, extra }) {
  const [edit, setEdit] = useState(null);
  const items = profile[section] || [];
  const conf = SECTIONS[section];
  const persist = (list) => save({ [section]: list });
  return (
    <>
      <Button type="primary" icon={<PlusOutlined />} onClick={() => setEdit({})} style={{ marginBottom: 12 }}>Add</Button>
      <List dataSource={items} locale={{ emptyText: <Empty description="Nothing added yet" /> }} renderItem={(x) => (
        <List.Item actions={[
          <Button key="e" type="text" icon={<EditOutlined />} onClick={() => setEdit(x)} aria-label="Edit" />,
          <Popconfirm key="d" title="Remove this item?" onConfirm={() => persist(items.filter((y) => y.id !== x.id))}><Button type="text" danger icon={<DeleteOutlined />} aria-label="Delete" /></Popconfirm>,
        ]}>
          <List.Item.Meta title={<span>{conf.title(x)} {x.needsDetails && <Tag color="gold">Add details</Tag>}</span>} description={<>
            <div>{conf.desc(x)}</div>
            {x.bullets?.length > 0 && <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>{x.bullets.map((b) => <li key={b}>{b}</li>)}</ul>}
            {extra?.(x)}
          </>} />
        </List.Item>
      )} />
      <ItemModal open={!!edit} item={edit} section={section} onCancel={() => setEdit(null)} onSave={async (v) => { await persist(v.id ? items.map((y) => (y.id === v.id ? v : y)) : [...items, v]); setEdit(null); }} />
    </>
  );
}

function SkillsEditor({ profile, save }) {
  const [skills, setSkills] = useState(profile.skills);
  const [newCat, setNewCat] = useState('');
  useEffect(() => setSkills(profile.skills), [profile.skills]);
  const dirty = JSON.stringify(skills) !== JSON.stringify(profile.skills);
  return (
    <>
      <Alert type="info" showIcon style={{ marginBottom: 16 }} message="ApplyMate only claims skills listed here. Missing job skills are shown as gaps or transferable skills, never added to your CV." />
      {Object.entries(skills).map(([cat, items]) => (
        <Row key={cat} gutter={8} style={{ marginBottom: 12 }} align="middle">
          <Col xs={24} md={5}><strong>{cat}</strong></Col>
          <Col xs={20} md={18}><Select mode="tags" style={{ width: '100%' }} value={items} onChange={(v) => setSkills({ ...skills, [cat]: v })} tokenSeparators={[',']} /></Col>
          <Col xs={4} md={1}><Button type="text" danger icon={<DeleteOutlined />} aria-label="Remove category" onClick={() => { const s = { ...skills }; delete s[cat]; setSkills(s); }} /></Col>
        </Row>
      ))}
      <Space.Compact style={{ maxWidth: 400, marginBottom: 16 }}>
        <Input placeholder="New category" value={newCat} onChange={(e) => setNewCat(e.target.value)} />
        <Button onClick={() => { if (newCat.trim()) { setSkills({ ...skills, [newCat.trim()]: [] }); setNewCat(''); } }}>Add category</Button>
      </Space.Compact>
      <div><Button type="primary" disabled={!dirty} onClick={() => save({ skills })}>Save skills</Button></div>
      <SkillLevels profile={profile} save={save} />
    </>
  );
}

const LEVELS = ['Beginner', 'Intermediate', 'Advanced', 'Expert'];
function SkillLevels({ profile, save }) {
  const [levels, setLevels] = useState(profile.skillLevels || {});
  const [learning, setLearning] = useState(profile.learning || []);
  useEffect(() => { setLevels(profile.skillLevels || {}); setLearning(profile.learning || []); }, [profile.skillLevels, profile.learning]);
  const all = [...new Set(Object.values(profile.skills || {}).flat())];
  const dirty = JSON.stringify(levels) !== JSON.stringify(profile.skillLevels || {}) || JSON.stringify(learning) !== JSON.stringify(profile.learning || []);
  return (
    <Card size="small" title="Proficiency and learning" style={{ marginTop: 20 }}>
      <Typography.Paragraph type="secondary">Ratings are optional and only used to word things honestly (for example, a beginner skill is never presented as expertise).</Typography.Paragraph>
      {all.length === 0 && <Typography.Text type="secondary">Add skills above first.</Typography.Text>}
      <Row gutter={[12, 8]}>
        {all.map((sk) => (
          <Col xs={24} md={12} key={sk}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <span>{sk}</span>
              <Select size="small" allowClear placeholder="Not rated" style={{ width: 140 }} value={levels[sk]} options={LEVELS.map((l) => ({ value: l, label: l }))} onChange={(v) => { const n = { ...levels }; if (v) n[sk] = v; else delete n[sk]; setLevels(n); }} />
            </div>
          </Col>
        ))}
      </Row>
      <div style={{ marginTop: 16 }}>
        <div className="am-stat-label">Currently learning (never presented as skills you have)</div>
        <Select mode="tags" style={{ width: '100%' }} value={learning} onChange={setLearning} tokenSeparators={[',']} />
      </div>
      <Button style={{ marginTop: 12 }} type="primary" disabled={!dirty} onClick={() => save({ skillLevels: levels, learning })}>Save ratings and learning</Button>
    </Card>
  );
}

function PersonalForm({ profile, save, hideSummary = false }) {
  const [form] = Form.useForm();
  useEffect(() => form.setFieldsValue({ ...profile.personal, summary: profile.summary }), [profile, form]);
  const f = [['fullName', 'Full name'], ['headline', 'Headline (optional)'], ['email', 'Email for applications'], ['phone', 'Phone (with country code)'], ['city', 'City'], ['country', 'Country'], ['location', 'Location as shown on your CV'], ['linkedin', 'LinkedIn URL'], ['github', 'GitHub / work-sample URL'], ['portfolio', 'Portfolio URL'], ['website', 'Other website']];
  return (
    <Form form={form} layout="vertical" onFinish={({ summary, ...personal }) => save(hideSummary ? { personal: { ...profile.personal, ...personal } } : { personal: { ...profile.personal, ...personal }, summary })}>
      <Row gutter={16}>{f.map(([k, l]) => <Col xs={24} md={12} key={k}><Form.Item name={k} label={l} rules={k === 'fullName' ? [{ required: true }] : k === 'email' ? [{ type: 'email' }] : k === 'country' ? [{ required: true, message: 'Choose your country' }] : []}>{k === 'country' ? <Select showSearch options={countryOptions} optionFilterProp="label" /> : <Input />}</Form.Item></Col>)}</Row>
      {!hideSummary && <Form.Item name="summary" label="Professional summary (optional – used as the base of your CV summary)"><Input.TextArea autoSize={{ minRows: 3, maxRows: 8 }} placeholder="Leave blank to let ApplyMate build it from your verified facts" /></Form.Item>}
      <Button type="primary" htmlType="submit">Save personal information</Button>
    </Form>
  );
}

const CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'AED', 'SAR', 'INR', 'NGN', 'KES', 'ETB', 'ZAR', 'EGP', 'GHS', 'PKR', 'BRL', 'MXN', 'JPY', 'CNY', 'SGD'];
const STAGES = [{ value: 'student', label: 'Student' }, { value: 'graduate', label: 'Recent graduate' }, { value: 'experienced', label: 'Experienced professional' }, { value: 'career_changer', label: 'Changing careers' }, { value: 'returning', label: 'Returning to work' }];
const JOB_LEVELS = [{ value: 'internship', label: 'Internship' }, { value: 'junior', label: 'Entry-level / junior' }, { value: 'mid', label: 'Mid-level' }, { value: 'experienced', label: 'Experienced' }, { value: 'senior', label: 'Senior / lead' }];

function PreferencesForm({ profile, save }) {
  const [form] = Form.useForm();
  const tri = (v) => (v === true ? 'yes' : v === false ? 'no' : 'unset');
  const untri = (v) => (v === 'yes' ? true : v === 'no' ? false : null);
  const p = profile.preferences;
  useEffect(() => form.setFieldsValue({ ...p, requiresSponsorship: tri(p.requiresSponsorship), willingToRelocate: tri(p.willingToRelocate) }), [profile, form]); // eslint-disable-line react-hooks/exhaustive-deps
  const triOpts = [{ value: 'unset', label: 'Ask me each time' }, { value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }];
  return (
    <Form form={form} layout="vertical" onFinish={(v) => save({ preferences: { ...p, ...v, requiresSponsorship: untri(v.requiresSponsorship), willingToRelocate: untri(v.willingToRelocate), salaryMin: v.salaryMin ? Number(v.salaryMin) : null } })}>
      <Row gutter={16}>
        <Col xs={24} md={12}><Form.Item name="salaryExpectation" label="Salary expectation (exact wording to use)"><Input placeholder="e.g. USD 1,500–2,000 per month, negotiable" /></Form.Item></Col>
        <Col xs={12} md={6}><Form.Item name="salaryMin" label="Minimum (for filtering)"><Input type="number" /></Form.Item></Col>
        <Col xs={12} md={6}><Form.Item name="salaryCurrency" label="Salary currency"><Select showSearch allowClear options={CURRENCIES.map((c) => ({ value: c, label: c }))} /></Form.Item></Col>
        <Col xs={24} md={12}><Form.Item name="careerStage" label="Career stage"><Select allowClear options={STAGES} /></Form.Item></Col>
        <Col xs={24} md={12}><Form.Item name="workModes" label="Ways of working"><Select mode="multiple" options={[{ value: 'remote', label: 'Remote' }, { value: 'hybrid', label: 'Hybrid' }, { value: 'onsite', label: 'On-site' }]} /></Form.Item></Col>
        <Col xs={24} md={12}><Form.Item name="levels" label="Job levels"><Select mode="multiple" options={JOB_LEVELS} /></Form.Item></Col>
        <Col xs={24} md={12}><Form.Item name="currencies" label="Currencies you'd like to be paid in"><Select mode="tags" options={CURRENCIES.map((c) => ({ value: c, label: c }))} /></Form.Item></Col>
        <Col xs={24}><Form.Item name="countries" label="Countries you'd like to work in or for (empty = open to any)"><Select mode="multiple" options={countryOptions} optionFilterProp="label" /></Form.Item></Col>
        <Col xs={24} md={12}><Form.Item name="availability" label="Availability"><Input placeholder="e.g. Available to start immediately" /></Form.Item></Col>
        <Col xs={24} md={12}><Form.Item name="noticePeriod" label="Notice period"><Input /></Form.Item></Col>
        <Col xs={24} md={8}><Form.Item name="requiresSponsorship" label="Need visa sponsorship for roles abroad?"><Radio.Group options={triOpts} optionType="button" /></Form.Item></Col>
        <Col xs={24} md={8}><Form.Item name="willingToRelocate" label="Willing to relocate?"><Radio.Group options={triOpts} optionType="button" /></Form.Item></Col>
        <Col xs={24} md={8}><Form.Item name="howDidYouHear" label='Default "How did you hear about us?"'><Input /></Form.Item></Col>
        <Col xs={24}><Form.Item name="workAuthorization" label="Work authorization statement (exact wording)"><Input placeholder="e.g. Citizen of Kenya; authorized to work in Kenya" /></Form.Item></Col>
        <Col xs={24}><Form.Item name="targetRoles" label="Target roles"><Select mode="tags" /></Form.Item></Col>
        <Col xs={24}><Form.Item name="priorities" label="Job priorities (in order)"><Select mode="tags" /></Form.Item></Col>
        <Col xs={24} md={12}><Form.Item name="gender" label="Gender (optional – EEO questions are declined if empty)"><Input /></Form.Item></Col>
        <Col xs={24} md={12}><Form.Item name="pronouns" label="Pronouns (optional)"><Input /></Form.Item></Col>
      </Row>
      <Button type="primary" htmlType="submit">Save preferences</Button>
    </Form>
  );
}

export function CvUploadSection({ profile, setProfile, onResolved }) {
  const { message } = App.useApp();
  const { config } = useAuth();
  const [uploading, setUploading] = useState(false);
  const [decisions, setDecisions] = useState({});
  const pending = profile.pendingChanges || [];
  const upload = async (file) => {
    const maxMb = config?.uploadLimitMb || 10;
    if (file.size > maxMb * 1024 * 1024) { message.error(`This file is larger than ${maxMb} MB. Save a smaller PDF or DOCX (for example without images) and try again.`); return false; }
    setUploading(true);
    const form = new FormData();
    form.append('file', file);
    try {
      const d = await api('/profile/cv', { method: 'POST', form });
      setProfile({ ...profile, pendingChanges: d.pendingChanges, cvUploads: [d.upload, ...(profile.cvUploads || [])] });
      message.success(`${d.changes.length} difference(s) found – review them below`);
      if (d.aiError) message.warning(d.aiError);
    } catch (e) { message.error(e.message); } finally { setUploading(false); }
    return false;
  };
  const resolve = async () => {
    const list = Object.entries(decisions).map(([id, v]) => ({ id, accept: v === 'accept' }));
    try { const d = await api('/profile/changes/resolve', { method: 'POST', body: { decisions: list } }); setProfile(d.profile); setDecisions({}); message.success(`${d.applied} change(s) applied`); onResolved?.(d); } catch (e) { message.error(e.message); }
  };
  const fmt = (v) => (v == null || v === '' ? <Typography.Text type="secondary">—</Typography.Text> : typeof v === 'object' ? (Array.isArray(v) ? v.join('; ') : Object.values(v).filter((x) => typeof x === 'string' && x).join(' · ')) : String(v));
  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <Alert type="info" showIcon message="Nothing in your profile changes until you approve each difference. Where your CV and profile disagree, you choose which is correct." />
      <Upload.Dragger accept=".pdf,.docx,.txt" beforeUpload={upload} showUploadList={false} disabled={uploading}>
        <p className="ant-upload-drag-icon"><UploadOutlined /></p><p>{uploading ? 'Reading your CV…' : 'Upload your existing CV (PDF, DOCX or TXT)'}</p>
      </Upload.Dragger>
      {pending.length > 0 && (
        <Card size="small" title={`Review ${pending.length} difference(s)`} extra={<Space><Button size="small" onClick={() => setDecisions(Object.fromEntries(pending.map((c) => [c.id, c.type === 'new' ? 'accept' : 'reject'])))}>Accept all additions</Button><Button type="primary" size="small" disabled={!Object.keys(decisions).length} onClick={resolve}>Apply decisions</Button></Space>}>
          <Table size="small" rowKey="id" pagination={false} dataSource={pending} scroll={{ x: 700 }} columns={[
            { title: 'Item', dataIndex: 'label', render: (l, c) => <span>{l} <Tag color={c.type === 'conflict' ? 'volcano' : 'blue'}>{c.type === 'conflict' ? 'Conflict' : 'New'}</Tag></span> },
            { title: 'In your profile', dataIndex: 'current', render: fmt },
            { title: 'In your CV', dataIndex: 'incoming', render: fmt },
            { title: 'Which is correct?', width: 230, render: (_, c) => <Radio.Group size="small" value={decisions[c.id]} onChange={(e) => setDecisions({ ...decisions, [c.id]: e.target.value })} optionType="button" options={c.type === 'conflict' ? [{ value: 'reject', label: 'Keep profile' }, { value: 'accept', label: 'Use CV' }] : [{ value: 'accept', label: 'Add' }, { value: 'reject', label: 'Ignore' }]} /> },
          ]} />
        </Card>
      )}
      {(profile.cvUploads || []).length > 0 && (
        <Card size="small" title="Uploaded CVs">
          <List size="small" dataSource={profile.cvUploads} renderItem={(u) => <List.Item actions={[<a key="o" href={fileUrl(u.id)} target="_blank" rel="noreferrer">Open</a>]}>{u.filename} · {new Date(u.uploadedAt).toLocaleDateString()} · read by {u.method === 'ai' ? 'AI' : 'rules'}</List.Item>} />
        </Card>
      )}
    </Space>
  );
}

function AnswerLibrary() {
  const { message } = App.useApp();
  const [items, setItems] = useState([]);
  const [edit, setEdit] = useState(null);
  const load = () => api('/answers').then((d) => setItems(d.answers));
  useEffect(() => { load(); }, []);
  return (
    <>
      <Alert type="info" showIcon style={{ marginBottom: 16 }} message="Answers you approve are saved here and reused as a starting point for similar questions. They never change the facts in your profile." />
      <Button icon={<PlusOutlined />} onClick={() => setEdit({ question: '', answer: '' })} style={{ marginBottom: 12 }}>Add answer</Button>
      <List dataSource={items} locale={{ emptyText: <Empty description="Approve answers in an application package to build your library" /> }} renderItem={(a) => (
        <List.Item actions={[<Button key="e" type="text" icon={<EditOutlined />} onClick={() => setEdit(a)} />, <Popconfirm key="d" title="Delete?" onConfirm={async () => { await api(`/answers/${a._id}`, { method: 'DELETE' }); load(); }}><Button type="text" danger icon={<DeleteOutlined />} /></Popconfirm>]}>
          <List.Item.Meta title={a.question} description={<><div className="am-pre">{a.answer}</div>{a.company && <Tag style={{ marginTop: 6 }}>{a.company} · {a.role}</Tag>}</>} />
        </List.Item>
      )} />
      <Modal open={!!edit} title="Answer" onCancel={() => setEdit(null)} onOk={async () => { try { if (edit._id) await api(`/answers/${edit._id}`, { method: 'PUT', body: edit }); else await api('/answers', { method: 'POST', body: edit }); setEdit(null); load(); } catch (e) { message.error(e.message); } }}>
        <Input placeholder="Question" value={edit?.question} onChange={(e) => setEdit({ ...edit, question: e.target.value })} style={{ marginBottom: 8 }} />
        <Input.TextArea placeholder="Answer" value={edit?.answer} onChange={(e) => setEdit({ ...edit, answer: e.target.value })} autoSize={{ minRows: 4 }} />
      </Modal>
    </>
  );
}

/** All profile sections, editable. Used by My Career Profile and by the onboarding review step. */
export function ProfileEditor({ onSaved, hideAnswers = false, compact = false }) {
  const { message } = App.useApp();
  const [profile, setProfile] = useState(null);
  const [comp, setComp] = useState(null);
  const [tab, setTab] = useState('personal');
  const screens = Grid.useBreakpoint();
  useEffect(() => { api('/profile').then((d) => { setProfile(d.profile); setComp(d.completeness); }); }, []);
  if (!profile) return null;
  const save = async (patch) => {
    try { const d = await api('/profile', { method: 'PUT', body: patch }); setProfile(d.profile); setComp(d.completeness); message.success('Profile saved'); onSaved?.(d.profile); } catch (e) { message.error(e.message); throw e; }
  };
  const shots = (x) => (
    <Space wrap style={{ marginTop: 8 }}>
      {x.githubUrl && <a href={x.githubUrl} target="_blank" rel="noreferrer"><GithubOutlined /> Repository</a>}
      {x.liveUrl && <a href={x.liveUrl} target="_blank" rel="noreferrer"><LinkOutlined /> Live</a>}
      {(x.screenshots || []).map((s) => (
        <Space key={s.fileId} direction="vertical" size={0} align="center">
          <Image width={72} height={72} style={{ objectFit: 'cover', borderRadius: 8 }} src={fileUrl(s.fileId)} />
          <Button size="small" type="link" danger onClick={async () => { const d = await api(`/profile/projects/${x.id}/screenshots/${s.fileId}`, { method: 'DELETE' }); setProfile(d.profile); }}>remove</Button>
        </Space>
      ))}
      <Upload accept="image/*" multiple showUploadList={false} beforeUpload={(file) => { const f = new FormData(); shrinkImage(file).then((img) => { f.append('files', img); return api(`/profile/projects/${x.id}/screenshots`, { method: 'POST', form: f }); }).then((d) => setProfile(d.profile)).catch((e) => message.error(e.message)); return false; }}>
        <Button size="small" icon={<PictureOutlined />}>Add screenshot</Button>
      </Upload>
    </Space>
  );

  const items = [
    { key: 'personal', label: 'Personal', children: <PersonalForm profile={profile} save={save} hideSummary={compact} /> },
    { key: 'experience', label: 'Experience', children: <ListSection section="experience" profile={profile} save={save} /> },
    { key: 'education', label: 'Education', children: <ListSection section="education" profile={profile} save={save} /> },
    { key: 'skills', label: 'Skills', children: <SkillsEditor profile={profile} save={save} /> },
    { key: 'projects', label: 'Projects', children: <ListSection section="projects" profile={profile} save={save} extra={shots} /> },
    { key: 'certifications', label: 'Certifications', children: <ListSection section="certifications" profile={profile} save={save} /> },
    { key: 'languages', label: 'Languages', children: <ListSection section="languages" profile={profile} save={save} /> },
    { key: 'links', label: 'Portfolio links', children: <ListSection section="links" profile={profile} save={save} /> },
    { key: 'references', label: 'References', children: <><Alert type="info" showIcon style={{ marginBottom: 12 }} message="Only add references who have agreed to be contacted. ApplyMate never invents references." /><ListSection section="references" profile={profile} save={save} /></> },
    { key: 'preferences', label: 'Preferences', children: <PreferencesForm profile={profile} save={save} /> },
    { key: 'cv', label: <span>CV upload {profile.pendingChanges?.length > 0 && <Tag color="volcano">{profile.pendingChanges.length}</Tag>}</span>, children: <CvUploadSection profile={profile} setProfile={(p) => { setProfile(p); onSaved?.(p); }} /> },
    ...(hideAnswers ? [] : [{ key: 'answers', label: 'Answer library', children: <AnswerLibrary /> }]),
  ];
  return (
    <>
      {!compact && comp && comp.missing.length > 0 && (
        <Card size="small" style={{ marginBottom: 16 }}>
          <Space style={{ width: '100%' }} direction="vertical" size={4}>
            <span><strong>Profile {comp.percent}% complete.</strong> Add these so applications don't need manual input:</span>
            <Progress percent={comp.percent} showInfo={false} strokeColor="#4F7A5C" />
            <Space size={[4, 4]} wrap>{comp.missing.map((m) => <Tag key={m.key} style={{ cursor: 'pointer' }} onClick={() => setTab(m.tab)}>{m.label}</Tag>)}</Space>
          </Space>
        </Card>
      )}
      <Card><Tabs activeKey={tab} onChange={setTab} items={items} tabPosition={screens.lg && !compact ? 'left' : 'top'} className="am-profile-tabs" /></Card>
    </>
  );
}

export default function Profile() {
  return (
    <>
      <PageHeader title="My Career Profile" subtitle="The single source of truth for every CV, letter and answer ApplyMate writes for you. Changes apply to future analyses; documents you already generated stay as they are until you regenerate them." />
      <ProfileEditor />
    </>
  );
}
