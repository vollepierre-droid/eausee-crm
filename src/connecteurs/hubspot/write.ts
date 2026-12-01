import { eq } from 'drizzle-orm';
import { domaineDe } from '../../crm/doublons.js';
import type { Db } from '../../db/index.js';
import * as s from '../../db/schema.js';
import type { HsObject, HubspotClient } from './client.js';
import {
  mapActivite,
  mapAffaire,
  mapContact,
  mapEntreprise,
  mapTache,
  nomDeRepli,
} from './mapping.js';
import { enregistrer, remplacerAdresses, SOURCE } from './sync.js';

export type ChampsFiche = {
  domaineRelation?: string | null;
  rythmeContactJours?: number | null;
  prochaineAction?: string | null;
};
export type ChampsContact = ChampsFiche & {
  fonction?: string | null;
  email?: string | null;
  telephone?: string | null;
};
export type CibleNote = { type: 'entreprise' | 'contact' | 'affaire'; id: string };
export type Operation =
  | { op: 'entreprise.modifier'; id: string; champs: ChampsFiche }
  | { op: 'contact.modifier'; id: string; champs: ChampsContact }
  | {
      op: 'contact.creer';
      entrepriseId: string;
      prenom: string;
      nom: string;
      champs: ChampsContact;
    }
  | { op: 'entreprise.creer'; nom: string; site?: string | undefined }
  | {
      op: 'affaire.creer';
      titre: string;
      entrepriseId: string;
      contactId?: string | undefined;
      etape: string;
      montant?: number | undefined;
      echeance?: string | undefined;
    }
  | { op: 'affaire.etape'; id: string; etape: string }
  | { op: 'note.creer'; cible: CibleNote; texte: string }
  | { op: 'tache.terminer'; id: string }
  | { op: 'tache.planifier'; id: string; echeance: string }
  | {
      op: 'tache.creer';
      titre: string;
      type: 'appel' | 'email' | 'tache';
      echeance: string;
      entrepriseId?: string | undefined;
      contactId?: string | undefined;
      opportuniteId?: string | undefined;
    };
export type Resultat = { simulation: true } | { simulation: false; id: string };
export type Contexte = {
  db: Db;
  client: HubspotClient;
  reel: boolean;
  baseLegale: string | null;
  proprietaire?: string | null;
  pipelineId: string;
};

export class ErreurDemande extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 | 409 = 400,
  ) {
    super(message);
  }
}

const NOMS: Record<keyof ChampsContact, string> = {
  domaineRelation: 'eausee_domaine',
  rythmeContactJours: 'eausee_rythme_contact',
  prochaineAction: 'eausee_prochaine_action',
  fonction: 'jobtitle',
  email: 'email',
  telephone: 'phone',
};

function proprietes(champs: ChampsContact): Record<string, string> {
  const rythme = champs.rythmeContactJours;
  if (rythme != null && !(Number.isInteger(rythme) && rythme > 0)) {
    throw new ErreurDemande('Le rythme de contact est un nombre de jours positif.');
  }
  return Object.fromEntries(
    Object.entries(champs)
      .filter(([, v]) => v !== undefined)
      .map(([cle, v]) => [NOMS[cle as keyof ChampsContact], v === null ? '' : String(v)]),
  );
}

// HubSpot answers with more or fewer properties than sent: only the sent ones are applied.
const reponse = (o: HsObject, envoyees: Record<string, string>): HsObject => ({
  id: o.id,
  properties: Object.fromEntries(
    Object.keys(envoyees).map((k) => [k, o.properties[k] ?? envoyees[k]]),
  ),
});

type TableCible =
  typeof s.entreprises | typeof s.contacts | typeof s.opportunites | typeof s.taches;
const CIBLES = {
  entreprise: { table: s.entreprises, hs: 'companies', colonne: 'entrepriseId' },
  contact: { table: s.contacts, hs: 'contacts', colonne: 'contactId' },
  affaire: { table: s.opportunites, hs: 'deals', colonne: 'opportuniteId' },
} as const;

async function connue(db: Db, table: TableCible, id: string) {
  const [ligne] = await db
    .select({ id: table.id, source: table.source, sourceId: table.sourceId })
    .from(table)
    .where(eq(table.id, id));
  if (!ligne) throw new ErreurDemande('Fiche inconnue.', 404);
  if (ligne.source !== SOURCE || !ligne.sourceId) {
    throw new ErreurDemande('Cette fiche ne vient pas de HubSpot.');
  }
  return { id: ligne.id, sourceId: ligne.sourceId };
}

const echapper = (t: string) =>
  t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\r?\n/g, '<br>');

const TYPES_HUBSPOT = { appel: 'CALL', email: 'EMAIL', tache: 'TODO' } as const;

function date(texte: string): string {
  const d = new Date(texte);
  if (Number.isNaN(d.getTime())) throw new ErreurDemande('Date invalide.');
  return d.toISOString();
}

export async function executer(ctx: Contexte, operation: Operation): Promise<Resultat> {
  const { db, client } = ctx;
  const associer = (de: string, id: string, vers: string, cible: string) =>
    client.request('PUT', `/crm/v4/objects/${de}/${id}/associations/default/${vers}/${cible}`);

  switch (operation.op) {
    case 'entreprise.modifier':
    case 'contact.modifier': {
      const societe = operation.op === 'entreprise.modifier';
      const fiche = await connue(db, societe ? s.entreprises : s.contacts, operation.id);
      const envoi = proprietes(operation.champs);
      if (!Object.keys(envoi).length) throw new ErreurDemande('Rien à modifier.');
      if (!ctx.reel) return { simulation: true };
      const o = await client.request<HsObject>(
        'PATCH',
        `/crm/v3/objects/${societe ? 'companies' : 'contacts'}/${fiche.sourceId}`,
        { properties: envoi },
      );
      await db.transaction(async (tx) => {
        if (societe) {
          await enregistrer(tx, s.entreprises, mapEntreprise(reponse(o, envoi)));
        } else {
          // Other addresses are unknown here: the next sync brings the list.
          const valeurs = mapContact(reponse(o, envoi));
          delete valeurs.adresses;
          await enregistrer(tx, s.contacts, valeurs);
        }
      });
      return { simulation: false, id: fiche.id };
    }

    case 'contact.creer': {
      const entreprise = await connue(db, s.entreprises, operation.entrepriseId);
      const prenom = operation.prenom.trim();
      const nom = operation.nom.trim();
      if (!prenom && !nom) throw new ErreurDemande('Indiquez un prénom ou un nom.');
      if (!ctx.baseLegale) {
        throw new ErreurDemande('Aucune base légale réglée (HUBSPOT_BASE_LEGALE).');
      }
      const saisis = Object.fromEntries(
        Object.entries(proprietes(operation.champs)).filter(([, v]) => v !== ''),
      );
      const envoi = {
        ...(prenom ? { firstname: prenom } : {}),
        ...(nom ? { lastname: nom } : {}),
        ...saisis,
        hs_legal_basis: ctx.baseLegale,
      };
      if (!ctx.reel) return { simulation: true };
      const o = await client.request<HsObject>('POST', '/crm/v3/objects/contacts', {
        properties: envoi,
      });
      const cree = reponse(o, envoi);
      const { adresses = [], ...valeurs } = mapContact(cree);
      const enregistre = (entrepriseId: string | null) =>
        db.transaction(async (tx) => {
          const r = await enregistrer(
            tx,
            s.contacts,
            { ...valeurs, ...(entrepriseId ? { entrepriseId } : {}) },
            { nom: nomDeRepli('contact', cree) },
          );
          await remplacerAdresses(tx, r.id, adresses, valeurs.email);
          if (entrepriseId) {
            await tx
              .insert(s.contactEntreprises)
              .values({ contactId: r.id, entrepriseId, principal: true, source: SOURCE })
              .onConflictDoNothing();
          }
          return r.id;
        });
      try {
        await associer('contacts', o.id, 'companies', entreprise.sourceId);
      } catch (error) {
        // The contact exists in HubSpot: keep it, and say what is missing.
        await enregistre(null);
        const cause = error instanceof Error ? error.message : String(error);
        throw new Error(`Contact créé mais non rattaché à l’entreprise. ${cause}`, {
          cause: error,
        });
      }
      return { simulation: false, id: await enregistre(entreprise.id) };
    }

    case 'entreprise.creer': {
      const nom = operation.nom.trim();
      if (!nom) throw new ErreurDemande('Indiquez le nom de l’entreprise.');
      const domaine = domaineDe(operation.site ?? '');
      const envoi = { name: nom, ...(domaine ? { domain: domaine } : {}) };
      if (!ctx.reel) return { simulation: true };
      const o = await client.request<HsObject>('POST', '/crm/v3/objects/companies', {
        properties: envoi,
      });
      const r = await db.transaction((tx) =>
        enregistrer(tx, s.entreprises, mapEntreprise(reponse(o, envoi))),
      );
      return { simulation: false, id: r.id };
    }

    case 'affaire.creer': {
      const titre = operation.titre.trim();
      if (!titre) throw new ErreurDemande('Indiquez le titre de l’opportunité.');
      const { montant, echeance } = operation;
      if (montant !== undefined && !(Number.isInteger(montant) && montant >= 0)) {
        throw new ErreurDemande('Le montant est un nombre entier positif.');
      }
      const toutes = await db.select().from(s.etapes);
      const etape = toutes.find((e) => e.id === operation.etape && !e.clos);
      if (!etape) throw new ErreurDemande('Étape inconnue.');
      const entreprise = await connue(db, s.entreprises, operation.entrepriseId);
      const contact = operation.contactId
        ? await connue(db, s.contacts, operation.contactId)
        : null;
      const envoi = {
        dealname: titre,
        dealstage: etape.id,
        pipeline: ctx.pipelineId,
        ...(montant !== undefined ? { amount: String(montant) } : {}),
        ...(echeance ? { closedate: echeance } : {}),
        ...(ctx.proprietaire ? { hubspot_owner_id: ctx.proprietaire } : {}),
      };
      if (!ctx.reel) return { simulation: true };
      const o = await client.request<HsObject>('POST', '/crm/v3/objects/deals', {
        properties: envoi,
      });
      const cree = mapAffaire(reponse(o, envoi), toutes);
      // Only the links HubSpot accepted are kept: the next sync reads the same.
      const enregistre = (liee: boolean, contactId: string | null) =>
        db.transaction(async (tx) => {
          const r = await enregistrer(tx, s.opportunites, {
            ...cree,
            ...(liee ? { entrepriseId: entreprise.id } : {}),
            ...(contactId ? { contactId } : {}),
          });
          const commun = { opportuniteId: r.id, principal: true, source: SOURCE };
          if (liee) {
            await tx
              .insert(s.affaireEntreprises)
              .values({ ...commun, entrepriseId: entreprise.id })
              .onConflictDoNothing();
          }
          if (contactId) {
            await tx
              .insert(s.affaireContacts)
              .values({ ...commun, contactId })
              .onConflictDoNothing();
          }
          return r.id;
        });
      let liee = false;
      try {
        await associer('deals', o.id, 'companies', entreprise.sourceId);
        liee = true;
        if (contact) await associer('deals', o.id, 'contacts', contact.sourceId);
      } catch (error) {
        await enregistre(liee, null);
        const cause = error instanceof Error ? error.message : String(error);
        const manque = liee ? 'au contact' : 'à l’entreprise';
        throw new Error(`Opportunité créée mais non rattachée ${manque}. ${cause}`, {
          cause: error,
        });
      }
      return { simulation: false, id: await enregistre(true, contact?.id ?? null) };
    }

    case 'affaire.etape': {
      const affaire = await connue(db, s.opportunites, operation.id);
      const [locale] = await db
        .select({ horsPipeline: s.opportunites.horsPipeline })
        .from(s.opportunites)
        .where(eq(s.opportunites.id, affaire.id));
      if (locale?.horsPipeline) {
        throw new ErreurDemande('Cette opportunité n’est plus dans le pipeline HubSpot.');
      }
      const toutes = await db.select().from(s.etapes);
      const etape = toutes.find((e) => e.id === operation.etape);
      if (!etape) throw new ErreurDemande('Étape inconnue.');
      if (!ctx.reel) return { simulation: true };
      const envoi = { dealstage: etape.id };
      const o = await client.request<HsObject>(
        'PATCH',
        `/crm/v3/objects/deals/${affaire.sourceId}`,
        { properties: envoi },
      );
      const clos = !etape.clos ? null : etape.gagne ? ('gagne' as const) : ('perdu' as const);
      await db.transaction((tx) =>
        enregistrer(tx, s.opportunites, { ...mapAffaire(reponse(o, envoi), toutes), clos }),
      );
      return { simulation: false, id: affaire.id };
    }

    case 'note.creer': {
      const texte = operation.texte.trim();
      if (!texte) throw new ErreurDemande('La note est vide.');
      const regle = CIBLES[operation.cible.type];
      const cible = await connue(db, regle.table, operation.cible.id);
      if (!ctx.reel) return { simulation: true };
      const envoi = { hs_note_body: echapper(texte), hs_timestamp: new Date().toISOString() };
      const o = await client.request<HsObject>('POST', '/crm/v3/objects/notes', {
        properties: envoi,
      });
      try {
        await associer('notes', o.id, regle.hs, cible.sourceId);
      } catch (error) {
        const cause = error instanceof Error ? error.message : String(error);
        throw new Error(`Note créée mais non rattachée à la fiche. ${cause}`, { cause: error });
      }
      const r = await db.transaction((tx) =>
        enregistrer(tx, s.activites, {
          ...mapActivite('notes', reponse(o, envoi)),
          [regle.colonne]: cible.id,
        }),
      );
      return { simulation: false, id: r.id };
    }

    case 'tache.terminer':
    case 'tache.planifier': {
      const tache = await connue(db, s.taches, operation.id);
      const terminer = operation.op === 'tache.terminer';
      const envoi: Record<string, string> = terminer
        ? { hs_task_status: 'COMPLETED' }
        : { hs_timestamp: date(operation.echeance) };
      if (!ctx.reel) return { simulation: true };
      const o = await client.request<HsObject>('PATCH', `/crm/v3/objects/tasks/${tache.sourceId}`, {
        properties: envoi,
      });
      const faite = o.properties.hs_task_completion_date;
      await db.transaction((tx) =>
        enregistrer(tx, s.taches, {
          sourceId: tache.sourceId,
          ...(terminer
            ? { faitAt: faite ? new Date(faite) : new Date() }
            : { echeance: new Date(envoi.hs_timestamp!) }),
        }),
      );
      return { simulation: false, id: tache.id };
    }

    case 'tache.creer': {
      const titre = operation.titre.trim();
      if (!titre) throw new ErreurDemande('Le sujet est vide.');
      const echeance = date(operation.echeance);
      const entreprise = operation.entrepriseId
        ? await connue(db, s.entreprises, operation.entrepriseId)
        : null;
      const contact = operation.contactId
        ? await connue(db, s.contacts, operation.contactId)
        : null;
      const affaire = operation.opportuniteId
        ? await connue(db, s.opportunites, operation.opportuniteId)
        : null;
      if (!ctx.reel) return { simulation: true };
      const envoi = {
        hs_task_subject: titre,
        hs_task_type: TYPES_HUBSPOT[operation.type],
        hs_timestamp: echeance,
        hs_task_status: 'NOT_STARTED',
        // Without an owner, the task is missing from the HubSpot task list of its author.
        ...(ctx.proprietaire ? { hubspot_owner_id: ctx.proprietaire } : {}),
      };
      const o = await client.request<HsObject>('POST', '/crm/v3/objects/tasks', {
        properties: envoi,
      });
      const r = await db.transaction((tx) =>
        enregistrer(tx, s.taches, {
          ...mapTache(reponse(o, envoi)),
          entrepriseId: entreprise?.id ?? null,
          contactId: contact?.id ?? null,
          opportuniteId: affaire?.id ?? null,
        }),
      );
      try {
        if (entreprise) await associer('tasks', o.id, 'companies', entreprise.sourceId);
        if (contact) await associer('tasks', o.id, 'contacts', contact.sourceId);
        if (affaire) await associer('tasks', o.id, 'deals', affaire.sourceId);
      } catch (error) {
        const cause = error instanceof Error ? error.message : String(error);
        throw new Error(`Tâche créée mais non rattachée. ${cause}`, { cause: error });
      }
      return { simulation: false, id: r.id };
    }
  }
}
