import type { World } from '../world';
import { EnemyState } from '../enemyState';
import { EnemyRank, enemyRadius } from '../enemyRank';
import { OBSTACLE_MAX_ENEMY_RADIUS, pushOutOfObstacles, pushed } from '../obstacles';

/**
 * Colisão inimigo×inimigo (2026-12-08): sem ela, todo `chase` converge para o
 * mesmo ponto e a horda vira uma fila empilhada no mesmo pixel. Cada par de
 * corpos sobrepostos é afastado ao longo da linha entre os centros; a horda
 * passa a ocupar área e cercar o player.
 *
 * - Participa quem está em Chasing e anda no chão. `flyby` voa por cima,
 *   Spawning ainda não entrou em jogo e Dying é inerte: ficam de fora (não
 *   empurram nem são empurrados).
 * - Chefe empurra mas não é empurrado (mesma regra do knockback).
 * - Correção SUAVE: `separation.pushPerTick` é a fração da sobreposição
 *   resolvida por tick — horda densa comprime um pouco em vez de tremer.
 * - Zero RNG e zero alocação por tick: grade espacial com hash em buffers de
 *   módulo (scratch, como `pushed` em obstacles); ordem de varredura fixa,
 *   então o resultado é determinístico.
 */

/** Baldes do hash (potência de 2). Colisão de hash só custa checagens a mais. */
const BUCKET_COUNT = 2048;
const BUCKET_MASK = BUCKET_COUNT - 1;
/** Guarda numérica: abaixo disso os centros coincidem e a direção é indefinida. */
const MIN_PAIR_DISTANCE = 1e-4;
/** Ângulo áureo: direção de desempate estável para centros coincidentes. */
const GOLDEN_ANGLE = 2.399963229728653;

const bucketHead = new Int32Array(BUCKET_COUNT);
let nextInBucket = new Int32Array(0);
let cellX = new Int32Array(0);
let cellZ = new Int32Array(0);
let bodyRadius = new Float32Array(0);
/** Papel do slot neste tick; os `FIXED` empurram mas não se movem (chefe). */
let role = new Uint8Array(0);
let largeIndex = new Int32Array(0);
let largeCount = 0;

const ROLE_NONE = 0;
const ROLE_SMALL = 1;
const ROLE_SMALL_FIXED = 2;
const ROLE_LARGE = 3;
const ROLE_LARGE_FIXED = 4;

/**
 * Acima deste raio de corpo (u) o inimigo sai da grade e testa contra todos.
 * Não é número de jogo: só separa a horda comum (raios <= 0,75) dos poucos
 * elites/chefes, para a célula da grade ficar do tamanho da horda.
 */
const LARGE_BODY_RADIUS = 1;

function isSmall(value: number): boolean {
  return value === ROLE_SMALL || value === ROLE_SMALL_FIXED;
}

function moves(value: number): boolean {
  return value === ROLE_SMALL || value === ROLE_LARGE;
}

function hashCell(cx: number, cz: number): number {
  return (Math.imul(cx, 73856093) ^ Math.imul(cz, 19349663)) & BUCKET_MASK;
}

export function updateEnemySeparation(world: World): void {
  const { enemies, data } = world;
  const count = enemies.count;
  if (count < 2) return;
  const { radiusScale, pushPerTick } = data.enemies.separation;
  if (pushPerTick === 0) return;

  if (nextInBucket.length < enemies.capacity) {
    nextInBucket = new Int32Array(enemies.capacity);
    cellX = new Int32Array(enemies.capacity);
    cellZ = new Int32Array(enemies.capacity);
    bodyRadius = new Float32Array(enemies.capacity);
    role = new Uint8Array(enemies.capacity);
    largeIndex = new Int32Array(enemies.capacity);
  }

  // Passo 1: quem participa e com que raio. Corpos GRANDES (elite, chefes)
  // ficam fora da grade: dimensionar a célula por eles poria dezenas de
  // inimigos comuns por célula. São poucos — testam contra todos no passo 3b.
  const types = data.enemyTypes;
  let maxSmallRadius = 0;
  let participants = 0;
  largeCount = 0;
  for (let i = 0; i < count; i++) {
    role[i] = ROLE_NONE;
    if (enemies.state[i] !== EnemyState.Chasing) continue;
    if (types[enemies.typeIndex[i]!]!.behavior.kind === 'flyby') continue;
    const radius = enemyRadius(world, i) * radiusScale;
    bodyRadius[i] = radius;
    const immovable = enemies.rank[i] === EnemyRank.Boss;
    participants++;
    if (radius > LARGE_BODY_RADIUS) {
      role[i] = immovable ? ROLE_LARGE_FIXED : ROLE_LARGE;
      largeIndex[largeCount++] = i;
    } else {
      role[i] = immovable ? ROLE_SMALL_FIXED : ROLE_SMALL;
      if (radius > maxSmallRadius) maxSmallRadius = radius;
    }
  }
  if (participants < 2) return;

  // Passo 2: grade só dos pequenos; célula = maior diâmetro entre eles, para
  // que todo par sobreposto esteja em células vizinhas (3×3). Inserção em
  // ordem reversa deixa cada balde em ordem crescente de índice.
  if (maxSmallRadius > 0) {
    const cellSize = maxSmallRadius * 2;
    bucketHead.fill(-1);
    for (let i = count - 1; i >= 0; i--) {
      if (!isSmall(role[i]!)) continue;
      const cx = Math.floor(enemies.posX[i]! / cellSize);
      const cz = Math.floor(enemies.posZ[i]! / cellSize);
      cellX[i] = cx;
      cellZ[i] = cz;
      const bucket = hashCell(cx, cz);
      nextInBucket[i] = bucketHead[bucket]!;
      bucketHead[bucket] = i;
    }

    // Passo 3a: cada par pequeno×pequeno (i < j) uma vez. As células são as
    // do passo 2 — os empurrões do tick são menores que uma célula.
    for (let i = 0; i < count; i++) {
      if (!isSmall(role[i]!)) continue;
      const cx = cellX[i]!;
      const cz = cellZ[i]!;
      for (let nz = cz - 1; nz <= cz + 1; nz++) {
        for (let nx = cx - 1; nx <= cx + 1; nx++) {
          for (let j = bucketHead[hashCell(nx, nz)]!; j >= 0; j = nextInBucket[j]!) {
            // Célula exata: baldes com colisão de hash não repetem o par.
            if (j <= i || cellX[j] !== nx || cellZ[j] !== nz) continue;
            separatePair(world, i, j, pushPerTick);
          }
        }
      }
    }
  }

  // Passo 3b: cada grande contra todos (grande×grande uma vez só).
  for (let n = 0; n < largeCount; n++) {
    const big = largeIndex[n]!;
    for (let j = 0; j < count; j++) {
      const other = role[j]!;
      if (other === ROLE_NONE || j === big) continue;
      if (!isSmall(other) && j < big) continue;
      separatePair(world, big, j, pushPerTick);
    }
  }

  // Passo 4: quem foi empurrado continua dentro da arena e fora do cenário.
  for (let i = 0; i < count; i++) {
    if (!moves(role[i]!)) continue;
    const radius = enemyRadius(world, i);
    const limit = world.arenaHalfSize - radius;
    const x = enemies.posX[i]!;
    const z = enemies.posZ[i]!;
    enemies.posX[i] = x < -limit ? -limit : x > limit ? limit : x;
    enemies.posZ[i] = z < -limit ? -limit : z > limit ? limit : z;
    // Mesma regra do enemyAI: só inimigo comum pequeno contorna o cenário.
    const typeRadius = types[enemies.typeIndex[i]!]!.radius;
    if (enemies.rank[i] !== EnemyRank.Normal || typeRadius > OBSTACLE_MAX_ENEMY_RADIUS) continue;
    if (pushOutOfObstacles(world.obstacles, enemies.posX[i]!, enemies.posZ[i]!, typeRadius)) {
      enemies.posX[i] = pushed.x;
      enemies.posZ[i] = pushed.z;
    }
  }
}

function separatePair(world: World, i: number, j: number, pushPerTick: number): void {
  const { enemies } = world;
  const iMoves = moves(role[i]!);
  const jMoves = moves(role[j]!);
  if (!iMoves && !jMoves) return;

  let dx = enemies.posX[j]! - enemies.posX[i]!;
  let dz = enemies.posZ[j]! - enemies.posZ[i]!;
  const minDist = bodyRadius[i]! + bodyRadius[j]!;
  const distSq = dx * dx + dz * dz;
  if (distSq >= minDist * minDist) return;

  let dist = Math.sqrt(distSq);
  if (dist < MIN_PAIR_DISTANCE) {
    // Centros coincidentes (a fila no mesmo pixel): direção de desempate
    // derivada dos índices, sem RNG; a sobreposição é o diâmetro inteiro.
    const angle = (i * 31 + j) * GOLDEN_ANGLE;
    dx = Math.cos(angle);
    dz = Math.sin(angle);
    dist = 0;
  } else {
    dx /= dist;
    dz /= dist;
  }
  const overlap = (minDist - dist) * pushPerTick;
  // Quem não se move (chefe) deixa a correção inteira para o outro.
  const iShare = iMoves ? (jMoves ? 0.5 : 1) : 0;
  const jShare = jMoves ? (iMoves ? 0.5 : 1) : 0;
  enemies.posX[i] = enemies.posX[i]! - dx * overlap * iShare;
  enemies.posZ[i] = enemies.posZ[i]! - dz * overlap * iShare;
  enemies.posX[j] = enemies.posX[j]! + dx * overlap * jShare;
  enemies.posZ[j] = enemies.posZ[j]! + dz * overlap * jShare;
}
