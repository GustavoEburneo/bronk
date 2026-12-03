import type { World } from '../world';
import { applyFlatHit, beginHitBatch, emitHitBatch } from '../combat';
import { enemyRadius } from '../enemyRank';
import { EnemyState } from '../enemyState';

/**
 * CENÁRIO COMO ARMA (2026-12-03): botijões do mapa. Encostar acende o pavio
 * (`fuseSec`); a explosão dá `damage` fixo em todo inimigo no raio — abate
 * vale normal (XP, bananas, figurinha), então arrastar a horda até um botijão
 * é a jogada. Não fere o jogador. Depois de `respawnSec` o botijão volta.
 *
 * No-op EXATO em mapa sem botijão; não consome RNG nenhum.
 */
export function updateExplosives(world: World, dt: number): void {
  const list = world.explosives;
  if (list.length === 0) return;
  const config = world.data.explosives;
  const { player, enemies } = world;
  const trigger = config.triggerRadius + world.stats.playerRadius;
  const triggerSq = trigger * trigger;

  for (let n = 0; n < list.length; n++) {
    const barrel = list[n]!;
    if (barrel.state === 'ready') {
      const dx = barrel.x - player.x;
      const dz = barrel.z - player.z;
      if (dx * dx + dz * dz <= triggerSq) {
        barrel.state = 'fuse';
        barrel.timer = config.fuseSec;
      }
      continue;
    }

    barrel.timer -= dt;
    if (barrel.timer > 0) continue;

    if (barrel.state === 'cooldown') {
      barrel.state = 'ready';
      barrel.timer = 0;
      continue;
    }

    // Pavio no fim: explode.
    beginHitBatch();
    for (let i = 0; i < enemies.count; i++) {
      if (enemies.state[i] !== EnemyState.Chasing) continue;
      const reach = config.blastRadius + enemyRadius(world, i);
      const dx = enemies.posX[i]! - barrel.x;
      const dz = enemies.posZ[i]! - barrel.z;
      if (dx * dx + dz * dz > reach * reach) continue;
      applyFlatHit(world, i, config.damage);
    }
    emitHitBatch(world);
    barrel.state = 'cooldown';
    barrel.timer = config.respawnSec;
    barrel.blastTick = world.tickCount;
    world.explosions++;
  }
}
