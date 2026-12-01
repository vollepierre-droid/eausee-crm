import type { Migration } from './index.js';

// What the follow-up queue needs: whose task it is, what the pilot set aside, what can be undone.
export const relances: Migration = {
  id: '0004_relances',
  sql: `
ALTER TABLE taches ADD COLUMN proprietaire text;

CREATE TABLE ecarts (
  empreinte text PRIMARY KEY,
  ecarte_le timestamptz NOT NULL DEFAULT now(),
  -- Set after a conclusion; empty when the pilot judged the line not relevant.
  jusqua timestamptz);

CREATE TABLE reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lot uuid NOT NULL,
  tache_id uuid NOT NULL REFERENCES taches(id) ON DELETE CASCADE,
  action text NOT NULL,
  ancienne timestamptz NOT NULL,
  nouvelle timestamptz NOT NULL,
  cree_le timestamptz NOT NULL DEFAULT now(),
  annule_le timestamptz);
`,
};
