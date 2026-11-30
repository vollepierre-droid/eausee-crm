import { vi } from 'vitest';

export type Reponse = { statut?: number; corps: unknown };
export type AppelApi = { method: string; chemin: string; corps: unknown };

// Replaces fetch with canned answers, keyed « METHOD /path »; records every call.
export function simulerApi(routes: Record<string, unknown | (() => Reponse)>) {
  const appels: AppelApi[] = [];
  vi.stubGlobal('fetch', async (chemin: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET';
    const corps = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
    appels.push({ method, chemin, corps });
    const route = routes[`${method} ${chemin}`];
    if (route === undefined) return new Response('{"error":"route absente"}', { status: 404 });
    const r = typeof route === 'function' ? (route as () => Reponse)() : { corps: route };
    return new Response(JSON.stringify(r.corps), { status: r.statut ?? 200 });
  });
  return { appels, routes };
}

export const etatSain = {
  sources: [
    {
      source: 'hubspot',
      connecte: true,
      etat: 'a_jour',
      dernierSucces: '2026-12-01T08:00:00.000Z',
      message: null,
    },
  ],
  ecritures: { serveur: true, reglage: false, reelles: false },
  domaines: ['Commercial', 'R&D'],
};
