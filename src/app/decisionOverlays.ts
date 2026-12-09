import { acceptOffer, declineOffer } from '../sim/orelhaoOffer';
import { chooseRelic, tradeChestForScratchCard } from '../sim/relics';
import { claimScratchCard } from '../sim/scratchCard';
import { chooseUpgrade, rerollChoice } from '../sim/upgrades';
import type { World } from '../sim/world';
import { isSimBlocked } from '../sim/world';
import { createOrelhaoOverlay } from '../ui/orelhaoOverlay';
import { createRelicOverlay } from '../ui/relicOverlay';
import { createScratchOverlay } from '../ui/scratchOverlay';
import { createUpgradeOverlay } from '../ui/upgradeOverlay';

export interface DecisionOverlaysDeps {
  /** World da partida em curso (o restart troca o objeto), ou null fora dela. */
  getWorld(): World | null;
  /** Re-trava o ponteiro quando a decisão devolve o controle ao jogador. */
  lockPointer(): void;
}

export interface DecisionOverlays {
  /** Algum dos quatro overlays está na tela? */
  readonly anyVisible: boolean;
  /** Reconcilia os quatro com o estado do world (barato; chamar todo frame). */
  sync(world: World): void;
}

/**
 * Liga os quatro overlays de DECISÃO que pausam a sim — Panfleto (melhoria),
 * proposta do orelhão, raspadinha e baú de relíquias — às ações da simulação.
 *
 * Mesmo desenho nos quatro: os callbacks releem o world atual e checam o
 * estado antes de agir — chamada inválida lança por contrato da sim, e clique
 * + tecla podem chegar no mesmo frame.
 */
export function createDecisionOverlays(deps: DecisionOverlaysDeps): DecisionOverlays {
  const { getWorld, lockPointer } = deps;

  const upgradeOverlay = createUpgradeOverlay({
    choose(optionIndex) {
      const world = getWorld();
      const choice = world?.upgradeChoice;
      if (world === null || choice === null || choice === undefined) return;
      if (optionIndex >= choice.options.length) return;
      chooseUpgrade(world, optionIndex);
      // Re-sincroniza já: a fila pode reabrir a escolha no mesmo instante.
      upgradeOverlay.sync(world);
      // Escolha fechou de vez (fila vazia): re-trava o ponteiro NESTE clique —
      // sem isso o jogador tinha que clicar na tela para a câmera voltar
      // (correção de 2026-11-24). Fila reaberta: a pausa segue e o lock espera.
      if (!isSimBlocked(world)) lockPointer();
    },
    reroll() {
      const world = getWorld();
      if (world === null || world.upgradeChoice === null) return;
      if (!world.upgradeChoice.rerollAvailable) return;
      rerollChoice(world);
      upgradeOverlay.sync(world);
    },
  });

  const orelhaoOverlay = createOrelhaoOverlay({
    accept() {
      const world = getWorld();
      if (world === null || world.orelhaoOffer === null) return;
      acceptOffer(world);
      resyncAfterDecision(world);
    },
    decline() {
      const world = getWorld();
      if (world === null || world.orelhaoOffer === null) return;
      declineOffer(world);
      resyncAfterDecision(world);
    },
  });

  const scratchOverlay = createScratchOverlay(() => {
    const world = getWorld();
    if (world === null || world.scratchCard === null) return;
    claimScratchCard(world);
    resyncAfterDecision(world);
  });

  // Baú de relíquias: levar uma ou trocar pela raspadinha.
  const relicOverlay = createRelicOverlay({
    choose(optionIndex) {
      const world = getWorld();
      const choice = world?.relicChoice;
      if (world === null || choice === null || choice === undefined) return;
      if (optionIndex >= choice.options.length) return;
      chooseRelic(world, optionIndex);
      resyncAfterDecision(world);
    },
    trade() {
      const world = getWorld();
      if (world === null || world.relicChoice === null) return;
      tradeChestForScratchCard(world);
      resyncAfterDecision(world);
    },
  });

  /**
   * A proposta vence o Panfleto (a sim só abre um por vez); sincronizar todos
   * é barato e cobre a troca de um pelo outro no mesmo frame.
   */
  function sync(world: World): void {
    orelhaoOverlay.sync(world);
    relicOverlay.sync(world);
    scratchOverlay.sync(world);
    upgradeOverlay.sync(world);
  }

  /**
   * Depois de uma decisão: reconcilia os overlays já (a proposta resolvida
   * pode abrir o Panfleto que esperava atrás dela) e re-trava o ponteiro se a
   * sim voltou a andar.
   */
  function resyncAfterDecision(world: World): void {
    sync(world);
    if (!isSimBlocked(world)) lockPointer();
  }

  return {
    get anyVisible(): boolean {
      return (
        upgradeOverlay.visible ||
        orelhaoOverlay.visible ||
        relicOverlay.visible ||
        scratchOverlay.visible
      );
    },
    sync,
  };
}
