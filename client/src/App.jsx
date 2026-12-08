import { useState } from 'react';
import { Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom';
import { Layout, Menu, Button, Drawer, Grid, Spin, Dropdown, Avatar, Alert, App as AntApp } from 'antd';
import {
  DashboardOutlined, SearchOutlined, FileSearchOutlined, UnorderedListOutlined, FileTextOutlined, MailOutlined, UserOutlined,
  SettingOutlined, MenuOutlined, LogoutOutlined, CustomerServiceOutlined, IdcardOutlined, ControlOutlined,
} from '@ant-design/icons';
import { api } from './api/client.js';
import { useAuth } from './auth.jsx';
import { Logo } from './public/AuthShell.jsx';
import Landing from './public/Landing.jsx';
import Login from './public/Login.jsx';
import Signup from './public/Signup.jsx';
import { ForgotPassword, ResetPassword, VerifyEmail, SetupOwner } from './public/Recovery.jsx';
import Onboarding from './pages/Onboarding.jsx';
import Dashboard from './pages/Dashboard.jsx';
import FindJobs from './pages/FindJobs.jsx';
import AnalyzeJob from './pages/AnalyzeJob.jsx';
import JobWorkspace from './pages/JobWorkspace.jsx';
import Applications from './pages/Applications.jsx';
import CvBuilder from './pages/CvBuilder.jsx';
import CoverLetters from './pages/CoverLetters.jsx';
import Profile from './pages/Profile.jsx';
import Settings from './pages/Settings.jsx';
import Account from './pages/Account.jsx';
import Support from './pages/Support.jsx';
import Admin from './pages/Admin.jsx';

const { Sider, Content, Header } = Layout;

const NAV = [
  { key: '/', icon: <DashboardOutlined />, label: 'Dashboard' },
  { key: '/jobs/find', icon: <SearchOutlined />, label: 'Find Jobs' },
  { key: '/analyze', icon: <FileSearchOutlined />, label: 'Analyze Job' },
  { key: '/applications', icon: <UnorderedListOutlined />, label: 'My Applications' },
  { key: '/cv', icon: <FileTextOutlined />, label: 'CV Builder' },
  { key: '/cover-letters', icon: <MailOutlined />, label: 'Cover Letters' },
  { key: '/profile', icon: <UserOutlined />, label: 'My Career Profile' },
  { type: 'divider' },
  { key: '/account', icon: <IdcardOutlined />, label: 'Account & Plan' },
  { key: '/settings', icon: <SettingOutlined />, label: 'Settings' },
  { key: '/support', icon: <CustomerServiceOutlined />, label: 'Help & Support' },
];

const Loading = () => <div style={{ display: 'grid', placeItems: 'center', height: '100vh' }}><Spin size="large" /></div>;

/** Pages reachable without signing in. Verification/reset links also work while signed in. */
function PublicRoutes() {
  const loc = useLocation();
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<Login />} />
      <Route path="/signup" element={<Signup />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/verify-email" element={<VerifyEmail />} />
      <Route path="/setup-owner" element={<SetupOwner />} />
      <Route path="*" element={<Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />} />
    </Routes>
  );
}

function VerifyBanner() {
  const { message } = AntApp.useApp();
  const [sent, setSent] = useState(false);
  const resend = async () => { try { const d = await api('/auth/resend-verification', { method: 'POST' }); setSent(true); if (d.alreadyVerified) window.location.reload(); } catch (e) { message.error(e.message); } };
  return (
    <Alert type="warning" showIcon banner style={{ marginBottom: 12, borderRadius: 10 }}
      message="Please verify your email address to analyse jobs and create documents."
      action={<Button size="small" onClick={resend} disabled={sent}>{sent ? 'Email sent' : 'Resend email'}</Button>} />
  );
}

export default function App() {
  const { me, user, logout } = useAuth();
  const [drawer, setDrawer] = useState(false);
  const screens = Grid.useBreakpoint();
  const navigate = useNavigate();
  const location = useLocation();

  if (me === undefined) return <Loading />;
  if (!user) return <PublicRoutes />;

  // Account links work while signed in
  if (['/verify-email', '/reset-password'].includes(location.pathname)) {
    return <Routes><Route path="/verify-email" element={<VerifyEmail />} /><Route path="/reset-password" element={<ResetPassword />} /></Routes>;
  }
  // The one-time owner setup link also works while signed in (e.g. after signing up before creating the owner account)
  if (location.pathname === '/setup-owner') return <SetupOwner />;
  // New users build and confirm their career profile first
  if (me.profileStatus !== 'active') {
    const allowed = ['/onboarding', '/account', '/support'];
    if (!allowed.some((p) => location.pathname.startsWith(p))) return <Navigate to="/onboarding" replace />;
    if (location.pathname.startsWith('/onboarding')) return <Onboarding />;
  } else if (location.pathname.startsWith('/onboarding') || ['/login', '/signup'].includes(location.pathname)) {
    return <Navigate to="/" replace />;
  }

  const isAdmin = ['owner', 'admin'].includes(user.role);
  const nav = isAdmin ? [...NAV, { key: '/admin', icon: <ControlOutlined />, label: 'Admin' }] : NAV;
  const navKeys = nav.filter((n) => n.key);
  const selected = navKeys.filter((n) => n.key !== '/' && location.pathname.startsWith(n.key)).map((n) => n.key)[0]
    || (location.pathname.startsWith('/jobs/') ? '/analyze' : '/');
  const menu = (
    <Menu mode="inline" selectedKeys={[selected]} items={me.profileStatus === 'active' ? nav : nav.filter((n) => ['/account', '/support'].includes(n.key))} style={{ border: 0, padding: '0 8px' }}
      onClick={({ key }) => { navigate(key); setDrawer(false); }} />
  );
  const mobile = !screens.lg;
  const initials = (user.name || user.email).split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  const signOut = async () => { await logout(); navigate('/', { replace: true }); };

  return (
    <Layout style={{ minHeight: '100vh' }}>
      {!mobile && (
        <Sider width={240} style={{ borderRight: '1px solid #EFEAE0', position: 'sticky', top: 0, height: '100vh', overflow: 'auto' }}>
          <div style={{ padding: '20px 20px 12px' }}><Logo /></div>
          {menu}
        </Sider>
      )}
      <Drawer open={drawer} onClose={() => setDrawer(false)} placement="left" width={260} styles={{ body: { padding: 0 } }} title={null} closable={false}>
        <div style={{ padding: '20px 20px 12px' }}><Logo /></div>
        {menu}
      </Drawer>
      <Layout>
        <Header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: mobile ? '0 12px' : '0 28px', height: 60 }}>
          <div>{mobile && <Button type="text" icon={<MenuOutlined />} onClick={() => setDrawer(true)} aria-label="Open navigation" />}</div>
          <Dropdown menu={{
            items: [
              { key: '/profile', label: 'My Career Profile', icon: <UserOutlined />, disabled: me.profileStatus !== 'active' },
              { key: '/account', label: 'Account & Plan', icon: <IdcardOutlined /> },
              { type: 'divider' },
              { key: 'logout', label: 'Sign out', icon: <LogoutOutlined /> },
            ],
            onClick: ({ key }) => (key === 'logout' ? signOut() : navigate(key)),
          }}>
            <Button type="text" style={{ height: 40 }}>
              <Avatar size={28} style={{ background: '#4F7A5C' }}>{initials}</Avatar>
              {!mobile && <span style={{ marginLeft: 8 }}>{user.name || user.email}</span>}
            </Button>
          </Dropdown>
        </Header>
        <Content style={{ padding: mobile ? '8px 12px 32px' : '8px 28px 40px', maxWidth: 1320, width: '100%', margin: '0 auto' }}>
          {me.announcement && <Alert type="info" showIcon closable message={me.announcement} style={{ marginBottom: 12 }} />}
          {me.verificationRequired && !user.emailVerified && <VerifyBanner />}
          {me.profileStatus !== 'active' && <Alert type="info" showIcon style={{ marginBottom: 12 }} message="Finish your career profile to start analysing jobs." action={<Button size="small" type="primary" onClick={() => navigate('/onboarding')}>Continue</Button>} />}
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/jobs/find" element={<FindJobs />} />
            <Route path="/analyze" element={<AnalyzeJob />} />
            <Route path="/jobs/:id" element={<JobWorkspace />} />
            <Route path="/applications" element={<Applications />} />
            <Route path="/cv" element={<CvBuilder />} />
            <Route path="/cover-letters" element={<CoverLetters />} />
            <Route path="/profile" element={<Profile />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="/account" element={<Account />} />
            <Route path="/support" element={<Support />} />
            {isAdmin && <Route path="/admin/*" element={<Admin />} />}
            <Route path="*" element={<Navigate to="/" />} />
          </Routes>
        </Content>
      </Layout>
    </Layout>
  );
}
