import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import manifest from '@/app/manifest';

/** Largura e altura lidas do cabeçalho IHDR do PNG. */
function pngSize(file: string): { width: number; height: number; alpha: boolean } {
  const buf = readFileSync(file);
  expect(buf.subarray(1, 4).toString('latin1')).toBe('PNG');
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), alpha: buf[25] === 6 };
}

const root = path.resolve(import.meta.dirname, '../..');
const m = manifest();

describe('PWA instalável', () => {
  it('tem o mínimo que Android e iOS exigem para instalar', () => {
    expect(m.name).toBeTruthy();
    expect(m.short_name!.length).toBeLessThanOrEqual(12); // cabe sob o ícone na tela inicial
    expect(m.display).toBe('standalone');
    expect(m.start_url).toBe('/fita');
    const sizes = m.icons!.map((i) => i.sizes);
    expect(sizes).toContain('192x192');
    expect(sizes).toContain('512x512');
    expect(m.icons!.some((i) => i.purpose === 'maskable')).toBe(true);
  });

  it.each(manifest().icons!.map((i) => [i.src, i.sizes] as const))('%s existe e tem %s', (src, sizes) => {
    const { width, height } = pngSize(path.join(root, 'public', src));
    expect(`${width}x${height}`).toBe(sizes);
  });

  it('ícone do iOS: 180 px e sem transparência (o iOS pinta transparente de preto)', () => {
    const s = pngSize(path.join(root, 'src/app/apple-icon.png'));
    expect([s.width, s.height, s.alpha]).toEqual([180, 180, false]);
  });

  it('cor do tema igual ao fundo das telas', () => {
    const css = readFileSync(path.join(root, 'src/app/globals.css'), 'utf8');
    const paper = /--color-paper:\s*(#[0-9a-f]{6})/i.exec(css)![1];
    expect(m.theme_color).toBe(paper);
    expect(m.background_color).toBe(paper);
  });
});
