import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const DELAI_MS = 150_000;
const SORTIE_MAX = 2_000_000;
const INUTILISABLE = 'La réponse de Claude est inutilisable.';

export type Lancer = (
  args: string[],
  entree: string,
  delaiMs: number,
) => Promise<{ code: number; sortie: string }>;
export type Question = { systeme: string; entree: string; schema: object };

// One answer, nothing else: no tool, connector, skill, hook, project file or saved session.
export function argumentsClaude(e: {
  systeme: string;
  schema: object;
  modele: string | null;
}): string[] {
  return [
    '-p',
    '--safe-mode',
    '--tools',
    '',
    '--strict-mcp-config',
    '--no-session-persistence',
    '--output-format',
    'json',
    '--json-schema',
    JSON.stringify(e.schema),
    '--system-prompt',
    e.systeme,
    ...(e.modele ? ['--model', e.modele] : []),
  ];
}

// The subscription only: a key left in the environment would bill by use without saying so.
const RETIREES = [
  'ANTHROPIC_API_KEY',
  'ANTHROPIC_AUTH_TOKEN',
  'ANTHROPIC_BASE_URL',
  'CLAUDE_CODE_USE_BEDROCK',
  'CLAUDE_CODE_USE_VERTEX',
  'CLAUDE_CODE_USE_FOUNDRY',
];
export const environnement = (env: NodeJS.ProcessEnv): NodeJS.ProcessEnv =>
  Object.fromEntries(Object.entries(env).filter(([nom]) => !RETIREES.includes(nom)));

export const lancerClaude: Lancer = (args, entree, delaiMs) =>
  new Promise((resolve) => {
    // An empty folder: there is nothing around to read.
    const dossier = mkdtempSync(join(tmpdir(), 'executant-'));
    const enfant = spawn('claude', args, {
      cwd: dossier,
      env: environnement(process.env),
      stdio: ['pipe', 'pipe', 'ignore'],
    });
    let sortie = '';
    let depasse = false;
    const minuteur = setTimeout(() => {
      depasse = true;
      enfant.kill('SIGKILL');
    }, delaiMs);
    const finir = (code: number) => {
      clearTimeout(minuteur);
      rmSync(dossier, { recursive: true, force: true });
      resolve({ code, sortie });
    };
    enfant.stdout.setEncoding('utf8');
    enfant.stdout.on('data', (morceau: string) => {
      if (sortie.length < SORTIE_MAX) sortie += morceau;
    });
    enfant.on('error', () => finir(127));
    enfant.on('close', (code) => finir(depasse ? 124 : (code ?? 1)));
    // A process gone before reading its input must not stop the program.
    enfant.stdin.on('error', () => {});
    enfant.stdin.end(entree);
  });

function lire(texte: string): unknown {
  try {
    return JSON.parse(texte);
  } catch {
    // The cause would quote the text: it is left out.
    throw new Error(INUTILISABLE);
  }
}

export async function demanderClaude(
  d: Question,
  o: { lancer: Lancer; modele: string | null; delaiMs?: number },
): Promise<unknown> {
  const { code, sortie } = await o.lancer(
    argumentsClaude({ ...d, modele: o.modele }),
    d.entree,
    o.delaiMs ?? DELAI_MS,
  );
  if (code === 127) throw new Error('Claude Code est introuvable sur ce Mac.');
  if (code === 124) throw new Error('Claude n’a pas répondu à temps.');
  const echec = `Claude a échoué : vérifiez que Claude Code est connecté (code ${code}).`;
  if (code !== 0) throw new Error(echec);
  const r = lire(sortie) as { is_error?: boolean; structured_output?: unknown; result?: string };
  if (r?.is_error) throw new Error(echec);
  if (r?.structured_output !== undefined) return r.structured_output;
  return lire(r?.result ?? '');
}
