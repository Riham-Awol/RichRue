import { Link } from 'react-router-dom';
import { Button, Row, Col, Card, Tag, Typography, Alert } from 'antd';
import {
  UserAddOutlined, MessageOutlined, CloudUploadOutlined, SafetyCertificateOutlined, LinkOutlined, PictureOutlined,
  FileTextOutlined, SendOutlined, CopyOutlined, LineChartOutlined, LockOutlined, AuditOutlined, CheckCircleOutlined,
  SearchOutlined, TeamOutlined, ExportOutlined,
} from '@ant-design/icons';
import { useAuth } from '../auth.jsx';
import { Logo } from './AuthShell.jsx';

const STEPS = [
  { icon: <UserAddOutlined />, title: 'Create a free account', text: 'Name, email, password, country and location. No CV needed.' },
  { icon: <MessageOutlined />, title: 'Answer a few career questions', text: 'A guided conversation, one question at a time: education, experience, skills, projects and what you are looking for.' },
  { icon: <CloudUploadOutlined />, title: 'Optionally upload your CV', text: 'New or conflicting details are shown to you. You decide what goes into your profile.' },
  { icon: <SafetyCertificateOutlined />, title: 'Review and confirm', text: 'Check every detail of your career profile. It only becomes active after you confirm it.' },
  { icon: <LinkOutlined />, title: 'Add a job', text: 'Paste a link, upload screenshots or paste the description.' },
  { icon: <FileTextOutlined />, title: 'Get your tailored application', text: 'Match score, CV, cover letter, answers and messages written only from your verified facts.' },
  { icon: <SendOutlined />, title: 'Apply your way', text: 'Copy-and-paste kit, or let the browser fill the form and submit only after you confirm.' },
  { icon: <LineChartOutlined />, title: 'Track everything', text: 'Statuses, reminders, interviews and preparation in one place.' },
];

const FEATURES = [
  { icon: <PictureOutlined />, title: 'Three ways to add a job', text: 'Job URL, screenshots (read by AI vision or offline OCR) or pasted text. The result is the same structured job.' },
  { icon: <CheckCircleOutlined />, title: 'Honest match analysis', text: 'Essential vs. preferred skills, experience, education and whether the job accepts applicants from your country.' },
  { icon: <FileTextOutlined />, title: 'Documents that never invent', text: 'Skills you don\'t have are shown as gaps, never added to your CV. Unknown answers are marked "needs your input".' },
  { icon: <TeamOutlined />, title: 'Any profession', text: 'Accounting, nursing, design, teaching, engineering, technology and more. Suggestions follow your field.' },
  { icon: <SearchOutlined />, title: 'Live job discovery', text: 'Listings from public job boards, ranked by your roles, skills and country. Expired or stale posts are hidden.' },
  { icon: <MessageOutlined />, title: 'Interview preparation', text: 'Likely questions for each job, with answer outlines built from your own experience.' },
];

const PRIVACY = [
  { icon: <LockOutlined />, text: 'Your profile, CVs and answers are private to your account. Other users can never see them.' },
  { icon: <AuditOutlined />, text: 'Support staff cannot open your data unless you grant time-limited access for a request. You see every access.' },
  { icon: <ExportOutlined />, text: 'Download all your data at any time, or delete your account and everything in it.' },
  { icon: <SafetyCertificateOutlined />, text: 'No application is submitted without your explicit confirmation. CAPTCHAs and logins are always left to you.' },
];

export default function Landing() {
  const { config } = useAuth();
  const plans = (config?.plans || []).filter((p) => p.available);
  const open = config?.registrationOpen !== false;
  return (
    <div className="am-landing">
      <header className="am-land-nav">
        <Logo />
        <div style={{ display: 'flex', gap: 8 }}>
          <Link to="/login"><Button type="text">Sign in</Button></Link>
          {open && <Link to="/signup"><Button type="primary">Create free account</Button></Link>}
        </div>
      </header>

      <section className="am-hero">
        {config?.announcement && <Alert type="info" showIcon message={config.announcement} style={{ maxWidth: 720, margin: '0 auto 24px' }} />}
        <Tag color="green" style={{ marginBottom: 16 }}>AI job application assistant</Tag>
        <h1>Apply for jobs with applications that are tailored and true.</h1>
        <p>ApplyMate AI learns your real background through a short conversation. Then it analyses each job you find and writes your CV, cover letter and answers from your own verified facts. It also helps you apply and keeps track of everything.</p>
        <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
          {open ? <Link to="/signup"><Button type="primary" size="large">Get started – it's free</Button></Link> : <Tag>Registration is currently closed</Tag>}
          <Link to="/login"><Button size="large">I already have an account</Button></Link>
        </div>
      </section>

      <section className="am-land-section">
        <Typography.Title level={2} style={{ textAlign: 'center' }}>How it works</Typography.Title>
        <Row gutter={[16, 16]}>
          {STEPS.map((s0, i) => ({ ...s0, text: s0.title === 'Apply your way' && config?.automation === false ? 'A copy-and-paste kit with every answer and document ready, plus a checklist. Nothing is submitted for you.' : s0.text })).map((s, i) => (
            <Col xs={24} sm={12} lg={6} key={s.title}>
              <Card style={{ height: '100%' }}>
                <div className="am-step-num">{i + 1}</div>
                <div style={{ fontSize: 22, color: '#4F7A5C', margin: '8px 0' }}>{s.icon}</div>
                <strong>{s.title}</strong>
                <p style={{ color: '#6B6F72', margin: '6px 0 0' }}>{s.text}</p>
              </Card>
            </Col>
          ))}
        </Row>
      </section>

      <section className="am-land-section">
        <Typography.Title level={2} style={{ textAlign: 'center' }}>What you get</Typography.Title>
        <Row gutter={[16, 16]}>
          {FEATURES.map((f) => (
            <Col xs={24} md={12} lg={8} key={f.title}>
              <div className="am-feature">
                <div className="am-feature-icon">{f.icon}</div>
                <div><strong>{f.title}</strong><p>{f.text}</p></div>
              </div>
            </Col>
          ))}
        </Row>
      </section>

      <section className="am-land-section am-land-privacy">
        <Typography.Title level={2} style={{ textAlign: 'center' }}>Your data stays yours</Typography.Title>
        <Row gutter={[16, 16]}>
          {PRIVACY.map((p) => (
            <Col xs={24} md={12} key={p.text}><div className="am-feature"><div className="am-feature-icon">{p.icon}</div><p style={{ margin: 0 }}>{p.text}</p></div></Col>
          ))}
        </Row>
      </section>

      {plans.length > 0 && (
        <section className="am-land-section">
          <Typography.Title level={2} style={{ textAlign: 'center' }}>Plans</Typography.Title>
          <Row gutter={[16, 16]} justify="center">
            {plans.map((p) => (
              <Col xs={24} md={8} key={p.id}>
                <Card title={p.name} extra={<strong>{p.priceMonthly ? `$${p.priceMonthly}/month` : 'Free'}</strong>} style={{ height: '100%' }}>
                  <p style={{ color: '#6B6F72' }}>{p.description}</p>
                  <ul className="am-plan-list">
                    {p.limits.analyses != null && <li>{p.limits.analyses} job analyses per month</li>}
                    {p.limits.packages != null && <li>{p.limits.packages} tailored CV + cover letter packages per month</li>}
                    {p.limits.interviewPreps != null && <li>{p.limits.interviewPreps} interview preparations per month</li>}
                    <li>Job tracking, copy-and-paste kits and document downloads</li>
                  </ul>
                </Card>
              </Col>
            ))}
          </Row>
        </section>
      )}

      <footer className="am-land-footer">
        <Logo />
        <span>Your career data is private to your account. You can export or delete it at any time.</span>
      </footer>
    </div>
  );
}
