import { describe, expect, it } from 'vitest';
import { apiBase, clientIp, isPrivateHost, sameOrigin } from './bff';

const h = (values: Record<string, string>) => new Headers(values);

describe('proxy /api: destino', () => {
  it('em produção, API fora da rede privada só por HTTPS', () => {
    expect(apiBase({ NODE_ENV: 'production', API_URL: 'http://api.exemplo.com' })).toBeNull();
    expect(apiBase({ NODE_ENV: 'production', API_URL: 'https://api.exemplo.com/' })).toBe('https://api.exemplo.com');
    expect(apiBase({ NODE_ENV: 'production', API_URL: 'http://api:3333' })).toBe('http://api:3333');
    expect(apiBase({ NODE_ENV: 'production', API_URL: 'http://10.0.0.5:3333' })).toBe('http://10.0.0.5:3333');
    expect(apiBase({ NODE_ENV: 'development', API_URL: 'http://api.exemplo.com' })).toBe('http://api.exemplo.com');
    expect(apiBase({ API_URL: 'não é url' })).toBeNull();
  });

  it('reconhece hosts privados', () => {
    for (const host of ['localhost', 'api', '127.0.0.1', '10.1.2.3', '192.168.0.9', '172.20.1.1', 'db.internal']) {
      expect(isPrivateHost(host)).toBe(true);
    }
    for (const host of ['8.8.8.8', '172.32.0.1', 'exemplo.com', '100.64.0.1']) expect(isPrivateHost(host)).toBe(false);
  });
});

describe('proxy /api: IP do cliente', () => {
  it('na Vercel usa x-real-ip (escrito pela borda)', () => {
    expect(clientIp(h({ 'x-real-ip': '203.0.113.9', 'x-forwarded-for': '1.1.1.1' }), { VERCEL: '1' })).toBe('203.0.113.9');
  });
  it('CLIENT_IP_HEADER manda (proxy reverso próprio)', () => {
    expect(clientIp(h({ 'cf-connecting-ip': '198.51.100.4', 'x-forwarded-for': '1.1.1.1' }), { CLIENT_IP_HEADER: 'CF-Connecting-IP' })).toBe('198.51.100.4');
  });
  it('sem configuração, cai no 1º X-Forwarded-For', () => {
    expect(clientIp(h({ 'x-forwarded-for': '192.0.2.1, 10.0.0.1' }), {})).toBe('192.0.2.1');
    expect(clientIp(h({}), {})).toBeUndefined();
  });
});

describe('proxy /api: mesma origem (CSRF)', () => {
  it('Fetch Metadata: só same-origin e navegação direta', () => {
    expect(sameOrigin(h({ 'sec-fetch-site': 'same-origin' }))).toBe(true);
    expect(sameOrigin(h({ 'sec-fetch-site': 'none' }))).toBe(true);
    expect(sameOrigin(h({ 'sec-fetch-site': 'same-site' }))).toBe(false);
    expect(sameOrigin(h({ 'sec-fetch-site': 'cross-site' }))).toBe(false);
  });
  it('sem Fetch Metadata, compara Origin com o host', () => {
    expect(sameOrigin(h({ origin: 'https://nodus.app', host: 'nodus.app' }))).toBe(true);
    expect(sameOrigin(h({ origin: 'https://evil.example', host: 'nodus.app' }))).toBe(false);
    expect(sameOrigin(h({ origin: 'null', host: 'nodus.app' }))).toBe(false);
    expect(sameOrigin(h({ host: 'nodus.app' }))).toBe(true);
  });
});
