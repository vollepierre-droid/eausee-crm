// @vitest-environment jsdom
import { cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { annonceEcriture, useDonnees } from '../api.js';
import { App } from '../App.js';
import { etatSain, simulerApi } from '../simuler-api.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  location.hash = '';
});
const avec = (etat: unknown = etatSain) =>
  simulerApi({ 'GET /api/etat': etat, 'GET /api/organisations': [] });

describe('coquille', () => {
  it('affiche les cinq sections dans l’ordre, la courante marquée', async () => {
    avec();
    render(<App />);
    const liens = screen.getByRole('navigation', { name: 'Sections' }).querySelectorAll('a');
    expect([...liens].map((a) => a.textContent)).toEqual([
      'Secrétaire de direction',
      'Clients',
      'Organisations',
      'Pipeline',
      'Agenda',
    ]);
    expect(screen.getByRole('link', { name: 'Organisations' }).getAttribute('aria-current')).toBe(
      'page',
    );
  });

  it.each(['#/secretaire', '#/agenda'])('%s annonce « Bientôt »', async (hash) => {
    avec();
    location.hash = hash;
    render(<App />);
    expect(await screen.findByText('Bientôt')).toBeTruthy();
  });

  it('signale une source en erreur avec l’heure de Paris du dernier succès', async () => {
    avec({
      ...etatSain,
      sources: [
        {
          source: 'hubspot',
          connecte: true,
          etat: 'erreur',
          dernierSucces: '2026-12-01T08:00:00.000Z',
          message: 'HubSpot a répondu 500',
        },
      ],
    });
    render(<App />);
    const alerte = await screen.findByRole('alert');
    expect(alerte.textContent).toContain('HubSpot a répondu 500');
    expect(alerte.textContent).toContain('01/12 09:00');
  });

  it.each([
    ['HubSpot a répondu 401', 'HUBSPOT_ACCESS_TOKEN'],
    ['HubSpot a répondu 403', 'droits manquants'],
    ['HubSpot a répondu 429', 'prochain passage'],
    ['HubSpot injoignable : hors ligne', 'connexion Internet'],
  ])('dit quoi faire pour « %s »', async (message, consigne) => {
    avec({
      ...etatSain,
      sources: [
        { source: 'hubspot', connecte: true, etat: 'erreur', dernierSucces: null, message },
      ],
    });
    render(<App />);
    expect((await screen.findByRole('alert')).textContent).toContain(consigne);
  });

  it('dit que HubSpot n’est pas connecté', async () => {
    avec({
      ...etatSain,
      sources: [
        {
          source: 'hubspot',
          connecte: false,
          etat: 'jamais',
          dernierSucces: null,
          message: 'HubSpot n’est pas connecté.',
        },
      ],
    });
    render(<App />);
    expect(await screen.findByText(/HubSpot n’est pas connecté/)).toBeTruthy();
  });

  it('ouvre les écritures par le réglage', async () => {
    const api = avec();
    api.routes['PUT /api/reglages/ecritures'] = { serveur: true, reglage: true, reelles: true };
    render(<App />);
    const case_ = await screen.findByRole('checkbox', { name: /Écritures dans HubSpot/ });
    expect((case_ as HTMLInputElement).checked).toBe(false);
    fireEvent.click(case_);
    await waitFor(() =>
      expect(api.appels).toContainEqual({
        method: 'PUT',
        chemin: '/api/reglages/ecritures',
        corps: { actif: true },
      }),
    );
  });

  it('bloque le réglage quand le serveur est fermé', async () => {
    avec({ ...etatSain, ecritures: { serveur: false, reglage: false, reelles: false } });
    render(<App />);
    const case_ = await screen.findByRole('checkbox', { name: /Écritures dans HubSpot/ });
    expect((case_ as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByText(/fermées par le serveur/)).toBeTruthy();
  });
});

describe('données', () => {
  it('garde les dernières données quand la relecture échoue', async () => {
    let appel = 0;
    simulerApi({
      'GET /api/x': () => (appel++ ? { statut: 500, corps: { error: 'panne' } } : { corps: [1] }),
    });
    const { result } = renderHook(() => useDonnees<number[]>('/api/x'));
    await waitFor(() => expect(result.current.donnees).toEqual([1]));
    result.current.relire();
    await waitFor(() => expect(result.current.erreur).toBe('panne'));
    expect(result.current.donnees).toEqual([1]);
  });

  it('annonce simulation ou enregistrement', () => {
    expect(annonceEcriture({ simulation: true })).toBe(
      'Simulation : rien n’a été écrit dans HubSpot.',
    );
    expect(annonceEcriture({ simulation: false })).toBe('Enregistré dans HubSpot.');
  });
});
