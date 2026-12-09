import { clampSym } from '../../core/math';
import type { World } from '../world';
import { EnemyState } from '../enemyState';
import { allocOrb, freeEnemy } from '../pool';
import { EnemyRank, enemyRadius, rankXpMult } from '../enemyRank';
import {
  DROP_CLEARANCE,
  OBSTACLE_MAX_ENEMY_RADIUS,
  pushOutOfObstacles,
  pushed,
  spotOutsideObstacles,
} from '../obstacles';

/**
 * Abaixo desta distância ao alvo (u) o inimigo não se move nem re-mira:
 * normalizar um vetor tão curto faria a direção tremer.
 */
const MIN_STEER_DISTANCE = 1e-4;

/**
 * Cenário sólido (2026-12-03): inimigo PEQUENO de chão contorna prédio, árvore
 * e lago. Os grandes (raio do tipo acima de `OBSTACLE_MAX_ENEMY_RADIUS`),
 * elites e chefe atropelam — ver o porquê em sim/obstacles.ts. Voadores
 * (`flyby`) nem chamam isto.
 */
function collideWithScenery(world: World, i: number, typeRadius: number): void {
  if (typeRadius > OBSTACLE_MAX_ENEMY_RADIUS) return;
  const { enemies } = world;
  if (enemies.rank[i] !== EnemyRank.Normal) return;
  if (pushOutOfObstacles(world.obstacles, enemies.posX[i]!, enemies.posZ[i]!, typeRadius)) {
    enemies.posX[i] = pushed.x;
    enemies.posZ[i] = pushed.z;
  }
}

/**
 * Avança a FSM de cada inimigo e move os que estão em Chasing. A FSM
 * Spawning → Chasing → Dying é a MESMA para todos os comportamentos; o
 * `behavior.kind` do tipo só muda o movimento e a regra de despawn (switch
 * exaustivo com `never`: comportamento novo sem caso não compila). Durações e
 * stats saem de `data.enemyTypes[typeIndex]`. Remoções usam swap-remove, por
 * isso a iteração é reversa: o slot que entra no lugar do removido já foi
 * processado neste tick.
 */
export function updateEnemyAI(world: World, dt: number): void {
  const { enemies, player, data } = world;
  const types = data.enemyTypes;
  // Contrato "Cobrança" acelera os inimigos; fora dele é 1 (x * 1 é exato).
  const speedMult = world.mods.enemySpeed;

  for (let i = enemies.count - 1; i >= 0; i--) {
    enemies.stateTime[i] = enemies.stateTime[i]! + dt;
    const state = enemies.state[i]!;
    const type = types[enemies.typeIndex[i]!]!;

    if (state === EnemyState.Spawning) {
      if (enemies.stateTime[i]! >= type.spawnStateDuration) {
        enemies.state[i] = EnemyState.Chasing;
        enemies.stateTime[i] = 0;
      }
    } else if (state === EnemyState.Chasing) {
      const behavior = type.behavior;
      switch (behavior.kind) {
        case 'chase': {
          const dx = player.x - enemies.posX[i]!;
          const dz = player.z - enemies.posZ[i]!;
          const dist = Math.hypot(dx, dz);
          if (dist > MIN_STEER_DISTANCE) {
            const step = type.moveSpeed * speedMult * dt;
            enemies.posX[i] = enemies.posX[i]! + (dx / dist) * step;
            enemies.posZ[i] = enemies.posZ[i]! + (dz / dist) * step;
          }
          collideWithScenery(world, i, type.radius);
          break;
        }
        case 'investida': {
          // Ciclo mira→arrancada derivado de stateTime (zero estado novo no
          // pool): durante o windup fica PARADO re-mirando o player (dir é o
          // telegraph — o render encara a direção); depois arranca reto em
          // moveSpeed na direção congelada. Knockback desloca a posição mas
          // não toca em dir (mesma regra do flyby).
          const cycle = behavior.windup + behavior.chargeTime;
          const phase = enemies.stateTime[i]! % cycle;
          if (phase < behavior.windup) {
            const dx = player.x - enemies.posX[i]!;
            const dz = player.z - enemies.posZ[i]!;
            const dist = Math.hypot(dx, dz);
            if (dist > MIN_STEER_DISTANCE) {
              enemies.dirX[i] = dx / dist;
              enemies.dirZ[i] = dz / dist;
            }
          } else {
            // Clamp na arena (como spawn/knockback): a arrancada é reta e
            // passaria da borda; parar nela é o comportamento desejado.
            const step = type.moveSpeed * speedMult * dt;
            const limit = world.arenaHalfSize - enemyRadius(world, i);
            enemies.posX[i] = clampSym(enemies.posX[i]! + enemies.dirX[i]! * step, limit);
            enemies.posZ[i] = clampSym(enemies.posZ[i]! + enemies.dirZ[i]! * step, limit);
            collideWithScenery(world, i, type.radius);
          }
          break;
        }
        case 'flyby': {
          // Voa reto na direção gravada no spawn; nunca vira.
          const step = type.moveSpeed * speedMult * dt;
          const x = enemies.posX[i]! + enemies.dirX[i]! * step;
          const z = enemies.posZ[i]! + enemies.dirZ[i]! * step;
          enemies.posX[i] = x;
          enemies.posZ[i] = z;

          // Despawn SILENCIOSO (sem Dying, sem evento, sem orbe): além de
          // despawnRadius do CENTRO da arena E se afastando dele (dir·pos > 0
          // — perto da borda o pombo pode nascer já além do raio voando para
          // dentro), ou após despawnAfter de voo (stateTime em Chasing).
          const movingOutward = enemies.dirX[i]! * x + enemies.dirZ[i]! * z > 0;
          const beyondRadius =
            x * x + z * z > behavior.despawnRadius * behavior.despawnRadius;
          if ((beyondRadius && movingOutward) || enemies.stateTime[i]! > behavior.despawnAfter) {
            freeEnemy(enemies, i);
          }
          break;
        }
        default: {
          // Exaustividade em tempo de compilação: kind novo sem caso não compila.
          const unhandled: never = behavior;
          throw new Error(`comportamento sem caso: ${JSON.stringify(unhandled)}`);
        }
      }
    } else {
      // Dying: inerte; ao expirar dropa orbe (XP do tipo) e sai do pool.
      if (enemies.stateTime[i]! >= type.dyingStateDuration) {
        dropXpOrb(world, i, type.xpValue);
        freeEnemy(enemies, i);
      }
    }
  }
}

/**
 * Orbe de XP do inimigo `i` que acabou de morrer. Quem atravessa o cenário
 * pode morrer dentro de um prédio: o orbe sai para a borda do obstáculo, ao
 * alcance do jogador. Elite e mini-chefe rendem mais XP (`rankXpMult`). Pool
 * de orbes cheio: o orbe se perde, sem erro.
 */
function dropXpOrb(world: World, i: number, typeXpValue: number): void {
  const { enemies, orbs } = world;
  const orbIndex = allocOrb(orbs);
  if (orbIndex < 0) return;
  const spot = spotOutsideObstacles(
    world.obstacles,
    enemies.posX[i]!,
    enemies.posZ[i]!,
    DROP_CLEARANCE,
  );
  const orbX = spot.x;
  const orbZ = spot.z;
  orbs.posX[orbIndex] = orbX;
  orbs.posZ[orbIndex] = orbZ;
  orbs.prevX[orbIndex] = orbX;
  orbs.prevZ[orbIndex] = orbZ;
  orbs.xpValue[orbIndex] = typeXpValue * rankXpMult(world, enemies.rank[i]);
}
