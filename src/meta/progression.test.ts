import { describe, expect, it } from 'vitest';
import { gameData } from '../data/tables';
import { masteryLevelFor, masteryNodes, masteryXpForRun } from '../data/mastery';
import { createEffectiveStats } from '../sim/stats';
import type { MetaStorage, RunRecord } from './metaStore';
import { createMetaStore } from './metaStore';

function memoryStorage(): MetaStorage & { dump(): string | null } {
  let value: string | null = null;
  return {
    getItem: () => value,
    setItem: (_key, next) => {
      value = next;
    },
    dump: () => value,
  };
}

function run(overrides: Partial<RunRecord> = {}): RunRecord {
  return {
    characterId: 'capivara',
    mapId: 'cidade',
    timeSec: 120,
    level: 6,
    died: true,
    bananasEarned: 0,
    killsByType: gameData.enemyTypes.map(() => 0),
    cardsEarned: gameData.enemyTypes.map(() => 0),
    ...overrides,
  };
}

function withKills(kills: number): number[] {
  const byType = gameData.enemyTypes.map(() => 0);
  byType[0] = kills;
  return byType;
}

describe('recordes por mapa', () => {
  it('a primeira run registra a marca sem anunciar recorde', () => {
    const meta = createMetaStore(gameData, memoryStorage());
    expect(meta.mapBest('cidade')).toBeNull();
    const outcome = meta.recordRun(run({ killsByType: withKills(40), maxCombo: 12 }));
    expect(outcome.newRecords).toEqual([]);
    expect(meta.mapBest('cidade')).toMatchObject({ timeSec: 120, kills: 40, level: 6, combo: 12 });
  });

  it('só o que melhorou vira recorde, e persiste', () => {
    const storage = memoryStorage();
    const meta = createMetaStore(gameData, storage);
    meta.recordRun(run({ killsByType: withKills(40), maxCombo: 12 }));
    const outcome = meta.recordRun(run({ timeSec: 200, killsByType: withKills(10), maxCombo: 5 }));
    expect(outcome.newRecords).toEqual(['⏱️ maior tempo']);
    const reloaded = createMetaStore(gameData, storage);
    expect(reloaded.mapBest('cidade')).toMatchObject({ timeSec: 200, kills: 40, combo: 12 });
    expect(reloaded.mapBest('feira')).toBeNull();
  });

  it('vitória conta e guarda a mais rápida', () => {
    const meta = createMetaStore(gameData, memoryStorage());
    meta.recordRun(run({ timeSec: 640, won: true, died: false }));
    const outcome = meta.recordRun(run({ timeSec: 610, won: true, died: false }));
    expect(meta.mapBest('cidade')).toMatchObject({ wins: 2, fastestWinSec: 610 });
    expect(outcome.newRecords).toContain('🏆 vitória mais rápida');
  });
});

describe('próxima meta', () => {
  it('a conquista que libera personagem vem primeiro, com o quanto faltou na run', () => {
    const meta = createMetaStore(gameData, memoryStorage());
    const goals = meta.nextGoals({ kills: 30, timeSec: 140, level: 5, died: true }, 2);
    expect(goals).toHaveLength(2);
    expect(goals[0]!.def.id).toBe('carteira-assinada');
    expect(goals[0]!.goal).toEqual({ current: 140, target: 180, isTime: true });
  });

  it('conquista já desbloqueada não aparece', () => {
    const meta = createMetaStore(gameData, memoryStorage());
    meta.recordRun(run({ timeSec: 200 }));
    expect(meta.isUnlocked('carteira-assinada')).toBe(true);
    const ids = meta.nextGoals(null, 50).map((entry) => entry.def.id);
    expect(ids).not.toContain('carteira-assinada');
    expect(ids).not.toContain('estreia');
  });
});

describe('árvore de habilidades', () => {
  it('curva de nível: XP total vira nível e resto', () => {
    expect(masteryLevelFor(0)).toMatchObject({ level: 1, xpIntoLevel: 0 });
    const two = masteryLevelFor(masteryLevelFor(0).xpToNext);
    expect(two).toMatchObject({ level: 2, xpIntoLevel: 0 });
    expect(masteryXpForRun(90, 50, true)).toBeGreaterThan(masteryXpForRun(90, 50, false));
  });

  it('a run rende XP ao personagem jogado — menos no desafio do dia', () => {
    const meta = createMetaStore(gameData, memoryStorage());
    const outcome = meta.recordRun(run({ timeSec: 300, killsByType: withKills(200) }));
    expect(outcome.masteryXp).toBe(masteryXpForRun(300, 200, false));
    expect(outcome.masteryLevelsGained).toBeGreaterThan(0);
    expect(meta.masteryStatus('capivara').pointsFree).toBe(outcome.masteryLevelsGained);
    expect(meta.masteryStatus('carteiro').level).toBe(1);

    const daily = meta.recordRun(run({ timeSec: 300, daily: true }));
    expect(daily.masteryXp).toBe(0);
  });

  it('nó exige ponto livre e o anterior do ramo no máximo', () => {
    const storage = memoryStorage();
    const meta = createMetaStore(gameData, storage);
    const tree = meta.masteryTree('capivara')!;
    const [first, second] = tree.branches[0]!.nodes;
    expect(meta.masteryBlock('capivara', first!.id)).toBe('no-points');
    expect(meta.buyMasteryNode('capivara', first!.id)).toBe(false);

    meta.creditMasteryXp('capivara', 100000);
    expect(meta.masteryBlock('capivara', second!.id)).toBe('locked');
    for (let n = 0; n < first!.maxRank; n++) {
      expect(meta.buyMasteryNode('capivara', first!.id)).toBe(true);
    }
    expect(meta.masteryBlock('capivara', first!.id)).toBe('maxed');
    expect(meta.masteryBlock('capivara', second!.id)).toBeNull();

    // Persistiu, e vira fonte de stat da partida.
    const reloaded = createMetaStore(gameData, storage);
    expect(reloaded.masteryRank('capivara', first!.id)).toBe(first!.maxRank);
    const sources = reloaded.masterySources('capivara');
    expect(sources).toEqual([{ effect: first!.effect, count: first!.maxRank }]);
    const character = gameData.characters.find((def) => def.id === 'capivara')!;
    const zero = gameData.upgrades.map(() => 0);
    const plain = createEffectiveStats(gameData, character, zero, []);
    const boosted = createEffectiveStats(gameData, character, zero, [], sources);
    expect(boosted.abilityDamage).toBeGreaterThan(plain.abilityDamage);
  });

  it('redistribuir devolve os pontos', () => {
    const meta = createMetaStore(gameData, memoryStorage());
    meta.creditMasteryXp('capivara', 100000);
    const node = masteryNodes(meta.masteryTree('capivara')!)[0]!;
    meta.buyMasteryNode('capivara', node.id);
    const spent = meta.masteryStatus('capivara');
    meta.resetMastery('capivara');
    expect(meta.masteryStatus('capivara').pointsFree).toBe(spent.pointsFree + 1);
    expect(meta.masterySources('capivara')).toEqual([]);
  });

  it('cofre com mais pontos gastos do que o nível permite perde o excedente', () => {
    const storage = memoryStorage();
    const node = masteryNodes(gameData.mastery[0]!)[0]!;
    storage.setItem(
      'bronk.meta.v1',
      JSON.stringify({ mastery: { capivara: { xp: 0, ranks: { [node.id]: 3 } } } }),
    );
    const meta = createMetaStore(gameData, storage);
    expect(meta.masteryRank('capivara', node.id)).toBe(0);
  });
});
