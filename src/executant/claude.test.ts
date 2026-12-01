import { describe, expect, it } from 'vitest';
import {
  argumentsClaude,
  demanderClaude,
  environnement,
  refusConnexion,
  type Lancer,
} from './claude.js';

const demande = {
  systeme: 'Consigne fixe',
  entree: '{"texte":"SECRET fictif"}',
  schema: { type: 'object' },
};
const sortie = (v: object) =>
  JSON.stringify({ type: 'result', subtype: 'success', is_error: false, ...v });
const repondre =
  (code: number, texte: string): Lancer =>
  async () => ({ code, sortie: texte });

describe('appel de Claude', () => {
  it('lance Claude sans outil, connecteur, personnalisation ni mémoire de session', () => {
    expect(argumentsClaude({ ...demande, modele: null })).toEqual([
      '-p',
      '--safe-mode',
      '--tools',
      '',
      '--strict-mcp-config',
      '--no-session-persistence',
      '--output-format',
      'json',
      '--json-schema',
      '{"type":"object"}',
      '--system-prompt',
      'Consigne fixe',
    ]);
    expect(argumentsClaude({ ...demande, modele: 'sonnet' }).slice(-2)).toEqual([
      '--model',
      'sonnet',
    ]);
  });

  it('passe le texte par l’entrée standard, jamais par les arguments', async () => {
    let vu: { args: string[]; entree: string; delai: number } | null = null;
    const lancer: Lancer = async (args, entree, delai) => {
      vu = { args, entree, delai };
      return { code: 0, sortie: sortie({ structured_output: { resume: 'ok' } }) };
    };
    const r = await demanderClaude(demande, { lancer, modele: null });
    expect(r).toEqual({ resume: 'ok' });
    expect(vu!.entree).toBe(demande.entree);
    expect(vu!.args.join(' ')).not.toContain('SECRET');
    expect(vu!.delai).toBe(150_000);
  });

  it('lit une réponse rendue en texte', async () => {
    const lancer = repondre(0, sortie({ result: '{"resume":"ok"}' }));
    expect(await demanderClaude(demande, { lancer, modele: null })).toEqual({ resume: 'ok' });
  });

  it.each([
    [127, '', 'Claude Code est introuvable'],
    [124, '', 'pas répondu à temps'],
    [1, 'erreur avec SECRET', 'vérifiez que Claude Code est connecté'],
    [0, sortie({ is_error: true, result: 'SECRET' }), 'vérifiez que Claude Code est connecté'],
    [0, 'pas du JSON SECRET', 'inutilisable'],
    [0, sortie({ result: 'Voici : SECRET' }), 'inutilisable'],
  ])('dit ce qui s’est passé (code %i), sans le texte', async (code, texte, message) => {
    const erreur = await demanderClaude(demande, {
      lancer: repondre(code, texte),
      modele: null,
    }).then(
      () => null,
      (e: Error) => e.message,
    );
    expect(erreur).toContain(message);
    expect(erreur).not.toContain('SECRET');
  });

  it('ne transmet à Claude que les variables nécessaires', () => {
    const r = environnement({
      PATH: '/bin',
      HOME: '/h',
      USER: 'u',
      LANG: 'fr_FR.UTF-8',
      TMPDIR: '/t',
      CLAUDE_CONFIG_DIR: '/c',
      ANTHROPIC_API_KEY: 'change-me',
      ANTHROPIC_BASE_URL: 'http://ailleurs.example',
      ANTHROPIC_FOUNDRY_API_KEY: 'change-me',
      CLAUDE_CODE_USE_GATEWAY: '1',
      HTTPS_PROXY: 'http://ailleurs.example',
      HUBSPOT_ACCESS_TOKEN: 'change-me',
    });
    expect(Object.keys(r).sort()).toEqual([
      'CLAUDE_CONFIG_DIR',
      'HOME',
      'LANG',
      'PATH',
      'TMPDIR',
      'USER',
    ]);
  });

  const statut = (v: object) =>
    JSON.stringify({ loggedIn: true, authMethod: 'claude.ai', apiProvider: 'firstParty', ...v });

  it('accepte un abonnement connecté', () => {
    expect(refusConnexion(0, statut({}))).toBeNull();
  });
  it.each([
    [127, '', 'introuvable'],
    [1, statut({ loggedIn: false, authMethod: 'none' }), 'claude auth login'],
    [0, statut({ authMethod: 'api_key' }), 'abonnement'],
    [0, statut({ authMethod: 'apiKeyHelper' }), 'abonnement'],
    [0, statut({ apiProvider: 'bedrock' }), 'abonnement'],
    [0, 'illisible', 'claude auth login'],
  ])('refuse de démarrer (code %i)', (code, sortie, message) => {
    expect(refusConnexion(code, sortie)).toContain(message);
  });
});
