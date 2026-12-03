/**
 * Bloqueios de personagem e mapa (2026-12-03): no começo só a Capivara no
 * primeiro mapa; personagem abre por conquista, mapa abre vencendo o anterior.
 */
import { describe, expect, it } from 'vitest';
import { gameData } from '../data/tables';
import type { MetaStorage, RunRecord } from './metaStore';
import { createMetaStore } from './metaStore';

function fakeStorage(): MetaStorage {
  const map = new Map<string, string>();
  return { getItem: (key) => map.get(key) ?? null, setItem: (key, value) => void map.set(key, value) };
}

function run(overrides: Partial<RunRecord>): RunRecord {
  return {
    characterId: 'capivara',
    mapId: 'cidade',
    timeSec: 30,
    level: 1,
    died: true,
    bananasEarned: 0,
    killsByType: gameData.enemyTypes.map(() => 0),
    cardsEarned: gameData.enemyTypes.map(() => 0),
    ...overrides,
  };
}

describe('bloqueios de personagem e mapa', () => {
  it('cofre novo: só a Capivara e só a Avenida', () => {
    const meta = createMetaStore(gameData, fakeStorage());
    expect(meta.characterLock('capivara')).toBeNull();
    expect(meta.characterLock('carteiro')?.id).toBe('carteira-assinada');
    expect(meta.characterLock('churrasqueiro')?.id).toBe('carvao-em-brasa');
    expect(meta.mapLock('cidade')).toBeNull();
    expect(meta.mapLock('feira')?.id).toBe('cidade');
    expect(meta.mapLock('rio')?.id).toBe('feira');
  });

  it('sobreviver 3 minutos libera o Carteiro (e só ele)', () => {
    const meta = createMetaStore(gameData, fakeStorage());
    meta.recordRun(run({ timeSec: 179 }));
    expect(meta.characterLock('carteiro')).not.toBeNull();
    const outcome = meta.recordRun(run({ timeSec: 180 }));
    expect(outcome.newAchievements.map((def) => def.id)).toContain('carteira-assinada');
    expect(meta.characterLock('carteiro')).toBeNull();
    expect(meta.characterLock('churrasqueiro')).not.toBeNull();
  });

  it('3 elites abatidos, somados entre runs, liberam o Churrasqueiro', () => {
    const storage = fakeStorage();
    const meta = createMetaStore(gameData, storage);
    meta.recordRun(run({ eliteKills: 2 }));
    expect(meta.characterLock('churrasqueiro')).not.toBeNull();
    meta.recordRun(run({ eliteKills: 1 }));
    expect(meta.characterLock('churrasqueiro')).toBeNull();
    // Persiste: um cofre recarregado continua com ele liberado.
    expect(createMetaStore(gameData, storage).characterLock('churrasqueiro')).toBeNull();
  });

  it('vencer um mapa abre o seguinte; morrer nele não', () => {
    const storage = fakeStorage();
    const meta = createMetaStore(gameData, storage);
    meta.recordRun(run({ timeSec: 590, won: false }));
    expect(meta.mapLock('feira')).not.toBeNull();
    meta.recordRun(run({ timeSec: 620, died: false, won: true }));
    expect(meta.hasWonMap('cidade')).toBe(true);
    expect(meta.mapLock('feira')).toBeNull();
    expect(meta.mapLock('rio')?.id).toBe('feira');
    meta.recordRun(run({ mapId: 'feira', died: false, won: true }));
    expect(meta.mapLock('rio')).toBeNull();
    expect(createMetaStore(gameData, storage).mapLock('rio')).toBeNull();
  });

  it('unlockEverything abre tudo na sessão sem gravar no cofre', () => {
    const storage = fakeStorage();
    const meta = createMetaStore(gameData, storage);
    meta.unlockEverything();
    expect(meta.characterLock('churrasqueiro')).toBeNull();
    expect(meta.mapLock('rio')).toBeNull();
    expect(createMetaStore(gameData, storage).mapLock('rio')).not.toBeNull();
  });
});
