import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Form, Input, Button, Alert, Result, Spin, Checkbox, Radio } from 'antd';
import { api } from '../api/client.js';
import { useAuth } from '../auth.jsx';
import AuthShell from './AuthShell.jsx';

export function ForgotPassword() {
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const submit = async (v) => {
    setLoading(true); setError('');
    try { await api('/auth/forgot-password', { method: 'POST', body: v }); setSent(true); } catch (e) { setError(e.message); } finally { setLoading(false); }
  };
  return (
    <AuthShell title="Reset your password" subtitle="Enter your account email. We'll send a link to choose a new password." footer={<Link to="/login">Back to sign in</Link>}>
      {sent ? <Alert type="success" showIcon message="Check your inbox" description="If an account exists for this email, a reset link is on its way. It is valid for 1 hour." />
        : (
          <Form layout="vertical" onFinish={submit} requiredMark={false}>
            {error && <Alert type="error" showIcon message={error} style={{ marginBottom: 16 }} />}
            <Form.Item name="email" label="Email" rules={[{ required: true, type: 'email', message: 'Enter a valid email' }]}><Input autoComplete="email" size="large" /></Form.Item>
            <Button type="primary" htmlType="submit" block size="large" loading={loading}>Send reset link</Button>
          </Form>
        )}
    </AuthShell>
  );
}

export function ResetPassword() {
  const [params] = useSearchParams();
  const token = params.get('token');
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const { reload } = useAuth();
  const submit = async ({ password }) => {
    setLoading(true); setError('');
    try { await api('/auth/reset-password', { method: 'POST', body: { token, password } }); setDone(true); reload(); } catch (e) { setError(e.message); } finally { setLoading(false); }
  };
  if (!token) return <AuthShell title="Invalid link" subtitle="This password reset link is incomplete." footer={<Link to="/forgot-password">Request a new link</Link>} />;
  return (
    <AuthShell title="Choose a new password" subtitle="You'll be signed out of all devices after the change." footer={<Link to="/login">Back to sign in</Link>}>
      {done ? <Result status="success" title="Password changed" extra={<Link to="/login"><Button type="primary">Sign in</Button></Link>} />
        : (
          <Form layout="vertical" onFinish={submit} requiredMark={false}>
            {error && <Alert type="error" showIcon message={error} style={{ marginBottom: 16 }} action={<Link to="/forgot-password">New link</Link>} />}
            <Form.Item name="password" label="New password" rules={[{ required: true, min: 10, message: 'Use at least 10 characters' }]}><Input.Password autoComplete="new-password" size="large" /></Form.Item>
            <Form.Item name="confirm" label="Confirm new password" dependencies={['password']} rules={[{ required: true }, ({ getFieldValue }) => ({ validator: (_, v) => (!v || getFieldValue('password') === v ? Promise.resolve() : Promise.reject(new Error('The passwords do not match'))) })]}>
              <Input.Password autoComplete="new-password" size="large" />
            </Form.Item>
            <Button type="primary" htmlType="submit" block size="large" loading={loading}>Change password</Button>
          </Form>
        )}
    </AuthShell>
  );
}

export function VerifyEmail() {
  const [params] = useSearchParams();
  const { reload, user } = useAuth();
  const [state, setState] = useState({ loading: true });
  const once = useRef(false);
  useEffect(() => {
    if (once.current) return;
    once.current = true;
    api('/auth/verify-email', { method: 'POST', body: { token: params.get('token') } })
      .then(() => { setState({ ok: true }); reload(); })
      .catch((e) => setState({ error: e.message }));
  }, [params, reload]);
  return (
    <AuthShell title="Email verification">
      {state.loading ? <div style={{ textAlign: 'center', padding: 24 }}><Spin /></div>
        : state.ok ? <Result status="success" title="Your email is verified" extra={<Link to="/"><Button type="primary">Continue</Button></Link>} />
          : <Result status="warning" title="This link can't be used" subTitle={`${state.error} ${user ? 'You can request a new link from the banner in the app.' : 'Sign in to request a new link.'}`} extra={<Link to={user ? '/' : '/login'}><Button>{user ? 'Back to the app' : 'Sign in'}</Button></Link>} />}
    </AuthShell>
  );
}

export function SetupOwner() {
  const [params] = useSearchParams();
  const nav = useNavigate();
  const { reload, config, user, logout } = useAuth();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [mode, setMode] = useState(user ? 'current' : 'new');
  const token = params.get('token');
  if (config && config.ownerSetupRequired === false) {
    return <AuthShell title="Already set up" subtitle={user ? `The owner account exists. You are signed in as ${user.email}${user.role === 'owner' ? ', the owner' : ''}.` : 'The owner account exists. Sign in instead.'} footer={user ? <Link to="/">Back to the app</Link> : <Link to="/login">Sign in</Link>} />;
  }
  const claim = user && mode === 'current';
  const submit = async ({ confirm, email, ...v }) => {
    setLoading(true); setError('');
    try {
      if (claim) {
        await api('/auth/owner-setup/claim', { method: 'POST', body: { ...v, token } });
      } else {
        if (user) await logout();
        await api('/auth/owner-setup', { method: 'POST', body: { ...v, email, token } });
      }
      await reload();
      nav('/', { replace: true });
    } catch (e) { setError(e.message); } finally { setLoading(false); }
  };
  return (
    <AuthShell title="Create the owner account" subtitle="This one-time link uses the setup code from the server log or the OWNER_SETUP_TOKEN setting. The owner manages the platform and gets a private, preloaded career profile." width={500}>
      {!token && <Alert type="error" showIcon message="This link has no setup code. Use the full link from the server log." style={{ marginBottom: 16 }} />}
      {error && <Alert type="error" showIcon message={error} style={{ marginBottom: 16 }} />}
      {user && (
        <Radio.Group value={mode} onChange={(e) => setMode(e.target.value)} style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 20 }}>
          <Radio value="current">Make my current account ({user.email}) the owner account</Radio>
          <Radio value="new">Create a separate owner account with another email</Radio>
        </Radio.Group>
      )}
      <Form key={mode} layout="vertical" onFinish={submit} requiredMark={false} initialValues={{ preload: true, useEmailInProfile: false, fullName: claim ? user.name : undefined }}>
        <Form.Item name="fullName" label="Full name" rules={[{ required: true }]}><Input size="large" autoComplete="name" /></Form.Item>
        {claim ? (
          <Form.Item name="password" label="Your current password" extra="To confirm it's you." rules={[{ required: true }]}><Input.Password size="large" autoComplete="current-password" /></Form.Item>
        ) : (
          <>
            <Form.Item name="email" label="Email" rules={[{ required: true, type: 'email' }]}><Input size="large" autoComplete="email" /></Form.Item>
            <Form.Item name="password" label="Password" rules={[{ required: true, min: 12, message: 'Use at least 12 characters for the owner account' }]}><Input.Password size="large" autoComplete="new-password" /></Form.Item>
            <Form.Item name="confirm" label="Confirm password" dependencies={['password']} rules={[{ required: true }, ({ getFieldValue }) => ({ validator: (_, v) => (!v || getFieldValue('password') === v ? Promise.resolve() : Promise.reject(new Error('The passwords do not match'))) })]}>
              <Input.Password size="large" autoComplete="new-password" />
            </Form.Item>
          </>
        )}
        <Form.Item name="preload" valuePropName="checked" style={{ marginBottom: 4 }} extra={claim ? 'This replaces the answers you have given so far in the profile questions.' : undefined}><Checkbox>Preload the owner's verified career profile (private to this account)</Checkbox></Form.Item>
        <Form.Item name="useEmailInProfile" valuePropName="checked"><Checkbox>Also use this email on my job applications</Checkbox></Form.Item>
        <Button type="primary" htmlType="submit" block size="large" loading={loading} disabled={!token}>{claim ? 'Make this the owner account' : 'Create owner account'}</Button>
      </Form>
    </AuthShell>
  );
}
