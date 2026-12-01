// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Accueil as Donnees } from '../../../src/crm/accueil.js';
import { simulerApi } from '../simuler-api.js';
import { Accueil } from './accueil/Accueil.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  location.hash = '';
});

const donnees: Donnees = {
  indicateurs: {
    ouvertes: 3,
    montant: 4000,
    pondere: 1200,
    rdvSept: 2,
    prochainRdv: '2026-12-03T09:00:00.000Z',
    retards: 4,
    ventesComptees: { comptees: 2, objectif: 10 },
  },
  radar: {
    total: 7,
    sousEtapes: [
      { id: 'a_enrichir', label: 'À enrichir', nombre: 2 },
      { id: 'pret', label: 'Prêts à contacter', nombre: 1 },
      { id: 'contacte', label: 'Contactés', nombre: 2 },
      { id: 'repondu', label: 'Ont répondu', nombre: 2 },
    ],
    fiches: [],
  },
  frise: [{ id: 'rdv', label: 'Rendez-vous', nombre: 3, montant: 4000 }],
  issues: { gagnees: 1, perdues: 0 },
  priorites: [
    {
      motif: 'retard',
      cible: { type: 'affaire', id: 'o1', nom: 'Station', entrepriseId: 'a', priorite: 'haute' },
      texte: 'Rappeler',
      date: '2026-11-20',
    },
    {
      motif: 'refroidit',
      cible: { type: 'entreprise', id: 'b', nom: 'Labo Fictif', entrepriseId: 'b' },
      texte: 'Sans échange depuis 40 jours',
      date: null,
    },
  ],
  prochains: [
    { id: 'r1', titre: 'Visite', debut: '2026-12-03T09:00:00.000Z', organisation: 'Cave Fictive' },
  ],
};
const monter = async (d: Donnees = donnees) => {
  simulerApi({ 'GET /api/crm/accueil': d });
  render(<Accueil />);
  await screen.findByRole('list', { name: 'Indicateurs' });
};

describe('accueil du CRM', () => {
  it('montre indicateurs, cycle, priorités puis rendez-vous, et rien d’autre', async () => {
    await monter();
    const blocs = [
      screen.getByRole('list', { name: 'Indicateurs' }),
      screen.getByRole('list', { name: 'Cycle de vente' }),
      screen.getByRole('region', { name: 'À traiter en priorité' }),
      screen.getByRole('region', { name: 'Prochains rendez-vous' }),
    ];
    blocs.forEach((b, i) => {
      if (i) {
        expect(
          blocs[i - 1]!.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy();
      }
    });
    expect(screen.queryByRole('table')).toBeNull();
    expect(document.querySelector('.colonnes')).toBeNull();
  });

  it('chaque indicateur et chaque case mène à sa vue', async () => {
    await monter();
    const liens = within(screen.getByRole('list', { name: 'Indicateurs' })).getAllByRole('link');
    expect(liens.map((l) => l.getAttribute('href'))).toEqual([
      '#/crm/cycle',
      '#/crm/cycle',
      '#/crm/contributions',
      '#/crm/cycle',
    ]);
    expect(liens[0]!.textContent).toMatch(/4\s000\s€/);
    expect(liens[0]!.textContent).toContain('3 opportunités');
    expect(liens[1]!.textContent).toMatch(/1\s200\s€/);
    expect(liens[2]!.textContent).toContain('2 / 10');
    expect(liens[3]!.textContent).toContain('2');
    expect(liens[3]!.textContent).toContain('ont répondu');
    fireEvent.click(screen.getByRole('button', { name: /Rendez-vous/ }));
    expect(location.hash).toBe('#/crm/cycle');
  });

  it('montre les ventes sans objectif ou sans profil', async () => {
    await monter({
      ...donnees,
      indicateurs: { ...donnees.indicateurs, ventesComptees: { comptees: 1, objectif: null } },
    });
    expect(screen.getByRole('list', { name: 'Indicateurs' }).textContent).toContain('1 / —');
    cleanup();
    await monter({ ...donnees, indicateurs: { ...donnees.indicateurs, ventesComptees: null } });
    expect(screen.getByRole('list', { name: 'Indicateurs' }).textContent).toContain(
      'Choisissez « Je suis »',
    );
  });

  it('place le Radar avant le pipeline dans la frise', async () => {
    await monter();
    const radar = screen.getByRole('group', { name: 'Radar' });
    expect(radar.textContent).toContain('Radar · 7 sans rendez-vous');
    expect(
      within(radar)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['À enrichir2', 'Prêts à contacter1', 'Contactés2', 'Ont répondu2']);
    const pipeline = screen.getByRole('list', { name: 'Cycle de vente' });
    expect(screen.getByText('1er rendez-vous')).toBeTruthy();
    expect(radar.compareDocumentPosition(pipeline) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(within(radar).getByRole('button', { name: /Ont répondu/ }));
    expect(location.hash).toBe('#/crm/cycle');
  });

  it('ouvre chaque priorité et prépare un rendez-vous', async () => {
    await monter();
    expect(screen.getByRole('link', { name: 'Station' }).getAttribute('href')).toBe(
      '#/crm/opportunites/o1',
    );
    expect(screen.getByRole('link', { name: 'Labo Fictif' }).getAttribute('href')).toBe(
      '#/crm/entreprises/b',
    );
    expect(screen.getByText('Sans échange depuis 40 jours')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Préparer' }).getAttribute('href')).toBe(
      '#/crm/rendez-vous/r1',
    );
  });

  it('montre la priorité des lignes qui en ont une', async () => {
    await monter();
    const zone = screen.getByRole('region', { name: 'À traiter en priorité' });
    expect(within(zone).getAllByText('Priorité haute')).toHaveLength(1);
    expect(within(zone).queryByText(/Priorité (moyenne|basse)/)).toBeNull();
  });

  it('dit quand il n’y a rien', async () => {
    await monter({ ...donnees, priorites: [], prochains: [] });
    expect(screen.getByText('Rien d’urgent.')).toBeTruthy();
    expect(screen.getByText('Aucun rendez-vous à venir.')).toBeTruthy();
  });
});
