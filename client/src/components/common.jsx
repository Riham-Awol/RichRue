import { useState } from 'react';
import { Button, Tag, Tooltip, App } from 'antd';
import { CopyOutlined, CheckOutlined } from '@ant-design/icons';
import { copyText } from '../api/client.js';

export function PageHeader({ title, subtitle, extra }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12, flexWrap: 'wrap', margin: '8px 0 20px' }}>
      <div>
        <h1 className="am-page-title">{title}</h1>
        {subtitle && <p className="am-sub">{subtitle}</p>}
      </div>
      {extra && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{extra}</div>}
    </div>
  );
}

export function CopyButton({ text, label, size = 'small', type = 'default', block }) {
  const [done, setDone] = useState(false);
  const { message } = App.useApp();
  const onClick = async () => {
    if (!text) { message.warning('Nothing to copy yet'); return; }
    if (await copyText(text)) { setDone(true); setTimeout(() => setDone(false), 1500); } else message.error('Copy failed – select the text manually');
  };
  return (
    <Tooltip title={done ? 'Copied' : 'Copy'}>
      <Button size={size} type={type} block={block} icon={done ? <CheckOutlined /> : <CopyOutlined />} onClick={onClick} aria-label={label || 'Copy'}>{label}</Button>
    </Tooltip>
  );
}

const STATUS_COLORS = {
  Saved: 'default', Preparing: 'gold', 'Ready to Apply': 'cyan', Applied: 'blue', Assessment: 'purple',
  Interview: 'geekblue', Rejected: 'red', Offer: 'green', Withdrawn: 'default',
};
export const StatusTag = ({ status }) => <Tag color={STATUS_COLORS[status] || 'default'} style={{ marginInlineEnd: 0 }}>{status}</Tag>;

export function matchColor(score) {
  if (score == null) return '#6B6F72';
  return score >= 75 ? '#2F7A4B' : score >= 60 ? '#4F7A5C' : score >= 45 ? '#9A6B12' : '#A3452F';
}
export function RecTag({ rec }) {
  const c = { 'Strong Match': 'green', 'Good Match': 'cyan', 'Possible Match': 'gold', 'Low Match': 'volcano' }[rec];
  return rec ? <Tag color={c}>{rec}</Tag> : null;
}
export const ScorePill = ({ score }) => (score == null ? <span style={{ color: '#6B6F72' }}>–</span> : (
  <span style={{ fontWeight: 650, color: matchColor(score), fontVariantNumeric: 'tabular-nums' }}>{score}%</span>
));

const ELIG_STYLE = { yes: ['green', 'Open to applicants in'], likely: ['cyan', 'Probably open to applicants in'], no: ['orange', 'May not accept applicants in'], unknown: ['default', 'Eligibility not stated for'] };
/** Whether a job accepts applicants from the signed-in user's country (computed per user on the server). */
export function EligibilityTag({ value, country }) {
  const [color, label] = ELIG_STYLE[value] || ELIG_STYLE.unknown;
  if (!country) return <Tag color="default">Add your country to check eligibility</Tag>;
  return <Tag color={color}>{label} {country}</Tag>;
}

export function timeAgo(d) {
  if (!d) return '';
  const days = Math.floor((Date.now() - new Date(d).getTime()) / 86400000);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 30) return `${days} days ago`;
  return new Date(d).toLocaleDateString();
}
