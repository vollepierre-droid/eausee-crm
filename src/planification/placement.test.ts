import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { planifier, type Element } from './placement.js';
import { lireReglage } from './reglage.js';

const reglage = lireReglage(JSON.parse(readFileSync('config/planning.exemple.json', 'utf8')));
const h = (heure: number, m = 0) => heure * 60 + m;
const el = (id: string, o: Partial<Element> = {}): Element => ({
  id,
  titre: id,
  type: 'tache',
  priorite: null,
  echeanceJour: '2026-11-30',
  dureeMinutes: null,
  ...o,
});
const plan = (elements: Element[], o: Partial<Parameters<typeof planifier>[0]> = {}) =>
  planifier({ jour: '2026-11-30', depuis: 0, rdv: [], elements, reglage, figes: [], ...o });
const debuts = (r: ReturnType<typeof plan>) => r.blocs.map((b) => [b.tacheId, b.debut]);

describe('placement', () => {
  it('ordonne : retard, priorité, échéance, identifiant', () => {
    const r = plan([
      el('z'),
      el('a'),
      el('basse', { priorite: 'basse' }),
      el('haute', { priorite: 'haute' }),
      el('retardBas', { priorite: 'basse', echeanceJour: '2026-11-27' }),
      el('retardVieux', { priorite: 'basse', echeanceJour: '2026-11-20' }),
    ]);
    expect(r.blocs.map((b) => b.tacheId)).toEqual([
      'retardVieux',
      'retardBas',
      'haute',
      'basse',
      'a',
      'z',
    ]);
  });

  it('fait passer un retard prioritaire avant un retard plus ancien', () => {
    const r = plan([
      el('vieuxBas', { priorite: 'basse', echeanceJour: '2026-11-20' }),
      el('recentHaut', { priorite: 'haute', echeanceJour: '2026-11-27' }),
    ]);
    expect(r.blocs.map((b) => b.tacheId)).toEqual(['recentHaut', 'vieuxBas']);
  });

  it('ne modifie pas le réglage partagé d’un calcul à l’autre', () => {
    // No protected slot cuts the first range: it is handed as it is to the placement.
    const libre = { ...structuredClone(reglage), protegees: [] };
    const avant = structuredClone(libre);
    const premier = plan([el('a'), el('b')], { reglage: libre });
    expect(libre).toEqual(avant);
    expect(plan([el('a'), el('b')], { reglage: libre })).toEqual(premier);
  });

  it('ne place rien en plage protégée, pause ou bilan', () => {
    const r = plan(Array.from({ length: 20 }, (_, i) => el(String(i).padStart(2, '0'))));
    expect(r.blocs[0]!.debut).toBe(h(9, 30));
    for (const b of r.blocs) {
      expect(
        b.debut >= h(9, 30) && (b.fin <= h(12, 30) || b.debut >= h(13, 30)) && b.fin <= h(17, 15),
      ).toBe(true);
    }
    expect(r.blocs.length + r.nonPlaces.length).toBe(20);
    expect(r.nonPlaces.length).toBeGreaterThan(0);
  });

  it('laisse une marge après les rendez-vous et fusionne ceux qui se chevauchent', () => {
    const r = plan([el('a')], {
      rdv: [
        { debut: h(9, 30), fin: h(10) },
        { debut: h(9, 45), fin: h(10, 15) },
      ],
    });
    expect(debuts(r)).toEqual([['a', h(10, 20)]]);
  });

  it('un élément trop long est non placé, un plus court prend l’intervalle', () => {
    const r = plan([
      el('long', { priorite: 'haute', dureeMinutes: 600 }),
      el('court', { type: 'email' }),
    ]);
    expect(r.nonPlaces.map((e) => e.id)).toEqual(['long']);
    expect(r.blocs).toEqual([{ tacheId: 'court', debut: h(9, 30), fin: h(9, 45) }]);
  });

  it('préfère la durée propre', () => {
    expect(plan([el('a', { type: 'appel', dureeMinutes: 45 })]).blocs[0]).toMatchObject({
      fin: h(10, 15),
    });
  });

  it('ne place rien avant l’heure donnée', () => {
    expect(debuts(plan([el('a')], { depuis: h(14, 7) }))).toEqual([['a', h(14, 7)]]);
  });

  it('garde un bloc figé sans le recouvrir', () => {
    const fige = { tacheId: 'f', debut: h(9, 30), fin: h(10) };
    const r = plan([el('a'), el('f')], { figes: [fige] });
    expect(r.blocs).toEqual([fige, { tacheId: 'a', debut: h(10), fin: h(10, 30) }]);
  });

  it('déplace un bloc quand un rendez-vous s’ajoute', () => {
    expect(debuts(plan([el('a')]))).toEqual([['a', h(9, 30)]]);
    expect(debuts(plan([el('a')], { rdv: [{ debut: h(9, 30), fin: h(11) }] }))).toEqual([
      ['a', h(11, 5)],
    ]);
  });

  it('ne place rien un jour non ouvré', () => {
    const r = plan([el('a')], { jour: '2026-12-05' });
    expect(r.blocs).toEqual([]);
    expect(r.nonPlaces).toHaveLength(1);
  });
});
