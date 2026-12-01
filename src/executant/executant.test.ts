import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Lancer } from './claude.js';
import { adresseLocale, tour } from './executant.js';

afterEach(() => vi.restoreAllMocks());
const demande = {
  id: 'c1',
  version: 2,
  systeme: 'Consigne',
  entree: '{"texte":"SECRET fictif"}',
  schema: {},
};
function monter(attente: object | null = demande) {
  const appels: { chemin: string; corps: unknown }[] = [];
  const faux = (async (url: string | URL | Request, init?: RequestInit) => {
    const chemin = new URL(String(url)).pathname;
    appels.push({ chemin, corps: init?.body ? JSON.parse(String(init.body)) : undefined });
    return new Response(JSON.stringify(chemin.endsWith('prendre') ? attente : { accepte: true }));
  }) as typeof fetch;
  const journal = vi.spyOn(console, 'log').mockImplementation(() => {});
  const lancer = vi.fn<Lancer>(async () => ({
    code: 0,
    sortie: JSON.stringify({ is_error: false, structured_output: { resume: 'ok' } }),
  }));
  const jouer = () => tour({ base: 'http://127.0.0.1:4600', fetch: faux, lancer, modele: null });
  return { appels, lancer, jouer, journal };
}

describe('exécutant', () => {
  it('ne lance rien sans demande', async () => {
    const m = monter(null);
    expect(await m.jouer()).toBe('rien');
    expect(m.lancer).not.toHaveBeenCalled();
    expect(m.appels.map((a) => a.chemin)).toEqual(['/api/executant/prendre']);
  });

  it('rend la proposition avec la version prise, sans journaliser le texte', async () => {
    const m = monter();
    expect(await m.jouer()).toBe('rendue');
    expect(m.appels[1]).toEqual({
      chemin: '/api/executant/rendre',
      corps: { id: 'c1', version: 2, proposition: { resume: 'ok' } },
    });
    expect(m.journal.mock.calls.flat().join(' ')).toContain('c1');
    expect(m.journal.mock.calls.flat().join(' ')).not.toMatch(/SECRET|ok"/);
  });

  it('rend un échec expliqué quand Claude manque', async () => {
    const m = monter();
    m.lancer.mockResolvedValue({ code: 127, sortie: '' });
    expect(await m.jouer()).toBe('echec');
    expect(m.appels[1]!.corps).toEqual({
      id: 'c1',
      version: 2,
      erreur: 'Claude Code est introuvable sur ce Mac.',
    });
  });

  it('échoue quand l’application refuse, sans lancer Claude', async () => {
    const m = monter();
    await expect(
      tour({
        base: 'http://127.0.0.1:4600',
        fetch: (async () => new Response('{}', { status: 500 })) as typeof fetch,
        lancer: m.lancer,
        modele: null,
      }),
    ).rejects.toThrow('500');
    expect(m.lancer).not.toHaveBeenCalled();
  });

  it('n’accepte qu’une adresse de ce Mac', () => {
    expect(adresseLocale(undefined)).toBe('http://127.0.0.1:4600');
    expect(adresseLocale('http://localhost:4601/')).toBe('http://localhost:4601');
    for (const a of [
      'http://ailleurs.example:4600',
      'http://127.0.0.1.ailleurs.example',
      'pas une adresse',
    ]) {
      expect(() => adresseLocale(a)).toThrow('EXECUTANT_URL');
    }
  });
});
