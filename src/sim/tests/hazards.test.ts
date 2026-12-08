/**
 * Veículos da cidade (2026-12-03): ciclo aviso → passagem, dano único por
 * passagem em inimigos e no player, e o no-op fora do horário.
 */
import { describe, expect, it } from 'vitest';
import type { World } from '../world';
import { SIM_DT, tick } from '../tick';
import {
  IDLE_INPUT,
  cloneGameData,
  disableScheduledEvents,
  disableSpawn,
  makeTestWorld,
  mapById,
  placeEnemy,
  runTicks,
} from './helpers';

/** Mundo só com o veículo: sem horda, sem elites e sem chefe. */
function hazardWorld(mapId = 'cidade'): World {
  const data = disableSpawn(cloneGameData());
  for (const map of data.maps) {
    delete map.elite;
    delete map.boss;
  }
  return makeTestWorld({ seed: 9, data, mapId });
}

/** Avança até o estado pedido (com teto, para o teste falhar em vez de travar). */
function runUntil(world: World, state: World['hazard']['state']): void {
  for (let i = 0; i < 60 * 30 && world.hazard.state !== state; i++) tick(world, IDLE_INPUT, SIM_DT);
  expect(world.hazard.state).toBe(state);
}

describe('veículo da cidade', () => {
  it('antes do primeiro horário é no-op e não consome o eventRng', () => {
    const world = hazardWorld();
    const untouched = hazardWorld();
    runTicks(world, 600);
    expect(world.hazard.state).toBe('idle');
    expect(world.hazard.warnings).toBe(0);
    expect(world.eventRng.next()).toBe(untouched.eventRng.next());
  });

  it('mapa sem veículo nunca avisa', () => {
    const world = makeTestWorld({ data: disableScheduledEvents(disableSpawn(cloneGameData())) });
    world.time = 500;
    runTicks(world, 600);
    expect(world.hazardConfig).toBeNull();
    expect(world.hazard.warnings).toBe(0);
  });

  it('no horário avisa por warnSec com a faixa no player, depois passa e reagenda', () => {
    const world = hazardWorld();
    const config = mapById(world.data, 'cidade').hazard!;
    world.player.x = 7;
    world.player.z = -4;
    world.time = config.firstAtSec;
    tick(world, IDLE_INPUT, SIM_DT);
    expect(world.hazard.state).toBe('warning');
    expect(world.hazard.warnings).toBe(1);
    expect(world.hazard.lane).toBe(world.hazard.axis === 0 ? -4 : 7);

    const warnedAt = world.time;
    runUntil(world, 'passing');
    expect(world.time - warnedAt).toBeCloseTo(config.warnSec, 1);

    world.player.hp = 1e9; // este teste mede o ciclo, não o dano
    runUntil(world, 'idle');
    expect(world.hazard.passes).toBe(1);
    const gap = world.hazard.nextAt - world.time;
    expect(gap).toBeGreaterThanOrEqual(config.minGapSec - 0.1);
    expect(gap).toBeLessThanOrEqual(config.maxGapSec);
  });

  it('fere o player parado na faixa UMA vez (i-frames valem); fora da faixa, nada', () => {
    const world = hazardWorld();
    const config = mapById(world.data, 'cidade').hazard!;
    world.time = config.firstAtSec;
    const before = world.player.hp;
    runUntil(world, 'passing');
    runUntil(world, 'idle');
    expect(before - world.player.hp).toBe(config.playerDamage);

    // Segunda passagem: o player sai da faixa durante o aviso.
    const dodger = hazardWorld();
    dodger.time = config.firstAtSec;
    runUntil(dodger, 'warning');
    const side = config.laneHalfWidth + dodger.stats.playerRadius + 1;
    if (dodger.hazard.axis === 0) dodger.player.z += side;
    else dodger.player.x += side;
    runUntil(dodger, 'passing');
    runUntil(dodger, 'idle');
    expect(dodger.player.hp).toBe(dodger.stats.maxHp);
  });

  it('o pulo não desvia do veículo', () => {
    const world = hazardWorld();
    const config = mapById(world.data, 'cidade').hazard!;
    world.time = config.firstAtSec;
    runUntil(world, 'passing');
    const before = world.player.hp;
    for (let i = 0; i < 60 * 20 && world.hazard.state === 'passing'; i++) {
      world.player.jumpOffset = 5; // sempre no alto
      world.player.jumpVelocity = 0;
      tick(world, IDLE_INPUT, SIM_DT);
    }
    expect(world.player.hp).toBeLessThan(before);
  });

  it('atropela os inimigos da faixa (abate vale normal) e poupa os de fora', () => {
    const data = disableSpawn(cloneGameData());
    for (const map of data.maps) {
      delete map.elite;
      delete map.boss;
    }
    for (const type of data.enemyTypes) type.moveSpeed = 0;
    data.bananas.dropChance = 1; // drop garantido: o teste mede que o abate rende
    const world = makeTestWorld({ seed: 9, data });
    const config = mapById(world.data, 'cidade').hazard!;
    world.player.hp = 1e9;
    world.time = config.firstAtSec;
    runUntil(world, 'warning');

    const alongX = world.hazard.axis === 0;
    const at = (along: number, across: number) =>
      alongX
        ? { x: along, z: world.hazard.lane + across }
        : { x: world.hazard.lane + across, z: along };
    placeEnemy(world, at(20, 0)); // cone (HP < 80): morre
    placeEnemy(world, at(-25, config.laneHalfWidth)); // na borda: morre
    const outside = placeEnemy(world, at(10, config.laneHalfWidth + 3));
    const outsideHp = world.enemies.hp[outside]!;
    const tank = placeEnemy(world, { ...at(30, 0), typeId: 'britadeira' });
    const tankHp = world.enemies.hp[tank]!;
    expect(tankHp).toBeGreaterThan(config.enemyDamage);

    const rngProbe = makeTestWorld({ seed: 9, data: structuredClone(data) });
    runUntil(world, 'passing');
    runUntil(world, 'idle');

    expect(world.kills).toBe(2);
    expect(world.bananasEarned).toBeGreaterThan(0);
    // Sobreviventes: o de fora intacto; o tanque levou o dano UMA vez.
    let sawOutside = false;
    let sawTank = false;
    for (let i = 0; i < world.enemies.count; i++) {
      const hp = world.enemies.hp[i]!;
      if (hp === outsideHp) sawOutside = true;
      if (hp === tankHp - config.enemyDamage) sawTank = true;
    }
    expect(sawOutside).toBe(true);
    expect(sawTank).toBe(true);
    // Dano fixo: sem crítico, sem tocar o RNG da sim.
    expect(world.rng.next()).toBe(rngProbe.rng.next());
  });
});
