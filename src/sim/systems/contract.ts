import type { World } from '../world';
import { refreshMods } from '../mods';

/**
 * Contrato do orelhão em andamento (2026-12-03): conta o tempo, confere a meta
 * e encerra. No-op EXATO sem contrato ativo (regra de sistema novo do TECH).
 *
 * - `killTarget` (Bico): bateu a meta dentro do prazo → +1 escolha de panfleto
 *   (entra na fila de level-ups, aberta no fim do tick) e `contractsWon++`;
 *   estourou o prazo → `contractsLost++`, sem prêmio.
 * - `modifier` (Hora do Rush, Cobrança): o prêmio É o período; ao fim do
 *   prazo os multiplicadores voltam a 1 e conta como cumprido.
 */
export function updateContract(world: World, dt: number): void {
  const contract = world.contract;
  if (contract === null) return;

  const def = world.data.orelhaoOffers[contract.offerIndex]!;
  if (def.effect.kind === 'killTarget') {
    if (world.kills - contract.killsAtStart >= contract.killTarget) {
      world.pendingLevelUps++;
      world.contractsWon++;
      endContract(world);
      return;
    }
  }

  contract.remainingSec -= dt;
  if (contract.remainingSec > 0) return;

  if (def.effect.kind === 'killTarget') world.contractsLost++;
  else world.contractsWon++;
  endContract(world);
}

function endContract(world: World): void {
  world.contract = null;
  // Sobram só os multiplicadores das maldições (1 sem nenhuma).
  refreshMods(world);
}
