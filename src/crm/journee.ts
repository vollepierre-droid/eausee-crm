import { and, eq, gt, lt, notInArray } from 'drizzle-orm';
import type { Db } from '../db/index.js';
import * as s from '../db/schema.js';
import { bornesDuJour, modeEcran, type Mode } from '../planification/mode.js';
import { planifier, type Element } from '../planification/placement.js';
import type { Reglage } from '../planification/reglage.js';
import { instantParis, minutesParis, plusJours } from '../planification/temps.js';
import { listeOrganisations } from './lectures.js';
import { jourParis } from './regles.js';
import { chargerTaches, dernierEchange, vueTache, type Contexte, type TacheVue } from './taches.js';

export type ElementJour = {
  genre: 'rdv' | 'bloc' | 'plage';
  id: string | null;
  titre: string;
  debut: string;
  fin: string;
  domaine: string | null;
};
export type Journee = {
  jour: string;
  maintenant: string;
  mode: Mode;
  reperes: { rdv: number; taches: number; retard: number };
  prochain: { titre: string; debut: string } | null;
  elements: ElementJour[];
  courant: {
    genre: 'rdv' | 'bloc' | 'plage';
    id: string | null;
    titre: string;
    fin: string;
    tache: TacheVue | null;
    personnes: string[];
    organisation: { id: string; nom: string } | null;
    contexte: Contexte;
  } | null;
  suivants: ElementJour[];
  relances: TacheVue[];
  nonPlaces: TacheVue[];
  faites: TacheVue[];
  aVenir: { jour: string; titres: string[] }[];
  refroidissent: { id: string; nom: string; jours: number; rythme: number }[];
  // Open opportunities with no open activity behind them.
  sansActivite: { id: string; titre: string; organisation: string | null }[];
  // Meetings of the day over, tied to a record, whose report is not written.
  aCompteRendu: { id: string; titre: string }[];
};

export async function rendezVousEntre(db: Db, debut: Date, fin: Date) {
  const r = await db
    .select()
    .from(s.rendezVous)
    .where(
      and(
        eq(s.rendezVous.statut, 'a_venir'),
        eq(s.rendezVous.refuse, false),
        lt(s.rendezVous.debut, fin),
        gt(s.rendezVous.fin, debut),
      ),
    );
  return r
    .filter((x) => x.debut && x.fin)
    .map((x) => ({ ...x, debut: x.debut!, fin: x.fin! }))
    .sort((a, b) => a.debut.getTime() - b.debut.getTime());
}

const NOMS_MODE: Partial<Record<Mode, string>> = {
  avant: 'Avant la journée',
  fond: 'Travail de fond',
  libre: 'Créneau libre',
  pause: 'Pause',
  bilan: 'Bilan du soir',
  fin: 'Rendez-vous terminé',
};

export async function journee(db: Db, e: { maintenant: Date; reglage: Reglage }): Promise<Journee> {
  const { maintenant, reglage } = e;
  const jour = jourParis(maintenant);
  const m = minutesParis(maintenant);
  const iso = (minutes: number) => instantParis(jour, minutes).toISOString();
  const base = await chargerTaches(db);
  const rdv = (
    await rendezVousEntre(db, instantParis(jour, 0), instantParis(plusJours(jour, 1), 0))
  ).flatMap((r) => bornesDuJour([r], jour).map((p) => ({ id: r.id, titre: r.titre, ...p })));

  const echues = base.taches.filter(
    (t) => !t.faitAt && t.echeance && jourParis(t.echeance) <= jour,
  );
  const elements: Element[] = echues.map((t) => ({
    id: t.id,
    titre: t.titre,
    type: t.canal,
    priorite: t.priorite,
    echeanceJour: jourParis(t.echeance!),
    dureeMinutes: t.dureeMinutes,
  }));

  // The plan is recomputed on each reading; a block already running keeps its place.
  const ouvertes = new Set(echues.map((t) => t.id));
  const enregistres = await db.select().from(s.blocsPlan).where(eq(s.blocsPlan.jour, jour));
  const figes = enregistres
    .filter((b) => ouvertes.has(b.tacheId) && b.debut <= m && b.fin > m)
    .map((b) => ({ tacheId: b.tacheId, debut: b.debut, fin: b.fin }));
  const plan = planifier({ jour, depuis: m, rdv, elements, reglage, figes });
  await db.transaction(async (tx) => {
    const gardes = plan.blocs.map((b) => b.tacheId);
    await tx
      .delete(s.blocsPlan)
      .where(
        and(
          eq(s.blocsPlan.jour, jour),
          ...(gardes.length ? [notInArray(s.blocsPlan.tacheId, gardes)] : []),
        ),
      );
    for (const b of plan.blocs) {
      await tx
        .insert(s.blocsPlan)
        .values({ ...b, jour })
        .onConflictDoUpdate({
          target: [s.blocsPlan.tacheId, s.blocsPlan.jour],
          set: { debut: b.debut, fin: b.fin },
        });
    }
  });

  const vue = (id: string) =>
    vueTache(
      base,
      base.taches.find((t) => t.id === id)!,
      maintenant,
    );
  const plage = (titre: string, p: { debut: number; fin: number }): ElementJour => ({
    genre: 'plage',
    id: null,
    titre,
    debut: iso(p.debut),
    fin: iso(p.fin),
    domaine: null,
  });
  const frise: ElementJour[] = [
    ...reglage.protegees.map((p) => plage('Travail de fond', p)),
    plage('Pause', reglage.pause),
    plage('Bilan', reglage.bilan),
    ...rdv.map((r) => ({
      genre: 'rdv' as const,
      id: r.id,
      titre: r.titre,
      debut: iso(r.debut),
      fin: iso(r.fin),
      domaine: null,
    })),
    ...plan.blocs.map((b) => {
      const t = vue(b.tacheId);
      return {
        genre: 'bloc' as const,
        id: b.tacheId,
        titre: t.titre,
        debut: iso(b.debut),
        fin: iso(b.fin),
        domaine: t.domaine,
      };
    }),
  ].sort((a, b) => a.debut.localeCompare(b.debut));

  const { mode, courant } = modeEcran({ maintenant: m, rdv, blocs: plan.blocs, reglage });
  let detail: Journee['courant'] = null;
  if (courant) {
    const commun = {
      ...courant,
      fin: iso(courant.fin),
      tache: null,
      personnes: [] as string[],
      organisation: null as { id: string; nom: string } | null,
      contexte: null as Contexte,
    };
    if (courant.genre === 'bloc') {
      const tache = vue(courant.id!);
      detail = {
        ...commun,
        titre: tache.titre,
        tache,
        organisation: tache.organisation,
        contexte: tache.contexte,
      };
    } else if (courant.genre === 'rdv') {
      const id = courant.id!;
      const contacts = (
        await db.select().from(s.rdvContacts).where(eq(s.rdvContacts.rendezVousId, id))
      ).map((l) => l.contactId);
      const entreprises = (
        await db.select().from(s.rdvEntreprises).where(eq(s.rdvEntreprises.rendezVousId, id))
      ).map((l) => l.entrepriseId);
      const autres = contacts.map((c) => base.contacts.get(c)?.entrepriseId ?? null);
      const premiere = [...entreprises, ...autres].find((x): x is string => !!x);
      const societe = premiere ? base.entreprises.get(premiere) : undefined;
      detail = {
        ...commun,
        titre: rdv.find((r) => r.id === id)!.titre,
        organisation: societe ? { id: societe.id, nom: societe.nom } : null,
        personnes: contacts.map((c) => base.contacts.get(c)?.nom ?? '').filter(Boolean),
        contexte: dernierEchange(
          base,
          { entreprises: [...entreprises, ...autres], contacts },
          maintenant,
        ),
      };
    } else {
      detail = { ...commun, titre: NOMS_MODE[mode] ?? '' };
    }
  }

  const aVenir: Journee['aVenir'] = [];
  const prochains = await rendezVousEntre(
    db,
    instantParis(plusJours(jour, 1), 0),
    instantParis(plusJours(jour, 8), 0),
  );
  for (let i = 1; i <= 7; i++) {
    const j = plusJours(jour, i);
    const titres = [
      ...prochains.filter((r) => jourParis(r.debut) === j).map((r) => r.titre),
      ...base.taches
        .filter((t) => !t.faitAt && t.echeance && jourParis(t.echeance) === j)
        .map((t) => t.titre),
    ];
    if (titres.length) aVenir.push({ jour: j, titres });
  }

  const [affaires, liensTaches, liensRdv] = await Promise.all([
    db.select().from(s.opportunites),
    db.select().from(s.rattachements).where(eq(s.rattachements.cible, 'affaire')),
    Promise.all([
      db.select().from(s.rdvContacts),
      db.select().from(s.rdvEntreprises),
      db.select().from(s.rdvAffaires),
    ]),
  ]);
  const suivies = new Set([
    ...base.taches.filter((t) => !t.faitAt).map((t) => t.opportuniteId),
    ...liensTaches
      .filter(
        (l) => l.objet === 'tache' && base.taches.some((t) => t.id === l.ficheId && !t.faitAt),
      )
      .map((l) => l.cibleId),
  ]);
  const lies = new Set(liensRdv.flat().map((l) => l.rendezVousId));
  const termines = (
    await rendezVousEntre(db, instantParis(jour, 0), instantParis(plusJours(jour, 1), 0))
  ).filter((r) => r.fin <= maintenant && r.compteRendu === null && lies.has(r.id));

  const suivant = rdv.find((r) => r.debut > m);
  const ordre = [...plan.blocs.map((b) => b.tacheId), ...plan.nonPlaces.map((x) => x.id)];
  return {
    jour,
    maintenant: maintenant.toISOString(),
    mode,
    reperes: {
      rdv: rdv.length,
      taches: echues.length,
      retard: elements.filter((x) => x.echeanceJour! < jour).length,
    },
    prochain: suivant ? { titre: suivant.titre, debut: iso(suivant.debut) } : null,
    elements: frise,
    courant: detail,
    suivants: frise.filter((x) => x.debut > maintenant.toISOString()).slice(0, 4),
    relances: ordre.map(vue),
    nonPlaces: plan.nonPlaces.map((x) => vue(x.id)),
    faites: base.taches
      .filter((t) => t.faitAt && jourParis(t.faitAt) === jour)
      .map((t) => vueTache(base, t, maintenant)),
    aVenir,
    refroidissent: (await listeOrganisations(db, { refroidit: true }, maintenant)).map((o) => ({
      id: o.id,
      nom: o.nom,
      jours: o.joursSansEchange!,
      rythme: o.rythmeJours!,
    })),
    sansActivite: affaires
      .filter((a) => a.clos === null && !a.horsPipeline && !suivies.has(a.id))
      .map((a) => ({
        id: a.id,
        titre: a.titre,
        organisation: (a.entrepriseId && base.entreprises.get(a.entrepriseId)?.nom) || null,
      })),
    aCompteRendu: termines.map((r) => ({ id: r.id, titre: r.titre })),
  };
}
