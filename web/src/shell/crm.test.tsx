// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App.js';
import { etatSain, simulerApi } from '../simuler-api.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  location.hash = '';
});

const opportunite = {
  id: 'o1',
  titre: 'Station',
  entreprise: { id: 'a', nom: 'Cave Fictive' },
  contact: null,
  etape: 'rdv',
  position: { genre: 'etape', etapeId: 'rdv', label: 'Rendez-vous' },
  horsPipeline: false,
  clos: null,
  montant: 1000,
  echeance: null,
  prochaineAction: { texte: null, date: null },
  enRetard: false,
};
const etapes = [
  { id: 'rdv', label: 'Rendez-vous', ordre: 0, clos: false, gagne: false, probabilite: 10 },
  { id: 'ok', label: 'Signé', ordre: 1, clos: true, gagne: true, probabilite: 100 },
];
const fiche = {
  type: 'affaire',
  id: 'o1',
  nom: 'Station',
  position: opportunite.position,
  chaine: {
    entreprise: { principal: { id: 'a', nom: 'Cave Fictive' }, autres: 0 },
    contact: { principal: null, autres: 0 },
    opportunite: { principal: { id: 'o1', nom: 'Station' }, autres: 0 },
    activites: 0,
  },
  liens: { entreprises: [], contacts: [], opportunites: [] },
  activites: [],
  reunions: [],
  historique: [],
  engagements: [],
  suivi: {
    etapeRadar: null,
    priorite: null,
    apporteur: null,
    gestionnaire: null,
    apporteurHerite: false,
    auRadar: false,
  },
  opportunite: { ...opportunite, motif: null, prochaineEtape: null },
};

describe('écran sous la fiche', () => {
  it('se relit après une écriture faite dans la fiche, à sa fermeture', async () => {
    const api = simulerApi({
      'GET /api/etat': etatSain,
      'GET /api/opportunites': [opportunite],
      'GET /api/etapes': etapes,
      'GET /api/crm/accueil': {
        indicateurs: {
          ouvertes: 1,
          montant: 1000,
          pondere: 100,
          rdvSept: 0,
          prochainRdv: null,
          retards: 0,
          ventesComptees: null,
        },
        radar: { total: 0, sousEtapes: [], fiches: [] },
        frise: [],
        issues: { gagnees: 0, perdues: 0 },
        priorites: [],
        prochains: [],
      },
      'GET /api/profils': [],
      'GET /api/entreprises': [],
      'GET /api/contacts': [],
      'GET /api/activites': { enRetard: [], duJour: [], aVenir: [] },
      'GET /api/opportunites/o1': fiche,
      'POST /api/affaires/o1/etape': { simulation: false, id: 'o1' },
    });
    location.hash = '#/crm/cycle';
    render(<App />);
    await screen.findByRole('link', { name: 'Station' });
    location.hash = '#/crm/opportunites/o1';
    fireEvent(window, new HashChangeEvent('hashchange'));
    fireEvent.click(await screen.findByRole('button', { name: 'Gagnée' }));
    await screen.findByText('Enregistré dans HubSpot.');
    const lectures = () => api.appels.filter((a) => a.chemin === '/api/opportunites').length;
    const avant = lectures();
    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }));
    await waitFor(() => expect(lectures()).toBeGreaterThan(avant));
  });
});
