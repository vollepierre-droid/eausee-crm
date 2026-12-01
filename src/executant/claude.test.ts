import { describe, expect, it } from 'vitest';
import { argumentsClaude, demanderClaude, environnement, type Lancer } from './claude.js';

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

  it('retire ce qui ferait facturer à l’usage ou détournerait l’appel', () => {
    const r = environnement({
      PATH: '/bin',
      HOME: '/h',
      ANTHROPIC_API_KEY: 'change-me',
      ANTHROPIC_AUTH_TOKEN: 'change-me',
      ANTHROPIC_BASE_URL: 'http://ailleurs.example',
      CLAUDE_CODE_USE_BEDROCK: '1',
      CLAUDE_CODE_USE_VERTEX: '1',
      CLAUDE_CODE_USE_FOUNDRY: '1',
    });
    expect(r).toEqual({ PATH: '/bin', HOME: '/h' });
  });
});
