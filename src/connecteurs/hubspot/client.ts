export type HsObject = {
  id: string;
  properties: Record<string, string | null | undefined>;
  associations?: Record<string, { results: { id: string; type: string }[] }>;
};

export class HubspotError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export type HubspotClient = {
  request<T>(method: string, path: string, body?: unknown): Promise<T>;
  list(type: string, proprietes: string[], associations?: string[]): Promise<HsObject[]>;
};

export type OptionsClient = {
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  baseUrl?: string;
  retries?: number;
};

const PAGE = 100;

export function createHubspotClient(token: string, opts: OptionsClient = {}): HubspotClient {
  const appeler = opts.fetch ?? fetch;
  const dormir = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const base = opts.baseUrl ?? 'https://api.hubapi.com';
  const reprises = opts.retries ?? 4;

  async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
    for (let essai = 0; ; essai++) {
      let reponse: Response;
      try {
        reponse = await appeler(`${base}${path}`, {
          method,
          headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
          signal: AbortSignal.timeout(30_000),
        });
      } catch (error) {
        const raison = error instanceof Error ? error.message : String(error);
        throw new HubspotError(`HubSpot injoignable : ${raison}`, 0);
      }
      if (reponse.ok) {
        return (reponse.status === 204 ? undefined : await reponse.json()) as T;
      }
      // A rate-limited request was not processed. A failed POST may have been: never replay it.
      const repetable = reponse.status === 429 || (reponse.status >= 500 && method !== 'POST');
      if (!repetable || essai >= reprises) {
        const detail = (await reponse.json().catch(() => null)) as { message?: string } | null;
        throw new HubspotError(
          `HubSpot a répondu ${reponse.status}${detail?.message ? ` : ${detail.message}` : ''}`,
          reponse.status,
        );
      }
      const annonce = Number(reponse.headers.get('retry-after'));
      await dormir(annonce > 0 ? annonce * 1000 : 500 * 2 ** essai);
    }
  }

  return {
    request,
    async list(type, proprietes, associations = []) {
      const tout: HsObject[] = [];
      let apres: string | undefined;
      do {
        const q = new URLSearchParams({ limit: String(PAGE) });
        if (proprietes.length) q.set('properties', proprietes.join(','));
        if (associations.length) q.set('associations', associations.join(','));
        if (apres) q.set('after', apres);
        const page = await request<{ results: HsObject[]; paging?: { next?: { after: string } } }>(
          'GET',
          `/crm/v3/objects/${type}?${q.toString()}`,
        );
        tout.push(...page.results);
        apres = page.paging?.next?.after;
      } while (apres);
      return tout;
    },
  };
}
