// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FicheDetail } from '../../../src/crm/fiches.js';
import { etatSain, simulerApi } from '../simuler-api.js';
import { Panneau } from './fiche/Panneau.js';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const etapes = [
  { id: 'rdv', label: 'Rendez-vous', ordre: 0, clos: false, gagne: false, probabilite: 20 },
  { id: 'offre', label: 'Offre', ordre: 1, clos: false, gagne: false, probabilite: 50 },
  { id: 'signe', label: 'Signé', ordre: 2, clos: true, gagne: true, probabilite: 100 },
  { id: 'livre', label: 'Livré', ordre: 3, clos: true, gagne: true, probabilite: 100 },
  { id: 'perdu', label: 'Perdu', ordre: 4, clos: true, gagne: false, probabilite: 0 },
];
const position = { genre: 'etape' as const, etapeId: 'offre', label: 'Offre' };
const commune = {
  suivi: {
    etapeRadar: null,
    priorite: null,
    apporteur: null,
    gestionnaire: null,
    apporteurHerite: false,
    auRadar: false,
  },
  position,
  chaine: {
    entreprise: { principal: { id: 'a', nom: 'Cave Fictive' }, autres: 0 },
    contact: { principal: { id: 'p1', nom: 'Lou Maquette' }, autres: 1 },
    opportunite: { principal: null, autres: 0 },
    activites: 1,
  },
  liens: {
    entreprises: [],
    contacts: [
      { id: 'p1', nom: 'Lou Maquette' },
      { id: 'p2', nom: 'Noa Prototype' },
    ],
    opportunites: [{ id: 'o1', nom: 'Station', position }],
  },
  activites: [
    {
      id: 't1',
      titre: 'Rappeler',
      type: 'appel' as const,
      priorite: null,
      domaine: null,
      echeance: '2026-12-02T09:00:00.000Z',
      fait: false,
      organisation: null,
      contact: null,
      contexte: null,
    },
  ],
  reunions: [{ id: 'r1', titre: 'Visite', debut: '2026-11-20T09:00:00.000Z', compteRendu: true }],
  historique: [
    {
      id: 'h1',
      type: 'note',
      titre: null,
      at: '2026-09-01T10:00:00.000Z',
      resume: 'Ancienne',
      personne: null,
    },
    {
      id: 'h2',
      type: 'appel',
      titre: 'Récent',
      at: '2026-11-01T10:00:00.000Z',
      resume: '<img src=x onerror=alert(1)>',
      personne: 'Lou Maquette',
    },
  ],
  engagements: [
    {
      id: 'g1',
      sens: 'nous' as const,
      texte: 'Envoyer la fiche',
      echeance: '2026-11-30',
      fait: false,
      enRetard: true,
      tache: true,
    },
    {
      id: 'g2',
      sens: 'eux' as const,
      texte: 'Transmettre le relevé',
      echeance: null,
      fait: false,
      enRetard: false,
      tache: false,
    },
  ],
};
const entreprise: FicheDetail = {
  ...commune,
  type: 'entreprise',
  id: 'a',
  nom: 'Cave Fictive',
  entreprise: {
    id: 'a',
    nom: 'Cave Fictive',
    secteur: 'Viticulture',
    ville: 'Ville-Démo',
    domaine: 'Commercial',
    nbPersonnes: 2,
    dernierEchange: null,
    rythmeJours: 30,
    refroidit: false,
    joursSansEchange: null,
    prochaineAction: { texte: 'Rappeler', date: '2026-12-02' },
    contexte: 'Contexte fictif',
    site: 'example.com',
    prochaineActionSaisie: 'Rappeler',
  },
};
const contact: FicheDetail = {
  ...commune,
  type: 'contact',
  id: 'p1',
  nom: 'Lou Maquette',
  liens: { ...commune.liens, contacts: [], entreprises: [{ id: 'a', nom: 'Cave Fictive' }] },
  contact: {
    priorite: null,
    auRadar: false,
    id: 'p1',
    nom: 'Lou Maquette',
    fonction: 'Gérance',
    email: 'lou@example.com',
    telephone: '06 39 98 00 01',
    entreprise: { id: 'a', nom: 'Cave Fictive' },
    position,
    dernierEchange: null,
    incomplet: false,
    baseLegale: 'Base de test',
    prochaineAction: null,
    domaineRelation: null,
    rythmeContactJours: null,
  },
};
const opportunite: FicheDetail = {
  ...commune,
  type: 'affaire',
  id: 'o1',
  nom: 'Station',
  chaine: {
    ...commune.chaine,
    opportunite: { principal: { id: 'o1', nom: 'Station' }, autres: 0 },
  },
  liens: { ...commune.liens, opportunites: [] },
  opportunite: {
    priorite: null,
    auRadar: false,
    id: 'o1',
    titre: 'Station',
    entreprise: { id: 'a', nom: 'Cave Fictive' },
    contact: { id: 'p1', nom: 'Lou Maquette' },
    etape: 'offre',
    position,
    horsPipeline: false,
    clos: null,
    montant: 1000,
    echeance: '2026-12-31',
    prochaineAction: { texte: 'Rappeler', date: '2026-12-02' },
    enRetard: false,
    motif: null,
    prochaineEtape: 'Chiffrer',
  },
};
const CHEMINS = { entreprise: 'entreprises', contact: 'contacts', affaire: 'opportunites' };

function monter(donnees: FicheDetail = entreprise, o: { reponse?: unknown; statut?: number } = {}) {
  const ecriture = () => ({
    statut: o.statut ?? 200,
    corps: o.reponse ?? { simulation: false, id: 'x' },
  });
  const chemin = `/api/${CHEMINS[donnees.type]}/${donnees.id}`;
  const api = simulerApi({
    [`GET ${chemin}`]: donnees,
    'GET /api/etapes': etapes,
    'GET /api/etat': etatSain,
    'GET /api/entreprises': [],
    'GET /api/executant': { vu: null, disponible: false },
    'PATCH /api/organisations/a': ecriture,
    'PATCH /api/contacts/p1': ecriture,
    'POST /api/contacts': ecriture,
    'POST /api/notes': ecriture,
    'POST /api/taches': ecriture,
    'POST /api/taches/t1/fait': ecriture,
    'POST /api/affaires/o1/etape': ecriture,
    'POST /api/engagements/g1/fait': ecriture,
  });
  const fermer = vi.fn();
  render(<Panneau type={donnees.type} id={donnees.id} fermer={fermer} />);
  return { api, fermer };
}
const pret = (nom = 'Cave Fictive') => screen.findByRole('heading', { level: 2, name: nom });
const cliquer = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const onglet = (name: RegExp) => fireEvent.click(screen.getByRole('tab', { name }));
const saisir = (nom: string, value: string) =>
  fireEvent.change(screen.getByLabelText(nom), { target: { value } });
const champ = (nom: string) => screen.getByLabelText(nom) as HTMLInputElement;
const details = () => cliquer('Afficher les détails');
const ecrits = (api: ReturnType<typeof monter>['api']) =>
  api.appels.filter((a) => a.method !== 'GET');

describe('fiche : disposition', () => {
  it('range titre, chaîne, frise, onglets, détails puis le suivi', async () => {
    monter();
    await pret();
    const dialogue = screen.getByRole('dialog', { name: 'Cave Fictive' });
    const reperes = [
      screen.getByRole('heading', { level: 2, name: 'Cave Fictive' }),
      screen.getByRole('navigation', { name: 'Objets liés' }),
      await screen.findByRole('list', { name: 'Étapes' }),
      screen.getByRole('tablist'),
      screen.getByRole('button', { name: 'Afficher les détails' }),
      screen.getByLabelText('Nouvelle note'),
      screen.getByRole('button', { name: 'Planifier une activité' }),
      screen.getByRole('button', { name: 'Ajouter un compte rendu' }),
      screen.getByRole('region', { name: 'Activités à venir' }),
      screen.getByRole('region', { name: 'Nos engagements' }),
      screen.getByRole('list', { name: 'Historique' }),
    ];
    reperes.forEach((r, i) => {
      expect(dialogue.contains(r)).toBe(true);
      if (i) {
        expect(
          reperes[i - 1]!.compareDocumentPosition(r) & Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy();
      }
    });
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual([
      'Vue d’ensemble',
      'Activités',
      'Réunions',
      'Liens',
    ]);
  });

  it('replie les détails jusqu’à la demande', async () => {
    monter();
    await pret();
    expect(screen.queryByText('Contexte fictif')).toBeNull();
    const bouton = screen.getByRole('button', { name: 'Afficher les détails' });
    expect(bouton.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(bouton);
    expect(screen.getByText('Contexte fictif')).toBeTruthy();
    expect(bouton.getAttribute('aria-expanded')).toBe('true');
  });

  it('montre la chaîne : « + 1 » ouvre les liens, un maillon vide dit « Aucun »', async () => {
    monter();
    await pret();
    const chaine = screen.getByRole('navigation', { name: 'Objets liés' });
    expect(within(chaine).getByRole('link', { name: 'Lou Maquette' }).getAttribute('href')).toBe(
      '#/crm/contacts/p1',
    );
    expect(within(chaine).getByText('Aucun')).toBeTruthy();
    expect(within(chaine).queryByRole('link', { name: 'Cave Fictive' })).toBeNull();
    cliquer('+ 1');
    expect(screen.getByRole('tab', { name: 'Liens' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('link', { name: 'Noa Prototype' }).getAttribute('href')).toBe(
      '#/crm/contacts/p2',
    );
    expect(screen.getByRole('link', { name: 'Station' }).getAttribute('href')).toBe(
      '#/crm/opportunites/o1',
    );
  });

  it('liste activités et réunions dans leurs onglets', async () => {
    const { api } = monter();
    await pret();
    onglet(/Réunions/);
    expect(screen.getByRole('link', { name: 'Visite' }).getAttribute('href')).toBe(
      '#/crm/rendez-vous/r1',
    );
    expect(screen.getByText('Compte rendu fait')).toBeTruthy();
    onglet(/Activités/);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Marquer faite : Rappeler' }));
    await screen.findByText('Enregistré dans HubSpot.');
    expect(ecrits(api)).toMatchObject([{ chemin: '/api/taches/t1/fait' }]);
  });

  it('classe l’historique du plus récent au plus ancien, en texte seul', async () => {
    monter();
    await pret();
    const items = screen.getByRole('list', { name: 'Historique' }).querySelectorAll('li');
    expect(items[0]!.textContent).toContain('Récent');
    expect(items[1]!.textContent).toContain('Ancienne');
    expect(items[0]!.textContent).toContain('<img src=x onerror=alert(1)>');
    expect(items[0]!.querySelector('img')).toBeNull();
  });

  it('dit « Fiche inconnue. » et se ferme', async () => {
    simulerApi({ 'GET /api/etapes': etapes });
    const fermer = vi.fn();
    vi.stubGlobal(
      'fetch',
      async () => new Response('{"error":"Fiche inconnue."}', { status: 404 }),
    );
    render(<Panneau type="contact" id="zz" fermer={fermer} />);
    expect(await screen.findByText('Fiche inconnue.')).toBeTruthy();
    cliquer('Fermer');
    expect(fermer).toHaveBeenCalled();
  });

  it('se ferme à Échap, sauf pendant un compte rendu', async () => {
    const { fermer } = monter();
    await pret();
    cliquer('Ajouter un compte rendu');
    expect(screen.getByRole('dialog', { name: 'Compte rendu' })).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(fermer).not.toHaveBeenCalled();
    fireEvent.click(
      within(screen.getByRole('dialog', { name: 'Compte rendu' })).getByRole('button', {
        name: 'Fermer',
      }),
    );
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(fermer).toHaveBeenCalledTimes(1);
    cliquer('Fermer');
    expect(fermer).toHaveBeenCalledTimes(2);
  });

  it('prend le focus à l’ouverture et le rend à la fermeture', async () => {
    const avant = document.createElement('button');
    document.body.append(avant);
    avant.focus();
    monter();
    await pret();
    expect(document.activeElement).toBe(screen.getByRole('dialog', { name: 'Cave Fictive' }));
    cleanup();
    expect(document.activeElement).toBe(avant);
    avant.remove();
  });
});

describe('fiche : étapes', () => {
  it('gagne ou perd avec la première étape close qui convient', async () => {
    const { api } = monter(opportunite);
    await pret('Station');
    fireEvent.click(await screen.findByRole('button', { name: 'Gagnée' }));
    await screen.findByText('Enregistré dans HubSpot.');
    cliquer('Perdue');
    await waitFor(() => expect(ecrits(api)).toHaveLength(2));
    expect(ecrits(api).map((a) => [a.chemin, a.corps])).toEqual([
      ['/api/affaires/o1/etape', { etape: 'signe' }],
      ['/api/affaires/o1/etape', { etape: 'perdu' }],
    ]);
  });

  it('change d’étape par la frise', async () => {
    const { api } = monter(opportunite);
    await pret('Station');
    const frise = await screen.findByRole('list', { name: 'Étapes' });
    expect(within(frise).getByRole('button', { name: 'Offre' }).getAttribute('aria-current')).toBe(
      'step',
    );
    fireEvent.click(within(frise).getByRole('button', { name: 'Rendez-vous' }));
    await waitFor(() => expect(ecrits(api)).toMatchObject([{ corps: { etape: 'rdv' } }]));
  });

  it('n’offre ni issue ni changement hors du pipeline', async () => {
    monter({
      ...opportunite,
      position: { genre: 'aucune' },
      opportunite: { ...opportunite.opportunite, horsPipeline: true },
    } as FicheDetail);
    await pret('Station');
    const frise = await screen.findByRole('list', { name: 'Étapes' });
    expect(within(frise).queryByRole('button')).toBeNull();
    expect(screen.getByText('Hors du pipeline')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Gagnée' })).toBeNull();
  });

  it('ne change pas les étapes depuis une entreprise', async () => {
    monter();
    await pret();
    const frise = await screen.findByRole('list', { name: 'Étapes' });
    expect(within(frise).queryByRole('button')).toBeNull();
    expect(within(frise).getByText('Offre').getAttribute('aria-current')).toBe('step');
    expect(screen.queryByRole('button', { name: 'Gagnée' })).toBeNull();
  });
});

describe('fiche : écritures', () => {
  it('envoie les champs modifiés d’une entreprise', async () => {
    const { api } = monter();
    await pret();
    details();
    await screen.findByRole('option', { name: 'R&D' });
    saisir('Domaine', 'R&D');
    saisir('Rythme de contact (jours)', '45');
    saisir('Prochaine action', 'Visiter');
    cliquer('Enregistrer');
    await waitFor(() =>
      expect(api.appels).toContainEqual({
        method: 'PATCH',
        chemin: '/api/organisations/a',
        corps: { domaineRelation: 'R&D', rythmeContactJours: 45, prochaineAction: 'Visiter' },
      }),
    );
    expect(await screen.findByText('Enregistré dans HubSpot.')).toBeTruthy();
  });

  it('envoie les champs modifiés d’un contact', async () => {
    const { api } = monter(contact);
    await pret('Lou Maquette');
    details();
    expect(screen.getByText('Base de test')).toBeTruthy();
    saisir('Fonction', 'Direction');
    saisir('E-mail', 'direction@example.com');
    saisir('Téléphone', '');
    cliquer('Enregistrer');
    await waitFor(() =>
      expect(ecrits(api).map((a) => [a.chemin, a.corps])).toEqual([
        [
          '/api/contacts/p1',
          { fonction: 'Direction', email: 'direction@example.com', telephone: null },
        ],
      ]),
    );
  });

  it('n’envoie rien quand rien n’a changé', async () => {
    const { api } = monter();
    await pret();
    details();
    cliquer('Enregistrer');
    expect(await screen.findByText('Aucun changement à enregistrer.')).toBeTruthy();
    expect(ecrits(api)).toEqual([]);
  });

  it('après une simulation, revient aux valeurs du serveur', async () => {
    monter(entreprise, { reponse: { simulation: true } });
    await pret();
    details();
    saisir('Prochaine action', 'Visiter');
    cliquer('Enregistrer');
    expect(await screen.findByText('Simulation : rien n’a été écrit dans HubSpot.')).toBeTruthy();
    await waitFor(() => expect(champ('Prochaine action').value).toBe('Rappeler'));
  });

  it('après une erreur, garde la saisie', async () => {
    monter(entreprise, { statut: 502, reponse: { error: 'HubSpot a répondu 400' } });
    await pret();
    details();
    saisir('Prochaine action', 'Visiter');
    cliquer('Enregistrer');
    expect(await screen.findByText('HubSpot a répondu 400')).toBeTruthy();
    expect(champ('Prochaine action').value).toBe('Visiter');
  });

  it('lit les détails d’une opportunité sans les modifier', async () => {
    monter(opportunite);
    await pret('Station');
    details();
    expect(screen.getByText('Chiffrer')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Enregistrer' })).toBeNull();
  });

  it.each([
    ['entreprise', entreprise, { type: 'entreprise', id: 'a' }],
    ['contact', contact, { type: 'contact', id: 'p1' }],
    ['opportunité', opportunite, { type: 'affaire', id: 'o1' }],
  ])('note sur la fiche : %s', async (_, donnees, cible) => {
    const { api } = monter(donnees);
    await pret(donnees.nom);
    const bouton = screen.getByRole('button', { name: 'Ajouter la note' }) as HTMLButtonElement;
    saisir('Nouvelle note', '   ');
    expect(bouton.disabled).toBe(true);
    saisir('Nouvelle note', 'Visite faite');
    fireEvent.click(bouton);
    await waitFor(() =>
      expect(ecrits(api)).toMatchObject([{ corps: { cible, texte: 'Visite faite' } }]),
    );
    await waitFor(() => expect(champ('Nouvelle note').value).toBe(''));
  });

  it('en simulation, garde la note saisie', async () => {
    monter(entreprise, { reponse: { simulation: true } });
    await pret();
    saisir('Nouvelle note', 'Long compte rendu');
    cliquer('Ajouter la note');
    await screen.findByText('Simulation : rien n’a été écrit dans HubSpot.');
    expect(champ('Nouvelle note').value).toBe('Long compte rendu');
  });

  it.each([
    ['entreprise', entreprise, { entrepriseId: 'a' }],
    ['contact', contact, { contactId: 'p1' }],
    ['opportunité', opportunite, { opportuniteId: 'o1' }],
  ])('planifie une activité : %s', async (_, donnees, cibles) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-01T08:00:00Z'));
    const { api } = monter(donnees);
    await pret(donnees.nom);
    cliquer('Planifier une activité');
    saisir('Sujet', 'Visiter');
    saisir('Jour', '2026-12-04');
    cliquer('Ajouter');
    await screen.findByText('Enregistré dans HubSpot.');
    expect(ecrits(api)[0]!.corps).toEqual({
      titre: 'Visiter',
      type: 'tache',
      echeance: '2026-12-04T08:30:00.000Z',
      ...cibles,
    });
    expect(screen.queryByLabelText('Sujet')).toBeNull();
  });

  it('en simulation, garde l’activité saisie', async () => {
    monter(entreprise, { reponse: { simulation: true } });
    await pret();
    cliquer('Planifier une activité');
    saisir('Sujet', 'Visiter');
    cliquer('Ajouter');
    await screen.findByText('Simulation : rien n’a été écrit dans HubSpot.');
    expect(champ('Sujet').value).toBe('Visiter');
  });

  it('ajoute une personne depuis les liens, et la garde en simulation', async () => {
    const { api } = monter(entreprise, { reponse: { simulation: true } });
    await pret();
    onglet(/Liens/);
    cliquer('Ajouter une personne');
    saisir('Prénom', 'Eden');
    saisir('Nom', 'Brouillon');
    saisir('E-mail', 'eden@example.com');
    cliquer('Créer le contact');
    await screen.findByText('Simulation : rien n’a été écrit dans HubSpot.');
    expect(ecrits(api)[0]!.corps).toEqual({
      entrepriseId: 'a',
      prenom: 'Eden',
      nom: 'Brouillon',
      champs: { email: 'eden@example.com' },
    });
    expect(champ('Prénom').value).toBe('Eden');
  });

  it('sépare nos engagements des leurs et coche l’un d’eux', async () => {
    const { api } = monter();
    await pret();
    const nous = screen.getByRole('region', { name: 'Nos engagements' });
    expect(nous.textContent).toContain('Envoyer la fiche');
    expect(nous.textContent).toContain('En retard');
    expect(screen.getByRole('region', { name: 'Leurs engagements' }).textContent).toContain(
      'Transmettre le relevé',
    );
    fireEvent.click(screen.getByLabelText('Envoyer la fiche'));
    await screen.findByText('Enregistré dans HubSpot.');
    expect(ecrits(api)[0]).toEqual({
      method: 'POST',
      chemin: '/api/engagements/g1/fait',
      corps: { fait: true },
    });
  });

  it.each([
    ['entreprise', entreprise, { entrepriseId: 'a' }],
    ['contact', contact, { entrepriseId: 'a', contactId: 'p1' }],
    ['opportunité', opportunite, { entrepriseId: 'a' }],
  ])('rattache le compte rendu : %s', async (_, donnees, cibles) => {
    const { api } = monter(donnees);
    api.routes['POST /api/captures'] = () => ({ statut: 500, corps: { error: 'Panne' } });
    await pret(donnees.nom);
    cliquer('Ajouter un compte rendu');
    const cr = screen.getByRole('dialog', { name: 'Compte rendu' });
    const texte = within(cr).getByLabelText('Texte en vrac');
    fireEvent.change(texte, { target: { value: 'Vu sur place' } });
    fireEvent.blur(texte);
    await waitFor(() =>
      expect(ecrits(api)[0]!.corps).toEqual({
        type: 'compte_rendu',
        texte: 'Vu sur place',
        ...cibles,
      }),
    );
  });

  it('n’offre pas de compte rendu à une opportunité sans entreprise', async () => {
    monter({
      ...opportunite,
      chaine: { ...opportunite.chaine, entreprise: { principal: null, autres: 0 } },
    } as FicheDetail);
    await pret('Station');
    expect(screen.queryByRole('button', { name: 'Ajouter un compte rendu' })).toBeNull();
  });
});
