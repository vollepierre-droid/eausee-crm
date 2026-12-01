// What Claude proposes from a raw text, and what the pilot corrects before anything is written.
import { z } from 'zod';

const court = z.string().max(500);
const liste = z.array(court).max(30);
const sens = z.enum(['nous', 'eux']);

export const engagement = z.strictObject({
  sens,
  texte: court,
  echeance: z.iso.date().nullable(),
});
export const suite = z.strictObject({
  titre: court,
  type: z.enum(['appel', 'email', 'tache']),
  jour: z.iso.date(),
});
export const champs = {
  resume: z.string().max(4000),
  participants: liste,
  pointsCles: liste,
  decisions: liste,
  engagements: z.array(engagement).max(30),
  suite: suite.nullable(),
};
const schema = z.strictObject(champs);

export type Proposition = z.infer<typeof schema>;
export type Sens = z.infer<typeof sens>;

export const lireProposition = (brut: unknown): Proposition => schema.parse(brut);

// The same shape, as the command line expects it.
export const SCHEMA_JSON: object = z.toJSONSchema(schema, { target: 'draft-7' });
