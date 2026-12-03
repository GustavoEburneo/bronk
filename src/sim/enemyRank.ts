import type { World } from './world';

/**
 * Rank do inimigo (2026-12-03): campo `rank` do pool. Elite é o tanque do
 * mapa com os multiplicadores de `data.elite`; chefe é um tipo próprio.
 */
export const EnemyRank = {
  Normal: 0,
  Elite: 1,
  Boss: 2,
} as const;

/**
 * Raio EFETIVO do inimigo `i` (colisão de contato, cartas, clamp e render):
 * o raio do tipo, escalado se for elite. Rank normal devolve `type.radius`
 * sem multiplicar — os cenários congelados não mudam um bit.
 */
export function enemyRadius(world: World, i: number): number {
  const radius = world.data.enemyTypes[world.enemies.typeIndex[i]!]!.radius;
  return world.enemies.rank[i] === EnemyRank.Elite ? radius * world.data.elite.scale : radius;
}

/**
 * Folga de alcance para mordida e fumaça: elites e chefes são medidos até a
 * BORDA do corpo (são grandes; medir ao centro deixaria o chefe intocável por
 * habilidade de alcance curto). Inimigo normal segue medido ao centro (0).
 */
export function enemyReachBonus(world: World, i: number): number {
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
