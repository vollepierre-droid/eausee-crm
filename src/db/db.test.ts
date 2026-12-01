import { eq, getTableName, is } from 'drizzle-orm';
import { getTableConfig, PgTable } from 'drizzle-orm/pg-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDb } from '../../test/postgres.js';
import { migrate } from './migrate.js';
import { migrations } from './migrations/index.js';
import * as schema from './schema.js';

let base: Awaited<ReturnType<typeof createTestDb>>;
beforeAll(async () => {
  base = await createTestDb();
});
afterAll(() => base.close());

const pause = () => new Promise((r) => setTimeout(r, 5));

async function contact(nom: string) {
  const [c] = await base.db.insert(schema.contacts).values({ nom }).returning();
  return c!;
}
const relire = async (id: string) =>
  (await base.db.select().from(schema.contacts).where(eq(schema.contacts.id, id)))[0]!;

describe('migrations', () => {
  it('rejoue sans effet', async () => {
    expect(await migrate(base.pool)).toEqual([]);
  });

  it('le schéma Drizzle correspond aux colonnes réelles', async () => {
    const tables = Object.values(schema).filter((t) => is(t, PgTable)) as PgTable[];
    expect(tables.length).toBe(28);
    for (const table of tables) {
      const r = await base.pool.query<{ column_name: string }>(
        'SELECT column_name FROM information_schema.columns WHERE table_name = $1',
        [getTableName(table)],
      );
      const reelles = r.rows.map((l) => l.column_name).sort();
      const declarees = getTableConfig(table)
        .columns.map((c) => c.name)
        .sort();
      expect({ table: getTableName(table), colonnes: declarees }).toEqual({
        table: getTableName(table),
        colonnes: reelles,
      });
    }
  });
});

describe('suivis', () => {
  it('refuse une priorité, une étiquette ou un type inconnus', async () => {
    const id = '00000000-0000-0000-0000-000000000001';
    const ajouter = (v: Partial<typeof schema.suivis.$inferInsert>) =>
      base.db.insert(schema.suivis).values({ cible: 'contact', cibleId: id, ...v });
    await expect(ajouter({ priorite: 'urgente' as never })).rejects.toThrow();
    await expect(ajouter({ etapeRadar: 'inconnue' as never })).rejects.toThrow();
    await expect(ajouter({ cible: 'rdv' as never })).rejects.toThrow();
    await ajouter({ priorite: 'haute', etapeRadar: 'repondu' });
    await expect(ajouter({})).rejects.toThrow();
  });
});

describe('déclencheurs', () => {
  it('une mise à jour identique ne change pas updated_at, une réelle l’avance', async () => {
    const c = await contact('Camille Exemple');
    await pause();
    await base.db
      .update(schema.contacts)
      .set({ nom: 'Camille Exemple' })
      .where(eq(schema.contacts.id, c.id));
    expect((await relire(c.id)).updatedAt).toEqual(c.updatedAt);
    await base.db
      .update(schema.contacts)
      .set({ fonction: 'Gérance' })
      .where(eq(schema.contacts.id, c.id));
    expect((await relire(c.id)).updatedAt.getTime()).toBeGreaterThan(c.updatedAt.getTime());
  });

  it('trace une suppression', async () => {
    const c = await contact('Noa Prototype');
    await base.db.delete(schema.contacts).where(eq(schema.contacts.id, c.id));
    const s = await base.db
      .select()
      .from(schema.suppressions)
      .where(eq(schema.suppressions.ficheId, c.id));
    expect(s).toMatchObject([{ objet: 'contact', ficheId: c.id }]);
  });

  it('une liaison ou une adresse ajoutée ou retirée touche le contact', async () => {
    const c = await contact('Lou Maquette');
    const [e] = await base.db
      .insert(schema.entreprises)
      .values({ nom: 'Cave Fictive' })
      .returning();
    await pause();
    await base.db
      .insert(schema.contactEntreprises)
      .values({ contactId: c.id, entrepriseId: e!.id });
    const apres = await relire(c.id);
    expect(apres.updatedAt.getTime()).toBeGreaterThan(c.updatedAt.getTime());
    await pause();
    await base.db
      .insert(schema.contactEmails)
      .values({ contactId: c.id, email: 'lou@example.com' });
    const encore = await relire(c.id);
    expect(encore.updatedAt.getTime()).toBeGreaterThan(apres.updatedAt.getTime());
    await pause();
    await base.db.delete(schema.contactEmails).where(eq(schema.contactEmails.contactId, c.id));
    expect((await relire(c.id)).updatedAt.getTime()).toBeGreaterThan(encore.updatedAt.getTime());
  });

  it('refuse un doublon source/source_id', async () => {
    const fiche = { nom: 'Doublon Démo', source: 'hubspot', sourceId: '1' };
    await base.db.insert(schema.contacts).values(fiche);
    await expect(base.db.insert(schema.contacts).values(fiche)).rejects.toThrow();
  });
});

describe('agenda', () => {
  const rdv = async (eventId: string) =>
    (await base.db.insert(schema.rendezVous).values({ eventId, titre: 'Démo' }).returning())[0]!;

  it('trace une suppression de rendez-vous', async () => {
    const r = await rdv('e1');
    await base.db.delete(schema.rendezVous).where(eq(schema.rendezVous.id, r.id));
    const s = await base.db
      .select()
      .from(schema.suppressions)
      .where(eq(schema.suppressions.ficheId, r.id));
    expect(s).toMatchObject([{ objet: 'rendez_vous' }]);
  });

  it('touche le rendez-vous quand une liaison s’ajoute', async () => {
    const r = await rdv('e2');
    const c = await contact('Sacha Essai');
    await pause();
    await base.db.insert(schema.rdvContacts).values({ rendezVousId: r.id, contactId: c.id });
    const [apres] = await base.db
      .select()
      .from(schema.rendezVous)
      .where(eq(schema.rendezVous.id, r.id));
    expect(apres!.updatedAt.getTime()).toBeGreaterThan(r.updatedAt.getTime());
  });

  it('applique la migration sur une base du lot précédent', async () => {
    await base.pool.query('CREATE SCHEMA ancien');
    const client = await base.pool.connect();
    try {
      await client.query('SET search_path TO ancien, public');
      for (const m of migrations) await client.query(m.sql);
    } finally {
      await client.query('SET search_path TO public');
      client.release();
    }
  });
});

describe('relances', () => {
  it('ajoute ses tables à une base du lot précédent sans perdre les tâches', async () => {
    const client = await base.pool.connect();
    try {
      await client.query('CREATE SCHEMA lot2');
      await client.query('SET search_path TO lot2, public');
      for (const m of migrations.slice(0, 3)) await client.query(m.sql);
      await client.query("INSERT INTO taches (titre) VALUES ('Rappeler')");
      const ajout = migrations.find((m) => m.id === '0004_relances');
      expect(ajout).toBeDefined();
      await client.query(ajout!.sql);
      const r = await client.query('SELECT titre, proprietaire FROM taches');
      expect(r.rows).toEqual([{ titre: 'Rappeler', proprietaire: null }]);
    } finally {
      await client.query('SET search_path TO public');
      client.release();
    }
  });
});

describe('captures et engagements', () => {
  it('ajoute ses tables à une base du lot précédent', async () => {
    const client = await base.pool.connect();
    try {
      await client.query('CREATE SCHEMA lot3a');
      await client.query('SET search_path TO lot3a, public');
      for (const m of migrations.slice(0, 4)) await client.query(m.sql);
      const ajout = migrations.find((m) => m.id === '0005_captures');
      expect(ajout).toBeDefined();
      await client.query(ajout!.sql);
      await client.query("INSERT INTO captures (type, texte) VALUES ('note', 'x')");
      const r = await client.query('SELECT version, demande, ecrit FROM captures');
      expect(r.rows).toEqual([{ version: 1, demande: 'aucune', ecrit: {} }]);
    } finally {
      await client.query('SET search_path TO public');
      client.release();
    }
  });

  it('n’admet qu’un compte rendu ouvert par rendez-vous', async () => {
    const [r] = await base.db
      .insert(schema.rendezVous)
      .values({ eventId: 'cr-1', titre: 'Démo' })
      .returning();
    const compteRendu = () =>
      base.db
        .insert(schema.captures)
        .values({ type: 'compte_rendu', texte: 'Notes', rendezVousId: r!.id })
        .returning();
    const [premier] = await compteRendu();
    await expect(compteRendu()).rejects.toThrow();
    await base.db
      .update(schema.captures)
      .set({ traiteeLe: new Date() })
      .where(eq(schema.captures.id, premier!.id));
    await expect(compteRendu()).resolves.toHaveLength(1);
  });

  it('trace la suppression d’un engagement et avance sa date de modification', async () => {
    const [e] = await base.db
      .insert(schema.engagements)
      .values({ sens: 'nous', texte: 'Envoyer le protocole' })
      .returning();
    await pause();
    await base.db
      .update(schema.engagements)
      .set({ faitAt: new Date() })
      .where(eq(schema.engagements.id, e!.id));
    const [apres] = await base.db
      .select()
      .from(schema.engagements)
      .where(eq(schema.engagements.id, e!.id));
    expect(apres!.updatedAt.getTime()).toBeGreaterThan(e!.updatedAt.getTime());
    await base.db.delete(schema.engagements).where(eq(schema.engagements.id, e!.id));
    const s = await base.db
      .select()
      .from(schema.suppressions)
      .where(eq(schema.suppressions.ficheId, e!.id));
    expect(s).toMatchObject([{ objet: 'engagement' }]);
  });
});
