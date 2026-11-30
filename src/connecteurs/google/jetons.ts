import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { Db } from '../../db/index.js';
import { jetons } from '../../db/schema.js';

const FOURNISSEUR = 'google';
const derivee = (cle: string) => createHash('sha256').update(cle).digest();

export function chiffrer(texte: string, cle: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', derivee(cle), iv);
  const donnees = Buffer.concat([c.update(texte, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), donnees].map((b) => b.toString('base64')).join('.');
}

export function dechiffrer(secret: string, cle: string): string {
  const [iv, sceau, donnees] = secret.split('.').map((p) => Buffer.from(p, 'base64'));
  const d = createDecipheriv('aes-256-gcm', derivee(cle), iv!);
  d.setAuthTag(sceau!);
  return Buffer.concat([d.update(donnees!), d.final()]).toString('utf8');
}

export async function lireJeton(db: Db, cle: string): Promise<string | null> {
  const [l] = await db.select().from(jetons).where(eq(jetons.fournisseur, FOURNISSEUR));
  return l ? dechiffrer(l.secret, cle) : null;
}

export async function ecrireJeton(db: Db, cle: string, jeton: string): Promise<void> {
  const valeurs = { secret: chiffrer(jeton, cle), majLe: new Date() };
  await db
    .insert(jetons)
    .values({ fournisseur: FOURNISSEUR, ...valeurs })
    .onConflictDoUpdate({ target: jetons.fournisseur, set: valeurs });
}

export async function aUnJeton(db: Db): Promise<boolean> {
  const l = await db.select().from(jetons).where(eq(jetons.fournisseur, FOURNISSEUR));
  return l.length > 0;
}
