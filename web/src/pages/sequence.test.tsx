// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ActionPreparee } from '../../../src/crm/relances.js';
import { action, file } from '../relances-fictives.js';
import { simulerApi } from '../simuler-api.js';
import { Secretaire } from './secretaire/Secretaire.js';
import { Sequence } from './secretaire/relances/Sequence.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const reussite = {
  simulation: false,
  terminees: 1,
  echecs: [],
  restantes: [],
  suiteCreee: true,
  noteCreee: false,
};
const contexte = {
  historique: [{ date: '2026-11-02', type: 'note', texte: 'Visite fictive' }],
  mails: [],
  erreurMails: null,
};
const url = (cle: string) => `GET /api/relances/contexte?cle=${encodeURIComponent(cle)}`;
const actions = [action(1), action(2, 'retard', { canal: 'appel' })];

function monter(routes: Record<string, unknown> = {}, liste: ActionPreparee[] = actions) {
  const api = simulerApi({
    ...Object.fromEntries(liste.map((a) => [url(a.cle), contexte])),
    'POST /api/relances/conclure': reussite,
    'POST /api/relances/reporter': { ...reussite, deplacees: 1, creee: false },
    'POST /api/relances/ecarter': { ecartees: 1 },
    'POST /api/relances/brouillon': { simulation: false },
    ...routes,
  });
  const fermer = vi.fn();
  const rendu = (masquee: boolean) => (
    <Sequence actions={liste} reportsJours={[1, 3, 7]} masquee={masquee} fermer={fermer} />
  );
  const r = render(rendu(false));
  return { api, fermer, masquer: (m: boolean) => r.rerender(rendu(m)) };
}
const clic = (nom: string | RegExp) => fireEvent.click(screen.getByRole('button', { name: nom }));
const champ = (nom: string) => screen.getByLabelText(nom) as HTMLInputElement;
const saisir = (nom: string, value: string) => fireEvent.change(champ(nom), { target: { value } });
const titre = (texte: string) => screen.findByRole('heading', { name: texte });
const posts = (api: ReturnType<typeof monter>['api']) =>
  api.appels.filter((a) => a.method === 'POST').map((a) => [a.chemin, a.corps]);

describe('séquence de relance', () => {
  it('mène un mail puis un appel jusqu’au bilan', async () => {
    const { api } = monter();
    await titre('Organisation 1');
    expect(screen.getByText('Action 1 sur 2 · Contact 1')).toBeTruthy();
    expect(champ('Objet').value).toBe('Objet 1');
    await screen.findByText('Visite fictive');
    clic('Je l’ai envoyé · suivante');
    await titre('Organisation 2');
    expect(screen.getByText('Ouverture 2')).toBeTruthy();
    clic('Appel passé');
    expect(screen.getByText(/écrit la note « Appel : échange fait »/)).toBeTruthy();
    clic('Compte rendu demain');
    clic('Valider et passer à la suivante');
    await titre('Séquence terminée');
    expect(
      screen.getByText(
        '2 action(s) passée(s) en revue : 2 faite(s), 0 reportée(s) ou écartée(s), 0 laissée(s) pour plus tard.',
      ),
    ).toBeTruthy();
    expect(posts(api)).toEqual([
      ['/api/relances/conclure', { cle: 'entreprise:1', taches: ['t1'], canal: 'email', suite: 0 }],
      [
        '/api/relances/conclure',
        { cle: 'entreprise:2', taches: ['t2'], canal: 'appel', resultat: 'joint', suite: 0 },
      ],
    ]);
  });

  it('propose les suites selon le résultat de l’appel', async () => {
    const { api } = monter({}, [action(1, 'jour', { canal: 'appel' })]);
    await titre('Organisation 1');
    saisir('Résultat de l’appel', 'sans_reponse');
    clic('Appel passé');
    expect(screen.queryByText(/écrit la note/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Compte rendu demain' })).toBeNull();
    clic('Écrire demain');
    clic('Valider et passer à la suivante');
    await titre('Séquence terminée');
    expect(posts(api)[0]![1]).toMatchObject({ resultat: 'sans_reponse', suite: 1 });
  });

  it('envoie le texte modifié au brouillon, une seule fois', async () => {
    const { api } = monter();
    await titre('Organisation 1');
    saisir('Objet', 'Nouvel objet');
    saisir('Mail préparé', 'Nouveau corps');
    clic('Créer le brouillon Gmail');
    fireEvent.click(screen.getByRole('button', { name: 'Créer le brouillon Gmail' }));
    await screen.findByText('Brouillon créé dans Gmail. Rien n’est envoyé.');
    const bouton = screen.getByRole('button', { name: 'Créer le brouillon Gmail' });
    expect(bouton).toHaveProperty('disabled', true);
    expect(posts(api)).toEqual([
      [
        '/api/relances/brouillon',
        {
          cle: 'entreprise:1',
          adresse: 'c1@example.com',
          objet: 'Nouvel objet',
          corps: 'Nouveau corps',
        },
      ],
    ]);
    saisir('Mail préparé', 'Encore');
    expect(bouton).toHaveProperty('disabled', false);
  });

  it('repart du texte préparé à l’action suivante', async () => {
    monter({}, [action(1), action(2)]);
    await titre('Organisation 1');
    saisir('Objet', 'Modifié');
    clic('Passer');
    await titre('Organisation 2');
    expect(champ('Objet').value).toBe('Objet 2');
  });

  it('passe sans rien appeler', async () => {
    const { api } = monter();
    await titre('Organisation 1');
    clic('Passer');
    await titre('Organisation 2');
    expect(posts(api)).toEqual([]);
  });

  it('reporte les tâches de l’action', async () => {
    const { api } = monter();
    await titre('Organisation 1');
    clic('+ 3 jours');
    await titre('Organisation 2');
    expect(posts(api)).toEqual([
      ['/api/relances/reporter', { cle: 'entreprise:1', taches: ['t1'], jours: 3 }],
    ]);
  });

  it('demande confirmation avant d’écarter', async () => {
    const { api } = monter();
    await titre('Organisation 1');
    clic('Pas pertinent');
    expect(posts(api)).toEqual([]);
    clic('Confirmer l’écart');
    await titre('Organisation 2');
    expect(posts(api)).toEqual([
      ['/api/relances/ecarter', { cle: 'entreprise:1', empreintes: ['tache:t1'] }],
    ]);
  });

  it('reste sur une action changée et permet de passer', async () => {
    monter({
      'POST /api/relances/conclure': () => ({
        statut: 409,
        corps: { error: 'Cette action a changé : rechargez la file.' },
      }),
    });
    await titre('Organisation 1');
    saisir('Objet', 'Gardé');
    clic('Je l’ai envoyé · suivante');
    await screen.findByText('Cette action a changé : rechargez la file.');
    expect(champ('Objet').value).toBe('Gardé');
    clic('Passer');
    await titre('Organisation 2');
  });

  it('reste après un échec partiel et ne renvoie que le reste', async () => {
    const deux = action(1, 'jour', {
      taches: ['a', 'b'],
      raisons: ['a', 'b'].map((t) => ({
        source: 'jour' as const,
        empreinte: `tache:${t}`,
        tacheId: t,
        jours: 0,
        texte: t,
      })),
    });
    let tour = 0;
    const { api } = monter(
      {
        'POST /api/relances/conclure': () => ({
          corps: tour++
            ? reussite
            : { ...reussite, terminees: 1, restantes: ['b'], echecs: ['b : refus'] },
        }),
      },
      [deux],
    );
    await titre('Organisation 1');
    clic('Je l’ai envoyé · suivante');
    await screen.findByText(/b : refus/);
    clic('Pas pertinent');
    clic('Confirmer l’écart');
    await titre('Séquence terminée');
    expect(posts(api).at(-1)![1]).toEqual({ cle: 'entreprise:1', empreintes: ['tache:b'] });
  });

  it('renvoie au second essai les seules tâches restantes', async () => {
    let tour = 0;
    const { api } = monter(
      {
        'POST /api/relances/conclure': () => ({
          corps: tour++ ? reussite : { ...reussite, restantes: ['t1'], echecs: ['refus'] },
        }),
      },
      [action(1, 'jour', { taches: ['t0', 't1'] })],
    );
    await titre('Organisation 1');
    clic('Je l’ai envoyé · suivante');
    await screen.findByText(/refus/);
    clic('Je l’ai envoyé · suivante');
    await titre('Séquence terminée');
    expect(posts(api)[1]![1]).toMatchObject({ taches: ['t1'] });
  });

  it('fige la suite choisie après un échec qui l’a déjà créée', async () => {
    monter(
      {
        'POST /api/relances/conclure': { ...reussite, restantes: ['t1'], echecs: ['refus'] },
      },
      [action(1)],
    );
    await titre('Organisation 1');
    clic('Je l’ai envoyé · suivante');
    await screen.findByText(/refus/);
    expect(champ('Ensuite').disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Appel' })).toHaveProperty('disabled', true);
  });

  it('fige aussi la suite d’un appel déjà enregistrée', async () => {
    monter(
      {
        'POST /api/relances/conclure': { ...reussite, restantes: ['t1'], echecs: ['refus'] },
      },
      [action(1, 'jour', { canal: 'appel' })],
    );
    await titre('Organisation 1');
    clic('Appel passé');
    clic('Valider et passer à la suivante');
    await screen.findByText(/refus/);
    for (const nom of ['Compte rendu demain', 'Aucune suite', 'Retour']) {
      expect(screen.getByRole('button', { name: nom })).toHaveProperty('disabled', true);
    }
  });

  it('annonce la simulation et avance', async () => {
    monter({ 'POST /api/relances/conclure': { ...reussite, simulation: true } });
    await titre('Organisation 1');
    clic('Je l’ai envoyé · suivante');
    await titre('Organisation 2');
    expect(screen.getByText('Simulation : rien n’a été écrit dans HubSpot.')).toBeTruthy();
  });

  it('garde le texte quand elle est masquée puis réaffichée', async () => {
    const { masquer } = monter();
    await titre('Organisation 1');
    saisir('Objet', 'Gardé');
    masquer(true);
    expect(screen.queryByRole('dialog')).toBeNull();
    masquer(false);
    expect(champ('Objet').value).toBe('Gardé');
  });

  it('désactive le brouillon sans adresse et signale l’absence de numéro', async () => {
    monter({}, [action(1, 'jour', { contact: { nom: 'Sans', email: null, telephone: null } })]);
    await titre('Organisation 1');
    expect(screen.getByRole('button', { name: 'Créer le brouillon Gmail' })).toHaveProperty(
      'disabled',
      true,
    );
    expect(screen.getByText('Pas d’adresse : aucun brouillon possible.')).toBeTruthy();
    clic('Appel');
    expect(screen.getByText('Pas de numéro connu.')).toBeTruthy();
  });

  it('affiche l’historique et propose de reconnecter quand Gmail refuse', async () => {
    monter({
      [url('entreprise:1')]: { ...contexte, mails: null, erreurMails: 'Gmail refusé.' },
    });
    await screen.findByText('Gmail refusé.');
    expect(screen.getByText('Visite fictive')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Reconnecter Google' }).getAttribute('href')).toBe(
      '/api/google/connexion',
    );
  });
});

describe('séquence dans la Secrétaire', () => {
  const journee = (mode: string) => ({
    jour: '2026-12-01',
    maintenant: '2026-12-01T09:00:00.000Z',
    mode,
    reperes: { rdv: 0, taches: 1, retard: 0 },
    prochain: null,
    elements: [],
    courant: {
      genre: 'bloc',
      id: 'bloc-1',
      titre: 'Rappeler',
      fin: '2026-12-01T09:20:00.000Z',
      tache: null,
      personnes: [],
      organisation: null,
      contexte: null,
    },
    suivants: [],
    relances: [],
    nonPlaces: [],
    faites: [],
    aVenir: [],
    refroidissent: [],
    sansActivite: [],
    aCompteRendu: [],
  });

  it('se masque en rendez-vous sans perdre le texte, et neutralise les raccourcis', async () => {
    const bloc = journee('bloc');
    Object.assign(bloc.courant, {
      tache: {
        id: 'bloc-1',
        titre: 'Rappeler',
        organisation: null,
        contact: null,
        contexte: null,
      },
    });
    const api = simulerApi({
      'GET /api/journee': bloc,
      'GET /api/crm/accueil': {
        indicateurs: {
          ouvertes: 0,
          montant: 0,
          pondere: 0,
          rdvSept: 0,
          prochainRdv: null,
          retards: 0,
        },
        frise: [],
        issues: { gagnees: 0, perdues: 0 },
        priorites: [],
        prochains: [],
      },
      'GET /api/captures': [],
      'GET /api/relances': file([action(1)]),
      [url('entreprise:1')]: contexte,
    });
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    render(<Secretaire />);
    // The button exists, disabled, before the queue is read.
    await screen.findByText('1 action(s) possible(s)');
    clic('Enchaîner les relances');
    await titre('Organisation 1');
    saisir('Objet', 'Gardé');
    const touches = () => {
      fireEvent.keyDown(document.body, { key: ' ' });
      fireEvent.keyDown(document.body, { key: 'r' });
    };
    touches();
    api.routes['GET /api/journee'] = journee('rdv');
    await vi.advanceTimersByTimeAsync(30_000);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    api.routes['GET /api/journee'] = bloc;
    await vi.advanceTimersByTimeAsync(30_000);
    await screen.findByRole('dialog');
    touches();
    expect(champ('Objet').value).toBe('Gardé');
    expect(api.appels.filter((a) => a.method === 'POST')).toEqual([]);
    vi.useRealTimers();
  });
});
