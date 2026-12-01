// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { simulerApi } from '../simuler-api.js';
import { Recherche } from './crm/Recherche.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  location.hash = '';
});

const resultats = [
  { type: 'entreprise', id: 'a', nom: 'Cave Fictive', detail: 'Ville-Démo' },
  { type: 'contact', id: 'p1', nom: 'Lou Maquette', detail: 'Cave Fictive' },
];
const champ = () => screen.getByRole('combobox', { name: 'Rechercher' }) as HTMLInputElement;
const saisir = (value: string) => fireEvent.change(champ(), { target: { value } });
const touche = (key: string) => fireEvent.keyDown(champ(), { key });

describe('recherche', () => {
  it('ne cherche rien sous deux caractères', () => {
    const api = simulerApi({});
    render(<Recherche />);
    saisir('c');
    expect(api.appels).toEqual([]);
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('se parcourt aux flèches et ouvre à Entrée', async () => {
    simulerApi({ 'GET /api/recherche?q=ca': resultats });
    render(<Recherche />);
    saisir('ca');
    const options = await screen.findAllByRole('option');
    expect(options.map((o) => o.textContent)).toEqual([
      'Cave FictiveEntreprise · Ville-Démo',
      'Lou MaquetteContact · Cave Fictive',
    ]);
    expect(options[0]!.getAttribute('aria-selected')).toBe('true');
    touche('ArrowDown');
    touche('ArrowDown');
    expect(options[1]!.getAttribute('aria-selected')).toBe('true');
    touche('ArrowUp');
    touche('ArrowDown');
    touche('Enter');
    expect(location.hash).toBe('#/crm/contacts/p1');
    expect(champ().value).toBe('');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('ouvre au clic, et Échap ferme', async () => {
    simulerApi({ 'GET /api/recherche?q=ca': resultats });
    render(<Recherche />);
    saisir('ca');
    await screen.findAllByRole('option');
    touche('Escape');
    expect(screen.queryByRole('listbox')).toBeNull();
    saisir('c');
    saisir('ca');
    fireEvent.click((await screen.findAllByRole('option'))[0]!);
    expect(location.hash).toBe('#/crm/entreprises/a');
  });

  it('dit quand rien ne correspond', async () => {
    simulerApi({ 'GET /api/recherche?q=zz': [] });
    render(<Recherche />);
    saisir('zz');
    expect(await screen.findByText('Aucun résultat.')).toBeTruthy();
  });

  it('ignore une réponse ancienne arrivée après la nouvelle', async () => {
    const attente = new Map<string, (r: Response) => void>();
    vi.stubGlobal(
      'fetch',
      (chemin: string) => new Promise<Response>((ok) => attente.set(chemin, ok)),
    );
    render(<Recherche />);
    saisir('ca');
    saisir('cav');
    const repondre = (chemin: string, nom: string) =>
      act(async () => {
        attente.get(chemin)!(
          new Response(JSON.stringify([{ type: 'entreprise', id: nom, nom, detail: '' }])),
        );
      });
    await repondre('/api/recherche?q=cav', 'Nouvelle');
    await repondre('/api/recherche?q=ca', 'Ancienne');
    expect(screen.getByText('Nouvelle')).toBeTruthy();
    expect(screen.queryByText('Ancienne')).toBeNull();
  });
});
