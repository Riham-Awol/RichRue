import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, Input, Select, Switch, Button, List, Tag, Space, Alert, InputNumber, App, Typography, Empty, Tooltip } from 'antd';
import { SearchOutlined, ThunderboltOutlined, BookOutlined, LinkOutlined } from '@ant-design/icons';
import { api } from '../api/client.js';
import { PageHeader, EligibilityTag, timeAgo } from '../components/common.jsx';

const LEVELS = [{ value: 'internship', label: 'Internship' }, { value: 'junior', label: 'Entry-level / junior' }, { value: 'mid', label: 'Mid-level' }, { value: 'experienced', label: 'Experienced' }, { value: 'senior', label: 'Senior' }];

export default function FindJobs() {
  const nav = useNavigate();
  const { message } = App.useApp();
  const [f, setF] = useState(null);
  const [meta, setMeta] = useState({ sources: [], categories: [], regions: [] });
  const [all, setAll] = useState(false);
  const [res, setRes] = useState(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState('');
  const [mySkills, setMySkills] = useState(new Set());

  useEffect(() => {
    api('/discover/sources').then(setMeta);
    api('/profile').then((d) => {
      const pref = d.profile.preferences || {};
      setMySkills(new Set(Object.values(d.profile.skills || {}).flat()));
      // start from the user's own preferences
      setF({ q: '', remote: (pref.workModes || []).length === 1 && pref.workModes[0] === 'remote', regions: ['eligible'], levels: pref.levels || [], categories: [], salaryMin: null, sources: [] });
    });
  }, []);
  const search = async () => {
    if (!f) return;
    setLoading(true);
    const p = new URLSearchParams();
    if (f.q) p.set('q', f.q);
    if (f.remote) p.set('remote', 'true');
    if (f.regions.length) p.set('regions', f.regions.join(','));
    if (f.levels.length) p.set('levels', f.levels.join(','));
    if (f.categories.length) p.set('categories', f.categories.join(','));
    if (f.salaryMin) p.set('salaryMin', f.salaryMin);
    if (f.sources.length) p.set('sources', f.sources.join(','));
    if (all) p.set('all', 'true');
    try { setRes(await api(`/discover?${p}`)); } catch (e) { message.error(e.message); } finally { setLoading(false); }
  };
  useEffect(() => { if (f) search(); }, [f === null, all]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!f) return null;

  const analyze = async (j) => { setBusy(`a${j.id}`); try { const d = await api('/discover/analyze', { method: 'POST', body: { id: j.id } }); nav(`/jobs/${d.job._id}`); } catch (e) { message.error(e.message); setBusy(''); } };
  const save = async (j) => { setBusy(`s${j.id}`); try { const d = await api('/discover/save', { method: 'POST', body: { id: j.id } }); message.success(d.existed ? 'Already in your tracker' : 'Saved to My Applications'); } catch (e) { message.error(e.message); } finally { setBusy(''); } };

  return (
    <>
      <PageHeader title="Find jobs" subtitle="Live listings from public job boards and the company boards you follow, ranked by your target roles, skills and whether they accept applicants from your country." />
      <Card style={{ marginBottom: 16 }}>
        <Space wrap size={[12, 12]} style={{ width: '100%' }}>
          <Input prefix={<SearchOutlined />} placeholder="Keywords (role, skill, company)" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} onPressEnter={search} style={{ width: 240 }} allowClear />
          <Select mode="multiple" placeholder="Region" style={{ minWidth: 200 }} options={meta.regions.map((r) => ({ value: r.id, label: r.id === 'eligible' && res?.country ? `Open to ${res.country}` : r.label }))} value={f.regions} onChange={(v) => setF({ ...f, regions: v })} maxTagCount="responsive" />
          <Select mode="multiple" placeholder="Level" style={{ minWidth: 200 }} options={LEVELS} value={f.levels} onChange={(v) => setF({ ...f, levels: v })} maxTagCount="responsive" />
          <Select mode="multiple" placeholder="Job category" style={{ minWidth: 220 }} options={meta.categories.map((c) => ({ value: c.id, label: c.label }))} value={f.categories} onChange={(v) => setF({ ...f, categories: v })} maxTagCount="responsive" />
          <InputNumber placeholder="Min salary (annual)" style={{ width: 180 }} value={f.salaryMin} onChange={(v) => setF({ ...f, salaryMin: v })} min={0} step={5000} />
          <Select mode="multiple" placeholder="All sources" style={{ minWidth: 180 }} options={meta.sources.map((s) => ({ value: s.id, label: s.name }))} value={f.sources} onChange={(v) => setF({ ...f, sources: v })} maxTagCount="responsive" />
          <Space><Switch checked={f.remote} onChange={(v) => setF({ ...f, remote: v })} /> Remote only</Space>
          <Tooltip title="By default only listings related to your target roles or skills are shown (unless you search by keyword or category)."><Space><Switch checked={all} onChange={setAll} /> Include unrelated roles</Space></Tooltip>
          <Button type="primary" icon={<SearchOutlined />} loading={loading} onClick={search}>Search</Button>
        </Space>
      </Card>
      {res?.errors?.length > 0 && <Alert type="warning" showIcon style={{ marginBottom: 16 }} message="Some sources could not be reached" description={res.errors.map((e) => `${e.source}: ${e.error}`).join(' · ')} />}
      <Card title={res ? `${res.jobs.length} matching listings` : 'Listings'} extra={res && <Typography.Text type="secondary">Stale (older than your max age) and expired listings are hidden · fetched {timeAgo(res.fetchedAt)}</Typography.Text>}>
        <List loading={loading} dataSource={res?.jobs || []} locale={{ emptyText: <Empty description="No listings match. Widen the filters, include unrelated roles, or add company boards in Settings." /> }}
          pagination={{ pageSize: 15, hideOnSinglePage: true }}
          renderItem={(j) => (
            <List.Item actions={[
              <Button key="a" type="primary" size="small" icon={<ThunderboltOutlined />} loading={busy === `a${j.id}`} onClick={() => analyze(j)}>Analyze & tailor</Button>,
              <Button key="s" size="small" icon={<BookOutlined />} loading={busy === `s${j.id}`} onClick={() => save(j)}>Save</Button>,
              <Button key="o" size="small" type="link" icon={<LinkOutlined />} href={j.url} target="_blank" rel="noreferrer">Original</Button>,
            ]}>
              <List.Item.Meta
                title={<span>{j.title} <span style={{ color: '#6B6F72', fontWeight: 400 }}>· {j.company}</span></span>}
                description={
                  <Space direction="vertical" size={6} style={{ width: '100%' }}>
                    <Space size={[4, 4]} wrap>
                      <Tooltip title={`Listing location: ${j.location}`}><span><EligibilityTag value={j.eligibility} country={j.eligibilityCountry} /></span></Tooltip>
                      {j.remote && <Tag>Remote</Tag>}
                      <span>{j.location}</span>
                      {j.salary && <Tag color="green">{j.salary}</Tag>}
                      <Tag>{j.experience}</Tag>
                      {j.deadline && <Tag color="gold">Deadline {new Date(j.deadline).toLocaleDateString()}</Tag>}
                      <span>· posted {timeAgo(j.postedAt)} · via {j.source}</span>
                    </Space>
                    {(j.relevance?.matchedRole || j.relevance?.matchedSkills?.length > 0) && (
                      <span style={{ fontSize: 13, color: '#2F7A4B' }}>Why it's here: {[j.relevance.matchedRole && `similar to your target role "${j.relevance.matchedRole}"`, j.relevance.matchedSkills?.length && `uses ${j.relevance.matchedSkills.slice(0, 4).join(', ')} from your skills`].filter(Boolean).join(' · ')}</span>
                    )}
                    {j.skills.length > 0 && <Space size={[4, 4]} wrap>{j.skills.map((s) => <Tag key={s} color={mySkills.has(s) ? 'cyan' : undefined} style={{ margin: 0 }}>{s}</Tag>)}</Space>}
                    <span style={{ color: '#6B6F72', fontSize: 13 }}>{j.snippet.slice(0, 220)}…</span>
                  </Space>
                } />
            </List.Item>
          )} />
      </Card>
    </>
  );
}
