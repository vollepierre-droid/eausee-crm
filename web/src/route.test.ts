import { describe, expect, it } from 'vitest';
import { adresse, lireRoute } from './route.js';

const crm = (vue: string, id: string | null = null) => ({ section: 'crm', vue, id });

describe('adresses', () => {
  it('ouvre la Secrétaire par défaut et pour une adresse inconnue', () => {
    for (const hash of ['', '#/', '#/secretaire', '#/ailleurs']) {
      expect(lireRoute(hash)).toEqual({ section: 'secretaire' });
    }
  });

  it('lit la rubrique, la vue et la fiche', () => {
    expect(lireRoute('#/crm')).toEqual(crm('accueil'));
    expect(lireRoute('#/crm/xyz')).toEqual(crm('accueil'));
    expect(lireRoute('#/crm/contacts')).toEqual(crm('contacts'));
    expect(lireRoute('#/crm/opportunites/abc')).toEqual(crm('opportunites', 'abc'));
    expect(lireRoute('#/crm/rendez-vous/r1')).toEqual(crm('rendez-vous', 'r1'));
    expect(lireRoute('#/crm/contributions')).toEqual(crm('contributions'));
  });

  it('renvoie les anciennes adresses vers la vue équivalente', () => {
    expect(lireRoute('#/organisations')).toEqual(crm('entreprises'));
    expect(lireRoute('#/organisations/ID')).toEqual(crm('entreprises', 'ID'));
    expect(lireRoute('#/clients')).toEqual(crm('entreprises'));
    expect(lireRoute('#/pipeline')).toEqual(crm('cycle'));
    expect(lireRoute('#/agenda')).toEqual(crm('agenda'));
  });

  it('écrit les adresses', () => {
    expect(adresse('accueil')).toBe('#/crm');
    expect(adresse('cycle')).toBe('#/crm/cycle');
    expect(adresse('opportunites', 'abc')).toBe('#/crm/opportunites/abc');
  });
});
