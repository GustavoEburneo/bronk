/**
 * EVOLUÇÕES de melhoria (2026-12-03). Duas melhorias do Panfleto levadas ao
 * TETO de stacks se fundem numa versão especial: a evolução entra sozinha, no
 * instante em que a segunda fecha o teto (`sim/upgrades.ts`), e vale até o
 * fim da run. Dá um objetivo de build dentro da run — "fechar o par".
 *
 * Efeito: linhas da mesma fórmula linear das melhorias, somadas POR CIMA dos
 * stacks que a formaram (as duas melhorias continuam valendo).
 * Números: hipótese a calibrar por playtest.
 */
import type { UpgradeEffect } from './upgrades';

export interface EvolutionDef {
  id: string;
  name: string;
  icon: string;
  effectLine: string;
  /** Ids das duas melhorias (`data.upgrades`) que precisam estar no teto. */
  requires: [string, string];
  effects: UpgradeEffect[];
}

export const evolutionTable: EvolutionDef[] = [
  {
    id: 'malagueta',
    name: 'Pré-Treino de Malagueta',
    icon: '🌶️',
    effectLine: '+50% de dano e +10% de chance de crítico',
    requires: ['pimenta', 'dado'],
    effects: [
      { stat: 'ability.damage', percentPerStack: 0.5, flatPerStack: 0 },
      { stat: 'ability.critChance', percentPerStack: 0, flatPerStack: 0.1 },
    ],
  },
  {
    id: 'mototaxi',
    name: 'Mototáxi sem Capacete',
    icon: '🛵',
    effectLine: '+20% de velocidade e a esquiva recarrega 35% mais rápido',
    requires: ['cafe', 'chinelo'],
    effects: [
      { stat: 'player.moveSpeed', percentPerStack: 0.2, flatPerStack: 0 },
      { stat: 'dash.cooldown', percentPerStack: -0.35, flatPerStack: 0, min: 0.6 },
    ],
  },
  {
    id: 'megafone',
    name: 'Megafone de Camelô',
    icon: '📣',
    effectLine: '+40% de alcance e empurra mais 1 u',
    requires: ['bocao', 'rodo'],
    effects: [
      { stat: 'ability.range', percentPerStack: 0.4, flatPerStack: 0 },
      { stat: 'ability.knockback', percentPerStack: 0, flatPerStack: 1 },
    ],
  },
  {
    id: 'pf-completo',
    name: 'PF Completo com Suco de Pó',
    icon: '🍛',
    effectLine: '+50 de HP máximo e +1 de HP por segundo',
    requires: ['marmita', 'soro'],
    effects: [
      { stat: 'player.maxHp', percentPerStack: 0, flatPerStack: 50 },
      { stat: 'player.hpRegen', percentPerStack: 0, flatPerStack: 1 },
    ],
  },
  {
    id: 'album-completo',
    name: 'Álbum Completo',
    icon: '📒',
    effectLine: '+100% no raio do ímã e +50% de XP por orbe',
    requires: ['ima', 'figurinha'],
    effects: [
      { stat: 'xp.magnetRadius', percentPerStack: 1, flatPerStack: 0 },
      { stat: 'xp.gainMultiplier', percentPerStack: 0.5, flatPerStack: 0 },
    ],
  },
  {
    id: 'armadura-papelao',
    name: 'Armadura de Papelão com Fita Larga',
    icon: '📦',
    effectLine: '-3 de dano por pancada e +30 de HP máximo',
    requires: ['capa', 'capacete'],
    effects: [
      { stat: 'player.contactArmor', percentPerStack: 0, flatPerStack: 3 },
      { stat: 'player.maxHp', percentPerStack: 0, flatPerStack: 30 },
    ],
  },
];
