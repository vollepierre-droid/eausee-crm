// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RendezVousDetail, RendezVousLigne } from '../../../src/crm/rendezvous.js';
import { capture } from '../captures-fictives.js';
import { simulerApi } from '../simuler-api.js';
import { Detail } from './rendezvous/Detail.js';
import { RendezVous } from './rendezvous/RendezVous.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  location.hash = '';
});

const ligne = (o: Partial<RendezVousLigne>): RendezVousLigne => ({
  id: 'r1',
  titre: 'Visite',
  debut: '2026-12-03T09:00:00.000Z',
  fin: '2026-12-03T10:00:00.000Z',
  lie: true,
  compteRendu: false,
  ...o,
});
const detail: RendezVousDetail = {
  ...ligne({}),
  lieu: 'Atelier Démo',
  lienVisio: 'https://example.com/salle',
  entreprises: [{ id: 'a', nom: 'Cave Fictive' }],
  contacts: [{ id: 'p1', nom: 'Lou Maquette' }],
  opportunites: [{ id: 'o1', nom: 'Station' }],
  dernierEchange: { date: '2026-11-29', texte: 'Appel de cadrage' },
  engagements: [
    {
      id: 'g1',
      sens: 'nous',
      texte: 'Envoyer le plan',
      echeance: null,
      fait: false,
      enRetard: false,
      tache: false,
    },
  ],
};
const cliquer = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

describe('rendez-vous', () => {
  it('liste les rendez-vous et ouvre le détail', async () => {
    simulerApi({
      'GET /api/rendez-vous': [
        ligne({}),
        ligne({ id: 'r2', titre: 'Passé', lie: false, compteRendu: true }),
      ],
    });
    render(<RendezVous id={null} />);
    await screen.findByText('Visite');
    expect(screen.getAllByRole('columnheader').map((c) => c.textContent)).toEqual([
      'Date',
      'Rendez-vous',
      'Fiches liées',
      'Compte rendu',
    ]);
    fireEvent.click(screen.getByText('Visite').closest('tr')!);
    expect(location.hash).toBe('#/crm/rendez-vous/r1');
  });

  it('prépare : fiches liées, dernier échange et engagements ouverts', async () => {
    simulerApi({ 'GET /api/rendez-vous/r1': detail });
    render(<RendezVous id="r1" />);
    await screen.findByRole('heading', { level: 2, name: 'Visite' });
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual([
      'Préparation',
      'Compte rendu',
      'Liens',
    ]);
    expect(screen.getByRole('link', { name: 'Cave Fictive' }).getAttribute('href')).toBe(
      '#/crm/entreprises/a',
    );
    expect(screen.getByRole('link', { name: 'Lou Maquette' }).getAttribute('href')).toBe(
      '#/crm/contacts/p1',
    );
    expect(screen.getByRole('link', { name: 'Station' }).getAttribute('href')).toBe(
      '#/crm/opportunites/o1',
    );
    expect(screen.getByText('Appel de cadrage')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Nos engagements' }).textContent).toContain(
      'Envoyer le plan',
    );
  });

  it('montre le lieu et le lien de visioconférence dans les liens', async () => {
    simulerApi({ 'GET /api/rendez-vous/r1': detail });
    render(<RendezVous id="r1" />);
    await screen.findByRole('heading', { level: 2, name: 'Visite' });
    fireEvent.click(screen.getByRole('tab', { name: 'Liens' }));
    expect(screen.getByText(/Atelier Démo/)).toBeTruthy();
    expect(screen.getByRole('link', { name: /visioconférence/ }).getAttribute('href')).toBe(
      'https://example.com/salle',
    );
  });

  it('n’active pas un lien qui n’est pas une adresse web', async () => {
    simulerApi({
      'GET /api/rendez-vous/r1': { ...detail, lienVisio: 'javascript:alert(1)' },
    });
    render(<RendezVous id="r1" />);
    await screen.findByRole('heading', { level: 2, name: 'Visite' });
    fireEvent.click(screen.getByRole('tab', { name: 'Liens' }));
    expect(screen.queryByRole('link', { name: /visioconférence/ })).toBeNull();
  });

  it('ouvre le compte rendu avec les notes déjà prises', async () => {
    const notes = capture({ type: 'compte_rendu', texte: 'Notes déjà prises' });
    const api = simulerApi({
      'GET /api/rendez-vous/r1': detail,
      'GET /api/rendez-vous/r1/compte-rendu': notes,
      'GET /api/captures': [notes],
      'GET /api/organisations': [],
      'GET /api/executant': { vu: null, disponible: false },
    });
    render(<Detail id="r1" />);
    await screen.findByRole('heading', { level: 2, name: 'Visite' });
    fireEvent.click(screen.getByRole('tab', { name: 'Compte rendu' }));
    cliquer('Ouvrir le compte rendu');
    const fenetre = await screen.findByRole('dialog', { name: 'Compte rendu' });
    await waitFor(() =>
      expect((within(fenetre).getByLabelText('Texte en vrac') as HTMLTextAreaElement).value).toBe(
        'Notes déjà prises',
      ),
    );
    expect(api.appels.some((a) => a.chemin === '/api/rendez-vous/r1/compte-rendu')).toBe(true);
  });

  it('dit « Fiche inconnue. » pour un rendez-vous inconnu', async () => {
    simulerApi({
      'GET /api/rendez-vous/zz': () => ({ statut: 404, corps: { error: 'Fiche inconnue.' } }),
    });
    render(<RendezVous id="zz" />);
    expect(await screen.findByText('Fiche inconnue.')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Rendez-vous/ }).getAttribute('href')).toBe(
      '#/crm/rendez-vous',
    );
  });
});
