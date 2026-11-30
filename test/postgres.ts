import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { inject } from 'vitest';
import { createDb } from '../src/db/index.js';
import { migrate } from '../src/db/migrate.js';

export async function createTestDb() {
  const nom = `t_${randomUUID().replaceAll('-', '')}`;
  const admin = new pg.Client({ connectionString: inject('postgresUrl') });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${nom}`);
  await admin.end();
  const url = new URL(inject('postgresUrl'));
  url.pathname = `/${nom}`;
  const base = createDb(url.toString());
  await migrate(base.pool);
  return base;
}
