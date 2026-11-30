import { afterEach, describe, expect, it } from 'vitest';
import { fauxGoogle } from '../../../test/faux-google.js';
import { createTestDb } from '../../../test/postgres.js';
import { createGoogleClient } from './client.js';
import { agendaSecondaire, ecrireBlocs } from './ecriture.js';

const bases: { close(): Promise<void> }[] = [];
afterEach(async () => {
  await Promise.all(bases.splice(0).map((b) => b.close()));
});
const h = (heure: number, m = 0) => heure * 60 + m;
const bloc = (tacheId: string, debut = h(10), fin = h(10, 20)) => ({
  tacheId,
  titre: `Tâche ${tacheId}`,
  debut,
  fin,
});

async function monter() {
  const base = await createTestDb();
  bases.push(base);
  const faux = fauxGoogle();
  const client = createGoogleClient({
    clientId: 'id',
    clientSecret: 'change-me',
    lireRafraichissement: async () => 'rafraichir-change-me',
    fetch: faux.fetch,
  });
  const ecrire = (
    blocs: ReturnType<typeof bloc>[],
    o: { reel?: boolean; maintenant?: Date } = {},
  ) =>
    ecrireBlocs(base.db, client, {
      jour: '2026-12-01',
      blocs,
      nom: 'Secrétaire',
      reel: o.reel ?? true,
      maintenant: o.maintenant ?? new Date('2026-12-01T06:00:00Z'),
    });
  const secondaire = () => Object.entries(faux.agendas).find(([id]) => id !== 'primary')![1];
  const ecritures = () =>
    faux.appels.filter((a) => a.method !== 'GET' && !a.url.includes('oauth2'));
  return { db: base.db, faux, client, ecrire, secondaire, ecritures };
}

describe('blocs dans l’agenda séparé', () => {
  it('crée l’agenda et les événements, puis plus aucune écriture', async () => {
    const m = await monter();
    expect(await m.ecrire([bloc('a'), bloc('b', h(11), h(11, 30))])).toMatchObject({
      crees: 2,
      simulation: false,
    });
    expect(m.secondaire()).toHaveLength(2);
    expect(m.secondaire()[0]).toMatchObject({
      summary: 'Tâche a',
      start: { dateTime: '2026-12-01T09:00:00.000Z', timeZone: 'Europe/Paris' },
      extendedProperties: { private: { tacheId: 'a' } },
    });
    const avant = m.ecritures().length;
    expect(await m.ecrire([bloc('a'), bloc('b', h(11), h(11, 30))])).toMatchObject({
      crees: 0,
      modifies: 0,
      retires: 0,
    });
    expect(m.ecritures()).toHaveLength(avant);
  });

  it('modifie un bloc déplacé et retire une tâche sortie du plan', async () => {
    const m = await monter();
    await m.ecrire([bloc('a'), bloc('b', h(11), h(11, 30))]);
    expect(await m.ecrire([bloc('a', h(14), h(14, 20))])).toMatchObject({
      modifies: 1,
      retires: 1,
      crees: 0,
    });
    expect(m.secondaire()).toHaveLength(1);
  });

  it('ne touche plus un bloc passé, et écrit la tâche replacée plus tard', async () => {
    const m = await monter();
    await m.ecrire([bloc('a')]);
    const apres = new Date('2026-12-01T12:00:00Z');
    expect(await m.ecrire([], { maintenant: apres })).toMatchObject({ retires: 0 });
    const replace = [bloc('a', h(15), h(15, 20))];
    expect(await m.ecrire(replace, { maintenant: apres })).toMatchObject({
      modifies: 0,
      crees: 1,
    });
    const heures = (m.secondaire() as unknown as { start: { dateTime: string } }[]).map(
      (e) => e.start.dateTime,
    );
    expect(heures).toEqual(['2026-12-01T09:00:00.000Z', '2026-12-01T14:00:00.000Z']);
    expect(await m.ecrire(replace, { maintenant: apres })).toMatchObject({
      modifies: 0,
      crees: 0,
      retires: 0,
    });
  });

  it('recrée un agenda supprimé', async () => {
    const m = await monter();
    const premier = await agendaSecondaire(m.db, m.client, 'Secrétaire');
    expect(await agendaSecondaire(m.db, m.client, 'Secrétaire')).toBe(premier);
    delete m.faux.agendas[premier];
    expect(await agendaSecondaire(m.db, m.client, 'Secrétaire')).not.toBe(premier);
  });

  it('verrous fermés : aucun appel', async () => {
    const m = await monter();
    expect(await m.ecrire([bloc('a')], { reel: false })).toMatchObject({ simulation: true });
    expect(m.faux.appels).toHaveLength(0);
  });

  it('n’invite personne et n’écrit jamais dans l’agenda principal', async () => {
    const m = await monter();
    await m.ecrire([bloc('a')]);
    await m.ecrire([bloc('a', h(15), h(15, 20))]);
    await m.ecrire([]);
    for (const a of m.ecritures()) {
      expect(a.url).not.toContain('/calendars/primary');
      expect(JSON.stringify(a.body ?? {})).not.toContain('attendees');
      if (a.url.includes('/events')) expect(a.url).toContain('sendUpdates=none');
    }
    expect(m.faux.evenements('primary')).toEqual([]);
  });

  it('ne crée pas de doublon après un échec à mi-chemin', async () => {
    const m = await monter();
    await agendaSecondaire(m.db, m.client, 'Secrétaire');
    let posts = 0;
    m.faux.echouer(
      (c) => c.includes('/events') && c.includes('sendUpdates') && ++posts === 2,
      500,
      1,
    );
    await expect(m.ecrire([bloc('a'), bloc('b', h(11), h(11, 30))])).rejects.toThrow();
    await m.ecrire([bloc('a'), bloc('b', h(11), h(11, 30))]);
    expect(m.secondaire()).toHaveLength(2);
  });
});
