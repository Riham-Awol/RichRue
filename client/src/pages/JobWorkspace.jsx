import { useCallback, useEffect, useState } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { Card, Tabs, Button, Spin, Alert, Result, App, Space, Tag, Popconfirm, Steps } from 'antd';
import { ThunderboltOutlined, DeleteOutlined, LinkOutlined } from '@ant-design/icons';
import { api } from '../api/client.js';
import { PageHeader, StatusTag, RecTag, EligibilityTag } from '../components/common.jsx';
import InterviewPrep from '../components/InterviewPrep.jsx';
import JobReviewForm from '../components/JobReviewForm.jsx';
import AnalysisView from '../components/AnalysisView.jsx';
import { CvEditor, LetterEditor } from '../components/DocEditors.jsx';
import AnswersPanel from '../components/AnswersPanel.jsx';
import MessagesPanel from '../components/MessagesPanel.jsx';
import ApplyPanel from '../components/ApplyPanel.jsx';

export default function JobWorkspace() {
  const { id } = useParams();
  const nav = useNavigate();
  const { message } = App.useApp();
  const [data, setData] = useState(null); // { job, package, application }
  const [docs, setDocs] = useState({ cv: null, cl: null });
  const [profile, setProfile] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const location = useLocation();
  const [tab, setTab] = useState(location.state?.tab || null);

  const load = useCallback(async () => {
    try {
      const d = await api(`/jobs/${id}`);
      setData(d);
      if (d.package) {
        const p = await api(`/packages/${d.package._id}`);
        setDocs({ cv: p.cvDoc, cl: p.clDoc });
      }
      setTab((t) => t || (d.package ? 'package' : d.job.analysis ? 'analysis' : 'review'));
    } catch (e) { setError(e.message); }
  }, [id]);
  useEffect(() => { load(); api('/profile').then((d) => setProfile(d.profile)); }, [load]);

  if (error) return <Result status="404" title="Job not found" subTitle={error} extra={<Button onClick={() => nav('/analyze')}>Analyze a job</Button>} />;
  if (!data) return <div style={{ padding: 80, textAlign: 'center' }}><Spin size="large" /></div>;
  const { job, package: pkg, application } = data;
  const ex = job.extracted;

  const saveAndAnalyze = async (extracted) => {
    setBusy('analyze');
    try {
      await api(`/jobs/${id}`, { method: 'PUT', body: { extracted } });
      await api(`/jobs/${id}/analyze`, { method: 'POST' });
      await load();
      setTab('analysis');
    } catch (e) { message.error(e.message); } finally { setBusy(''); }
  };
  const generate = async () => {
    setBusy('package');
    try {
      const d = await api(`/jobs/${id}/package`, { method: 'POST' });
      if (d.warnings?.length) message.warning(`Some parts used templates: ${d.warnings.join(' · ')}`);
      await load();
      setTab('package');
    } catch (e) { message.error(e.message); } finally { setBusy(''); }
  };
  const regen = async (part) => {
    setBusy(part);
    try {
      const d = await api(`/packages/${pkg._id}/regenerate`, { method: 'POST', body: { part } });
      if (d.warning) message.warning(d.warning);
      setDocs({ cv: d.cvDoc, cl: d.clDoc });
      message.success('New version created');
      load();
    } catch (e) { message.error(e.message); } finally { setBusy(''); }
  };
  const setPkg = (p) => setData((d) => ({ ...d, package: p }));
  const step = application?.status === 'Applied' ? 4 : pkg ? 3 : job.analysis ? 2 : 1;

  const tabs = [
    { key: 'review', label: '1 · Job details', children: <JobReviewForm job={job} onSave={saveAndAnalyze} saving={busy === 'analyze'} /> },
    {
      key: 'analysis', label: '2 · Match analysis', disabled: !job.analysis,
      children: job.analysis && (
        <>
          <AnalysisView analysis={job.analysis} job={ex} />
          <Card style={{ marginTop: 16, background: '#F4F8F4', borderColor: '#D6E4D8' }}>
            <Space style={{ width: '100%', justifyContent: 'space-between' }} wrap>
              <span>{pkg ? 'Re-generate the CV, cover letter and answers with the latest profile and job details. Approved answers are kept.' : 'Ready to apply? Generate a tailored CV, cover letter, answers and outreach messages.'}</span>
              <Button type="primary" size="large" icon={<ThunderboltOutlined />} loading={busy === 'package'} onClick={generate}>{pkg ? 'Regenerate package' : 'Generate application package'}</Button>
            </Space>
          </Card>
        </>
      ),
    },
    {
      key: 'package', label: '3 · Application package', disabled: !pkg,
      children: pkg && (
        <>
          {pkg.warnings?.length > 0 && <Alert type="warning" showIcon style={{ marginBottom: 12 }} message="AI generation was partly unavailable; template versions were used" description={pkg.warnings.join(' · ')} />}
          <Tabs type="card" items={[
            { key: 'cv', label: 'Tailored CV', children: docs.cv && <CvEditor doc={docs.cv} onSaved={(d) => setDocs((x) => ({ ...x, cv: d }))} onRegenerate={() => regen('cv')} regenerating={busy === 'cv'} /> },
            { key: 'cl', label: 'Cover letter', children: docs.cl && <LetterEditor doc={docs.cl} onSaved={(d) => setDocs((x) => ({ ...x, cl: d }))} onRegenerate={() => regen('coverLetter')} regenerating={busy === 'coverLetter'} /> },
            { key: 'qa', label: `Questions (${pkg.answers.length})`, children: <AnswersPanel pkg={pkg} onChange={setPkg} /> },
            { key: 'msg', label: 'Messages', children: <MessagesPanel pkg={pkg} onChange={setPkg} /> },
          ]} />
        </>
      ),
    },
    {
      key: 'apply', label: '4 · Apply', disabled: !pkg,
      children: pkg && profile && <ApplyPanel profile={profile} pkg={pkg} cvDoc={docs.cv} clDoc={docs.cl} application={application} job={job} onApplied={load} />,
    },
    { key: 'interview', label: 'Interview prep', disabled: !job.analysis, children: job.analysis && tab === 'interview' && <InterviewPrep jobId={id} application={application} onChanged={load} /> },
  ];

  return (
    <>
      <PageHeader
        title={ex.title || 'Untitled role'}
        subtitle={<Space size={6} wrap>
          <span>{ex.company || 'Unknown company'}</span>{ex.location && <span>· {ex.location}</span>}
          {ex.salary?.text && <Tag>{ex.salary.text}</Tag>}
          <EligibilityTag value={ex.acceptsCountry} country={ex.eligibilityCountry} />
          {job.analysis && <><Tag color="green">{job.analysis.score}% match</Tag><RecTag rec={job.analysis.recommendation} /></>}
          {application && <StatusTag status={application.status} />}
        </Space>}
        extra={[
          (job.sourceUrl || ex.applicationUrl) && <Button key="o" icon={<LinkOutlined />} href={job.sourceUrl || ex.applicationUrl} target="_blank" rel="noreferrer">Original posting</Button>,
          <Popconfirm key="d" title="Delete this job analysis?" description="The application record (if any) is kept." onConfirm={async () => { await api(`/jobs/${id}`, { method: 'DELETE' }); nav('/analyze'); }}><Button icon={<DeleteOutlined />} danger>Delete</Button></Popconfirm>,
        ].filter(Boolean)}
      />
      <Card style={{ marginBottom: 16 }} styles={{ body: { padding: '16px 20px' } }}>
        <Steps size="small" current={step - 1} items={[{ title: 'Review details' }, { title: 'Analyze match' }, { title: 'Tailor package' }, { title: 'Apply' }]} />
      </Card>
      <Card><Tabs activeKey={tab} onChange={setTab} items={tabs} /></Card>
    </>
  );
}
