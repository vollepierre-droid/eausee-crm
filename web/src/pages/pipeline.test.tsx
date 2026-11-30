// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { simulerApi } from '../simuler-api.js';
import { Pipeline } from './Pipeline.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const etape = (id: string, label: string, ordre: number, clos = false) => ({
  id,
  label,
  ordre,
  clos,
  gagne: clos,
  probabilite: 0,
});
const affaire = (o: object) => ({
  id: '1',
  titre: 'Station',
  entrepriseId: 'a',
  organisation: 'Cave Fictive',
  etape: 'rdv',
  montant: 1000,
  prochaineAction: { texte: 'Rappeler', date: '2026-12-02' },
  enRetard: false,
  ...o,
});
const donnees = {
  etapes: [
    etape('rdv', 'Rendez-vous', 0),
    etape('devis', 'Proposition', 1),
    etape('ok', 'Gagnée', 2, true),
  ],
  affaires: [
    affaire({}),
    affaire({
      id: '2',
      titre: 'Voirie',
      montant: null,
      prochaineAction: { texte: null, date: null },
    }),
    affaire({
      id: '3',
      titre: 'Compost',
      etape: 'devis',
      enRetard: true,
      prochaineAction: { texte: 'Relancer', date: '2026-11-20' },
    }),
    affaire({ id: '4', titre: 'Orpheline', etape: 'inconnue' }),
  ],
};
const monter = (reponse: unknown = { simulation: false, id: '1' }) => {
  const api = simulerApi({ 'GET /api/pipeline': donnees, 'POST /api/affaires/1/etape': reponse });
  render(<Pipeline />);
  return api;
};
const colonne = (nom: string) => screen.getByRole('region', { name: nom });

describe('Pipeline', () => {
  it('a une colonne par étape ouverte, puis « Autres »', async () => {
    monter();
    await screen.findByText('Station');
    expect(screen.getAllByRole('region').map((r) => r.getAttribute('aria-label'))).toEqual([
      'Rendez-vous',
      'Proposition',
      'Autres',
    ]);
    expect(within(colonne('Autres')).getByText('Orpheline')).toBeTruthy();
  });

  it('montre montant, organisation, action et retard', async () => {
    monter();
    await screen.findByText('Station');
    const premiere = colonne('Rendez-vous');
    expect(premiere.textContent).toMatch(/1\s000\s€/);
    expect(within(premiere).getByText('Aucune action planifiée')).toBeTruthy();
    expect(premiere.textContent).toContain('—');
    expect(within(colonne('Proposition')).getByText(/En retard/)).toBeTruthy();
  });

  it('bascule en liste', async () => {
    monter();
    await screen.findByText('Station');
    fireEvent.click(screen.getByRole('button', { name: 'Liste' }));
    expect(screen.getAllByRole('row')).toHaveLength(5);
  });

  it('déplace une affaire', async () => {
    const api = monter();
    await screen.findByText('Station');
    fireEvent.change(screen.getByRole('combobox', { name: 'Déplacer Station' }), {
      target: { value: 'devis' },
    });
    await waitFor(() =>
      expect(api.appels).toContainEqual({
        method: 'POST',
        chemin: '/api/affaires/1/etape',
        corps: { etape: 'devis' },
      }),
    );
    expect(await screen.findByText('Enregistré dans HubSpot.')).toBeTruthy();
  });

  it('en simulation, la carte reste à sa place', async () => {
    monter({ simulation: true });
    await screen.findByText('Station');
    fireEvent.change(screen.getByRole('combobox', { name: 'Déplacer Station' }), {
      target: { value: 'devis' },
    });
    expect(await screen.findByText('Simulation : rien n’a été écrit dans HubSpot.')).toBeTruthy();
    expect(within(colonne('Rendez-vous')).getByText('Station')).toBeTruthy();
  });
});
