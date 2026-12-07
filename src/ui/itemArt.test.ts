import { describe, expect, it } from 'vitest';
import { gameData } from '../data/tables';
import { artSvg, hasArt } from './itemArt';

/**
 * Item novo na tabela sem desenho cairia no emoji de fallback sem ninguém
 * notar — este teste é o aviso.
 */
describe('arte dos itens', () => {
  const groups: Record<string, readonly { id: string }[]> = {
    melhorias: gameData.upgrades,
    relíquias: gameData.relics,
    fusões: gameData.evolutions,
    maldições: gameData.curses,
    'propostas do orelhão': gameData.orelhaoOffers,
    talentos: gameData.talents,
    maestria: gameData.mastery.flatMap((tree) => tree.branches.flatMap((branch) => branch.nodes)),
  };

  for (const [name, defs] of Object.entries(groups)) {
    it(`${name}: todo id tem desenho próprio`, () => {
      expect(defs.length).toBeGreaterThan(0);
      const missing = defs.filter((def) => !hasArt(def.id)).map((def) => def.id);
      expect(missing).toEqual([]);
    });
  }

  it('habilidades e miudezas da HUD têm desenho', () => {
    for (const id of ['mordida', 'cartas', 'fumaca', 'esquiva', 'banana', 'caixote', 'raspadinha', 'figurinha']) {
      expect(hasArt(id), id).toBe(true);
    }
  });

  it('gera SVG bem formado e determinístico', () => {
    const svg = artSvg('cafe', 'passiva');
    expect(svg).toMatch(/^<svg [^>]*viewBox="0 0 48 48"/);
    expect(svg).toBe(artSvg('cafe', 'passiva'));
    expect(svg).not.toContain('NaN');
    expect(svg).not.toContain('#f0f');
    expect(artSvg('nao-existe')).toBeNull();
  });
});
