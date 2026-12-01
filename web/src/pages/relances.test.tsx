// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Mode } from '../../../src/planification/mode.js';
import { action, file } from '../relances-fictives.js';
import { simulerApi } from '../simuler-api.js';
import { Bandeau } from './secretaire/relances/Bandeau.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const sources = ['retard', 'retard', 'jour', 'jour', 'froide', 'affaire', 'jour'] as const;
const actions = sources.map((s, i) => action(i + 1, s));

function Hote({ mode, ouvrir }: { mode: Mode; ouvrir: (cles: string[]) => void }) {
  const [ouverte, setOuverte] = useState(false);
  return (
    <Bandeau
      mode={mode}
      finPlage="2026-12-01T08:30:00.000Z"
      ouverte={ouverte}
      basculer={() => setOuverte((o) => !o)}
      ouvrir={(a) => ouvrir(a.map((x) => x.cle))}
      tour={0}
      apresEcriture={() => {}}
    />
  );
}
function monter(o: { mode?: Mode; routes?: Record<string, unknown>; lot?: boolean } = {}) {
  const api = simulerApi({
    'GET /api/relances': file(actions, {
      dernierLot: o.lot ? { id: 'lot-1', deplacees: 2 } : null,
    }),
    ...o.routes,
  });
  const ouvrir = vi.fn();
  render(<Hote mode={o.mode ?? 'libre'} ouvrir={ouvrir} />);
  return { api, ouvrir };
}
const clic = (nom: string | RegExp) => fireEvent.click(screen.getByRole('button', { name: nom }));
const lignes = () => screen.queryAllByRole('button', { name: /^Traiter / });
const ouvrirListe = async () => {
  await screen.findByText('7 action(s) possible(s)');
  clic(/À faire maintenant/);
};
const posts = (api: ReturnType<typeof monter>['api']) =>
  api.appels.filter((a) => a.method === 'POST');

describe('bandeau des relances', () => {
  it('compte les actions, filtre par origine et limite le nombre', async () => {
    monter();
    await ouvrirListe();
    expect(lignes()).toHaveLength(5);
    expect(screen.getByText('+ 2 autre(s) en attente.')).toBeTruthy();
    clic('10');
    expect(lignes()).toHaveLength(7);
    clic('En retard (2)');
    expect(lignes()).toHaveLength(2);
    clic('Toutes (7)');
    clic('5');
    clic('Tout');
    expect(lignes()).toHaveLength(7);
  });

  it('lance les actions visibles, ou une seule ligne', async () => {
    const { ouvrir } = monter();
    await ouvrirListe();
    clic('Enchaîner les relances');
    expect(ouvrir).toHaveBeenLastCalledWith(actions.slice(0, 5).map((a) => a.cle));
    clic('Traiter Organisation 3');
    expect(ouvrir).toHaveBeenLastCalledWith(['entreprise:3']);
  });

  it.each(['rdv', 'fin'] as const)('disparaît en mode « %s »', async (mode) => {
    const { api } = monter({ mode });
    await waitFor(() => expect(api.appels).toHaveLength(1));
    expect(screen.queryByText('À faire maintenant')).toBeNull();
  });

  it('bloque le lancement pendant le travail de fond', async () => {
    monter({ mode: 'fond' });
    await screen.findByText('Disponible à partir de 09:30');
    clic(/À faire maintenant/);
    expect(screen.getByRole('button', { name: 'Enchaîner les relances' })).toHaveProperty(
      'disabled',
      true,
    );
    expect(lignes().every((b) => (b as HTMLButtonElement).disabled)).toBe(true);
  });

  it('garde la liste quand une relecture échoue', async () => {
    const { api } = monter({
      routes: {
        'POST /api/relances/ventiler': () => ({ statut: 502, corps: { error: 'Panne' } }),
      },
    });
    await ouvrirListe();
    api.routes['GET /api/relances'] = () => ({ statut: 500, corps: { error: 'Erreur interne.' } });
    clic('Ventiler le surplus');
    await screen.findByText('Panne');
    expect(lignes()).toHaveLength(5);
  });
});

const apercu = {
  simulation: false,
  apercu: true,
  repartition: [
    { jour: '2026-12-02', cles: ['entreprise:1', 'entreprise:2'] },
    { jour: '2026-12-03', cles: ['entreprise:3'] },
  ],
  sansTache: ['entreprise:5'],
  sansPlace: ['entreprise:4'],
  taches: ['t1', 't2', 't3'],
  lot: null,
  deplacees: 0,
  echecs: [],
};

describe('ventilation', () => {
  it('montre l’aperçu et n’écrit qu’après confirmation', async () => {
    const { api } = monter({
      routes: {
        'POST /api/relances/ventiler': () => {
          const confirme = (posts(api).at(-1)!.corps as { apercu: boolean }).apercu === false;
          return { corps: confirme ? { ...apercu, apercu: false, deplacees: 3 } : apercu };
        },
      },
    });
    await ouvrirListe();
    clic('Ventiler le surplus');
    await screen.findByText(/mercredi 2 décembre/);
    expect(screen.getByText(/Organisation 1, Organisation 2/)).toBeTruthy();
    expect(screen.getByText(/Sans tâche à déplacer : Organisation 5/)).toBeTruthy();
    expect(screen.getByText(/Sans place : Organisation 4/)).toBeTruthy();
    expect(posts(api).map((a) => a.corps)).toEqual([
      { cles: actions.slice(0, 5).map((a) => a.cle), apercu: true },
    ]);
    clic('Confirmer');
    await screen.findByText('3 tâche(s) déplacée(s).');
    expect(posts(api).at(-1)!.corps).toEqual({
      cles: actions.slice(0, 5).map((a) => a.cle),
      apercu: false,
      taches: ['t1', 't2', 't3'],
      repartition: apercu.repartition,
    });
  });

  it('ferme l’aperçu sans écrire', async () => {
    const { api } = monter({ routes: { 'POST /api/relances/ventiler': apercu } });
    await ouvrirListe();
    clic('Ventiler le surplus');
    await screen.findByRole('button', { name: 'Confirmer' });
    clic('Ne pas ventiler');
    expect(screen.queryByRole('button', { name: 'Confirmer' })).toBeNull();
    expect(posts(api)).toHaveLength(1);
  });

  it('annonce la simulation', async () => {
    monter({ routes: { 'POST /api/relances/ventiler': { ...apercu, simulation: true } } });
    await ouvrirListe();
    clic('Ventiler le surplus');
    await screen.findByRole('button', { name: 'Confirmer' });
    clic('Confirmer');
    await screen.findByText('Simulation : rien n’a été écrit dans HubSpot.');
  });

  it('annule la dernière ventilation et dit ce qui a été laissé', async () => {
    const { api } = monter({
      lot: true,
      routes: {
        'POST /api/relances/ventiler/annuler': {
          simulation: false,
          remises: 1,
          ignorees: 1,
          echecs: [],
        },
      },
    });
    await screen.findByRole('button', { name: 'Annuler la ventilation' });
    clic('Annuler la ventilation');
    await screen.findByText('1 tâche(s) remise(s), 1 laissée(s) : modifiées depuis.');
    expect(posts(api)[0]!.corps).toEqual({ lot: 'lot-1' });
  });
});
