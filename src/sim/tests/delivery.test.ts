import { describe, expect, it } from 'vitest';
import { SIM_DT } from '../tick';
import type { CratePickup, World } from '../world';
import { isSimBlocked } from '../world';
import { applyUpgradesById, findUpgradeIndex } from '../upgrades';
import { CRATE_SCRATCH } from '../systems/delivery';
import { validateGameData } from '../../data/validate';
import { MAX_WEAPONS } from '../../data/weapons';
import { DELIVERY_BASE } from '../../data/maps';
import type { GameData } from '../../data/tables';
import {
  cloneGameData,
  disableSpawn,
  makeTestWorld,
  mapById,
  removeWeapons,
  runTicks,
} from './helpers';

/**
 * "CAIU DO CAMINHÃO" (2026-12-04). DESLIGADO nos mapas oficiais desde
 * 2026-12-07 (arma nova voltou ao Panfleto); o sistema segue coberto aqui,
 * com a entrega injetada pela `DELIVERY_BASE`. Os cenários
 * tiram os outros eventos do relógio (elite, chefe, veículo…) e deixam só a
 * entrega, com o primeiro horário adiantado para 1 s.
 */

function deliveryData(atSec: number[] = [1]): GameData {
  const data = disableSpawn(cloneGameData());
  for (const map of data.maps) {
    delete map.elite;
    delete map.boss;
    delete map.hazard;
    delete map.miniBoss;
    delete map.explosives;
    if (map.playable) map.delivery = { ...DELIVERY_BASE, atSec };
  }
  data.shrines.count = 0;
  return data;
}

function makeWorld(options: { seed?: number; dropSeed?: number; atSec?: number[] } = {}): World {
  return makeTestWorld({
    seed: options.seed ?? 1,
    ...(options.dropSeed === undefined ? {} : { dropSeed: options.dropSeed }),
    data: deliveryData(options.atSec),
  });
}

function crates(world: World): CratePickup[] {
  return world.pickups.filter((pickup): pickup is CratePickup => pickup.kind === 'caixote');
}

/** Roda até os caixotes da entrega em curso estarem todos no chão. */
function runUntilDropped(world: World): CratePickup[] {
  const count = world.deliveryConfig!.crateCount;
  for (let i = 0; i < 60 * 30 && crates(world).length < count; i++) runTicks(world, 1);
  expect(crates(world)).toHaveLength(count);
  return crates(world);
}

function standOn(world: World, crate: CratePickup): void {
  world.player.x = crate.x;
  world.player.z = crate.z;
  runTicks(world, 1);
}

function isWeapon(world: World, index: number): boolean {
  return index >= 0 && world.data.upgrades[index]!.weapon !== undefined;
}

describe('caiu do caminhão', () => {
  it('desligado em 2026-12-07: nenhum mapa oficial tem entrega; a base ainda valida', () => {
    const data = cloneGameData();
    expect(() => validateGameData(data)).not.toThrow();
    for (const map of data.maps) expect(map.delivery).toBeUndefined();

    for (const map of data.maps) {
      if (map.playable) map.delivery = { ...DELIVERY_BASE, atSec: [...DELIVERY_BASE.atSec] };
    }
    expect(() => validateGameData(data)).not.toThrow();
    expect(DELIVERY_BASE.atSec).toHaveLength(MAX_WEAPONS);
  });

  it('antes do horário nada acontece; no horário avisa, passa e derruba os caixotes', () => {
    const world = makeWorld({ atSec: [1] });
    const config = world.deliveryConfig!;
    runTicks(world, Math.floor(0.9 / SIM_DT));
    expect(world.delivery.state).toBe('idle');
    expect(world.pickups).toHaveLength(0);

    runTicks(world, Math.ceil(0.2 / SIM_DT));
    expect(world.delivery.state).toBe('warning');
    expect(world.delivery.started).toBe(1);
    expect(world.pickups).toHaveLength(0);

    const dropped = runUntilDropped(world);
    // Três armas NOVAS e diferentes, ao lado do jogador (nunca em cima).
    expect(new Set(dropped.map((crate) => crate.upgradeIndex)).size).toBe(config.crateCount);
    for (const crate of dropped) {
      expect(isWeapon(world, crate.upgradeIndex)).toBe(true);
      expect(world.upgradeStacks[crate.upgradeIndex]).toBe(0);
      expect(Math.hypot(crate.x - world.player.x, crate.z - world.player.z)).toBeGreaterThan(
        world.data.raspadinha.collectRadius,
      );
    }
    // O caminhão não fere ninguém e nada pausa.
    expect(world.player.hp).toBe(world.stats.maxHp);
    expect(isSimBlocked(world)).toBe(false);
  });

  it('encostar num caixote dá a arma no nível 1 e os outros somem, sem pausar', () => {
    const world = makeWorld();
    const [picked] = runUntilDropped(world);
    standOn(world, picked!);
    expect(world.upgradeStacks[picked!.upgradeIndex]).toBe(1);
    expect(world.pickups).toHaveLength(0);
    expect(world.delivery.taken).toBe(1);
    expect(world.delivery.lastTaken).toBe(picked!.upgradeIndex);
    expect(isSimBlocked(world)).toBe(false);
  });

  it('ninguém pegou no prazo: o povo levou, e a entrega seguinte acontece', () => {
    const world = makeWorld({ atSec: [1, 40] });
    const config = world.deliveryConfig!;
    runUntilDropped(world);
    runTicks(world, Math.ceil(config.crateLifeSec / SIM_DT) + 2);
    expect(world.pickups).toHaveLength(0);
    expect(world.delivery.expired).toBe(1);
    expect(world.delivery.taken).toBe(0);

    runTicks(world, Math.ceil((40 - world.time) / SIM_DT) + 2);
    expect(world.delivery.started).toBe(2);
    expect(runUntilDropped(world)).toHaveLength(config.crateCount);
  });

  it('com as vagas cheias os caixotes trazem +1 nível das armas em mãos', () => {
    const world = makeWorld();
    applyUpgradesById(world, ['peao', 'rojao', 'capotao']);
    const owned = ['peao', 'rojao', 'capotao'].map((id) => findUpgradeIndex(world.data, id));
    const dropped = runUntilDropped(world);
    expect(dropped.map((crate) => crate.upgradeIndex).sort()).toEqual([...owned].sort());
    standOn(world, dropped[0]!);
    expect(world.upgradeStacks[dropped[0]!.upgradeIndex]).toBe(2);
  });

  it('com tudo no teto os caixotes viram raspadinha', () => {
    const world = makeWorld();
    for (const id of ['peao', 'rojao', 'capotao']) {
      const index = findUpgradeIndex(world.data, id);
      world.upgradeStacks[index] = world.data.upgrades[index]!.maxStacks;
    }
    const dropped = runUntilDropped(world);
    for (const crate of dropped) expect(crate.upgradeIndex).toBe(CRATE_SCRATCH);
    standOn(world, dropped[0]!);
    expect(world.scratchCard).not.toBeNull();
    expect(world.pickups).toHaveLength(0);
  });

  it('a arma chegou ao teto depois do sorteio: o caixote vira raspadinha em vez de quebrar', () => {
    const world = makeWorld();
    applyUpgradesById(world, ['peao', 'rojao', 'capotao']);
    const [crate] = runUntilDropped(world);
    world.upgradeStacks[crate!.upgradeIndex] = world.data.upgrades[crate!.upgradeIndex]!.maxStacks;
    standOn(world, crate!);
    expect(world.scratchCard).not.toBeNull();
  });

  it('três entregas pegas enchem exatamente as vagas da run', () => {
    const world = makeWorld({ atSec: [1, 10, 20] });
    for (let n = 0; n < 3; n++) {
      const [crate] = runUntilDropped(world);
      standOn(world, crate!);
    }
    let owned = 0;
    for (const slot of world.weapons.slots) if (world.upgradeStacks[slot]! > 0) owned++;
    expect(owned).toBe(MAX_WEAPONS);
  });

  it('é determinístico por semente e não consome o RNG da sim', () => {
    const run = (dropSeed: number): string => {
      const world = makeWorld({ dropSeed });
      return JSON.stringify(runUntilDropped(world));
    };
    expect(run(7)).toBe(run(7));

    const withDelivery = makeWorld({ seed: 3 });
    runUntilDropped(withDelivery);
    const data = deliveryData();
    for (const map of data.maps) delete map.delivery;
    const without = makeTestWorld({ seed: 3, data });
    runTicks(without, withDelivery.tickCount);
    expect(withDelivery.rng.next()).toBe(without.rng.next());
    expect(withDelivery.eventRng.next()).toBe(without.eventRng.next());
  });

  it('no-op exato em mapa sem entrega e sem arma na tabela', () => {
    const noDelivery = deliveryData();
    delete mapById(noDelivery, 'cidade').delivery;
    const a = makeTestWorld({ data: noDelivery });
    runTicks(a, Math.ceil(5 / SIM_DT));
    expect(a.delivery.started).toBe(0);
    expect(a.pickups).toHaveLength(0);

    const b = makeTestWorld({ data: removeWeapons(deliveryData()) });
    runTicks(b, Math.ceil(5 / SIM_DT));
    expect(b.delivery.started).toBe(0);
    expect(b.pickups).toHaveLength(0);
  });
});
