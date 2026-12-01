// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
  sansActivite: [{ id: 'o1', titre: 'Station', organisation: 'Cave Fictive' }],
  aCompteRendu: [{ id: 'r9', titre: 'Visite terminée' }],
  ...o,
});
const ACCUEIL = {
  indicateurs: {
    ouvertes: 3,
    montant: 4000,
    pondere: 1200,
    rdvSept: 2,
    prochainRdv: null,
    retards: 4,
  },
  frise: [],
  issues: { gagnees: 0, perdues: 0 },
  priorites: [],
  prochains: [],
};
const monter = (
  j: Journee = journee(),
  reponse: unknown = { simulation: false, id: 't1' },
  statut = 200,
) => {
  const ecriture = () => ({ statut, corps: reponse });
  const api = simulerApi({
    'GET /api/journee': j,
    'GET /api/crm/accueil': ACCUEIL,
    'GET /api/captures': [],
    'GET /api/relances': { actions: [], reportsJours: [1], dernierLot: null },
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

  it('montre la tâche, le temps restant et le compte à rebours', async () => {
    monter();
    expect((await titre()).textContent).toBe('Rappeler');
    expect(screen.getByText('20 min')).toBeTruthy();
    expect(screen.getByText(/dans 33 min/)).toBeTruthy();
    expect(screen.getAllByText(/Dernier échange fictif/).length).toBeGreaterThan(0);
    expect(screen.getByText('06 39 98 00 01')).toBeTruthy();
  });

  it('ne garde ni frise horaire, ni « Ensuite », ni les sept prochains jours', async () => {
    monter();
    await titre();
    expect(screen.queryByRole('region', { name: 'Ma journée' })).toBeNull();
    expect(screen.queryByText('Ensuite')).toBeNull();
    expect(screen.queryByText(/7 prochains jours/)).toBeNull();
    expect(screen.queryByText('Visite')).toBeNull();
  });

  it('range la suite de la journée sans l’élément en cours', async () => {
    monter(
      journee({
        elements: [
          {
            genre: 'bloc',
            id: 't1',
            titre: 'Rappeler',
            debut: '2026-12-01T09:00:00.000Z',
            fin: '2026-12-01T09:20:00.000Z',
            domaine: null,
          },
          {
            genre: 'rdv',
            id: 'r',
            titre: 'Point technique',
            debut: '2026-12-01T09:33:00.000Z',
            fin: '2026-12-01T10:00:00.000Z',
            domaine: null,
          },
          {
            genre: 'bloc',
            id: 't2',
            titre: 'Écrire',
            debut: '2026-12-01T10:00:00.000Z',
            fin: '2026-12-01T10:20:00.000Z',
            domaine: null,
          },
          {
            genre: 'plage',
            id: null,
            titre: 'Pause',
            debut: '2026-12-01T11:00:00.000Z',
            fin: '2026-12-01T11:30:00.000Z',
            domaine: null,
          },
        ],
      }),
    );
    await titre();
    const suite = screen.getByRole('region', { name: 'La suite de ma journée' });
    expect(
      [...suite.querySelectorAll('li')].map((li) => li.textContent!.replace(/\s+/g, ' ')),
    ).toEqual([
      expect.stringContaining('Point technique'),
      expect.stringContaining('Écrire'),
      expect.stringContaining('Pause'),
    ]);
    expect(within(suite).getByRole('link', { name: 'Préparer' }).getAttribute('href')).toBe(
      '#/crm/rendez-vous/r',
    );
    expect(within(suite).getByRole('button', { name: 'Fait : Écrire' })).toBeTruthy();
    expect(within(suite).queryByRole('button', { name: 'Fait : Rappeler' })).toBeNull();
  });

  it('fait et reporte depuis la suite', async () => {
    const api = monter(
      journee({
        elements: [
          {
            genre: 'bloc',
            id: 't2',
            titre: 'Écrire',
            debut: '2026-12-01T10:00:00.000Z',
            fin: '2026-12-01T10:20:00.000Z',
            domaine: null,
          },
        ],
      }),
    );
    await titre();
    fireEvent.click(screen.getByRole('button', { name: 'Reporter : Écrire' }));
    await waitFor(() => expect(posts(api)).toEqual(['/api/taches/t2/reporter']));
  });

  it('replie ce qui ne rentre pas et ce qui est fait', async () => {
    monter(journee({ faites: [tache('t9', 'Déjà fait')] }));
    await titre();
    expect(screen.queryByText('Trop long')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Ne rentre pas aujourd’hui · 1/ }));
    expect(screen.getByText('Trop long')).toBeTruthy();
    expect(screen.queryByText('Déjà fait')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Fait aujourd’hui · 1/ }));
    expect(screen.getByText('Déjà fait')).toBeTruthy();
  });

  it('chaque chiffre de « Mes ventes » ouvre sa vue du CRM', async () => {
    monter();
    await titre();
    const ventes = await screen.findByRole('region', { name: 'Mes ventes' });
    await waitFor(() => expect(within(ventes).getAllByRole('link')).toHaveLength(4));
    expect(
      within(ventes)
        .getAllByRole('link')
        .map((l) => l.getAttribute('href')),
    ).toEqual(['#/crm/cycle', '#/crm/opportunites', '#/crm/activites', '#/crm/agenda']);
    expect(ventes.textContent).toMatch(/4\s000\s€/);
  });

  it('ne laisse rien filer : opportunités, relations, compte rendu, captures', async () => {
    monter();
    await titre();
    const zone = screen.getByRole('region', { name: 'À ne pas laisser filer' });
    expect(within(zone).getByRole('link', { name: 'Station' }).getAttribute('href')).toBe(
      '#/crm/opportunites/o1',
    );
    expect(within(zone).getByRole('link', { name: 'Cave Fictive' }).getAttribute('href')).toBe(
      '#/crm/entreprises/e',
    );
    expect(zone.textContent).toContain('40 jours');
    expect(
      within(zone).getByRole('button', { name: 'Compte rendu : Visite terminée' }),
    ).toBeTruthy();
    expect(within(zone).getByRole('button', { name: /0 capture à traiter/ })).toBeTruthy();
  });

  it('renvoie à l’agenda et propose les relances sous leurs nouveaux noms', async () => {
    monter();
    await titre();
    expect(screen.getByRole('link', { name: 'Voir l’agenda' }).getAttribute('href')).toBe(
      '#/crm/agenda',
    );
    expect(screen.getByRole('button', { name: 'Enchaîner les relances' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ventiler le surplus' })).toBeTruthy();
  });

  it('en rendez-vous, masque file, relances et ventilation', async () => {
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
    expect(screen.queryByRole('button', { name: 'Enchaîner les relances' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Ventiler le surplus' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'À faire maintenant' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Ouvrir la fiche' }).getAttribute('href')).toBe(
      '#/crm/entreprises/e',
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
      'GET /api/crm/accueil': ACCUEIL,
      'GET /api/captures': [],
      'GET /api/relances': { actions: [], reportsJours: [1], dernierLot: null },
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
