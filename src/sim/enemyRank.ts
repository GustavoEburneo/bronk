import type { World } from './world';

/**
 * Rank do inimigo (2026-12-03): campo `rank` do pool. Elite é o tanque do
 * mapa com os multiplicadores de `data.elite`; chefe é um tipo próprio.
 */
export const EnemyRank = {
  Normal: 0,
  Elite: 1,
  Boss: 2,
  /** Mini-chefe (2026-12-03): tipo comum agigantado; números em `world.miniBossConfig`. */
  MiniBoss: 3,
} as const;

/**
 * Multiplicadores por rank: elite usa `data.elite`, mini-chefe usa
 * `world.miniBossConfig` (quando o mapa tem um), os demais não multiplicam
 * (1 — e `x * 1` é exato, os cenários congelados não mudam um bit).
 */
export function rankScale(world: World, rank: number | undefined): number {
  if (rank === EnemyRank.Elite) return world.data.elite.scale;
  if (rank === EnemyRank.MiniBoss && world.miniBossConfig !== null) return world.miniBossConfig.scale;
  return 1;
}

/** Multiplicador do dano de contato pelo rank (ver `rankScale`). */
export function rankDamageMult(world: World, rank: number | undefined): number {
  if (rank === EnemyRank.Elite) return world.data.elite.damageMult;
  if (rank === EnemyRank.MiniBoss && world.miniBossConfig !== null) {
    return world.miniBossConfig.damageMult;
  }
  return 1;
}

/** Multiplicador do XP do orbe pelo rank (ver `rankScale`). */
export function rankXpMult(world: World, rank: number | undefined): number {
  if (rank === EnemyRank.Elite) return world.data.elite.xpMult;
  if (rank === EnemyRank.MiniBoss && world.miniBossConfig !== null) return world.miniBossConfig.xpMult;
  return 1;
}

/**
 * Raio EFETIVO do inimigo `i` (colisão de contato, cartas, clamp e render):
 * o raio do tipo, escalado se for elite. Rank normal devolve `type.radius`
 * sem multiplicar — os cenários congelados não mudam um bit.
 */
export function enemyRadius(world: World, i: number): number {
  const radius = world.data.enemyTypes[world.enemies.typeIndex[i]!]!.radius;
  return radius * rankScale(world, world.enemies.rank[i]);
}

/**
 * Folga de alcance para mordida e fumaça: elites e chefes são medidos até a
 * BORDA do corpo (são grandes; medir ao centro deixaria o chefe intocável por
 * habilidade de alcance curto). Inimigo normal segue medido ao centro (0).
 */
function enemyReachBonus(world: World, i: number): number {
  return world.enemies.rank[i] === EnemyRank.Normal ? 0 : enemyRadius(world, i);
}

/**
 * Distância² do player ao inimigo `i` para efeito de ALCANCE de habilidade:
 * a distância ao centro, descontada a folga de alcance do rank. Para rank
 * normal devolve `distSq` intocado (sem sqrt, sem arredondamento novo).
 */
export function reachDistanceSq(world: World, i: number, distSq: number): number {
  const bonus = enemyReachBonus(world, i);
  if (bonus === 0) return distSq;
  const dist = Math.max(0, Math.sqrt(distSq) - bonus);
  return dist * dist;
}
