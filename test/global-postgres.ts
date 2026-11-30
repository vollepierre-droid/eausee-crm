import { PostgreSqlContainer } from '@testcontainers/postgresql';
import type { TestProject } from 'vitest/node';

declare module 'vitest' {
  export interface ProvidedContext {
    postgresUrl: string;
  }
}

// One disposable PostgreSQL for the whole run; each test file then creates its own database.
export default async function setup(project: TestProject) {
  const conteneur = await new PostgreSqlContainer('postgres:18-alpine').start();
  project.provide('postgresUrl', conteneur.getConnectionUri());
  return async () => {
    await conteneur.stop();
  };
}
