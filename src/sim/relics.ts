/**
 * BAÚ DE RELÍQUIAS (2026-12-03): elite e mini-chefe soltam um baú; recolher
 * abre a escolha. Contrato igual ao do Panfleto e da raspadinha:
 * - `world.relicChoice !== null` sinaliza baú aberto; o gameLoop segura o
 *   tick (ver `isSimBlocked`).
 * - A UI resolve com `chooseRelic(world, optionIndex)` ou, se o jogador
 *   preferir a sorte, `tradeChestForScratchCard(world)`.
 * - As opções são sorteadas NA ABERTURA, no `lootRng` (nunca no RNG da sim).
 */
import { RELIC_CHOICE_COUNT } from '../data/relics';
import type { World } from './world';
import { openScratchCard } from './scratchCard';
import { recomputeEffectiveStats } from './stats';
import { openPendingUpgradeChoice } from './upgrades';

/**
 * Abre o baú com até `RELIC_CHOICE_COUNT` relíquias que o jogador ainda não
 * tem. Sem nenhuma sobrando (ou tabela vazia), o baú vira uma raspadinha.
 */
export function openRelicChest(world: World): void {
  if (world.relicChoice !== null) throw new Error('openRelicChest com baú já aberto');
  const available: number[] = [];
  for (let i = 0; i < world.data.relics.length; i++) {
    if (!world.relics.includes(i)) available.push(i);
  }
  if (available.length === 0) {
    openScratchCard(world);
    return;
  }
  const count = Math.min(RELIC_CHOICE_COUNT, available.length);
  for (let k = 0; k < count; k++) {
    const j = k + Math.floor(world.lootRng.next() * (available.length - k));
    const swap = available[k]!;
    available[k] = available[j]!;
    available[j] = swap;
  }
  available.length = count;
  world.relicChoice = { options: available };
}

/** Dá a relíquia `relicIndex` ao jogador (efeitos entram nos stats na hora). */
export function grantRelic(world: World, relicIndex: number): void {
  const def = world.data.relics[relicIndex];
  if (def === undefined) throw new Error(`índice de relíquia fora da tabela: ${relicIndex}`);
  if (world.relics.includes(relicIndex)) throw new Error(`relíquia repetida: ${def.id}`);
  world.relics.push(relicIndex);
  for (const effect of def.effects) world.extraSources.push({ effect, count: 1 });
  recomputeEffectiveStats(world);
  // Relíquia que mexe no HP máximo: a vida atual nunca fica acima do teto novo.
  if (world.player.hp > world.stats.maxHp) world.player.hp = world.stats.maxHp;
}

/** Relíquias por id, em ordem (override de verificação `?reliquias=`). */
export function grantRelicsById(world: World, ids: readonly string[]): void {
  for (const id of ids) {
    const index = world.data.relics.findIndex((def) => def.id === id);
    if (index < 0) throw new Error(`relíquia desconhecida: ${id}`);
    grantRelic(world, index);
  }
}

/** Resolve o baú levando a opção `optionIndex`. */
export function chooseRelic(world: World, optionIndex: number): void {
  const choice = world.relicChoice;
  if (choice === null) throw new Error('chooseRelic sem baú aberto');
  if (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex >= choice.options.length) {
    throw new Error(`opção de relíquia inválida: ${optionIndex}`);
  }
  world.relicChoice = null;
  grantRelic(world, choice.options[optionIndex]!);
  openPendingUpgradeChoice(world);
}

/** Resolve o baú trocando-o pela raspadinha (a aposta no lugar da certeza). */
export function tradeChestForScratchCard(world: World): void {
  if (world.relicChoice === null) throw new Error('tradeChestForScratchCard sem baú aberto');
  world.relicChoice = null;
  openScratchCard(world);
}
