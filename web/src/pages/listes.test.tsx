// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LigneOrganisation } from '../../../src/crm/lectures.js';
import { simulerApi } from '../simuler-api.js';
import { Clients } from './Clients.js';
import { Organisations } from './Organisations.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const org = (o: Partial<LigneOrganisation>): LigneOrganisation => ({
  id: 'a',
  nom: 'Cave Fictive',
  secteur: 'Viticulture',
  ville: 'Ville-Démo',
  domaine: 'Commercial',
  nbPersonnes: 2,
  dernierEchange: '2026-09-14T10:00:00.000Z',
  rythmeJours: 30,
  refroidit: true,
  joursSansEchange: 77,
  prochaineAction: { texte: 'Rappeler', date: '2026-12-02' },
  client: true,
  affairesGagnees: 1,
  ...o,
});
const vide = org({
  id: 'b',
  nom: 'Labo Fictif',
  secteur: null,
  ville: null,
  domaine: null,
  nbPersonnes: 0,
  dernierEchange: null,
  rythmeJours: null,
  refroidit: false,
  joursSansEchange: null,
  prochaineAction: { texte: null, date: null },
});

describe('Organisations', () => {
  const monter = (lignes = [org({}), vide]) => {
    const api = simulerApi({
      'GET /api/organisations': lignes,
      'GET /api/organisations?domaine=R%26D': [],
      'GET /api/organisations?domaine=R%26D&refroidit=1': [],
    });
    render(<Organisations domaines={['Commercial', 'R&D']} />);
    return api;
  };

  it('affiche les colonnes, le refroidissement et les valeurs absentes', async () => {
    monter();
    await screen.findByRole('link', { name: 'Cave Fictive' });
    expect(screen.getAllByRole('columnheader').map((c) => c.textContent)).toEqual([
      'Organisation',
      'Domaine',
      'Personnes',
      'Dernier échange',
      'Rythme',
      'Prochaine action',
    ]);
    expect(screen.getByText('Refroidit · 77 j')).toBeTruthy();
    const ligne = screen.getByRole('link', { name: 'Labo Fictif' }).closest('tr')!;
    expect(within(ligne).getAllByText('—')).toHaveLength(4);
    expect(screen.getByRole('link', { name: 'Cave Fictive' }).getAttribute('href')).toBe(
      '#/organisations/a',
    );
  });

  it('combine les filtres et annonce une liste vide', async () => {
    const api = monter();
    await screen.findByRole('link', { name: 'Cave Fictive' });
    fireEvent.click(screen.getByRole('button', { name: 'R&D' }));
    expect(await screen.findByText('Aucune organisation pour ces filtres.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Relations qui refroidissent' }));
    await waitFor(() =>
      expect(api.appels.at(-1)!.chemin).toBe('/api/organisations?domaine=R%26D&refroidit=1'),
    );
  });
});

describe('Clients', () => {
  const fiche = (nom: string, personne: string) => ({
    organisation: org({ nom }),
    personnes: [
      {
        id: 'p',
        nom: personne,
        fonction: 'Gérance',
        email: 'lou@example.com',
        telephone: '06 39 98 00 01',
        baseLegale: null,
        prochaineAction: null,
      },
    ],
    historique: [],
    affaires: [],
  });
  const monter = () => {
    const api = simulerApi({
      'GET /api/organisations?client=1': [
        org({}),
        org({ id: 'c', nom: 'Ferme Fictive', ville: 'Val-Test' }),
      ],
      'GET /api/organisations/a': fiche('Cave Fictive', 'Lou Maquette'),
      'GET /api/organisations/c': fiche('Ferme Fictive', 'Eden Brouillon'),
    });
    render(<Clients />);
    return api;
  };

  it('ne liste que les clients, avec les affaires gagnées et leurs personnes', async () => {
    const api = monter();
    expect(await screen.findByText('Lou Maquette')).toBeTruthy();
    expect(api.appels[0]!.chemin).toBe('/api/organisations?client=1');
    expect(screen.getByRole('columnheader', { name: 'Affaires gagnées' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Ferme Fictive' }));
    expect(await screen.findByText('Eden Brouillon')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Ouvrir la fiche' }).getAttribute('href')).toBe(
      '#/organisations/c',
    );
  });

  it('cherche par nom ou par ville', async () => {
    monter();
    await screen.findByText('Lou Maquette');
    fireEvent.change(screen.getByRole('textbox', { name: 'Rechercher un client' }), {
      target: { value: 'val-' },
    });
    expect(screen.queryByRole('button', { name: 'Cave Fictive' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Ferme Fictive' })).toBeTruthy();
  });
});
