/**
 * Tabela de talentos da "Loja de Talentos" (meta-progressão, decisão de
 * 2026-11-19). Referência: PowerUps do Vampire Survivors — bônus PERMANENTES
 * comprados no menu com bananas (1 banana por abate, creditadas no fim da
 * run) e aplicados a TODA partida, de qualquer personagem.
 *
 * Regra de aplicação — a MESMA fórmula linear das melhorias de dentro da run
 * (ver `upgrades.ts`): talento é só mais uma fonte de percentual/absoluto
 * somada sobre o valor BASE do stat, ANTES do clamp:
 *
 *   efetivo = base × (1 + Σ melhorias + Σ talentos) + Σ flats, clamp [min, max]
 *
 * `effect` reutiliza `UpgradeEffect` de propósito: "stack" ali lê-se "nível
 * do talento" aqui, e a conta em `effectiveStatValue` é uma só — duas
 * fórmulas iguais em dois lugares dessincronizariam.
 *
 * `name`/`effectLine`/`icon` são exibíveis (loja e telas): a UI só consome.
 * Custos em bananas POR NÍVEL, crescentes (números: hipótese a calibrar
 * pelo systems-engineer com runs reais — ~0,1 banana/abate desde 2026-12-07, run típica da POC
 * rendia dezenas a poucas centenas quando era 1/abate).
 *
 * `costPerRank` é o preço BASE. O preço cobrado sobe com o total de pontos
 * já distribuídos em QUALQUER talento (2026-12-07, ver `talentPrice`): como
 * no Vampire Survivors, cada compra encarece todas as seguintes.
 */
import type { UpgradeEffect } from './upgrades';
import { BUILD_SLOTS_MAX } from './upgrades';

export interface TalentDef {
  id: string;
  /** Nome exibível no cartaz da loja. */
  name: string;
  /** Linha de efeito exibível (o bônus de UM nível). */
  effectLine: string;
  /** Ícone exibível (emoji), como nas melhorias. */
  icon: string;
  /** Níveis compráveis (equivale ao maxStacks das melhorias). */
  maxRank: number;
  /** Custo BASE em bananas de cada nível, 1º ao último. length === maxRank. */
  costPerRank: number[];
  /** Efeito por nível, na fórmula das melhorias ("per stack" = por nível). */
  effect: UpgradeEffect;
}

/**
 * Quanto cada ponto já distribuído (em qualquer talento) encarece os próximos:
 * fração do preço base, somada por ponto. Hipótese a calibrar.
 */
export const TALENT_PRICE_STEP = 0.1;
/** Os preços cobrados são arredondados para múltiplos disto. */
const TALENT_PRICE_ROUND = 5;

/**
 * Preço cobrado por um nível de custo base `baseCost` quando o jogador já
 * distribuiu `pointsSpent` pontos no total:
 *
 *   preço = base × (1 + TALENT_PRICE_STEP × pontos), arredondado a múltiplo de 5
 */
export function talentPrice(baseCost: number, pointsSpent: number): number {
  const raw = baseCost * (1 + TALENT_PRICE_STEP * Math.max(0, pointsSpent));
  return Math.round(raw / TALENT_PRICE_ROUND) * TALENT_PRICE_ROUND;
}

export const talentTable: TalentDef[] = [
  {
    id: 'feijoada',
    name: 'Feijoada Requentada',
    effectLine: '+5% de dano',
    icon: '🍛',
    maxRank: 5,
    costPerRank: [50, 100, 200, 350, 550],
    effect: { stat: 'ability.damage', percentPerStack: 0.05, flatPerStack: 0 },
  },
  {
    id: 'casca',
    name: 'Bulking de Coxinha',
    effectLine: '+10 de HP máximo',
    icon: '🍗',
    maxRank: 3,
    costPerRank: [60, 140, 260],
    effect: { stat: 'player.maxHp', percentPerStack: 0, flatPerStack: 10 },
  },
  {
    id: 'tenis',
    name: 'Tênis de Camelô',
    effectLine: '+4% de velocidade',
    icon: '👟',
    maxRank: 3,
    costPerRank: [50, 120, 240],
    effect: { stat: 'player.moveSpeed', percentPerStack: 0.04, flatPerStack: 0 },
  },
  {
    // Mesmo piso de recarga do Café Passado na Meia: os clamps são por stat,
    // e o mais apertado vence (ver effectiveStatValue).
    id: 'despertador',
    name: 'Pré-Treino',
    effectLine: '-5% de recarga',
    icon: '⚡',
    maxRank: 3,
    costPerRank: [80, 180, 320],
    effect: { stat: 'ability.cooldown', percentPerStack: -0.05, flatPerStack: 0, min: 0.35 },
  },
  {
    id: 'cha',
    name: 'Chá da Vizinha',
    effectLine: '+0,2 de HP por segundo',
    icon: '🍵',
    maxRank: 2,
    costPerRank: [120, 280],
    effect: { stat: 'player.hpRegen', percentPerStack: 0, flatPerStack: 0.2 },
  },
  {
    id: 'bolso',
    name: 'Bolso Fundo',
    effectLine: '+20% no raio do ímã de XP',
    icon: '👖',
    maxRank: 2,
    costPerRank: [40, 90],
    effect: { stat: 'xp.magnetRadius', percentPerStack: 0.2, flatPerStack: 0 },
  },
  {
    id: 'cracha',
    name: 'Crachá de Esforçado',
    effectLine: '+10% de XP por orbe',
    icon: '📛',
    maxRank: 3,
    costPerRank: [70, 160, 300],
    effect: { stat: 'xp.gainMultiplier', percentPerStack: 0.1, flatPerStack: 0 },
  },
  {
    id: 'coelho',
    name: 'Pé de Coelho Falsificado',
    effectLine: '+2% de chance de crítico',
    icon: '🐰',
    maxRank: 3,
    costPerRank: [100, 220, 400],
    effect: { stat: 'ability.critChance', percentPerStack: 0, flatPerStack: 0.02 },
  },
  {
    // Drop de banana (2026-12-07): 1 → 2 → 3 por drop. É o talento que
    // acelera todos os outros, por isso o mais caro da loja. Hipótese.
    id: 'penca',
    name: 'Penca Farta',
    effectLine: '+1 banana a cada drop',
    icon: '🍌',
    maxRank: 2,
    costPerRank: [150, 400],
    effect: { stat: 'banana.dropAmount', percentPerStack: 0, flatPerStack: 1 },
  },
  // Vagas da build (2026-12-09): 3 → 6 armas e 3 → 6 passivas por run. São o
  // fim de jogo da loja, de propósito os mais caros dela. Custos: hipótese.
  {
    id: 'pochete',
    name: 'Pochete Extra',
    effectLine: `+1 vaga de arma por run (até ${BUILD_SLOTS_MAX})`,
    icon: '👝',
    maxRank: 3,
    costPerRank: [800, 1600, 3000],
    effect: {
      stat: 'build.weaponSlots',
      percentPerStack: 0,
      flatPerStack: 1,
      max: BUILD_SLOTS_MAX,
    },
  },
  {
    id: 'mochila',
    name: 'Mochila de Rodinha',
    effectLine: `+1 vaga de passiva por run (até ${BUILD_SLOTS_MAX})`,
    icon: '🎒',
    maxRank: 3,
    costPerRank: [800, 1600, 3000],
    effect: {
      stat: 'build.passiveSlots',
      percentPerStack: 0,
      flatPerStack: 1,
      max: BUILD_SLOTS_MAX,
    },
  },
];
