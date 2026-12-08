import type { World } from '../world';
import type { WeaponDef, WeaponLevel } from '../../data/weapons';
import {
  BALL_REHIT_SEC,
  PUDDLE_EXTRA_OFFSET,
  PUDDLE_TICK_SEC,
  SALVO_SPREAD,
} from '../../data/weapons';
import { applyFlatHit, beginHitBatch, emitHitBatch } from '../combat';
import { enemyRadius } from '../enemyRank';
import { EnemyState } from '../enemyState';
import type { WeaponsState } from '../weaponState';
import {
  CHAIN_MAX_TARGETS,
  SHOT_CAPACITY,
  ShotKind,
  WEAPON_FX_CAPACITY,
  WeaponFxKind,
} from '../weaponState';

/**
 * ARMAS DE RUN (2026-12-03): disparo automático das armas contratadas no
 * level-up (`data/weapons.ts`). Roda logo depois da habilidade do personagem.
 *
 * - No-op EXATO sem arma equipada (e sem projétil vivo): nenhuma escrita,
 *   nenhum RNG — as runs sem arma seguem idênticas às de antes.
 * - Dano fixo do nível × multiplicador de dano da habilidade; acertos pelo
 *   `applyFlatHit` (sem crítico, empurrão ou álbum → não toca o RNG da sim).
 * - Só a chuva de coco sorteia (o alvo), no `weaponRng` próprio.
 * - Sem alvo no alcance a arma não dispara e a recarga segura em 0.
 */
export function updateWeapons(world: World, dt: number): void {
  const state = world.weapons;
  const { slots } = state;
  const stacks = world.upgradeStacks;

  let equipped = false;
  for (let s = 0; s < slots.length; s++) {
    if (stacks[slots[s]!]! > 0) {
      equipped = true;
      break;
    }
  }
  if (!equipped && state.shots.count === 0) return;

  // Janelas pós-acerto (pião e bola) dos inimigos vivos.
  const enemies = world.enemies;
  for (let i = 0; i < enemies.count; i++) {
    if (enemies.orbitHitCooldown[i]! > 0) enemies.orbitHitCooldown[i] = enemies.orbitHitCooldown[i]! - dt;
    if (enemies.ballHitCooldown[i]! > 0) enemies.ballHitCooldown[i] = enemies.ballHitCooldown[i]! - dt;
  }

  // Creatina, relíquias e árvore: o mesmo multiplicador da habilidade base.
  const damageScale = world.stats.abilityDamage / world.ability.damage;

  for (let s = 0; s < slots.length; s++) {
    const upgradeIndex = slots[s]!;
    const level = stacks[upgradeIndex]!;
    if (level <= 0) continue;
    const def = world.data.upgrades[upgradeIndex]!.weapon!;
    const base = def.levels[Math.min(level, def.levels.length) - 1]!;
    // Acessórios de arma: +projéteis/ataques, recarga e área. Sem acessório
    // os fatores são 0/1/1 e o nível sai idêntico ao da tabela.
    const tier = effectiveTier;
    tier.damage = base.damage;
    tier.cooldown = base.cooldown * world.stats.weaponCooldownMultiplier;
    tier.count = base.count + world.stats.weaponExtraCount;
    tier.area = base.area * world.stats.weaponAreaMultiplier;
    const damage = tier.damage * damageScale;

    if (def.kind === 'orbit') {
      updateOrbit(world, def, tier, damage, dt);
      continue;
    }

    state.cooldown[s] = state.cooldown[s]! - dt;
    if (state.cooldown[s]! > 0) continue;
    const fired = fire(world, def, tier, damage);
    // Disparou: o resto negativo carrega (cadência exata). Sem alvo: segura em 0.
    state.cooldown[s] = fired ? state.cooldown[s]! + tier.cooldown : 0;
  }

  updateShots(world, dt);
}

/** Nível da arma já com os acessórios (reaproveitado: sem alocar por tick). */
const effectiveTier: WeaponLevel = { damage: 0, cooldown: 0, count: 0, area: 0, line: '' };

function fire(world: World, def: WeaponDef, tier: WeaponLevel, damage: number): boolean {
  switch (def.kind) {
    case 'rocket':
      return fireStraight(world, def, tier, damage, ShotKind.Rocket, WeaponFxKind.RocketFire);
    case 'ball':
      return fireStraight(world, def, tier, damage, ShotKind.Ball, WeaponFxKind.BallKick);
    case 'chain':
      return fireChain(world, def, tier, damage);
    case 'puddle':
      return firePuddle(world, def, tier, damage);
    case 'drop':
      return fireDrop(world, def, tier, damage);
    case 'orbit':
      return false; // tratado antes (não tem disparo)
    default: {
      const unhandled: never = def.kind;
      throw new Error(`arma sem sistema: ${String(unhandled)}`);
    }
  }
}

// --- Pião (orbit) -----------------------------------------------------------

function updateOrbit(
  world: World,
  def: WeaponDef,
  tier: WeaponLevel,
  damage: number,
  dt: number,
): void {
  const state = world.weapons;
  const { player, enemies } = world;
  state.orbitAngle = (state.orbitAngle + def.speed * dt) % (Math.PI * 2);
  state.orbitCount = tier.count;
  state.orbitRadius = tier.area;

  let hits = 0;
  let hitX = 0;
  let hitZ = 0;
  beginHitBatch();
  for (let k = 0; k < tier.count; k++) {
    const angle = state.orbitAngle + (k / tier.count) * Math.PI * 2;
    const topX = player.x + Math.cos(angle) * tier.area;
    const topZ = player.z + Math.sin(angle) * tier.area;
    for (let i = 0; i < enemies.count; i++) {
      if (enemies.state[i] !== EnemyState.Chasing) continue;
      if (enemies.orbitHitCooldown[i]! > 0) continue;
      const reach = def.hitRadius + enemyRadius(world, i);
      const dx = enemies.posX[i]! - topX;
      const dz = enemies.posZ[i]! - topZ;
      if (dx * dx + dz * dz > reach * reach) continue;
      if (hits === 0) {
        hitX = topX;
        hitZ = topZ;
      }
      hits++;
      enemies.orbitHitCooldown[i] = tier.cooldown;
      applyFlatHit(world, i, damage);
    }
  }
  emitHitBatch(world);
  if (hits > 0) pushFx(state, WeaponFxKind.TopHit, hitX, hitZ, def.hitRadius);
}

// --- Rojão e Capotão (projéteis em linha reta) --------------------------------

function fireStraight(
  world: World,
  def: WeaponDef,
  tier: WeaponLevel,
  damage: number,
  kind: number,
  fxKind: number,
): boolean {
  const { player, enemies } = world;
  const target = nearestEnemy(world, player.x, player.z, def.range, 0);
  if (target < 0) return false;

  const aim = Math.atan2(enemies.posZ[target]! - player.z, enemies.posX[target]! - player.x);
  for (let k = 0; k < tier.count; k++) {
    const angle = aim + (k - (tier.count - 1) / 2) * SALVO_SPREAD;
    const slot = allocShot(world.weapons, kind, player.x, player.z, def.duration, damage, tier.area);
    if (slot < 0) break;
    world.weapons.shots.dirX[slot] = Math.cos(angle);
    world.weapons.shots.dirZ[slot] = Math.sin(angle);
  }
  pushFx(world.weapons, fxKind, player.x, player.z, tier.area);
  return true;
}

// --- Gato de Luz (chain) -------------------------------------------------------

const chainHit = new Int32Array(CHAIN_MAX_TARGETS);

function fireChain(world: World, def: WeaponDef, tier: WeaponLevel, damage: number): boolean {
  const { player, enemies } = world;
  const chain = world.weapons.chain;
  let target = nearestEnemy(world, player.x, player.z, def.range, 0);
  if (target < 0) return false;

  const jumps = Math.min(tier.count, CHAIN_MAX_TARGETS);
  chain.x[0] = player.x;
  chain.z[0] = player.z;
  let hits = 0;
  beginHitBatch();
  while (target >= 0 && hits < jumps) {
    const x = enemies.posX[target]!;
    const z = enemies.posZ[target]!;
    chainHit[hits] = target;
    hits++;
    chain.x[hits] = x;
    chain.z[hits] = z;
    applyFlatHit(world, target, damage);
    target = nearestEnemy(world, x, z, tier.area, hits);
  }
  emitHitBatch(world);
  chain.count = hits;
  chain.tick = world.tickCount;
  pushFx(world.weapons, WeaponFxKind.ChainZap, chain.x[1]!, chain.z[1]!, tier.area);
  return true;
}

// --- Dendê Fervendo (puddle) ---------------------------------------------------

function firePuddle(world: World, def: WeaponDef, tier: WeaponLevel, damage: number): boolean {
  const { player, enemies } = world;
  const target = nearestEnemy(world, player.x, player.z, def.range, 0);
  if (target < 0) return false;
  // 1ª poça aos pés; as extras (acessório) em volta, a começar pelo lado do
  // inimigo mais próximo.
  const aim = Math.atan2(enemies.posZ[target]! - player.z, enemies.posX[target]! - player.x);
  const extras = tier.count - 1;
  let dropped = false;
  for (let k = 0; k < tier.count; k++) {
    let x = player.x;
    let z = player.z;
    if (k > 0) {
      const angle = aim + ((k - 1) / extras) * Math.PI * 2;
      x += Math.cos(angle) * tier.area * PUDDLE_EXTRA_OFFSET;
      z += Math.sin(angle) * tier.area * PUDDLE_EXTRA_OFFSET;
    }
    const slot = allocShot(world.weapons, ShotKind.Puddle, x, z, def.duration, damage, tier.area);
    if (slot < 0) break;
    // Primeiro pulso logo: quem já está em cima sente a poça cair.
    world.weapons.shots.pulse[slot] = 0.1;
    pushFx(world.weapons, WeaponFxKind.PuddleDrop, x, z, tier.area);
    dropped = true;
  }
  return dropped;
}

// --- Chuva de Coco (drop) ------------------------------------------------------

function fireDrop(world: World, def: WeaponDef, tier: WeaponLevel, damage: number): boolean {
  const { player, enemies } = world;
  const rangeSq = def.range * def.range;
  let candidates = 0;
  for (let i = 0; i < enemies.count; i++) {
    if (enemies.state[i] !== EnemyState.Chasing) continue;
    const dx = enemies.posX[i]! - player.x;
    const dz = enemies.posZ[i]! - player.z;
    if (dx * dx + dz * dz <= rangeSq) candidates++;
  }
  if (candidates === 0) return false;

  for (let k = 0; k < tier.count; k++) {
    // Sorteia o n-ésimo candidato (2ª passada acha quem é).
    let pick = Math.floor(world.weaponRng.next() * candidates);
    for (let i = 0; i < enemies.count; i++) {
      if (enemies.state[i] !== EnemyState.Chasing) continue;
      const dx = enemies.posX[i]! - player.x;
      const dz = enemies.posZ[i]! - player.z;
      if (dx * dx + dz * dz > rangeSq) continue;
      if (pick > 0) {
        pick--;
        continue;
      }
      const slot = allocShot(
        world.weapons,
        ShotKind.Drop,
        enemies.posX[i]!,
        enemies.posZ[i]!,
        def.duration,
        damage,
        tier.area,
      );
      if (slot >= 0) {
        pushFx(world.weapons, WeaponFxKind.CocoFall, enemies.posX[i]!, enemies.posZ[i]!, tier.area);
      }
      break;
    }
  }
  return true;
}

// --- Projéteis e zonas vivas ---------------------------------------------------

function updateShots(world: World, dt: number): void {
  const state = world.weapons;
  const shots = state.shots;
  const { enemies } = world;
  const limit = world.arenaHalfSize;

  for (let n = shots.count - 1; n >= 0; n--) {
    const kind = shots.kind[n]!;
    shots.prevX[n] = shots.x[n]!;
    shots.prevZ[n] = shots.z[n]!;
    shots.life[n] = shots.life[n]! - dt;
    const expired = shots.life[n]! <= 0;

    if (kind === ShotKind.Rocket) {
      const speed = rocketSpeed(world);
      shots.x[n] = shots.x[n]! + shots.dirX[n]! * speed * dt;
      shots.z[n] = shots.z[n]! + shots.dirZ[n]! * speed * dt;
      const x = shots.x[n]!;
      const z = shots.z[n]!;
      let touched = expired || Math.abs(x) > limit || Math.abs(z) > limit;
      if (!touched) {
        const hitRadius = rocketHitRadius(world);
        for (let i = 0; i < enemies.count; i++) {
          if (enemies.state[i] !== EnemyState.Chasing) continue;
          const reach = hitRadius + enemyRadius(world, i);
          const dx = enemies.posX[i]! - x;
          const dz = enemies.posZ[i]! - z;
          if (dx * dx + dz * dz <= reach * reach) {
            touched = true;
            break;
          }
        }
      }
      if (touched) {
        blast(world, x, z, shots.area[n]!, shots.damage[n]!);
        pushFx(state, WeaponFxKind.RocketBlast, x, z, shots.area[n]!);
        freeShot(state, n);
      }
    } else if (kind === ShotKind.Ball) {
      const speed = ballSpeed(world);
      shots.x[n] = shots.x[n]! + shots.dirX[n]! * speed * dt;
      shots.z[n] = shots.z[n]! + shots.dirZ[n]! * speed * dt;
      const x = shots.x[n]!;
      const z = shots.z[n]!;
      const radius = shots.area[n]!;
      beginHitBatch();
      for (let i = 0; i < enemies.count; i++) {
        if (enemies.state[i] !== EnemyState.Chasing) continue;
        if (enemies.ballHitCooldown[i]! > 0) continue;
        const reach = radius + enemyRadius(world, i);
        const dx = enemies.posX[i]! - x;
        const dz = enemies.posZ[i]! - z;
        if (dx * dx + dz * dz > reach * reach) continue;
        enemies.ballHitCooldown[i] = BALL_REHIT_SEC;
        applyFlatHit(world, i, shots.damage[n]!);
      }
      emitHitBatch(world);
      if (expired || Math.abs(x) > limit || Math.abs(z) > limit) freeShot(state, n);
    } else if (kind === ShotKind.Puddle) {
      shots.pulse[n] = shots.pulse[n]! - dt;
      if (shots.pulse[n]! <= 0) {
        shots.pulse[n] = shots.pulse[n]! + PUDDLE_TICK_SEC;
        blast(world, shots.x[n]!, shots.z[n]!, shots.area[n]!, shots.damage[n]!);
      }
      if (expired) freeShot(state, n);
    } else if (expired) {
      // Coco: cai no fim do atraso.
      blast(world, shots.x[n]!, shots.z[n]!, shots.area[n]!, shots.damage[n]!);
      pushFx(state, WeaponFxKind.CocoImpact, shots.x[n]!, shots.z[n]!, shots.area[n]!);
      freeShot(state, n);
    }
  }
}

/** Dano em área: todo inimigo perseguindo dentro do raio (medido até a borda dele). */
function blast(world: World, x: number, z: number, radius: number, damage: number): void {
  const { enemies } = world;
  beginHitBatch();
  for (let i = 0; i < enemies.count; i++) {
    if (enemies.state[i] !== EnemyState.Chasing) continue;
    const reach = radius + enemyRadius(world, i);
    const dx = enemies.posX[i]! - x;
    const dz = enemies.posZ[i]! - z;
    if (dx * dx + dz * dz > reach * reach) continue;
    applyFlatHit(world, i, damage);
  }
  emitHitBatch(world);
}

/**
 * Inimigo perseguindo mais próximo de (x, z) dentro de `range`, pulando os
 * `skip` primeiros de `chainHit` (os já atingidos pelo raio). -1 = ninguém.
 */
function nearestEnemy(world: World, x: number, z: number, range: number, skip: number): number {
  const { enemies } = world;
  let best = -1;
  let bestSq = range * range;
  for (let i = 0; i < enemies.count; i++) {
    if (enemies.state[i] !== EnemyState.Chasing) continue;
    const dx = enemies.posX[i]! - x;
    const dz = enemies.posZ[i]! - z;
    const distSq = dx * dx + dz * dz;
    if (distSq > bestSq) continue;
    let already = false;
    for (let h = 0; h < skip; h++) {
      if (chainHit[h] === i) {
        already = true;
        break;
      }
    }
    if (already) continue;
    best = i;
    bestSq = distSq;
  }
  return best;
}

/** Velocidade/raio do rojão e da bola: lidos da tabela (um desenho por arma). */
function weaponOfKind(world: World, kind: WeaponDef['kind']): WeaponDef {
  const { slots } = world.weapons;
  for (let s = 0; s < slots.length; s++) {
    const def = world.data.upgrades[slots[s]!]!.weapon!;
    if (def.kind === kind) return def;
  }
  throw new Error(`projétil vivo sem arma na tabela: ${kind}`);
}
function rocketSpeed(world: World): number {
  return weaponOfKind(world, 'rocket').speed;
}
function rocketHitRadius(world: World): number {
  return weaponOfKind(world, 'rocket').hitRadius;
}
function ballSpeed(world: World): number {
  return weaponOfKind(world, 'ball').speed;
}

function allocShot(
  state: WeaponsState,
  kind: number,
  x: number,
  z: number,
  life: number,
  damage: number,
  area: number,
): number {
  const shots = state.shots;
  if (shots.count >= SHOT_CAPACITY) return -1;
  const n = shots.count;
  shots.count++;
  shots.kind[n] = kind;
  shots.x[n] = x;
  shots.z[n] = z;
  shots.prevX[n] = x;
  shots.prevZ[n] = z;
  shots.dirX[n] = 0;
  shots.dirZ[n] = 0;
  shots.life[n] = life;
  shots.maxLife[n] = life;
  shots.damage[n] = damage;
  shots.area[n] = area;
  shots.pulse[n] = 0;
  return n;
}

function freeShot(state: WeaponsState, index: number): void {
  const shots = state.shots;
  const last = shots.count - 1;
  if (index !== last) {
    shots.kind[index] = shots.kind[last]!;
    shots.x[index] = shots.x[last]!;
    shots.z[index] = shots.z[last]!;
    shots.prevX[index] = shots.prevX[last]!;
    shots.prevZ[index] = shots.prevZ[last]!;
    shots.dirX[index] = shots.dirX[last]!;
    shots.dirZ[index] = shots.dirZ[last]!;
    shots.life[index] = shots.life[last]!;
    shots.maxLife[index] = shots.maxLife[last]!;
    shots.damage[index] = shots.damage[last]!;
    shots.area[index] = shots.area[last]!;
    shots.pulse[index] = shots.pulse[last]!;
  }
  shots.count = last;
}

function pushFx(state: WeaponsState, kind: number, x: number, z: number, size: number): void {
  const fx = state.fx;
  const slot = fx.total % WEAPON_FX_CAPACITY;
  fx.kind[slot] = kind;
  fx.x[slot] = x;
  fx.z[slot] = z;
  fx.size[slot] = size;
  fx.total++;
}
