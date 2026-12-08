import { useEffect, useState } from 'react';
import { Card, Button, Collapse, Tag, Space, Alert, Input, Checkbox, List, Typography, Empty, Spin, App, DatePicker, Row, Col } from 'antd';
import { BulbOutlined, ReloadOutlined, CalendarOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { api } from '../api/client.js';

const CAT_COLOR = { Introduction: 'blue', 'Experience & skills': 'green', Behavioural: 'purple', 'Role-specific': 'cyan', 'Gaps & growth': 'orange', Motivation: 'gold' };

/** Likely interview questions for one job, with outlines from the user's own profile and space for their own notes. */
export default function InterviewPrep({ jobId, application, onChanged }) {
  const { message } = App.useApp();
  const [prep, setPrep] = useState(undefined);
  const [busy, setBusy] = useState(false);
  const [drafts, setDrafts] = useState({});
  useEffect(() => { api(`/jobs/${jobId}/interview-prep`).then((d) => setPrep(d.prep)).catch(() => setPrep(null)); }, [jobId]);
  const generate = async () => {
    setBusy(true);
    try { const d = await api(`/jobs/${jobId}/interview-prep`, { method: 'POST' }); setPrep(d.prep); if (d.prep.aiError) message.warning('AI was unavailable – questions were built from rules.'); } catch (e) { message.error(e.message); } finally { setBusy(false); }
  };
  const saveQ = async (q, patch) => {
    try { const d = await api(`/jobs/${jobId}/interview-prep/${q.id}`, { method: 'PATCH', body: patch }); setPrep(d.prep); } catch (e) { message.error(e.message); }
  };
  const setInterview = async (v) => {
    if (!application) return;
    try { await api(`/applications/${application._id}`, { method: 'PUT', body: { interviewAt: v ? v.toISOString() : null, ...(v && !['Interview', 'Offer'].includes(application.status) ? { status: 'Interview' } : {}) } }); message.success(v ? 'Interview date saved' : 'Interview date removed'); onChanged?.(); } catch (e) { message.error(e.message); }
  };
  if (prep === undefined) return <div style={{ padding: 40, textAlign: 'center' }}><Spin /></div>;

  const practiced = prep ? prep.questions.filter((q) => q.practiced).length : 0;
  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <Card size="small">
        <Row gutter={[12, 12]} align="middle">
          <Col xs={24} md={14}>
            <Space wrap>
              <CalendarOutlined />
              <span>Interview date:</span>
              {application
                ? <DatePicker showTime={{ format: 'HH:mm', minuteStep: 15 }} format="YYYY-MM-DD HH:mm" value={application.interviewAt ? dayjs(application.interviewAt) : null} onChange={setInterview} />
                : <Typography.Text type="secondary">Generate the application package first to track this application.</Typography.Text>}
            </Space>
          </Col>
          <Col xs={24} md={10} style={{ textAlign: 'right' }}>
            <Button type={prep ? 'default' : 'primary'} icon={prep ? <ReloadOutlined /> : <BulbOutlined />} loading={busy} onClick={generate}>{prep ? 'Regenerate questions' : 'Prepare for this interview'}</Button>
          </Col>
        </Row>
      </Card>
      {!prep ? <Empty description="Get likely interview questions for this job, with answer outlines built from your own profile." /> : (
        <>
          <Alert type="info" showIcon message={prep.overview} description={`Practised ${practiced} of ${prep.questions.length}. Questions marked "needs your story" need a real example from you – ApplyMate never invents one.`} />
          <Collapse items={prep.questions.map((q) => ({
            key: q.id,
            label: <Space wrap size={4}><Tag color={CAT_COLOR[q.category]}>{q.category}</Tag><strong>{q.question}</strong>{q.needsInput && <Tag color="gold">needs your story</Tag>}{q.practiced && <Tag color="green">practised</Tag>}</Space>,
            children: (
              <Space direction="vertical" style={{ width: '100%' }}>
                {q.why && <Typography.Text type="secondary">Why it's likely: {q.why}</Typography.Text>}
                <div className="am-stat-label">Answer outline</div>
                <ul style={{ margin: 0, paddingLeft: 18 }}>{q.outline.map((o) => <li key={o}>{o}</li>)}</ul>
                {q.evidence?.length > 0 && <div><span className="am-stat-label">From your profile: </span>{q.evidence.map((e) => <Tag key={e} style={{ marginBottom: 4 }}>{e}</Tag>)}</div>}
                <Input.TextArea placeholder="Your own answer notes (private)" autoSize={{ minRows: 2, maxRows: 8 }} value={drafts[q.id] ?? q.myAnswer ?? ''} onChange={(e) => setDrafts({ ...drafts, [q.id]: e.target.value })} />
                <Space wrap>
                  <Button size="small" disabled={drafts[q.id] === undefined || drafts[q.id] === (q.myAnswer || '')} onClick={() => saveQ(q, { myAnswer: drafts[q.id] })}>Save notes</Button>
                  <Checkbox checked={!!q.practiced} onChange={(e) => saveQ(q, { practiced: e.target.checked })}>Practised</Checkbox>
                </Space>
              </Space>
            ),
          }))} />
          <Row gutter={[16, 16]}>
            <Col xs={24} md={12}><Card size="small" title="Questions to ask them"><List size="small" dataSource={prep.questionsToAsk} renderItem={(x) => <List.Item>{x}</List.Item>} /></Card></Col>
            <Col xs={24} md={12}><Card size="small" title="Preparation checklist"><List size="small" dataSource={prep.checklist} renderItem={(x) => <List.Item>{x}</List.Item>} /></Card></Col>
          </Row>
        </>
      )}
    </Space>
  );
}
