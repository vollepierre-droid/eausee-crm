import { createHash, randomBytes } from 'node:crypto';
import { GoogleError } from './client.js';

// Read everything, write only in calendars the application created: the main one stays read only.
// Gmail: read the exchanges and write drafts. The code sends nothing (see envoi.test.ts).
export const PORTEES = [
  'https://www.googleapis.com/auth/calendar.readonly',
  'https://www.googleapis.com/auth/calendar.app.created',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.compose',
];

export const URL_JETON = 'https://oauth2.googleapis.com/token';

export const alea = () => randomBytes(32).toString('base64url');
export const defiDe = (verificateur: string) =>
  createHash('sha256').update(verificateur).digest('base64url');

export function adresseAutorisation(e: {
  clientId: string;
  retour: string;
  etat: string;
  defi: string;
}): string {
  const q = new URLSearchParams({
    client_id: e.clientId,
    redirect_uri: e.retour,
    response_type: 'code',
    scope: PORTEES.join(' '),
    access_type: 'offline',
    prompt: 'consent',
    state: e.etat,
    code_challenge: e.defi,
    code_challenge_method: 'S256',
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q.toString()}`;
}

export async function echangerCode(e: {
  clientId: string;
  clientSecret: string;
  code: string;
  retour: string;
  verificateur: string;
  fetch?: typeof fetch;
}): Promise<string> {
  const reponse = await (e.fetch ?? fetch)(URL_JETON, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: e.clientId,
      client_secret: e.clientSecret,
      code: e.code,
      redirect_uri: e.retour,
      code_verifier: e.verificateur,
    }).toString(),
    signal: AbortSignal.timeout(30_000),
  });
  const corps = (await reponse.json().catch(() => null)) as { refresh_token?: string } | null;
  if (!reponse.ok || !corps?.refresh_token) {
    throw new GoogleError(
      `Google a refusé la connexion (${reponse.status}).`,
      reponse.status,
      true,
    );
  }
  return corps.refresh_token;
}
