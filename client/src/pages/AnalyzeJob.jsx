import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Card, Tabs, Input, Button, Upload, Alert, Space, Typography, List, Tag } from 'antd';
import { LinkOutlined, PictureOutlined, FileTextOutlined, InboxOutlined } from '@ant-design/icons';
import { api, shrinkImages } from '../api/client.js';
import { PageHeader, timeAgo } from '../components/common.jsx';
import { useEffect } from 'react';

export default function AnalyzeJob() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'url';
  const nav = useNavigate();
  const [url, setUrl] = useState('');
  const [text, setText] = useState('');
  const [textUrl, setTextUrl] = useState('');
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [recent, setRecent] = useState([]);
  useEffect(() => { api('/jobs').then((d) => setRecent(d.jobs.slice(0, 8))).catch(() => {}); }, []);

  const run = async (fn) => {
    setLoading(true); setError(null);
    try {
      const d = await fn();
      nav(`/jobs/${d.job._id}`);
    } catch (e) {
      setError({ message: e.message, alternatives: e.data?.suggestAlternatives });
    } finally { setLoading(false); }
  };

  const submitUrl = () => run(() => api('/jobs/extract/url', { method: 'POST', body: { url } }));
  const submitText = () => run(() => api('/jobs/extract/text', { method: 'POST', body: { text, url: textUrl || undefined } }));
  const submitShots = () => run(async () => {
    const form = new FormData();
    (await shrinkImages(files)).forEach((f) => form.append('images', f));
    return api('/jobs/extract/screenshots', { method: 'POST', form });
  });

  const items = [
    {
      key: 'url', label: <span><LinkOutlined /> Job URL</span>,
      children: (
        <Space direction="vertical" style={{ width: '100%' }} size={12}>
          <Typography.Text type="secondary">Paste a job posting link. Greenhouse, Lever and Workday postings are read through their public APIs; other sites are read directly.</Typography.Text>
          <Input size="large" placeholder="https://boards.greenhouse.io/company/jobs/123456" value={url} onChange={(e) => setUrl(e.target.value)} onPressEnter={submitUrl} allowClear />
          <Button type="primary" size="large" loading={loading} disabled={!url.trim()} onClick={submitUrl}>Fetch & extract job</Button>
        </Space>
      ),
    },
    {
      key: 'screenshot', label: <span><PictureOutlined /> Screenshots</span>,
      children: (
        <Space direction="vertical" style={{ width: '100%' }} size={12}>
          <Upload.Dragger multiple accept="image/png,image/jpeg,image/webp" beforeUpload={(f) => { setFiles((x) => [...x, f].slice(0, 8)); return false; }}
            onRemove={(f) => setFiles((x) => x.filter((y) => y.uid !== f.uid))} fileList={files} listType="picture">
            <p className="ant-upload-drag-icon"><InboxOutlined /></p>
            <p>Drop one or more screenshots of the job posting here, or click to choose</p>
            <p style={{ color: '#6B6F72' }}>Up to 8 images (PNG, JPG, WEBP) · 10 MB each. Text is read with AI vision, or offline OCR if AI is not configured.</p>
          </Upload.Dragger>
          <Button type="primary" size="large" loading={loading} disabled={!files.length} onClick={submitShots}>Read screenshots & extract job</Button>
        </Space>
      ),
    },
    {
      key: 'text', label: <span><FileTextOutlined /> Paste description</span>,
      children: (
        <Space direction="vertical" style={{ width: '100%' }} size={12}>
          <Input.TextArea value={text} onChange={(e) => setText(e.target.value)} autoSize={{ minRows: 12, maxRows: 28 }}
            placeholder="Paste the whole job advertisement – title, company, responsibilities, requirements, salary and how to apply." showCount maxLength={100000} />
          <Input placeholder="Application link (optional)" value={textUrl} onChange={(e) => setTextUrl(e.target.value)} prefix={<LinkOutlined />} />
          <Button type="primary" size="large" loading={loading} disabled={text.trim().length < 80} onClick={submitText}>Extract & analyze</Button>
        </Space>
      ),
    },
  ];

  return (
    <>
      <PageHeader title="Analyze a job" subtitle="Any of the three methods produces the same structured analysis and application package." />
      <Card>
        {error && (
          <Alert type="error" showIcon style={{ marginBottom: 16 }} message={error.message}
            action={error.alternatives && <Space direction="vertical"><Button size="small" onClick={() => setParams({ tab: 'screenshot' })}>Upload screenshot</Button><Button size="small" onClick={() => setParams({ tab: 'text' })}>Paste text</Button></Space>} />
        )}
        <Tabs activeKey={tab} onChange={(k) => { setParams({ tab: k }); setError(null); }} items={items} />
        {loading && <Alert style={{ marginTop: 16 }} type="info" showIcon message="Reading the job posting…" description="Extracting the title, company, requirements, salary, location rules and application instructions. AI extraction can take up to a minute." />}
      </Card>
      {recent.length > 0 && (
        <Card title="Recently analyzed" style={{ marginTop: 16 }}>
          <List dataSource={recent} renderItem={(j) => (
            <List.Item style={{ cursor: 'pointer' }} onClick={() => nav(`/jobs/${j._id}`)} extra={j.analysis ? <Tag color="green">{j.analysis.score}% · {j.analysis.recommendation}</Tag> : <Tag>Not analyzed</Tag>}>
              <List.Item.Meta title={`${j.extracted.title || 'Untitled role'} · ${j.extracted.company || 'Unknown company'}`} description={`From ${j.source} · ${timeAgo(j.createdAt)}`} />
            </List.Item>
          )} />
        </Card>
      )}
    </>
  );
}
