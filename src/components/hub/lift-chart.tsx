"use client";

import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatDMY } from "@/lib/format/au";
import type { LiftPoint } from "@/lib/stats/strength";

const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

/** One lift over time: the best estimated 1 rep max from each training day. */
export function LiftChart({ name, points, height = 160 }: { name: string; points: LiftPoint[]; height?: number }) {
  if (points.length < 2) return null;
  const values = points.map((p) => p.est1rm);
  const min = Math.floor(Math.min(...values) - 2);
  const max = Math.ceil(Math.max(...values) + 2);
  return (
    <figure aria-label={`${name}: estimated one rep max over time`} className="grid gap-1">
      <div style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={points} margin={{ top: 6, right: 22, bottom: 0, left: -16 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
            <XAxis dataKey="date" tickFormatter={ddmm} stroke="var(--muted-foreground)" fontSize={11} minTickGap={28} />
            <YAxis domain={[min, max]} stroke="var(--muted-foreground)" fontSize={11} width={44} />
            <Tooltip
              contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 8, color: "var(--popover-foreground)" }}
              labelFormatter={(d) => formatDMY(String(d))}
              formatter={(v) => [`${v} kg`, "Estimated 1RM"]}
            />
            <Line type="monotone" dataKey="est1rm" stroke="var(--primary)" strokeWidth={2.5} dot={{ r: 3 }} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <table className="sr-only">
        <caption>{name}: recent sessions</caption>
        <thead>
          <tr>
            <th>Date</th>
            <th>Estimated 1RM (kg)</th>
            <th>Heaviest (kg)</th>
          </tr>
        </thead>
        <tbody>
          {points.slice(-8).map((p) => (
            <tr key={p.date}>
              <td>{formatDMY(p.date)}</td>
              <td>{p.est1rm}</td>
              <td>{p.topWeightKg}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
