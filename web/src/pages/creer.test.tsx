// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { simulerApi } from '../simuler-api.js';
import { Creer } from './crm/Creer.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  location.hash = '';
});

const entreprises = [{ id: 'a', nom: 'Cave Fictive', contacts: [{ id: 'p1', nom: 'Lou' }] }];
const etapes = [
  { id: 'rdv', label: 'Rendez-vous', ordre: 0, clos: false },
  { id: 'ok', label: 'Signé', ordre: 1, clos: true },
];
const ok = { simulation: false, id: 'n1' };
function monter(extra: Record<string, unknown> = {}) {
  const api = simulerApi({
    'GET /api/entreprises': entreprises,
    'GET /api/opportunites': [{ id: 'o1', titre: 'Station', clos: null }],
    'GET /api/etapes': etapes,
    'GET /api/entreprise-pour-adresse?email=eden%40example.com': {
      entreprise: { id: 'a', nom: 'Cave Fictive' },
      domaine: 'example.com',
    },
    'GET /api/entreprise-pour-adresse?email=eden%40example.org': {
      entreprise: null,
      domaine: 'example.org',
    },
    'GET /api/entreprise-pour-adresse?email=eden%40example.net': {
      entreprise: null,
      domaine: null,
    },
    'POST /api/doublons': [],
    'POST /api/entreprises': { simulation: false, id: 'e2' },
    'POST /api/contacts': ok,
    'POST /api/opportunites': ok,
    'POST /api/taches': ok,
    ...extra,
  });
  render(<Creer />);
  return api;
}
type Api = ReturnType<typeof monter>;
const cliquer = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const ouvrir = async (quoi: string) => {
  cliquer('Créer');
  fireEvent.click(screen.getByRole('menuitem', { name: quoi }));
  await screen.findByRole('dialog');
};
const saisir = (nom: string, value: string) =>
  fireEvent.change(screen.getByLabelText(nom), { target: { value } });
const quitter = (nom: string) => fireEvent.blur(screen.getByLabelText(nom));
const valeur = (nom: string) => (screen.getByLabelText(nom) as HTMLInputElement).value;
const valider = () => cliquer('Créer la fiche');
// Writes only: asking for look-alikes writes nothing.
const ecrits = (api: Api) =>
  api.appels
    .filter((a) => a.method === 'POST' && a.chemin !== '/api/doublons')
    .map((a) => [a.chemin, a.corps]);
const choisirEntreprise = async () => {
  await screen.findByRole('option', { name: 'Cave Fictive' });
  saisir('Entreprise', 'a');
};

describe('créer', () => {
  it('propose les quatre choix', () => {
    monter();
    cliquer('Créer');
    expect(screen.getAllByRole('menuitem').map((m) => m.textContent)).toEqual([
      'Contact',
      'Entreprise',
      'Opportunité',
      'Activité',
    ]);
  });

  it('retrouve l’entreprise par l’adresse et ouvre la fiche créée', async () => {
    const api = monter();
    await ouvrir('Contact');
    await screen.findByRole('option', { name: 'Cave Fictive' });
    saisir('Prénom', 'Eden');
    saisir('E-mail', 'eden@example.com');
    quitter('E-mail');
    await waitFor(() => expect(valeur('Entreprise')).toBe('a'));
    valider();
    await waitFor(() => expect(location.hash).toBe('#/crm/contacts/n1'));
    expect(ecrits(api)).toEqual([
      [
        '/api/contacts',
        {
          entrepriseId: 'a',
          prenom: 'Eden',
          nom: '',
          champs: { email: 'eden@example.com' },
        },
      ],
    ]);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('ne crée l’entreprise d’un domaine inconnu qu’après coche', async () => {
    const api = monter();
    await ouvrir('Contact');
    saisir('Prénom', 'Eden');
    saisir('E-mail', 'eden@example.org');
    quitter('E-mail');
    const coche = (await screen.findByRole('checkbox', {
      name: /Créer aussi l’entreprise/,
    })) as HTMLInputElement;
    expect(coche.checked).toBe(false);
    expect(
      (screen.getByRole('button', { name: 'Créer la fiche' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    fireEvent.click(coche);
    expect(valeur('Nom de l’entreprise')).toBe('example.org');
    saisir('Nom de l’entreprise', 'Atelier Démo');
    valider();
    await waitFor(() => expect(location.hash).toBe('#/crm/contacts/n1'));
    expect(ecrits(api)).toMatchObject([
      ['/api/entreprises', { nom: 'Atelier Démo', site: 'example.org' }],
      ['/api/contacts', { entrepriseId: 'e2' }],
    ]);
  });

  it('ne propose rien pour une messagerie grand public', async () => {
    monter();
    await ouvrir('Contact');
    saisir('E-mail', 'eden@example.net');
    quitter('E-mail');
    await screen.findByText('Choisissez une entreprise.');
    expect(screen.queryByRole('checkbox', { name: /Créer aussi/ })).toBeNull();
  });

  it('garde l’entreprise créée quand le contact est refusé', async () => {
    const api = monter({
      'POST /api/contacts': () => ({ statut: 502, corps: { error: 'HubSpot a répondu 400' } }),
    });
    await ouvrir('Contact');
    saisir('Prénom', 'Eden');
    saisir('E-mail', 'eden@example.org');
    quitter('E-mail');
    fireEvent.click(await screen.findByRole('checkbox', { name: /Créer aussi/ }));
    api.routes['GET /api/entreprises'] = [
      ...entreprises,
      { id: 'e2', nom: 'example.org', contacts: [] },
    ];
    valider();
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Entreprise créée, mais pas le contact. HubSpot a répondu 400',
    );
    await waitFor(() => expect(valeur('Entreprise')).toBe('e2'));
    expect(screen.queryByRole('checkbox', { name: /Créer aussi/ })).toBeNull();
    expect(valeur('Prénom')).toBe('Eden');
    api.routes['POST /api/contacts'] = ok;
    valider();
    await waitFor(() => expect(location.hash).toBe('#/crm/contacts/n1'));
    expect(ecrits(api).filter(([c]) => c === '/api/entreprises')).toHaveLength(1);
  });

  it('n’applique pas la coche à une autre adresse', async () => {
    const api = monter();
    await ouvrir('Contact');
    saisir('Prénom', 'Eden');
    saisir('E-mail', 'eden@example.org');
    quitter('E-mail');
    fireEvent.click(await screen.findByRole('checkbox', { name: /Créer aussi/ }));
    // Another address of an unknown company: the tick given for the first does not carry over.
    api.routes['GET /api/entreprise-pour-adresse?email=eden%40example.net'] = {
      entreprise: null,
      domaine: 'beta.example.net',
    };
    saisir('E-mail', 'eden@example.net');
    quitter('E-mail');
    const coche = (await screen.findByRole('checkbox', {
      name: /beta\.example\.net/,
    })) as HTMLInputElement;
    expect(coche.checked).toBe(false);
    expect(
      (screen.getByRole('button', { name: 'Créer la fiche' }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it('retire la coche quand l’adresse n’a plus de domaine propre', async () => {
    monter();
    await ouvrir('Contact');
    saisir('Prénom', 'Eden');
    saisir('E-mail', 'eden@example.org');
    quitter('E-mail');
    fireEvent.click(await screen.findByRole('checkbox', { name: /Créer aussi/ }));
    saisir('E-mail', '');
    expect(screen.queryByRole('checkbox', { name: /Créer aussi/ })).toBeNull();
    expect(
      (screen.getByRole('button', { name: 'Créer la fiche' }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it('ne se contredit pas quand le contact est créé mais non rattaché', async () => {
    const api = monter({
      'POST /api/contacts': () => ({
        statut: 502,
        corps: { error: 'Contact créé mais non rattaché à l’entreprise. HubSpot a répondu 400' },
      }),
    });
    await ouvrir('Contact');
    saisir('Prénom', 'Eden');
    saisir('E-mail', 'eden@example.org');
    quitter('E-mail');
    fireEvent.click(await screen.findByRole('checkbox', { name: /Créer aussi/ }));
    api.routes['GET /api/entreprises'] = [
      ...entreprises,
      { id: 'e2', nom: 'example.org', contacts: [] },
    ];
    valider();
    const texte = (await screen.findByRole('alert')).textContent!;
    expect(texte).toContain('Entreprise créée.');
    expect(texte).toContain('Contact créé mais non rattaché à l’entreprise.');
    expect(texte).not.toContain('pas le contact');
  });

  it('montre les fiches semblables et attend « Créer quand même »', async () => {
    const api = monter({
      'POST /api/doublons': [{ type: 'entreprise', id: 'a', nom: 'Cave Fictive', detail: '' }],
    });
    await ouvrir('Entreprise');
    saisir('Nom', 'Cave Fictive');
    valider();
    expect((await screen.findByRole('link', { name: 'Cave Fictive' })).getAttribute('href')).toBe(
      '#/crm/entreprises/a',
    );
    expect(ecrits(api)).toEqual([]);
    cliquer('Créer quand même');
    await waitFor(() => expect(location.hash).toBe('#/crm/entreprises/e2'));
    expect(ecrits(api)).toEqual([['/api/entreprises', { nom: 'Cave Fictive' }]]);
  });

  it('redemande après un changement de saisie', async () => {
    monter({
      'POST /api/doublons': [{ type: 'entreprise', id: 'a', nom: 'Cave Fictive', detail: '' }],
    });
    await ouvrir('Entreprise');
    saisir('Nom', 'Cave Fictive');
    valider();
    await screen.findByRole('button', { name: 'Créer quand même' });
    saisir('Nom', 'Cave');
    expect(screen.queryByRole('button', { name: 'Créer quand même' })).toBeNull();
  });

  it('crée une opportunité avec ses liens', async () => {
    const api = monter();
    await ouvrir('Opportunité');
    saisir('Titre', 'Bassin');
    await choisirEntreprise();
    saisir('Contact', 'p1');
    await screen.findByRole('option', { name: 'Rendez-vous' });
    expect(screen.queryByRole('option', { name: 'Signé' })).toBeNull();
    saisir('Montant', '1200');
    saisir('Échéance', '2026-12-31');
    valider();
    await waitFor(() => expect(location.hash).toBe('#/crm/opportunites/n1'));
    expect(ecrits(api)).toEqual([
      [
        '/api/opportunites',
        {
          titre: 'Bassin',
          entrepriseId: 'a',
          contactId: 'p1',
          etape: 'rdv',
          montant: 1200,
          echeance: '2026-12-31',
        },
      ],
    ]);
  });

  it.each([
    ['simulation', 200, { simulation: true }, 'Simulation : rien n’a été écrit dans HubSpot.'],
    ['erreur', 502, { error: 'HubSpot a répondu 403' }, 'HubSpot a répondu 403'],
  ])('%s : le formulaire reste', async (_, statut, corps, message) => {
    monter({ 'POST /api/entreprises': () => ({ statut, corps }) });
    await ouvrir('Entreprise');
    saisir('Nom', 'Atelier Démo');
    valider();
    expect(await screen.findByText(message)).toBeTruthy();
    expect(valeur('Nom')).toBe('Atelier Démo');
    expect(location.hash).toBe('');
  });

  it('n’envoie qu’une fois pendant l’envoi', async () => {
    const api = monter();
    await ouvrir('Entreprise');
    saisir('Nom', 'Atelier Démo');
    const bouton = screen.getByRole('button', { name: 'Créer la fiche' }) as HTMLButtonElement;
    fireEvent.submit(bouton.closest('form')!);
    expect(bouton.disabled).toBe(true);
    fireEvent.submit(bouton.closest('form')!);
    await waitFor(() => expect(location.hash).toBe('#/crm/entreprises/e2'));
    expect(ecrits(api)).toHaveLength(1);
  });

  it('crée une activité rattachée à une opportunité', async () => {
    const api = monter();
    await ouvrir('Activité');
    await screen.findByRole('option', { name: 'Station' });
    saisir('Rattachée à', 'opportuniteId:o1');
    saisir('Sujet', 'Chiffrer');
    saisir('Jour', '2026-12-04');
    cliquer('Ajouter');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(ecrits(api)).toEqual([
      [
        '/api/taches',
        {
          titre: 'Chiffrer',
          type: 'tache',
          echeance: '2026-12-04T08:30:00.000Z',
          opportuniteId: 'o1',
        },
      ],
    ]);
    expect(screen.getByText('Enregistré dans HubSpot.')).toBeTruthy();
  });

  it('prend le focus à l’ouverture et le rend à la fermeture', async () => {
    monter();
    cliquer('Créer');
    const bouton = screen.getByRole('button', { name: 'Créer' });
    fireEvent.click(screen.getByRole('menuitem', { name: 'Entreprise' }));
    const dialogue = await screen.findByRole('dialog');
    expect(document.activeElement).toBe(dialogue);
    cliquer('Fermer');
    expect(document.activeElement).toBe(bouton);
  });

  it('se ferme à Échap', async () => {
    monter();
    await ouvrir('Entreprise');
    fireEvent.keyDown(within(screen.getByRole('dialog')).getByLabelText('Nom'), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
