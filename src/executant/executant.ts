import { pathToFileURL } from 'node:url';
import {
  demanderClaude,
  lancerClaude,
  refusConnexion,
  type Lancer,
  type Question,
} from './claude.js';

// Runs on the Mac, outside the container: takes one waiting request, asks Claude, hands it back.
const PAUSE_MS = 3000;
const DEFAUT = 'http://127.0.0.1:4600';
const LOCAUX = new Set(['localhost', '127.0.0.1', '[::1]']);

export function adresseLocale(brut: string | undefined): string {
  const u = URL.parse(brut || DEFAUT);
  // The texts only travel on this Mac.
  if (!u || !LOCAUX.has(u.hostname)) {
    throw new Error('EXECUTANT_URL doit désigner ce Mac (localhost ou 127.0.0.1).');
  }
  return u.origin;
}

export async function tour(o: {
  base: string;
  fetch?: typeof fetch;
  lancer: Lancer;
  modele: string | null;
}): Promise<'rien' | 'rendue' | 'echec'> {
  const poster = async <T>(chemin: string, corps: object): Promise<T> => {
    const r = await (o.fetch ?? fetch)(`${o.base}/api/executant/${chemin}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(corps),
      signal: AbortSignal.timeout(30_000),
    });
    if (!r.ok) throw new Error(`L’application a répondu ${r.status}.`);
    return (await r.json()) as T;
  };
  const d = await poster<(Question & { id: string; version: number }) | null>('prendre', {});
  if (!d) return 'rien';
  const debut = Date.now();
  let retour: { proposition: unknown } | { erreur: string };
  try {
    retour = { proposition: await demanderClaude(d, o) };
  } catch (error) {
    retour = { erreur: error instanceof Error ? error.message : 'Claude a échoué.' };
  }
  await poster('rendre', { id: d.id, version: d.version, ...retour });
  const issue = 'erreur' in retour ? 'echec' : 'rendue';
  // Identifier, duration and outcome: never a word of the text.
  console.log(`${d.id} : ${issue} en ${Math.round((Date.now() - debut) / 1000)} s`);
  return issue;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const base = adresseLocale(process.env.EXECUTANT_URL);
  const modele = process.env.CLAUDE_MODELE || null;
  const statut = await lancerClaude(['auth', 'status'], '', 30_000);
  const refus = refusConnexion(statut.code, statut.sortie);
  if (refus) {
    console.error(refus);
    process.exit(1);
  }
  console.log(`Exécutant à l’écoute de ${base}. Arrêt : Ctrl+C.`);
  let coupee = false;
  for (;;) {
    try {
      await tour({ base, lancer: lancerClaude, modele });
      coupee = false;
    } catch (error) {
      if (!coupee) console.log(error instanceof Error ? error.message : error);
      coupee = true;
    }
    await new Promise((r) => setTimeout(r, PAUSE_MS));
  }
}
