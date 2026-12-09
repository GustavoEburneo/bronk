import { clampSym, TWO_PI } from '../core/math';
import type { ObstacleField } from './obstacles';
import { buildObstacleField, spotOutsideObstacles } from './obstacles';
import type { GameData } from '../data/tables';
import { SHRINE_CLEARANCE, SHRINE_EDGE_MARGIN, SHRINE_SECTOR_JITTER } from '../data/rules';
import type { StatSource } from '../data/upgrades';
import { CARD_POOL_CAPACITY } from '../data/characters';
import type { Rng } from './rng';
import { mulberry32, shuffleInPlace } from './rng';
import { albumDamageBonus } from '../data/album';
import type { SpawnPhase } from '../data/enemies';
import type { MapDef } from '../data/maps';
import { createCardPool, createEnemyPool, createOrbPool } from './pool';
import { createEffectiveStats } from './stats';
import { EnemyRank } from './enemyRank';
import { createWeaponsState } from './weaponState';

import { DEFAULT_DROP_SEED, HitSource } from './worldTypes';
import type {
  CompiledBoss,
  CompiledMiniBoss,
  CompiledSpawnPhase,
  ExplosiveState,
  HazardState,
  MatchSelection,
  PlayerState,
  ShrineState,
  World,
} from './worldTypes';

export * from './worldTypes';

/**
 * Sais das sementes: cada subsistema com sorteio próprio mistura o seu na
 * semente de drops da partida. Os valores são arbitrários, mas CONGELADOS:
 * trocar um muda a sequência daquele subsistema em toda run gravada.
 */
const SEED_SALT = {
  loot: 0x10075eed,
  banana: 0x0ba7a7a,
  orelhao: 0x03e1f0e,
  event: 0x0e7e17,
  weapon: 0x77ea9015,
} as const;

/** Mapa já conferido como jogável: o cronograma de spawn existe. */
type PlayableMap = MapDef & { spawnSchedule: readonly SpawnPhase[] };

/**
 * A sim está esperando uma DECISÃO do jogador (Panfleto, proposta do orelhão,
 * raspadinha ou baú de relíquia)? Enquanto for true o gameLoop não chama `tick`, o menu de pausa
 * não abre e o ponteiro fica solto. Ponto único: overlay novo que pausa a sim
 * entra AQUI, não espalhado pelos consumidores.
 */
export function isSimBlocked(world: World): boolean {
  return (
    world.upgradeChoice !== null ||
    world.orelhaoOffer !== null ||
    world.scratchCard !== null ||
    world.relicChoice !== null
  );
}

/**
 * Encerra a run por desistência ("Finalizar run" do menu de pausa): o mundo
 * entra em `gameOver` pelo MESMO caminho de estado da morte — o integrador
 * (afterFrame) mostra o fim de run e credita as bananas sem código especial.
 * Sem evento `playerDied`: a desistência não toca o som de morte.
 */
export function abandonRun(world: World): void {
  if (world.status !== 'running') return;
  world.status = 'gameOver';
}

/** XP necessário para sair do `level` (curva geométrica de `data.xp`). */
export function xpRequiredForLevel(data: GameData, level: number): number {
  return data.xp.baseToNext * Math.pow(data.xp.growthPerLevel, level - 1);
}

/**
 * Compila o `spawnSchedule` DO MAPA (Record por id, formato da tabela) para a
 * forma indexada que o `enemySpawn` consome. Iteração na ordem de `enemyTypes`:
 * resultado estável, independente da ordem das chaves do Record. Pesos 0 são
 * descartados (nunca sorteiam). A validação de boot garante fases sãs.
 */
function compileSpawnSchedule(
  data: GameData,
  schedule: readonly SpawnPhase[],
): CompiledSpawnPhase[] {
  return schedule.map((phase) => {
    const typeIndices: number[] = [];
    const cumulativeWeights: number[] = [];
    let total = 0;
    for (let t = 0; t < data.enemyTypes.length; t++) {
      const weight = phase.weights[data.enemyTypes[t]!.id];
      if (weight === undefined || weight <= 0) continue;
      total += weight;
      typeIndices.push(t);
      cumulativeWeights.push(total);
    }
    return { fromTime: phase.fromTime, typeIndices, cumulativeWeights };
  });
}

/** Personagem da seleção, por índice em `data.characters`. Id desconhecido lança. */
function resolveCharacterIndex(data: GameData, selection: MatchSelection): number {
  const characterIndex = data.characters.findIndex((def) => def.id === selection.characterId);
  if (characterIndex < 0) {
    throw new Error(`personagem desconhecido: ${selection.characterId}`);
  }
  return characterIndex;
}

/** Mapa da seleção (ou o primeiro jogável). Desconhecido ou não jogável lança. */
function resolveMap(data: GameData, selection: MatchSelection): PlayableMap {
  const map =
    selection.mapId === undefined
      ? data.maps.find((def) => def.playable)
      : data.maps.find((def) => def.id === selection.mapId);
  if (map === undefined) {
    throw new Error(`mapa desconhecido: ${selection.mapId ?? '(nenhum jogável)'}`);
  }
  if (!map.playable) {
    throw new Error(`mapa não jogável: ${map.id}`);
  }
  if (map.spawnSchedule === undefined) {
    // A validação de boot garante cronograma em mapa jogável; aqui é blindagem.
    throw new Error(`mapa jogável sem spawnSchedule: ${map.id}`);
  }
  return map as PlayableMap;
}

/**
 * Talentos: fixos pela partida inteira (a loja só existe no menu). Tamanho
 * errado é bug do integrador — fail fast, como os ids desconhecidos.
 */
function resolveTalentRanks(data: GameData, selection: MatchSelection): readonly number[] {
  const talentRanks = selection.talentRanks ?? new Array<number>(data.talents.length).fill(0);
  if (talentRanks.length !== data.talents.length) {
    throw new Error(
      `talentRanks com tamanho ${talentRanks.length}; esperado ${data.talents.length}`,
    );
  }
  return talentRanks;
}

/** Álbum: cópias por tipo viram multiplicador de dano fixo da partida. */
function resolveAlbumDamageMult(data: GameData, selection: MatchSelection): number[] {
  const albumCopies =
    selection.albumCopies ?? new Array<number>(data.enemyTypes.length).fill(0);
  if (albumCopies.length !== data.enemyTypes.length) {
    throw new Error(
      `albumCopies com tamanho ${albumCopies.length}; esperado ${data.enemyTypes.length}`,
    );
  }
  return albumCopies.map((copies) => 1 + albumDamageBonus(data.album, copies));
}

/** Índice do tipo de inimigo citado pelo mapa (ids validados no boot). */
function enemyTypeIndexOf(data: GameData, map: MapDef, id: string): number {
  const index = data.enemyTypes.findIndex((type) => type.id === id);
  if (index < 0) throw new Error(`tipo de inimigo desconhecido no mapa ${map.id}: ${id}`);
  return index;
}

function compileBoss(data: GameData, map: MapDef): CompiledBoss | null {
  if (map.boss === undefined) return null;
  return {
    typeIndex: enemyTypeIndexOf(data, map, map.boss.typeId),
    atSec: map.boss.atSec,
    summonTypeIndex: enemyTypeIndexOf(data, map, map.boss.summonTypeId),
    summonCount: map.boss.summonCount,
    summonEverySec: map.boss.summonEverySec,
    summonRadius: map.boss.summonRadius,
    spawnRateMult: map.boss.spawnRateMult,
    victoryBananas: map.boss.victoryBananas,
  };
}

function compileMiniBoss(data: GameData, map: MapDef): CompiledMiniBoss | null {
  if (map.miniBoss === undefined) return null;
  return {
    typeIndex: enemyTypeIndexOf(data, map, map.miniBoss.typeId),
    atSec: map.miniBoss.atSec,
    hp: map.miniBoss.hp,
    damageMult: map.miniBoss.damageMult,
    xpMult: map.miniBoss.xpMult,
    scale: map.miniBoss.scale,
    bananas: map.miniBoss.bananas,
  };
}

/**
 * RNG próprio de um subsistema: a semente de drops da partida misturada com o
 * sal dele. Cada subsistema sorteia na sua sequência, sem tocar na da sim nem
 * nas dos outros.
 */
function saltedRng(baseDropSeed: number, salt: number): Rng {
  return mulberry32((baseDropSeed ^ salt) >>> 0);
}

function createPlayerState(data: GameData, maxHp: number): PlayerState {
  return {
    x: 0,
    z: 0,
    prevX: 0,
    prevZ: 0,
    facingX: 0,
    facingZ: 1,
    hp: maxHp,
    level: 1,
    xp: 0,
    xpToNext: xpRequiredForLevel(data, 1),
    abilityCooldown: 0,
    invulnTimer: 0,
    state: 'alive',
    jumpOffset: 0,
    jumpVelocity: 0,
    prevJumpOffset: 0,
    lastHitTick: -1,
    lastHitDamage: 0,
    lastHitSource: HitSource.None,
    lastHitRank: EnemyRank.Normal,
    dashTimer: 0,
    dashCooldown: 0,
    dashDirX: 0,
    dashDirZ: 1,
    dashCount: 0,
  };
}

function createHazardState(map: MapDef): HazardState {
  return {
    state: 'idle',
    nextAt: map.hazard?.firstAtSec ?? 0,
    timer: 0,
    axis: 0,
    dir: 1,
    lane: 0,
    pos: 0,
    prevPos: 0,
    warnings: 0,
    passes: 0,
  };
}

function createExplosives(map: MapDef): ExplosiveState[] {
  return (map.explosives ?? []).map((spot) => ({
    x: spot.x,
    z: spot.z,
    state: 'ready' as const,
    timer: 0,
    blastTick: -1,
  }));
}

/**
 * Monta o mundo de uma partida. A ordem das chaves do objeto e a ordem em que
 * os RNGs são criados e consumidos (os santinhos sorteiam do `lootRng` aqui)
 * fazem parte do contrato de determinismo: não reordene.
 */
export function createWorld(data: GameData, rng: Rng, selection: MatchSelection): World {
  const characterIndex = resolveCharacterIndex(data, selection);
  const character = data.characters[characterIndex]!;
  const map = resolveMap(data, selection);
  const talentRanks = resolveTalentRanks(data, selection);
  const albumDamageMult = resolveAlbumDamageMult(data, selection);

  // Elite e chefe do mapa, compilados para índices (ids validados no boot).
  const eliteTypeIndex =
    map.elite === undefined ? -1 : enemyTypeIndexOf(data, map, map.elite.typeId);
  const eliteTimes = map.elite === undefined ? [] : [...map.elite.atSec];
  const bossConfig = compileBoss(data, map);
  const miniBossConfig = compileMiniBoss(data, map);

  const baseDropSeed = (selection.dropSeed ?? DEFAULT_DROP_SEED) >>> 0;
  const obstacles = buildObstacleField(map.props ?? [], map.arena.halfSize);
  const lootRng = saltedRng(baseDropSeed, SEED_SALT.loot);
  const extraSources: StatSource[] = (selection.masterySources ?? []).map((source) => ({
    effect: source.effect,
    count: source.count,
  }));

  const upgradeStacks = new Array<number>(data.upgrades.length).fill(0);
  const stats = createEffectiveStats(data, character, upgradeStacks, talentRanks, extraSources);
  return {
    data,
    rng,
    characterIndex,
    ability: character.ability,
    mapId: map.id,
    arenaHalfSize: map.arena.halfSize,
    obstacles,
    spawnSchedule: compileSpawnSchedule(data, map.spawnSchedule),
    tickCount: 0,
    time: 0,
    status: 'running',
    player: createPlayerState(data, stats.maxHp),
    enemies: createEnemyPool(data.enemies.maxAlive),
    orbs: createOrbPool(data.xp.maxOrbs),
    cards: createCardPool(CARD_POOL_CAPACITY),
    events: [],
    spawnAccumulator: 0,
    upgradeStacks,
    talentRanks,
    bananasEarned: 0,
    kills: 0,
    orbsCollected: 0,
    killsByType: new Array<number>(data.enemyTypes.length).fill(0),
    cardsEarned: new Array<number>(data.enemyTypes.length).fill(0),
    albumDamageMult,
    dropRng: mulberry32(baseDropSeed),
    bananaRng: saltedRng(baseDropSeed, SEED_SALT.banana),
    orelhoes: [],
    orelhaoRng: saltedRng(baseDropSeed, SEED_SALT.orelhao),
    eventRng: saltedRng(baseDropSeed, SEED_SALT.event),
    eliteTypeIndex,
    eliteTimes,
    elitesSpawned: 0,
    elitesKilled: 0,
    bossConfig,
    boss: { state: 'pending', hp: 0, maxHp: 0, x: 0, z: 0, summonTimer: 0 },
    spawnRateScale: 1,
    hazardConfig: map.hazard ?? null,
    hazard: createHazardState(map),
    miniBossConfig,
    miniBoss: { state: 'pending', hp: 0, maxHp: 0 },
    relicChoice: null,
    relics: [],
    evolutions: [],
    extraSources,
    explosives: createExplosives(map),
    explosions: 0,
    shrines: placeShrines(data, map.arena.halfSize, obstacles, lootRng),
    curses: [],
    shrineChannel: { index: -1, progress: 0 },
    lootRng,
    weapons: createWeaponsState(data),
    weaponRng: saltedRng(baseDropSeed, SEED_SALT.weapon),
    pickups: [],
    pickupsCollected: 0,
    scratchCard: null,
    scratchCardsClaimed: 0,
    orelhaoOffer: null,
    contract: null,
    mods: { spawnRate: 1, xp: 1, banana: 1, enemySpeed: 1, enemyDamage: 1 },
    contractsWon: 0,
    contractsLost: 0,
    pendingLevelUps: 0,
    upgradeChoice: null,
    stats,
  };
}

/**
 * Sorteia os santinhos da run: um por maldição (ordem embaralhada), num anel
 * ao redor do centro, fora do cenário sólido. `count` 0 ou tabela vazia = sem
 * santinhos (e sem nenhum consumo do `lootRng`).
 */
function placeShrines(
  data: GameData,
  halfSize: number,
  obstacles: ObstacleField,
  rng: Rng,
): ShrineState[] {
  const config = data.shrines;
  const count = Math.min(config.count, data.curses.length);
  if (count <= 0) return [];

  const order = data.curses.map((_, index) => index);
  shuffleInPlace(order, rng);

  const limit = halfSize - SHRINE_EDGE_MARGIN;
  const maxDistance = Math.min(config.maxDistance, limit);
  const minDistance = Math.min(config.minDistance, maxDistance);
  const shrines: ShrineState[] = [];
  // Um setor do círculo para cada: nunca nascem dois no mesmo canto.
  const offset = rng.next() * TWO_PI;
  for (let n = 0; n < count; n++) {
    const angle = offset + ((n + rng.next() * SHRINE_SECTOR_JITTER) / count) * TWO_PI;
    const distance = minDistance + rng.next() * (maxDistance - minDistance);
    const spot = spotOutsideObstacles(
      obstacles,
      Math.cos(angle) * distance,
      Math.sin(angle) * distance,
      SHRINE_CLEARANCE,
    );
    const x = clampSym(spot.x, limit);
    const z = clampSym(spot.z, limit);
    shrines.push({ x, z, curseIndex: order[n]!, taken: false });
  }
  return shrines;
}
