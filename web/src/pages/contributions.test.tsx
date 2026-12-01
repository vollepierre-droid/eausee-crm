// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { simulerApi } from '../simuler-api.js';
import { Contributions } from './radar/Contributions.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('contributions', () => {
  it('liste un profil par ligne avec ses totaux', async () => {
    simulerApi({
      'GET /api/contributions': [
        {
          profil: { id: 'p1', nom: 'Profil Un', actif: true },
          apportees: 3,
          gerees: 2,
          ventes: 1,
          passages: 5,
        },
        {
          profil: { id: 'p2', nom: 'Profil Deux', actif: true },
          apportees: 0,
          gerees: 0,
          ventes: 0,
          passages: 0,
        },
      ],
    });
    render(<Contributions />);
    await screen.findByText('Profil Un');
    expect(screen.getAllByRole('columnheader').map((c) => c.textContent)).toEqual([
      'Profil',
      'Pistes apportées',
      'Affaires gérées',
      'Ventes comptées',
      'Passages d’étape',
    ]);
    const ligne = screen.getByText('Profil Un').closest('tr')!;
    expect(
      within(ligne)
        .getAllByRole('cell')
        .map((c) => c.textContent),
    ).toEqual(['Profil Un', '3', '2', '1', '5']);
    expect(screen.getByText('Profil Deux').closest('tr')!.textContent).toContain('0');
  });

  it('invite à créer un profil quand il n’y en a pas', async () => {
    simulerApi({ 'GET /api/contributions': [] });
    render(<Contributions />);
    expect(await screen.findByText(/Aucun profil/)).toBeTruthy();
  });

  it('dit l’erreur de lecture', async () => {
    simulerApi({
      'GET /api/contributions': () => ({ statut: 500, corps: { error: 'Panne' } }),
    });
    render(<Contributions />);
    expect((await screen.findByRole('alert')).textContent).toContain('Panne');
  });
});
