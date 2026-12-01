import type { Migration } from './index.js';

// Everything typed or dictated is kept as a capture; commitments are what a report leaves behind.
export const captures: Migration = {
  id: '0005_captures',
  sql: `
CREATE TABLE captures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type text NOT NULL CHECK (type IN ('note', 'idee', 'promesse', 'a_faire', 'compte_rendu')),
  texte text NOT NULL,
  entreprise_id uuid REFERENCES entreprises(id) ON DELETE SET NULL,
  contact_id uuid REFERENCES contacts(id) ON DELETE SET NULL,
  rendez_vous_id uuid REFERENCES rendez_vous(id) ON DELETE SET NULL,
  -- Advances with the text or the record: a proposal computed before is then stale.
  version integer NOT NULL DEFAULT 1,
  demande text NOT NULL DEFAULT 'aucune'
    CHECK (demande IN ('aucune', 'en_attente', 'en_cours', 'prete', 'echec')),
  demandee_le timestamptz, prise_le timestamptz,
  proposition jsonb, erreur text,
  brouillon jsonb,
  -- What a validation has already written, so that a second attempt repeats nothing.
  ecrit jsonb NOT NULL DEFAULT '{}',
  creee_le timestamptz NOT NULL DEFAULT now(),
  traitee_le timestamptz);
CREATE UNIQUE INDEX captures_compte_rendu ON captures (rendez_vous_id)
  WHERE type = 'compte_rendu' AND traitee_le IS NULL;

CREATE TABLE engagements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source text NOT NULL DEFAULT 'natif',
  source_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  sens text NOT NULL CHECK (sens IN ('nous', 'eux')),
  texte text NOT NULL,
  echeance date,
  fait_at timestamptz,
  entreprise_id uuid REFERENCES entreprises(id) ON DELETE SET NULL,
  contact_id uuid REFERENCES contacts(id) ON DELETE SET NULL,
  rendez_vous_id uuid REFERENCES rendez_vous(id) ON DELETE SET NULL,
  tache_id uuid REFERENCES taches(id) ON DELETE SET NULL,
  capture_id uuid REFERENCES captures(id) ON DELETE SET NULL,
  UNIQUE (source, source_id));
CREATE TRIGGER engagements_maj BEFORE UPDATE ON engagements
  FOR EACH ROW EXECUTE FUNCTION avancer_updated_at();
CREATE TRIGGER engagements_suppression AFTER DELETE ON engagements
  FOR EACH ROW EXECUTE FUNCTION tracer_suppression('engagement');
`,
};
