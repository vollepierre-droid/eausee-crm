import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../config.js';
import { chargerReglage, lireReglage } from './reglage.js';

const exemple = JSON.parse(readFileSync('config/planning.exemple.json', 'utf8'));

describe('réglage de la journée', () => {
  it('lit le fichier d’exemple', () => {
    const r = chargerReglage(null);
    expect(r.plages).toEqual([
      { debut: 540, fin: 750 },
      { debut: 810, fin: 1050 },
    ]);
    expect(r.durees).toEqual({ appel: 20, email: 15, tache: 30 });
    expect(r.heureReport).toBe(570);
  });
  it.each([
    [{ pause: ['13:30', '13:00'] }, 'pause'],
    [{ heureReport: '25:00' }, 'heureReport'],
    [{ plages: [] }, 'plages'],
    [{ durees: { appel: 0, email: 15, tache: 30 } }, 'durees'],
  ])('refuse %j en le nommant', (patch, champ) => {
    expect(() => lireReglage({ ...exemple, ...patch })).toThrow(champ);
  });
  it('lit un fichier privé et signale un fichier illisible', () => {
    const f = join(mkdtempSync(join(tmpdir(), 'r-')), 'planning.json');
    writeFileSync(f, JSON.stringify({ ...exemple, finDeRdv: 20 }));
    expect(chargerReglage(f).finDeRdv).toBe(20);
    writeFileSync(f, '{');
    expect(() => chargerReglage(f)).toThrow('Réglage');
    expect(() => chargerReglage('/absent.json')).toThrow('Réglage');
  });
  it('ajoute les réglages Google à la configuration', () => {
    const c = loadConfig({ DATABASE_URL: 'x' });
    expect(c.google).toEqual({
      clientId: null,
      clientSecret: null,
      agendaNom: 'Secrétaire',
      intervalSec: 180,
    });
    expect(c.cleChiffrement).toBeNull();
    expect(c.planningFichier).toBeNull();
    expect(c.relancesFichier).toBeNull();
    expect(loadConfig({ DATABASE_URL: 'x', RELANCES_FICHIER: 'r.json' }).relancesFichier).toBe(
      'r.json',
    );
  });
});
