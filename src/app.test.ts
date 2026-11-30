import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { loadConfig } from './config.js';

const app = buildApp({ config: loadConfig({ DATABASE_URL: 'postgresql://localhost/test' }) });
app.post('/essai', async () => ({ ok: true }));
afterAll(() => app.close());

const local = { host: 'localhost:4600' };

describe('application', () => {
  it('GET /health répond 200 sur localhost', async () => {
    const r = await app.inject({ url: '/health', headers: local });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toEqual({ status: 'ok' });
  });

  it('refuse un Host étranger', async () => {
    const r = await app.inject({ url: '/health', headers: { host: 'evil.example' } });
    expect(r.statusCode).toBe(403);
  });

  it.each([
    { origin: 'https://evil.example' },
    { 'sec-fetch-site': 'cross-site' },
    { origin: 'null' },
  ])('refuse un POST venu d’un autre site %j', async (entetes) => {
    const r = await app.inject({
      method: 'POST',
      url: '/essai',
      headers: { ...local, ...entetes },
    });
    expect(r.statusCode).toBe(403);
  });

  it('accepte un POST local', async () => {
    const r = await app.inject({
      method: 'POST',
      url: '/essai',
      headers: { ...local, origin: 'http://localhost:4600' },
    });
    expect(r.statusCode).toBe(200);
  });
});

describe('interface', () => {
  it('sert la page construite à la racine', async () => {
    const webDir = mkdtempSync(join(tmpdir(), 'web-'));
    writeFileSync(join(webDir, 'index.html'), '<title>CRM</title>');
    const servi = buildApp({
      config: loadConfig({ DATABASE_URL: 'postgresql://localhost/test' }),
      webDir,
    });
    const r = await servi.inject({ url: '/', headers: local });
    expect(r.statusCode).toBe(200);
    expect(r.body).toContain('<title>CRM</title>');
    await servi.close();
  });
});
