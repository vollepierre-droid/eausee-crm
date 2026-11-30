import { eq } from 'drizzle-orm';
import type { Db } from '../../db/index.js';
import { reglages } from '../../db/schema.js';
import type { Bloc } from '../../planification/placement.js';
import { instantParis, plusJours } from '../../planification/temps.js';
import { GoogleError, type GoogleClient } from './client.js';

const API = 'https://www.googleapis.com/calendar/v3/calendars';
const CLE = 'agenda_secondaire';
const FUSEAU = 'Europe/Paris';

type Evenement = {
  id: string;
  summary?: string;
  start?: { dateTime?: string };
  end?: { dateTime?: string };
  extendedProperties?: { private?: { tacheId?: string } };
};

// The calendar the application created, and the only one it can write to.
export async function agendaSecondaire(db: Db, client: GoogleClient, nom: string): Promise<string> {
  const [connu] = await db.select().from(reglages).where(eq(reglages.cle, CLE));
  if (typeof connu?.valeur === 'string') {
    try {
      await client.request('GET', `${API}/${encodeURIComponent(connu.valeur)}`);
      return connu.valeur;
    } catch (error) {
      if (!(error instanceof GoogleError && [404, 410].includes(error.status))) throw error;
    }
  }
  const { id } = await client.request<{ id: string }>('POST', API, {
    summary: nom,
    timeZone: FUSEAU,
  });
  await db
    .insert(reglages)
    .values({ cle: CLE, valeur: id })
    .onConflictDoUpdate({ target: reglages.cle, set: { valeur: id } });
  return id;
}

export async function ecrireBlocs(
  db: Db,
  client: GoogleClient,
  e: {
    jour: string;
    blocs: (Bloc & { titre: string })[];
    nom: string;
    reel: boolean;
    maintenant: Date;
  },
): Promise<{ simulation: boolean; crees: number; modifies: number; retires: number }> {
  const bilan = { simulation: !e.reel, crees: 0, modifies: 0, retires: 0 };
  if (!e.reel) return bilan;
  const agenda = await agendaSecondaire(db, client, e.nom);
  const base = `${API}/${encodeURIComponent(agenda)}/events`;

  const existants: Evenement[] = [];
  let page: string | undefined;
  do {
    const q = new URLSearchParams({
      singleEvents: 'true',
      maxResults: '250',
      timeMin: instantParis(e.jour, 0).toISOString(),
      timeMax: instantParis(plusJours(e.jour, 1), 0).toISOString(),
      ...(page ? { pageToken: page } : {}),
    });
    const r = await client.request<{ items?: Evenement[]; nextPageToken?: string }>(
      'GET',
      `${base}?${q.toString()}`,
    );
    existants.push(...(r.items ?? []));
    page = r.nextPageToken;
  } while (page);

  // What is over is history: neither moved nor removed.
  const passe = (fin: string | undefined) => !!fin && new Date(fin) <= e.maintenant;
  const parTache = new Map<string, Evenement>();
  const enTrop: Evenement[] = [];
  for (const ev of existants) {
    const tache = ev.extendedProperties?.private?.tacheId;
    // A past event stays as it is: the same task placed later gets a new one.
    if (!tache || passe(ev.end?.dateTime)) continue;
    if (parTache.has(tache)) enTrop.push(ev);
    else parTache.set(tache, ev);
  }

  const sansEnvoi = '?sendUpdates=none';
  for (const bloc of e.blocs) {
    const debut = instantParis(e.jour, bloc.debut);
    const fin = instantParis(e.jour, bloc.fin);
    const corps = {
      summary: bloc.titre,
      start: { dateTime: debut.toISOString(), timeZone: FUSEAU },
      end: { dateTime: fin.toISOString(), timeZone: FUSEAU },
      extendedProperties: { private: { tacheId: bloc.tacheId } },
      reminders: { useDefault: false },
    };
    const connu = parTache.get(bloc.tacheId);
    parTache.delete(bloc.tacheId);
    if (!connu) {
      if (passe(fin.toISOString())) continue;
      await client.request('POST', `${base}${sansEnvoi}`, corps);
      bilan.crees += 1;
      continue;
    }
    const identique =
      connu.summary === bloc.titre &&
      Date.parse(connu.start?.dateTime ?? '') === debut.getTime() &&
      Date.parse(connu.end?.dateTime ?? '') === fin.getTime();
    if (identique) continue;
    await client.request('PATCH', `${base}/${encodeURIComponent(connu.id)}${sansEnvoi}`, corps);
    bilan.modifies += 1;
  }

  for (const ev of [...parTache.values(), ...enTrop]) {
    await client.request('DELETE', `${base}/${encodeURIComponent(ev.id)}${sansEnvoi}`);
    bilan.retires += 1;
  }
  return bilan;
}
