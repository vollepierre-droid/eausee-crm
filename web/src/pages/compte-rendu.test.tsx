// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Proposition } from '../../../src/captures/proposition.js';
import type { CaptureVue } from '../../../src/crm/captures.js';
import { capture } from '../captures-fictives.js';
import { simulerApi } from '../simuler-api.js';
import { Panneau } from './captures/Panneau.js';
import { PriseDeNotes } from './captures/PriseDeNotes.js';
import { Secretaire } from './secretaire/Secretaire.js';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const proposition: Proposition = {
  resume: 'Point fait.',
  participants: ['Alix Modèle'],
  pointsCles: ['Protocole relu'],
  decisions: [],
  engagements: [{ sens: 'nous', texte: 'Envoyer le protocole', echeance: '2026-12-04' }],
  suite: { titre: 'Relancer', type: 'appel', jour: '2027-03-15' },
};
const fiche = { id: 'e', nom: 'Labo Fictif' };
const reussite = {
  simulation: false,
  traitee: true,
  noteEcrite: true,
  tachesCreees: 2,
  echecs: [],
  avertissements: [],
};

function monter(
  c: CaptureVue | null = capture({ organisation: fiche, texte: 'Vu Alix.' }),
  routes: Record<string, unknown> = {},
) {
  const etat = { c };
  const api = simulerApi({
    'GET /api/captures': () => ({ corps: etat.c ? [etat.c] : [] }),
    'GET /api/organisations': [fiche, { id: 'f', nom: 'Cave Fictive' }],
    'GET /api/executant': { vu: '2026-12-01T09:00:00Z', disponible: true },
    'PATCH /api/captures/c1': () => ({ corps: etat.c }),
    'POST /api/captures': () => ({
      corps: (etat.c = capture({ type: 'compte_rendu', texte: 'Nouveau' })),
    }),
    'POST /api/captures/c1/proposer': () => ({
      corps: (etat.c = { ...etat.c!, demande: 'en_attente' }),
    }),
    'POST /api/captures/c1/valider': reussite,
    'POST /api/captures/c1/ecarter': { ecartee: true },
    ...routes,
  });
  const fermer = vi.fn();
  const r = render(<Panneau capture={c} nouveau={{ type: 'compte_rendu' }} fermer={fermer} />);
  return { api, etat, fermer, ...r };
}
const clic = (nom: string | RegExp) => fireEvent.click(screen.getByRole('button', { name: nom }));
const champ = (nom: string) => screen.getByLabelText(nom) as HTMLInputElement;
const saisir = (nom: string, value: string) => fireEvent.change(champ(nom), { target: { value } });
const posts = (api: ReturnType<typeof monter>['api'], fin: string) =>
  api.appels.filter((a) => a.method === 'POST' && a.chemin.endsWith(fin));
const patchs = (api: ReturnType<typeof monter>['api']) =>
  api.appels.filter((a) => a.method === 'PATCH').map((a) => a.corps as Record<string, unknown>);

describe('panneau de compte rendu', () => {
  it('demande une proposition, la laisse corriger, puis valide', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const m = monter();
    await act(async () => {});
    clic('Proposer');
    await screen.findByText(/En attente de Claude/);
    m.etat.c = { ...m.etat.c!, demande: 'prete', proposition };
    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(((await screen.findByLabelText('Résumé')) as HTMLTextAreaElement).value).toBe(
      'Point fait.',
    );
    expect(champ('Créer une tâche (engagement 1)').checked).toBe(true);
    saisir('Résumé', 'Résumé corrigé');
    expect(screen.getByText('Note sur Labo Fictif')).toBeTruthy();
    expect(screen.getByText('Tâche : Envoyer le protocole, le vendredi 4 décembre')).toBeTruthy();
    clic('Valider et enregistrer');
    await screen.findByText('Compte rendu enregistré.');
    const [v] = posts(m.api, '/valider');
    expect(v!.corps).toMatchObject({
      version: 1,
      formulaire: {
        note: true,
        resume: 'Résumé corrigé',
        participants: ['Alix Modèle'],
        engagements: [{ sens: 'nous', tache: true, echeance: '2026-12-04' }],
        suite: { jour: '2027-03-15' },
      },
    });
  });

  it('permet de ranger à la main', async () => {
    const m = monter();
    await act(async () => {});
    clic('Ranger à la main');
    expect(champ('Résumé').value).toBe('Vu Alix.');
    saisir('Décisions (une par ligne)', 'Une\n\nDeux\n');
    clic('Ajouter un engagement');
    saisir('Engagement 1', 'Envoyer');
    saisir('Échéance (engagement 1)', '2026-12-04');
    // Ours and dated: ticked without asking.
    expect(champ('Créer une tâche (engagement 1)').checked).toBe(true);
    clic('Ajouter un engagement');
    clic('Valider et enregistrer');
    await screen.findByText('Compte rendu enregistré.');
    expect(posts(m.api, '/valider')[0]!.corps).toMatchObject({
      formulaire: {
        decisions: ['Une', 'Deux'],
        engagements: [{ texte: 'Envoyer', tache: true }],
        suite: null,
      },
    });
  });

  it('dit pourquoi la proposition a échoué, et quand Claude est absent', async () => {
    monter(capture({ demande: 'echec', erreur: 'Claude Code est introuvable sur ce Mac.' }), {
      'GET /api/executant': { vu: null, disponible: false },
    });
    await screen.findByText('Claude n’est pas disponible : lancez l’exécutant.');
    expect(screen.getByText('Claude Code est introuvable sur ce Mac.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ranger à la main' })).toBeTruthy();
    expect(champ('Texte en vrac').value).toBe('Rappeler la cave');
  });

  it('ne remplace pas un formulaire modifié sans le demander', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const m = monter();
    await act(async () => {});
    clic('Proposer');
    await screen.findByText(/En attente de Claude/);
    clic('Ranger à la main');
    saisir('Résumé', 'Écrit à la main');
    m.etat.c = { ...m.etat.c!, demande: 'prete', proposition };
    await act(() => vi.advanceTimersByTimeAsync(2000));
    const reprendre = await screen.findByRole('button', { name: 'Reprendre la proposition' });
    expect(champ('Résumé').value).toBe('Écrit à la main');
    fireEvent.click(reprendre);
    expect(champ('Résumé').value).toBe('Point fait.');
  });

  it('enregistre le texte une seconde après la frappe, et à la fermeture', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const m = monter();
    await act(async () => {});
    saisir('Texte en vrac', 'Vu Alix. Suite');
    await act(() => vi.advanceTimersByTimeAsync(900));
    expect(patchs(m.api)).toEqual([]);
    await act(() => vi.advanceTimersByTimeAsync(200));
    expect(patchs(m.api)).toEqual([{ version: 1, texte: 'Vu Alix. Suite' }]);
    saisir('Texte en vrac', 'Dernier mot');
    clic('Fermer');
    await act(async () => {});
    expect(patchs(m.api).at(-1)).toMatchObject({ texte: 'Dernier mot' });
    expect(m.fermer).toHaveBeenCalled();
  });

  it('crée la capture au premier texte', async () => {
    const m = monter(null);
    await act(async () => {});
    expect(screen.getByRole('button', { name: 'Proposer' })).toHaveProperty('disabled', true);
    saisir('Texte en vrac', 'Nouveau');
    fireEvent.blur(champ('Texte en vrac'));
    await waitFor(() => expect(posts(m.api, '/api/captures')).toHaveLength(1));
    expect(posts(m.api, '/api/captures')[0]!.corps).toEqual({
      type: 'compte_rendu',
      texte: 'Nouveau',
    });
  });

  it('garde le texte et le dit quand l’enregistrement échoue', async () => {
    monter(undefined, {
      'PATCH /api/captures/c1': () => ({ statut: 500, corps: { error: 'Panne' } }),
    });
    await act(async () => {});
    saisir('Texte en vrac', 'À garder');
    fireEvent.blur(champ('Texte en vrac'));
    await screen.findByText('Texte non enregistré. Panne');
    expect(champ('Texte en vrac').value).toBe('À garder');
  });

  const conflit = { statut: 409, corps: { error: 'Ce texte a changé ailleurs : rouvrez-le.' } };

  it('enregistre après un changement fait ailleurs, sans perdre aucun des deux textes', async () => {
    let n = 0;
    const m = monter(undefined, {
      'PATCH /api/captures/c1': () => {
        if (n++) return { corps: capture({ version: 3, texte: 'ignoré' }) };
        m.etat.c = capture({ version: 2, texte: 'Écrit ailleurs' });
        return conflit;
      },
    });
    await act(async () => {});
    saisir('Texte en vrac', 'Mes notes');
    fireEvent.blur(champ('Texte en vrac'));
    await waitFor(() => expect(patchs(m.api)).toHaveLength(2));
    expect(patchs(m.api)[1]).toMatchObject({
      version: 2,
      texte: 'Écrit ailleurs\n\nMes notes',
    });
    expect(champ('Texte en vrac').value).toBe('Écrit ailleurs\n\nMes notes');
    expect(screen.getByText(/les deux versions ont été réunies/)).toBeTruthy();
  });

  it('garde son texte quand seule la fiche a changé ailleurs', async () => {
    let n = 0;
    const m = monter(capture({ texte: 'Avant' }), {
      'PATCH /api/captures/c1': () => {
        if (n++) return { corps: capture({ version: 3, texte: 'Après' }) };
        m.etat.c = capture({ version: 2, texte: 'Avant' });
        return conflit;
      },
    });
    await act(async () => {});
    saisir('Texte en vrac', 'Après');
    fireEvent.blur(champ('Texte en vrac'));
    await waitFor(() => expect(patchs(m.api)).toHaveLength(2));
    expect(patchs(m.api)[1]).toEqual({ version: 2, texte: 'Après' });
  });

  it('recrée une capture quand le texte a été traité ailleurs', async () => {
    const m = monter(undefined, {
      'PATCH /api/captures/c1': () => {
        m.etat.c = null;
        return { statut: 404, corps: { error: 'Texte introuvable ou déjà traité.' } };
      },
    });
    await act(async () => {});
    saisir('Texte en vrac', 'Ajout tardif');
    fireEvent.blur(champ('Texte en vrac'));
    await waitFor(() => expect(posts(m.api, '/api/captures')).toHaveLength(1));
    expect(posts(m.api, '/api/captures')[0]!.corps).toMatchObject({ texte: 'Ajout tardif' });
  });

  it('n’écrase pas un compte rendu déjà ouvert pour le rendez-vous', async () => {
    const existant = capture({ type: 'compte_rendu', texte: 'Déjà là' });
    const m = monter(null, {
      'POST /api/captures': existant,
      'PATCH /api/captures/c1': existant,
    });
    await act(async () => {});
    saisir('Texte en vrac', 'Nouveau');
    fireEvent.blur(champ('Texte en vrac'));
    await waitFor(() => expect(patchs(m.api)).toHaveLength(1));
    expect(patchs(m.api)[0]).toMatchObject({ texte: 'Déjà là\n\nNouveau' });
  });

  it('ne propose plus rien une fois une écriture faite', async () => {
    monter(
      capture({
        texte: 'Vu',
        organisation: fiche,
        proposition,
        brouillon: { ...proposition, note: true, engagements: [], resume: 'Corrigé' },
        ecrit: { note: 'x' },
      }),
    );
    await act(async () => {});
    expect(screen.getByRole('button', { name: 'Proposer' })).toHaveProperty('disabled', true);
    expect(screen.queryByRole('button', { name: 'Reprendre la proposition' })).toBeNull();
    expect(champ('Texte en vrac').disabled).toBe(false);
  });

  it('annonce la simulation et garde le formulaire', async () => {
    monter(undefined, {
      'POST /api/captures/c1/valider': { ...reussite, simulation: true, traitee: false },
    });
    await act(async () => {});
    clic('Ranger à la main');
    clic('Valider et enregistrer');
    await screen.findByText('Simulation : rien n’a été écrit dans HubSpot.');
    expect(champ('Résumé').value).toBe('Vu Alix.');
  });

  it('reste après un échec partiel, montre ce qui est écrit et n’envoie qu’une fois', async () => {
    const m = monter(undefined, {
      'POST /api/captures/c1/valider': {
        ...reussite,
        traitee: false,
        tachesCreees: 0,
        echecs: ['Envoyer : refus'],
      },
    });
    await act(async () => {});
    clic('Ranger à la main');
    clic('Valider et enregistrer');
    fireEvent.click(screen.getByRole('button', { name: 'Valider et enregistrer' }));
    await screen.findByText(/Envoyer : refus/);
    expect(screen.getByText(/Déjà écrit dans HubSpot : la note/)).toBeTruthy();
    expect(posts(m.api, '/valider')).toHaveLength(1);
    expect(champ('Résumé')).toBeTruthy();
  });

  it('demande confirmation avant d’écarter', async () => {
    const m = monter();
    await act(async () => {});
    clic('Écarter');
    expect(posts(m.api, '/ecarter')).toEqual([]);
    clic('Confirmer l’écart');
    await waitFor(() => expect(m.fermer).toHaveBeenCalled());
  });

  it('sans fiche, ne propose pas de note', async () => {
    monter(capture());
    await act(async () => {});
    clic('Ranger à la main');
    expect(champ('Écrire la note dans HubSpot')).toHaveProperty('disabled', true);
    expect(champ('Écrire la note dans HubSpot').checked).toBe(false);
  });
});

describe('prise de notes pendant le rendez-vous', () => {
  const route = 'GET /api/rendez-vous/r1/compte-rendu';

  it('reprend les notes déjà enregistrées', async () => {
    simulerApi({ [route]: capture({ type: 'compte_rendu', texte: 'Déjà noté' }) });
    render(<PriseDeNotes rendezVousId="r1" />);
    await waitFor(() => expect(champ('Prise de notes').value).toBe('Déjà noté'));
  });

  it('enregistre ce qui reste quand l’écran change de mode', async () => {
    const api = simulerApi({
      [route]: () => ({ corps: null }),
      'POST /api/captures': capture({ texte: 'Juste avant la fin' }),
    });
    const r = render(<PriseDeNotes rendezVousId="r1" />);
    await waitFor(() => expect(champ('Prise de notes').disabled).toBe(false));
    saisir('Prise de notes', 'Juste avant la fin');
    r.unmount();
    await waitFor(() => expect(api.appels.filter((a) => a.method === 'POST')).toHaveLength(1));
    expect(api.appels.at(-1)!.corps).toEqual({
      type: 'compte_rendu',
      texte: 'Juste avant la fin',
      rendezVousId: 'r1',
    });
  });
});

describe('Secrétaire', () => {
  const journee = (mode: string) => ({
    jour: '2026-12-01',
    maintenant: '2026-12-01T09:00:00.000Z',
    mode,
    reperes: { rdv: 1, taches: 0, retard: 0 },
    prochain: null,
    elements: [],
    courant: {
      genre: 'rdv',
      id: 'r1',
      titre: 'Point technique',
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
  const ACCUEIL = {
    indicateurs: { ouvertes: 0, montant: 0, pondere: 0, rdvSept: 0, prochainRdv: null, retards: 0 },
    frise: [],
    issues: { gagnees: 0, perdues: 0 },
    priorites: [],
    prochains: [],
  };

  it('ouvre le compte rendu en fin de rendez-vous et le garde quand le mode change', async () => {
    const api = simulerApi({
      'GET /api/journee': journee('fin'),
      'GET /api/crm/accueil': ACCUEIL,
      'GET /api/captures': [],
      'GET /api/rendez-vous/r1/compte-rendu': capture({
        type: 'compte_rendu',
        texte: 'Mes notes',
      }),
      'GET /api/organisations': [],
      'GET /api/executant': { vu: null, disponible: false },
    });
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    render(<Secretaire />);
    fireEvent.click(await screen.findByRole('button', { name: 'Compte rendu' }));
    await waitFor(() => expect(champ('Texte en vrac').value).toBe('Mes notes'));
    api.routes['GET /api/journee'] = journee('libre');
    await act(() => vi.advanceTimersByTimeAsync(30_000));
    expect(champ('Texte en vrac').value).toBe('Mes notes');
  });

  it('propose la prise de notes pendant le rendez-vous', async () => {
    simulerApi({
      'GET /api/journee': journee('rdv'),
      'GET /api/crm/accueil': ACCUEIL,
      'GET /api/captures': [],
      'GET /api/rendez-vous/r1/compte-rendu': () => ({ corps: null }),
    });
    render(<Secretaire />);
    expect(await screen.findByLabelText('Prise de notes')).toBeTruthy();
  });
});
