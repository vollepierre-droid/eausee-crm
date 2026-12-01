import type { Db } from '../db/index.js';
import { instantParis, minutesParis, plusJours } from '../planification/temps.js';
import { totaux } from './cycle.js';
import { annuaire, fichesAuRadar, suiviAffaire } from './fiches.js';
import { prioriteDe } from './suivis.js';
import { SOUS_ETAPES } from './radar.js';
import { venteComptee } from './attribution.js';
import { rendezVousEntre } from './journee.js';
import { charger, ligne, type Tables } from './lectures.js';
import { priorites, type Cible, type Priorite } from './priorites.js';
import { jourParis } from './regles.js';

export type Accueil = {
  indicateurs: {
    ouvertes: number;
    montant: number;
    pondere: number;
    rdvSept: number;
    prochainRdv: string | null;
    retards: number;
    // Null without a current profile.
    ventesComptees: { comptees: number; objectif: number | null } | null;
  };
  radar: {
    total: number;
    sousEtapes: { id: string; label: string; nombre: number }[];
    fiches: {
      type: 'entreprise' | 'contact' | 'affaire';
      id: string;
      nom: string;
      etape: string;
      priorite: 'haute' | 'moyenne' | 'basse' | null;
    }[];
  };
  frise: { id: string; label: string; nombre: number; montant: number }[];
  issues: { gagnees: number; perdues: number };
  priorites: Priorite[];
  prochains: { id: string; titre: string; debut: string; organisation: string | null }[];
};

// What an activity is about: its opportunity, else its company.
function cibleDe(t: Tables, x: Tables['taches'][number]): Cible | null {
  const affaire = t.affaires.find((a) => a.id === x.opportuniteId);
  if (affaire) {
    return {
      type: 'affaire',
      id: affaire.id,
      nom: affaire.titre,
      entrepriseId: affaire.entrepriseId,
      priorite: prioriteDe(t, 'affaire', affaire.id),
    };
  }
  const id = x.entrepriseId ?? t.contacts.find((c) => c.id === x.contactId)?.entrepriseId;
  const e = t.entreprises.find((y) => y.id === id);
  return e
    ? {
        type: 'entreprise',
        id: e.id,
        nom: e.nom,
        entrepriseId: e.id,
        priorite: prioriteDe(t, 'entreprise', e.id),
      }
    : null;
}

export async function accueil(
  db: Db,
  maintenant: Date,
  opts: { profil?: string | undefined; objectif?: number | null } = {},
): Promise<Accueil> {
  const t = await charger(db);
  const jour = jourParis(maintenant);
  const dans7 = instantParis(plusJours(jour, 7), minutesParis(maintenant));
  const aVenir = (
    await rendezVousEntre(db, maintenant, instantParis(plusJours(jour, 62), 0))
  ).filter((r) => r.debut >= maintenant);

  const radar = fichesAuRadar(t);
  const suivies = t.affaires.filter((a) => !a.horsPipeline);
  // What is waiting for a first meeting is at the Radar, not in the pipeline.
  const ouvertes = suivies.filter((a) => a.clos === null && !radar.affaires.has(a.id));
  const ouvertesEtapes = t.etapes.filter((e) => !e.clos);
  const connues = new Set(ouvertesEtapes.map((e) => e.id));
  const caseDe = (id: string, label: string, liste: typeof ouvertes) => ({
    id,
    label,
    nombre: liste.length,
    montant: liste.reduce((somme, a) => somme + (a.montant ?? 0), 0),
  });
  const autres = ouvertes.filter((a) => !connues.has(a.etape));
  const frise = [
    ...ouvertesEtapes.map((e) =>
      caseDe(
        e.id,
        e.label,
        ouvertes.filter((a) => a.etape === e.id),
      ),
    ),
    ...(autres.length ? [caseDe('autres', 'Autres', autres)] : []),
  ];

  const datees = t.taches.flatMap((x) => {
    const cible = !x.faitAt && x.echeance ? cibleDe(t, x) : null;
    return cible ? [{ cible, texte: x.titre, date: jourParis(x.echeance!) }] : [];
  });
  const occupees = new Set(
    t.taches
      .filter((x) => !x.faitAt)
      .flatMap((x) => [x.opportuniteId, ...(t.parFiche.get(x.id) ?? []).map((r) => r.cibleId)]),
  );
  const noms = new Map(t.entreprises.map((e) => [e.id, e.nom]));
  const lignes = t.entreprises.map((e) => ligne(t, e, maintenant));

  const total = totaux(
    t.affaires.filter((a) => !radar.affaires.has(a.id)),
    t.etapes,
  );
  const ann = annuaire(t);
  const comptees = opts.profil
    ? suivies.filter((o) => {
        if (o.clos !== 'gagne') return false;
        const v = suiviAffaire(t, o, ann);
        return venteComptee(
          {
            clos: o.clos,
            apporteur: v.apporteur?.id ?? null,
            gestionnaire: v.gestionnaire?.id ?? null,
          },
          opts.profil!,
        );
      }).length
    : null;

  return {
    indicateurs: {
      ouvertes: total.nombre,
      montant: total.montant,
      pondere: total.pondere,
      rdvSept: aVenir.filter((r) => r.debut < dans7).length,
      prochainRdv: aVenir[0]?.debut.toISOString() ?? null,
      retards: t.taches.filter((x) => !x.faitAt && x.echeance && jourParis(x.echeance) < jour)
        .length,
      ventesComptees: comptees === null ? null : { comptees, objectif: opts.objectif ?? null },
    },
    radar: {
      total: radar.fiches.length,
      fiches: radar.fiches.map((f) => ({
        type: f.type,
        id: f.id,
        nom:
          (f.type === 'affaire'
            ? t.affaires.find((x) => x.id === f.id)?.titre
            : f.type === 'contact'
              ? t.contacts.find((x) => x.id === f.id)?.nom
              : t.entreprises.find((x) => x.id === f.id)?.nom) ?? '',
        etape: f.etape,
        priorite: prioriteDe(t, f.type, f.id),
      })),
      sousEtapes: SOUS_ETAPES.map((e) => ({
        ...e,
        nombre: radar.fiches.filter((f) => f.etape === e.id).length,
      })),
    },
    frise,
    issues: {
      gagnees: suivies.filter((a) => a.clos === 'gagne').length,
      perdues: suivies.filter((a) => a.clos === 'perdu').length,
    },
    priorites: priorites({
      retards: datees.filter((x) => x.date < jour),
      duJour: datees.filter((x) => x.date === jour),
      sansActivite: suivies
        .filter((a) => a.clos === null && !occupees.has(a.id))
        .map((a) => ({
          cible: {
            type: 'affaire',
            id: a.id,
            nom: a.titre,
            entrepriseId: a.entrepriseId,
            priorite: prioriteDe(t, 'affaire', a.id),
          },
          montant: a.montant,
        })),
      refroidissent: lignes
        .filter((o) => o.refroidit)
        .map((o) => ({
          cible: {
            type: 'entreprise',
            id: o.id,
            nom: o.nom,
            entrepriseId: o.id,
            priorite: prioriteDe(t, 'entreprise', o.id),
          },
          jours: o.joursSansEchange!,
        })),
    }),
    prochains: aVenir.slice(0, 3).map((r) => {
      const lien = t.rdvEntreprises.find((l) => l.rendezVousId === r.id);
      return {
        id: r.id,
        titre: r.titre,
        debut: r.debut.toISOString(),
        organisation: (lien && noms.get(lien.entrepriseId)) ?? null,
      };
    }),
  };
}
