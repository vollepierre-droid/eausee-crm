import type { Migration } from './index.js';

const communes = `
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source text NOT NULL DEFAULT 'natif',
  source_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source, source_id)`;

const lien = (nom: string, colonne: string, table: string) => `
CREATE TABLE ${nom} (${communes},
  rendez_vous_id uuid NOT NULL REFERENCES rendez_vous(id) ON DELETE CASCADE,
  ${colonne} uuid NOT NULL REFERENCES ${table}(id) ON DELETE CASCADE,
  UNIQUE (rendez_vous_id, ${colonne})
);
CREATE TRIGGER ${nom}_maj BEFORE UPDATE ON ${nom}
  FOR EACH ROW EXECUTE FUNCTION avancer_updated_at();
CREATE TRIGGER ${nom}_proprietaire AFTER INSERT OR UPDATE OR DELETE ON ${nom}
  FOR EACH ROW EXECUTE FUNCTION toucher_proprietaire('rendez_vous', 'rendez_vous_id');`;

export const agenda: Migration = {
  id: '0003_agenda',
  sql: `
CREATE TABLE rendez_vous (${communes},
  event_id text NOT NULL UNIQUE, titre text NOT NULL DEFAULT '',
  debut timestamptz, fin timestamptz,
  journee_entiere boolean NOT NULL DEFAULT false, refuse boolean NOT NULL DEFAULT false,
  disponible boolean NOT NULL DEFAULT false, lieu text, lien_visio text,
  participants jsonb NOT NULL DEFAULT '[]',
  statut text NOT NULL DEFAULT 'a_venir' CHECK (statut IN ('a_venir', 'annule')),
  tri text NOT NULL DEFAULT 'aucun', compte_rendu text, compte_rendu_at timestamptz);
CREATE TRIGGER rendez_vous_maj BEFORE UPDATE ON rendez_vous
  FOR EACH ROW EXECUTE FUNCTION avancer_updated_at();
CREATE TRIGGER rendez_vous_suppression AFTER DELETE ON rendez_vous
  FOR EACH ROW EXECUTE FUNCTION tracer_suppression('rendez_vous');
${lien('rdv_contacts', 'contact_id', 'contacts')}
${lien('rdv_entreprises', 'entreprise_id', 'entreprises')}
${lien('rdv_affaires', 'opportunite_id', 'opportunites')}

CREATE TABLE rdv_liens (${communes},
  event_id text NOT NULL UNIQUE,
  contact_id uuid REFERENCES contacts(id) ON DELETE SET NULL,
  entreprise_id uuid REFERENCES entreprises(id) ON DELETE SET NULL);
CREATE TRIGGER rdv_liens_maj BEFORE UPDATE ON rdv_liens
  FOR EACH ROW EXECUTE FUNCTION avancer_updated_at();

CREATE TABLE blocs_plan (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tache_id uuid NOT NULL REFERENCES taches(id) ON DELETE CASCADE,
  jour date NOT NULL, debut integer NOT NULL, fin integer NOT NULL, event_id text,
  UNIQUE (tache_id, jour));

CREATE TABLE jetons (
  fournisseur text PRIMARY KEY, secret text NOT NULL, compte text,
  maj_le timestamptz NOT NULL DEFAULT now());
`,
};
