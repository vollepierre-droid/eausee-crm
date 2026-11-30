import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import type { Minutes, Plage } from './temps.js';

export type Reglage = {
  plages: Plage[];
  protegees: Plage[];
  pause: Plage;
  bilan: Plage;
  durees: { appel: number; email: number; tache: number };
  margeApresRdv: number;
  heureReport: Minutes;
  finDeRdv: number;
  sons: Plage;
};

const heure = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
  .transform((h) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3)));
const plage = z
  .tuple([heure, heure])
  .refine(([d, f]) => d < f)
  .transform(([debut, fin]) => ({ debut, fin }));
const duree = z.number().int().positive();

const schema = z.object({
  plages: z.array(plage).min(1),
  protegees: z.array(plage),
  pause: plage,
  bilan: plage,
  durees: z.object({ appel: duree, email: duree, tache: duree }),
  margeApresRdv: z.number().int().min(0),
  heureReport: heure,
  finDeRdv: z.number().int().min(0),
  sons: plage,
});

export function lireReglage(brut: unknown): Reglage {
  const r = schema.safeParse(brut);
  if (!r.success) {
    const champs = [...new Set(r.error.issues.map((i) => String(i.path[0] ?? 'fichier')))];
    throw new Error(`Réglage de la journée invalide : ${champs.join(', ')}`);
  }
  return { ...r.data, plages: [...r.data.plages].sort((a, b) => a.debut - b.debut) };
}

// The example ships with the code (../../config from src/planification and dist/planification).
const EXEMPLE = fileURLToPath(new URL('../../config/planning.exemple.json', import.meta.url));

export function chargerReglage(chemin: string | null): Reglage {
  let brut: unknown;
  try {
    brut = JSON.parse(readFileSync(chemin || EXEMPLE, 'utf8'));
  } catch {
    throw new Error(`Réglage de la journée illisible : ${chemin || EXEMPLE}`);
  }
  return lireReglage(brut);
}
