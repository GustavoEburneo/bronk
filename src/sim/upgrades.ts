/**
 * Escolha de melhorias "Panfleto na Esquina" (decisão de 2026-11-16).
 *
 * Contrato com os consumidores (gameLoop e UI):
 * - `world.upgradeChoice !== null` sinaliza escolha aberta; o gameLoop para de
 *   chamar `tick` enquanto durar (a sim NÃO se pausa sozinha).
 * - A UI resolve com `chooseUpgrade(world, optionIndex)` e, no máximo uma vez
 *   por level-up, `rerollChoice(world)` — cheque `rerollAvailable` antes.
 * - Chamada inválida (sem escolha aberta, índice fora das opções, reroll já
 *   usado) lança `Error`: é bug do chamador, nunca estado alcançável pelo jogo.
 */
import type { GameData } from '../data/tables';
import type { UpgradeDef } from '../data/upgrades';
import { UPGRADE_CHOICE_COUNT, isPassiveUpgrade } from '../data/upgrades';
import { drawInPlace } from './rng';
import type { World } from './world';
import { isSimBlocked } from './world';
import { recomputeEffectiveStats } from './stats';

/** Índice da melhoria `id` em `data.upgrades`. Lança se não existir. */
export function findUpgradeIndex(data: GameData, id: string): number {
  for (let i = 0; i < data.upgrades.length; i++) {
    if (data.upgrades[i]!.id === id) return i;
  }
  throw new Error(`melhoria desconhecida: ${id}`);
}

/** Quantas armas diferentes o jogador tem (stack ≥ 1), dado um vetor de stacks. */
export function countOwnedWeapons(world: World, stacks: readonly number[]): number {
  let owned = 0;
  for (const slot of world.weapons.slots) {
    if (stacks[slot]! > 0) owned++;
  }
  return owned;
}

/** Quantas passivas diferentes o jogador tem (stack ≥ 1), dado um vetor de stacks. */
export function countOwnedPassives(world: World, stacks: readonly number[]): number {
  const upgrades = world.data.upgrades;
  let owned = 0;
  for (let i = 0; i < upgrades.length; i++) {
    if (stacks[i]! > 0 && isPassiveUpgrade(upgrades[i]!)) owned++;
  }
  return owned;
}

/**
 * VAGAS DA BUILD (2026-12-09): a melhoria `def`, ainda no stack 0, cabe? Arma
 * nova disputa `stats.weaponSlots`; passiva nova, `stats.passiveSlots`. Quem
 * já está em mãos (nível de arma, stack de passiva) nunca ocupa vaga nova.
 */
function hasFreeSlot(world: World, def: UpgradeDef, stacks: readonly number[]): boolean {
  if (def.weapon !== undefined) return countOwnedWeapons(world, stacks) < world.stats.weaponSlots;
  if (isPassiveUpgrade(def)) return countOwnedPassives(world, stacks) < world.stats.passiveSlots;
  return true;
}

/**
 * A melhoria `index` pode ser OFERECIDA (Panfleto, raspadinha) com os stacks
 * `stacks`? Não-fallback, abaixo do teto, sem filtro de outro personagem e
 * com vaga: arma ou passiva NOVA só enquanto couber (`hasFreeSlot`); com as
 * vagas cheias, só nível/stack do que o jogador já tem. Acessório de arma
 * (`requiresWeapon`) só para quem já tem pelo menos uma arma.
 */
export function isOfferable(world: World, index: number, stacks: readonly number[]): boolean {
  const def = world.data.upgrades[index]!;
  if (def.isFallback === true) return false;
  if (stacks[index]! >= def.maxStacks) return false;
  if (stacks[index]! === 0 && !hasFreeSlot(world, def, stacks)) return false;
  // Acessório de arma: inútil (e poluição) para quem ainda não tem arma.
  if (def.requiresWeapon === true && countOwnedWeapons(world, stacks) === 0) return false;
  const equippedId = world.data.characters[world.characterIndex]!.id;
  return def.characterId === undefined || def.characterId === equippedId;
}

/**
 * Aplica uma melhoria: incrementa o stack, recalcula os stats efetivos e
 * aplica a cura instantânea (clampada no maxHp JÁ melhorado — a marmita cura
 * contra o novo máximo). Lança se a melhoria já estiver no teto ou se for
 * filtrada (`characterId`) para outro personagem, ou se for arma ou passiva
 * NOVA com as vagas cheias — build inválida é bug do chamador, nunca estado
 * alcançável pelo jogo.
 */
export function applyUpgrade(world: World, upgradeIndex: number): void {
  const def = world.data.upgrades[upgradeIndex];
  if (def === undefined) {
    throw new Error(`índice de melhoria fora da tabela: ${upgradeIndex}`);
  }
  const equippedId = world.data.characters[world.characterIndex]!.id;
  if (def.characterId !== undefined && def.characterId !== equippedId) {
    throw new Error(
      `melhoria ${def.id} é exclusiva do personagem ${def.characterId} (equipado: ${equippedId})`,
    );
  }
  if (world.upgradeStacks[upgradeIndex]! >= def.maxStacks) {
    throw new Error(`melhoria ${def.id} já está no teto de ${def.maxStacks} stacks`);
  }
  if (world.upgradeStacks[upgradeIndex]! === 0 && !hasFreeSlot(world, def, world.upgradeStacks)) {
    const kind = def.weapon !== undefined ? 'arma' : 'passiva';
    const slots = def.weapon !== undefined ? world.stats.weaponSlots : world.stats.passiveSlots;
    throw new Error(`${kind} ${def.id} não cabe: limite de ${slots} vagas de ${kind} nesta run`);
  }

  world.upgradeStacks[upgradeIndex]!++;
  formEvolutions(world);
  recomputeEffectiveStats(world);

  if (def.healOnPick !== undefined) {
    world.player.hp = Math.min(world.player.hp + def.healOnPick, world.stats.maxHp);
  }
}

/**
 * EVOLUÇÕES (2026-12-03): se as duas melhorias de uma evolução ainda não
 * formada estão no teto, ela entra agora — os efeitos viram fontes extras de
 * stat (o chamador recalcula os stats em seguida). Sem RNG; no-op enquanto
 * nenhum par fecha.
 */
function formEvolutions(world: World): void {
  const { data, upgradeStacks } = world;
  for (let e = 0; e < data.evolutions.length; e++) {
    if (world.evolutions.includes(e)) continue;
    const def = data.evolutions[e]!;
    let complete = true;
    for (const id of def.requires) {
      const index = data.upgrades.findIndex((upgrade) => upgrade.id === id);
      if (index < 0 || upgradeStacks[index]! < data.upgrades[index]!.maxStacks) {
        complete = false;
        break;
      }
    }
    if (!complete) continue;
    world.evolutions.push(e);
    for (const effect of def.effects) world.extraSources.push({ effect, count: 1 });
  }
}

/**
 * Aplica uma sequência de melhorias por id, em ordem (montagem de build para
 * verificação, ex. `?melhorias=cafe,cafe,bocao`). Id desconhecido, teto de
 * stacks estourado ou arma/passiva nova sem vaga lançam: build de teste
 * inválida é bug do chamador.
 */
export function applyUpgradesById(world: World, ids: readonly string[]): void {
  for (const id of ids) {
    applyUpgrade(world, findUpgradeIndex(world.data, id));
  }
}

/**
 * Resolve a escolha aberta aplicando a opção `optionIndex` (0..options-1) e,
 * se a fila de level-ups não esvaziou, abre a próxima escolha imediatamente
 * (com o reroll renovado: ele é 1 por level-up).
 */
export function chooseUpgrade(world: World, optionIndex: number): void {
  const choice = world.upgradeChoice;
  if (choice === null) {
    throw new Error('chooseUpgrade sem escolha aberta');
  }
  if (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex >= choice.options.length) {
    throw new Error(`opção inválida: ${optionIndex} (há ${choice.options.length} opções)`);
  }

  applyUpgrade(world, choice.options[optionIndex]!);
  world.pendingLevelUps--;
  world.upgradeChoice = null;
  openPendingUpgradeChoice(world);
}

/** Redescarta as opções e sorteia novas. Só uma vez por level-up. */
export function rerollChoice(world: World): void {
  const choice = world.upgradeChoice;
  if (choice === null) {
    throw new Error('rerollChoice sem escolha aberta');
  }
  if (!choice.rerollAvailable) {
    throw new Error('reroll já usado nesta escolha');
  }
  choice.options = rollOptions(world);
  choice.rerollAvailable = false;
}

/**
 * Abre a escolha do próximo level-up da fila, se houver. Chamada no FIM do
 * tick, depois do dano de contato: morte e level-up no mesmo tick — a morte
 * vence e nenhuma escolha abre (status já saiu de 'running').
 */
export function openPendingUpgradeChoice(world: World): void {
  if (world.status !== 'running') return;
  // Outra decisão aberta (Panfleto, proposta do orelhão, raspadinha ou baú de
  // relíquia) vence a fila: o próximo Panfleto abre depois dela — os prêmios
  // da raspadinha, por exemplo, mudam o que ainda é elegível.
  if (isSimBlocked(world)) return;
  if (world.pendingLevelUps === 0) return;
  world.upgradeChoice = { options: rollOptions(world), rerollAvailable: true };
}

/**
 * Sorteia (via o RNG determinístico da sim) até UPGRADE_CHOICE_COUNT melhorias
 * distintas entre as elegíveis (`isOfferable`). Restando menos que isso, oferece
 * as que restam; pool esgotado, a opção única é o fallback. Fisher–Yates
 * parcial sobre a lista de elegíveis.
 */
function rollOptions(world: World): number[] {
  const { data, rng, upgradeStacks } = world;

  const eligible: number[] = [];
  let fallbackIndex = -1;
  for (let i = 0; i < data.upgrades.length; i++) {
    if (data.upgrades[i]!.isFallback === true) fallbackIndex = i;
    else if (isOfferable(world, i, upgradeStacks)) eligible.push(i);
  }

  if (eligible.length === 0) return [fallbackIndex];

  const count = Math.min(UPGRADE_CHOICE_COUNT, eligible.length);
  drawInPlace(eligible, count, rng);
  return eligible;
}
