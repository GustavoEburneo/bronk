import { describe, expect, it } from 'vitest';
import { SIM_DT } from '../tick';
import type { World } from '../world';
import { applyUpgradesById, findUpgradeIndex } from '../upgrades';
import { updateWeapons } from '../systems/weapons';
import { ShotKind, WeaponFxKind } from '../weaponState';
import { validateGameData } from '../../data/validate';
import { WEAPON_SLOTS_BASE } from '../../data/upgrades';
import { PUDDLE_TICK_SEC } from '../../data/weapons';
import { openScratchCard } from '../scratchCard';
import type { WeaponDef } from '../../data/weapons';
import {
  cloneGameData,
  disableScheduledEvents,
  disableSpawn,
  freezeEnemies,
  makeTestWorld,
  placeEnemy,
  runTicks,
} from './helpers';

/**
 * ARMAS DE RUN (2026-12-03). Os cenários chamam `updateWeapons` direto (sem
 * `tick`) para a habilidade do personagem não ferir os mesmos inimigos.
 */

function makeWorld(seed = 1): World {
  return makeTestWorld({
    seed,
    data: freezeEnemies(disableSpawn(disableScheduledEvents(cloneGameData()))),
  });
}

function weaponOf(world: World, id: string): WeaponDef {
  return world.data.upgrades[findUpgradeIndex(world.data, id)]!.weapon!;
}

function step(world: World, seconds: number): void {
  const ticks = Math.round(seconds / SIM_DT);
  for (let i = 0; i < ticks; i++) {
    world.events.length = 0;
    updateWeapons(world, SIM_DT);
    world.tickCount++;
  }
}

function fxKinds(world: World): number[] {
  const fx = world.weapons.fx;
  return Array.from(fx.kind.slice(0, fx.total));
}

describe('armas de run', () => {
  it('a tabela oficial (com as armas) passa na validação de boot', () => {
    expect(() => validateGameData(cloneGameData())).not.toThrow();
  });

  it('há pelo menos 5 armas, cada uma com um nível por stack', () => {
    const weapons = cloneGameData().upgrades.filter((def) => def.weapon !== undefined);
    expect(weapons.length).toBeGreaterThanOrEqual(5);
    for (const def of weapons) expect(def.weapon!.levels.length).toBe(def.maxStacks);
  });

  it('sem arma equipada é no-op: nada escrito, weaponRng intocado', () => {
    const world = makeWorld();
    placeEnemy(world, { x: 5, z: 0, hp: 1000 });
    runTicks(world, 120);
    expect(world.weapons.fx.total).toBe(0);
    expect(world.weapons.shots.count).toBe(0);
    const fresh = makeWorld();
    expect(world.weaponRng.next()).toBe(fresh.weaponRng.next());
  });

  it('pião: fere quem está na órbita e respeita a janela por inimigo', () => {
    const world = makeWorld();
    applyUpgradesById(world, ['peao']);
    const tier = weaponOf(world, 'peao').levels[0]!;
    const onOrbit = placeEnemy(world, { x: tier.area, z: 0, hp: 1000 });
    const far = placeEnemy(world, { x: 12, z: 0, hp: 1000 });

    step(world, 0.1);
    expect(world.enemies.hp[onOrbit]!).toBe(1000 - tier.damage);
    expect(world.enemies.hp[far]!).toBe(1000);
    expect(world.weapons.orbitCount).toBe(tier.count);
    expect(fxKinds(world)).toContain(WeaponFxKind.TopHit);
    // Uma volta inteira: o pião passa de novo e acerta outra vez (não a cada tick).
    step(world, (Math.PI * 2) / weaponOf(world, 'peao').speed);
    expect(world.enemies.hp[onOrbit]!).toBe(1000 - tier.damage * 2);
  });

  it('rojão: voa até o mais próximo e explode em área', () => {
    const world = makeWorld();
    applyUpgradesById(world, ['rojao']);
    const tier = weaponOf(world, 'rojao').levels[0]!;
    const target = placeEnemy(world, { x: 8, z: 0, hp: 1000 });
    const neighbor = placeEnemy(world, { x: 8, z: 1.5, hp: 1000 });
    const outside = placeEnemy(world, { x: 8, z: 9, hp: 1000 });

    step(world, SIM_DT);
    expect(world.weapons.shots.count).toBe(1);
    expect(world.weapons.shots.kind[0]).toBe(ShotKind.Rocket);
    step(world, 1);
    expect(world.weapons.shots.count).toBe(0);
    expect(world.enemies.hp[target]!).toBe(1000 - tier.damage);
    expect(world.enemies.hp[neighbor]!).toBe(1000 - tier.damage);
    expect(world.enemies.hp[outside]!).toBe(1000);
    expect(fxKinds(world)).toEqual([WeaponFxKind.RocketFire, WeaponFxKind.RocketBlast]);
  });

  it('sem alvo no alcance a arma não dispara e a recarga não gasta', () => {
    const world = makeWorld();
    // Cinco armas de uma vez: mais que as vagas da run — o teste é do
    // SISTEMA de armas, então equipa direto nos stacks, sem `applyUpgrade`.
    for (const id of ['rojao', 'capotao', 'gatoluz', 'dende', 'chuvacoco']) {
      world.upgradeStacks[findUpgradeIndex(world.data, id)] = 1;
    }
    step(world, 5);
    expect(world.weapons.shots.count).toBe(0);
    expect(world.weapons.fx.total).toBe(0);
    // Assim que alguém entra no alcance, todas disparam no mesmo tick.
    placeEnemy(world, { x: 6, z: 0, hp: 1000 });
    step(world, SIM_DT);
    expect(fxKinds(world).sort()).toEqual(
      [
        WeaponFxKind.RocketFire,
        WeaponFxKind.BallKick,
        WeaponFxKind.ChainZap,
        WeaponFxKind.PuddleDrop,
        WeaponFxKind.CocoFall,
      ].sort(),
    );
  });

  it('capotão: atravessa a fila inteira, um acerto por inimigo', () => {
    const world = makeWorld();
    applyUpgradesById(world, ['capotao']);
    const tier = weaponOf(world, 'capotao').levels[0]!;
    const first = placeEnemy(world, { x: 5, z: 0, hp: 1000 });
    const second = placeEnemy(world, { x: 9, z: 0, hp: 1000 });
    const third = placeEnemy(world, { x: 13, z: 0, hp: 1000 });

    step(world, 1);
    for (const index of [first, second, third]) {
      expect(world.enemies.hp[index]!).toBe(1000 - tier.damage);
    }
  });

  it('gato de luz: salta entre os inimigos próximos, sem repetir alvo', () => {
    const world = makeWorld();
    applyUpgradesById(world, ['gatoluz']);
    const tier = weaponOf(world, 'gatoluz').levels[0]!;
    const line = [5, 8, 11, 14, 17].map((x) => placeEnemy(world, { x, z: 0, hp: 1000 }));

    step(world, SIM_DT);
    const hit = line.filter((index) => world.enemies.hp[index]! < 1000);
    expect(hit.length).toBe(tier.count);
    for (const index of hit) expect(world.enemies.hp[index]!).toBe(1000 - tier.damage);
    expect(world.weapons.chain.count).toBe(tier.count);
    expect(world.weapons.chain.x[1]).toBe(5);
  });

  it('dendê: a poça fere por pulsos enquanto dura', () => {
    const world = makeWorld();
    applyUpgradesById(world, ['dende']);
    const def = weaponOf(world, 'dende');
    const tier = def.levels[0]!;
    const inside = placeEnemy(world, { x: 1.5, z: 0, hp: 1000 });
    const outside = placeEnemy(world, { x: tier.area + 4, z: 0, hp: 1000 });

    step(world, def.duration - 0.2);
    const pulses = (1000 - world.enemies.hp[inside]!) / tier.damage;
    expect(pulses).toBeGreaterThanOrEqual(Math.floor((def.duration - 0.4) / PUDDLE_TICK_SEC));
    expect(Number.isInteger(pulses)).toBe(true);
    expect(world.enemies.hp[outside]!).toBe(1000);
  });

  it('chuva de coco: cai depois do atraso e é determinística por seed de drop', () => {
    const run = (): number[] => {
      const world = makeWorld();
      applyUpgradesById(world, ['chuvacoco', 'chuvacoco']);
      const indices = [4, 6, 8, 10].map((x) => placeEnemy(world, { x, z: x % 3, hp: 1000 }));
      step(world, SIM_DT);
      // Ainda no ar: ninguém ferido.
      for (const index of indices) expect(world.enemies.hp[index]!).toBe(1000);
      expect(world.weapons.shots.kind[0]).toBe(ShotKind.Drop);
      step(world, weaponOf(world, 'chuvacoco').duration + 0.1);
      return indices.map((index) => world.enemies.hp[index]!);
    };
    const a = run();
    expect(a.some((hp) => hp < 1000)).toBe(true);
    expect(run()).toEqual(a);
  });

  it('o dano das armas acompanha o multiplicador de dano (Creatina)', () => {
    const world = makeWorld();
    applyUpgradesById(world, ['gatoluz', 'pimenta', 'pimenta']);
    const tier = weaponOf(world, 'gatoluz').levels[0]!;
    const target = placeEnemy(world, { x: 5, z: 0, hp: 1000 });
    step(world, SIM_DT);
    expect(world.enemies.hp[target]!).toBeCloseTo(1000 - tier.damage * 1.5, 4);
  });

  it('abate por arma vale como abate comum (contador e evento)', () => {
    const world = makeWorld();
    applyUpgradesById(world, ['gatoluz']);
    placeEnemy(world, { x: 5, z: 0, hp: 1 });
    world.events.length = 0;
    updateWeapons(world, SIM_DT);
    expect(world.kills).toBe(1);
    expect(world.events.some((event) => event.type === 'enemyDied')).toBe(true);
  });

  it('o Panfleto oferece arma nova enquanto há vaga; com as vagas cheias, só nível das armas em mãos', () => {
    const full = ['peao', 'rojao', 'capotao'];
    let freshOffers = 0;
    let ownedOffers = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const fresh = makeTestWorld({ seed });
      fresh.pendingLevelUps = 1;
      runTicks(fresh, 1);
      for (const index of fresh.upgradeChoice!.options) {
        if (fresh.data.upgrades[index]!.weapon !== undefined) freshOffers++;
      }

      const armed = makeTestWorld({ seed });
      applyUpgradesById(armed, full);
      armed.pendingLevelUps = 1;
      runTicks(armed, 1);
      for (const index of armed.upgradeChoice!.options) {
        const def = armed.data.upgrades[index]!;
        if (def.weapon === undefined) continue;
        expect(full).toContain(def.id);
        ownedOffers++;
      }
    }
    expect(freshOffers).toBeGreaterThan(0);
    expect(ownedOffers).toBeGreaterThan(0);
  });

  it(`a ${WEAPON_SLOTS_BASE + 1}ª arma diferente não cabe; subir o nível de uma das ${WEAPON_SLOTS_BASE} continua valendo`, () => {
    const world = makeWorld();
    applyUpgradesById(world, ['peao', 'rojao', 'capotao']);
    expect(() => applyUpgradesById(world, ['gatoluz'])).toThrow(/limite/);
    applyUpgradesById(world, ['peao']);
    expect(world.upgradeStacks[findUpgradeIndex(world.data, 'peao')]).toBe(2);
  });

  it('a raspadinha nunca estoura o limite de armas (prêmios do mesmo cartão contam)', () => {
    for (let dropSeed = 1; dropSeed <= 40; dropSeed++) {
      const world = makeTestWorld({ dropSeed, data: disableSpawn(cloneGameData()) });
      applyUpgradesById(world, ['dende', 'peao']);
      openScratchCard(world);
      const weapons = new Set(['dende', 'peao']);
      for (const index of world.scratchCard!.prizes) {
        const def = world.data.upgrades[index]!;
        if (def.weapon !== undefined) weapons.add(def.id);
      }
      expect(weapons.size).toBeLessThanOrEqual(WEAPON_SLOTS_BASE);
    }
  });

  // --- Acessórios de arma (2026-12-07) -------------------------------------

  it('acessório só é oferecido a quem já tem arma (Panfleto e raspadinha)', () => {
    const accessories = ['levemais', 'pilha', 'fermento'];
    let offers = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const fresh = makeTestWorld({ seed, dropSeed: seed, data: disableSpawn(cloneGameData()) });
      fresh.pendingLevelUps = 1;
      runTicks(fresh, 1);
      for (const index of fresh.upgradeChoice!.options) {
        expect(accessories).not.toContain(fresh.data.upgrades[index]!.id);
      }

      const armed = makeTestWorld({ seed, data: disableSpawn(cloneGameData()) });
      applyUpgradesById(armed, ['peao']);
      armed.pendingLevelUps = 1;
      runTicks(armed, 1);
      for (const index of armed.upgradeChoice!.options) {
        if (accessories.includes(armed.data.upgrades[index]!.id)) offers++;
      }
    }
    expect(offers).toBeGreaterThan(0);
  });

  it('Leve 3, Pague 2: +1 projétil/ataque por stack em cada desenho de arma', () => {
    const rocket = makeWorld();
    applyUpgradesById(rocket, ['rojao', 'levemais']);
    placeEnemy(rocket, { x: 10, z: 0, hp: 1000 });
    step(rocket, SIM_DT);
    expect(rocket.weapons.shots.count).toBe(weaponOf(rocket, 'rojao').levels[0]!.count + 1);

    const orbit = makeWorld();
    applyUpgradesById(orbit, ['peao', 'levemais', 'levemais']);
    step(orbit, SIM_DT);
    expect(orbit.weapons.orbitCount).toBe(weaponOf(orbit, 'peao').levels[0]!.count + 2);

    const puddle = makeWorld();
    applyUpgradesById(puddle, ['dende', 'levemais']);
    placeEnemy(puddle, { x: 6, z: 0, hp: 1000 });
    step(puddle, SIM_DT);
    expect(puddle.weapons.shots.count).toBe(2);
    // A extra cai do lado do inimigo mais próximo, não em cima da primeira.
    expect(puddle.weapons.shots.x[1]!).toBeGreaterThan(puddle.weapons.shots.x[0]!);

    const chain = makeWorld();
    applyUpgradesById(chain, ['gatoluz', 'levemais']);
    const jumps = weaponOf(chain, 'gatoluz').levels[0]!.count + 1;
    for (let n = 0; n < jumps + 2; n++) placeEnemy(chain, { x: 3 + n, z: 0, hp: 1000 });
    step(chain, SIM_DT);
    expect(chain.weapons.chain.count).toBe(jumps);

    // O teto da melhoria é o teto do efeito.
    expect(() => applyUpgradesById(orbit, ['levemais'])).toThrow(/teto/);
  });

  it('Pilha encurta a recarga e Fermento aumenta a área de todas as armas', () => {
    const world = makeWorld();
    applyUpgradesById(world, ['rojao', 'pilha', 'pilha', 'fermento']);
    const tier = weaponOf(world, 'rojao').levels[0]!;
    expect(world.stats.weaponCooldownMultiplier).toBeCloseTo(0.8, 6);
    expect(world.stats.weaponAreaMultiplier).toBeCloseTo(1.15, 6);

    placeEnemy(world, { x: 16, z: 0, hp: 1000 });
    step(world, SIM_DT);
    const slot = world.weapons.slots.indexOf(findUpgradeIndex(world.data, 'rojao'));
    expect(world.weapons.cooldown[slot]!).toBeCloseTo(tier.cooldown * 0.8, 1);
    expect(world.weapons.shots.area[0]!).toBeCloseTo(tier.area * 1.15, 4);
  });

  it('sem acessório os fatores são neutros (0 / ×1 / ×1)', () => {
    const world = makeWorld();
    applyUpgradesById(world, ['rojao']);
    expect(world.stats.weaponExtraCount).toBe(0);
    expect(world.stats.weaponCooldownMultiplier).toBe(1);
    expect(world.stats.weaponAreaMultiplier).toBe(1);
  });
});
