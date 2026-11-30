import { describe, expect, it } from 'vitest';
import { estClient, prochaineAction, refroidissement } from './regles.js';

const le = (s: string) => new Date(s);
const froid = (
  rythmeJours: number | null,
  derniere: string | null,
  maintenant: string,
  creee: string | null = null,
) =>
  refroidissement({
    rythmeJours,
    derniereActivite: derniere ? le(derniere) : null,
    creeLe: creee ? le(creee) : null,
    maintenant: le(maintenant),
  });

describe('refroidissement', () => {
  it('compte des jours calendaires à Paris', () => {
    // 23 h 30 puis 0 h 30 à Paris : un jour.
    expect(froid(30, '2026-11-01T22:30:00Z', '2026-11-01T23:30:00Z').jours).toBe(1);
  });
  it('au rythme exact ne refroidit pas, un jour de plus si', () => {
    expect(froid(30, '2026-11-01T12:00:00Z', '2026-12-01T12:00:00Z')).toEqual({
      refroidit: false,
      jours: 30,
    });
    expect(froid(30, '2026-11-01T12:00:00Z', '2026-12-02T12:00:00Z')).toEqual({
      refroidit: true,
      jours: 31,
    });
  });
  it('sans activité, compte depuis la création', () => {
    expect(froid(10, null, '2026-12-01T12:00:00Z', '2026-11-01T12:00:00Z').refroidit).toBe(true);
  });
  it('sans rythme ou sans aucune date : jamais', () => {
    expect(froid(null, '2020-01-01T00:00:00Z', '2026-12-01T00:00:00Z').refroidit).toBe(false);
    expect(froid(30, null, '2026-12-01T00:00:00Z')).toEqual({ refroidit: false, jours: null });
  });
});

describe('client et prochaine action', () => {
  it('client dès une affaire gagnée', () => {
    expect(estClient([{ clos: 'perdu' }, { clos: null }])).toBe(false);
    expect(estClient([{ clos: 'perdu' }, { clos: 'gagne' }])).toBe(true);
  });
  const taches = [
    { titre: 'Faite', echeance: le('2026-11-01T09:00:00Z'), faitAt: le('2026-11-01T10:00:00Z') },
    { titre: 'Plus tard', echeance: le('2026-12-20T09:00:00Z'), faitAt: null },
    { titre: 'Bientôt', echeance: le('2026-12-02T23:30:00Z'), faitAt: null },
  ];
  it('prend la plus proche tâche ouverte, à la date de Paris', () => {
    expect(prochaineAction({ texte: null, taches })).toEqual({
      texte: 'Bientôt',
      date: '2026-12-03',
    });
  });
  it('préfère le texte saisi, sans date inventée', () => {
    expect(prochaineAction({ texte: 'Rappeler', taches: [] })).toEqual({
      texte: 'Rappeler',
      date: null,
    });
    expect(prochaineAction({ texte: 'Rappeler', taches }).texte).toBe('Rappeler');
  });
});
