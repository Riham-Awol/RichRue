import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, Checkbox, Select, InputNumber, Button, App, Space, Alert, Typography } from 'antd';
import { api } from '../api/client.js';
import { PageHeader } from '../components/common.jsx';

export default function Settings() {
  const { message } = App.useApp();
  const [data, setData] = useState(null);
  const [disc, setDisc] = useState(null);
  useEffect(() => { api('/settings').then((d) => { setData(d); setDisc(d.settings.discovery); }); }, []);
  if (!data) return null;
  const ai = data.system?.ai;

  const saveDisc = async () => { try { const d = await api('/settings', { method: 'PUT', body: { discovery: disc } }); setDisc(d.settings.discovery); message.success('Job discovery settings saved'); } catch (e) { message.error(e.message); } };

  return (
    <>
      <PageHeader title="Settings" subtitle={<>Password, data export and account deletion are under <Link to="/account">Account & Plan</Link>.</>} />
      <Space direction="vertical" size={16} style={{ width: '100%' }}>
        {ai && !ai.enabled && (
          <Alert type="info" showIcon message="AI writing is currently unavailable" description="ApplyMate keeps working with its rule-based engine: job extraction, match scores and template documents built from your verified facts." />
        )}
        <Card title="Job discovery">
          <Space direction="vertical" size={12} style={{ width: '100%' }}>
            <div><div className="am-stat-label">Default sources (none selected = all)</div>
              <Checkbox.Group value={disc.sources} onChange={(v) => setDisc({ ...disc, sources: v })} options={data.sources.map((s) => ({ value: s.id, label: s.name }))} /></div>
            <div><div className="am-stat-label">Company boards on Greenhouse to follow (board token, e.g. the "company" in boards.greenhouse.io/company)</div>
              <Select mode="tags" style={{ width: '100%' }} value={disc.watchlist.greenhouse} onChange={(v) => setDisc({ ...disc, watchlist: { ...disc.watchlist, greenhouse: v } })} tokenSeparators={[',', ' ']} /></div>
            <div><div className="am-stat-label">Company boards on Lever to follow (the "company" in jobs.lever.co/company)</div>
              <Select mode="tags" style={{ width: '100%' }} value={disc.watchlist.lever} onChange={(v) => setDisc({ ...disc, watchlist: { ...disc.watchlist, lever: v } })} tokenSeparators={[',', ' ']} /></div>
            <div><div className="am-stat-label">Hide listings older than (days)</div><InputNumber min={7} max={90} value={disc.maxAgeDays} onChange={(v) => setDisc({ ...disc, maxAgeDays: v })} /></div>
            <Button type="primary" onClick={saveDisc}>Save discovery settings</Button>
          </Space>
        </Card>
        {data.system?.database && (
          <Card title="Server (visible to the owner and admins only)">
            <Typography.Paragraph style={{ margin: 0 }}>
              AI: {ai.enabled ? ai.model : `off – ${ai.reason}`} · Database: {data.system.database === 'mongodb' ? 'MongoDB' : 'built-in file database'} · Form-filling browser: {data.system.automation.headless ? 'headless' : 'visible window'}.
              {' '}Full platform status is in <Link to="/admin">Admin</Link>. API keys stay in the server environment and never reach the browser.
            </Typography.Paragraph>
          </Card>
        )}
      </Space>
    </>
  );
}
