// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LigneContact, LigneEntreprise, LigneOpportunite } from '../../../src/crm/fiches.js';
import type { TacheVue } from '../../../src/crm/taches.js';
import { simulerApi } from '../simuler-api.js';
import { Activites } from './listes/Activites.js';
import { Contacts } from './listes/Contacts.js';
import { Entreprises } from './listes/Entreprises.js';
import { Opportunites } from './listes/Opportunites.js';
import { Selecteur } from './listes/Table.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  location.hash = '';
});

const position = { genre: 'etape' as const, etapeId: 'offre', label: 'Offre' };
const entreprise = (o: Partial<LigneEntreprise>): LigneEntreprise => ({
  priorite: null,
  auRadar: false,
  id: 'a',
  nom: 'Cave Fictive',
  secteur: 'Viticulture',
  ville: 'Ville-Démo',
  domaine: 'Commercial',
  nbPersonnes: 3,
  dernierEchange: '2026-09-14T10:00:00.000Z',
  rythmeJours: 30,
  refroidit: true,
  joursSansEchange: 77,
  prochaineAction: { texte: null, date: null },
  position,
  contacts: [
    { id: 'p1', nom: 'Alix Démo' },
    { id: 'p2', nom: 'Lou Maquette' },
    { id: 'p3', nom: 'Noa Prototype' },
  ],
  opportunites: 2,
  ...o,
});
const entreprises = [
  entreprise({}),
  entreprise({
    id: 'b',
    nom: 'Labo Fictif',
    secteur: null,
    ville: null,
    domaine: 'R&D',
    dernierEchange: null,
    refroidit: false,
    position: { genre: 'aucune' },
    contacts: [],
    opportunites: 0,
  }),
];
const contact = (o: Partial<LigneContact>): LigneContact => ({
  priorite: null,
  auRadar: false,
  id: 'p1',
  nom: 'Alix Démo',
  fonction: 'Gérance',
  email: 'alix@example.com',
  telephone: null,
  entreprise: { id: 'a', nom: 'Cave Fictive' },
  position: { genre: 'gagnee' },
  dernierEchange: null,
  incomplet: false,
  ...o,
});
const contacts = [
  contact({}),
  contact({ id: 'p4', nom: 'lou@example.com', entreprise: null, incomplet: true }),
];
const opportunite = (o: Partial<LigneOpportunite>): LigneOpportunite => ({
  priorite: null,
  auRadar: false,
  id: 'o1',
  titre: 'Station',
  entreprise: { id: 'a', nom: 'Cave Fictive' },
  contact: null,
  etape: 'offre',
  position,
  horsPipeline: false,
  clos: null,
  montant: 1000,
  echeance: null,
  prochaineAction: { texte: 'Rappeler', date: '2026-12-02' },
  enRetard: false,
  ...o,
});
const opportunites = [
  opportunite({}),
  opportunite({
    id: 'o2',
    titre: 'Déplacée',
    entreprise: null,
    position: { genre: 'aucune' },
    horsPipeline: true,
    montant: null,
    prochaineAction: { texte: null, date: null },
  }),
];
const tache = (id: string, titre: string, echeance: string | null): TacheVue => ({
  id,
  titre,
  type: 'appel',
  priorite: null,
  domaine: null,
  echeance,
  fait: false,
  organisation: { id: 'a', nom: 'Cave Fictive' },
  contact: null,
  contexte: null,
});
const activites = {
  enRetard: [tache('t1', 'Rappeler', '2026-11-20T13:00:00.000Z')],
  duJour: [tache('t2', 'Écrire', '2026-12-01T08:00:00.000Z')],
  aVenir: [tache('t3', 'Sans date', null)],
};
const routes = (extra: Record<string, unknown> = {}) =>
  simulerApi({
    'GET /api/entreprises': entreprises,
    'GET /api/contacts': contacts,
    'GET /api/opportunites': opportunites,
    'GET /api/activites': activites,
    ...extra,
  });
const colonnes = () => screen.getAllByRole('columnheader').map((c) => c.textContent);
const ligne = (texte: string) => screen.getByText(texte).closest('tr')!;
const cliquer = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

describe('listes', () => {
  it('entreprises : colonnes et valeurs', async () => {
    routes();
    render(<Entreprises domaines={['Commercial', 'R&D']} />);
    await screen.findByText('Cave Fictive');
    expect(colonnes()).toEqual([
      'Nom',
      'Contacts',
      'Opportunités ouvertes',
      'Position dans le cycle',
      'Dernier échange',
    ]);
    expect(ligne('Cave Fictive').textContent).toContain('Alix Démo, Lou Maquette + 1');
    expect(ligne('Cave Fictive').textContent).toContain('Offre');
    expect(within(ligne('Labo Fictif')).getAllByText('—').length).toBeGreaterThanOrEqual(3);
  });

  it('entreprises : filtres repliés, par domaine et refroidissement', async () => {
    routes();
    render(<Entreprises domaines={['Commercial', 'R&D']} />);
    await screen.findByText('Cave Fictive');
    expect(screen.queryByRole('button', { name: 'R&D' })).toBeNull();
    cliquer('Filtres');
    cliquer('R&D');
    expect(screen.queryByText('Cave Fictive')).toBeNull();
    cliquer('Relations qui refroidissent');
    expect(screen.getByText('Aucune entreprise pour ces filtres.')).toBeTruthy();
    cliquer('Tous');
    expect(screen.getByText('Cave Fictive')).toBeTruthy();
    expect(screen.queryByText('Labo Fictif')).toBeNull();
  });

  it('contacts : colonnes et fiches à compléter', async () => {
    routes();
    render(<Contacts />);
    await screen.findByText('Alix Démo');
    expect(colonnes()).toEqual(['Nom', 'Entreprise', 'Position dans le cycle', 'Dernier échange']);
    expect(ligne('Alix Démo').textContent).toContain('Gagnée');
    cliquer('1 fiche à compléter');
    expect(screen.queryByText('Alix Démo')).toBeNull();
    expect(screen.getByText('lou@example.com')).toBeTruthy();
  });

  it('montre la priorité dans les trois listes', async () => {
    simulerApi({
      'GET /api/entreprises': [entreprise({ priorite: 'haute' })],
      'GET /api/contacts': [contact({ priorite: 'basse' })],
      'GET /api/opportunites': [opportunite({ priorite: 'moyenne' })],
    });
    render(
      <>
        <Entreprises domaines={[]} />
        <Contacts />
        <Opportunites />
      </>,
    );
    expect(await screen.findByText('Priorité haute')).toBeTruthy();
    expect(screen.getByText('Priorité basse')).toBeTruthy();
    expect(screen.getByText('Priorité moyenne')).toBeTruthy();
  });

  it('opportunités : colonnes et hors pipeline', async () => {
    routes();
    render(<Opportunites />);
    await screen.findByText('Station');
    expect(colonnes()).toEqual(['Opportunité', 'Position', 'Montant', 'Prochaine activité']);
    expect(ligne('Station').textContent).toContain('Cave Fictive');
    expect(ligne('Station').textContent).toContain('Rappeler');
    expect(ligne('Déplacée').textContent).toContain('Hors du pipeline');
    expect(ligne('Déplacée').textContent).toContain('Aucune activité prévue');
  });

  it.each([
    ['entreprises', <Entreprises key="e" domaines={[]} />, 'Cave Fictive', '#/crm/entreprises/a'],
    ['contacts', <Contacts key="c" />, 'Alix Démo', '#/crm/contacts/p1'],
    ['opportunités', <Opportunites key="o" />, 'Station', '#/crm/opportunites/o1'],
  ])('%s : la ligne s’ouvre au clic et à Entrée', async (_, liste, texte, adresse) => {
    routes();
    render(liste);
    await screen.findByText(texte);
    fireEvent.click(ligne(texte));
    expect(location.hash).toBe(adresse);
    location.hash = '';
    expect(ligne(texte).getAttribute('tabindex')).toBe('0');
    fireEvent.keyDown(ligne(texte), { key: 'Enter' });
    expect(location.hash).toBe(adresse);
  });

  it('activités : trois groupes, fait et report à une date choisie', async () => {
    const api = routes({
      'POST /api/taches/t1/fait': { simulation: true },
      'POST /api/taches/t1/reporter': { simulation: false },
    });
    render(<Activites />);
    await screen.findByText('Rappeler');
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
      'En retard',
      'Aujourd’hui',
      'À venir',
    ]);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Marquer faite : Rappeler' }));
    expect(await screen.findByText('Simulation : rien n’a été écrit dans HubSpot.')).toBeTruthy();
    const bouton = screen.getByRole('button', { name: 'Reporter : Rappeler' }) as HTMLButtonElement;
    expect(bouton.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Nouvelle date : Rappeler'), {
      target: { value: '2026-12-08' },
    });
    fireEvent.click(bouton);
    await screen.findByText('Enregistré dans HubSpot.');
    expect(api.appels.filter((a) => a.method === 'POST')).toEqual([
      { method: 'POST', chemin: '/api/taches/t1/fait', corps: {} },
      {
        method: 'POST',
        chemin: '/api/taches/t1/reporter',
        corps: { echeance: '2026-12-08T13:00:00.000Z' },
      },
    ]);
  });

  it('relie les quatre listes avec leurs nombres', async () => {
    routes();
    render(<Selecteur courante="contacts" />);
    const nav = screen.getByRole('navigation', { name: 'Objets liés' });
    await waitFor(() =>
      expect([...nav.querySelectorAll('a')].map((a) => a.textContent)).toEqual([
        'Entreprises2',
        'Contacts2',
        'Opportunités2',
        'Activités3',
      ]),
    );
    expect(
      within(nav)
        .getByRole('link', { name: /Contacts/ })
        .getAttribute('aria-current'),
    ).toBe('page');
  });

  it('n’emploie ni « client » ni « organisation »', async () => {
    routes();
    render(
      <>
        <Selecteur courante="entreprises" />
        <Entreprises domaines={['Commercial']} />
        <Contacts />
        <Opportunites />
        <Activites />
      </>,
    );
    await screen.findByRole('checkbox', { name: 'Marquer faite : Rappeler' });
    await screen.findByText('Station');
    expect(document.body.textContent).not.toMatch(/client|organisation|affaire|prospect/i);
  });
});
