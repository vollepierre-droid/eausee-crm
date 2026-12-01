// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Semaine } from '../../../src/crm/agenda.js';
import type { TacheVue } from '../../../src/crm/taches.js';
import { simulerApi } from '../simuler-api.js';
import { Agenda } from './agenda/Agenda.js';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-01T09:00:00Z'));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const tache = (
  id: string,
  titre: string,
  echeance: string,
  o: Partial<TacheVue> = {},
): TacheVue => ({
  id,
  titre,
  echeance,
  type: 'appel',
  priorite: null,
  domaine: null,
  fait: false,
  organisation: null,
  contact: null,
  contexte: null,
  ...o,
});
const rdv = (id: string, titre: string, debut: string, fin: string, journeeEntiere = false) => ({
  id,
  titre,
  debut,
  fin,
  journeeEntiere,
  lieu: null,
  lie: false,
});
const donnees: Semaine = {
  rdv: [
    rdv('a', 'Point A', '2026-12-01T09:00:00Z', '2026-12-01T10:00:00Z'),
    rdv('b', 'Point B', '2026-12-01T09:30:00Z', '2026-12-01T10:30:00Z'),
    rdv('s', 'Salon fictif', '2026-12-02T23:00:00Z', '2026-12-03T23:00:00Z', true),
  ],
  taches: [
    tache('t', 'Rappeler', '2026-12-01T13:00:00.000Z'),
    tache('m', 'Écrire', '2026-12-02T08:00:00.000Z', { type: 'email' }),
    tache('f', 'Terminée', '2026-12-01T08:00:00.000Z', { fait: true }),
  ],
  enRetard: [
    tache('r', 'Vieille', '2026-11-20T08:00:00.000Z'),
    tache('r2', 'Ancienne', '2026-11-25T08:00:00.000Z'),
  ],
  blocs: [
    { tacheId: 't', titre: 'Rappeler', debut: '2026-12-01T13:00:00Z', fin: '2026-12-01T13:20:00Z' },
  ],
};
const SEMAINE = '/api/agenda?du=2026-11-30&au=2026-12-06';
const monter = (reponse: unknown = { simulation: false, id: 'x' }) => {
  const ok = () => ({ corps: reponse });
  const api = simulerApi({
    [`GET ${SEMAINE}`]: donnees,
    'GET /api/agenda?du=2026-12-07&au=2026-12-13': { rdv: [], taches: [], enRetard: [], blocs: [] },
    'POST /api/taches': ok,
    'POST /api/taches/t/reporter': ok,
    'POST /api/taches/t/fait': ok,
    'POST /api/taches/r/reporter': ok,
    'POST /api/taches/r2/reporter': ok,
  });
  render(<Agenda />);
  return api;
};
const pret = () => screen.findByText('Vieille');
const posts = (api: ReturnType<typeof monter>) => api.appels.filter((a) => a.method === 'POST');
const clic = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const glisser = (titre: string, jour: string) => {
  const memoire = new Map<string, string>();
  const dataTransfer = {
    setData: (k: string, v: string) => memoire.set(k, v),
    getData: (k: string) => memoire.get(k) ?? '',
  };
  const panneau = screen.getByRole('complementary', { name: 'Mes actions' });
  fireEvent.dragStart(within(panneau).getByText(titre).closest('[draggable="true"]')!, {
    dataTransfer,
  });
  fireEvent.drop(within(panneau).getByRole('region', { name: jour }), { dataTransfer });
};

describe('Agenda', () => {
  it('affiche la semaine ISO et navigue', async () => {
    const api = monter();
    await pret();
    expect(screen.getByRole('heading', { level: 2, name: /Semaine 49/ })).toBeTruthy();
    clic('Suivant');
    await waitFor(() =>
      expect(api.appels.at(-1)!.chemin).toBe('/api/agenda?du=2026-12-07&au=2026-12-13'),
    );
    clic('Aujourd’hui');
    expect(await pret()).toBeTruthy();
  });

  it('met côte à côte les rendez-vous qui se chevauchent et montre la journée entière', async () => {
    monter();
    await pret();
    const bloc = (t: string) => screen.getByTitle(new RegExp(t)) as HTMLElement;
    expect(bloc('Point A').style.left).toBe('0%');
    expect(bloc('Point B').style.left).toBe('50%');
    expect(bloc('Point A').style.width).toBe('50%');
    expect(screen.getByText('Salon fictif')).toBeTruthy();
  });

  it('masque les blocs', async () => {
    monter();
    await pret();
    expect(screen.getByTitle(/Bloc · Rappeler/)).toBeTruthy();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Blocs « Secrétaire »' }));
    expect(screen.queryByTitle(/Bloc · Rappeler/)).toBeNull();
  });

  it('glisser sur un autre jour garde l’heure', async () => {
    const api = monter();
    await pret();
    glisser('Rappeler', 'Jeudi 3 décembre');
    await waitFor(() => expect(posts(api)).toHaveLength(1));
    expect(posts(api)[0]).toMatchObject({
      chemin: '/api/taches/t/reporter',
      corps: { echeance: '2026-12-03T13:00:00.000Z' },
    });
  });

  it('glisser sur le même jour n’écrit rien', async () => {
    const api = monter();
    await pret();
    glisser('Rappeler', 'Mardi 1 décembre');
    expect(posts(api)).toHaveLength(0);
  });

  it('demande confirmation avant de tout reporter', async () => {
    const api = monter();
    await pret();
    const confirmer = vi.fn(() => false);
    vi.stubGlobal('confirm', confirmer);
    clic('Tout reporter à aujourd’hui');
    expect(posts(api)).toHaveLength(0);
    confirmer.mockReturnValue(true);
    clic('Tout reporter à aujourd’hui');
    await waitFor(() => expect(posts(api)).toHaveLength(2));
    expect(posts(api)[0]!.corps).toEqual({ echeance: '2026-12-01T08:00:00.000Z' });
  });

  it('crée une tâche', async () => {
    const api = monter();
    await pret();
    clic('Nouvelle tâche');
    fireEvent.change(screen.getByLabelText('Sujet'), { target: { value: 'Visiter' } });
    fireEvent.change(screen.getByLabelText('Type'), { target: { value: 'tache' } });
    fireEvent.change(screen.getByLabelText('Jour'), { target: { value: '2026-12-04' } });
    clic('Ajouter');
    await waitFor(() => expect(posts(api)).toHaveLength(1));
    expect(posts(api)[0]!.corps).toEqual({
      titre: 'Visiter',
      type: 'tache',
      echeance: '2026-12-04T08:30:00.000Z',
    });
  });

  it('en simulation, dit que rien n’a changé', async () => {
    monter({ simulation: true });
    await pret();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Marquer faite : Rappeler' }));
    expect(await screen.findByText('Simulation : rien n’a été écrit dans HubSpot.')).toBeTruthy();
  });

  it('propose quatre vues et filtre le tableau', async () => {
    monter();
    await pret();
    clic('Jour');
    expect(screen.getByRole('heading', { level: 2, name: /Mardi 1 décembre/ })).toBeTruthy();
    clic('Liste');
    expect(screen.getAllByRole('heading', { level: 3 }).length).toBeGreaterThanOrEqual(5);
    clic('Tableau');
    const lignes = () => screen.getAllByRole('row').length - 1;
    expect(lignes()).toBe(4);
    clic('En retard');
    expect(lignes()).toBe(2);
    clic('Mail');
    expect(lignes()).toBe(1);
    clic('Faites');
    expect(lignes()).toBe(1);
    clic('Semaine');
    expect(screen.getByRole('complementary', { name: 'Mes actions' })).toBeTruthy();
  });
});
