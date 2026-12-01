import {
  boolean,
  date,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import type { Proposition } from '../captures/proposition.js';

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
  // HubSpot owner: the queue leaves other users' tasks aside.
  proprietaire: text('proprietaire'),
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

export const rendezVous = pgTable('rendez_vous', {
  ...communes(),
  eventId: text('event_id').notNull(),
  titre: text('titre').notNull().default(''),
  debut: instant('debut'),
  fin: instant('fin'),
  journeeEntiere: boolean('journee_entiere').notNull().default(false),
  refuse: boolean('refuse').notNull().default(false),
  disponible: boolean('disponible').notNull().default(false),
  lieu: text('lieu'),
  lienVisio: text('lien_visio'),
  participants: jsonb('participants').$type<string[]>().notNull().default([]),
  statut: text('statut', { enum: ['a_venir', 'annule'] })
    .notNull()
    .default('a_venir'),
  tri: text('tri').notNull().default('aucun'),
  compteRendu: text('compte_rendu'),
  compteRenduAt: instant('compte_rendu_at'),
});

export const rdvContacts = pgTable('rdv_contacts', {
  ...communes(),
  rendezVousId: uuid('rendez_vous_id').notNull(),
  contactId: uuid('contact_id').notNull(),
});

export const rdvEntreprises = pgTable('rdv_entreprises', {
  ...communes(),
  rendezVousId: uuid('rendez_vous_id').notNull(),
  entrepriseId: uuid('entreprise_id').notNull(),
});

export const rdvAffaires = pgTable('rdv_affaires', {
  ...communes(),
  rendezVousId: uuid('rendez_vous_id').notNull(),
  opportuniteId: uuid('opportunite_id').notNull(),
});

export const rdvLiens = pgTable('rdv_liens', {
  ...communes(),
  eventId: text('event_id').notNull(),
  contactId: uuid('contact_id'),
  entrepriseId: uuid('entreprise_id'),
});

export const blocsPlan = pgTable('blocs_plan', {
  id: uuid('id').primaryKey().defaultRandom(),
  tacheId: uuid('tache_id').notNull(),
  jour: date('jour').notNull(),
  debut: integer('debut').notNull(),
  fin: integer('fin').notNull(),
  eventId: text('event_id'),
});

export const jetons = pgTable('jetons', {
  fournisseur: text('fournisseur').primaryKey(),
  secret: text('secret').notNull(),
  compte: text('compte'),
  majLe: instant('maj_le').notNull().defaultNow(),
});

export const ecarts = pgTable('ecarts', {
  empreinte: text('empreinte').primaryKey(),
  ecarteLe: instant('ecarte_le').notNull().defaultNow(),
  jusqua: instant('jusqua'),
});

export const reports = pgTable('reports', {
  id: uuid('id').primaryKey().defaultRandom(),
  lot: uuid('lot').notNull(),
  tacheId: uuid('tache_id').notNull(),
  action: text('action').notNull(),
  ancienne: instant('ancienne').notNull(),
  nouvelle: instant('nouvelle').notNull(),
  creeLe: instant('cree_le').notNull().defaultNow(),
  annuleLe: instant('annule_le'),
});

export const captures = pgTable('captures', {
  id: uuid('id').primaryKey().defaultRandom(),
  type: text('type', {
    enum: ['note', 'idee', 'promesse', 'a_faire', 'compte_rendu'],
  }).notNull(),
  texte: text('texte').notNull(),
  entrepriseId: uuid('entreprise_id'),
  contactId: uuid('contact_id'),
  rendezVousId: uuid('rendez_vous_id'),
  version: integer('version').notNull().default(1),
  demande: text('demande', {
    enum: ['aucune', 'en_attente', 'en_cours', 'prete', 'echec'],
  })
    .notNull()
    .default('aucune'),
  demandeeLe: instant('demandee_le'),
  priseLe: instant('prise_le'),
  proposition: jsonb('proposition').$type<Proposition>(),
  erreur: text('erreur'),
  // The form being corrected, as the screen left it.
  brouillon: jsonb('brouillon').$type<Record<string, unknown>>(),
  ecrit: jsonb('ecrit').$type<Record<string, unknown>>().notNull().default({}),
  creeeLe: instant('creee_le').notNull().defaultNow(),
  traiteeLe: instant('traitee_le'),
});

export const engagements = pgTable('engagements', {
  ...communes(),
  sens: text('sens', { enum: ['nous', 'eux'] }).notNull(),
  texte: text('texte').notNull(),
  echeance: date('echeance'),
  faitAt: instant('fait_at'),
  entrepriseId: uuid('entreprise_id'),
  contactId: uuid('contact_id'),
  rendezVousId: uuid('rendez_vous_id'),
  tacheId: uuid('tache_id'),
  captureId: uuid('capture_id'),
});

export const profils = pgTable('profils', {
  id: uuid('id').primaryKey().defaultRandom(),
  nom: text('nom').notNull(),
  actif: boolean('actif').notNull().default(true),
  createdAt: instant('created_at').notNull().defaultNow(),
});

export const suivis = pgTable(
  'suivis',
  {
    cible: text('cible', { enum: ['entreprise', 'contact', 'affaire'] }).notNull(),
    cibleId: uuid('cible_id').notNull(),
    etapeRadar: text('etape_radar', { enum: ['a_enrichir', 'pret', 'contacte', 'repondu'] }),
    priorite: text('priorite', { enum: ['haute', 'moyenne', 'basse'] }),
    apporteurId: uuid('apporteur_id'),
    gestionnaireId: uuid('gestionnaire_id'),
  },
  (t) => [primaryKey({ columns: [t.cible, t.cibleId] })],
);

export const passages = pgTable('passages', {
  id: uuid('id').primaryKey().defaultRandom(),
  opportuniteId: uuid('opportunite_id').notNull(),
  etape: text('etape').notNull(),
  auteurId: uuid('auteur_id'),
  at: instant('at').notNull().defaultNow(),
});
