import { useState } from 'react';
import { Card, Button, Input, Select, Checkbox, Alert, Space, Tag, Row, Col, Modal, App, List, Typography, Steps, Divider, Segmented, Image, Result } from 'antd';
import { RobotOutlined, CopyOutlined, LinkOutlined, CheckCircleOutlined, ReloadOutlined, StepForwardOutlined, SendOutlined, CloseOutlined } from '@ant-design/icons';
import { api, docDownload } from '../api/client.js';
import { CopyButton } from './common.jsx';
import { useAuth } from '../auth.jsx';

// ------------------------------------------------------------------ Mode 1: automatic application
function FieldInput({ f, value, onChange }) {
  if (f.type === 'file') {
    return <Select value={value || ''} onChange={onChange} style={{ width: '100%' }} options={[{ value: '', label: 'Leave empty' }, { value: 'cv_pdf', label: 'Tailored CV (PDF)' }, { value: 'cover_letter_pdf', label: 'Cover letter (PDF)' }]} />;
  }
  if (f.tag === 'group' && f.single) return <Checkbox checked={value === true} onChange={(e) => onChange(e.target.checked)}>{f.consent ? 'I have read this and I agree' : 'Checked'}</Checkbox>;
  if (f.tag === 'select' || f.tag === 'group') {
    return <Select allowClear value={value || undefined} onChange={(v) => onChange(v ?? '')} style={{ width: '100%' }} placeholder="Choose…" options={f.options.filter((o) => o.value !== '' || f.tag === 'group').map((o) => ({ value: o.label, label: o.label }))} />;
  }
  if (f.tag === 'textarea') return <Input.TextArea value={value} onChange={(e) => onChange(e.target.value)} autoSize={{ minRows: 2, maxRows: 10 }} maxLength={f.maxLength || undefined} />;
  return <Input value={value} onChange={(e) => onChange(e.target.value)} maxLength={f.maxLength || undefined} />;
}

function AutomationPanel({ application, job, onApplied }) {
  const { message } = App.useApp();
  const [url, setUrl] = useState(application?.applicationUrl || job.extracted.applicationUrl || job.sourceUrl || '');
  const [state, setState] = useState(null); // scan state
  const [values, setValues] = useState({});
  const [fillRes, setFillRes] = useState(null);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmed, setConfirmed] = useState(false);

  const applyScan = (d) => {
    setState(d);
    setValues(Object.fromEntries(d.fields.map((f) => [f.fid, f.proposed ?? ''])));
    setFillRes(null);
    setResult(null);
  };
  const run = async (kind, fn) => { setBusy(kind); setError(''); try { return await fn(); } catch (e) { setError(e.message); return null; } finally { setBusy(''); } };

  const start = () => run('start', async () => { setResult(null); applyScan(await api('/automation/start', { method: 'POST', body: { applicationId: application._id, url } })); });
  const fill = () => run('fill', async () => setFillRes(await api(`/automation/${state.sessionId}/fill`, { method: 'POST', body: { values } })));
  const next = () => run('next', async () => applyScan(await api(`/automation/${state.sessionId}/next`, { method: 'POST' })));
  const rescan = () => run('rescan', async () => applyScan(await api(`/automation/${state.sessionId}/rescan`, { method: 'POST' })));
  const cancel = async () => { if (state) await api(`/automation/${state.sessionId}`, { method: 'DELETE' }).catch(() => {}); setState(null); setFillRes(null); setResult(null); };
  const submit = () => run('submit', async () => {
    const r = await api(`/automation/${state.sessionId}/submit`, { method: 'POST', body: { confirm: true } });
    setResult(r); setConfirmOpen(false); setConfirmed(false);
    if (r.status === 'submitted') { message.success('Application submitted'); onApplied?.(); }
  });

  const step = result?.status === 'submitted' ? 3 : fillRes ? 2 : state ? 1 : 0;
  const needs = state?.fields.filter((f) => f.status === 'needs_input' && !values[f.fid]).length || 0;

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <Steps size="small" current={step} items={[{ title: 'Open page' }, { title: 'Review fields' }, { title: 'Preview' }, { title: 'Submitted' }]} />
      <Alert type="info" showIcon message="ApplyMate fills the form, shows you a preview, and submits only after you confirm. It never bypasses CAPTCHA, one-time codes or logins – you do those steps yourself. LinkedIn Easy Apply is not automated (LinkedIn prohibits it); use Copy & Paste mode there." />
      {error && <Alert type="error" showIcon message={error} closable onClose={() => setError('')} />}
      {!state && (
        <Space.Compact style={{ width: '100%' }}>
          <Input prefix={<LinkOutlined />} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Application form URL" />
          <Button type="primary" icon={<RobotOutlined />} loading={busy === 'start'} disabled={!url} onClick={start}>Open & scan form</Button>
        </Space.Compact>
      )}
      {busy === 'start' && <Alert type="info" message="Opening the application page in a browser and reading the form fields…" />}

      {state && !fillRes && !result && (
        <Card size="small" title={`${state.fields.length} fields found`} extra={<Space wrap><Button size="small" icon={<ReloadOutlined />} loading={busy === 'rescan'} onClick={rescan}>{state.blockers?.length ? 'I have completed this step' : 'Rescan'}</Button><Button size="small" icon={<CloseOutlined />} onClick={cancel}>Close browser</Button></Space>}>
          {state.blockerMessage && <Alert type="warning" showIcon style={{ marginBottom: 12 }} message="Your action is needed" description={state.blockerMessage} />}
          {state.warning && <Alert type="warning" showIcon style={{ marginBottom: 12 }} message={state.warning} />}
          {needs > 0 && <Alert type="info" showIcon style={{ marginBottom: 12 }} message={`${needs} field(s) need your input. Unknown details are never guessed.`} />}
          {state.fields.map((f) => (
            <div key={f.fid} className="am-field-row">
              <Row gutter={12} align="top">
                <Col xs={24} md={9}>
                  <div style={{ fontWeight: 500 }}>{f.label || f.name || 'Unlabelled field'}{f.required && <span style={{ color: '#A3452F' }}> *</span>}</div>
                  <Space size={4} wrap>
                    <Tag color={f.status === 'ready' ? 'green' : f.status === 'skipped' ? 'default' : 'volcano'} style={{ marginTop: 4 }}>{f.status === 'ready' ? (f.source || 'Filled') : f.status === 'skipped' ? 'Skipped' : 'Needs input'}</Tag>
                  </Space>
                  {f.note && <div style={{ color: '#6B6F72', fontSize: 12, marginTop: 4 }}>{f.note}</div>}
                </Col>
                <Col xs={24} md={15}><FieldInput f={f} value={values[f.fid]} onChange={(v) => setValues((x) => ({ ...x, [f.fid]: v }))} /></Col>
              </Row>
            </div>
          ))}
          <Space style={{ marginTop: 16 }} wrap>
            <Button type="primary" loading={busy === 'fill'} onClick={fill} disabled={!state.fields.length}>Fill the form & preview</Button>
            <Button icon={<StepForwardOutlined />} loading={busy === 'next'} onClick={next}>Go to next form page</Button>
          </Space>
          {state.screenshot && <><Divider>Current page</Divider><Image className="am-screenshot" src={state.screenshot} alt="Application page" /></>}
        </Card>
      )}

      {fillRes && !result && (
        <Card size="small" title="Final preview – check everything before submitting">
          {fillRes.blockerMessage && <Alert type="warning" showIcon style={{ marginBottom: 12 }} description={fillRes.blockerMessage} message="Your action is needed" />}
          {fillRes.results.some((r) => !r.ok) && <Alert type="error" showIcon style={{ marginBottom: 12 }} message="Some fields could not be filled" description={fillRes.results.filter((r) => !r.ok).map((r) => `${r.label}: ${r.error}`).join('; ')} />}
          {fillRes.missingRequired.length > 0 && <Alert type="warning" showIcon style={{ marginBottom: 12 }} message="Required fields are still empty" description={fillRes.missingRequired.join(', ')} />}
          <Row gutter={16}>
            <Col xs={24} lg={10}>
              <List size="small" dataSource={fillRes.preview} renderItem={(p) => <List.Item style={{ paddingInline: 0 }}><div><div className="am-stat-label">{p.label}</div><div className="am-pre">{String(p.value || '—')}</div></div></List.Item>} />
            </Col>
            <Col xs={24} lg={14}>{fillRes.screenshot && <Image className="am-screenshot" style={{ maxHeight: 900 }} src={fillRes.screenshot} alt="Filled form preview" />}</Col>
          </Row>
          <Space style={{ marginTop: 16 }} wrap>
            <Button onClick={() => setFillRes(null)}>Back to edit</Button>
            <Button icon={<StepForwardOutlined />} loading={busy === 'next'} onClick={next}>Multi-page form? Go to next page</Button>
            <Button type="primary" icon={<SendOutlined />} onClick={() => { setConfirmed(false); setConfirmOpen(true); }}>Submit application…</Button>
          </Space>
        </Card>
      )}

      {result && (
        result.status === 'submitted' ? (
          <Result status="success" title="Application submitted" subTitle={result.confirmationText || 'A confirmation message was detected on the page.'} extra={result.screenshot && <Image width={320} src={result.screenshot} />} />
        ) : (
          <Card size="small" title="Submission result">
            <Alert type="warning" showIcon message={{ needs_user_action: 'Your action is needed to finish submitting', validation_error: 'The form reported errors', unconfirmed: 'Could not confirm the submission' }[result.status]}
              description={result.blockerMessage || (result.errors?.length ? result.errors.join('; ') : 'No confirmation message was detected. Check the page; if it was submitted, mark the application as Applied.')} />
            {result.screenshot && <Image className="am-screenshot" style={{ marginTop: 12 }} src={result.screenshot} />}
            <Space style={{ marginTop: 12 }} wrap>
              <Button onClick={rescan} loading={busy === 'rescan'}>Back to form</Button>
              <Button onClick={async () => { await api(`/applications/${application._id}`, { method: 'PUT', body: { status: 'Applied' } }); message.success('Marked as applied'); onApplied?.(); }}>It was submitted – mark as Applied</Button>
            </Space>
          </Card>
        )
      )}

      <Modal open={confirmOpen} title="Submit this application?" onCancel={() => setConfirmOpen(false)} okText="Yes, submit now" okButtonProps={{ disabled: !confirmed, loading: busy === 'submit', icon: <SendOutlined /> }} onOk={submit}>
        <p>ApplyMate will click the form's submit button for <strong>{job.extracted.title}</strong> at <strong>{job.extracted.company}</strong>. This cannot be undone.</p>
        {fillRes?.missingRequired?.length > 0 && <Alert type="warning" showIcon style={{ marginBottom: 12 }} message="Required fields are still empty" description={`${fillRes.missingRequired.join(', ')} – the site will probably reject the submission. Go back and fill them first.`} />}
        <Checkbox checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)}>I have reviewed every field, the attached CV and cover letter, and I want to submit.</Checkbox>
      </Modal>
    </Space>
  );
}

// ------------------------------------------------------------------ Mode 2: copy-and-paste kit
const CHECKLIST = [['cv', 'CV uploaded'], ['coverLetter', 'Cover letter uploaded'], ['personal', 'Personal information completed'], ['questions', 'Application questions answered'], ['reviewed', 'Final application reviewed'], ['submitted', 'Application submitted']];

function CopyPasteKit({ profile, pkg, cvDoc, clDoc, application, job, onApplied }) {
  const { message } = App.useApp();
  const [checklist, setChecklist] = useState(application?.checklist || {});
  const p = profile.personal;
  const personal = [['Full name', p.fullName], ['First name', p.fullName.split(' ')[0]], ['Last name', p.fullName.split(' ').slice(1).join(' ')], ['Email', p.email], ['Phone', p.phone], ['Location', p.location], ['LinkedIn', p.linkedin], ['Portfolio', p.portfolio], ['GitHub', p.github]];
  const all = [
    'PERSONAL INFORMATION', ...personal.map(([k, v]) => `${k}: ${v || ''}`), '',
    'APPLICATION ANSWERS', ...pkg.answers.flatMap((a) => [a.question, a.answer, '']),
    'COVER LETTER', clDoc?.content || '',
  ].join('\n');

  const toggle = async (k, v) => {
    const next = { ...checklist, [k]: v };
    setChecklist(next);
    const body = { checklist: next };
    if (k === 'submitted' && v) body.status = 'Applied';
    try {
      await api(`/applications/${application._id}`, { method: 'PUT', body });
      if (k === 'submitted' && v) { message.success('Marked as Applied'); onApplied?.(); }
    } catch (e) { message.error(e.message); }
  };
  const applyLink = application?.applicationUrl || job.extracted.applicationUrl || job.sourceUrl;

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <Space wrap>
        <CopyButton size="middle" type="primary" label="Copy everything" text={all} />
        {applyLink && <Button icon={<LinkOutlined />} href={applyLink} target="_blank" rel="noreferrer">Open application page</Button>}
        {job.extracted.applicationEmail && <CopyButton size="middle" label={`Copy email: ${job.extracted.applicationEmail}`} text={job.extracted.applicationEmail} />}
      </Space>
      {job.extracted.applicationInstructions && <Alert type="info" showIcon message="Application instructions from the posting" description={job.extracted.applicationInstructions} />}
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={12}>
          <Card size="small" title="Personal information">
            <div className="am-kv">
              {personal.map(([k, v]) => [
                <span key={`${k}k`} className="k">{k}</span>,
                <span key={`${k}v`} style={{ wordBreak: 'break-all' }}>{v || <Typography.Text type="warning">Not set – add in My Career Profile</Typography.Text>}</span>,
                <CopyButton key={`${k}c`} text={v} />,
              ])}
            </div>
          </Card>
        </Col>
        <Col xs={24} lg={12}>
          <Card size="small" title="Documents">
            <Space direction="vertical" style={{ width: '100%' }}>
              <div><strong>CV</strong> <Tag>v{cvDoc?.version}</Tag><br /><Space wrap style={{ marginTop: 6 }}><Button href={docDownload(cvDoc?._id, 'pdf')}>Download PDF</Button><Button href={docDownload(cvDoc?._id, 'docx')}>Download DOCX</Button></Space></div>
              <div><strong>Cover letter</strong> <Tag>v{clDoc?.version}</Tag><br /><Space wrap style={{ marginTop: 6 }}><Button href={docDownload(clDoc?._id, 'pdf')}>Download PDF</Button><Button href={docDownload(clDoc?._id, 'docx')}>Download DOCX</Button><CopyButton size="middle" label="Copy text" text={clDoc?.content} /></Space></div>
            </Space>
          </Card>
          <Card size="small" title="Application checklist" style={{ marginTop: 16 }}>
            {CHECKLIST.map(([k, l]) => <div key={k}><Checkbox checked={!!checklist[k]} onChange={(e) => toggle(k, e.target.checked)}>{l}</Checkbox></div>)}
          </Card>
        </Col>
      </Row>
      <Card size="small" title="Application answers" extra={<CopyButton label="Copy all" text={pkg.answers.map((a) => `${a.question}\n${a.answer}`).join('\n\n')} />}>
        {pkg.answers.map((a) => (
          <div key={a.id} className="am-field-row">
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <strong>{a.question}</strong>
              <Space>{a.status === 'needs_input' && !a.approved && <Tag color="volcano">Needs your input</Tag>}<CopyButton text={a.answer} /></Space>
            </div>
            <div className="am-pre" style={{ marginTop: 4, color: a.answer ? undefined : '#9A6B12' }}>{a.answer || a.inputPrompt}</div>
          </div>
        ))}
      </Card>
    </Space>
  );
}

export default function ApplyPanel(props) {
  const [mode, setMode] = useState('kit');
  const { config } = useAuth();
  const autoAvailable = config?.automation !== false;
  if (!props.application) return <Alert type="info" message="Generate the application package first." />;
  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      {props.application.status === 'Applied' && <Alert type="success" showIcon icon={<CheckCircleOutlined />} message={`Applied${props.application.dateApplied ? ` on ${new Date(props.application.dateApplied).toLocaleDateString()}` : ''}${props.application.submission?.mode === 'automatic' ? ' via the browser agent' : ''}.`} />}
      {autoAvailable && <Segmented block value={mode} onChange={setMode} options={[{ value: 'kit', label: <span><CopyOutlined /> Copy & paste kit</span> }, { value: 'auto', label: <span><RobotOutlined /> Automatic application</span> }]} />}
      {autoAvailable && mode === 'auto' ? <AutomationPanel {...props} /> : <CopyPasteKit {...props} />}
    </Space>
  );
}
