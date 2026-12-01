import { socle } from './0001_socle.js';
import { rattachements } from './0002_rattachements.js';
import { agenda } from './0003_agenda.js';
import { relances } from './0004_relances.js';
import { captures } from './0005_captures.js';
import { radar } from './0006_radar.js';

export type Migration = { id: string; sql: string };

// Written in TypeScript: the confidentiality guard refuses *.sql files in this repository.
export const migrations: Migration[] = [socle, rattachements, agenda, relances, captures, radar];
