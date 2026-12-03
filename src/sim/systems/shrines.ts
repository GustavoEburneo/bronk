import type { World } from '../world';
import { refreshMods } from '../mods';

/**
 * MALDIÇÕES opcionais (2026-12-03): ficar em cima de um santinho por
 * `data.shrines.channelSec` aceita a maldição dele (`data/curses.ts`). Sair
 * de cima zera a espera — passar correndo não aceita nada.
 *
 * No-op EXATO sem santinhos; não consome RNG.
 */
export function updateShrines(world: World, dt: number): void {
  const shrines = world.shrines;
  if (shrines.length === 0) return;
  const config = world.data.shrines;
  const channel = world.shrineChannel;
  const { player } = world;
  const radiusSq = config.radius * config.radius;

  let standingOn = -1;
  for (let i = 0; i < shrines.length; i++) {
    const shrine = shrines[i]!;
    if (shrine.taken) continue;
    const dx = shrine.x - player.x;
    const dz = shrine.z - player.z;
    if (dx * dx + dz * dz <= radiusSq) {
      standingOn = i;
      break;
    }
  }

  if (standingOn !== channel.index) {
    channel.index = standingOn;
    channel.progress = 0;
    return;
  }
  if (standingOn < 0) return;

  channel.progress += dt;
  if (channel.progress < config.channelSec) return;

  const shrine = shrines[standingOn]!;
  shrine.taken = true;
  world.curses.push(shrine.curseIndex);
  channel.index = -1;
  channel.progress = 0;
  refreshMods(world);
}
