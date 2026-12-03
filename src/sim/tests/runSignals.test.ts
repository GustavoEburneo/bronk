import { describe, expect, it } from 'vitest';
import { createRunSignalReader } from '../runSignals';
import { abandonRun } from '../world';
import { cloneGameData, disableSpawn, makeTestWorld } from './helpers';

describe('runSignals: sinais de apresentação por diferença de estado', () => {
  it('primeiro frame de um mundo é linha de base, sem sinais', () => {
    const world = makeTestWorld({ data: disableSpawn(cloneGameData()) });
    world.kills = 7;
    world.orbsCollected = 3;
    const reader = createRunSignalReader();
    const first = reader.collect(world);
    expect(first.newWorld).toBe(true);
    expect(first.kills).toBe(0);
    expect(first.orbs).toBe(0);
  });

  it('acumula o que mudou entre dois frames e zera no seguinte', () => {
    const world = makeTestWorld({ data: disableSpawn(cloneGameData()) });
    const reader = createRunSignalReader();
    reader.collect(world);

    world.tickCount += 5; // frame com vários ticks: nada se perde
    world.kills += 4;
    world.killsByType[0]! += 4;
    world.orbsCollected += 2;
    world.player.level += 1;
    world.cardsEarned[0]! += 1;
    world.player.lastHitTick = world.tickCount - 1;

    const signals = reader.collect(world);
    expect(signals.newWorld).toBe(false);
    expect(signals.kills).toBe(4);
    expect(signals.orbs).toBe(2);
    expect(signals.levelUps).toBe(1);
    expect(signals.cardDrops).toEqual([0]);
    expect(signals.hurt).toBe(true);

    const idle = reader.collect(world);
    expect(idle.kills).toBe(0);
    expect(idle.orbs).toBe(0);
    expect(idle.levelUps).toBe(0);
    expect(idle.cardDrops).toEqual([]);
    expect(idle.hurt).toBe(false);
  });

  it('abate de tipo pesado (xpValue alto) conta como heavyKill', () => {
    const data = disableSpawn(cloneGameData());
    const heavy = data.enemyTypes.findIndex((type) => type.xpValue >= 6);
    const light = data.enemyTypes.findIndex((type) => type.xpValue < 6);
    const world = makeTestWorld({ data });
    const reader = createRunSignalReader();
    reader.collect(world);

    world.tickCount++;
    world.kills += 3;
    world.killsByType[heavy]! += 1;
    world.killsByType[light]! += 2;
    expect(reader.collect(world).heavyKills).toBe(1);
  });

  it('fim de run sinaliza uma única vez', () => {
    const world = makeTestWorld({ data: disableSpawn(cloneGameData()) });
    const reader = createRunSignalReader();
    reader.collect(world);
    abandonRun(world);
    expect(reader.collect(world).runEnded).toBe(true);
    expect(reader.collect(world).runEnded).toBe(false);
  });

  it('troca de mundo (restart) refaz a linha de base', () => {
    const reader = createRunSignalReader();
    const a = makeTestWorld({ data: disableSpawn(cloneGameData()) });
    reader.collect(a);
    a.tickCount = 100;
    a.kills = 50;
    reader.collect(a);
    const b = makeTestWorld({ data: disableSpawn(cloneGameData()) });
    const signals = reader.collect(b);
    expect(signals.newWorld).toBe(true);
    expect(signals.kills).toBe(0);
  });
});

describe('runSignals: elites, chefe e raspadinha (2026-12-03)', () => {
  it('chegada e abate de elite, chegada e queda do chefe, raspadinha recolhida', () => {
    const world = makeTestWorld({ data: disableSpawn(cloneGameData()) });
    const reader = createRunSignalReader();
    reader.collect(world);

    world.tickCount += 1;
    world.elitesSpawned += 1;
    world.boss.state = 'alive';
    let signals = reader.collect(world);
    expect(signals.eliteSpawns).toBe(1);
    expect(signals.bossArrived).toBe(true);
    expect(signals.bossDefeated).toBe(false);

    world.tickCount += 1;
    world.elitesKilled += 1;
    world.pickupsCollected += 1;
    world.boss.state = 'defeated';
    world.status = 'victory';
    signals = reader.collect(world);
    expect(signals.eliteSpawns).toBe(0);
    expect(signals.eliteKills).toBe(1);
    expect(signals.scratchCards).toBe(1);
    expect(signals.bossArrived).toBe(false);
    expect(signals.bossDefeated).toBe(true);
    expect(signals.runEnded).toBe(true);

    world.tickCount += 1;
    signals = reader.collect(world);
    expect(signals.bossDefeated).toBe(false);
    expect(signals.runEnded).toBe(false);
  });
});
