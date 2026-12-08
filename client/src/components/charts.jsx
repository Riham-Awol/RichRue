// Single-series charts (one validated sage hue; no legend needed). Hover tooltips on every mark.
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Cell } from 'recharts';
import { colors } from '../theme.js';

const tipStyle = { borderRadius: 10, border: '1px solid #E6E1D6', boxShadow: '0 4px 16px rgba(0,0,0,.08)', fontSize: 13 };
const axis = { stroke: '#9A9EA1', fontSize: 12, tickLine: false, axisLine: { stroke: colors.grid } };

export function StatusBarChart({ data }) {
  const rows = Object.entries(data || {}).map(([status, count]) => ({ status, count }));
  return (
    <ResponsiveContainer width="100%" height={Math.max(220, rows.length * 30)}>
      <BarChart data={rows} layout="vertical" margin={{ left: 8, right: 24, top: 4, bottom: 4 }} barCategoryGap={6}>
        <CartesianGrid horizontal={false} stroke={colors.grid} />
        <XAxis type="number" allowDecimals={false} {...axis} />
        <YAxis type="category" dataKey="status" width={104} {...axis} axisLine={false} />
        <Tooltip cursor={{ fill: 'rgba(79,122,92,0.08)' }} contentStyle={tipStyle} formatter={(v) => [v, 'Applications']} />
        <Bar dataKey="count" fill={colors.chart} radius={[0, 4, 4, 0]} maxBarSize={18} animationDuration={500} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function WeeklyChart({ data }) {
  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={data || []} margin={{ left: -16, right: 8, top: 8, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke={colors.grid} />
        <XAxis dataKey="week" minTickGap={18} tickFormatter={(w) => new Date(w).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} {...axis} />
        <YAxis allowDecimals={false} {...axis} axisLine={false} />
        <Tooltip cursor={{ fill: 'rgba(79,122,92,0.08)' }} contentStyle={tipStyle} labelFormatter={(w) => `Week of ${new Date(w).toLocaleDateString()}`} formatter={(v) => [v, 'Applications submitted']} />
        <Bar dataKey="applied" fill={colors.chart} radius={[4, 4, 0, 0]} maxBarSize={22} animationDuration={500} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function BreakdownChart({ breakdown }) {
  const rows = Object.values(breakdown || {}).map((b) => ({ label: `${b.label} (${b.weight}%)`, score: b.score }));
  return (
    <ResponsiveContainer width="100%" height={rows.length * 34 + 20}>
      <BarChart data={rows} layout="vertical" margin={{ left: 8, right: 36, top: 0, bottom: 0 }}>
        <CartesianGrid horizontal={false} stroke={colors.grid} />
        <XAxis type="number" domain={[0, 100]} {...axis} />
        <YAxis type="category" dataKey="label" width={190} {...axis} axisLine={false} />
        <Tooltip cursor={{ fill: 'rgba(79,122,92,0.08)' }} contentStyle={tipStyle} formatter={(v) => [`${v} / 100`, 'Score']} />
        <Bar dataKey="score" radius={[0, 4, 4, 0]} maxBarSize={16} animationDuration={500} label={{ position: 'right', fill: colors.charcoal, fontSize: 12 }}>
          {rows.map((r) => <Cell key={r.label} fill={colors.chart} />)}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

/** One daily series as thin bars (used as small multiples in the admin overview). */
export function DailyChart({ data, label, height = 150 }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data || []} margin={{ left: -24, right: 14, top: 6, bottom: 0 }} barCategoryGap={2}>
        <CartesianGrid vertical={false} stroke={colors.grid} />
        <XAxis dataKey="day" minTickGap={28} tickFormatter={(d) => new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} {...axis} />
        <YAxis allowDecimals={false} {...axis} axisLine={false} width={40} />
        <Tooltip cursor={{ fill: 'rgba(79,122,92,0.08)' }} contentStyle={tipStyle} labelFormatter={(d) => new Date(d).toLocaleDateString()} formatter={(v) => [v, label]} />
        <Bar dataKey="count" fill={colors.chart} radius={[3, 3, 0, 0]} maxBarSize={12} animationDuration={500} />
      </BarChart>
    </ResponsiveContainer>
  );
}
