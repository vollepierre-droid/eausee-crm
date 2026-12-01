import { describe, expect, it } from 'vitest';
import { adresseCommeNom, domaineDe, sansAccents } from './doublons.js';

describe('domaineDe', () => {
  it('tire le domaine d’un site ou d’une adresse', () => {
    expect(domaineDe('https://www.example.com/x')).toBe('example.com');
    expect(domaineDe('Example.com')).toBe('example.com');
    expect(domaineDe(`A@${'Example.com'}`)).toBe('example.com');
  });

  it('ignore les messageries grand public et le vide', () => {
    expect(domaineDe(`a@${'gmail.com'}`)).toBeNull();
    expect(domaineDe('')).toBeNull();
    expect(domaineDe('pas un site')).toBeNull();
  });
});

describe('noms', () => {
  it('reconnaît une adresse prise pour un nom', () => {
    expect(adresseCommeNom('a@example.com')).toBe(true);
    expect(adresseCommeNom('Camille Démo')).toBe(false);
  });

  it('compare sans accents, casse ni espaces en trop', () => {
    expect(sansAccents('  Étude  Démo ')).toBe('etude demo');
  });
});
