// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LigneOpportunite } from '../../../src/crm/fiches.js';
import { simulerApi } from '../simuler-api.js';
import { Cycle } from './cycle/Cycle.js';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-01T10:00:00Z'));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const etape = (id: string, label: string, ordre: number, clos = false, gagne = false) => ({
  id,
  label,
  ordre,
  clos,
  gagne,
  probabilite: 0,
});
const etapes = [
  etape('rdv', 'Rendez-vous', 0),
  etape('devis', 'Proposition', 1),
  etape('ok', 'Signé', 2, true, true),
  etape('ko', 'Abandonné', 3, true),
];
const affaire = (o: Partial<LigneOpportunite>): LigneOpportunite => ({
  priorite: null,
  auRadar: false,
  id: '1',
  titre: 'Station',
  entreprise: { id: 'a', nom: 'Cave Fictive' },
  contact: null,
  etape: 'rdv',
  position: { genre: 'etape', etapeId: 'rdv', label: 'Rendez-vous' },
  horsPipeline: false,
  clos: null,
  montant: 1000,
  echeance: null,
  prochaineAction: { texte: 'Rappeler', date: '2026-12-02' },
  enRetard: false,
  ...o,
});
const opportunites = [
  affaire({}),
  affaire({
    id: '2',
    titre: 'Voirie',
    entreprise: null,
    montant: null,
    prochaineAction: { texte: null, date: null },
  }),
  affaire({
    id: '3',
    titre: 'Compost',
    etape: 'devis',
    enRetard: true,
    prochaineAction: { texte: 'Relancer', date: '2026-11-20' },
  }),
  affaire({ id: '4', titre: 'Orpheline', etape: 'inconnue' }),
  affaire({
    id: '5',
    titre: 'Bassin',
    etape: 'devis',
    prochaineAction: { texte: 'Visiter', date: '2026-12-01' },
  }),
  affaire({ id: '6', titre: 'Déplacée', horsPipeline: true, position: { genre: 'aucune' } }),
  affaire({ id: '7', titre: 'Conclue', etape: 'ok', clos: 'gagne', position: { genre: 'gagnee' } }),
];
const accueil = {
  indicateurs: {
    ouvertes: 5,
    montant: 4000,
    pondere: 1200,
    rdvSept: 0,
    prochainRdv: null,
    retards: 0,
    ventesComptees: null,
  },
  radar: {
    total: 3,
    sousEtapes: [
      { id: 'a_enrichir', label: 'À enrichir', nombre: 1 },
      { id: 'pret', label: 'Prêts à contacter', nombre: 0 },
      { id: 'contacte', label: 'Contactés', nombre: 0 },
      { id: 'repondu', label: 'Ont répondu', nombre: 2 },
    ],
    fiches: [
      { type: 'entreprise', id: 'e1', nom: 'Labo Fictif', etape: 'a_enrichir', priorite: 'haute' },
      { type: 'contact', id: 'c1', nom: 'Alix Démo', etape: 'repondu', priorite: null },
      { type: 'affaire', id: 'r1', nom: 'Piste', etape: 'repondu', priorite: null },
    ],
  },
  frise: [
    { id: 'rdv', label: 'Rendez-vous', nombre: 2, montant: 1000 },
    { id: 'devis', label: 'Proposition', nombre: 2, montant: 2000 },
    { id: 'autres', label: 'Autres', nombre: 1, montant: 1000 },
  ],
  issues: { gagnees: 1, perdues: 0 },
  priorites: [],
  prochains: [],
};
const monter = async (reponse: unknown = { simulation: false, id: '1' }, statut = 200) => {
  const api = simulerApi({
    'GET /api/opportunites': opportunites,
    'GET /api/etapes': etapes,
    'GET /api/crm/accueil': accueil,
    'POST /api/affaires/1/etape': () => ({ statut, corps: reponse }),
    'PUT /api/suivis/entreprise/e1': { etapeRadar: 'pret' },
    'PUT /api/suivis/contact/c1': { etapeRadar: 'pret' },
  });
  render(<Cycle />);
  await screen.findByRole('link', { name: 'Station' });
  await screen.findByRole('button', { name: /Proposition/ });
  return api;
};
const colonne = (nom: string) => screen.getByRole('region', { name: nom });
const cliquer = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const carte = (titre: string) => screen.getByRole('link', { name: titre }).closest('article')!;
const transfert = () => ({ dataTransfer: { setData: vi.fn(), getData: () => '' } });
const posts = (api: Awaited<ReturnType<typeof monter>>) =>
  api.appels.filter((a) => a.method === 'POST');

describe('Radar dans le cycle', () => {
  it('place les fiches au Radar avant le pipeline, avec leur type', async () => {
    await monter();
    expect(within(colonne('À enrichir')).getByText('Labo Fictif')).toBeTruthy();
    expect(within(colonne('À enrichir')).getByText('Entreprise')).toBeTruthy();
    expect(within(colonne('Ont répondu')).getByText('Alix Démo')).toBeTruthy();
    expect(within(colonne('Ont répondu')).getByText('Piste')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Alix Démo' }).getAttribute('href')).toBe(
      '#/crm/contacts/c1',
    );
    expect(screen.getByRole('link', { name: 'Piste' }).getAttribute('href')).toBe(
      '#/crm/opportunites/r1',
    );
  });

  it('n’affiche pas une opportunité du Radar dans les colonnes du pipeline', async () => {
    await monter();
    expect(within(colonne('Rendez-vous')).queryByText('Piste')).toBeNull();
  });

  it('déplace une fiche d’une sous-étape à l’autre', async () => {
    const api = await monter();
    fireEvent.dragStart(carte('Labo Fictif'), transfert());
    fireEvent.drop(colonne('Prêts à contacter'), transfert());
    await waitFor(() =>
      expect(api.appels.filter((a) => a.method === 'PUT')).toEqual([
        { method: 'PUT', chemin: '/api/suivis/entreprise/e1', corps: { etapeRadar: 'pret' } },
      ]),
    );
  });

  it('ne dépose pas une fiche du Radar dans le pipeline, ni l’inverse', async () => {
    const api = await monter();
    fireEvent.dragStart(carte('Labo Fictif'), transfert());
    fireEvent.drop(colonne('Proposition'), transfert());
    fireEvent.dragStart(carte('Station'), transfert());
    fireEvent.drop(colonne('Contactés'), transfert());
    expect(api.appels.filter((a) => a.method !== 'GET')).toEqual([]);
  });
});

describe('cycle de vente', () => {
  it('a une colonne par étape ouverte, puis « Autres », sans le hors pipeline', async () => {
    await monter();
    expect(screen.getAllByRole('region').map((r) => r.getAttribute('aria-label'))).toEqual([
      'À enrichir',
      'Prêts à contacter',
      'Contactés',
      'Ont répondu',
      'Rendez-vous',
      'Proposition',
      'Autres',
    ]);
    expect(within(colonne('Autres')).getByText('Orpheline')).toBeTruthy();
    expect(screen.queryByText('Déplacée')).toBeNull();
    expect(screen.queryByText('Conclue')).toBeNull();
    cliquer('Liste');
    expect(screen.getByText('Déplacée').closest('tr')!.textContent).toContain('Hors du pipeline');
  });

  it('montre la priorité sur les cartes qui en ont une', async () => {
    await monter();
    expect(within(carte('Station')).queryByText(/Priorité/)).toBeNull();
    cleanup();
    opportunites[0] = affaire({ priorite: 'moyenne' });
    await monter();
    expect(within(carte('Station')).getByText('Priorité moyenne')).toBeTruthy();
  });

  it('montre montant, titre, entreprise et prochaine activité', async () => {
    await monter();
    expect(carte('Station').textContent).toMatch(/1\s000\s€/);
    expect(carte('Station').textContent).toContain('Cave Fictive');
    expect(carte('Station').textContent).toContain('2 déc. 2026');
    expect(carte('Voirie').textContent).toContain('—');
    expect(carte('Voirie').textContent).toContain('Aucune activité prévue');
    expect(carte('Compost').textContent).toContain('En retard');
    expect(carte('Bassin').textContent).toContain('Aujourd’hui');
    expect(screen.getByRole('link', { name: 'Station' }).getAttribute('href')).toBe(
      '#/crm/opportunites/1',
    );
  });

  it('affiche le total et la prévision pondérée', async () => {
    await monter();
    expect(screen.getByText(/Total ouvert/).textContent).toMatch(/4\s000\s€/);
    expect(screen.getByText(/Prévision pondérée/).textContent).toMatch(/1\s200\s€/);
  });

  it('met en évidence la colonne choisie dans la frise', async () => {
    await monter();
    expect(colonne('Proposition').getAttribute('aria-current')).toBeNull();
    cliquer(/Proposition/);
    expect(colonne('Proposition').getAttribute('aria-current')).toBe('true');
  });

  it('replie les filtres : en retard, sans activité, clôturées', async () => {
    await monter();
    expect(screen.queryByRole('button', { name: 'En retard' })).toBeNull();
    cliquer('Filtres');
    cliquer('En retard');
    expect(screen.queryByText('Station')).toBeNull();
    expect(screen.getByText('Compost')).toBeTruthy();
    cliquer('Sans activité');
    expect(screen.getByText('Voirie')).toBeTruthy();
    expect(screen.queryByText('Compost')).toBeNull();
    cliquer('Toutes');
    cliquer('Clôturées');
    expect(within(colonne('Gagnées')).getByText('Conclue')).toBeTruthy();
  });

  it('montre les zones de clôture pendant un glissement seulement', async () => {
    await monter();
    expect(screen.queryByText(/Déposer ici/)).toBeNull();
    fireEvent.dragStart(carte('Station'), transfert());
    expect(screen.getByText('Déposer ici : gagnée')).toBeTruthy();
    expect(screen.getByText('Déposer ici : perdue')).toBeTruthy();
    fireEvent.dragEnd(carte('Station'), transfert());
    expect(screen.queryByText(/Déposer ici/)).toBeNull();
  });

  it.each([
    ['une colonne', () => colonne('Proposition'), 'devis'],
    ['la zone gagnée', () => screen.getByText('Déposer ici : gagnée'), 'ok'],
    ['la zone perdue', () => screen.getByText('Déposer ici : perdue'), 'ko'],
  ])('déposer sur %s change l’étape', async (_, cible, id) => {
    const api = await monter();
    fireEvent.dragStart(carte('Station'), transfert());
    fireEvent.drop(cible(), transfert());
    await waitFor(() =>
      expect(posts(api)).toEqual([
        { method: 'POST', chemin: '/api/affaires/1/etape', corps: { etape: id } },
      ]),
    );
    expect(await screen.findByText('Enregistré dans HubSpot.')).toBeTruthy();
    expect(screen.queryByText(/Déposer ici/)).toBeNull();
  });

  it('ne change rien quand la carte revient dans sa colonne ou dans « Autres »', async () => {
    const api = await monter();
    for (const nom of ['Rendez-vous', 'Autres']) {
      fireEvent.dragStart(carte('Station'), transfert());
      fireEvent.drop(colonne(nom), transfert());
    }
    expect(posts(api)).toEqual([]);
  });

  it('après un échec, alerte et laisse la carte à sa place', async () => {
    await monter({ error: 'HubSpot a répondu 500' }, 502);
    fireEvent.dragStart(carte('Station'), transfert());
    fireEvent.drop(colonne('Proposition'), transfert());
    expect((await screen.findByRole('alert')).textContent).toContain('HubSpot a répondu 500');
    expect(within(colonne('Rendez-vous')).getByText('Station')).toBeTruthy();
  });
});
