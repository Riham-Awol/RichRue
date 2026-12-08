import { Link } from 'react-router-dom';
import { Row, Col, Card, Tag, List, Alert, Table, Typography, Space, Divider } from 'antd';
import { CheckCircleTwoTone, WarningTwoTone, BulbTwoTone, StarFilled } from '@ant-design/icons';
import { RecTag, matchColor, EligibilityTag } from './common.jsx';
import { BreakdownChart } from './charts.jsx';

const Tags = ({ items, color, empty = 'None' }) => (items?.length ? <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>{items.map((s) => <Tag key={s} color={color} style={{ margin: 0 }}>{s}</Tag>)}</div> : <span style={{ color: '#6B6F72' }}>{empty}</span>);

export default function AnalysisView({ analysis: a, job }) {
  if (!a) return null;
  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      {a.aiError && <Alert type="warning" showIcon message="AI explanation unavailable – showing the rule-based analysis." description={a.aiError} />}
      <Row gutter={[16, 16]}>
        <Col xs={24} md={8}>
          <Card style={{ height: '100%' }}>
            <div className="am-stat-label">Overall compatibility</div>
            <div className="am-hero-score" style={{ color: matchColor(a.score) }}>{a.score}%</div>
            <RecTag rec={a.recommendation} />
            <Divider style={{ margin: '12px 0' }} />
            <div className="am-stat-label">Your priority ranking</div>
            <div><StarFilled style={{ color: '#C9A227' }} /> #{a.priority?.rank} · {a.priority?.label}</div>
            <div style={{ marginTop: 8 }}><EligibilityTag value={job.acceptsCountry} country={job.eligibilityCountry} /></div>
          </Card>
        </Col>
        <Col xs={24} md={16}>
          <Card title="Score breakdown" style={{ height: '100%' }}>
            <BreakdownChart breakdown={a.breakdown} />
          </Card>
        </Col>
      </Row>
      {a.summary && <Card><Typography.Paragraph style={{ margin: 0, fontSize: 15 }}>{a.summary}</Typography.Paragraph></Card>}
      <Row gutter={[16, 16]}>
        <Col xs={24} md={12}>
          <Card title="Skills" style={{ height: '100%' }}>
            <div className="am-stat-label">Essential skills you have</div><Tags items={a.matchingSkills} color="green" />
            <div className="am-stat-label" style={{ marginTop: 12 }}>Essential skills missing</div><Tags items={a.missingSkills} color="volcano" empty="None – you cover every essential skill" />
            <div className="am-stat-label" style={{ marginTop: 12 }}>Preferred skills you have</div><Tags items={a.matchedPreferred} color="cyan" />
            <div className="am-stat-label" style={{ marginTop: 12 }}>Preferred skills missing (nice-to-have only)</div><Tags items={a.missingPreferred} color="default" />
            {a.evidencedSkills?.length > 0 && (<>
              <div className="am-stat-label" style={{ marginTop: 12 }}>In your experience, not in your skills list</div>
              <List size="small" dataSource={a.evidencedSkills} renderItem={(t) => <List.Item style={{ paddingInline: 0 }}><span><Tag color="gold">{t.skill}</Tag>{t.essential ? 'essential' : 'preferred'} · mentioned in {t.where.join('; ')}<br /><span style={{ color: '#6B6F72', fontSize: 13 }}>Not listed on your CV until you add it to your skills in <Link to="/profile">My Career Profile</Link>.</span></span></List.Item>} />
            </>)}
            {a.transferable?.length > 0 && (<>
              <div className="am-stat-label" style={{ marginTop: 12 }}>Transferable skills</div>
              <List size="small" dataSource={a.transferable} renderItem={(t) => <List.Item style={{ paddingInline: 0 }}><span><strong>{t.skill}</strong> ← {t.via.join(', ')}<br /><span style={{ color: '#6B6F72', fontSize: 13 }}>{t.note}</span></span></List.Item>} />
            </>)}
          </Card>
        </Col>
        <Col xs={24} md={12}>
          <Card title="Fit details" style={{ height: '100%' }}>
            <div className="am-stat-label">Experience level · {a.experienceLevel.status}</div><p>{a.experienceLevel.note}</p>
            <div className="am-stat-label">Education · {a.education.status}</div><p>{a.education.note}</p>
            <div className="am-stat-label">Location & work authorization · {a.location.status}</div><p>{a.location.note}</p>
            <div className="am-stat-label">Relevant experience</div>
            <Tags items={a.relevantExperience.map((e) => `${e.title} · ${e.company}`)} color="green" empty="No direct overlap" />
            <div className="am-stat-label" style={{ marginTop: 12 }}>Projects that strengthen this application</div>
            <Tags items={a.relevantProjects.map((p) => p.name)} color="green" empty="No direct overlap" />
          </Card>
        </Col>
      </Row>
      <Row gutter={[16, 16]}>
        <Col xs={24} md={8}><Card title={<span><CheckCircleTwoTone twoToneColor="#3F8A5A" /> Why it fits</span>} style={{ height: '100%' }}><List size="small" dataSource={a.reasons} renderItem={(x) => <List.Item style={{ paddingInline: 0 }}>{x}</List.Item>} /></Card></Col>
        <Col xs={24} md={8}><Card title={<span><WarningTwoTone twoToneColor="#C9A227" /> Gaps & risks</span>} style={{ height: '100%' }}>{a.concerns?.length ? <List size="small" dataSource={a.concerns} renderItem={(x) => <List.Item style={{ paddingInline: 0 }}>{x}</List.Item>} /> : <span style={{ color: '#6B6F72' }}>No major gaps found.</span>}</Card></Col>
        <Col xs={24} md={8}><Card title={<span><BulbTwoTone twoToneColor="#4F7A5C" /> How to apply well</span>} style={{ height: '100%' }}><List size="small" dataSource={a.tips} renderItem={(x) => <List.Item style={{ paddingInline: 0 }}>{x}</List.Item>} /></Card></Col>
      </Row>
      {a.requirementCheck?.length > 0 && (
        <Card title="Requirement-by-requirement check">
          <Table size="small" rowKey={(r) => r.requirement} pagination={false} dataSource={a.requirementCheck} scroll={{ x: 600 }} columns={[
            { title: 'Requirement', dataIndex: 'requirement' },
            { title: 'Type', dataIndex: 'type', width: 100, render: (t) => <Tag color={t === 'essential' ? 'blue' : 'default'}>{t}</Tag> },
            { title: 'Status', dataIndex: 'status', width: 130, render: (s) => <Tag color={{ met: 'green', 'partially met': 'gold', 'not met': 'volcano', unclear: 'default' }[s]}>{s}</Tag> },
            { title: 'Your evidence', dataIndex: 'evidence' },
          ]} />
        </Card>
      )}
    </Space>
  );
}
