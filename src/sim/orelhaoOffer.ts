/**
 * Proposta do orelhão (2026-12-03). Contrato com os consumidores, espelhando
 * o Panfleto (`upgrades.ts`):
 * - `world.orelhaoOffer !== null` sinaliza proposta aberta; o gameLoop para de
 *   chamar `tick` enquanto durar (a sim NÃO se pausa sozinha).
 * - A UI resolve com `acceptOffer(world)` ou `declineOffer(world)`.
 * - Chamada sem proposta aberta lança `Error`: é bug do chamador.
 */
import type { World } from './world';
import { killTargetFor } from '../data/orelhaoOffers';
import { openPendingUpgradeChoice } from './upgrades';

/** Índice da proposta `id` em `data.orelhaoOffers`. Lança se não existir. */
export function findOfferIndex(world: World, id: string): number {
  const index = world.data.orelhaoOffers.findIndex((def) => def.id === id);
  if (index < 0) throw new Error(`proposta de orelhão desconhecida: ${id}`);
  return index;
}

/**
 * Abre a proposta `offerIndex` para o orelhão de ordem `order` (0-based),
 * com `declineReward` bananas na recusa. Usada pelo `updateOrelhoes` e pelo
 * override de verificação `?proposta=`.
 */
export function openOffer(
  world: World,
  offerIndex: number,
  order: number,
  declineReward: number,
): void {
  const def = world.data.orelhaoOffers[offerIndex];
  if (def === undefined) throw new Error(`índice de proposta fora da tabela: ${offerIndex}`);
  world.orelhaoOffer = {
    offerIndex,
    declineReward,
    killTarget: def.effect.kind === 'killTarget' ? killTargetFor(def.effect.targets, order) : 0,
  };
}

/** Recusa: paga as bananas do orelhão (a regra antiga vira a opção segura). */
export function declineOffer(world: World): void {
  const offer = world.orelhaoOffer;
  if (offer === null) throw new Error('declineOffer sem proposta aberta');
  world.bananasEarned += offer.declineReward;
  world.orelhaoOffer = null;
  openPendingUpgradeChoice(world);
}

/** Aceita: ativa o contrato (e os multiplicadores, se for do tipo `modifier`). */
export function acceptOffer(world: World): void {
  const offer = world.orelhaoOffer;
  if (offer === null) throw new Error('acceptOffer sem proposta aberta');
  const def = world.data.orelhaoOffers[offer.offerIndex]!;

  world.contract = {
    offerIndex: offer.offerIndex,
    remainingSec: def.durationSec,
    durationSec: def.durationSec,
    killsAtStart: world.kills,
    killTarget: offer.killTarget,
  };
  if (def.effect.kind === 'modifier') {
    world.mods.spawnRate = def.effect.spawnRateMult;
    world.mods.xp = def.effect.xpMult;
    world.mods.banana = def.effect.bananaMult;
    world.mods.enemySpeed = def.effect.enemySpeedMult;
  }
  world.orelhaoOffer = null;
  // O level-up que esperava atrás da proposta abre agora (a proposta vence a
  // fila, o Panfleto vem em seguida).
  openPendingUpgradeChoice(world);
}
