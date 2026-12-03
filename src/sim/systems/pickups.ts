import type { World } from '../world';
import { isSimBlocked } from '../world';
import { openScratchCard } from '../scratchCard';
import { openRelicChest } from '../relics';

/**
 * Itens no chão (2026-12-03): o baú de elite/mini-chefe (escolha de relíquia)
 * ou uma raspadinha avulsa. Encostar (`data.raspadinha.collectRadius`)
 * recolhe e abre a decisão. No-op exato sem
 * item no chão. Uma decisão por vez: com Panfleto/proposta abertos, o item
 * espera no chão.
 */
export function updatePickups(world: World): void {
  if (world.pickups.length === 0) return;
  if (world.status !== 'running' || isSimBlocked(world)) return;

  const radius = world.data.raspadinha.collectRadius;
  const radiusSq = radius * radius;
  for (let i = 0; i < world.pickups.length; i++) {
    const pickup = world.pickups[i]!;
    const dx = pickup.x - world.player.x;
    const dz = pickup.z - world.player.z;
    if (dx * dx + dz * dz > radiusSq) continue;
    world.pickups.splice(i, 1);
    world.pickupsCollected++;
    if (pickup.kind === 'bau') openRelicChest(world);
    else openScratchCard(world);
    return;
  }
}
