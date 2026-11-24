import { describe, expect, it } from 'vitest';
import { parseTheme, THEME_COOKIE, themeCookie } from './theme';

describe('tema', () => {
  it('só "light" e "dark" valem como escolha; o resto segue o sistema', () => {
    expect(parseTheme('dark')).toBe('dark');
    expect(parseTheme('light')).toBe('light');
    expect(parseTheme(undefined)).toBeNull();
    expect(parseTheme('')).toBeNull();
    expect(parseTheme('<script>')).toBeNull();
  });

  it('cookie: um ano, Lax, Secure no HTTPS; "sistema" apaga', () => {
    expect(themeCookie('dark', true)).toBe(`${THEME_COOKIE}=dark; Path=/; SameSite=Lax; Secure; Max-Age=31536000`);
    expect(themeCookie('light', false)).toBe(`${THEME_COOKIE}=light; Path=/; SameSite=Lax; Max-Age=31536000`);
    expect(themeCookie('system', true)).toBe(`${THEME_COOKIE}=; Path=/; SameSite=Lax; Secure; Max-Age=0`);
  });
});
