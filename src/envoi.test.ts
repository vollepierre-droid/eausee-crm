import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const sources = (...dossiers: string[]) =>
  dossiers.flatMap((d) =>
    (readdirSync(d, { recursive: true }) as string[])
      .filter((f) => /\.tsx?$/.test(f))
      .map((f) => join(d, f))
      .filter((f) => !f.endsWith('envoi.test.ts')),
  );

// The permission to write drafts also allows sending: the code must never do it.
describe('aucun envoi', () => {
  it('ne contient aucun appel d’envoi de mail', () => {
    const fautifs = sources('src', 'web/src', 'test').filter((f) =>
      /(messages|drafts)\/send|\.send\(\s*\{?\s*raw|smtp|sendmail/i.test(readFileSync(f, 'utf8')),
    );
    expect(fautifs).toEqual([]);
  });
});
