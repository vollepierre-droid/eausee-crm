import type pg from 'pg';
import { migrations, type Migration } from './migrations/index.js';

// Arbitrary key: only one process migrates at a time.
const VERROU = 727_001;

export async function migrate(pool: pg.Pool, liste: Migration[] = migrations): Promise<string[]> {
  const client = await pool.connect();
  const appliquees: string[] = [];
  try {
    await client.query('SELECT pg_advisory_lock($1)', [VERROU]);
    await client.query(
      'CREATE TABLE IF NOT EXISTS migrations_appliquees (id text PRIMARY KEY, applique_le timestamptz NOT NULL DEFAULT now())',
    );
    const faites = new Set(
      (await client.query<{ id: string }>('SELECT id FROM migrations_appliquees')).rows.map(
        (l) => l.id,
      ),
    );
    for (const m of liste) {
      if (faites.has(m.id)) continue;
      try {
        await client.query('BEGIN');
        await client.query(m.sql);
        await client.query('INSERT INTO migrations_appliquees (id) VALUES ($1)', [m.id]);
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
      appliquees.push(m.id);
    }
    return appliquees;
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [VERROU]);
    client.release();
  }
}
