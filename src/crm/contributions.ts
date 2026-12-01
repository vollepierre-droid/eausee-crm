import type { Db } from '../db/index.js';
import * as s from '../db/schema.js';
import { venteComptee } from './attribution.js';
import { annuaire, suiviAffaire } from './fiches.js';
import { charger } from './lectures.js';
import { listeProfils, type Profil } from './suivis.js';

export type Contribution = {
  profil: Profil;
  apportees: number;
  gerees: number;
  ventes: number;
  passages: number;
};

// One line per active profile, at zero when nothing is attributed yet.
export async function contributions(db: Db): Promise<Contribution[]> {
  const [t, profils, passages] = await Promise.all([
    charger(db),
    listeProfils(db),
    db.select().from(s.passages),
  ]);
  const ann = annuaire(t);
  // Only won sales are looked at: nothing else can count.
  const ventes = t.affaires
    .filter((o) => !o.horsPipeline && o.clos === 'gagne')
    .map((o) => {
      const v = suiviAffaire(t, o, ann);
      return {
        clos: o.clos,
        apporteur: v.apporteur?.id ?? null,
        gestionnaire: v.gestionnaire?.id ?? null,
      };
    });
  return profils
    .filter((p) => p.actif)
    .map((profil) => ({
      profil,
      apportees: t.suivis.filter((x) => x.apporteurId === profil.id).length,
      gerees: t.suivis.filter((x) => x.gestionnaireId === profil.id).length,
      ventes: ventes.filter((v) => venteComptee(v, profil.id)).length,
      passages: passages.filter((x) => x.auteurId === profil.id).length,
    }));
}
