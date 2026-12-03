/**
 * Resumo da run para a CERIMÔNIA de fim de run (2026-12-03, GDD "Leva
 * Dopamina e Identidade"): o que a run rendeu, comparado com o cofre de ANTES
 * dela — figurinha nova, degrau de álbum alcançado, saldo antes/depois.
 * Função pura: o integrador fotografa o cofre antes do `recordRun` e passa.
 */
import type { GameData } from '../data/tables';
import { albumDamageBonus } from '../data/album';

export interface CeremonyCard {
  icon: string;
  name: string;
  /** Cópias ganhas NESTA run. */
  count: number;
  /** Primeira cópia da vida: a figurinha estava em "???" no álbum. */
  isNew: boolean;
  /**
   * Bônus de dano (fração) do degrau de álbum ALCANÇADO por esta run, ou null
   * se as cópias novas não mudaram de degrau.
   */
  tierReached: number | null;
}

export interface RunCeremony {
  /** Saldo do cofre antes da run. */
  bananasBefore: number;
  /** Bananas da run (abates, orelhões...). */
  bananasEarned: number;
  /** Bananas de prêmio de conquista creditadas no fechamento. */
  rewardBananas: number;
  /** Figurinhas da run, na ordem da tabela de inimigos (só as que caíram). */
  cards: CeremonyCard[];
}

export function buildRunCeremony(
  data: GameData,
  run: { bananasEarned: number; cardsEarned: readonly number[] },
  before: { bananas: number; albumCopies: readonly number[] },
  rewardBananas: number,
): RunCeremony {
  const cards: CeremonyCard[] = [];
  for (let i = 0; i < data.enemyTypes.length; i++) {
    const count = Math.max(0, Math.floor(run.cardsEarned[i] ?? 0));
    if (count === 0) continue;
    const type = data.enemyTypes[i]!;
    const copiesBefore = before.albumCopies[i] ?? 0;
    const bonusBefore = albumDamageBonus(data.album, copiesBefore);
    const bonusAfter = albumDamageBonus(data.album, copiesBefore + count);
    cards.push({
      icon: type.icon,
      name: type.name,
      count,
      isNew: copiesBefore === 0,
      tierReached: bonusAfter > bonusBefore ? bonusAfter : null,
    });
  }
  return {
    bananasBefore: before.bananas,
    bananasEarned: Math.max(0, Math.floor(run.bananasEarned)),
    rewardBananas,
    cards,
  };
}
