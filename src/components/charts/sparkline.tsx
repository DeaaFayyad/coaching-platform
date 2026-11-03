/**
 * A tiny trend line with no axes. Always paired with the numbers in text, so it is decoration for sighted users only. `fill`
 * adds a soft area under the line. Colour comes from the text colour (`text-primary`), so it follows the theme and the brand.
 */
export function Sparkline({ values, width = 88, height = 28, className, fill = false }: { values: number[]; width?: number; height?: number; className?: string; fill?: boolean }) {
  if (values.length < 2) return <span aria-hidden className="inline-block" style={{ width, height }} />;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pad = 3;
  const x = (i: number) => pad + (i / (values.length - 1)) * (width - pad * 2);
  const y = (v: number) => height - pad - ((v - min) / span) * (height - pad * 2);
  const points = values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const area = `${x(0).toFixed(1)},${height - pad} ${points} ${x(values.length - 1).toFixed(1)},${height - pad}`;
  return (
    <svg aria-hidden width={width} height={height} viewBox={`0 0 ${width} ${height}`} className={className}>
      {fill ? <polygon points={area} fill="currentColor" opacity={0.12} /> : null}
      <polyline points={points} fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={x(values.length - 1)} cy={y(values[values.length - 1])} r={2.75} fill="currentColor" />
    </svg>
  );
}
