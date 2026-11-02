"use client";

import { CartesianGrid, ComposedChart, Line, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis } from "recharts";
import { formatDMY } from "@/lib/format/au";
import type { SmoothedPoint } from "@/lib/progress/moving-average";

const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

/** Weight over time: faint dots for each weigh-in, a solid line for the 7-day moving average. */
export function WeightChart({ series, height = 260 }: { series: SmoothedPoint[]; height?: number }) {
  if (series.length === 0) return null;
  const values = series.flatMap((p) => [p.weightKg, p.average].filter((v): v is number => v !== null));
  const min = Math.floor(Math.min(...values) - 1);
  const max = Math.ceil(Math.max(...values) + 1);
  const recent = series.slice(-8);

  return (
    <figure aria-label="Weight over time with a 7-day moving average" className="grid gap-2">
      <div style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={series} margin={{ top: 8, right: 22, bottom: 0, left: -12 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
            <XAxis dataKey="date" tickFormatter={ddmm} stroke="var(--muted-foreground)" fontSize={12} minTickGap={24} />
            <YAxis domain={[min, max]} stroke="var(--muted-foreground)" fontSize={12} unit=" kg" width={56} />
            <Tooltip
              contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 8, color: "var(--popover-foreground)" }}
              labelFormatter={(d) => `${String(d).slice(8, 10)}/${String(d).slice(5, 7)}/${String(d).slice(0, 4)}`}
              formatter={(value, name) => [`${value} kg`, name === "average" ? "7-day average" : "Weigh-in"]}
            />
            <Scatter dataKey="weightKg" name="weightKg" fill="var(--muted-foreground)" fillOpacity={0.55} isAnimationActive={false} />
            <Line type="monotone" dataKey="average" name="average" stroke="var(--primary)" strokeWidth={3} dot={false} connectNulls isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="text-xs text-muted-foreground">Dots are individual weigh-ins; the line is the 7-day average, which smooths out day-to-day water changes.</figcaption>
      <table className="sr-only">
        <caption>Most recent weigh-ins</caption>
        <thead>
          <tr>
            <th>Date</th>
            <th>Weight (kg)</th>
            <th>7-day average (kg)</th>
          </tr>
        </thead>
        <tbody>
          {recent.map((p) => (
            <tr key={p.date}>
              <td>{formatDMY(p.date)}</td>
              <td>{p.weightKg}</td>
              <td>{p.average ?? "n/a"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
