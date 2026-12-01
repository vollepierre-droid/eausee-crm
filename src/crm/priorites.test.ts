import { describe, expect, it } from 'vitest';
import { priorites, type Cible } from './priorites.js';

const cible = (id: string, entrepriseId: string | null = id): Cible => ({
  type: 'affaire',
  id,
  nom: id,
  entrepriseId,
});
const vide = { retards: [], duJour: [], sansActivite: [], refroidissent: [] };

describe('priorites', () => {
  it('classe retard, jour, sans activité puis refroidissement', () => {
    const lignes = priorites(
      {
        retards: [
          { cible: cible('r2'), texte: 'Rappeler', date: '2026-11-30' },
          { cible: cible('r1'), texte: 'Écrire', date: '2026-11-20' },
        ],
        duJour: [{ cible: cible('j'), texte: 'Appeler', date: '2026-12-01' }],
        sansActivite: [
          { cible: cible('s0'), montant: null },
          { cible: cible('s2'), montant: 2000 },
          { cible: cible('s1'), montant: 500 },
        ],
        refroidissent: [
          { cible: cible('f1'), jours: 40 },
          { cible: cible('f2'), jours: 90 },
        ],
      },
      10,
    );
    expect(lignes.map((l) => l.cible.id)).toEqual(['r1', 'r2', 'j', 's2', 's1', 's0', 'f2', 'f1']);
    expect(lignes[0]).toMatchObject({ motif: 'retard', texte: 'Écrire', date: '2026-11-20' });
    expect(lignes[3]).toMatchObject({
      motif: 'sans_activite',
      texte: 'Aucune activité prévue',
      date: null,
    });
    expect(lignes[6]).toMatchObject({ motif: 'refroidit', texte: 'Sans échange depuis 90 jours' });
  });

  it('garde une seule ligne par entreprise, à défaut par fiche', () => {
    const lignes = priorites({
      ...vide,
      retards: [{ cible: cible('a', 'ent'), texte: 'Rappeler', date: '2026-11-30' }],
      sansActivite: [
        { cible: cible('b', 'ent'), montant: 9000 },
        { cible: cible('c', null), montant: 10 },
        { cible: cible('c', null), montant: 10 },
        { cible: cible('d', null), montant: 5 },
      ],
    });
    expect(lignes.map((l) => l.cible.id)).toEqual(['a', 'c', 'd']);
  });

  it('classe par priorité à l’intérieur d’une même urgence', () => {
    const avec = (id: string, priorite: Cible['priorite']) => ({
      cible: { ...cible(id), priorite },
    });
    const lignes = priorites(
      {
        ...vide,
        retards: [
          { ...avec('r-basse', 'basse'), texte: 'a', date: '2026-11-20' },
          { ...avec('r-haute', 'haute'), texte: 'b', date: '2026-11-25' },
          { ...avec('r-aucune', null), texte: 'c', date: '2026-11-10' },
        ],
        sansActivite: [
          { ...avec('s-gros', null), montant: 9000 },
          { ...avec('s-moyenne', 'moyenne'), montant: 10 },
          { ...avec('s-haute', 'haute'), montant: 5 },
        ],
      },
      10,
    );
    expect(lignes.map((l) => l.cible.id)).toEqual([
      'r-haute',
      'r-basse',
      'r-aucune',
      's-haute',
      's-moyenne',
      's-gros',
    ]);
  });

  it('s’arrête à cinq lignes', () => {
    const sansActivite = [1, 2, 3, 4, 5, 6, 7].map((n) => ({ cible: cible(`s${n}`), montant: n }));
    expect(priorites({ ...vide, sansActivite })).toHaveLength(5);
  });
});
