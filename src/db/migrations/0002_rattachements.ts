import type { Migration } from './index.js';

// A HubSpot task or activity can concern several records; a deal can leave the pipeline.
export const rattachements: Migration = {
  id: '0002_rattachements',
  sql: `
ALTER TABLE opportunites ADD COLUMN hors_pipeline boolean NOT NULL DEFAULT false;

CREATE TABLE rattachements (
  objet text NOT NULL CHECK (objet IN ('tache', 'activite')),
  fiche_id uuid NOT NULL,
  cible text NOT NULL CHECK (cible IN ('entreprise', 'contact', 'affaire')),
  cible_id uuid NOT NULL,
  PRIMARY KEY (objet, fiche_id, cible, cible_id)
);
`,
};
