/**
 * Elites, raspadinha, chefe e vitória (2026-12-03): spawn pelo relógio,
 * multiplicadores do rank, drop e resgate do cartão, e o fechamento da run.
 */
import { describe, expect, it } from 'vitest';
import type { World } from '../world';
import { isSimBlocked } from '../world';
import { applyAbilityHit, beginHitBatch, emitHitBatch } from '../combat';
import { EnemyRank, enemyRadius, reachDistanceSq } from '../enemyRank';
import { EnemyState } from '../enemyState';
import { claimScratchCard, openScratchCard } from '../scratchCard';
import { SIM_DT, tick } from '../tick';
import {
  IDLE_INPUT,
  cloneGameData,
  disableScheduledEvents,
  disableSpawn,
  enemyTypeById,
  makeTestWorld,
  mapById,
  placeEnemy,
  runTicks,
} from './helpers';

function quietWorld(mapId = 'cidade'): World {
  const data = disableSpawn(cloneGameData());
  // O mini-chefe tem teste próprio (runExtras.test.ts); aqui ele só somaria
  // um inimigo do mesmo tipo dos reforços do chefe.
  for (const map of data.maps) delete map.miniBoss;
  return makeTestWorld({ seed: 5, data, mapId });
}

function indexOfRank(world: World, rank: number): number {
  for (let i = 0; i < world.enemies.count; i++) if (world.enemies.rank[i] === rank) return i;
  return -1;
}

/** Mata o inimigo `i` com um golpe de habilidade (HP rebaixado antes). */
function killWithHit(world: World, i: number): void {
  world.enemies.hp[i] = 0.001;
  beginHitBatch();
  applyAbilityHit(world, i);
  emitHitBatch(world);
}

describe('elites pelo relógio', () => {
  it('antes do primeiro horário nada nasce e o eventRng não é consumido', () => {
    const world = quietWorld();
    const untouched = quietWorld();
    runTicks(world, 600);
    expect(world.enemies.count).toBe(0);
    expect(world.elitesSpawned).toBe(0);
    expect(world.eventRng.next()).toBe(untouched.eventRng.next());
  });

  it('no horário nasce UM elite do tanque do mapa, com HP multiplicado e raio escalado', () => {
    const world = quietWorld();
    const map = mapById(world.data, 'cidade');
    world.time = map.elite!.atSec[0]!;
    tick(world, IDLE_INPUT, SIM_DT);

    expect(world.elitesSpawned).toBe(1);
    const i = indexOfRank(world, EnemyRank.Elite);
    expect(i).toBeGreaterThanOrEqual(0);
    const type = enemyTypeById(world.data, map.elite!.typeId);
    expect(world.data.enemyTypes[world.enemies.typeIndex[i]!]!.id).toBe(type.id);
    expect(world.enemies.hp[i]).toBe(type.maxHp * world.data.elite.hpMult);
    expect(enemyRadius(world, i)).toBe(type.radius * world.data.elite.scale);

    runTicks(world, 60);
    expect(world.elitesSpawned).toBe(1);
  });

  it('relógio adiantado solta os atrasados de uma vez', () => {
    const world = quietWorld();
    world.time = 250; // já passaram 2:00 e 4:00
    tick(world, IDLE_INPUT, SIM_DT);
    expect(world.elitesSpawned).toBe(2);
  });

  it('pool cheio: o elite toma o lugar do último slot em vez de ser adiado', () => {
    const world = quietWorld();
    while (world.enemies.count < world.enemies.capacity) placeEnemy(world, { x: 40, z: 40 });
    world.time = 120;
    tick(world, IDLE_INPUT, SIM_DT);
    expect(world.elitesSpawned).toBe(1);
    expect(indexOfRank(world, EnemyRank.Elite)).toBeGreaterThanOrEqual(0);
  });

  it('slot reciclado não herda o rank', () => {
    const world = quietWorld();
    const i = placeEnemy(world, { x: 30, z: 0 });
    world.enemies.rank[i] = EnemyRank.Elite;
    world.enemies.state[i] = EnemyState.Dying;
    world.enemies.stateTime[i] = 99;
    tick(world, IDLE_INPUT, SIM_DT);
    expect(world.enemies.count).toBe(0);
    const again = placeEnemy(world, { x: 30, z: 0 });
    expect(world.enemies.rank[again]).toBe(EnemyRank.Normal);
  });

  it('elite fere por contato com o dano multiplicado e rende XP multiplicado', () => {
    const world = quietWorld();
    const type = enemyTypeById(world.data, 'britadeira');
    const i = placeEnemy(world, { x: 0.5, z: 0, typeId: 'britadeira' });
    world.enemies.rank[i] = EnemyRank.Elite;
    const before = world.player.hp;
    tick(world, IDLE_INPUT, SIM_DT);
    const expected = Math.max(
      1,
      type.contactDamage * world.data.elite.damageMult - world.stats.contactArmor,
    );
    expect(before - world.player.hp).toBeCloseTo(expected, 6);

    const far = quietWorld();
    const j = placeEnemy(far, { x: 30, z: 0, typeId: 'britadeira' });
    far.enemies.rank[j] = EnemyRank.Elite;
    killWithHit(far, j);
    runTicks(far, Math.ceil(type.dyingStateDuration / SIM_DT) + 2);
    expect(far.orbs.count).toBe(1);
    expect(far.orbs.xpValue[0]).toBe(type.xpValue * far.data.elite.xpMult);
  });
});

describe('raspadinha', () => {
  it('elite abatido solta o item onde caiu; inimigo comum não solta', () => {
    const world = quietWorld();
    const common = placeEnemy(world, { x: 20, z: 0 });
    killWithHit(world, common);
    expect(world.pickups).toHaveLength(0);

    const elite = placeEnemy(world, { x: 30, z: 4, typeId: 'britadeira' });
    world.enemies.rank[elite] = EnemyRank.Elite;
    killWithHit(world, elite);
    expect(world.elitesKilled).toBe(1);
    expect(world.pickups).toEqual([{ x: 30, z: 4, kind: 'bau' }]);
  });

  it('encostar no item abre o cartão e bloqueia a sim; longe, ele espera', () => {
    const world = quietWorld();
    world.pickups.push({ x: 10, z: 0, kind: 'raspadinha' });
    tick(world, IDLE_INPUT, SIM_DT);
    expect(world.scratchCard).toBeNull();

    world.pickups[0]!.x = world.data.raspadinha.collectRadius - 0.1;
    tick(world, IDLE_INPUT, SIM_DT);
    expect(world.pickups).toHaveLength(0);
    expect(world.scratchCard).not.toBeNull();
    expect(isSimBlocked(world)).toBe(true);
  });

  it('prêmios: quantidade da tabela, só melhorias elegíveis; o resgate aplica todos', () => {
    const counts = new Set(cloneGameData().raspadinha.prizeCounts.map((entry) => entry.count));
    for (let seed = 1; seed <= 12; seed++) {
      const world = makeTestWorld({ seed, dropSeed: seed, data: disableSpawn(cloneGameData()) });
      openScratchCard(world);
      const prizes = world.scratchCard!.prizes;
      expect(counts.has(prizes.length)).toBe(true);

      const granted = new Array<number>(world.data.upgrades.length).fill(0);
      for (const index of prizes) {
        const def = world.data.upgrades[index]!;
        expect(def.isFallback).not.toBe(true);
        expect(def.characterId === undefined || def.characterId === 'capivara').toBe(true);
        granted[index] = granted[index]! + 1;
        expect(granted[index]).toBeLessThanOrEqual(def.maxStacks);
      }

      claimScratchCard(world);
      expect(world.scratchCard).toBeNull();
      expect(world.scratchCardsClaimed).toBe(1);
      expect(world.upgradeStacks).toEqual(granted);
    }
  });

  it('com tudo no teto, o cartão paga o fallback em vez de estourar o teto', () => {
    const world = quietWorld();
    for (let i = 0; i < world.data.upgrades.length; i++) {
      const def = world.data.upgrades[i]!;
      if (def.isFallback !== true) world.upgradeStacks[i] = def.maxStacks;
    }
    openScratchCard(world);
    for (const index of world.scratchCard!.prizes) {
      expect(world.data.upgrades[index]!.isFallback).toBe(true);
    }
  });

  it('abrir com cartão aberto e resgatar sem cartão lançam (bug do chamador)', () => {
    const world = quietWorld();
    expect(() => claimScratchCard(world)).toThrow();
    openScratchCard(world);
    expect(() => openScratchCard(world)).toThrow();
  });

  it('o cartão não consome o RNG da sim', () => {
    const a = quietWorld();
    const b = quietWorld();
    openScratchCard(a);
    claimScratchCard(a);
    expect(a.rng.next()).toBe(b.rng.next());
  });
});

describe('chefe e vitória', () => {
  function worldWithBoss(mapId = 'cidade'): { world: World; boss: number } {
    const world = quietWorld(mapId);
    world.time = mapById(world.data, mapId).boss!.atSec;
    tick(world, IDLE_INPUT, SIM_DT);
    return { world, boss: indexOfRank(world, EnemyRank.Boss) };
  }

  it('cada mapa jogável tem chefe e elite configurados', () => {
    for (const map of cloneGameData().maps) {
      if (!map.playable) continue;
      expect(map.boss, map.id).toBeDefined();
      expect(map.elite, map.id).toBeDefined();
    }
  });

  it('o chefe chega no horário, com a vida na barra e a horda abrindo alas', () => {
    for (const mapId of ['cidade', 'feira', 'rio']) {
      const { world, boss } = worldWithBoss(mapId);
      const config = mapById(world.data, mapId).boss!;
      expect(boss, mapId).toBeGreaterThanOrEqual(0);
      expect(world.boss.state).toBe('alive');
      expect(world.boss.maxHp).toBe(enemyTypeById(world.data, config.typeId).maxHp);
      expect(world.boss.hp).toBe(world.boss.maxHp);
      expect(world.spawnRateScale).toBe(config.spawnRateMult);
    }
  });

  it('o chefe convoca reforços periodicamente', () => {
    const { world } = worldWithBoss();
    const config = mapById(world.data, 'cidade').boss!;
    world.player.hp = 1e9; // a espera é longa: o chefe alcança o player
    world.stats.maxHp = 1e9;
    runTicks(world, Math.ceil(config.summonEverySec / SIM_DT) + 120);
    const summoned = world.data.enemyTypes.findIndex((type) => type.id === config.summonTypeId);
    let count = 0;
    for (let i = 0; i < world.enemies.count; i++) {
      if (world.enemies.typeIndex[i] === summoned) count++;
    }
    expect(count).toBe(config.summonCount);
    expect(world.boss.state).toBe('alive');
  });

  it('chefe é imune a empurrão e é medido até a borda', () => {
    const { world, boss } = worldWithBoss();
    world.stats.knockback = 5;
    const x = world.enemies.posX[boss]!;
    const z = world.enemies.posZ[boss]!;
    world.enemies.state[boss] = EnemyState.Chasing;
    beginHitBatch();
    applyAbilityHit(world, boss);
    emitHitBatch(world);
    expect(world.enemies.posX[boss]).toBe(x);
    expect(world.enemies.posZ[boss]).toBe(z);

    const radius = enemyRadius(world, boss);
    expect(reachDistanceSq(world, boss, (radius + 1) ** 2)).toBeCloseTo(1, 9);
    const common = placeEnemy(world, { x: 9, z: 9 });
    expect(reachDistanceSq(world, common, 7.5)).toBe(7.5);
  });

  it('derrotar o chefe fecha a run em vitória, com prêmio e figurinha garantida', () => {
    const { world, boss } = worldWithBoss();
    const config = mapById(world.data, 'cidade').boss!;
    const typeIndex = world.enemies.typeIndex[boss]!;
    const bananas = world.bananasEarned;
    const cards = world.cardsEarned[typeIndex]!;

    world.enemies.state[boss] = EnemyState.Chasing;
    killWithHit(world, boss);
    expect(world.status).toBe('running'); // a vitória fecha no fim do tick
    tick(world, IDLE_INPUT, SIM_DT);

    expect(world.status).toBe('victory');
    expect(world.boss.state).toBe('defeated');
    expect(world.events.some((event) => event.type === 'bossDefeated')).toBe(true);
    expect(world.bananasEarned).toBeGreaterThanOrEqual(bananas + config.victoryBananas);
    expect(world.cardsEarned[typeIndex]).toBeGreaterThanOrEqual(cards + 1);

    // Mundo congelado: nem o relógio anda.
    const time = world.time;
    runTicks(world, 30);
    expect(world.time).toBe(time);
    expect(world.status).toBe('victory');
  });

  it('o player não morre no tick em que o chefe cai', () => {
    const { world, boss } = worldWithBoss();
    world.enemies.state[boss] = EnemyState.Chasing;
    world.enemies.posX[boss] = world.player.x;
    world.enemies.posZ[boss] = world.player.z;
    world.player.hp = 0.5;
    world.player.invulnTimer = 0;
    killWithHit(world, boss);
    tick(world, IDLE_INPUT, SIM_DT);
    expect(world.status).toBe('victory');
  });

  it('mapa sem eventos agendados: nada nasce e a run nunca vira vitória', () => {
    const data = disableScheduledEvents(disableSpawn(cloneGameData()));
    const world = makeTestWorld({ seed: 5, data });
    world.time = 700;
    runTicks(world, 30);
    expect(world.enemies.count).toBe(0);
    expect(world.boss.state).toBe('pending');
    expect(world.status).toBe('running');
  });
});
