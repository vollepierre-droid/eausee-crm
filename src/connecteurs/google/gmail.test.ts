import { describe, expect, it } from 'vitest';
import { fauxGoogle } from '../../../test/faux-google.js';
import { createGoogleClient } from './client.js';
import { creerBrouillon, derniersMails } from './gmail.js';

const monter = (donnees: Parameters<typeof fauxGoogle>[0] = {}) => {
  const faux = fauxGoogle(donnees);
  const client = createGoogleClient({
    clientId: 'id',
    clientSecret: 'change-me',
    lireRafraichissement: async () => 'rafraichir-change-me',
    fetch: faux.fetch,
  });
  return { faux, client };
};
const lire = (raw: string) => {
  const [entetes, corps] = Buffer.from(raw, 'base64url').toString('utf8').split('\r\n\r\n');
  const objet = [...entetes!.matchAll(/=\?UTF-8\?B\?([^?]+)\?=/g)]
    .map(([, b]) => Buffer.from(b!, 'base64').toString('utf8'))
    .join('');
  return { entetes: entetes!, objet, corps: Buffer.from(corps!, 'base64').toString('utf8') };
};

describe('brouillon', () => {
  it('écrit le destinataire, un objet accentué et long, et le corps', async () => {
    const { faux, client } = monter();
    const objet = 'Suite à notre échange — étude détaillée de la réutilisation des eaux 💧';
    const r = await creerBrouillon(client, {
      a: 'lou@example.com',
      objet,
      corps: 'Bonjour Lou,\nÀ bientôt.',
    });
    expect(r.id).toMatch('brouillon-');
    const m = lire(faux.brouillons[0]!.raw);
    expect(m.entetes).toContain('To: lou@example.com\r\n');
    expect(m.objet).toBe(objet);
    expect(m.corps).toBe('Bonjour Lou,\r\nÀ bientôt.');
    expect(Math.max(...m.entetes.split('\r\n').map((l) => l.length))).toBeLessThanOrEqual(78);
    expect(faux.appels.at(-1)!.url).toBe('https://gmail.googleapis.com/gmail/v1/users/me/drafts');
  });
  it.each([
    ['lou@example.com, autre@example.com', 'Objet'],
    ['lou@example.com\r\nBcc: autre@example.com', 'Objet'],
    ['Lou <lou@example.com>', 'Objet'],
    ['pas-une-adresse', 'Objet'],
    ['lou@example.com', 'Objet\r\nBcc: autre@example.com'],
    ['lou@example.com', 'Objet\nsuite'],
  ])('refuse %j sans aucun appel', async (a, objet) => {
    const { faux, client } = monter();
    await expect(creerBrouillon(client, { a, objet, corps: 'x' })).rejects.toThrow();
    expect(faux.appels).toEqual([]);
  });
});

describe('derniers échanges', () => {
  it('cherche l’adresse dans les deux sens et décode les extraits', async () => {
    const { faux, client } = monter({
      mails: [
        {
          id: 'm1',
          de: 'Lou <lou@example.com>',
          objet: 'Devis',
          extrait: 'C&#39;est noté &amp; merci',
          le: '2026-11-03T10:00:00Z',
        },
      ],
    });
    expect(await derniersMails(client, 'lou@example.com')).toEqual([
      {
        date: '2026-11-03T10:00:00.000Z',
        de: 'Lou <lou@example.com>',
        objet: 'Devis',
        extrait: 'C’est noté & merci'.replace('’', "'"),
      },
    ]);
    const liste = new URL(faux.appels.find((a) => a.url.includes('/messages?'))!.url);
    expect(liste.searchParams.get('q')).toBe('from:lou@example.com OR to:lou@example.com');
    expect(liste.searchParams.get('maxResults')).toBe('5');
  });
  it('refuse une adresse qui détournerait la recherche', async () => {
    const { faux, client } = monter();
    await expect(derniersMails(client, 'x@example.com OR in:anywhere')).rejects.toThrow();
    expect(faux.appels).toEqual([]);
  });
  it('dit quoi faire quand Gmail refuse', async () => {
    const { faux, client } = monter();
    faux.echouer((c) => c.startsWith('/gmail'), 403);
    await expect(derniersMails(client, 'lou@example.com')).rejects.toThrow(
      'Gmail refusé : activez l’API Gmail puis reconnectez Google.',
    );
  });
});
