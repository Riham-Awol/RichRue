import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Input, Select, Checkbox, Radio, Upload, Steps, Progress, Alert, Card, Space, Tag, Typography, App, Spin, Grid, Image, Result } from 'antd';
import { ArrowLeftOutlined, SendOutlined, PictureOutlined, CheckCircleOutlined, RobotOutlined, EditOutlined, LogoutOutlined } from '@ant-design/icons';
import { api, fileUrl, shrinkImage } from '../api/client.js';
import { useAuth } from '../auth.jsx';
import { Logo } from '../public/AuthShell.jsx';
import { CvUploadSection, ProfileEditor } from './Profile.jsx';

const isEmpty = (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);

/** Input control for one onboarding question. `value`/`setValue` hold the draft answer. */
function AnswerInput({ q, value, setValue, onSubmit, profile, setProfile }) {
  const { message } = App.useApp();
  const enter = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); onSubmit(); } };
  switch (q.type) {
    case 'text': case 'email': case 'phone': case 'url':
      return <Input size="large" autoFocus value={value ?? ''} onChange={(e) => setValue(e.target.value)} onKeyDown={enter} placeholder={q.placeholder || (q.type === 'url' ? 'https://…' : '')}
        type={q.type === 'email' ? 'email' : q.type === 'phone' ? 'tel' : q.type === 'url' ? 'url' : 'text'} inputMode={q.type === 'phone' ? 'tel' : undefined} autoComplete={q.type === 'email' ? 'email' : q.type === 'phone' ? 'tel' : 'off'} />;
    case 'month':
      return <Input size="large" type="month" value={value ?? ''} onChange={(e) => setValue(e.target.value)} onKeyDown={enter} style={{ maxWidth: 240 }} aria-label="Month and year" />;
    case 'longtext': case 'list':
      return <Input.TextArea autoFocus autoSize={{ minRows: 3, maxRows: 10 }} value={value ?? ''} onChange={(e) => setValue(e.target.value)} placeholder={q.placeholder || 'One per line'} />;
    case 'yesno':
      return (
        <Space wrap>
          <Button size="large" type={value === true ? 'primary' : 'default'} onClick={() => onSubmit(true)}>Yes</Button>
          <Button size="large" type={value === false ? 'primary' : 'default'} onClick={() => onSubmit(false)}>No</Button>
        </Space>
      );
    case 'choice':
      if (q.searchable) return <Select size="large" showSearch autoFocus style={{ width: '100%', maxWidth: 420 }} options={q.options} value={value || undefined} onChange={setValue} optionFilterProp="label" placeholder="Start typing…" />;
      return (
        <Space direction="vertical" style={{ width: '100%' }}>
          <Radio.Group value={value} onChange={(e) => setValue(e.target.value)} className="am-choice-list">
            {q.options.map((o) => <Radio.Button key={o.value} value={o.value}>{o.label}</Radio.Button>)}
          </Radio.Group>
          {q.allowOther && <Input placeholder="Or type your own answer" value={q.options.some((o) => o.value === value) ? '' : (value || '')} onChange={(e) => setValue(e.target.value)} onKeyDown={enter} style={{ maxWidth: 420 }} />}
        </Space>
      );
    case 'multi':
      return <Checkbox.Group className="am-multi" value={value || []} onChange={setValue} options={q.options} />;
    case 'tags': {
      const cur = value || [];
      const sugg = (q.suggestions || []).filter((s) => !cur.includes(s));
      return (
        <Space direction="vertical" style={{ width: '100%' }} size={10}>
          <Select mode="tags" size="large" style={{ width: '100%' }} value={cur} onChange={setValue} tokenSeparators={[',']} placeholder="Type and press Enter, or pick suggestions below" open={false} suffixIcon={null} />
          {sugg.length > 0 && (
            <div>
              <div className="am-stat-label" style={{ marginBottom: 6 }}>Suggestions – tap to add (only if true for you)</div>
              <Space size={[6, 6]} wrap>{sugg.map((s) => <Tag.CheckableTag key={s} checked={false} className="am-suggest" onChange={() => setValue([...cur, s])}>+ {s}</Tag.CheckableTag>)}</Space>
            </div>
          )}
        </Space>
      );
    }
    case 'ratings':
      if (!(q.items || []).length) return <Typography.Text type="secondary">No skills to rate yet – you can skip this.</Typography.Text>;
      return (
        <div className="am-ratings">
          {q.items.map((sk) => (
            <div key={sk} className="am-rating-row">
              <span>{sk}</span>
              <Radio.Group size="small" optionType="button" options={q.options.map((o) => ({ label: o.label, value: o.label }))} value={(value || {})[sk]} onChange={(e) => setValue({ ...(value || {}), [sk]: e.target.value })} />
            </div>
          ))}
        </div>
      );
    case 'images': {
      const proj = (profile?.projects || []).find((p) => p.id === q.projectId);
      return (
        <Space wrap>
          {(proj?.screenshots || []).map((s) => <Image key={s.fileId} width={72} height={72} style={{ objectFit: 'cover', borderRadius: 8 }} src={fileUrl(s.fileId)} />)}
          <Upload accept="image/*" multiple showUploadList={false} beforeUpload={(file) => {
            const f = new FormData();
            shrinkImage(file).then((img) => { f.append('files', img); return api(`/profile/projects/${q.projectId}/screenshots`, { method: 'POST', form: f }); }).then((d) => setProfile(d.profile)).catch((e) => message.error(e.message));
            return false;
          }}>
            <Button icon={<PictureOutlined />}>Add images</Button>
          </Upload>
        </Space>
      );
    }
    case 'cv':
      return profile ? <CvUploadSection profile={profile} setProfile={setProfile} /> : <Spin />;
    default:
      return null;
  }
}

function Bubble({ who, children }) {
  return (
    <div className={`am-bubble-row ${who === 'me' ? 'me' : ''}`}>
      {who !== 'me' && <div className="am-bot-avatar"><RobotOutlined /></div>}
      <div className={`am-bubble ${who === 'me' ? 'me' : ''}`}>{children}</div>
    </div>
  );
}

function Review({ state, refresh }) {
  const { message } = App.useApp();
  const { reload } = useAuth();
  const nav = useNavigate();
  const [summary, setSummary] = useState(null);
  const [note, setNote] = useState('');
  const [genLoading, setGenLoading] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [missing, setMissing] = useState(state.missing || []);
  useEffect(() => setMissing(state.missing || []), [state.missing]);

  const generate = async () => {
    setGenLoading(true);
    try { const d = await api('/onboarding/summary', { method: 'POST' }); setSummary(d.summary); setNote(d.note || (d.method === 'ai' ? 'Written by AI from your answers only – edit freely.' : 'Built from your answers – edit freely.')); } catch (e) { message.error(e.message); } finally { setGenLoading(false); }
  };
  useEffect(() => { generate(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const confirm = async () => {
    setSaving(true);
    try {
      await api('/onboarding/confirm', { method: 'POST', body: { summary, confirmed: true } });
      await reload();
      message.success('Your career profile is active');
      nav('/analyze', { replace: true, state: { welcome: true } });
    } catch (e) {
      message.error(e.message);
      if (e.data?.missing) setMissing(e.data.missing);
    } finally { setSaving(false); }
  };
  const required = missing.filter((m) => m.required);
  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <Card>
        <Typography.Title level={4} style={{ marginTop: 0 }}>Review your career profile</Typography.Title>
        <Typography.Paragraph type="secondary">This is what ApplyMate will use for every analysis, CV, cover letter and answer. Check each section, then edit, add or remove anything. Your profile becomes active only when you confirm it.</Typography.Paragraph>
        <div className="am-stat-label">Professional summary</div>
        {summary === null ? <Spin /> : <Input.TextArea value={summary} onChange={(e) => setSummary(e.target.value)} autoSize={{ minRows: 3, maxRows: 8 }} />}
        <Space style={{ marginTop: 8 }} wrap>
          <Button size="small" onClick={generate} loading={genLoading}>Regenerate summary</Button>
          {note && <Typography.Text type="secondary" style={{ fontSize: 12 }}>{note}</Typography.Text>}
        </Space>
      </Card>
      {missing.length > 0 && (
        <Alert type={required.length ? 'warning' : 'info'} showIcon
          message={required.length ? 'A few things are needed before you can confirm' : 'Optional details you can add now or later'}
          description={<ul style={{ margin: 0, paddingLeft: 18 }}>{missing.map((m) => <li key={m.key}>{m.label}{m.required ? ' (required)' : ''}</li>)}</ul>} />
      )}
      <ProfileEditor compact hideAnswers onSaved={() => refresh()} />
      <Card>
        <Checkbox checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)}>I have reviewed my profile and the information is correct.</Checkbox>
        <div style={{ marginTop: 12, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Button type="primary" size="large" icon={<CheckCircleOutlined />} disabled={!confirmed || required.length > 0 || summary === null} loading={saving} onClick={confirm}>Confirm and activate my profile</Button>
          <Button size="large" icon={<EditOutlined />} onClick={async () => { await api('/onboarding/resume', { method: 'POST' }); refresh(); }}>Back to the questions</Button>
        </div>
      </Card>
    </Space>
  );
}

export default function Onboarding() {
  const { message } = App.useApp();
  const { me, logout } = useAuth();
  const nav = useNavigate();
  const screens = Grid.useBreakpoint();
  const [state, setState] = useState(null);
  const [profile, setProfile] = useState(null);
  const [value, setValue] = useState(undefined);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const endRef = useRef(null);

  const apply = (d) => { setState(d.onboarding); setValue(d.onboarding?.question?.value); setError(''); };
  const refresh = async () => { const d = await api('/onboarding'); apply(d); const p = await api('/profile'); setProfile(p.profile); };
  useEffect(() => {
    api('/onboarding/start', { method: 'POST' }).then(apply).catch((e) => setError(e.message));
    api('/profile').then((d) => setProfile(d.profile));
  }, []);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [state?.question?.id, state?.status]);
  useEffect(() => { if (me?.profileStatus === 'active') nav('/', { replace: true }); }, [me, nav]);

  const q = state?.question;
  const send = async (override, skip = false) => {
    const v = override !== undefined ? override : value;
    if (!skip && q.type !== 'cv' && q.type !== 'images' && !q.optional && isEmpty(v)) { setError('Please answer, or go back.'); return; }
    setBusy(true); setError('');
    try {
      const body = { qid: q.id, value: q.type === 'cv' || q.type === 'images' ? 'done' : v, skip: skip || ((q.type !== 'cv' && q.type !== 'images') && q.optional && isEmpty(v)) };
      const d = await api('/onboarding/answer', { method: 'POST', body });
      apply(d);
      if (['cv', 'images', 'exp_tools'].includes(q.type) || q.type === 'tags') api('/profile').then((p) => setProfile(p.profile));
    } catch (e) {
      if (e.status === 409 && e.data?.onboarding) apply({ onboarding: e.data.onboarding });
      setError(e.message);
    } finally { setBusy(false); }
  };
  const back = async () => { setBusy(true); try { apply(await api('/onboarding/back', { method: 'POST' })); } catch (e) { message.error(e.message); } finally { setBusy(false); } };
  const toReview = async () => { setBusy(true); try { apply(await api('/onboarding/review', { method: 'POST' })); refresh(); } catch (e) { message.error(e.message); } finally { setBusy(false); } };

  if (!state) return <div style={{ display: 'grid', placeItems: 'center', height: '100vh' }}>{error ? <Result status="error" title={error} /> : <Spin size="large" />}</div>;
  const stepIdx = state.status === 'review' ? 7 : q?.step ?? 0;
  const pct = Math.round(((stepIdx + (state.status === 'review' ? 1 : 0.5)) / 8) * 100);

  return (
    <div className="am-onb">
      <header className="am-onb-head">
        <Logo to="/onboarding" />
        <Space>
          <Typography.Text type="secondary" style={{ display: screens.sm ? undefined : 'none' }}>Answers are saved as you go</Typography.Text>
          <Button icon={<LogoutOutlined />} onClick={logout}>{screens.sm ? 'Save & sign out' : ''}</Button>
        </Space>
      </header>
      <div className="am-onb-body">
        {screens.lg ? (
          <aside className="am-onb-steps"><Steps direction="vertical" size="small" current={stepIdx} items={state.steps.map((t) => ({ title: t }))} /></aside>
        ) : (
          <div style={{ marginBottom: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><strong>{state.steps[stepIdx]}</strong><span className="am-stat-label">Step {stepIdx + 1} of 8</span></div>
            <Progress percent={pct} showInfo={false} strokeColor="#4F7A5C" />
          </div>
        )}
        <main className="am-onb-main">
          {state.status === 'review' ? <Review state={state} refresh={refresh} /> : (
            <>
              <div className="am-chat">
                {stepIdx === 0 && (state.transcript || []).length === 0 && (
                  <Bubble>Hi{me?.user?.name ? ` ${me.user.name.split(' ')[0]}` : ''}! I'll ask a few questions to build your career profile – one at a time. It takes about 10 minutes, and you can skip anything optional. I only use what you tell me; I never invent experience or skills.</Bubble>
                )}
                {(state.transcript || []).slice(-8).map((t, i) => (
                  <div key={`${t.qid}-${i}`}>
                    <Bubble>{t.q}</Bubble>
                    <Bubble who="me">{t.a || '—'}</Bubble>
                  </div>
                ))}
                <Bubble>
                  <div style={{ fontWeight: 600 }}>{q.prompt}</div>
                  {q.help && <div className="am-stat-label" style={{ marginTop: 4 }}>{q.help}</div>}
                </Bubble>
                <div ref={endRef} />
              </div>
              <Card className="am-answer-card">
                <AnswerInput q={q} value={value} setValue={(v) => { setValue(v); setError(''); }} onSubmit={send} profile={profile} setProfile={setProfile} />
                {error && <Alert type="error" showIcon message={error} style={{ marginTop: 12 }} />}
                <div className="am-answer-actions">
                  <Button icon={<ArrowLeftOutlined />} onClick={back} disabled={!state.canGoBack || busy}>Back</Button>
                  <Space wrap>
                    {q.optional && q.type !== 'cv' && <Button onClick={() => send(undefined, true)} disabled={busy}>Skip</Button>}
                    {q.type !== 'yesno' && <Button type="primary" icon={<SendOutlined />} loading={busy} onClick={() => send()}>{q.type === 'cv' ? (profile?.cvUploads?.length ? 'Continue to review' : 'Skip and review') : 'Continue'}</Button>}
                  </Space>
                </div>
              </Card>
              <div style={{ textAlign: 'center', marginTop: 12 }}>
                <Button type="link" onClick={toReview} disabled={busy}>Skip the remaining questions and review my profile</Button>
              </div>
            </>
          )}
        </main>
      </div>
    </div>
  );
}
