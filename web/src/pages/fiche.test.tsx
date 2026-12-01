// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { simulerApi } from '../simuler-api.js';
import { Fiche } from './Fiche.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const fiche = {
  engagements: [
    {
      id: 'g1',
      sens: 'nous',
      texte: 'Envoyer la fiche',
      echeance: '2026-11-30',
      fait: false,
      enRetard: true,
      tache: true,
    },
    {
      id: 'g2',
      sens: 'eux',
      texte: 'Transmettre le relevé',
      echeance: null,
      fait: false,
      enRetard: false,
      tache: false,
    },
  ],
  organisation: {
    id: 'a',
    nom: 'Cave Fictive',
    secteur: 'Viticulture',
    ville: 'Ville-Démo',
    domaine: 'Commercial',
    contexte: 'Contexte fictif',
    site: 'example.com',
    rythmeJours: 30,
    refroidit: false,
    prochaineAction: { texte: 'Rappeler', date: '2026-12-02' },
    prochaineActionSaisie: 'Rappeler',
  },
  personnes: [
    {
      id: 'p1',
      nom: 'Lou Maquette',
      fonction: 'Gérance',
      email: 'lou@example.com',
      telephone: '06 39 98 00 01',
      baseLegale: 'Base de test',
      prochaineAction: null,
    },
    {
      id: 'p2',
      nom: 'Noa Prototype',
      fonction: null,
      email: 'noa@example.com',
      telephone: null,
      baseLegale: null,
      prochaineAction: null,
    },
  ],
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
  affaires: [],
};

const monter = (
  reponse: unknown = { simulation: false, id: 'a' },
  statut = 200,
  donnees: unknown = fiche,
) => {
  const ecriture = () => ({ statut, corps: reponse });
  const api = simulerApi({
    'GET /api/organisations/a': donnees,
    'PATCH /api/organisations/a': ecriture,
    'POST /api/contacts': ecriture,
    'POST /api/notes': ecriture,
  });
  render(<Fiche id="a" domaines={['Commercial', 'R&D']} />);
  return api;
};
const prochaine = () =>
  screen.getByRole('textbox', { name: 'Prochaine action' }) as HTMLInputElement;
const saisir = (nom: string, value: string) =>
  fireEvent.change(screen.getByLabelText(nom), { target: { value } });
const cliquer = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

describe('Fiche', () => {
  it('envoie les trois champs', async () => {
    const api = monter();
    await screen.findByRole('heading', { name: 'Cave Fictive' });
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

  it('après une simulation, le dit et revient aux valeurs du serveur', async () => {
    monter({ simulation: true });
    await screen.findByRole('heading', { name: 'Cave Fictive' });
    saisir('Prochaine action', 'Visiter');
    cliquer('Enregistrer');
    expect(await screen.findByText('Simulation : rien n’a été écrit dans HubSpot.')).toBeTruthy();
    await waitFor(() => expect(prochaine().value).toBe('Rappeler'));
  });

  it('après une erreur, garde la saisie et affiche le message', async () => {
    monter({ error: 'HubSpot a répondu 400' }, 502);
    await screen.findByRole('heading', { name: 'Cave Fictive' });
    saisir('Prochaine action', 'Visiter');
    cliquer('Enregistrer');
    expect(await screen.findByText('HubSpot a répondu 400')).toBeTruthy();
    expect(prochaine().value).toBe('Visiter');
  });

  it('montre la personne choisie', async () => {
    monter();
    await screen.findByText('06 39 98 00 01');
    expect(screen.getByText('Base de test')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Noa Prototype/ }));
    expect(screen.getByText('noa@example.com')).toBeTruthy();
    expect(screen.queryByText('06 39 98 00 01')).toBeNull();
  });

  it('ajoute une personne', async () => {
    const api = monter();
    await screen.findByRole('heading', { name: 'Cave Fictive' });
    cliquer('Ajouter une personne');
    saisir('Prénom', 'Eden');
    saisir('Nom', 'Brouillon');
    saisir('E-mail', 'eden@example.com');
    cliquer('Créer le contact');
    await waitFor(() =>
      expect(api.appels).toContainEqual({
        method: 'POST',
        chemin: '/api/contacts',
        corps: {
          entrepriseId: 'a',
          prenom: 'Eden',
          nom: 'Brouillon',
          champs: { email: 'eden@example.com' },
        },
      }),
    );
  });

  it('ajoute une note, jamais vide', async () => {
    const api = monter();
    await screen.findByRole('heading', { name: 'Cave Fictive' });
    const bouton = screen.getByRole('button', { name: 'Ajouter la note' }) as HTMLButtonElement;
    saisir('Nouvelle note', '   ');
    expect(bouton.disabled).toBe(true);
    saisir('Nouvelle note', 'Visite faite');
    fireEvent.click(bouton);
    await waitFor(() =>
      expect(api.appels).toContainEqual({
        method: 'POST',
        chemin: '/api/notes',
        corps: { cible: { type: 'entreprise', id: 'a' }, texte: 'Visite faite' },
      }),
    );
    await waitFor(() =>
      expect((screen.getByLabelText('Nouvelle note') as HTMLTextAreaElement).value).toBe(''),
    );
  });

  it('classe l’historique du plus récent au plus ancien, en texte seul', async () => {
    monter();
    await screen.findByRole('heading', { name: 'Cave Fictive' });
    const items = screen.getByRole('list', { name: 'Historique' }).querySelectorAll('li');
    expect(items[0]!.textContent).toContain('Récent');
    expect(items[1]!.textContent).toContain('Ancienne');
    expect(items[0]!.textContent).toContain('<img src=x onerror=alert(1)>');
    expect(items[0]!.querySelector('img')).toBeNull();
  });

  it('n’envoie que le champ modifié, jamais le titre d’une tâche', async () => {
    const sansSaisie = {
      ...fiche,
      organisation: {
        ...fiche.organisation,
        prochaineAction: { texte: 'Relancer le devis', date: '2026-12-02' },
        prochaineActionSaisie: null,
      },
    };
    const api = monter(undefined, 200, sansSaisie);
    await screen.findByRole('heading', { name: 'Cave Fictive' });
    expect(prochaine().value).toBe('');
    saisir('Rythme de contact (jours)', '45');
    cliquer('Enregistrer');
    await screen.findByText('Enregistré dans HubSpot.');
    expect(api.appels.filter((a) => a.method === 'PATCH').map((a) => a.corps)).toEqual([
      { rythmeContactJours: 45 },
    ]);
  });

  it('n’écrit rien quand rien n’a changé', async () => {
    const api = monter();
    await screen.findByRole('heading', { name: 'Cave Fictive' });
    cliquer('Enregistrer');
    expect(await screen.findByText('Aucun changement à enregistrer.')).toBeTruthy();
    expect(api.appels.filter((a) => a.method === 'PATCH')).toEqual([]);
  });

  it('en simulation, garde la note saisie', async () => {
    monter({ simulation: true });
    await screen.findByRole('heading', { name: 'Cave Fictive' });
    saisir('Nouvelle note', 'Long compte rendu');
    cliquer('Ajouter la note');
    await screen.findByText('Simulation : rien n’a été écrit dans HubSpot.');
    expect((screen.getByLabelText('Nouvelle note') as HTMLTextAreaElement).value).toBe(
      'Long compte rendu',
    );
  });

  it('en simulation, garde le formulaire de la personne', async () => {
    monter({ simulation: true });
    await screen.findByRole('heading', { name: 'Cave Fictive' });
    cliquer('Ajouter une personne');
    saisir('Prénom', 'Eden');
    cliquer('Créer le contact');
    await screen.findByText('Simulation : rien n’a été écrit dans HubSpot.');
    expect((screen.getByLabelText('Prénom') as HTMLInputElement).value).toBe('Eden');
  });
});

describe('fiche : comptes rendus et engagements', () => {
  it('sépare nos engagements des leurs et coche l’un d’eux', async () => {
    const api = simulerApi({
      'GET /api/organisations/a': fiche,
      'POST /api/engagements/g1/fait': { simulation: false },
    });
    render(<Fiche id="a" domaines={[]} />);
    const nous = await screen.findByRole('region', { name: 'Nos engagements' });
    expect(nous.textContent).toContain('Envoyer la fiche');
    expect(nous.textContent).toContain('En retard');
    expect(screen.getByRole('region', { name: 'Leurs engagements' }).textContent).toContain(
      'Transmettre le relevé',
    );
    fireEvent.click(screen.getByLabelText('Envoyer la fiche'));
    await screen.findByText('Enregistré dans HubSpot.');
    expect(api.appels.find((x) => x.method === 'POST')).toEqual({
      method: 'POST',
      chemin: '/api/engagements/g1/fait',
      corps: { fait: true },
    });
  });

  it('annonce la simulation d’une coche liée à une tâche', async () => {
    simulerApi({
      'GET /api/organisations/a': fiche,
      'POST /api/engagements/g1/fait': { simulation: true },
    });
    render(<Fiche id="a" domaines={[]} />);
    fireEvent.click(await screen.findByLabelText('Envoyer la fiche'));
    await screen.findByText('Simulation : rien n’a été écrit dans HubSpot.');
  });

  it('ouvre un compte rendu pour cette organisation', async () => {
    simulerApi({
      'GET /api/organisations/a': fiche,
      'GET /api/organisations': [],
      'GET /api/executant': { vu: null, disponible: false },
    });
    render(<Fiche id="a" domaines={[]} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Ajouter un compte rendu' }));
    expect(screen.getByRole('dialog', { name: 'Compte rendu' })).toBeTruthy();
  });
});
