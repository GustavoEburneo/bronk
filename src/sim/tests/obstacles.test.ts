import { describe, expect, it } from 'vitest';
import type { MapProp } from '../../data/mapProps';
import { SOLID_GAP, SPAWN_CLEAR } from '../../data/mapProps';
import { OBSTACLE_MAX_ENEMY_RADIUS, buildObstacleField, pushOutOfObstacles, pushed } from '../obstacles';
import { tick, SIM_DT } from '../tick';
import { cloneGameData, makeTestWorld } from './helpers';

function solid(x: number, z: number, radius: number): MapProp {
  return { kind: 'pedra', x, z, radius, height: 1, rot: 0, size: 1, variant: 0 };
}

describe('obstáculos do mapa', () => {
  it('empurra o círculo para a borda do obstáculo e ignora quem está longe', () => {
    const field = buildObstacleField([solid(10, 0, 3)], 50);
    expect(pushOutOfObstacles(field, 30, 30, 0.5)).toBe(false);
    expect(pushOutOfObstacles(field, 12, 0, 0.5)).toBe(true);
    expect(pushed.x).toBeCloseTo(13.5);
    expect(pushed.z).toBeCloseTo(0);
    // Enfeite (raio 0) não entra no campo.
    expect(buildObstacleField([solid(0, 0, 0)], 50).count).toBe(0);
  });

  it('acha o obstáculo a partir de QUALQUER célula que ele alcança', () => {
    // Obstáculo grande em cima de uma divisa de célula (16 u).
    const field = buildObstacleField([solid(16, 16, 9)], 64);
    for (const [x, z] of [
      [8, 16],
      [24, 16],
      [16, 8],
      [16, 24],
      [10, 10],
      [22, 22],
    ] as const) {
      expect(pushOutOfObstacles(field, x, z, 0.5)).toBe(true);
      expect(Math.hypot(pushed.x - 16, pushed.z - 16)).toBeCloseTo(9.5);
    }
  });

  it('o jogador não atravessa um obstáculo andando contra ele', () => {
    const data = cloneGameData();
    const map = data.maps.find((def) => def.id === 'cidade')!;
    map.props = [solid(6, 0, 3)];
    const world = makeTestWorld({ data });
    for (let i = 0; i < 240; i++) tick(world, { moveX: 1, moveZ: 0 }, SIM_DT);
    expect(world.player.x).toBeLessThanOrEqual(3 - world.stats.playerRadius + 1e-3);
  });

  it('todo mapa jogável nasce com o spawn livre e folga entre os sólidos', () => {
    const data = cloneGameData();
    for (const map of data.maps) {
      if (!map.playable) continue;
      const solids = (map.props ?? []).filter((prop) => prop.radius > 0);
      expect(solids.length).toBeGreaterThan(100);
      for (let a = 0; a < solids.length; a++) {
        const one = solids[a]!;
        expect(Math.hypot(one.x, one.z) - one.radius).toBeGreaterThanOrEqual(SPAWN_CLEAR - 1e-6);
        expect(Math.max(Math.abs(one.x), Math.abs(one.z)) + one.radius).toBeLessThan(map.arena.halfSize);
        for (let b = a + 1; b < solids.length; b++) {
          const other = solids[b]!;
          const gap = Math.hypot(one.x - other.x, one.z - other.z) - one.radius - other.radius;
          expect(gap).toBeGreaterThanOrEqual(SOLID_GAP - 1e-6);
        }
      }
    }
    // A folga deixa passar quem colide (senão a horda trava entre dois prédios).
    expect(SOLID_GAP).toBeGreaterThan(OBSTACLE_MAX_ENEMY_RADIUS * 2);
  });
});
