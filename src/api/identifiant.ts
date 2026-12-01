import { z } from 'zod';
import { ErreurDemande } from '../connecteurs/hubspot/write.js';

const uuid = z.uuid();

export function identifiant(params: unknown): string {
  const r = uuid.safeParse((params as { id?: unknown }).id);
  if (!r.success) throw new ErreurDemande('Fiche inconnue.', 404);
  return r.data;
}
