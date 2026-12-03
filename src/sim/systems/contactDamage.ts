import type { World } from '../world';
import { HitSource } from '../world';
import { EnemyState } from '../enemyState';
import { CONTACT_DAMAGE_MIN } from '../../data/upgrades';
import { JUMP_CLEAR_HEIGHT } from './playerMovement';
import { EnemyRank, enemyRadius } from '../enemyRank';

/**
 * Dano de contato com janela de invulnerabilidade: no máximo um golpe por
 * janela, aplicado após os i-frames. Raio de toque e dano saem do TIPO do
 * inimigo; o Capacete reduz de forma PLANA com piso
 * `CONTACT_DAMAGE_MIN` — armor nunca zera o dano (GDD "dói no mínimo 1").
 * HP zerado encerra a run (status gameOver congela o mundo).
 */
export function updateContactDamage(world: World, dt: number): void {
  const { player, enemies, data, stats } = world;
  // Já morto neste tick (veículo da cidade): nada mais a ferir.
  if (world.status !== 'running') return;

  // Chefe derrotado neste tick: a vitória fecha no fim dele e nada mais fere
  // (morrer no mesmo instante de vencer não é um desfecho aceitável).
  if (world.boss.state === 'defeated') return;

  if (player.invulnTimer > 0) {
    player.invulnTimer -= dt;
    if (player.invulnTimer > 0) return;
  }

  // No alto do pulo o player passa POR CIMA dos inimigos: contato não acerta
  // (2026-11-24 — a razão de o pulo morar na sim). Subindo/aterrissando
  // (abaixo da altura livre), o contato vale normalmente.
  if (player.jumpOffset > JUMP_CLEAR_HEIGHT) return;

  const types = data.enemyTypes;

  for (let i = 0; i < enemies.count; i++) {
    if (enemies.state[i] !== EnemyState.Chasing) continue;
    const type = types[enemies.typeIndex[i]!]!;
    const touchRadius = stats.playerRadius + enemyRadius(world, i);
    const dx = enemies.posX[i]! - player.x;
    const dz = enemies.posZ[i]! - player.z;
    if (dx * dx + dz * dz > touchRadius * touchRadius) continue;

    // Elite bate mais forte (`data.elite.damageMult`); normal e chefe usam o
    // dano do tipo sem multiplicar.
    const rank = enemies.rank[i]!;
    const rankMult =
      rank === EnemyRank.Elite
        ? data.elite.damageMult
        : rank === EnemyRank.MiniBoss && world.miniBossConfig !== null
          ? world.miniBossConfig.damageMult
          : 1;
    // `mods.enemyDamage` é 1 fora de maldição (x * 1 é exato).
    hitPlayer(
      world,
      type.contactDamage * rankMult * world.mods.enemyDamage,
      enemies.typeIndex[i]!,
      rank,
    );
    return;
  }
}

/**
 * Aplica UM golpe ao player (contato de inimigo ou veículo da cidade): armor
 * plana com piso, i-frames, registro para a apresentação e morte. O chamador
 * já checou a invulnerabilidade.
 */
export function hitPlayer(
  world: World,
  baseDamage: number,
  source: number = HitSource.None,
  sourceRank = 0,
): void {
  const { player, stats } = world;
  const damage = Math.max(CONTACT_DAMAGE_MIN, baseDamage - stats.contactArmor);
  player.hp -= damage;
  player.invulnTimer = stats.contactIFrames;
  // Registro para a apresentação (vinheta + número de dano); a sim não lê.
  player.lastHitTick = world.tickCount;
  player.lastHitDamage = damage;
  player.lastHitSource = source;
  player.lastHitRank = sourceRank;

  if (player.hp <= 0) {
    player.hp = 0;
    player.state = 'dead';
    // Morreu aterrissando: o corpo cai no chão (sem tombo flutuante).
    player.jumpOffset = 0;
    player.jumpVelocity = 0;
    world.status = 'gameOver';
    world.events.push({ type: 'playerDied' });
  }
}
