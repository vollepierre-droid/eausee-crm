import type { Migration } from './index.js';

const communes = `
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source text NOT NULL DEFAULT 'natif',
  source_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source, source_id)`;

const relation = `
  domaine_relation text,
  rythme_contact_jours integer,
  prochaine_action text,
  cree_source_le timestamptz`;

const ref = (table: string) => `uuid REFERENCES ${table}(id) ON DELETE SET NULL`;
const lien = (nom: string, a: [string, string], b: [string, string]) => `
CREATE TABLE ${nom} (
  ${a[0]} uuid NOT NULL REFERENCES ${a[1]}(id) ON DELETE CASCADE,
  ${b[0]} uuid NOT NULL REFERENCES ${b[1]}(id) ON DELETE CASCADE,
  principal boolean NOT NULL DEFAULT false,
  ${communes},
  UNIQUE (${a[0]}, ${b[0]})
);`;

const tables = `
CREATE TABLE entreprises (${communes},
  nom text NOT NULL, secteur text, ville text, taille integer, domaine text, siren text,
  contexte text, ${relation});

CREATE TABLE contacts (${communes},
  entreprise_id ${ref('entreprises')}, nom text NOT NULL, fonction text, email text,
  telephone text, role text, base_legale text, ${relation});

CREATE TABLE contact_emails (${communes},
  contact_id uuid NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  email text NOT NULL, principal boolean NOT NULL DEFAULT false,
  UNIQUE (contact_id, email));

CREATE TABLE opportunites (${communes},
  entreprise_id ${ref('entreprises')}, contact_id ${ref('contacts')},
  titre text NOT NULL, etape text NOT NULL, montant integer, echeance date,
  clos text CHECK (clos IN ('gagne', 'perdu')), motif text, proprietaire text, origine text,
  prochaine_etape text, derniere_activite timestamptz,
  etapes_dates jsonb NOT NULL DEFAULT '{}');

CREATE TABLE taches (${communes},
  opportunite_id ${ref('opportunites')}, contact_id ${ref('contacts')},
  entreprise_id ${ref('entreprises')}, titre text NOT NULL,
  canal text NOT NULL DEFAULT 'tache' CHECK (canal IN ('email', 'appel', 'tache')),
  type text NOT NULL DEFAULT 'tache', echeance timestamptz,
  echeance_choisie boolean NOT NULL DEFAULT false, avec_heure boolean NOT NULL DEFAULT false,
  duree_minutes integer, occupe boolean NOT NULL DEFAULT false,
  prepare boolean NOT NULL DEFAULT false, notes text, fait_at timestamptz,
  priorite text CHECK (priorite IN ('haute', 'moyenne', 'basse')));

CREATE TABLE activites (${communes},
  type text NOT NULL, contact_id ${ref('contacts')}, entreprise_id ${ref('entreprises')},
  opportunite_id ${ref('opportunites')}, titre text, at timestamptz NOT NULL, resume text);
${lien('affaire_contacts', ['opportunite_id', 'opportunites'], ['contact_id', 'contacts'])}
${lien('affaire_entreprises', ['opportunite_id', 'opportunites'], ['entreprise_id', 'entreprises'])}
${lien('contact_entreprises', ['contact_id', 'contacts'], ['entreprise_id', 'entreprises'])}

CREATE TABLE etapes (
  id text PRIMARY KEY, label text NOT NULL, ordre integer NOT NULL,
  clos boolean NOT NULL DEFAULT false, gagne boolean NOT NULL DEFAULT false,
  probabilite integer NOT NULL DEFAULT 0);

CREATE TABLE suppressions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), objet text NOT NULL, fiche_id uuid NOT NULL,
  supprimee_le timestamptz NOT NULL DEFAULT now());

CREATE TABLE reglages (cle text PRIMARY KEY, valeur jsonb NOT NULL);

CREATE TABLE etats_sources (
  source text PRIMARY KEY, derniere_tentative timestamptz, dernier_succes timestamptz, erreur text);
`;

// updated_at moves only when something else really changes: readers of the exchange rely on it.
const fonctions = `
CREATE FUNCTION avancer_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (to_jsonb(NEW) - 'updated_at') IS DISTINCT FROM (to_jsonb(OLD) - 'updated_at') THEN
    NEW.updated_at := clock_timestamp();
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION tracer_suppression() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO suppressions (objet, fiche_id) VALUES (TG_ARGV[0], OLD.id);
  RETURN OLD;
END $$;

-- A link or an address is part of its owner record.
CREATE FUNCTION toucher_proprietaire() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE ligne jsonb;
BEGIN
  IF TG_OP = 'UPDATE' AND (to_jsonb(NEW) - 'updated_at') = (to_jsonb(OLD) - 'updated_at') THEN
    RETURN NULL;
  END IF;
  ligne := to_jsonb(CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END);
  EXECUTE format('UPDATE %I SET updated_at = clock_timestamp() WHERE id = $1', TG_ARGV[0])
    USING (ligne ->> TG_ARGV[1])::uuid;
  RETURN NULL;
END $$;
`;

const AVEC_UPDATED_AT = [
  'entreprises',
  'contacts',
  'contact_emails',
  'opportunites',
  'taches',
  'activites',
  'affaire_contacts',
  'affaire_entreprises',
  'contact_entreprises',
];
const OBJETS = [
  ['entreprises', 'entreprise'],
  ['contacts', 'contact'],
  ['opportunites', 'affaire'],
  ['taches', 'tache'],
  ['activites', 'activite'],
] as const;
const PROPRIETAIRES = [
  ['affaire_contacts', 'opportunites', 'opportunite_id'],
  ['affaire_entreprises', 'opportunites', 'opportunite_id'],
  ['contact_entreprises', 'contacts', 'contact_id'],
  ['contact_emails', 'contacts', 'contact_id'],
] as const;

const declencheurs = [
  ...AVEC_UPDATED_AT.map(
    (t) => `CREATE TRIGGER ${t}_maj BEFORE UPDATE ON ${t}
      FOR EACH ROW EXECUTE FUNCTION avancer_updated_at();`,
  ),
  ...OBJETS.map(
    ([t, objet]) => `CREATE TRIGGER ${t}_suppression AFTER DELETE ON ${t}
      FOR EACH ROW EXECUTE FUNCTION tracer_suppression('${objet}');`,
  ),
  ...PROPRIETAIRES.map(
    ([t, proprietaire, colonne]) => `CREATE TRIGGER ${t}_proprietaire
      AFTER INSERT OR UPDATE OR DELETE ON ${t}
      FOR EACH ROW EXECUTE FUNCTION toucher_proprietaire('${proprietaire}', '${colonne}');`,
  ),
].join('\n');

export const socle: Migration = { id: '0001_socle', sql: tables + fonctions + declencheurs };
