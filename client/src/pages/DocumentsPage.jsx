import { useEffect, useState } from 'react';
import { Card, List, Button, Space, Tag, Empty, App, Popconfirm, Row, Col, Spin, Input } from 'antd';
import { PlusOutlined, CopyOutlined, DeleteOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { api } from '../api/client.js';
import { PageHeader } from '../components/common.jsx';
import { CvEditor, LetterEditor } from '../components/DocEditors.jsx';

export default function DocumentsPage({ type, title, subtitle }) {
  const { message } = App.useApp();
  const [docs, setDocs] = useState(null);
  const [sel, setSel] = useState(null);
  const [q, setQ] = useState('');
  const load = async (selectId) => {
    const d = await api(`/documents?type=${type}`);
    setDocs(d.documents);
    const id = selectId || sel?._id || d.documents[0]?._id;
    if (id) setSel((await api(`/documents/${id}`)).document); else setSel(null);
  };
  useEffect(() => { load(); }, [type]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = async (id) => setSel((await api(`/documents/${id}`)).document);
  const create = async () => { try { const d = await api('/documents', { method: 'POST', body: { type, name: type === 'cv' ? 'General CV' : 'General cover letter', content: undefined } }); load(d.document._id); message.success(type === 'cv' ? 'General CV created from your profile' : 'Blank cover letter created'); } catch (e) { message.error(e.message); } };
  const dup = async () => { const d = await api(`/documents/${sel._id}/duplicate`, { method: 'POST' }); load(d.document._id); };
  const del = async () => { try { await api(`/documents/${sel._id}`, { method: 'DELETE' }); setSel(null); load(); } catch (e) { message.error(e.message); } };

  const shown = (docs || []).filter((d) => !q || d.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <PageHeader title={title} subtitle={subtitle} extra={<Button type="primary" icon={<PlusOutlined />} onClick={create}>{type === 'cv' ? 'New general CV from profile' : 'New cover letter'}</Button>} />
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={8}>
          <Card title={`Versions (${docs?.length ?? 0})`} styles={{ body: { padding: 8 } }}>
            <Input.Search placeholder="Search" allowClear onChange={(e) => setQ(e.target.value)} style={{ margin: 8, width: 'calc(100% - 16px)' }} />
            {!docs ? <Spin style={{ margin: 24 }} /> : shown.length ? (
              <List dataSource={shown} renderItem={(d) => (
                <List.Item onClick={() => pick(d._id)} style={{ cursor: 'pointer', padding: '10px 12px', borderRadius: 10, background: sel?._id === d._id ? '#E7EFE8' : undefined }}>
                  <List.Item.Meta title={<span>{d.name} <Tag>v{d.version}</Tag></span>} description={<span>{d.jobId ? 'Tailored' : 'General'} · {d.edited ? 'edited ' : ''}{dayjs(d.updatedAt).format('D MMM YYYY')}</span>} />
                </List.Item>
              )} />
            ) : <Empty description={type === 'cv' ? 'No CVs yet' : 'No cover letters yet'} />}
          </Card>
        </Col>
        <Col xs={24} lg={16}>
          {sel ? (
            <Card extra={<Space><Button icon={<CopyOutlined />} onClick={dup}>Duplicate</Button><Popconfirm title="Delete this version?" onConfirm={del}><Button danger icon={<DeleteOutlined />} /></Popconfirm></Space>} title="Edit">
              {type === 'cv'
                ? <CvEditor doc={sel} onSaved={(d) => { setSel(d); load(d._id); }} />
                : <LetterEditor doc={sel} onSaved={(d) => { setSel(d); load(d._id); }} />}
            </Card>
          ) : <Card><Empty description="Select or create a document" /></Card>}
        </Col>
      </Row>
    </>
  );
}
