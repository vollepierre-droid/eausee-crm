import { URL_JETON } from './oauth.js';

export class GoogleError extends Error {
  constructor(
    message: string,
    readonly status: number,
    // True when only a new authorisation by the user can fix it.
    readonly reconnexion = false,
  ) {
    super(message);
  }
}

export type GoogleClient = {
  request<T>(method: string, url: string, body?: unknown): Promise<T>;
};

const RECONNECTER = 'Reconnectez Google : accès expiré ou retiré.';

export function createGoogleClient(e: {
  clientId: string;
  clientSecret: string;
  lireRafraichissement: () => Promise<string | null>;
  fetch?: typeof fetch;
  now?: () => number;
}): GoogleClient {
  const appeler = e.fetch ?? fetch;
  const horloge = e.now ?? Date.now;
  let acces: { jeton: string; expire: number; rafraichissement: string } | null = null;

  async function envoyer(url: string, init: RequestInit): Promise<Response> {
    try {
      return await appeler(url, { ...init, signal: AbortSignal.timeout(30_000) });
    } catch (error) {
      const raison = error instanceof Error ? error.message : String(error);
      throw new GoogleError(`Google injoignable : ${raison}`, 0);
    }
  }

  async function jeton(): Promise<string> {
    const rafraichissement = await e.lireRafraichissement();
    if (!rafraichissement) throw new GoogleError(RECONNECTER, 401, true);
    // A new authorisation replaces the cached access at once.
    if (acces?.rafraichissement === rafraichissement && acces.expire - 60_000 > horloge()) {
      return acces.jeton;
    }
    const r = await envoyer(URL_JETON, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        client_id: e.clientId,
        client_secret: e.clientSecret,
        refresh_token: rafraichissement,
      }).toString(),
    });
    const corps = (await r.json().catch(() => null)) as {
      access_token?: string;
      expires_in?: number;
      error?: string;
    } | null;
    if (corps?.error === 'invalid_grant') throw new GoogleError(RECONNECTER, 401, true);
    if (!r.ok || !corps?.access_token) {
      throw new GoogleError(`Google a refusé l’accès (${r.status}).`, r.status);
    }
    acces = {
      jeton: corps.access_token,
      expire: horloge() + (corps.expires_in ?? 3600) * 1000,
      rafraichissement,
    };
    return acces.jeton;
  }

  return {
    async request<T>(method: string, url: string, body?: unknown): Promise<T> {
      const r = await envoyer(url, {
        method,
        headers: {
          authorization: `Bearer ${await jeton()}`,
          'content-type': 'application/json',
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      if (!r.ok) {
        if (r.status === 401) acces = null;
        const d = (await r.json().catch(() => null)) as { error?: { message?: string } } | null;
        throw new GoogleError(
          `Google a répondu ${r.status}${d?.error?.message ? ` : ${d.error.message}` : ''}`,
          r.status,
          r.status === 401,
        );
      }
      return (r.status === 204 ? undefined : await r.json()) as T;
    },
  };
}
