import { Link } from 'react-router-dom';
import { Alert, Card, Typography } from 'antd';
import { useAuth } from '../auth.jsx';

export function Logo({ to = '/' }) {
  return (
    <Link to={to} className="am-logo" style={{ color: 'inherit', padding: 0 }}>
      <div className="am-logo-mark">A</div>
      <span>ApplyMate <span style={{ color: '#4F7A5C' }}>AI</span></span>
    </Link>
  );
}

/** Centered card layout for sign-in, sign-up and other account pages. */
export default function AuthShell({ title, subtitle, children, footer, width = 440 }) {
  const down = useAuth()?.config?.unavailable;
  return (
    <div className="am-auth-bg">
      <div style={{ width: '100%', maxWidth: width }}>
        <div style={{ marginBottom: 18 }}><Logo /></div>
        <Card>
          <Typography.Title level={3} style={{ margin: '0 0 4px' }}>{title}</Typography.Title>
          {subtitle && <Typography.Paragraph type="secondary" style={{ marginBottom: 20 }}>{subtitle}</Typography.Paragraph>}
          {down && (
            <Alert type="error" showIcon style={{ marginBottom: 16 }} message="The server isn't ready, so signing in and creating accounts won't work yet."
              description={<>{down.error}{down.problems.length > 0 && <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>{down.problems.map((p) => <li key={p}>{p}</li>)}</ul>}</>} />
          )}
          {children}
        </Card>
        {footer && <div style={{ textAlign: 'center', marginTop: 16, color: '#6B6F72' }}>{footer}</div>}
      </div>
    </div>
  );
}

export function GoogleButton({ label = 'Continue with Google' }) {
  return (
    <a className="am-google-btn" href="/api/auth/google/start">
      <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" /><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" /><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.3 0-9.7-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" /><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" /></svg>
      {label}
    </a>
  );
}
