import { describe, expect, it } from 'vitest';
import { EnemyRank } from '../sim/enemyRank';
import { cloneGameData, disableSpawn, makeTestWorld, placeEnemy } from '../sim/tests/helpers';
import { HitSource } from '../sim/world';
import { buildDeathReport } from './deathReport';

function deadWorld(typeId: string, timeSec = 200) {
  const world = makeTestWorld({ data: disableSpawn(cloneGameData()) });
  world.player.state = 'dead';
  world.status = 'gameOver';
  world.time = timeSec;
  world.player.lastHitSource = world.data.enemyTypes.findIndex((type) => type.id === typeId);
  return world;
}

describe('causa da morte + dica', () => {
  it('run que não acabou em morte não tem relatório', () => {
    const world = makeTestWorld({ data: disableSpawn(cloneGameData()) });
    world.status = 'gameOver'; // desistência
    expect(buildDeathReport(world)).toBeNull();
  });

  it('cercado: conta os inimigos em volta e manda não parar', () => {
    const world = deadWorld('rato');
    for (let n = 0; n < 9; n++) placeEnemy(world, { x: Math.cos(n) * 2, z: Math.sin(n) * 2 });
    const report = buildDeathReport(world)!;
    expect(report.cause).toMatch(/Cercado por 9 inimigos/);
    expect(report.cause).toMatch(/Rato de Entulho/);
    expect(report.tip).toMatch(/esquiva/);
  });

  it('cada situação tem a sua dica', () => {
    const early = buildDeathReport(deadWorld('cone', 20))!;
    expect(early.cause).toMatch(/logo no começo/);

    const flyby = buildDeathReport(deadWorld('pombo'))!;
    expect(flyby.tip).toMatch(/linha reta/);

    const elite = deadWorld('britadeira');
    elite.player.lastHitRank = EnemyRank.Elite;
    expect(buildDeathReport(elite)!.cause).toMatch(/elite/);

    const hazard = deadWorld('cone');
    hazard.player.lastHitSource = HitSource.Hazard;
    expect(buildDeathReport(hazard)!.cause).toMatch(/Atropelado por/);
  });
});
