import { ErreurDemande } from '../hubspot/write.js';
import { GoogleError, type GoogleClient } from './client.js';

// Reads the last exchanges and prepares drafts. Nothing here sends anything.
const BASE = 'https://gmail.googleapis.com/gmail/v1/users/me';
const REFUS = 'Gmail refusé : activez l’API Gmail puis reconnectez Google.';

export type Mail = { date: string; de: string; objet: string; extrait: string };

// One bare address: it goes into a header and into a search query.
const ADRESSE = /^[^\s,;:<>()[\]{}"\\|]+@[^\s,;:<>()[\]{}"\\|@]+\.[^\s,;:<>()[\]{}"\\|@]+$/;
export const adresseValide = (a: string) =>
  ADRESSE.test(a) && a.indexOf('@') === a.lastIndexOf('@');

function exiger(adresse: string): void {
  if (!adresseValide(adresse)) throw new ErreurDemande('Adresse du contact invalide.');
}

async function appeler<T>(client: GoogleClient, method: string, url: string, body?: unknown) {
  try {
    return await client.request<T>(method, url, body);
  } catch (error) {
    if (error instanceof GoogleError && error.status === 403) {
      throw new GoogleError(REFUS, 403, true);
    }
    throw error;
  }
}

const ENTITES: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};
const decoder = (t: string) =>
  t.replace(/&(#\d{1,7}|[a-z]+);/g, (tout, nom: string) => {
    if (!nom.startsWith('#')) return ENTITES[nom] ?? tout;
    const code = Number(nom.slice(1));
    return code > 0 && code < 0x110000 ? String.fromCodePoint(code) : tout;
  });

type Message = {
  snippet?: string;
  internalDate?: string;
  payload?: { headers?: { name: string; value: string }[] };
};

export async function derniersMails(
  client: GoogleClient,
  adresse: string,
  max = 5,
): Promise<Mail[]> {
  exiger(adresse);
  const q = new URLSearchParams({
    q: `from:${adresse} OR to:${adresse}`,
    maxResults: String(max),
  });
  const liste = await appeler<{ messages?: { id: string }[] }>(
    client,
    'GET',
    `${BASE}/messages?${q.toString()}`,
  );
  const mails: Mail[] = [];
  for (const { id } of liste.messages ?? []) {
    const m = await appeler<Message>(
      client,
      'GET',
      `${BASE}/messages/${encodeURIComponent(id)}?format=metadata&metadataHeaders=From&metadataHeaders=Subject`,
    );
    const entete = (nom: string) =>
      m.payload?.headers?.find((h) => h.name.toLowerCase() === nom)?.value ?? '';
    mails.push({
      date: new Date(Number(m.internalDate ?? 0)).toISOString(),
      de: entete('from'),
      objet: entete('subject'),
      extrait: decoder(m.snippet ?? ''),
    });
  }
  return mails;
}

// RFC 2047: encoded words of at most 75 characters, cut between characters.
function encoderObjet(objet: string): string {
  const morceaux = [''];
  for (const c of objet) {
    if (Buffer.byteLength(morceaux.at(-1)! + c) > 42) morceaux.push('');
    morceaux[morceaux.length - 1] += c;
  }
  return morceaux.map((m) => `=?UTF-8?B?${Buffer.from(m).toString('base64')}?=`).join('\r\n ');
}

export async function creerBrouillon(
  client: GoogleClient,
  m: { a: string; objet: string; corps: string },
): Promise<{ id: string }> {
  exiger(m.a);
  if (/[\r\n]/.test(m.objet)) throw new ErreurDemande('L’objet tient sur une seule ligne.');
  const corps = Buffer.from(m.corps.replace(/\r\n|\r|\n/g, '\r\n')).toString('base64');
  const message = [
    `To: ${m.a}`,
    `Subject: ${encoderObjet(m.objet)}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    corps.replace(/.{76}/g, '$&\r\n'),
  ].join('\r\n');
  const r = await appeler<{ id: string }>(client, 'POST', `${BASE}/drafts`, {
    message: { raw: Buffer.from(message).toString('base64url') },
  });
  return { id: r.id };
}
