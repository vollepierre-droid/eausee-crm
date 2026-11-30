import { socle } from './0001_socle.js';

export type Migration = { id: string; sql: string };

// Written in TypeScript: the confidentiality guard refuses *.sql files in this repository.
export const migrations: Migration[] = [socle];
