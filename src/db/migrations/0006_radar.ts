import type { Migration } from './index.js';

// Kept in the application only: who brought and who manages a record, how it ranks, where it
// stands before the first meeting, and who moved a deal from one stage to the next.
export const radar: Migration = {
  id: '0006_radar',
  sql: `
CREATE TABLE profils (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nom text NOT NULL,
  actif boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now());
CREATE UNIQUE INDEX profils_nom ON profils (lower(nom));

CREATE TABLE suivis (
  cible text NOT NULL CHECK (cible IN ('entreprise', 'contact', 'affaire')),
  cible_id uuid NOT NULL,
  etape_radar text CHECK (etape_radar IN ('a_enrichir', 'pret', 'contacte', 'repondu')),
  priorite text CHECK (priorite IN ('haute', 'moyenne', 'basse')),
  apporteur_id uuid REFERENCES profils(id) ON DELETE SET NULL,
  gestionnaire_id uuid REFERENCES profils(id) ON DELETE SET NULL,
  PRIMARY KEY (cible, cible_id));

CREATE TABLE passages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  opportunite_id uuid NOT NULL REFERENCES opportunites(id) ON DELETE CASCADE,
  etape text NOT NULL,
  auteur_id uuid REFERENCES profils(id) ON DELETE SET NULL,
  at timestamptz NOT NULL DEFAULT now());
CREATE INDEX passages_opportunite ON passages (opportunite_id);
`,
};
