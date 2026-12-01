export type EvenementFaux = Record<string, unknown> & { id: string };
type Panne = { si: (chemin: string) => boolean; statut: number; fois: number };
export type AppelGoogle = { method: string; url: string; body: unknown };
export type MailFaux = { id: string; de: string; objet: string; extrait: string; le: string };

const json = (corps: unknown, statut = 200) =>
  new Response(statut === 204 ? null : JSON.stringify(corps), { status: statut });

// In-memory Google: the token endpoint and the few Calendar and Gmail routes the app uses.
export function fauxGoogle(
  donnees: {
    agendas?: Record<string, EvenementFaux[]>;
    page?: number;
    mails?: MailFaux[];
  } = {},
) {
  const agendas: Record<string, EvenementFaux[]> = donnees.agendas ?? { primary: [] };
  const appels: AppelGoogle[] = [];
  const pannes: Panne[] = [];
  let revoque = false;
  let compteur = 0;
  const mails = donnees.mails ?? [];
  const brouillons: { raw: string }[] = [];
  const page = donnees.page ?? 100;

  const repondre = async (adresse: string, init: RequestInit = {}) => {
    const u = new URL(adresse);
    const method = init.method ?? 'GET';
    const brut = init.body === undefined ? undefined : String(init.body);
    const body = brut?.startsWith('{')
      ? JSON.parse(brut)
      : brut
        ? Object.fromEntries(new URLSearchParams(brut))
        : undefined;
    appels.push({ method, url: adresse, body });
    const panne = pannes.find((p) => p.fois > 0 && p.si(u.pathname + u.search));
    if (panne) {
      panne.fois -= 1;
      return json({ error: { message: 'panne simulée' } }, panne.statut);
    }
    if (u.host === 'oauth2.googleapis.com') {
      const g = body as Record<string, string>;
      if (revoque) return json({ error: 'invalid_grant' }, 400);
      if (g.grant_type === 'authorization_code') {
        return json({
          access_token: 'acces-change-me',
          refresh_token: 'rafraichir-change-me',
          expires_in: 3600,
        });
      }
      return json({ access_token: `acces-${++compteur}-change-me`, expires_in: 3600 });
    }
    const auth = (init.headers as Record<string, string> | undefined)?.authorization;
    if (!auth?.startsWith('Bearer ')) return json({}, 401);
    if (u.host === 'gmail.googleapis.com') {
      const racine = '/gmail/v1/users/me';
      if (u.pathname === `${racine}/drafts` && method === 'POST') {
        brouillons.push((body as { message: { raw: string } }).message);
        return json({ id: `brouillon-${++compteur}` });
      }
      if (u.pathname === `${racine}/messages`) {
        const max = Number(u.searchParams.get('maxResults') ?? 100);
        return json({ messages: mails.slice(0, max).map(({ id }) => ({ id })) });
      }
      const mail = mails.find((x) => u.pathname === `${racine}/messages/${x.id}`);
      if (!mail) return json({ error: { message: 'route inconnue' } }, 404);
      return json({
        id: mail.id,
        snippet: mail.extrait,
        internalDate: String(Date.parse(mail.le)),
        payload: {
          headers: [
            { name: 'From', value: mail.de },
            { name: 'Subject', value: mail.objet },
          ],
        },
      });
    }
    if (u.pathname === '/calendar/v3/calendars' && method === 'POST') {
      const id = `agenda-${++compteur}`;
      agendas[id] = [];
      return json({ id, summary: (body as { summary: string }).summary });
    }
    const m = u.pathname.match(/^\/calendar\/v3\/calendars\/([^/]+)(?:\/events(?:\/([^/]+))?)?$/);
    if (!m) return json({ error: { message: 'route inconnue' } }, 404);
    const id = decodeURIComponent(m[1]!);
    const liste = agendas[id];
    if (!liste) return json({ error: { message: 'agenda absent' } }, 404);
    if (!u.pathname.includes('/events')) return json({ id });
    const evenement = m[2] ? decodeURIComponent(m[2]) : null;
    if (method === 'GET') {
      const debut = Number(u.searchParams.get('pageToken') ?? 0);
      const suite = debut + page;
      return json({
        items: liste.slice(debut, suite),
        ...(suite < liste.length ? { nextPageToken: String(suite) } : {}),
      });
    }
    if (method === 'POST') {
      const cree = {
        ...(body as object),
        id: (body as { id?: string }).id ?? `ev-${++compteur}`,
      } as EvenementFaux;
      if (liste.some((e) => e.id === cree.id)) return json({ error: { message: 'existe' } }, 409);
      liste.push(cree);
      return json(cree);
    }
    const i = liste.findIndex((e) => e.id === evenement);
    if (i === -1) return json({ error: { message: 'événement absent' } }, 404);
    if (method === 'DELETE') {
      liste.splice(i, 1);
      return json(null, 204);
    }
    Object.assign(liste[i]!, body);
    return json(liste[i]);
  };

  return {
    fetch: ((u: string | URL | Request, init?: RequestInit) =>
      repondre(String(u), init)) as typeof fetch,
    appels,
    agendas,
    brouillons,
    evenements: (id: string) => (agendas[id] ??= []),
    echouer(si: (chemin: string) => boolean, statut: number, fois = 99) {
      pannes.push({ si, statut, fois });
    },
    revoquer() {
      revoque = true;
    },
  };
}
