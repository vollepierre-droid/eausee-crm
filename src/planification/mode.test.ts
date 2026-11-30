import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bornesDuJour, dateReport, modeEcran } from './mode.js';
import { lireReglage } from './reglage.js';

const reglage = lireReglage(JSON.parse(readFileSync('config/planning.exemple.json', 'utf8')));
const h = (heure: number, m = 0) => heure * 60 + m;
const rdv = [
  { id: 'r1', titre: 'A', debut: h(10), fin: h(11) },
  { id: 'r2', titre: 'B', debut: h(11, 5), fin: h(11, 30) },
];
const blocs = [{ tacheId: 't', debut: h(14), fin: h(14, 20) }];
const a = (maintenant: number) => modeEcran({ maintenant, rdv, blocs, reglage });

describe('mode de l’écran', () => {
  it.each([
    [h(8, 59), 'avant'],
    [h(9), 'fond'],
    [h(9, 30), 'libre'],
    [h(10), 'rdv'],
    [h(11), 'fin'],
    [h(11, 5), 'rdv'],
    [h(11, 30), 'fin'],
    [h(11, 40), 'libre'],
    [h(12, 30), 'pause'],
    [h(13, 30), 'libre'],
    [h(14), 'bloc'],
    [h(14, 20), 'libre'],
    [h(17, 15), 'bilan'],
    [h(17, 30), 'terminee'],
  ])('à %i : %s', (maintenant, mode) => {
    expect(a(maintenant).mode).toBe(mode);
  });

  it('dit ce qui est en cours et jusqu’à quand', () => {
    expect(a(h(10, 30)).courant).toEqual({ genre: 'rdv', id: 'r1', fin: h(11) });
    expect(a(h(11, 2)).courant).toEqual({ genre: 'rdv', id: 'r1', fin: h(11, 10) });
    expect(a(h(14, 5)).courant).toEqual({ genre: 'bloc', id: 't', fin: h(14, 20) });
    expect(a(h(13, 45)).courant).toEqual({ genre: 'plage', id: null, fin: h(14) });
    expect(a(h(8)).courant).toEqual({ genre: 'plage', id: null, fin: h(9) });
    expect(a(h(19)).courant).toBeNull();
  });

  it('reste en rendez-vous hors des plages', () => {
    const tard = [{ id: 'r', titre: 'Soir', debut: h(19), fin: h(20) }];
    expect(modeEcran({ maintenant: h(19, 30), rdv: tard, blocs: [], reglage }).mode).toBe('rdv');
  });
});

describe('report et bornes', () => {
  it('reporte au prochain jour ouvré à l’heure réglée', () => {
    expect(dateReport('2026-12-04', reglage).toISOString()).toBe('2026-12-07T08:30:00.000Z');
  });

  it('ignore journée entière, refusé, disponible et coupe à minuit', () => {
    const e = (debut: string, fin: string, o = {}) => ({
      debut: new Date(debut),
      fin: new Date(fin),
      journeeEntiere: false,
      refuse: false,
      disponible: false,
      ...o,
    });
    const bornes = bornesDuJour(
      [
        e('2026-11-29T22:00:00Z', '2026-11-30T00:30:00Z'),
        e('2026-11-30T09:00:00Z', '2026-11-30T10:00:00Z'),
        e('2026-11-30T22:30:00Z', '2026-12-01T02:00:00Z'),
        e('2026-11-30T00:00:00Z', '2026-12-01T00:00:00Z', { journeeEntiere: true }),
        e('2026-11-30T12:00:00Z', '2026-11-30T13:00:00Z', { refuse: true }),
        e('2026-11-30T13:00:00Z', '2026-11-30T14:00:00Z', { disponible: true }),
        e('2026-11-29T09:00:00Z', '2026-11-29T10:00:00Z'),
        e('2026-12-01T09:00:00Z', '2026-12-01T10:00:00Z'),
      ],
      '2026-11-30',
    );
    expect(bornes).toEqual([
      { debut: 0, fin: h(1, 30) },
      { debut: h(10), fin: h(11) },
      { debut: h(23, 30), fin: 1440 },
    ]);
  });
});
