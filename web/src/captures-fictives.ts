import type { CaptureVue } from '../../src/crm/captures.js';

// Invented captures, shared by the screen tests.
export const capture = (o: Partial<CaptureVue> = {}): CaptureVue => ({
  id: 'c1',
  type: 'note',
  texte: 'Rappeler la cave',
  version: 1,
  demande: 'aucune',
  proposition: null,
  erreur: null,
  brouillon: null,
  ecrit: {},
  creeeLe: '2026-12-01T08:00:00.000Z',
  demandeeLe: null,
  organisation: null,
  contact: null,
  rendezVous: null,
  ...o,
});
