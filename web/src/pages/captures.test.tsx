// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CaptureVue } from '../../../src/crm/captures.js';
import { capture } from '../captures-fictives.js';
import { simulerApi } from '../simuler-api.js';
import { ATraiter } from './captures/ATraiter.js';
import { Saisie } from './captures/Saisie.js';
import { useCaptures } from './captures/Captures.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const liste = [
  capture({ demande: 'prete', organisation: { id: 'e', nom: 'Cave Fictive' } }),
  capture({ id: 'c2', type: 'idee', texte: 'Un reportage' }),
];
// The two halves the Secretary places apart, side by side.
function Hote({
  inactif,
  ouvrir,
  tour,
}: {
  inactif: boolean;
  ouvrir: (c: CaptureVue) => void;
  tour: number;
}) {
  const { donnees, relire } = useCaptures(tour);
  return (
    <>
      <Saisie inactif={inactif} apres={relire} />
      <ATraiter captures={donnees ?? []} ouvrir={ouvrir} />
    </>
  );
}
async function monter(o: { inactif?: boolean; routes?: Record<string, unknown> } = {}) {
  const api = simulerApi({
    'GET /api/captures': liste,
    'POST /api/captures': capture({ id: 'c3' }),
    ...o.routes,
  });
  const ouvrir = vi.fn();
  render(<Hote inactif={o.inactif ?? false} ouvrir={ouvrir} tour={0} />);
  await screen.findByRole('button', { name: /2 captures à traiter/ });
  // The shortcut listener is attached in an effect.
  await act(async () => {});
  return { api, ouvrir };
}
const champ = () => screen.getByLabelText('Texte à capturer') as HTMLInputElement;
const clic = (nom: string | RegExp) => fireEvent.click(screen.getByRole('button', { name: nom }));
const saisir = (value: string) => fireEvent.change(champ(), { target: { value } });

describe('captures dans la Secrétaire', () => {
  it('enregistre le type et le texte, puis vide la saisie', async () => {
    const { api } = await monter();
    fireEvent.change(screen.getByLabelText('Type'), { target: { value: 'promesse' } });
    saisir('Envoyer la fiche');
    clic('Enregistrer');
    await waitFor(() => expect(champ().value).toBe(''));
    expect(api.appels.find((a) => a.method === 'POST')!.corps).toEqual({
      type: 'promesse',
      texte: 'Envoyer la fiche',
    });
    // The list is read again after the field empties.
    await waitFor(() =>
      expect(
        api.appels.filter((a) => a.chemin === '/api/captures' && a.method === 'GET'),
      ).toHaveLength(2),
    );
  });

  it('garde le texte quand l’enregistrement échoue', async () => {
    await monter({
      routes: { 'POST /api/captures': () => ({ statut: 500, corps: { error: 'Panne' } }) },
    });
    saisir('À garder');
    clic('Enregistrer');
    await screen.findByText('Panne');
    expect(champ().value).toBe('À garder');
  });

  it('n’enregistre ni un texte vide ni deux fois le même', async () => {
    const { api } = await monter();
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toHaveProperty('disabled', true);
    saisir('Une fois');
    clic('Enregistrer');
    fireEvent.submit(champ().closest('form')!);
    await waitFor(() => expect(champ().value).toBe(''));
    expect(api.appels.filter((a) => a.method === 'POST')).toHaveLength(1);
  });

  it('place le curseur avec N et D, et rappelle la dictée', async () => {
    await monter();
    fireEvent.keyDown(document.body, { key: 'n' });
    expect(document.activeElement).toBe(champ());
    expect(screen.queryByText(/raccourci de dictée/)).toBeNull();
    champ().blur();
    fireEvent.keyDown(document.body, { key: 'd' });
    expect(document.activeElement).toBe(champ());
    expect(screen.getByText('Dictez avec le raccourci de dictée du Mac.')).toBeTruthy();
  });

  it('ignore les raccourcis pendant une saisie ou une fenêtre ouverte', async () => {
    await monter();
    const autre = document.body.appendChild(document.createElement('textarea'));
    autre.focus();
    fireEvent.keyDown(autre, { key: 'n' });
    expect(document.activeElement).toBe(autre);
    autre.remove();
    cleanup();
    await monter({ inactif: true });
    fireEvent.keyDown(document.body, { key: 'n' });
    expect(document.activeElement).not.toBe(champ());
  });

  it('liste les captures et en ouvre une', async () => {
    const { ouvrir } = await monter();
    clic(/2 captures à traiter/);
    expect(screen.getByText('Proposition prête')).toBeTruthy();
    expect(screen.getByText('Cave Fictive')).toBeTruthy();
    clic('Ouvrir : Un reportage');
    expect(ouvrir).toHaveBeenCalledWith(liste[1]);
  });
});
