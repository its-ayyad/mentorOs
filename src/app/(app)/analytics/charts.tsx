"use client";

import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const axis = { stroke: "var(--muted)", fontSize: 11, tickLine: false, axisLine: false } as const;
const tooltipStyle = {
  contentStyle: { background: "var(--card)", border: "1px solid var(--line)", borderRadius: 8, fontSize: 12, color: "var(--fg)" },
  labelStyle: { color: "var(--muted)" },
  cursor: { fill: "var(--soft)" },
};

function TableView({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <details className="mt-2 text-xs">
      <summary className="text-accent">Show data table</summary>
      <div className="mt-2 max-h-60 overflow-auto">
        <table className="w-full">
          <thead className="text-left text-muted"><tr>{head.map((h) => <th key={h} className="py-1 font-medium">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-line tabular-nums">{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className="py-1">{c}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </details>
  );
}

export function StudyChart({ data }: { data: { label: string; minutes: number }[] }) {
  return (
    <>
      <div className="h-56" role="img" aria-label="Study minutes per day, last 30 days">
        <ResponsiveContainer>
          <BarChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }} barCategoryGap={2}>
            <CartesianGrid vertical={false} stroke="var(--line)" />
            <XAxis dataKey="label" {...axis} interval={4} />
            <YAxis {...axis} allowDecimals={false} />
            <Tooltip {...tooltipStyle} formatter={(v) => [`${v} min`, "Study time"]} />
            <Bar dataKey="minutes" fill="var(--series-1)" radius={[4, 4, 0, 0]} maxBarSize={18} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <TableView head={["Day", "Minutes"]} rows={data.map((d) => [d.label, d.minutes])} />
    </>
  );
}

export function ProblemsChart({ data }: { data: { label: string; independent: number; assisted: number }[] }) {
  return (
    <>
      <div className="h-56" role="img" aria-label="Problems attempted per week, independent versus with help">
        <ResponsiveContainer>
          <BarChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--line)" />
            <XAxis dataKey="label" {...axis} />
            <YAxis {...axis} allowDecimals={false} />
            <Tooltip {...tooltipStyle} />
            <Legend wrapperStyle={{ fontSize: 12, color: "var(--fg)" }} iconType="circle" />
            <Bar dataKey="independent" name="Solved alone, no hints" stackId="a" fill="var(--series-1)" stroke="var(--card)" strokeWidth={2} maxBarSize={28} />
            <Bar dataKey="assisted" name="With help / unsolved" stackId="a" fill="var(--series-2)" stroke="var(--card)" strokeWidth={2} radius={[4, 4, 0, 0]} maxBarSize={28} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <TableView head={["Week of", "Alone", "With help / unsolved"]} rows={data.map((d) => [d.label, d.independent, d.assisted])} />
    </>
  );
}

export function SkillsChart({ data }: { data: { name: string; self: number | null; demonstrated: number | null }[] }) {
  return (
    <>
      <div style={{ height: Math.max(160, data.length * 34) }} role="img" aria-label="Self-reported versus demonstrated skill levels">
        <ResponsiveContainer>
          <BarChart data={data} layout="vertical" margin={{ top: 4, right: 12, left: 8, bottom: 0 }} barGap={2}>
            <CartesianGrid horizontal={false} stroke="var(--line)" />
            <XAxis type="number" domain={[0, 5]} ticks={[0, 1, 2, 3, 4, 5]} {...axis} />
            <YAxis type="category" dataKey="name" width={150} {...axis} />
            <Tooltip {...tooltipStyle} />
            <Legend wrapperStyle={{ fontSize: 12, color: "var(--fg)" }} iconType="circle" />
            <Bar dataKey="self" name="Self-reported" fill="var(--series-2)" radius={[0, 4, 4, 0]} maxBarSize={10} />
            <Bar dataKey="demonstrated" name="Demonstrated" fill="var(--series-1)" radius={[0, 4, 4, 0]} maxBarSize={10} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <TableView head={["Skill", "Self", "Demonstrated"]} rows={data.map((d) => [d.name, d.self ?? "—", d.demonstrated ?? "—"])} />
    </>
  );
}
