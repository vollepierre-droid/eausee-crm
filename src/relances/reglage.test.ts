import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { chargerRelances, lireRelances } from './reglage.js';

const exemple = () => JSON.parse(readFileSync('config/relances.exemple.json', 'utf8'));
const avec = (modifier: (x: ReturnType<typeof exemple>) => void) => {
  const x = exemple();
  modifier(x);
  return x;
};

describe('réglage des relances', () => {
  it('lit le fichier d’exemple', () => {
    const r = chargerRelances(null);
    expect(r).toMatchObject({
      parJour: 5,
      inactiviteJours: 30,
      retardAncienJours: 30,
      reportsJours: [1, 3, 7],
    });
    expect(r.suites.email.map((s) => [s.type, s.jours])).toEqual([
      ['email', 7],
      ['appel', 3],
      [null, 0],
    ]);
    expect(r.suites.joint.map((s) => [s.type, s.jours])).toEqual([
      ['email', 1],
      ['appel', 7],
      [null, 0],
    ]);
    expect(r.suites.sansReponse.map((s) => [s.type, s.jours])).toEqual([
      ['appel', 1],
      ['email', 1],
      ['appel', 3],
    ]);
  });
  it.each([
    ['mails.retard.objet', (x) => (x.mails.retard.objet = '{montant}')],
    ['mails.jour.corps', (x) => (x.mails.jour.corps = 'Bonjour [[ {prenom}')],
    ['appels.froide.questions', (x) => (x.appels.froide.questions = ['{inconnue}'])],
    ['suites.email', (x) => (x.suites.email = [])],
    ['suites.joint', (x) => (x.suites.joint[0].jours = 0)],
    ['suites.sansReponse', (x) => (x.suites.sansReponse[0].titre = '')],
    ['parJour', (x) => (x.parJour = 0)],
    ['reportsJours', (x) => (x.reportsJours = [0])],
  ] as [string, Parameters<typeof avec>[0]][])('refuse un champ fautif : %s', (champ, modifier) => {
    expect(() => lireRelances(avec(modifier))).toThrow(champ);
  });
  it('lit un fichier privé et signale un fichier illisible', () => {
    const f = join(mkdtempSync(join(tmpdir(), 'r-')), 'relances.json');
    writeFileSync(f, JSON.stringify(avec((x) => (x.parJour = 3))));
    expect(chargerRelances(f).parJour).toBe(3);
    writeFileSync(f, '{');
    expect(() => chargerRelances(f)).toThrow('Réglage des relances');
    expect(() => chargerRelances('/absent.json')).toThrow('Réglage des relances');
  });
});
