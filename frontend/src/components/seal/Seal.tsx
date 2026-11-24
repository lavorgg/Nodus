'use client';

import { useId, useMemo } from 'react';
import { sealGeometry, type SealParams } from '@/lib/seal';
import { IN, INK, INK_2, OUT, SHEET } from '@/lib/palette';

interface SealProps {
  params: SealParams;
  size?: number;
  /** Texto central grande (ex.: "OUT"). */
  center: string;
  /** Linha pequena sob o centro (ex.: "2026"). */
  centerSub?: string;
  /** Frase repetida no anel de microtexto. */
  microtext: string;
  /** Tom do mês: define a cor da faixa do meio. */
  tone: 'in' | 'out';
  /** Desenha os fios progressivamente ao montar. */
  animate?: boolean;
  detail?: number;
  className?: string;
  title?: string;
}

const TONE = { in: IN, out: OUT } as const;

export function Seal({
  params,
  size = 280,
  center,
  centerSub,
  microtext,
  tone,
  animate = false,
  detail = 1,
  className,
  title,
}: SealProps) {
  const id = useId().replace(/:/g, '');
  const geo = useMemo(() => sealGeometry(params, size, detail), [params, size, detail]);
  const c = size / 2;
  const r = geo.textRadius;

  // Repete a frase até dar a volta completa no anel.
  const ring = useMemo(() => {
    const circumference = 2 * Math.PI * r;
    const charWidth = size * 0.0205;
    const unit = `${microtext} · `;
    const repeats = Math.max(1, Math.floor(circumference / (unit.length * charWidth)));
    return unit.repeat(repeats);
  }, [microtext, r, size]);

  const strand = (d: string, key: string, color: string, opacity: number, delay: number) => (
    <path
      key={key}
      d={d}
      fill="none"
      stroke={color}
      strokeOpacity={opacity}
      strokeWidth={size > 200 ? 0.6 : 0.5}
      pathLength={1}
      className={animate ? 'seal-strand' : undefined}
      style={animate ? { animationDelay: `${delay}ms` } : undefined}
    />
  );

  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      width={size}
      height={size}
      className={className}
      role="img"
      aria-label={title ?? `Selo do mês ${center} ${centerSub ?? ''}`}
    >
      {title ? <title>{title}</title> : null}
      <defs>
        <path id={`ring-${id}`} d={`M ${c} ${c - r} a ${r} ${r} 0 1 1 -0.01 0`} />
      </defs>

      <circle cx={c} cy={c} r={r + size * 0.022} fill="none" stroke={INK} strokeOpacity={0.55} strokeWidth={0.8} />
      <circle cx={c} cy={c} r={r - size * 0.018} fill="none" stroke={INK} strokeOpacity={0.35} strokeWidth={0.5} />

      <text
        fill={INK}
        fillOpacity={0.62}
        fontFamily="var(--font-plex-mono), monospace"
        fontSize={size * 0.026}
        letterSpacing={size * 0.0016}
      >
        <textPath href={`#ring-${id}`}>{ring.toUpperCase()}</textPath>
      </text>

      {geo.bands.map((band, b) =>
        band.map((d, s) => strand(d, `b${b}-${s}`, b === 1 ? TONE[tone] : INK, b === 1 ? 0.78 : 0.42, b * 180 + s * 40)),
      )}
      {geo.rosette.map((d, s) => strand(d, `r${s}`, INK, 0.5, 700 + s * 60))}

      <circle cx={c} cy={c} r={size * 0.085} fill={SHEET} />
      <circle cx={c} cy={c} r={size * 0.085} fill="none" stroke={INK} strokeOpacity={0.5} strokeWidth={0.6} />
      <text
        x={c}
        y={centerSub ? c + size * 0.012 : c + size * 0.03}
        textAnchor="middle"
        fill={INK}
        fontFamily="var(--font-shoulders), sans-serif"
        fontWeight={800}
        fontSize={size * 0.085}
        letterSpacing={size * 0.003}
      >
        {center.toUpperCase()}
      </text>
      {centerSub ? (
        <text
          x={c}
          y={c + size * 0.052}
          textAnchor="middle"
          fill={INK_2}
          fontFamily="var(--font-plex-mono), monospace"
          fontSize={size * 0.032}
          letterSpacing={size * 0.004}
        >
          {centerSub}
        </text>
      ) : null}

      <style>{`
        .seal-strand { stroke-dasharray: 1; stroke-dashoffset: 1; animation: seal-draw 1.8s cubic-bezier(.4,0,.2,1) forwards; }
        @keyframes seal-draw { to { stroke-dashoffset: 0; } }
        @media (prefers-reduced-motion: reduce) { .seal-strand { animation: none; stroke-dashoffset: 0; } }
      `}</style>
    </svg>
  );
}
