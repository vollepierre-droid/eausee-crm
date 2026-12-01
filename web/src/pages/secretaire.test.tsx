// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Journee } from '../../../src/crm/journee.js';
import type { TacheVue } from '../../../src/crm/taches.js';
import { simulerApi } from '../simuler-api.js';
import { Secretaire } from './secretaire/Secretaire.js';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-01T09:00:00Z'));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const tache = (id: string, titre: string): TacheVue => ({
  id,
  titre,
  type: 'appel',
  priorite: null,
  domaine: 'Commercial',
  echeance: '2026-12-01T08:00:00.000Z',
  fait: false,
  organisation: { id: 'e', nom: 'Cave Fictive' },
  contact: { nom: 'Lou Maquette', telephone: '06 39 98 00 01', email: 'lou@example.com' },
  contexte: { date: '2026-11-02', texte: 'Dernier échange fictif' },
});
const journee = (o: Partial<Journee> = {}): Journee => ({
  jour: '2026-12-01',
  maintenant: '2026-12-01T09:00:00.000Z',
  mode: 'bloc',
  reperes: { rdv: 1, taches: 2, retard: 1 },
  prochain: { titre: 'Point technique', debut: '2026-12-01T09:33:00.000Z' },
  elements: [
    {
      genre: 'bloc',
      id: 't1',
      titre: 'Rappeler',
      debut: '2026-12-01T09:00:00.000Z',
      fin: '2026-12-01T09:20:00.000Z',
      domaine: 'Commercial',
    },
  ],
  courant: {
    genre: 'bloc',
    id: 't1',
    titre: 'Rappeler',
    fin: '2026-12-01T09:20:00.000Z',
    tache: tache('t1', 'Rappeler'),
    personnes: [],
    organisation: null,
    contexte: { date: '2026-11-02', texte: 'Dernier échange fictif' },
  },
  suivants: [
    {
      genre: 'rdv',
      id: 'r',
      titre: 'Point technique',
      debut: '2026-12-01T09:33:00.000Z',
      fin: '2026-12-01T10:00:00.000Z',
      domaine: null,
    },
  ],
  relances: [tache('t1', 'Rappeler'), tache('t2', 'Écrire')],
  nonPlaces: [tache('t3', 'Trop long')],
  faites: [],
  aVenir: [{ jour: '2026-12-02', titres: ['Visite'] }],
  refroidissent: [{ id: 'e', nom: 'Cave Fictive', jours: 40, rythme: 30 }],
  ...o,
});
const monter = (
  j: Journee = journee(),
  reponse: unknown = { simulation: false, id: 't1' },
  statut = 200,
) => {
  const ecriture = () => ({ statut, corps: reponse });
  const api = simulerApi({
    'GET /api/journee': j,
    'POST /api/taches/t1/fait': ecriture,
    'POST /api/taches/t1/reporter': ecriture,
    'POST /api/taches/t2/reporter': ecriture,
  });
  render(<Secretaire />);
  return api;
};
const posts = (api: ReturnType<typeof monter>) =>
  api.appels.filter((a) => a.method === 'POST').map((a) => a.chemin);
const titre = () => screen.findByRole('heading', { level: 1 });

describe('Secrétaire', () => {
  it.each([
    ['avant', 'Votre journée est prête.'],
    ['fond', 'Travail de fond, sans appels.'],
    ['fin', 'Notez le compte rendu maintenant.'],
    ['libre', 'Créneau libre.'],
    ['pause', 'Pause.'],
    ['bilan', 'On fait le bilan de la journée ?'],
    ['terminee', 'À demain. Tout est noté.'],
  ] as const)('mode %s', async (mode, attendu) => {
    monter(journee({ mode, courant: null }));
    expect((await titre()).textContent).toBe(attendu);
  });

  it('montre la tâche, le temps restant, le compte à rebours et les colonnes', async () => {
    monter();
    expect((await titre()).textContent).toBe('Rappeler');
    expect(screen.getByText('20 min')).toBeTruthy();
    expect(screen.getByText(/dans 33 min/)).toBeTruthy();
    expect(screen.getAllByText(/Dernier échange fictif/).length).toBeGreaterThan(0);
    expect(screen.getByText('06 39 98 00 01')).toBeTruthy();
    expect(screen.getByText('Trop long')).toBeTruthy();
    expect(screen.getByText(/40 jours/)).toBeTruthy();
    expect(screen.getByText(/Visite/)).toBeTruthy();
  });

  it('atténue les colonnes en rendez-vous', async () => {
    monter(
      journee({
        mode: 'rdv',
        courant: {
          genre: 'rdv',
          id: 'r',
          titre: 'Point technique',
          fin: '2026-12-01T09:30:00.000Z',
          tache: null,
          personnes: ['Lou Maquette'],
          organisation: { id: 'e', nom: 'Cave Fictive' },
          contexte: null,
        },
      }),
    );
    expect((await titre()).textContent).toBe('Point technique');
    expect(screen.getByRole('complementary').className).toContain('attenue');
    expect(screen.getByRole('link', { name: 'Ouvrir la fiche' }).getAttribute('href')).toBe(
      '#/organisations/e',
    );
  });

  it('Fait appelle la route, annonce et relit', async () => {
    const api = monter();
    await titre();
    fireEvent.click(screen.getAllByRole('button', { name: 'Fait' })[0]!);
    expect(await screen.findByText('Enregistré dans HubSpot.')).toBeTruthy();
    expect(posts(api)).toEqual(['/api/taches/t1/fait']);
    await waitFor(() =>
      expect(api.appels.filter((a) => a.chemin === '/api/journee').length).toBe(2),
    );
  });

  it('Espace et R agissent sur la tâche en cours, pas dans un champ ni en répétition', async () => {
    const api = monter();
    await titre();
    // The shortcut listener is attached in an effect, which can run after the title shows.
    await act(async () => {});
    const champ = document.body.appendChild(document.createElement('input'));
    fireEvent.keyDown(champ, { key: 'r' });
    fireEvent.keyDown(document.body, { key: ' ', repeat: true });
    fireEvent.keyDown(document.body, { key: 'r', metaKey: true });
    expect(posts(api)).toEqual([]);
    fireEvent.keyDown(document.body, { key: ' ' });
    fireEvent.keyDown(document.body, { key: ' ' });
    await screen.findByText('Enregistré dans HubSpot.');
    expect(posts(api)).toEqual(['/api/taches/t1/fait']);
    fireEvent.keyDown(document.body, { key: 'R' });
    await waitFor(() => expect(posts(api)).toContain('/api/taches/t1/reporter'));
    champ.remove();
  });

  it('garde la tâche et affiche l’erreur', async () => {
    monter(journee(), { error: 'HubSpot a répondu 500' }, 502);
    await titre();
    fireEvent.click(screen.getAllByRole('button', { name: 'Fait' })[0]!);
    expect(await screen.findByText('HubSpot a répondu 500')).toBeTruthy();
    expect((await titre()).textContent).toBe('Rappeler');
  });

  it('confirme les reports un par un et compte les échecs', async () => {
    let n = 0;
    const j = journee({ mode: 'bilan', courant: null });
    const api = simulerApi({
      'GET /api/journee': j,
      'POST /api/taches/t1/reporter': () => ({ corps: { simulation: false, id: 't1' } }),
      'POST /api/taches/t2/reporter': () => (n++, { statut: 502, corps: { error: 'panne' } }),
    });
    render(<Secretaire />);
    fireEvent.click(await screen.findByRole('button', { name: 'Confirmer les reports' }));
    expect(await screen.findByText('1 tâche(s) reportée(s), 1 en échec.')).toBeTruthy();
    expect(api.appels.filter((a) => a.method === 'POST')).toHaveLength(2);
    expect(n).toBe(1);
  });

  it('dit la simulation pour les reports confirmés', async () => {
    monter(journee({ mode: 'bilan', courant: null }), { simulation: true });
    fireEvent.click(await screen.findByRole('button', { name: 'Confirmer les reports' }));
    expect(await screen.findByText('Simulation : rien n’a été écrit dans HubSpot.')).toBeTruthy();
  });
});
