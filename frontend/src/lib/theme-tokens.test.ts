import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { NEUTRAL, PALETTE } from './palette';

/**
 * Guarda das cores dos dois temas, lidas do próprio globals.css: mudar uma cor
 * sem manter o contraste quebra este teste, não a tela de alguém.
 * (A paleta de categorias escura também passou no validador de daltonismo do
 * método de dataviz: faixa de L, croma, ΔE CVD ≥ 12,6, visão normal ≥ 19,1.)
 */
const css = readFileSync(path.resolve(__dirname, '../app/globals.css'), 'utf8');

function block(selectorRe: RegExp): Record<string, string> {
  const m = selectorRe.exec(css);
  if (!m) throw new Error(`bloco não encontrado: ${selectorRe}`);
  const start = css.indexOf('{', m.index) + 1;
  const end = css.indexOf('}', start);
  const out: Record<string, string> = {};
  for (const d of css.slice(start, end).matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out[d[1]!] = d[2]!.trim().toLowerCase();
  return out;
}

const theme = block(/@theme\s*\{/);
const lightRoot = block(/:root\s*\{\s*color-scheme:\s*light/);
const dark = block(/:root\[data-theme='dark'\]\s*\{/);
const darkSystem = block(/:root:not\(\[data-theme='light'\]\)\s*\{/);
const light = { ...theme, ...lightRoot };

const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
};

// [texto, fundo, mínimo WCAG]
const PAIRS: [string, string, number][] = [
  ['ink', 'paper', 7], ['ink', 'sheet', 7], ['ink', 'rule-2', 7],
  ['ink-2', 'paper', 4.5], ['ink-2', 'sheet', 4.5], ['ink-2', 'rule-2', 4.5],
  ['ink-3', 'paper', 4.5], ['ink-3', 'sheet', 4.5], ['ink-3', 'rule-2', 4.5],
  ['in', 'sheet', 4.5], ['in', 'paper', 4.5], ['in', 'in-soft', 4.5],
  ['out', 'sheet', 4.5], ['out', 'paper', 4.5], ['out', 'out-soft', 4.5],
  ['accent', 'sheet', 4.5], ['accent', 'paper', 4.5], ['accent', 'accent-soft', 4.5],
  ['paper', 'ink', 4.5], ['sheet', 'ink', 4.5], ['on-out', 'out', 4.5],
];

describe('tema escuro no CSS', () => {
  it('o bloco escolhido e o do sistema são idênticos', () => {
    expect(Object.keys(dark).length).toBeGreaterThan(30);
    expect(darkSystem).toEqual(dark);
  });

  it('todo token de cor do claro tem valor no escuro', () => {
    const colorTokens = Object.keys(light).filter((k) => k.startsWith('--color-') || k.startsWith('--heat-'));
    expect(colorTokens.filter((k) => !(k in dark))).toEqual([]);
  });

  for (const [mode, t] of [
    ['claro', light],
    ['escuro', dark],
  ] as const) {
    it(`contraste WCAG dos textos e fundos (${mode})`, () => {
      const failures = PAIRS.map(([fg, bg, min]) => [fg, bg, ratio(t[`--color-${fg}`]!, t[`--color-${bg}`]!), min] as const).filter(
        ([, , r, min]) => r < min,
      );
      expect(failures).toEqual([]);
    });
  }

  it('cada cor da paleta de categorias tem o passo escuro, com contraste de marca (≥ 3:1)', () => {
    for (const hex of [...PALETTE, NEUTRAL]) {
      const darkHex = dark[`--c-${hex.slice(1).toLowerCase()}`];
      expect(darkHex, hex).toMatch(/^#[0-9a-f]{6}$/);
      expect(ratio(hex.toLowerCase(), light['--color-sheet']!), `${hex} no claro`).toBeGreaterThanOrEqual(3);
      expect(ratio(darkHex!, dark['--color-sheet']!), `${darkHex} no escuro`).toBeGreaterThanOrEqual(3);
    }
  });

  it('cores de dados fixas do servidor (fluxo, grupo "todas") seguem os tokens do escuro', () => {
    expect(dark['--c-142028']).toBe(dark['--color-ink']);
    expect(dark['--c-4a5a60']).toBe(dark['--color-ink-2']);
    expect(dark['--c-1d6b4f']).toBe(dark['--color-in']);
    expect(dark['--c-b4372b']).toBe(dark['--color-out']);
  });

  it('calendário: escala de uma matiz, luminosidade monotônica e degraus visíveis nos dois temas', () => {
    for (const [mode, t, dir] of [
      ['claro', light, -1],
      ['escuro', dark, 1],
    ] as const) {
      const ramp = [0, 1, 2, 3, 4, 5].map((i) => t[`--heat-${i}`]!);
      for (let i = 1; i < ramp.length; i += 1) {
        // Claro: do claro ao escuro; escuro: inverte (dia mais caro = mais claro).
        expect(Math.sign(lum(ramp[i]!) - lum(ramp[i - 1]!)), `${mode} degrau ${i}`).toBe(dir);
        expect(ratio(ramp[i]!, ramp[i - 1]!), `${mode} degrau ${i}`).toBeGreaterThanOrEqual(1.4);
      }
    }
  });
});
