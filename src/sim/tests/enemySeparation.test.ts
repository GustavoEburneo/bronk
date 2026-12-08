import { describe, expect, it } from 'vitest';
import { EnemyState } from '../enemyState';
import { enemyRadius } from '../enemyRank';
import { allocEnemy } from '../pool';
import { cloneGameData, makeTestWorld, runTicks } from './helpers';

describe('colisão entre inimigos', () => {
  it('inimigos empilhados no mesmo ponto se espalham em vez de andar em fila', () => {
    const data = cloneGameData();
    data.spawn.baseRatePerSec = 0;
    data.spawn.rateGrowthPerMinute = 0;
    for (const type of data.enemyTypes) type.maxHp = 1e6;
    const world = makeTestWorld({ data, seed: 3 });
    const { enemies } = world;

    const stacked = 12;
    for (let n = 0; n < stacked; n++) {
      const i = allocEnemy(enemies);
      enemies.posX[i] = 20;
      enemies.posZ[i] = 0;
      enemies.prevX[i] = 20;
      enemies.prevZ[i] = 0;
      enemies.hp[i] = 1e6;
      enemies.typeIndex[i] = 0;
      enemies.state[i] = EnemyState.Chasing;
    }

    runTicks(world, 120); // 2 s perseguindo o player na origem
    expect(enemies.count).toBe(stacked);

    // Folga: a correção é suave (pushPerTick) e todos convergem para o player.
    const tolerance = 0.6;
    for (let i = 0; i < stacked; i++) {
      for (let j = i + 1; j < stacked; j++) {
        const distance = Math.hypot(
          enemies.posX[j]! - enemies.posX[i]!,
          enemies.posZ[j]! - enemies.posZ[i]!,
        );
        const minDistance =
          (enemyRadius(world, i) + enemyRadius(world, j)) * data.enemies.separation.radiusScale;
        expect(distance).toBeGreaterThan(minDistance * tolerance);
      }
    }
  });
});
