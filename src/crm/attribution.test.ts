import { describe, expect, it } from 'vitest';
import { attribution, venteComptee } from './attribution.js';

const propre = (apporteur: string | null = null, gestionnaire: string | null = null) => ({
  apporteur,
  gestionnaire,
});

describe('attribution', () => {
  it('prend l’apporteur propre, puis celui du contact, puis celui de l’entreprise', () => {
    expect(attribution({ propre: propre('a'), contact: 'b', entreprise: 'c' })).toEqual({
      apporteur: 'a',
      gestionnaire: null,
      herite: false,
    });
    expect(attribution({ propre: propre(), contact: 'b', entreprise: 'c' })).toMatchObject({
      apporteur: 'b',
      herite: true,
    });
    expect(attribution({ propre: propre(), contact: null, entreprise: 'c' })).toMatchObject({
      apporteur: 'c',
      herite: true,
    });
    expect(attribution({ propre: propre() })).toEqual({
      apporteur: null,
      gestionnaire: null,
      herite: false,
    });
  });

  it('ne fait jamais hériter le gestionnaire', () => {
    expect(attribution({ propre: propre(null, 'g'), contact: 'b' }).gestionnaire).toBe('g');
    expect(attribution({ propre: propre(), contact: 'b' }).gestionnaire).toBeNull();
  });
});

describe('venteComptee', () => {
  const gagnee = { clos: 'gagne' as const };
  it('compte une vente apportée seule, gérée seule, ou les deux, une fois', () => {
    expect(venteComptee({ ...gagnee, apporteur: 'p', gestionnaire: null }, 'p')).toBe(true);
    expect(venteComptee({ ...gagnee, apporteur: null, gestionnaire: 'p' }, 'p')).toBe(true);
    expect(venteComptee({ ...gagnee, apporteur: 'p', gestionnaire: 'p' }, 'p')).toBe(true);
  });

  it('ne compte ni une autre personne, ni une vente non gagnée, ni un profil vide', () => {
    expect(venteComptee({ ...gagnee, apporteur: 'a', gestionnaire: 'b' }, 'p')).toBe(false);
    expect(venteComptee({ clos: 'perdu', apporteur: 'p', gestionnaire: 'p' }, 'p')).toBe(false);
    expect(venteComptee({ clos: null, apporteur: 'p', gestionnaire: 'p' }, 'p')).toBe(false);
    expect(venteComptee({ ...gagnee, apporteur: '', gestionnaire: '' }, '')).toBe(false);
  });
});
