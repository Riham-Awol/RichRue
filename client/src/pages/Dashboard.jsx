import { useEffect, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Row, Col, Card, Button, Tag, List, Progress, Empty, Skeleton, Alert, Space, Typography } from 'antd';
import { FileSearchOutlined, PictureOutlined, LinkOutlined, BellOutlined, ArrowRightOutlined, EnvironmentOutlined, CalendarOutlined, FileTextOutlined, MailOutlined, BookOutlined } from '@ant-design/icons';
import { api } from '../api/client.js';
import { PageHeader, StatusTag, ScorePill, EligibilityTag, timeAgo } from '../components/common.jsx';
import { StatusBarChart, WeeklyChart } from '../components/charts.jsx';

function Stat({ label, value, hint }) {
  return (
    <Card size="small" styles={{ body: { padding: 16 } }}>
      <div className="am-stat-label">{label}</div>
      <div className="am-stat-value">{value}</div>
      {hint && <div className="am-stat-label" style={{ fontSize: 12 }}>{hint}</div>}
    </Card>
  );
}

const fmtWhen = (d) => new Date(d).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export default function Dashboard() {
  const nav = useNavigate();
  const [dash, setDash] = useState(null);
  const [profile, setProfile] = useState(null);
  const [stats, setStats] = useState(null);
  const [apps, setApps] = useState([]);
  const [reminders, setReminders] = useState([]);
  const [jobs, setJobs] = useState({ loading: true, items: [], error: '' });

  useEffect(() => {
    api('/dashboard').then(setDash);
    api('/profile').then((d) => setProfile(d.profile));
    api('/applications/stats').then(setStats);
    api('/applications').then((d) => setApps(d.applications.filter((a) => a.status !== 'Saved').slice(0, 6)));
    api('/applications/reminders').then((d) => setReminders(d.reminders.slice(0, 5)));
    api('/discover/recommended')
      .then((d) => setJobs({ loading: false, items: d.jobs.slice(0, 6), country: d.country, error: d.jobs.length ? '' : (d.errors.length ? `Job sources unavailable: ${d.errors.map((e) => e.source).join(', ')}` : '') }))
      .catch((e) => setJobs({ loading: false, items: [], error: e.message }));
  }, []);

  const current = profile?.experience?.find((e) => e.current);
  const edu = profile?.education?.[0];
  const topSkills = profile ? Object.values(profile.skills || {}).flat().slice(0, 12) : [];
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const first = (dash?.name || '').split(' ')[0];
  const comp = dash?.completeness;

  return (
    <>
      <PageHeader
        title={`${greet}${first ? `, ${first}` : ''}`}
        subtitle="Find the right roles, tailor every application, and keep track of where you stand."
        extra={[
          <Button key="a" type="primary" icon={<FileSearchOutlined />} onClick={() => nav('/analyze?tab=text')}>Quick Analyze Job</Button>,
          <Button key="s" icon={<PictureOutlined />} onClick={() => nav('/analyze?tab=screenshot')}>Upload Screenshot</Button>,
          <Button key="l" icon={<LinkOutlined />} onClick={() => nav('/analyze?tab=url')}>Paste Job Link</Button>,
        ]}
      />

      <Row gutter={[16, 16]}>
        <Col xs={12} md={8} xl={4}><Stat label="Total applications" value={stats?.total ?? '–'} /></Col>
        <Col xs={12} md={8} xl={4}><Stat label="Submitted" value={stats?.submitted ?? '–'} /></Col>
        <Col xs={12} md={8} xl={4}><Stat label="Interviews" value={stats?.interviews ?? '–'} /></Col>
        <Col xs={12} md={8} xl={4}><Stat label="Offers" value={stats?.offers ?? '–'} /></Col>
        <Col xs={12} md={8} xl={4}><Stat label="Rejections" value={stats?.rejections ?? '–'} /></Col>
        <Col xs={12} md={8} xl={4}><Stat label="Success rate" value={stats ? `${stats.successRate}%` : '–'} hint="Assessment, interview or offer ÷ submitted" /></Col>
      </Row>

      <Row gutter={[16, 16]} style={{ marginTop: 16 }}>
        <Col xs={24} lg={9}>
          <Card title="Career profile" extra={<Link to="/profile">Edit</Link>} style={{ height: '100%' }}>
            {!profile || !dash ? <Skeleton active /> : (
              <>
                <Typography.Title level={4} style={{ margin: 0 }}>{profile.personal.fullName}</Typography.Title>
                <div style={{ color: '#6B6F72', margin: '4px 0 12px' }}>
                  {current ? `${current.title} · ${current.company}` : edu ? `${edu.field}${edu.status === 'current' ? ' student' : ' graduate'}${edu.institution ? ` · ${edu.institution}` : ''}` : (profile.preferences?.targetRoles?.[0] || '')}
                  {profile.personal.location && <><br /><EnvironmentOutlined /> {profile.personal.location}</>}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 16 }}>{topSkills.map((s) => <Tag key={s} style={{ margin: 0 }}>{s}</Tag>)}</div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span className="am-stat-label">Profile completeness</span><strong>{comp?.percent}%</strong></div>
                <Progress percent={comp?.percent} showInfo={false} strokeColor="#4F7A5C" />
                {comp?.missing?.length > 0 && (
                  <div style={{ fontSize: 13, color: '#6B6F72' }}>
                    Missing: {comp.missing.slice(0, 4).map((m) => m.label).join(', ')}{comp.missing.length > 4 ? ` +${comp.missing.length - 4} more` : ''}.
                    <Link to="/profile"> Complete profile →</Link>
                  </div>
                )}
              </>
            )}
          </Card>
        </Col>
        <Col xs={24} md={12} lg={8}>
          <Card title="Pipeline by status" style={{ height: '100%' }}>
            {stats ? (stats.total ? <StatusBarChart data={stats.byStatus} /> : <Empty description="No applications yet" />) : <Skeleton active />}
          </Card>
        </Col>
        <Col xs={24} md={12} lg={7}>
          <Card title="Applications submitted per week" style={{ height: '100%' }}>
            {stats ? <WeeklyChart data={stats.weekly} /> : <Skeleton active />}
          </Card>
        </Col>
      </Row>

      <Row gutter={[16, 16]} style={{ marginTop: 16 }}>
        <Col xs={24} lg={14}>
          <Card title="Recommended for you" extra={<Link to="/jobs/find">Find more <ArrowRightOutlined /></Link>}>
            {jobs.loading ? <Skeleton active /> : jobs.items.length ? (
              <List dataSource={jobs.items} renderItem={(j) => (
                <List.Item actions={[<a key="o" href={j.url} target="_blank" rel="noreferrer">View posting</a>]}>
                  <List.Item.Meta title={<span>{j.title} <span style={{ color: '#6B6F72', fontWeight: 400 }}>· {j.company}</span></span>}
                    description={<Space size={4} wrap>
                      <EligibilityTag value={j.eligibility} country={j.eligibilityCountry} />
                      {j.salary && <Tag>{j.salary}</Tag>}<span>{j.location}</span><span>· posted {timeAgo(j.postedAt)}</span>
                    </Space>} />
                </List.Item>
              )} />
            ) : <Alert type="info" showIcon message="No matching live listings right now" description={jobs.error || 'Add more target roles or skills to your profile, or search in Find Jobs.'} />}
          </Card>
          <Row gutter={[16, 16]} style={{ marginTop: 16 }}>
            <Col xs={24} md={12}>
              <Card size="small" title={<span><FileTextOutlined /> Recent CVs</span>} extra={<Link to="/cv">All</Link>} style={{ height: '100%' }}>
                {dash?.recentCvs?.length ? <List size="small" dataSource={dash.recentCvs} renderItem={(d) => <List.Item onClick={() => (d.jobId ? nav(`/jobs/${d.jobId}`) : nav('/cv'))} style={{ cursor: 'pointer' }}>{d.name} <Tag style={{ marginLeft: 6 }}>v{d.version || 1}</Tag></List.Item>} /> : <span style={{ color: '#6B6F72' }}>No CVs yet.</span>}
              </Card>
            </Col>
            <Col xs={24} md={12}>
              <Card size="small" title={<span><MailOutlined /> Recent cover letters</span>} extra={<Link to="/cover-letters">All</Link>} style={{ height: '100%' }}>
                {dash?.recentCoverLetters?.length ? <List size="small" dataSource={dash.recentCoverLetters} renderItem={(d) => <List.Item onClick={() => (d.jobId ? nav(`/jobs/${d.jobId}`) : nav('/cover-letters'))} style={{ cursor: 'pointer' }}>{d.name} <Tag style={{ marginLeft: 6 }}>v{d.version || 1}</Tag></List.Item>} /> : <span style={{ color: '#6B6F72' }}>No cover letters yet.</span>}
              </Card>
            </Col>
          </Row>
        </Col>
        <Col xs={24} lg={10}>
          <Card title={<span><CalendarOutlined /> Upcoming interviews</span>}>
            {dash?.upcomingInterviews?.length ? (
              <List size="small" dataSource={dash.upcomingInterviews} renderItem={(i) => (
                <List.Item actions={i.jobId ? [<Button key="p" size="small" onClick={() => nav(`/jobs/${i.jobId}`, { state: { tab: 'interview' } })}>{i.hasPrep ? 'Review prep' : 'Prepare'}</Button>] : []}>
                  <List.Item.Meta title={`${i.position} · ${i.company}`} description={fmtWhen(i.interviewAt)} />
                </List.Item>
              )} />
            ) : <span style={{ color: '#6B6F72' }}>No interviews scheduled. Add the date in My Applications or the job's Interview prep tab.</span>}
          </Card>
          <Card title="Recent applications" extra={<Link to="/applications">View all</Link>} style={{ marginTop: 16 }}>
            {apps.length ? (
              <List dataSource={apps} renderItem={(a) => (
                <List.Item onClick={() => (a.jobId ? nav(`/jobs/${a.jobId}`) : nav('/applications'))} style={{ cursor: 'pointer' }} extra={<StatusTag status={a.status} />}>
                  <List.Item.Meta title={a.position} description={<span>{a.company} · match <ScorePill score={a.matchScore} /></span>} />
                </List.Item>
              )} />
            ) : <Empty description="Analyze a job to start your first application" />}
          </Card>
          <Card title={<span><BookOutlined /> Saved jobs</span>} style={{ marginTop: 16 }}>
            {dash?.savedJobs?.length ? (
              <List size="small" dataSource={dash.savedJobs} renderItem={(s) => (
                <List.Item actions={s.jobUrl ? [<a key="o" href={s.jobUrl} target="_blank" rel="noreferrer">Posting</a>] : []}>{s.position} · <span style={{ color: '#6B6F72' }}>{s.company}</span></List.Item>
              )} />
            ) : <span style={{ color: '#6B6F72' }}>Save listings from Find Jobs to come back to them.</span>}
          </Card>
          <Card title={<span><BellOutlined /> Follow-up reminders</span>} style={{ marginTop: 16 }}>
            {reminders.length ? (
              <List size="small" dataSource={reminders} renderItem={(r) => (
                <List.Item>
                  <span><strong style={{ color: new Date(r.date) < new Date() ? '#A3452F' : undefined }}>{new Date(r.date).toLocaleDateString()}</strong> · {r.text} <span style={{ color: '#6B6F72' }}>({r.company})</span></span>
                </List.Item>
              )} />
            ) : <span style={{ color: '#6B6F72' }}>No upcoming reminders.</span>}
          </Card>
          {dash && (
            <Card size="small" title={`${dash.plan.name} plan – this month`} extra={<Link to="/account">Details</Link>} style={{ marginTop: 16 }}>
              {['analyses', 'packages', 'interviewPreps'].map((k) => (
                <div key={k} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, margin: '4px 0' }}>
                  <span>{dash.metrics[k]}</span><span style={{ fontVariantNumeric: 'tabular-nums' }}>{dash.usage[k] || 0}{dash.plan.limits?.[k] == null ? '' : ` / ${dash.plan.limits[k]}`}</span>
                </div>
              ))}
            </Card>
          )}
        </Col>
      </Row>
    </>
  );
}
