import { clampSym } from '../../core/math';
import type { World } from '../world';
import { HitSource } from '../world';
import { beginHitBatch, applyFlatHit, emitHitBatch } from '../combat';
import { enemyRadius } from '../enemyRank';
import { EnemyState } from '../enemyState';
import { hitPlayer } from './contactDamage';

/**
 * "A cidade participa" (2026-12-03): o veículo do mapa atravessa a arena em
 * linha reta, telegrafado. Não há colisão de cenário — é só uma faixa que
 * fere quem estiver nela quando a FRENTE do veículo passa.
 *
 * Ciclo: `idle` → (relógio) → `warning` por `warnSec` (faixa marcada no chão,
 * passando pelo ponto onde o player ESTAVA) → `passing` até sair da arena →
 * `idle` com o próximo horário sorteado.
 *
 * - No-op EXATO em mapa sem `hazard` e antes do primeiro horário.
 * - Aleatoriedade só no `eventRng` (eixo, sentido e intervalo).
 * - Cada alvo é ferido UMA vez por passagem: quando a frente cruza a
 *   coordenada dele. Inimigos abatidos contam como abate normal (XP, bananas,
 *   figurinha) — atrair a horda para a faixa é a jogada.
 * - O pulo NÃO desvia (o veículo é alto); i-frames valem.
 */
export function updateHazards(world: World, dt: number): void {
  const config = world.hazardConfig;
  if (config === null) return;
  const hazard = world.hazard;

  if (hazard.state === 'idle') {
    if (world.time < hazard.nextAt) return;
    const rng = world.eventRng;
    hazard.axis = rng.next() < 0.5 ? 0 : 1;
    hazard.dir = rng.next() < 0.5 ? -1 : 1;
    // A faixa passa por onde o player está AGORA; sair dela é o desvio.
    const limit = world.arenaHalfSize - config.laneHalfWidth;
    const through = hazard.axis === 0 ? world.player.z : world.player.x;
    hazard.lane = clampSym(through, limit);
    hazard.timer = config.warnSec;
    hazard.state = 'warning';
    hazard.warnings++;
    return;
  }

  if (hazard.state === 'warning') {
    hazard.timer -= dt;
    if (hazard.timer > 0) return;
    hazard.state = 'passing';
    hazard.pos = -hazard.dir * (world.arenaHalfSize + config.length);
    hazard.prevPos = hazard.pos;
    return;
  }

  // passing: avança e fere o que a frente cruzou neste tick.
  const from = hazard.pos;
  const to = from + hazard.dir * config.speed * dt;
  hazard.prevPos = from;
  hazard.pos = to;
  const lo = Math.min(from, to);
  const hi = Math.max(from, to);
  const alongX = hazard.axis === 0;

  const { enemies, player } = world;
  beginHitBatch();
  for (let i = 0; i < enemies.count; i++) {
    if (enemies.state[i] !== EnemyState.Chasing) continue;
    const along = alongX ? enemies.posX[i]! : enemies.posZ[i]!;
    if (along <= lo || along > hi) continue;
    const across = (alongX ? enemies.posZ[i]! : enemies.posX[i]!) - hazard.lane;
    const reach = config.laneHalfWidth + enemyRadius(world, i);
    if (across > reach || across < -reach) continue;
    applyFlatHit(world, i, config.enemyDamage);
  }
  emitHitBatch(world);

  const playerAlong = alongX ? player.x : player.z;
  if (playerAlong > lo && playerAlong <= hi && player.invulnTimer <= 0) {
    const across = (alongX ? player.z : player.x) - hazard.lane;
    const reach = config.laneHalfWidth + world.stats.playerRadius;
    if (across <= reach && across >= -reach) hitPlayer(world, config.playerDamage, HitSource.Hazard);
  }

  if (to * hazard.dir > world.arenaHalfSize + config.length) {
    hazard.state = 'idle';
    hazard.passes++;
    hazard.nextAt =
      world.time + config.minGapSec + world.eventRng.next() * (config.maxGapSec - config.minGapSec);
  }
}
