import { and, eq, gte, lt, sql } from 'drizzle-orm';
import type { Db } from '../../db/index.js';
import * as s from '../../db/schema.js';
import { jourParis } from '../../crm/regles.js';
import { instantParis, plusJours } from '../../planification/temps.js';
import type { Tx } from '../hubspot/sync.js';
import type { GoogleClient } from './client.js';

export const SOURCE_GOOGLE = 'google';
const AVANT = 7;
const APRES = 21;
const API = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';

type Instant = { dateTime?: string; date?: string };
type Evenement = {
  id: string;
  status?: string;
  summary?: string;
  location?: string;
  hangoutLink?: string;
  transparency?: string;
  start?: Instant;
  end?: Instant;
  attendees?: { email?: string; self?: boolean; responseStatus?: string }[];
};

const instant = (i: Instant | undefined) =>
  i?.dateTime ? new Date(i.dateTime) : i?.date ? instantParis(i.date, 0) : null;

function valeurs(e: Evenement) {
  const invites = e.attendees ?? [];
  return {
    eventId: e.id,
    source: SOURCE_GOOGLE,
    sourceId: e.id,
    titre: e.summary ?? '(sans titre)',
    debut: instant(e.start),
    fin: instant(e.end),
    journeeEntiere: !!e.start?.date,
    refuse: invites.some((i) => i.self && i.responseStatus === 'declined'),
    disponible: e.transparency === 'transparent',
    lieu: e.location ?? null,
    lienVisio: e.hangoutLink ?? null,
    participants: invites
      .filter((i) => !i.self && i.email)
      .map((i) => i.email!.trim().toLowerCase()),
    statut: e.status === 'cancelled' ? ('annule' as const) : ('a_venir' as const),
  };
}

// Replaces the links found from guests' addresses; links made by hand stay.
async function relier<T extends typeof s.rdvContacts | typeof s.rdvEntreprises>(
  tx: Tx,
  table: T,
  cle: 'contactId' | 'entrepriseId',
  rendezVousId: string,
  cibles: string[],
) {
  const t = table as typeof s.rdvContacts;
  const connus = await tx
    .select()
    .from(t)
    .where(and(eq(t.rendezVousId, rendezVousId), eq(t.source, SOURCE_GOOGLE)));
  const valeur = (l: unknown) => (l as Record<string, string>)[cle]!;
  for (const l of connus) {
    if (!cibles.includes(valeur(l))) await tx.delete(t).where(eq(t.id, l.id));
  }
  const deja = new Set(connus.map(valeur));
  for (const cible of cibles.filter((c) => !deja.has(c))) {
    await tx
      .insert(t)
      .values({
        rendezVousId,
        [cle]: cible,
        source: SOURCE_GOOGLE,
      } as unknown as typeof s.rdvContacts.$inferInsert)
      .onConflictDoNothing();
  }
}

async function appliquer(tx: Tx, evenements: Evenement[], min: Date, max: Date) {
  const adresses = [
    ...(await tx.select({ id: s.contacts.id, email: s.contacts.email }).from(s.contacts)),
    ...(await tx
      .select({ id: s.contactEmails.contactId, email: s.contactEmails.email })
      .from(s.contactEmails)),
  ];
  const parAdresse = new Map(
    adresses.filter((a) => a.email).map((a) => [a.email!.toLowerCase(), a.id]),
  );
  const societes = new Map(
    (await tx.select({ id: s.contacts.id, e: s.contacts.entrepriseId }).from(s.contacts)).map(
      (c) => [c.id, c.e],
    ),
  );
  for (const evenement of evenements) {
    const v = valeurs(evenement);
    const [r] = await tx
      .insert(s.rendezVous)
      .values(v)
      .onConflictDoUpdate({ target: s.rendezVous.eventId, set: v })
      .returning({ id: s.rendezVous.id });
    const ids = [
      ...new Set(v.participants.map((a) => parAdresse.get(a)).filter((i): i is string => !!i)),
    ];
    const entreprises = [
      ...new Set(ids.map((i) => societes.get(i)).filter((i): i is string => !!i)),
    ];
    await relier(tx, s.rdvContacts, 'contactId', r!.id, ids);
    await relier(tx, s.rdvEntreprises, 'entrepriseId', r!.id, entreprises);
  }
  // Gone from the calendar inside the window: cancelled here, never deleted.
  const vus = new Set(evenements.map((e) => e.id));
  const connus = await tx
    .select({ id: s.rendezVous.id, eventId: s.rendezVous.eventId })
    .from(s.rendezVous)
    .where(
      and(
        eq(s.rendezVous.source, SOURCE_GOOGLE),
        gte(s.rendezVous.debut, min),
        lt(s.rendezVous.debut, max),
        sql`${s.rendezVous.statut} <> 'annule'`,
      ),
    );
  for (const r of connus.filter((c) => !vus.has(c.eventId))) {
    await tx.update(s.rendezVous).set({ statut: 'annule' }).where(eq(s.rendezVous.id, r.id));
  }
}

export async function syncAgenda(
  db: Db,
  client: GoogleClient,
  opts: { now?: () => Date } = {},
): Promise<{ lus: number; erreurs: string[] }> {
  const maintenant = (opts.now ?? (() => new Date()))();
  const jour = jourParis(maintenant);
  const min = instantParis(plusJours(jour, -AVANT), 0);
  const max = instantParis(plusJours(jour, APRES + 1), 0);
  let lus = 0;
  let erreur: string | null = null;
  try {
    const evenements: Evenement[] = [];
    let page: string | undefined;
    // Every page is read before anything changes.
    do {
      const q = new URLSearchParams({
        singleEvents: 'true',
        orderBy: 'startTime',
        maxResults: '250',
        timeMin: min.toISOString(),
        timeMax: max.toISOString(),
        ...(page ? { pageToken: page } : {}),
      });
      const r = await client.request<{ items?: Evenement[]; nextPageToken?: string }>(
        'GET',
        `${API}?${q.toString()}`,
      );
      evenements.push(...(r.items ?? []));
      page = r.nextPageToken;
    } while (page);
    await db.transaction((tx) => appliquer(tx, evenements, min, max));
    lus = evenements.length;
  } catch (e) {
    erreur = e instanceof Error ? e.message : String(e);
  }
  const etat = {
    derniereTentative: maintenant,
    erreur,
    ...(erreur ? {} : { dernierSucces: maintenant }),
  };
  await db
    .insert(s.etatsSources)
    .values({ source: SOURCE_GOOGLE, ...etat })
    .onConflictDoUpdate({ target: s.etatsSources.source, set: etat });
  return { lus, erreurs: erreur ? [erreur] : [] };
}
