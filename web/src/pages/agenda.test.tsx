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
const rdv = (
  id: string,
  titre: string,
  debut: string,
  fin: string,
  journeeEntiere = false,
  lie = false,
) => ({
  id,
  titre,
  debut,
  fin,
  journeeEntiere,
  lieu: null,
  lie,
});
const donnees: Semaine = {
  rdv: [
    rdv('a', 'Point A', '2026-12-01T09:00:00Z', '2026-12-01T10:00:00Z', false, true),
    rdv('b', 'Point B', '2026-12-01T09:30:00Z', '2026-12-01T10:30:00Z'),
    rdv('s', 'Salon fictif', '2026-12-02T23:00:00Z', '2026-12-03T23:00:00Z', true, true),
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
const groupe = (nom: string) => screen.getByRole('group', { name: nom });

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

  it('ne propose que les vues Jour et Semaine', async () => {
    monter();
    await pret();
    expect(
      within(groupe('Affichage de l’agenda'))
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Jour', 'Semaine']);
    clic('Jour');
    expect(screen.getByRole('heading', { level: 2, name: /Mardi 1 décembre/ })).toBeTruthy();
    clic('Semaine');
    expect(screen.getByRole('heading', { level: 2, name: /Semaine 49/ })).toBeTruthy();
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

  it('ne met que des rendez-vous dans la grille', async () => {
    monter();
    await pret();
    const grille = screen.getByRole('region', { name: 'Rendez-vous' });
    expect(within(grille).queryByText(/Rappeler|Écrire/)).toBeNull();
    expect(screen.queryByTitle(/Bloc/)).toBeNull();
    expect(screen.queryByRole('checkbox', { name: /Blocs/ })).toBeNull();
  });

  it('ouvre un rendez-vous lié à une fiche, pas les autres', async () => {
    monter();
    await pret();
    expect(screen.getByRole('link', { name: /Point A/ }).getAttribute('href')).toBe(
      '#/crm/rendez-vous/a',
    );
    expect(screen.getByRole('link', { name: 'Salon fictif' }).getAttribute('href')).toBe(
      '#/crm/rendez-vous/s',
    );
    expect(screen.queryByRole('link', { name: /Point B/ })).toBeNull();
    expect(screen.getByTitle(/Point B/)).toBeTruthy();
  });

  it('ne déplace plus les tâches par glisser-déposer', async () => {
    monter();
    await pret();
    expect(document.querySelector('[draggable="true"]')).toBeNull();
    expect(screen.queryByText(/Glissez/)).toBeNull();
  });

  it('coche une action faite', async () => {
    const api = monter();
    await pret();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Marquer faite : Rappeler' }));
    await waitFor(() => expect(posts(api)).toHaveLength(1));
    expect(posts(api)[0]!.chemin).toBe('/api/taches/t/fait');
  });

  it('reporte une action à la date choisie, en gardant l’heure', async () => {
    const api = monter();
    await pret();
    fireEvent.change(screen.getByLabelText('Nouvelle date : Rappeler'), {
      target: { value: '2026-12-03' },
    });
    clic('Reporter : Rappeler');
    await waitFor(() => expect(posts(api)).toHaveLength(1));
    expect(posts(api)[0]).toMatchObject({
      chemin: '/api/taches/t/reporter',
      corps: { echeance: '2026-12-03T13:00:00.000Z' },
    });
  });

  it('demande confirmation dans la page avant de tout reporter', async () => {
    const api = monter();
    await pret();
    const confirmer = vi.fn(() => true);
    vi.stubGlobal('confirm', confirmer);
    clic('Tout reporter à aujourd’hui');
    expect(screen.getByText('Reporter les 2 activités en retard à aujourd’hui ?')).toBeTruthy();
    expect(posts(api)).toHaveLength(0);
    clic('Annuler');
    expect(screen.queryByText(/Reporter les 2/)).toBeNull();
    clic('Tout reporter à aujourd’hui');
    clic('Confirmer');
    await waitFor(() => expect(posts(api)).toHaveLength(2));
    expect(posts(api)[0]!.corps).toEqual({ echeance: '2026-12-01T08:00:00.000Z' });
    expect(confirmer).not.toHaveBeenCalled();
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
});
