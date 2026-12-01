import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { loadConfig } from './config.js';
import { createDb, type Db } from './db/index.js';
import { migrate } from './db/migrate.js';
import * as s from './db/schema.js';
import { instantParis, plusJours, prochainOuvre } from './planification/temps.js';

// Everything below is invented: it only serves to look at the application without real accounts.
// id, label, probability in percent, closing outcome
const ETAPES = [
  ['contact', 'Prise de contact', 10, null],
  ['qualif', 'Qualification', 25, null],
  ['visite', 'Visite de site', 40, null],
  ['prop', 'Proposition', 60, null],
  ['nego', 'Négociation', 80, null],
  ['signe', 'Signé', 100, 'gagne'],
  ['perdu', 'Abandonné', 0, 'perdu'],
] as const;

// name, sector, domain, contact rhythm, days since last exchange, person
const ORGANISATIONS = [
  ['Camping des Tests', 'Hôtellerie de plein air', 'Commercial', 45, 77, 'Camille Exemple'],
  ['Cave Pilote Fictive', 'Viticulture', 'Commercial', 30, 6, 'Lou Maquette'],
  ['Lavage Modèle', 'Lavage et logistique', 'Commercial', 45, 20, 'Charlie Gabarit'],
  ['Domaine des Exemples', 'Viticulture', 'Commercial', 45, 27, 'Dominique Fictif'],
  ['Conserverie Modèle', 'Agroalimentaire', 'Commercial', 30, 10, 'Alex Brouillon'],
  ['Banque Démo', 'Banque', 'Financement', 30, 18, 'Morgan Test'],
  ['Fonds Public Exemple', 'Financeur public', 'Financement', 30, 62, 'Andrea Gabarit'],
  ['Labo Fictif', 'Laboratoire partenaire', 'R&D', 30, 28, 'Alix Modèle'],
  ['DDT fictive 00', 'Administration', 'Administratif', 60, 14, 'Service Exemple'],
  ['Média Exemple', 'Presse locale', 'Communication', 90, 25, 'Eden Brouillon'],
  // No task for these two: one cools down, the other has an idle deal.
  ['Atelier Partenaire Démo', 'Équipementier', 'R&D', 45, 74, 'Yaël Modèle'],
  ['Commune Essai', 'Collectivité', 'Commercial', 90, 40, 'Sacha Prototype'],
] as const;

export async function chargerDemo(db: Db, jour: string): Promise<void> {
  const deja = await db.select().from(s.etatsSources);
  if (deja.some((e) => e.dernierSucces)) {
    throw new Error('Base déjà synchronisée : la démonstration n’y sera pas chargée.');
  }
  for (const table of [s.entreprises, s.contacts, s.taches, s.rendezVous]) {
    if ((await db.select().from(table).limit(1)).length) {
      throw new Error('La démonstration demande une base vide.');
    }
  }
  const a = (decalage: number, heure: number, minutes = 0) =>
    instantParis(plusJours(jour, decalage), heure * 60 + minutes);
  const fiche = () => ({ id: randomUUID(), source: 'hubspot', sourceId: randomUUID() });

  await db.transaction(async (tx) => {
    await tx.delete(s.etapes);
    await tx.insert(s.etapes).values(
      ETAPES.map(([id, label, probabilite, issue], ordre) => ({
        id,
        label,
        ordre,
        probabilite,
        clos: issue !== null,
        gagne: issue === 'gagne',
      })),
    );
    const ids = new Map<string, { e: string; c: string }>();
    for (const [i, [nom, secteur, domaine, rythme, depuis, personne]] of ORGANISATIONS.entries()) {
      const e = fiche();
      const c = fiche();
      ids.set(nom, { e: e.id, c: c.id });
      await tx.insert(s.entreprises).values({
        ...e,
        nom,
        secteur,
        ville: 'Ville-Démo',
        domaineRelation: domaine,
        rythmeContactJours: rythme,
        contexte: 'Organisation fictive de démonstration.',
      });
      await tx.insert(s.contacts).values({
        ...c,
        entrepriseId: e.id,
        nom: personne,
        email: `contact${i}@example.com`,
        telephone: `06 39 98 02 ${10 + i}`,
        baseLegale: 'Base de démonstration',
      });
      await tx.insert(s.activites).values({
        ...fiche(),
        type: 'note',
        entrepriseId: e.id,
        at: a(-depuis, 10),
        resume: `Dernier échange avec ${personne} : point à reprendre.`,
      });
    }
    const de = (nom: string) => ids.get(nom)!;

    // name, title, stage, outcome
    const affaires = [
      ['Camping des Tests', 'Seconde unité', 'contact', null],
      ['Domaine des Exemples', 'Station pour le lavage de chai', 'visite', null],
      ['Domaine des Exemples', 'Extension du chai', 'prop', null],
      ['Conserverie Modèle', 'Eaux de process', 'contact', null],
      ['Lavage Modèle', 'Extension', 'nego', null],
      ['Lavage Modèle', 'Contrat annuel', 'prop', 'perdu'],
      ['Cave Pilote Fictive', 'Station pilote', 'signe', 'gagne'],
    ] as const;
    for (const [nom, titre, etape, clos] of affaires) {
      await tx
        .insert(s.opportunites)
        .values({ ...fiche(), entrepriseId: de(nom).e, titre, etape, clos, montant: 1000 });
    }

    // A second person at a company, and a person without one yet.
    const [second] = await tx
      .insert(s.contacts)
      .values({
        ...fiche(),
        entrepriseId: de('Domaine des Exemples').e,
        nom: 'Sam Brouillon',
        email: 'contact-sam@example.com',
        telephone: '06 39 98 02 40',
        baseLegale: 'Base de démonstration',
      })
      .returning({ id: s.contacts.id });
    await tx.insert(s.contactEntreprises).values([
      {
        contactId: de('Domaine des Exemples').c,
        entrepriseId: de('Domaine des Exemples').e,
        principal: true,
      },
      { contactId: second!.id, entrepriseId: de('Domaine des Exemples').e },
    ]);
    await tx.insert(s.contacts).values({
      ...fiche(),
      nom: 'Robin Isolé',
      email: 'contact-robin@example.com',
      telephone: '06 39 98 02 41',
      baseLegale: 'Base de démonstration',
    });

    await tx.insert(s.opportunites).values({
      ...fiche(),
      entrepriseId: de('Commune Essai').e,
      contactId: de('Commune Essai').c,
      titre: 'Étude préalable',
      etape: 'contact',
      montant: 1000,
      derniereActivite: a(-40, 10),
    });

    // Who brought and who manages: two fictitious profiles, one sale brought only, one managed
    // only, a sub-stage of the Radar for each waiting record and a few priorities.
    const [un, deux] = await tx
      .insert(s.profils)
      .values([{ nom: 'Profil Démo Un' }, { nom: 'Profil Démo Deux' }])
      .returning({ id: s.profils.id });
    const opp = async (titre: string) =>
      (await tx.select().from(s.opportunites)).find((o) => o.titre === titre)!.id;
    const [gagnee] = await tx
      .insert(s.opportunites)
      .values({
        ...fiche(),
        entrepriseId: de('Labo Fictif').e,
        titre: 'Analyse des sols',
        etape: 'signe',
        clos: 'gagne',
        montant: 1000,
      })
      .returning({ id: s.opportunites.id });
    const suivi = (
      cible: 'entreprise' | 'contact' | 'affaire',
      cibleId: string,
      v: Partial<typeof s.suivis.$inferInsert>,
    ) => tx.insert(s.suivis).values({ cible, cibleId, ...v });
    await suivi('affaire', await opp('Station pilote'), { apporteurId: un!.id });
    await suivi('affaire', gagnee!.id, { gestionnaireId: un!.id });
    await suivi('affaire', await opp('Extension'), {
      apporteurId: deux!.id,
      gestionnaireId: un!.id,
      priorite: 'haute',
    });
    await suivi('affaire', await opp('Seconde unité'), {
      etapeRadar: 'repondu',
      priorite: 'moyenne',
    });
    await suivi('affaire', await opp('Eaux de process'), { etapeRadar: 'contacte' });
    await suivi('affaire', await opp('Étude préalable'), { etapeRadar: 'pret', priorite: 'basse' });
    await suivi('entreprise', de('Fonds Public Exemple').e, { etapeRadar: 'pret' });
    await tx.insert(s.passages).values([
      { opportuniteId: await opp('Extension'), etape: 'nego', auteurId: un!.id },
      { opportuniteId: await opp('Station pilote'), etape: 'signe', auteurId: un!.id },
    ]);

    // organisation, title, channel, day offset, priority
    const taches = [
      ['Camping des Tests', 'Rappeler après la saison', 'appel', -3, 'haute'],
      ['DDT fictive 00', 'Relancer sur la déclaration', 'email', -10, 'moyenne'],
      ['Banque Démo', 'Fournir deux pièces', 'email', 0, 'haute'],
      ['Fonds Public Exemple', 'Demander le calendrier', 'email', 0, 'moyenne'],
      ['Domaine des Exemples', 'Préparer la visite de site', 'tache', 0, null],
      ['Média Exemple', 'Proposer un reportage', 'appel', 0, 'basse'],
      ['Conserverie Modèle', 'Envoyer la proposition', 'email', 1, 'haute'],
      ['Labo Fictif', 'Valider le protocole', 'tache', 2, null],
      ['Lavage Modèle', 'Point de décision', 'appel', 4, null],
    ] as const;
    for (const [nom, titre, canal, decalage, priorite] of taches) {
      await tx.insert(s.taches).values({
        ...fiche(),
        entrepriseId: de(nom).e,
        contactId: de(nom).c,
        titre,
        canal,
        type: canal,
        priorite,
        echeance: a(decalage, 9, 30),
      });
    }

    const labo = de('Labo Fictif');
    await tx.insert(s.captures).values([
      {
        type: 'compte_rendu',
        texte:
          'Protocole relu avec Alix. Nouveau point en mars. Envoyer le protocole corrigé, ils transmettent le calendrier.',
        entrepriseId: labo.e,
        contactId: labo.c,
        demande: 'prete',
        proposition: {
          resume: 'Le protocole a été relu ; un nouveau point est prévu au printemps.',
          participants: ['Alix Modèle'],
          pointsCles: ['Protocole d’analyses relu'],
          decisions: ['Nouveau point technique en mars'],
          engagements: [
            { sens: 'nous', texte: 'Envoyer le protocole corrigé', echeance: plusJours(jour, 4) },
            { sens: 'eux', texte: 'Transmettre le calendrier du laboratoire', echeance: null },
          ],
          suite: { titre: 'Fixer le point de mars', type: 'email', jour: plusJours(jour, 90) },
        },
      },
      { type: 'idee', texte: 'Proposer un reportage sur la station pilote.' },
    ]);
    await tx.insert(s.engagements).values([
      {
        sens: 'nous',
        texte: 'Envoyer la fiche technique',
        echeance: plusJours(jour, 3),
        entrepriseId: de('Domaine des Exemples').e,
      },
      {
        sens: 'eux',
        texte: 'Transmettre le relevé de consommation',
        echeance: plusJours(jour, 10),
        entrepriseId: de('Domaine des Exemples').e,
      },
    ]);

    const demain = prochainOuvre(jour);
    // organisation, title, day, start, end
    const rdv = [
      ['Labo Fictif', 'Point technique', jour, 630, 690],
      ['Domaine des Exemples', 'Visio', jour, 840, 900],
      ['Banque Démo', 'Rendez-vous de suivi', jour, 960, 1005],
      ['Lavage Modèle', 'Visite sur site', demain, 660, 750],
      ['Cave Pilote Fictive', 'Point pilote', prochainOuvre(demain), 600, 660],
    ] as const;
    for (const [nom, titre, quand, debut, fin] of rdv) {
      const eventId = randomUUID();
      const [r] = await tx
        .insert(s.rendezVous)
        .values({
          source: 'google',
          sourceId: eventId,
          eventId,
          titre: `${titre} · ${nom}`,
          debut: instantParis(quand, debut),
          fin: instantParis(quand, fin),
        })
        .returning({ id: s.rendezVous.id });
      await tx.insert(s.rdvContacts).values({ rendezVousId: r!.id, contactId: de(nom).c });
      await tx.insert(s.rdvEntreprises).values({ rendezVousId: r!.id, entrepriseId: de(nom).e });
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const base = createDb(loadConfig(process.env).databaseUrl);
  try {
    await migrate(base.pool);
    const jour = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date());
    await chargerDemo(base.db, jour);
    console.log('Données de démonstration chargées.');
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  } finally {
    await base.close();
  }
}
