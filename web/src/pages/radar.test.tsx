// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FicheDetail } from '../../../src/crm/fiches.js';
import { choisirProfil } from '../profil.js';
import { simulerApi } from '../simuler-api.js';
import { Panneau } from './fiche/Panneau.js';
import { Priorite } from './radar/Priorite.js';
import { Profil } from './radar/Profil.js';

beforeEach(() => {
  localStorage.clear();
  choisirProfil(null);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const profils = [
  { id: 'p1', nom: 'Profil Un', actif: true },
  { id: 'p2', nom: 'Profil Deux', actif: true },
];
const cliquer = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const choisir = (nom: string, value: string) =>
  fireEvent.change(screen.getByLabelText(nom), { target: { value } });

describe('« Je suis »', () => {
  it('propose les profils actifs et garde le choix', async () => {
    simulerApi({ 'GET /api/profils': [...profils, { id: 'p3', nom: 'Ancien', actif: false }] });
    render(<Profil />);
    await screen.findByRole('option', { name: 'Profil Un' });
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Aucun',
      'Profil Deux',
      'Profil Un',
    ]);
    choisir('Je suis', 'p1');
    expect(localStorage.getItem('eausee-profil')).toBe('p1');
    cleanup();
    simulerApi({ 'GET /api/profils': profils });
    render(<Profil />);
    await screen.findByRole('option', { name: 'Profil Un' });
    expect((screen.getByLabelText('Je suis') as HTMLSelectElement).value).toBe('p1');
  });

  it('oublie un profil qui n’existe plus ou qui est désactivé', async () => {
    choisirProfil('disparu');
    simulerApi({ 'GET /api/profils': [...profils, { id: 'p3', nom: 'Ancien', actif: false }] });
    render(<Profil />);
    await screen.findByRole('option', { name: 'Profil Un' });
    await waitFor(() => expect(localStorage.getItem('eausee-profil')).toBeNull());
    expect((screen.getByLabelText('Je suis') as HTMLSelectElement).value).toBe('');
    choisirProfil('p3');
    await waitFor(() => expect(localStorage.getItem('eausee-profil')).toBeNull());
  });

  it('garde un profil actif au rechargement', async () => {
    choisirProfil('p2');
    simulerApi({ 'GET /api/profils': profils });
    render(<Profil />);
    await screen.findByRole('option', { name: 'Profil Un' });
    expect(localStorage.getItem('eausee-profil')).toBe('p2');
  });

  it('tolère un stockage refusé', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('refusé');
    });
    simulerApi({ 'GET /api/profils': profils });
    render(<Profil />);
    await screen.findByRole('option', { name: 'Profil Un' });
    choisir('Je suis', 'p2');
    expect((screen.getByLabelText('Je suis') as HTMLSelectElement).value).toBe('p2');
    vi.restoreAllMocks();
  });

  it('crée un profil et le choisit, jamais sans nom', async () => {
    const api = simulerApi({
      'GET /api/profils': profils,
      'POST /api/profils': { id: 'p9', nom: 'Profil Neuf', actif: true },
    });
    render(<Profil />);
    await screen.findByRole('option', { name: 'Profil Un' });
    cliquer('Ajouter un profil');
    const creer = screen.getByRole('button', { name: 'Créer le profil' }) as HTMLButtonElement;
    expect(creer.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Nom du profil'), { target: { value: 'Profil Neuf' } });
    api.routes['GET /api/profils'] = [...profils, { id: 'p9', nom: 'Profil Neuf', actif: true }];
    fireEvent.click(creer);
    await waitFor(() => expect(localStorage.getItem('eausee-profil')).toBe('p9'));
    expect(api.appels.find((a) => a.method === 'POST')!.corps).toEqual({ nom: 'Profil Neuf' });
  });

  it('dit l’erreur et garde le nom saisi', async () => {
    simulerApi({
      'GET /api/profils': profils,
      'POST /api/profils': () => ({ statut: 409, corps: { error: 'Ce profil existe déjà.' } }),
    });
    render(<Profil />);
    await screen.findByRole('option', { name: 'Profil Un' });
    cliquer('Ajouter un profil');
    fireEvent.change(screen.getByLabelText('Nom du profil'), { target: { value: 'Profil Un' } });
    cliquer('Créer le profil');
    expect(await screen.findByText('Ce profil existe déjà.')).toBeTruthy();
    expect((screen.getByLabelText('Nom du profil') as HTMLInputElement).value).toBe('Profil Un');
  });
});

describe('priorité', () => {
  it('montre trois barres et un mot, rien sans priorité', () => {
    const { container, rerender } = render(<Priorite valeur="haute" />);
    expect(screen.getByText('Priorité haute')).toBeTruthy();
    expect(container.querySelectorAll('i.plein')).toHaveLength(3);
    rerender(<Priorite valeur="basse" />);
    expect(container.querySelectorAll('i.plein')).toHaveLength(1);
    rerender(<Priorite valeur={null} />);
    expect(container.textContent).toBe('');
  });
});

const suivi = {
  etapeRadar: null,
  priorite: null,
  apporteur: null,
  gestionnaire: null,
  apporteurHerite: false,
  auRadar: false,
};
const fiche = (o: object = {}, s: object = {}) =>
  ({
    type: 'affaire',
    id: 'o1',
    nom: 'Station',
    position: { genre: 'etape', etapeId: 'rdv', label: 'Rendez-vous' },
    chaine: {
      entreprise: { principal: { id: 'a', nom: 'Cave Fictive' }, autres: 0 },
      contact: { principal: null, autres: 0 },
      opportunite: { principal: { id: 'o1', nom: 'Station' }, autres: 0 },
      activites: 0,
    },
    liens: { entreprises: [], contacts: [], opportunites: [] },
    activites: [],
    reunions: [],
    historique: [],
    engagements: [],
    suivi: { ...suivi, ...s },
    opportunite: {
      priorite: null,
      auRadar: false,
      id: 'o1',
      titre: 'Station',
      entreprise: { id: 'a', nom: 'Cave Fictive' },
      contact: null,
      etape: 'rdv',
      position: { genre: 'etape', etapeId: 'rdv', label: 'Rendez-vous' },
      horsPipeline: false,
      clos: null,
      montant: 1000,
      echeance: null,
      prochaineAction: { texte: null, date: null },
      enRetard: false,
      motif: null,
      prochaineEtape: null,
    },
    ...o,
  }) as unknown as FicheDetail;
const etapes = [
  { id: 'rdv', label: 'Rendez-vous', ordre: 0, clos: false, gagne: false, probabilite: 10 },
  { id: 'offre', label: 'Offre', ordre: 1, clos: false, gagne: false, probabilite: 50 },
];
const monter = (f: FicheDetail, extra: Record<string, unknown> = {}) => {
  const api = simulerApi({
    'GET /api/opportunites/o1': f,
    'GET /api/etapes': etapes,
    'GET /api/profils': [...profils, { id: 'p3', nom: 'Ancien', actif: false }],
    'GET /api/etat': {
      sources: [],
      ecritures: { serveur: true, reglage: false, reelles: false },
      domaines: [],
    },
    'PUT /api/suivis/affaire/o1': suivi,
    'POST /api/affaires/o1/etape': { simulation: false, id: 'o1' },
    ...extra,
  });
  render(<Panneau type="affaire" id="o1" fermer={() => {}} />);
  return api;
};
const puts = (api: ReturnType<typeof monter>) => api.appels.filter((a) => a.method === 'PUT');

describe('suivi sur la fiche', () => {
  it('règle priorité, apporteur et gestionnaire, sans passer par HubSpot', async () => {
    const api = monter(fiche());
    await screen.findByRole('heading', { level: 2, name: 'Station' });
    await screen.findAllByRole('option', { name: 'Profil Un' });
    choisir('Priorité', 'haute');
    await waitFor(() => expect(puts(api)).toHaveLength(1));
    choisir('Apporteur', 'p1');
    choisir('Gestionnaire', 'p2');
    await waitFor(() => expect(puts(api)).toHaveLength(3));
    expect(puts(api).map((a) => [a.chemin, a.corps])).toEqual([
      ['/api/suivis/affaire/o1', { priorite: 'haute' }],
      ['/api/suivis/affaire/o1', { apporteurId: 'p1' }],
      ['/api/suivis/affaire/o1', { gestionnaireId: 'p2' }],
    ]);
    expect(screen.queryByText(/HubSpot/)).toBeNull();
  });

  it('efface par « Non attribué » et dit ce qui est hérité', async () => {
    const api = monter(
      fiche({}, { apporteur: { id: 'p1', nom: 'Profil Un', actif: true }, apporteurHerite: true }),
    );
    await screen.findByRole('heading', { level: 2, name: 'Station' });
    expect(await screen.findByText(/hérité/)).toBeTruthy();
    choisir('Apporteur', '');
    await waitFor(() => expect(puts(api)).toHaveLength(1));
    expect(puts(api)[0]!.corps).toEqual({ apporteurId: null });
  });

  it('garde un profil désactivé déjà attribué, et « Non attribué » sinon', async () => {
    monter(fiche({}, { gestionnaire: { id: 'p3', nom: 'Ancien', actif: false } }));
    await screen.findByRole('heading', { level: 2, name: 'Station' });
    await screen.findAllByRole('option', { name: 'Profil Un' });
    expect((screen.getByLabelText('Gestionnaire') as HTMLSelectElement).value).toBe('p3');
    expect((screen.getByLabelText('Apporteur') as HTMLSelectElement).value).toBe('');
    expect(within(screen.getByLabelText('Apporteur')).getByText('Non attribué')).toBeTruthy();
    expect(within(screen.getByLabelText('Apporteur')).queryByText('Ancien')).toBeNull();
  });

  it('propose l’étiquette Radar aux fiches au Radar seulement', async () => {
    const api = monter(fiche({}, { auRadar: true }));
    await screen.findByRole('heading', { level: 2, name: 'Station' });
    choisir('Étape du Radar', 'repondu');
    await waitFor(() => expect(puts(api)).toHaveLength(1));
    expect(puts(api)[0]!.corps).toEqual({ etapeRadar: 'repondu' });
    cleanup();
    monter(fiche());
    await screen.findByRole('heading', { level: 2, name: 'Station' });
    expect(screen.queryByLabelText('Étape du Radar')).toBeNull();
  });

  it('garde la saisie et dit l’erreur quand l’écriture échoue', async () => {
    monter(fiche(), {
      'PUT /api/suivis/affaire/o1': () => ({ statut: 400, corps: { error: 'Profil inconnu.' } }),
    });
    await screen.findByRole('heading', { level: 2, name: 'Station' });
    await screen.findAllByRole('option', { name: 'Profil Un' });
    choisir('Apporteur', 'p1');
    expect((await screen.findByRole('alert')).textContent).toContain('Profil inconnu.');
  });

  it('envoie le profil courant avec un changement d’étape', async () => {
    choisirProfil('p1');
    const api = monter(fiche());
    await screen.findByRole('heading', { level: 2, name: 'Station' });
    fireEvent.click(await screen.findByRole('button', { name: 'Offre' }));
    await waitFor(() =>
      expect(api.appels.filter((a) => a.method === 'POST')[0]!.corps).toEqual({
        etape: 'offre',
        auteurId: 'p1',
      }),
    );
  });

  it('n’envoie pas d’auteur sans profil', async () => {
    const api = monter(fiche());
    await screen.findByRole('heading', { level: 2, name: 'Station' });
    fireEvent.click(await screen.findByRole('button', { name: 'Offre' }));
    await waitFor(() =>
      expect(api.appels.filter((a) => a.method === 'POST')[0]!.corps).toEqual({ etape: 'offre' }),
    );
  });
});
