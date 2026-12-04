import type { CratePickup, World } from '../world';
import { isSimBlocked } from '../world';
import { MAX_WEAPONS } from '../../data/weapons';
import { openScratchCard } from '../scratchCard';
import { openRelicChest } from '../relics';
import { applyUpgrade, countOwnedWeapons } from '../upgrades';

/**
 * Itens no chão (2026-12-03): o baú de elite/mini-chefe (escolha de relíquia)
 * ou uma raspadinha avulsa. Encostar (`data.raspadinha.collectRadius`)
 * recolhe e abre a decisão. No-op exato sem
 * item no chão. Uma decisão por vez: com Panfleto/proposta abertos, o item
 * espera no chão.
 *
 * Caixote do "Caiu do Caminhão" (2026-12-04): encostar leva o conteúdo NA
 * HORA, sem modal, e os irmãos da mesma entrega somem; vencido o prazo sem
 * ninguém pegar, "o povo levou" a entrega inteira.
 */
export function updatePickups(world: World): void {
  if (world.pickups.length === 0) return;
  if (world.status !== 'running' || isSimBlocked(world)) return;

  expireCrates(world);

  const radius = world.data.raspadinha.collectRadius;
  const radiusSq = radius * radius;
  for (let i = 0; i < world.pickups.length; i++) {
    const pickup = world.pickups[i]!;
    const dx = pickup.x - world.player.x;
    const dz = pickup.z - world.player.z;
    if (dx * dx + dz * dz > radiusSq) continue;
    if (pickup.kind === 'caixote') {
      removeDelivery(world, pickup.deliveryId);
      takeCrate(world, pickup);
      return;
    }
    world.pickups.splice(i, 1);
    world.pickupsCollected++;
    if (pickup.kind === 'bau') openRelicChest(world);
    else openScratchCard(world);
    return;
  }
}

/**
 * Entrega o conteúdo do caixote. O build pode ter mudado desde o sorteio (a
 * arma chegou ao teto pelo Panfleto): o que não cabe mais vira raspadinha.
 */
function takeCrate(world: World, crate: CratePickup): void {
  const delivery = world.delivery;
  delivery.taken++;
  const index = crate.upgradeIndex;
  const def = index >= 0 ? world.data.upgrades[index] : undefined;
  const stacks = def === undefined ? 0 : world.upgradeStacks[index]!;
  const fits =
    def !== undefined &&
    stacks < def.maxStacks &&
    (stacks > 0 || countOwnedWeapons(world, world.upgradeStacks) < MAX_WEAPONS);
  if (fits) {
    delivery.lastTaken = index;
    applyUpgrade(world, index);
  } else {
    delivery.lastTaken = -1;
    openScratchCard(world);
  }
}

/** Some com os caixotes cujo prazo venceu (uma entrega perdida conta uma vez). */
function expireCrates(world: World): void {
  for (let i = 0; i < world.pickups.length; i++) {
    const pickup = world.pickups[i]!;
    if (pickup.kind !== 'caixote' || world.time < pickup.expiresAt) continue;
    removeDelivery(world, pickup.deliveryId);
    world.delivery.expired++;
    i = -1; // a lista mudou: recomeça (no máximo uma vez por entrega viva)
  }
}

function removeDelivery(world: World, deliveryId: number): void {
  for (let i = world.pickups.length - 1; i >= 0; i--) {
    const pickup = world.pickups[i]!;
    if (pickup.kind === 'caixote' && pickup.deliveryId === deliveryId) world.pickups.splice(i, 1);
  }
}
