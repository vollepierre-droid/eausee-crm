import { describe, expect, it } from 'vitest';
import { auRadar, etapeRadarDe, SOUS_ETAPES } from './radar.js';

const affaire = (
  o: Partial<{ clos: 'gagne' | 'perdu' | null; horsPipeline: boolean; aRendezVous: boolean }>,
) => ({
  clos: null,
  horsPipeline: false,
  aRendezVous: false,
  ...o,
});

describe('auRadar', () => {
  it('garde une opportunité ouverte tant qu’aucun rendez-vous n’y est lié', () => {
    expect(auRadar(affaire({}))).toBe(true);
    expect(auRadar(affaire({ aRendezVous: true }))).toBe(false);
  });

  it('ne garde ni une opportunité clôturée ni une opportunité hors du pipeline', () => {
    expect(auRadar(affaire({ clos: 'gagne' }))).toBe(false);
    expect(auRadar(affaire({ clos: 'perdu' }))).toBe(false);
    expect(auRadar(affaire({ horsPipeline: true }))).toBe(false);
  });

  it('garde une entreprise ou un contact sans rendez-vous ni vente gagnée', () => {
    for (const type of ['entreprise', 'contact'] as const) {
      expect(auRadar({ type, aRendezVous: false, aGagne: false })).toBe(true);
      expect(auRadar({ type, aRendezVous: true, aGagne: false })).toBe(false);
      expect(auRadar({ type, aRendezVous: false, aGagne: true })).toBe(false);
    }
  });
});

describe('étiquette', () => {
  it('range sans valeur dans « À enrichir »', () => {
    expect(etapeRadarDe(null)).toBe('a_enrichir');
    expect(etapeRadarDe('repondu')).toBe('repondu');
  });

  it('suit l’ordre du cycle', () => {
    expect(SOUS_ETAPES.map((e) => e.id)).toEqual(['a_enrichir', 'pret', 'contacte', 'repondu']);
    expect(SOUS_ETAPES.map((e) => e.label)).toEqual([
      'À enrichir',
      'Prêts à contacter',
      'Contactés',
      'Ont répondu',
    ]);
  });
});
