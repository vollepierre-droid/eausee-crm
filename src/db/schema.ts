import { boolean, date, integer, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

// Types only: the tables are created by src/db/migrations, and a test checks both agree.
const instant = (nom: string) => timestamp(nom, { withTimezone: true });
const communes = () => ({
  id: uuid('id').primaryKey().defaultRandom(),
  source: text('source').notNull().default('natif'),
  sourceId: text('source_id'),
  createdAt: instant('created_at').notNull().defaultNow(),
  updatedAt: instant('updated_at').notNull().defaultNow(),
});
const relation = () => ({
  domaineRelation: text('domaine_relation'),
  rythmeContactJours: integer('rythme_contact_jours'),
  prochaineAction: text('prochaine_action'),
  creeSourceLe: instant('cree_source_le'),
});

export const entreprises = pgTable('entreprises', {
  ...communes(),
  nom: text('nom').notNull(),
  secteur: text('secteur'),
  ville: text('ville'),
  taille: integer('taille'),
  domaine: text('domaine'),
  siren: text('siren'),
  contexte: text('contexte'),
  ...relation(),
});

export const contacts = pgTable('contacts', {
  ...communes(),
  entrepriseId: uuid('entreprise_id'),
  nom: text('nom').notNull(),
  fonction: text('fonction'),
  email: text('email'),
  telephone: text('telephone'),
  role: text('role'),
  baseLegale: text('base_legale'),
  ...relation(),
});

export const contactEmails = pgTable('contact_emails', {
  ...communes(),
  contactId: uuid('contact_id').notNull(),
  email: text('email').notNull(),
  principal: boolean('principal').notNull().default(false),
});

export const opportunites = pgTable('opportunites', {
  ...communes(),
  entrepriseId: uuid('entreprise_id'),
  contactId: uuid('contact_id'),
  titre: text('titre').notNull(),
  etape: text('etape').notNull(),
  montant: integer('montant'),
  echeance: date('echeance'),
  clos: text('clos', { enum: ['gagne', 'perdu'] }),
  motif: text('motif'),
  proprietaire: text('proprietaire'),
  origine: text('origine'),
  prochaineEtape: text('prochaine_etape'),
  derniereActivite: instant('derniere_activite'),
  etapesDates: jsonb('etapes_dates').$type<Record<string, string>>().notNull().default({}),
  // No longer in the configured HubSpot pipeline (moved or archived); the record is kept.
  horsPipeline: boolean('hors_pipeline').notNull().default(false),
});

export const taches = pgTable('taches', {
  ...communes(),
  opportuniteId: uuid('opportunite_id'),
  contactId: uuid('contact_id'),
  entrepriseId: uuid('entreprise_id'),
  titre: text('titre').notNull(),
  canal: text('canal', { enum: ['email', 'appel', 'tache'] })
    .notNull()
    .default('tache'),
  type: text('type').notNull().default('tache'),
  echeance: instant('echeance'),
  echeanceChoisie: boolean('echeance_choisie').notNull().default(false),
  avecHeure: boolean('avec_heure').notNull().default(false),
  dureeMinutes: integer('duree_minutes'),
  occupe: boolean('occupe').notNull().default(false),
  prepare: boolean('prepare').notNull().default(false),
  notes: text('notes'),
  faitAt: instant('fait_at'),
  priorite: text('priorite', { enum: ['haute', 'moyenne', 'basse'] }),
});

export const activites = pgTable('activites', {
  ...communes(),
  type: text('type').notNull(),
  contactId: uuid('contact_id'),
  entrepriseId: uuid('entreprise_id'),
  opportuniteId: uuid('opportunite_id'),
  titre: text('titre'),
  at: instant('at').notNull(),
  resume: text('resume'),
});

export const affaireContacts = pgTable('affaire_contacts', {
  ...communes(),
  opportuniteId: uuid('opportunite_id').notNull(),
  contactId: uuid('contact_id').notNull(),
  principal: boolean('principal').notNull().default(false),
});

export const affaireEntreprises = pgTable('affaire_entreprises', {
  ...communes(),
  opportuniteId: uuid('opportunite_id').notNull(),
  entrepriseId: uuid('entreprise_id').notNull(),
  principal: boolean('principal').notNull().default(false),
});

export const contactEntreprises = pgTable('contact_entreprises', {
  ...communes(),
  contactId: uuid('contact_id').notNull(),
  entrepriseId: uuid('entreprise_id').notNull(),
  principal: boolean('principal').notNull().default(false),
});

export const etapes = pgTable('etapes', {
  id: text('id').primaryKey(),
  label: text('label').notNull(),
  ordre: integer('ordre').notNull(),
  clos: boolean('clos').notNull().default(false),
  gagne: boolean('gagne').notNull().default(false),
  probabilite: integer('probabilite').notNull().default(0),
});

export const suppressions = pgTable('suppressions', {
  id: uuid('id').primaryKey().defaultRandom(),
  objet: text('objet').notNull(),
  ficheId: uuid('fiche_id').notNull(),
  supprimeeLe: instant('supprimee_le').notNull().defaultNow(),
});

export const reglages = pgTable('reglages', {
  cle: text('cle').primaryKey(),
  valeur: jsonb('valeur').notNull(),
});

export const etatsSources = pgTable('etats_sources', {
  source: text('source').primaryKey(),
  derniereTentative: instant('derniere_tentative'),
  dernierSucces: instant('dernier_succes'),
  erreur: text('erreur'),
});

export const rattachements = pgTable('rattachements', {
  objet: text('objet', { enum: ['tache', 'activite'] }).notNull(),
  ficheId: uuid('fiche_id').notNull(),
  cible: text('cible', { enum: ['entreprise', 'contact', 'affaire'] }).notNull(),
  cibleId: uuid('cible_id').notNull(),
});
