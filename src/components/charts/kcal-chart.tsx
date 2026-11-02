"use client";

import { Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export interface KcalPoint {
  label: string;
  kcal: number | null;
  target: number | null;
}

/** A week of daily calories against the target in force each day. */
export function KcalChart({ data, height = 240 }: { data: KcalPoint[]; height?: number }) {
  return (
    <figure aria-label="Daily calories against target" className="grid gap-2">
      <div style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 8, right: 22, bottom: 0, left: -8 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
            <XAxis dataKey="label" stroke="var(--muted-foreground)" fontSize={12} />
            <YAxis stroke="var(--muted-foreground)" fontSize={12} width={48} />
            <Tooltip
              contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 8, color: "var(--popover-foreground)" }}
              formatter={(value, name) => [`${new Intl.NumberFormat("en-AU").format(Number(value))} kcal`, name === "kcal" ? "Eaten" : "Target"]}
            />
            <Bar dataKey="kcal" name="kcal" fill="var(--primary)" radius={[4, 4, 0, 0]} maxBarSize={36} isAnimationActive={false} />
            <Line type="stepAfter" dataKey="target" name="target" stroke="var(--muted-foreground)" strokeDasharray="5 4" strokeWidth={2} dot={false} connectNulls isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="text-xs text-muted-foreground">Bars are calories eaten; the dashed line is the target for that day.</figcaption>
      <table className="sr-only">
        <caption>Daily calories</caption>
        <thead>
          <tr>
            <th>Day</th>
            <th>Eaten (kcal)</th>
            <th>Target (kcal)</th>
          </tr>
        </thead>
        <tbody>
          {data.map((d) => (
            <tr key={d.label}>
              <td>{d.label}</td>
              <td>{d.kcal ?? "not logged"}</td>
              <td>{d.target ?? "none"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
