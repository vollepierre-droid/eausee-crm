import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const page = readFileSync('web/index.html', 'utf8');
const lien = (rel: string) =>
  new RegExp(`<link rel="${rel}"[^>]*href="/([^"]+)"`).exec(page)?.[1] ?? '';
// A PNG states its width and height right after its signature.
const taille = (fichier: string) => {
  const png = readFileSync(`web/public/${fichier}`);
  return `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`;
};

describe('icône de l’application', () => {
  it('donne à l’onglet et au Dock les icônes EAUSEE', () => {
    expect(taille(lien('icon'))).toBe('64x64');
    expect(taille(lien('apple-touch-icon'))).toBe('180x180');
  });

  it('décrit une application installable avec ses deux tailles', () => {
    const manifeste = JSON.parse(readFileSync(`web/public/${lien('manifest')}`, 'utf8')) as {
      name: string;
      start_url: string;
      display: string;
      icons: { src: string; sizes: string }[];
    };
    expect(manifeste).toMatchObject({
      name: 'CRM EAUSEE',
      start_url: '/',
      display: 'standalone',
    });
    expect(manifeste.icons.map((i) => i.sizes)).toEqual(['192x192', '512x512']);
    for (const i of manifeste.icons) expect(taille(i.src.slice(1))).toBe(i.sizes);
  });
});
