import { describe, expect, it } from 'vitest';
import { prenomDe, remplir } from './textes.js';

const vide = { prenom: '', contact: '', organisation: '', sujet: '', dernierEchange: '' };

describe('textes préparés', () => {
  it('retire un passage dont la variable manque', () => {
    expect(remplir('Bonjour {prenom},[[ suite à notre échange du {dernierEchange}.]]', vide)).toBe(
      'Bonjour,',
    );
  });
  it('garde le passage quand toutes ses variables sont connues', () => {
    expect(
      remplir('Bonjour {prenom},[[ suite au {dernierEchange}.]]', {
        ...vide,
        prenom: 'Camille',
        dernierEchange: '3 novembre',
      }),
    ).toBe('Bonjour Camille, suite au 3 novembre.');
  });
  it('ne réinterprète pas le contenu d’une variable', () => {
    expect(remplir('{sujet}', { ...vide, sujet: 'Point {prenom} [[x]] $&' })).toBe(
      'Point {prenom} [[x]] $&',
    );
  });
  it('retire les espaces laissés en bout de texte', () => {
    expect(remplir('Appeler {contact}', vide)).toBe('Appeler');
  });
  it('garde le prénom seul', () => {
    expect(prenomDe('Mme DUPONT Camille')).toBe('Camille');
    expect(prenomDe('Camille Exemple')).toBe('Camille');
    expect(prenomDe('DUPONT')).toBe('DUPONT');
    expect(prenomDe(null)).toBe('');
  });
});
