/**
 * Raspadinha (2026-12-03, GDD "Leva Dopamina e Identidade"): drop de elite.
 * Contrato igual ao do Panfleto e da proposta:
 * - `world.scratchCard !== null` sinaliza cartão aberto; o gameLoop segura o
 *   tick (ver `isSimBlocked`).
 * - A UI resolve com `claimScratchCard(world)` depois de o jogador raspar.
 * - Os prêmios são sorteados NA ABERTURA, no `eventRng` (nunca no RNG da
 *   sim), e aplicados no resgate — raspar é só revelar.
 */
import type { World } from './world';
import { applyUpgrade, openPendingUpgradeChoice } from './upgrades';

/** Abre o cartão sorteando quantos e quais prêmios. Lança se já houver um. */
export function openScratchCard(world: World): void {
  if (world.scratchCard !== null) throw new Error('openScratchCard com cartão já aberto');
  const { data, eventRng } = world;

  // Quantos prêmios: sorteio por peso em `prizeCounts`.
  const table = data.raspadinha.prizeCounts;
  let total = 0;
  for (const entry of table) total += entry.weight;
  let roll = eventRng.next() * total;
  let count = table[table.length - 1]!.count;
  for (const entry of table) {
    roll -= entry.weight;
    if (roll < 0) {
      count = entry.count;
      break;
    }
  }

  // Quais: mesma elegibilidade do Panfleto (não-fallback, abaixo do teto,
  // sem filtro de outro personagem), contando os stacks JÁ prometidos por
  // este cartão — dois prêmios não podem estourar o teto juntos.
  const equippedId = data.characters[world.characterIndex]!.id;
  const promised = world.upgradeStacks.slice();
  let fallbackIndex = -1;
  for (let i = 0; i < data.upgrades.length; i++) {
    if (data.upgrades[i]!.isFallback === true) fallbackIndex = i;
  }

  const prizes: number[] = [];
  const eligible: number[] = [];
  for (let n = 0; n < count; n++) {
    eligible.length = 0;
    for (let i = 0; i < data.upgrades.length; i++) {
      const def = data.upgrades[i]!;
      if (def.isFallback === true) continue;
      if (promised[i]! >= def.maxStacks) continue;
      if (def.characterId !== undefined && def.characterId !== equippedId) continue;
      eligible.push(i);
    }
    // Sorteia SEMPRE (mesmo com pool esgotado): o consumo do eventRng por
    // cartão depende só de `count`, não do build.
    const pick = eventRng.next();
    const index =
      eligible.length === 0
        ? fallbackIndex
        : eligible[Math.min(eligible.length - 1, Math.floor(pick * eligible.length))]!;
    prizes.push(index);
    promised[index] = promised[index]! + 1;
  }

  world.scratchCard = { prizes };
}

/** Resgata: aplica os prêmios, fecha o cartão e solta a fila de level-ups. */
export function claimScratchCard(world: World): void {
  const card = world.scratchCard;
  if (card === null) throw new Error('claimScratchCard sem cartão aberto');
  for (const upgradeIndex of card.prizes) applyUpgrade(world, upgradeIndex);
  world.scratchCard = null;
  world.scratchCardsClaimed++;
  openPendingUpgradeChoice(world);
}
