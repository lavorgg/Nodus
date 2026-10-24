/**
 * Selo do mês — geometria de guilloché.
 *
 * Guilloché é o padrão de linhas entrelaçadas impresso em cédulas e cheques
 * para dificultar falsificação. Aqui ele é gerado a partir dos números do
 * mês, então cada mês tem um selo único e o desenho "conta" algo:
 *   - lóbulos      ← quantidade de lançamentos (mês movimentado = mais pétalas)
 *   - amplitude    ← taxa de poupança (sobrou mais = faixas mais abertas)
 *   - turbulência  ← mês no vermelho deixa a modulação mais nervosa
 *   - rotação      ← o próprio mês (meses vizinhos não ficam idênticos)
 *
 * Função pura que devolve strings de path SVG. Memoize no componente.
 */

export interface SealParams {
  lobes: number;
  amplitude: number; // 0.7 – 1.3
  turbulence: number; // 2 – 9
  rotation: number; // radianos
}

export interface SealInput {
  month: string;
  transactionCount: number;
  savingsRate: number | null;
  netCents: number;
}

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

export function sealParams(input: SealInput): SealParams {
  const rate = input.savingsRate ?? 0;
  const clamped = Math.max(-0.6, Math.min(0.6, rate));
  return {
    lobes: 6 + (input.transactionCount % 7),
    amplitude: 1 + clamped * 0.5,
    turbulence: input.netCents < 0 ? 7 : 3,
    rotation: hash(input.month) * Math.PI * 2,
  };
}

const TAU = Math.PI * 2;

function pathFrom(points: [number, number][]): string {
  let d = '';
  for (let i = 0; i < points.length; i += 1) {
    const [x, y] = points[i]!;
    d += `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  return `${d}Z`;
}

export interface SealGeometry {
  /** Faixas entrelaçadas (cada faixa = vários fios defasados). */
  bands: string[][];
  /** Roseta central. */
  rosette: string[];
  /** Raio do anel de microtexto. */
  textRadius: number;
}

/** Geometria num quadrado de `size` px, centrada. */
export function sealGeometry(p: SealParams, size: number, detail = 1): SealGeometry {
  const c = size / 2;
  const steps = Math.round(220 * detail);
  const strands = 8;

  const curve = (radius: (t: number) => number): string => {
    const pts: [number, number][] = [];
    for (let i = 0; i < steps; i += 1) {
      const t = (i / steps) * TAU;
      const r = radius(t);
      pts.push([c + r * Math.cos(t + p.rotation), c + r * Math.sin(t + p.rotation)]);
    }
    return pathFrom(pts);
  };

  // Três faixas concêntricas, de fora para dentro.
  const bandSpecs = [
    { base: 0.405, amp: 0.028, k: p.lobes * 3 },
    { base: 0.315, amp: 0.045, k: p.lobes * 2 },
    { base: 0.225, amp: 0.05, k: p.lobes },
  ];

  const bands = bandSpecs.map((spec) =>
    Array.from({ length: strands }, (_, s) => {
      const phase = (s / strands) * Math.PI;
      return curve((t) => {
        const wave = Math.sin(spec.k * t + phase);
        const mod = 1 + 0.32 * Math.sin(p.turbulence * t - phase * 2);
        return size * (spec.base + spec.amp * p.amplitude * wave * mod);
      });
    }),
  );

  // Roseta central: pétalas de rodônea sobrepostas.
  const rosette = Array.from({ length: 5 }, (_, s) => {
    const phase = (s / 5) * Math.PI;
    return curve((t) => size * (0.045 + 0.09 * Math.abs(Math.sin((p.lobes / 2) * t + phase))));
  });

  return { bands, rosette, textRadius: size * 0.468 };
}
