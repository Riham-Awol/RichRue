import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Form, Input, Button, Alert, Divider } from 'antd';
import { api } from '../api/client.js';
import { useAuth } from '../auth.jsx';
import AuthShell, { GoogleButton } from './AuthShell.jsx';

const GOOGLE_ERRORS = {
  google_failed: 'Google sign-in did not complete. Please try again.',
  google_unavailable: 'Google sign-in is not available on this server.',
  google_unverified: 'Your Google email address is not verified.',
  registration_closed: 'New registrations are currently closed.',
  suspended: 'This account is suspended. Contact support if you think this is a mistake.',
};

export default function Login() {
  const { config, reload } = useAuth();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const [error, setError] = useState(GOOGLE_ERRORS[params.get('error')] || '');
  const [loading, setLoading] = useState(false);
  const submit = async (v) => {
    setLoading(true); setError('');
    try {
      await api('/auth/login', { method: 'POST', body: v });
      await reload();
      nav(params.get('next') || '/', { replace: true });
    } catch (e) { setError(e.message); } finally { setLoading(false); }
  };
  return (
    <AuthShell title="Welcome back" subtitle="Sign in to your ApplyMate AI account."
      footer={config?.registrationOpen !== false && <>New here? <Link to="/signup">Create a free account</Link></>}>
      {error && <Alert type="error" showIcon message={error} style={{ marginBottom: 16 }} />}
      {config?.google && <><GoogleButton /><Divider plain style={{ color: '#6B6F72', fontSize: 13 }}>or with email</Divider></>}
      <Form layout="vertical" onFinish={submit} requiredMark={false}>
        <Form.Item name="email" label="Email" rules={[{ required: true, type: 'email', message: 'Enter a valid email' }]}><Input autoComplete="email" size="large" /></Form.Item>
        <Form.Item name="password" label="Password" rules={[{ required: true, message: 'Enter your password' }]} extra={<Link to="/forgot-password">Forgot your password?</Link>}>
          <Input.Password autoComplete="current-password" size="large" />
        </Form.Item>
        <Button type="primary" htmlType="submit" block size="large" loading={loading}>Sign in</Button>
      </Form>
    </AuthShell>
  );
}
