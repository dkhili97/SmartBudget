// The SmartBudget mark: a 50/30/20 ring on a deep green tile.
// Same geometry as scripts/gen-icons.mjs (keep both in sync).

export function arc(cx: number, cy: number, r: number, a0: number, a1: number): string {
  const rad = (a: number) => ((a - 90) * Math.PI) / 180;
  const x0 = cx + r * Math.cos(rad(a0));
  const y0 = cy + r * Math.sin(rad(a0));
  const x1 = cx + r * Math.cos(rad(a1));
  const y1 = cy + r * Math.sin(rad(a1));
  const large = a1 - a0 > 180 ? 1 : 0;
  return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}

const GAP = 9;
export const LOGO_SEGMENTS = [
  { from: 0, to: 180, color: '#FFFFFF' },
  { from: 180, to: 288, color: '#A9E4C6' },
  { from: 288, to: 360, color: '#F2C14E' },
];

export function LogoMark({ size = 40, tile = true }: { size?: number; tile?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
      {tile && (
        <>
          <defs>
            <linearGradient id="sb-tile" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#1B6B48" />
              <stop offset="1" stopColor="#0F4A32" />
            </linearGradient>
          </defs>
          <rect width="100" height="100" rx="24" fill="url(#sb-tile)" />
        </>
      )}
      {LOGO_SEGMENTS.map((s) => (
        <path
          key={s.from}
          d={arc(50, 50, 25, s.from + GAP / 2, s.to - GAP / 2)}
          stroke={tile ? s.color : s.from === 0 ? 'var(--accent)' : s.color}
          strokeWidth="14"
          fill="none"
          strokeLinecap="butt"
        />
      ))}
    </svg>
  );
}
