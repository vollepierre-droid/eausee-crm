import { describe, expect, it } from 'vitest';
import { positionCycle, principale, totaux } from './cycle.js';

const etapes = [
  { id: 'e1', label: 'Étape A', ordre: 1, clos: false, probabilite: 20 },
  { id: 'e2', label: 'Étape B', ordre: 2, clos: false, probabilite: 50 },
  { id: 'g', label: 'Gagnée', ordre: 3, clos: true, probabilite: 100 },
];
const affaire = (id: string, e: Partial<Parameters<typeof principale>[0][number]> = {}) => ({
  id,
  etape: 'e1',
  clos: null,
  horsPipeline: false,
  montant: null,
  ...e,
});

describe('principale', () => {
  it('prend l’étape la plus avancée, puis le montant le plus grand', () => {
    const liste = [
      affaire('a', { montant: 9000 }),
      affaire('b', { etape: 'e2' }),
      affaire('c', { etape: 'e2', montant: 100 }),
      affaire('d', { etape: 'e2', horsPipeline: true, montant: 5000 }),
      affaire('f', { etape: 'g', clos: 'gagne' }),
    ];
    expect(principale(liste, etapes)?.id).toBe('c');
  });

  it('se rabat sur une ouverte d’étape inconnue, sinon rien', () => {
    expect(principale([affaire('x', { etape: '??' })], etapes)?.id).toBe('x');
    expect(principale([affaire('x', { etape: '??' }), affaire('a')], etapes)?.id).toBe('a');
    expect(principale([affaire('p', { clos: 'perdu' })], etapes)).toBeNull();
    expect(principale([], etapes)).toBeNull();
  });
});

describe('positionCycle', () => {
  it('nomme l’étape, ou « Autres » si elle est inconnue', () => {
    expect(positionCycle([affaire('a', { etape: 'e2' })], etapes)).toEqual({
      genre: 'etape',
      etapeId: 'e2',
      label: 'Étape B',
    });
    expect(positionCycle([affaire('x', { etape: '??' })], etapes)).toEqual({
      genre: 'etape',
      etapeId: '??',
      label: 'Autres',
    });
  });

  it('dit gagnée avant perdue, et ignore le hors pipeline', () => {
    const gagnee = affaire('g', { clos: 'gagne' });
    const perdue = affaire('p', { clos: 'perdu' });
    expect(positionCycle([perdue, gagnee], etapes)).toEqual({ genre: 'gagnee' });
    expect(positionCycle([perdue], etapes)).toEqual({ genre: 'perdue' });
    expect(positionCycle([affaire('h', { horsPipeline: true })], etapes)).toEqual({
      genre: 'aucune',
    });
    expect(positionCycle([], etapes)).toEqual({ genre: 'aucune' });
  });
});

describe('totaux', () => {
  it('ne compte que les ouvertes du pipeline', () => {
    const liste = [
      affaire('a', { montant: 1000 }),
      affaire('b', { etape: 'e2' }),
      affaire('h', { montant: 500, horsPipeline: true }),
      affaire('g', { montant: 500, clos: 'gagne' }),
    ];
    expect(totaux(liste, etapes)).toEqual({ nombre: 2, montant: 1000, pondere: 200 });
  });

  it('compte une étape inconnue sans la pondérer', () => {
    expect(totaux([affaire('x', { etape: '??', montant: 300 })], etapes)).toEqual({
      nombre: 1,
      montant: 300,
      pondere: 0,
    });
  });
});
