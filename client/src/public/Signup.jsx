import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Form, Input, Button, Alert, Select, Divider, Checkbox } from 'antd';
import { api } from '../api/client.js';
import { useAuth } from '../auth.jsx';
import AuthShell, { GoogleButton } from './AuthShell.jsx';
import { countryOptions } from './countries.js';

export default function Signup() {
  const { config, reload } = useAuth();
  const nav = useNavigate();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  if (config && !config.registrationOpen) {
    return <AuthShell title="Registration is closed" subtitle="New accounts cannot be created at the moment." footer={<Link to="/login">Sign in instead</Link>} />;
  }
  const submit = async ({ accept, confirm, ...v }) => {
    setLoading(true); setError('');
    try {
      await api('/auth/register', { method: 'POST', body: v });
      await reload();
      nav('/onboarding', { replace: true });
    } catch (e) { setError(e.message); } finally { setLoading(false); }
  };
  return (
    <AuthShell title="Create your free account" subtitle="No CV needed – you'll build your career profile in the next step." width={500}
      footer={<>Already have an account? <Link to="/login">Sign in</Link></>}>
      {error && <Alert type="error" showIcon message={error} style={{ marginBottom: 16 }} />}
      {config?.google && <><GoogleButton label="Sign up with Google" /><Divider plain style={{ color: '#6B6F72', fontSize: 13 }}>or with email</Divider></>}
      <Form layout="vertical" onFinish={submit} requiredMark={false}>
        <Form.Item name="fullName" label="Full name" rules={[{ required: true, min: 2, message: 'Enter your full name' }]}><Input autoComplete="name" size="large" /></Form.Item>
        <Form.Item name="email" label="Email" rules={[{ required: true, type: 'email', message: 'Enter a valid email' }]}><Input autoComplete="email" size="large" /></Form.Item>
        <Form.Item name="password" label="Password" rules={[{ required: true, min: 10, message: 'Use at least 10 characters' }]} hasFeedback><Input.Password autoComplete="new-password" size="large" /></Form.Item>
        <Form.Item name="confirm" label="Confirm password" dependencies={['password']} hasFeedback rules={[{ required: true, message: 'Repeat your password' }, ({ getFieldValue }) => ({ validator: (_, v) => (!v || getFieldValue('password') === v ? Promise.resolve() : Promise.reject(new Error('The passwords do not match'))) })]}>
          <Input.Password autoComplete="new-password" size="large" />
        </Form.Item>
        <Form.Item name="country" label="Country" rules={[{ required: true, message: 'Choose your country' }]}>
          <Select showSearch size="large" options={countryOptions} placeholder="Where you live" optionFilterProp="label" />
        </Form.Item>
        <Form.Item name="location" label="Current city / location" rules={[{ required: true, message: 'Enter your city' }]}><Input autoComplete="address-level2" size="large" placeholder="e.g. Nairobi" /></Form.Item>
        <Form.Item name="accept" valuePropName="checked" rules={[{ validator: (_, v) => (v ? Promise.resolve() : Promise.reject(new Error('Please confirm to continue'))) }]}>
          <Checkbox>I understand my data is used only to build my own applications, and I can export or delete it at any time.</Checkbox>
        </Form.Item>
        <Button type="primary" htmlType="submit" block size="large" loading={loading}>Create account</Button>
      </Form>
    </AuthShell>
  );
}
