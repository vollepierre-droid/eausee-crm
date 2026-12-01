import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync('web/src/theme.css', 'utf8');
const regle = (selecteur: string) =>
  css.match(
    new RegExp(`(?:^|\\n)${selecteur.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{([^}]*)\\}`),
  )?.[1];

describe('cadrage de la fenêtre', () => {
  it('donne à la page des marges et une largeur maximale', () => {
    const main = regle('main');
    expect(main).toBeDefined();
    expect(main).toMatch(/max-width:\s*1440px/);
    expect(main).toMatch(/padding:\s*22px 24px/);
    expect(main).toMatch(/margin:\s*0 auto/);
  });

  it('laisse la page plein écran de la Secrétaire sans largeur maximale', () => {
    expect(regle('main.plein')).toMatch(/max-width:\s*none/);
  });
});
