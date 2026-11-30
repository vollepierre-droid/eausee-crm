import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';

const base = { DATABASE_URL: 'postgresql://localhost/test' };

describe('loadConfig', () => {
  it('applique les valeurs par défaut', () => {
    const c = loadConfig(base);
    expect(c).toMatchObject({
      host: '127.0.0.1',
      port: 4600,
      realWrites: false,
      syncIntervalSec: 300,
      hubspot: { token: null, pipelineId: 'default', baseLegale: null, proprietaire: null },
    });
    expect(c.domaines).toHaveLength(6);
  });

  it.each(['', 'true', '1', 'ON ', 'off'])('REAL_WRITES=%j reste fermé', (v) => {
    expect(loadConfig({ ...base, REAL_WRITES: v }).realWrites).toBe(false);
  });

  it('REAL_WRITES=on ouvre le verrou serveur', () => {
    expect(loadConfig({ ...base, REAL_WRITES: 'on' }).realWrites).toBe(true);
  });

  it('lit les valeurs fournies', () => {
    const c = loadConfig({
      ...base,
      APP_PORT: '4700',
      DOMAINES: 'A, B',
      HUBSPOT_ACCESS_TOKEN: 'change-me',
    });
    expect(c.port).toBe(4700);
    expect(c.domaines).toEqual(['A', 'B']);
    expect(c.hubspot.token).toBe('change-me');
  });

  it('nomme la variable manquante', () => {
    expect(() => loadConfig({})).toThrow('DATABASE_URL');
  });

  it('refuse un intervalle invalide', () => {
    expect(() => loadConfig({ ...base, SYNC_INTERVAL_SECONDS: 'abc' })).toThrow(
      'SYNC_INTERVAL_SECONDS',
    );
  });
});
