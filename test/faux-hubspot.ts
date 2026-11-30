import type { HsObject } from '../src/connecteurs/hubspot/client.js';

export type Appel = { method: string; path: string; body: unknown };
type Panne = {
  si: (chemin: string) => boolean;
  statut: number;
  fois: number;
  entetes: Record<string, string>;
};
export type DonneesFaux = {
  objets?: Record<string, HsObject[]>;
  pipelines?: unknown[];
  proprietes?: Record<string, Record<string, unknown>>; // type → nom → définition
};

const json = (corps: unknown, statut = 200, entetes: Record<string, string> = {}) =>
  new Response(JSON.stringify(corps), {
    status: statut,
    headers: { 'content-type': 'application/json', ...entetes },
  });

// In-memory HubSpot: just the endpoints the app uses.
export function fauxHubspot(donnees: DonneesFaux = {}) {
  const objets: Record<string, HsObject[]> = donnees.objets ?? {};
  const proprietes = donnees.proprietes ?? {};
  const appels: Appel[] = [];
  const pannes: Panne[] = [];
  const requetes: { url: string; entetes: Record<string, string> }[] = [];
  let prochain = 1000;
  const liste = (type: string) => (objets[type] ??= []);

  const repondre = async (url: string, init: RequestInit = {}): Promise<Response> => {
    const u = new URL(url);
    const method = init.method ?? 'GET';
    const path = u.pathname;
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
    appels.push({ method, path: path + u.search, body });
    requetes.push({ url, entetes: (init.headers ?? {}) as Record<string, string> });

    const panne = pannes.find((p) => p.fois > 0 && p.si(path + u.search));
    if (panne) {
      panne.fois -= 1;
      return json({ message: 'panne simulée' }, panne.statut, panne.entetes);
    }

    let m: RegExpMatchArray | null;
    if (path === '/crm/v3/pipelines/deals') return json({ results: donnees.pipelines ?? [] });

    if ((m = path.match(/^\/crm\/v3\/properties\/(\w+)(?:\/(\w+))?$/))) {
      const [, type, nom] = m as unknown as [string, string, string | undefined];
      const connues = (proprietes[type] ??= {});
      if (method === 'POST') {
        const def = body as { name: string };
        connues[def.name] = def;
        return json(def, 201);
      }
      return nom && connues[nom] ? json(connues[nom]) : json({ message: 'absente' }, 404);
    }

    if (method === 'PUT' && path.startsWith('/crm/v4/objects/')) return json({});

    if ((m = path.match(/^\/crm\/v3\/objects\/(\w+)(?:\/(\w+))?$/))) {
      const [, type, id] = m as unknown as [string, string, string | undefined];
      if (method === 'GET' && !id) {
        const limite = Number(u.searchParams.get('limit') ?? 100);
        const debut = Number(u.searchParams.get('after') ?? 0);
        const tout = liste(type);
        const suite = debut + limite;
        return json({
          results: tout.slice(debut, suite),
          ...(suite < tout.length ? { paging: { next: { after: String(suite) } } } : {}),
        });
      }
      const props = (body as { properties?: Record<string, string> } | undefined)?.properties ?? {};
      if (method === 'POST' && !id) {
        const o = { id: String(++prochain), properties: { ...props } };
        liste(type).push(o);
        return json(o, 201);
      }
      const o = liste(type).find((x) => x.id === id);
      if (!o) return json({ message: 'introuvable' }, 404);
      if (method === 'PATCH') Object.assign(o.properties, props);
      return json(o);
    }
    return json({ message: `route inconnue ${path}` }, 404);
  };

  return {
    fetch: ((url: string | URL | Request, init?: RequestInit) =>
      repondre(String(url), init)) as typeof fetch,
    appels,
    requetes,
    proprietes,
    objets: (type: string) => liste(type),
    echouer(prefixe: string, statut: number, fois = 99, entetes: Record<string, string> = {}) {
      pannes.push({ si: (c) => c.startsWith(prefixe), statut, fois, entetes });
    },
    echouerQuand(si: (chemin: string) => boolean, statut: number, fois = 99) {
      pannes.push({ si, statut, fois, entetes: {} });
    },
  };
}
