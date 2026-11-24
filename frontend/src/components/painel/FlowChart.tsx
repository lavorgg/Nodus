'use client';

import { useEffect, useState } from 'react';
import { ResponsiveContainer, Sankey, Tooltip, type SankeyLinkProps, type SankeyNodeProps } from 'recharts';
import { formatBRL, formatPlain } from '@/lib/money';
import { INK, INK_2, paint } from '@/lib/palette';
import type { FlowNode, Overview } from '@/lib/types';
import { ChartCard, TooltipBox } from './ChartCard';

type NodeDatum = { name: string; color: string; role: FlowNode['role']; valueCents: number };

/**
 * Fluxo do mês (Sankey): de onde veio → para onde foi. Toda faixa é rotulada
 * com nome e valor, então a cor da categoria é só reforço, nunca a identidade.
 */
export function FlowChart({ overview }: { overview: Overview }) {
  const flow = overview.flow;
  const [hover, setHover] = useState<number | null>(null);
  // Só monta o Sankey quando há largura para ele (montá-lo escondido gera
  // medições 0×0 no Recharts e trabalho jogado fora no celular).
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 640px)');
    const update = () => setWide(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  if (!flow) {
    return (
      <ChartCard title="Fluxo do mês" subtitle="De onde veio e para onde foi o dinheiro">
        <p className="py-16 text-center text-sm text-ink-3">Nenhum lançamento neste mês.</p>
      </ChartCard>
    );
  }

  const data = {
    nodes: flow.nodes.map((n) => ({ ...n })),
    links: flow.links.map((l) => ({ source: l.source, target: l.target, value: l.valueCents })),
  };
  const sinkCount = flow.nodes.filter((n) => n.role !== 'source' && n.role !== 'deficit' && n.role !== 'hub').length;
  const height = Math.max(300, sinkCount * 46);

  const Node = (props: SankeyNodeProps) => {
    const { x, y, width, height: h, payload } = props;
    const node = payload as unknown as NodeDatum & { value: number };
    const isLeft = node.role === 'source' || node.role === 'deficit';
    const isHub = node.role === 'hub';
    const tx = isHub ? x + width / 2 : isLeft ? x + width + 8 : x - 8;
    const anchor = isHub ? 'middle' : isLeft ? 'start' : 'end';
    const ty = isHub ? y - 10 : y + h / 2;
    return (
      <g>
        <rect x={x} y={y} width={width} height={Math.max(h, 2)} rx={2} fill={paint(node.color)} />
        <text x={tx} y={ty} textAnchor={anchor} dominantBaseline={isHub ? 'auto' : 'middle'} fontSize={12}>
          <tspan fill={INK} fontWeight={600}>
            {isHub ? 'Mês' : node.name}
          </tspan>
          {!isHub ? (
            <tspan fill={INK_2} fontFamily="var(--font-plex-mono)" dx={6}>
              {formatPlain(node.value)}
            </tspan>
          ) : null}
        </text>
      </g>
    );
  };

  const Link = (props: SankeyLinkProps) => {
    const { sourceX, targetX, sourceY, targetY, sourceControlX, targetControlX, linkWidth, index, payload } = props;
    const src = payload.source as unknown as NodeDatum;
    const tgt = payload.target as unknown as NodeDatum;
    const color = paint(src.role === 'hub' ? tgt.color : src.color);
    const active = hover === null || hover === index;
    return (
      <path
        d={`M${sourceX},${sourceY} C${sourceControlX},${sourceY} ${targetControlX},${targetY} ${targetX},${targetY}`}
        fill="none"
        stroke={color}
        strokeWidth={Math.max(linkWidth, 1)}
        strokeOpacity={active ? 0.28 : 0.08}
        onMouseEnter={() => setHover(index)}
        onMouseLeave={() => setHover(null)}
        style={{ transition: 'stroke-opacity .15s' }}
      />
    );
  };

  return (
    <ChartCard
      title="Fluxo do mês"
      subtitle="De onde veio e para onde foi cada real"
      table={{
        columns: ['De', 'Para', 'Valor'],
        numeric: [2],
        rows: flow.links.map((l) => [flow.nodes[l.source]?.name ?? '', flow.nodes[l.target]?.name ?? '', formatPlain(l.valueCents)]),
      }}
    >
      {!wide ? <MobileFlow flow={flow} /> : null}
      {wide ? (
      <div style={{ height }}>
        <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 600, height: 280 }}>
          <Sankey
            data={data}
            node={Node}
            link={Link}
            nodeWidth={10}
            nodePadding={22}
            linkCurvature={0.55}
            iterations={64}
            margin={{ top: 24, right: 150, bottom: 8, left: 150 }}
          >
            <Tooltip
              content={({ active, payload }) => {
                const item = payload?.[0]?.payload as { payload?: { source?: NodeDatum; target?: NodeDatum; value?: number; name?: string } } | undefined;
                const p = item?.payload;
                if (!active || !p) return null;
                if (p.source && p.target) {
                  return <TooltipBox title={`${p.source.name} → ${p.target.name}`} rows={[{ label: 'Valor', value: formatBRL(p.value ?? 0) }]} />;
                }
                return <TooltipBox title={p.name ?? ''} rows={[{ label: 'Total', value: formatBRL(p.value ?? 0) }]} />;
              }}
            />
          </Sankey>
        </ResponsiveContainer>
      </div>
      ) : null}
    </ChartCard>
  );
}

/** Abaixo de 640px o Sankey não cabe (os rótulos laterais comem a largura): barras de proporção. */
function MobileFlow({ flow }: { flow: NonNullable<Overview['flow']> }) {
  const outs = flow.nodes.filter((n) => n.role === 'sink' || n.role === 'saving');
  const total = outs.reduce((a, n) => a + n.valueCents, 0) || 1;
  const ins = flow.nodes.filter((n) => n.role === 'source' || n.role === 'deficit');
  return (
    <div className="space-y-4">
      <p className="text-xs text-ink-3">
        Entrou de: {ins.map((n) => `${n.name} (${formatPlain(n.valueCents)})`).join(' · ')}
      </p>
      <ul className="space-y-2.5">
        {outs.map((n) => (
          <li key={n.name}>
            <div className="mb-1 flex justify-between text-[13px]">
              <span className="font-medium">{n.name}</span>
              <span className="font-mono text-ink-2">{formatPlain(n.valueCents)}</span>
            </div>
            <div className="h-1.5 rounded-full bg-rule-2">
              <div className="h-full rounded-full" style={{ width: `${(n.valueCents / total) * 100}%`, background: paint(n.color) }} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
