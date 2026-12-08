import type { World } from '../world';
import { EnemyRank } from '../enemyRank';
import { EnemyState } from '../enemyState';
import { ringCoordInsideArena } from './enemySpawn';
import { allocEnemy, freeEnemy } from '../pool';

const TWO_PI = Math.PI * 2;
/** Guarda numérica contra normalizar vetor nulo; não é constante de jogo. */
const MIN_DIR_DISTANCE = 1e-6;

/**
 * Spawns AGENDADOS pelo relógio da run (2026-12-03): elites e o chefe do
 * mapa, fora do sorteio de `enemySpawn`. Mesmo laço por relógio dos orelhões
 * (com `?tempo=`, os atrasados nascem de uma vez).
 *
 * - No-op EXATO antes do primeiro horário e em mapa sem elite/chefe.
 * - Aleatoriedade só no `eventRng` — o RNG da sim não ganha nenhum consumo.
 * - Pool cheio não adia: o agendado toma o lugar do último slot (a horda
 *   "abre alas"); um chefe que não nasce por falta de vaga seria um bug de
 *   design, não um caso de borda aceitável.
 *
 * Chefe vivo: guarda HP/posição em `world.boss` (a HUD lê dali, sem varrer o
 * pool), reduz a taxa de spawn normal (`world.spawnRateScale`) e convoca
 * reforços periodicamente.
 */
export function updateScheduledSpawns(world: World, dt: number): void {
  // Elites.
  while (
    world.elitesSpawned < world.eliteTimes.length &&
    world.time >= world.eliteTimes[world.elitesSpawned]!
  ) {
    spawnRanked(world, world.eliteTypeIndex, EnemyRank.Elite);
    world.elitesSpawned++;
  }

  updateMiniBoss(world);

  const config = world.bossConfig;
  if (config === null) return;
  const boss = world.boss;

  if (boss.state === 'pending') {
    if (world.time < config.atSec) return;
    const index = spawnRanked(world, config.typeIndex, EnemyRank.Boss);
    boss.state = 'alive';
    boss.maxHp = world.enemies.hp[index]!;
    boss.hp = boss.maxHp;
    boss.summonTimer = config.summonEverySec;
    world.spawnRateScale = config.spawnRateMult;
  }
  if (boss.state !== 'alive') return;

  // Acompanha o chefe (o swap-remove muda o slot dele a cada morte alheia).
  const enemies = world.enemies;
  let bossIndex = -1;
  for (let i = 0; i < enemies.count; i++) {
    if (enemies.rank[i] === EnemyRank.Boss) {
      bossIndex = i;
      break;
    }
  }
  if (bossIndex < 0) return; // já em Dying liberado: a vitória fecha no fim do tick
  boss.hp = Math.max(0, enemies.hp[bossIndex]!);
  boss.x = enemies.posX[bossIndex]!;
  boss.z = enemies.posZ[bossIndex]!;
  if (enemies.state[bossIndex] !== EnemyState.Chasing) return;

  // Convocação: anel de reforços ao redor do chefe.
  boss.summonTimer -= dt;
  if (boss.summonTimer > 0) return;
  boss.summonTimer += config.summonEverySec;
  const offset = world.eventRng.next() * TWO_PI;
  for (let n = 0; n < config.summonCount; n++) {
    const index = allocEnemy(enemies);
    if (index < 0) break; // pool cheio: a convocação só completa o que couber
    const angle = offset + (n / config.summonCount) * TWO_PI;
    placeEnemy(
      world,
      index,
      config.summonTypeIndex,
      boss.x + Math.cos(angle) * config.summonRadius,
      boss.z + Math.sin(angle) * config.summonRadius,
      1,
    );
  }
}

/** Aloca (tomando o último slot se o pool estiver cheio) e posiciona no anel de spawn. */
function spawnRanked(world: World, typeIndex: number, rank: number): number {
  const { enemies, data, player } = world;
  let index = allocEnemy(enemies);
  if (index < 0) {
    freeEnemy(enemies, enemies.count - 1);
    index = allocEnemy(enemies);
  }
  const angle = world.eventRng.next() * TWO_PI;
  const radius = data.spawn.ringMinRadius;
  enemies.rank[index] = rank;
  // Mesmo espelhamento do spawn normal: nunca nasce em cima do player na borda.
  const limit = arenaLimit(world, index, typeIndex);
  placeEnemy(
    world,
    index,
    typeIndex,
    ringCoordInsideArena(player.x, Math.cos(angle) * radius, limit),
    ringCoordInsideArena(player.z, Math.sin(angle) * radius, limit),
    rank === EnemyRank.Elite ? data.elite.hpMult : 1,
  );
  return index;
}

/**
 * Mini-chefe (2026-12-03): nasce no horário do mapa com a vida FIXA da
 * config; enquanto vive, a HUD lê a vida de `world.miniBoss`. No-op exato em
 * mapa sem mini-chefe e antes do horário.
 */
function updateMiniBoss(world: World): void {
  const config = world.miniBossConfig;
  if (config === null) return;
  const mini = world.miniBoss;
  const enemies = world.enemies;

  if (mini.state === 'pending') {
    if (world.time < config.atSec) return;
    const index = spawnRanked(world, config.typeIndex, EnemyRank.MiniBoss);
    enemies.hp[index] = config.hp;
    mini.state = 'alive';
    mini.maxHp = config.hp;
    mini.hp = config.hp;
    return;
  }
  if (mini.state !== 'alive') return;
  for (let i = 0; i < enemies.count; i++) {
    if (enemies.rank[i] === EnemyRank.MiniBoss) {
      mini.hp = Math.max(0, enemies.hp[i]!);
      return;
    }
  }
}

/** Meia-largura útil da arena para o inimigo do slot (raio escalado pelo rank). */
function arenaLimit(world: World, index: number, typeIndex: number): number {
  const { enemies, data } = world;
  const scale =
    enemies.rank[index] === EnemyRank.Elite
      ? data.elite.scale
      : enemies.rank[index] === EnemyRank.MiniBoss && world.miniBossConfig !== null
        ? world.miniBossConfig.scale
        : 1;
  return world.arenaHalfSize - data.enemyTypes[typeIndex]!.radius * scale;
}

function placeEnemy(
  world: World,
  index: number,
  typeIndex: number,
  rawX: number,
  rawZ: number,
  hpMult: number,
): void {
  const { enemies, data, player } = world;
  const type = data.enemyTypes[typeIndex]!;
  const limit = arenaLimit(world, index, typeIndex);
  const x = rawX < -limit ? -limit : rawX > limit ? limit : rawX;
  const z = rawZ < -limit ? -limit : rawZ > limit ? limit : rawZ;
  enemies.posX[index] = x;
  enemies.posZ[index] = z;
  enemies.prevX[index] = x;
  enemies.prevZ[index] = z;
  enemies.hp[index] = type.maxHp * hpMult;
  enemies.typeIndex[index] = typeIndex;
  const toPlayerX = player.x - x;
  const toPlayerZ = player.z - z;
  const dist = Math.hypot(toPlayerX, toPlayerZ);
  enemies.dirX[index] = dist > MIN_DIR_DISTANCE ? toPlayerX / dist : 0;
  enemies.dirZ[index] = dist > MIN_DIR_DISTANCE ? toPlayerZ / dist : 1;
}
