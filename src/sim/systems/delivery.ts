import type { World } from '../world';
import { MAX_WEAPONS } from '../../data/weapons';
import { DROP_CLEARANCE, pushOutOfObstacles, pushed } from '../obstacles';
import { countOwnedWeapons } from '../upgrades';

/** Conteúdo "raspadinha" de um caixote (não há arma que caiba). */
export const CRATE_SCRATCH = -1;

/**
 * "CAIU DO CAMINHÃO" (2026-12-04): a ÚNICA fonte de arma nova da run. Nos
 * horários do mapa um caminhão passa PERTO do jogador — sem ferir ninguém —
 * e derruba caixotes abertos ao longo da faixa; a escolha é no espaço, com a
 * horda em cima e sem pausa (`systems/pickups.ts` resolve o toque).
 *
 * Ciclo: `idle` → (relógio) → `warning` por `warnSec` (faixa marcada a
 * `laneOffset` do jogador; o conteúdo é sorteado aqui) → `passing` (cada
 * caixote cai quando a FRENTE do caminhão cruza o ponto dele) → `idle`.
 *
 * Conteúdo de cada caixote, por prioridade:
 *  1. arma que o jogador não tem, enquanto houver vaga (`MAX_WEAPONS`);
 *  2. +1 nível de uma arma em mãos abaixo do teto;
 *  3. raspadinha (`CRATE_SCRATCH`).
 * Nunca repete arma dentro da mesma entrega.
 *
 * - No-op EXATO em mapa sem `delivery`, sem arma na tabela e antes do
 *   primeiro horário.
 * - Aleatoriedade só no `deliveryRng` — nenhum outro RNG ganha consumo.
 */
export function updateDelivery(world: World, dt: number): void {
  const config = world.deliveryConfig;
  if (config === null || world.weapons.slots.length === 0) return;
  const delivery = world.delivery;

  if (delivery.state === 'idle') {
    if (delivery.started >= config.atSec.length) return;
    if (world.time < config.atSec[delivery.started]!) return;
    const rng = world.deliveryRng;
    delivery.axis = rng.next() < 0.5 ? 0 : 1;
    delivery.dir = rng.next() < 0.5 ? -1 : 1;
    const side = rng.next() < 0.5 ? -1 : 1;
    const alongX = delivery.axis === 0;
    const half = ((config.crateCount - 1) * config.crateSpacing) / 2;
    const limit = world.arenaHalfSize - DROP_CLEARANCE;
    // A faixa passa AO LADO do jogador; se o lado sorteado sai da arena, vira.
    const across = alongX ? world.player.z : world.player.x;
    let lane = across + side * config.laneOffset;
    if (lane > limit || lane < -limit) lane = across - side * config.laneOffset;
    delivery.lane = clamp(lane, -limit, limit);
    delivery.center = clamp(alongX ? world.player.x : world.player.z, -limit + half, limit - half);
    delivery.contents = rollContents(world, config.crateCount);
    delivery.dropped = 0;
    delivery.timer = config.warnSec;
    delivery.state = 'warning';
    delivery.started++;
    return;
  }

  if (delivery.state === 'warning') {
    delivery.timer -= dt;
    if (delivery.timer > 0) return;
    delivery.state = 'passing';
    delivery.pos = delivery.center - delivery.dir * config.runway;
    delivery.prevPos = delivery.pos;
    return;
  }

  // passing: avança e solta o caixote cujo ponto a frente cruzou.
  const to = delivery.pos + delivery.dir * config.speed * dt;
  delivery.prevPos = delivery.pos;
  delivery.pos = to;
  const half = ((config.crateCount - 1) * config.crateSpacing) / 2;
  while (delivery.dropped < config.crateCount) {
    const along =
      delivery.center + delivery.dir * (delivery.dropped * config.crateSpacing - half);
    if ((to - along) * delivery.dir < 0) break;
    dropCrate(world, along, delivery.contents[delivery.dropped]!, config.crateLifeSec);
    delivery.dropped++;
  }
  if ((to - delivery.center) * delivery.dir > config.runway + config.length) {
    delivery.state = 'idle';
  }
}

function dropCrate(world: World, along: number, upgradeIndex: number, lifeSec: number): void {
  const delivery = world.delivery;
  let x = delivery.axis === 0 ? along : delivery.lane;
  let z = delivery.axis === 0 ? delivery.lane : along;
  if (pushOutOfObstacles(world.obstacles, x, z, DROP_CLEARANCE)) {
    x = pushed.x;
    z = pushed.z;
  }
  const limit = world.arenaHalfSize - DROP_CLEARANCE;
  world.pickups.push({
    x: clamp(x, -limit, limit),
    z: clamp(z, -limit, limit),
    kind: 'caixote',
    upgradeIndex,
    deliveryId: delivery.started - 1,
    expiresAt: world.time + lifeSec,
  });
}

/** Sorteia o conteúdo dos `count` caixotes (ver prioridades no topo). */
function rollContents(world: World, count: number): number[] {
  const { data, upgradeStacks, deliveryRng } = world;
  const equippedId = data.characters[world.characterIndex]!.id;
  const fresh: number[] = [];
  const owned: number[] = [];
  for (const slot of world.weapons.slots) {
    const def = data.upgrades[slot]!;
    if (def.characterId !== undefined && def.characterId !== equippedId) continue;
    const stacks = upgradeStacks[slot]!;
    if (stacks === 0) fresh.push(slot);
    else if (stacks < def.maxStacks) owned.push(slot);
  }
  shuffle(fresh, deliveryRng);
  shuffle(owned, deliveryRng);

  // Vaga livre: os caixotes são alternativas (o jogador leva UM), então basta
  // haver 1 vaga para todos poderem trazer arma nova.
  const hasRoom = countOwnedWeapons(world, upgradeStacks) < MAX_WEAPONS;
  const contents: number[] = [];
  for (let n = 0; n < count; n++) {
    if (hasRoom && fresh.length > 0) contents.push(fresh.pop()!);
    else if (owned.length > 0) contents.push(owned.pop()!);
    else contents.push(CRATE_SCRATCH);
  }
  return contents;
}

function shuffle(list: number[], rng: { next(): number }): void {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    const swap = list[i]!;
    list[i] = list[j]!;
    list[j] = swap;
  }
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}
