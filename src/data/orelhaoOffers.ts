/**
 * Propostas do orelhão (2026-12-03, GDD "Leva Dopamina e Identidade"): ao
 * atender, a ligação oferece um CONTRATO. Recusar paga as bananas de sempre;
 * aceitar troca as bananas por risco e recompensa.
 *
 * Dois formatos de efeito (união discriminada, como `EnemyBehaviorDef`):
 * - `killTarget`: matar N em `durationSec` (N pela rampa `targets`, indexada
 *   pela ordem do orelhão atendido); cumprir rende +1 escolha de panfleto.
 * - `modifier`: multiplicadores TEMPORÁRIOS por `durationSec`, aplicados no
 *   PONTO DE LEITURA de cada sistema (spawn, XP, bananas, velocidade) — nunca
 *   em `world.stats`, que é recalculado a cada melhoria escolhida.
 *
 * `name`/`pitch`/`rewardLine`/`icon` são exibíveis: a UI só consome.
 * Números: hipótese a calibrar com playtest.
 */

export type OrelhaoOfferEffect =
  | {
      kind: 'killTarget';
      /** Abates exigidos por ordem do orelhão (0-based); o último vale além. */
      targets: number[];
    }
  | {
      kind: 'modifier';
      /** Multiplicador da taxa de spawn (1 = sem efeito). */
      spawnRateMult: number;
      /** Multiplicador do XP coletado. */
      xpMult: number;
      /** Multiplicador das bananas por abate. */
      bananaMult: number;
      /** Multiplicador da velocidade de movimento dos inimigos. */
      enemySpeedMult: number;
    };

export interface OrelhaoOfferDef {
  id: string;
  /** Nome exibível da proposta. */
  name: string;
  /** Ícone exibível (emoji). */
  icon: string;
  /** A "fala" de quem ligou (uma linha). */
  pitch: string;
  /** O que o jogador encara ao aceitar (uma linha). */
  riskLine: string;
  /** O que ganha (uma linha). */
  rewardLine: string;
  /** Duração do contrato em segundos. */
  durationSec: number;
  effect: OrelhaoOfferEffect;
}

export const orelhaoOfferTable: OrelhaoOfferDef[] = [
  {
    id: 'bico',
    name: 'Bico',
    icon: '🧰',
    pitch: '"Servicinho rápido, pagamento por fora. Sem recibo, sem pergunta."',
    riskLine: 'Bata a meta de abates no tempo',
    rewardLine: 'Cumpriu: +1 escolha de melhoria na hora',
    durationSec: 20,
    effect: { kind: 'killTarget', targets: [8, 12, 18, 25, 35, 45] },
  },
  {
    id: 'rush',
    name: 'Hora do Rush',
    icon: '🚦',
    pitch: '"Soltaram todo mundo do serviço na mesma hora. Boa sorte aí."',
    riskLine: 'Horda em dobro',
    rewardLine: 'XP em dobro enquanto durar',
    durationSec: 30,
    effect: { kind: 'modifier', spawnRateMult: 2, xpMult: 2, bananaMult: 1, enemySpeedMult: 1 },
  },
  {
    id: 'cobranca',
    name: 'Cobrança',
    icon: '💸',
    pitch: '"Sobre aquele boleto vencido: a gente sabe onde você mora."',
    riskLine: 'Inimigos 50% mais rápidos',
    rewardLine: 'Cada banana que cair vale por três enquanto durar',
    durationSec: 20,
    effect: { kind: 'modifier', spawnRateMult: 1, xpMult: 1, bananaMult: 3, enemySpeedMult: 1.5 },
  },
];

/** Meta de abates do `killTarget` para o orelhão de ordem `order` (0-based). */
export function killTargetFor(targets: readonly number[], order: number): number {
  const index = Math.min(Math.max(0, order), targets.length - 1);
  return targets[index]!;
}
