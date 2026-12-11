/**
 * VAGAS DA BUILD (2026-12-09): 3 armas e 3 passivas diferentes por run, até
 * `BUILD_SLOTS_MAX` de cada com os talentos de vaga. Nível de arma e stack de
 * passiva em mãos não ocupam vaga nova.
 */
import { describe, expect, it } from 'vitest';
import type { GameData } from '../../data/tables';
import {
  BUILD_SLOTS_MAX,
  PASSIVE_SLOTS_BASE,
  WEAPON_SLOTS_BASE,
  isPassiveUpgrade,
} from '../../data/upgrades';
import { openScratchCard } from '../scratchCard';
import { applyUpgradesById, findUpgradeIndex } from '../upgrades';
import type { World } from '../world';
import { cloneGameData, disableSpawn, makeTestWorld, runTicks } from './helpers';

const THREE_PASSIVES = ['pimenta', 'bocao', 'cafe'];

/** Ranks zerados com o talento `id` em `rank`. */
function ranksWith(data: GameData, id: string, rank: number): number[] {
  const index = data.talents.findIndex((def) => def.id === id);
  if (index < 0) throw new Error(`talento desconhecido no teste: ${id}`);
  const ranks = new Array<number>(data.talents.length).fill(0);
  ranks[index] = rank;
  return ranks;
}

function ownedPassiveIds(world: World): string[] {
  return world.data.upgrades
    .filter((def, i) => isPassiveUpgrade(def) && world.upgradeStacks[i]! > 0)
    .map((def) => def.id);
}

describe('vagas da build', () => {
  it('sem talento a run começa com 3 vagas de arma e 3 de passiva', () => {
    const world = makeTestWorld();
    expect(world.stats.weaponSlots).toBe(WEAPON_SLOTS_BASE);
    expect(world.stats.passiveSlots).toBe(PASSIVE_SLOTS_BASE);
  });

  it('a 4ª passiva diferente não cabe; stack de passiva em mãos continua valendo', () => {
    const world = makeTestWorld();
    applyUpgradesById(world, THREE_PASSIVES);
    expect(() => applyUpgradesById(world, ['chinelo'])).toThrow(/vagas de passiva/);
    applyUpgradesById(world, ['pimenta']);
    expect(world.upgradeStacks[findUpgradeIndex(world.data, 'pimenta')]).toBe(2);
  });

  it('arma e nível de arma não ocupam vaga de passiva; acessório de arma ocupa', () => {
    const world = makeTestWorld();
    applyUpgradesById(world, ['peao', 'peao', 'rojao', 'pimenta', 'bocao']);
    expect(ownedPassiveIds(world)).toHaveLength(2);
    applyUpgradesById(world, ['pilha']);
    expect(() => applyUpgradesById(world, ['fermento'])).toThrow(/vagas de passiva/);
  });

  it('com as vagas cheias o Panfleto só oferece stack de passiva em mãos', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const world = makeTestWorld({ seed, data: disableSpawn(cloneGameData()) });
      applyUpgradesById(world, THREE_PASSIVES);
      world.pendingLevelUps = 1;
      runTicks(world, 1);
      for (const index of world.upgradeChoice!.options) {
        const def = world.data.upgrades[index]!;
        if (isPassiveUpgrade(def)) expect(THREE_PASSIVES).toContain(def.id);
      }
    }
  });

  it('a raspadinha nunca estoura as vagas de passiva (prêmios do mesmo cartão contam)', () => {
    for (let dropSeed = 1; dropSeed <= 40; dropSeed++) {
      const world = makeTestWorld({ dropSeed, data: disableSpawn(cloneGameData()) });
      applyUpgradesById(world, ['pimenta', 'bocao']);
      openScratchCard(world);
      const passives = new Set(['pimenta', 'bocao']);
      for (const index of world.scratchCard!.prizes) {
        const def = world.data.upgrades[index]!;
        if (isPassiveUpgrade(def)) passives.add(def.id);
      }
      expect(passives.size).toBeLessThanOrEqual(PASSIVE_SLOTS_BASE);
    }
  });

  it('cada nível dos talentos de vaga libera uma vaga, até o teto de 6', () => {
    const data = cloneGameData();
    const cases = [
      ['pochete', 'weaponSlots', WEAPON_SLOTS_BASE],
      ['mochila', 'passiveSlots', PASSIVE_SLOTS_BASE],
    ] as const;
    for (const [id, stat, base] of cases) {
      const talent = data.talents.find((def) => def.id === id);
      if (talent === undefined) throw new Error(`talento desconhecido no teste: ${id}`);
      const oneRank = makeTestWorld({ data, talentRanks: ranksWith(data, id, 1) });
      expect(oneRank.stats[stat]).toBe(base + 1);
      const maxed = makeTestWorld({ data, talentRanks: ranksWith(data, id, talent.maxRank) });
      expect(maxed.stats[stat]).toBe(BUILD_SLOTS_MAX);
    }
  });

  it('com a vaga comprada, a 4ª passiva e a 4ª arma cabem', () => {
    const data = cloneGameData();
    const passives = makeTestWorld({ data, talentRanks: ranksWith(data, 'mochila', 1) });
    applyUpgradesById(passives, [...THREE_PASSIVES, 'chinelo']);
    expect(ownedPassiveIds(passives)).toHaveLength(4);
    expect(() => applyUpgradesById(passives, ['ima'])).toThrow(/vagas de passiva/);

    const weapons = makeTestWorld({ data, talentRanks: ranksWith(data, 'pochete', 1) });
    applyUpgradesById(weapons, ['peao', 'rojao', 'capotao', 'gatoluz']);
    expect(() => applyUpgradesById(weapons, ['dende'])).toThrow(/vagas de arma/);
  });
});
