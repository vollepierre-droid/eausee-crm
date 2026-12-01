import type { CaptureVue } from '../../../../src/crm/captures.js';

export const TYPES: Record<CaptureVue['type'], string> = {
  note: 'Note',
  idee: 'Idée',
  promesse: 'Promesse au téléphone',
  a_faire: 'À faire',
  compte_rendu: 'Compte rendu',
};
export const ETATS: Record<CaptureVue['demande'], string> = {
  aucune: '',
  en_attente: 'En attente de Claude',
  en_cours: 'Claude travaille',
  prete: 'Proposition prête',
  echec: 'Proposition en échec',
};
