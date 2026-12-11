/**
 * Relíquias do BAÚ DE ELITE (2026-12-03). Elite e mini-chefe soltam um baú;
 * abri-lo oferece `RELIC_CHOICE_COUNT` relíquias e o jogador leva UMA (ou
 * troca o baú pela raspadinha de sempre). Relíquia é única na run e vale até
 * o fim dela.
 *
 * Efeito: uma ou mais linhas da MESMA fórmula linear das melhorias
 * (`upgrades.ts`) — relíquia é só mais uma fonte de percentual/absoluto sobre
 * a base do stat, somada antes do clamp. O que a diferencia do Panfleto é o
 * desenho: efeito grande, quase sempre com troca (ganha aqui, paga ali).
 * Números: hipótese a calibrar por playtest.
 */
import type { UpgradeEffect } from './upgrades';

export interface RelicDef {
  id: string;
  name: string;
  icon: string;
  /** Linha exibível com o efeito completo (bônus e custo). */
  effectLine: string;
  effects: UpgradeEffect[];
}

/** Relíquias oferecidas por baú. */
export const RELIC_CHOICE_COUNT = 3;

export const relicTable: RelicDef[] = [
  {
    id: 'santo-antonio',
    name: 'Simpatia de Cabeça pra Baixo',
    icon: '🙃',
    effectLine: '+45% de dano, mas -20 de HP máximo',
    effects: [
      { stat: 'ability.damage', percentPerStack: 0.45, flatPerStack: 0 },
      { stat: 'player.maxHp', percentPerStack: 0, flatPerStack: -20, min: 20 },
    ],
  },
  {
    id: 'cafe-requentado',
    name: 'Garrafa de Café Requentado',
    icon: '🫖',
    effectLine: '-18% de recarga e +10% de velocidade',
    effects: [
      { stat: 'ability.cooldown', percentPerStack: -0.18, flatPerStack: 0, min: 0.35 },
      { stat: 'player.moveSpeed', percentPerStack: 0.1, flatPerStack: 0 },
    ],
  },
  {
    id: 'figa',
    name: 'Figa de Guiné',
    icon: '🤞',
    effectLine: '+12% de chance de crítico e -1 de dano por pancada',
    effects: [
      { stat: 'ability.critChance', percentPerStack: 0, flatPerStack: 0.12 },
      { stat: 'player.contactArmor', percentPerStack: 0, flatPerStack: 1 },
    ],
  },
  {
    id: 'ferradura',
    name: 'Ferradura de Carroça',
    icon: '🧿',
    effectLine: '+35% de XP por orbe e +60% no raio do ímã',
    effects: [
      { stat: 'xp.gainMultiplier', percentPerStack: 0.35, flatPerStack: 0 },
      { stat: 'xp.magnetRadius', percentPerStack: 0.6, flatPerStack: 0 },
    ],
  },
  {
    id: 'fitinha',
    name: 'Fitinha de Pulso Encardida',
    icon: '🎗️',
    effectLine: '+1,2 de HP por segundo',
    effects: [{ stat: 'player.hpRegen', percentPerStack: 0, flatPerStack: 1.2 }],
  },
  {
    id: 'cuscuzeira',
    name: 'Cuscuzeira Blindada',
    icon: '🛡️',
    effectLine: '+50 de HP máximo, mas -6% de velocidade',
    effects: [
      { stat: 'player.maxHp', percentPerStack: 0, flatPerStack: 50 },
      { stat: 'player.moveSpeed', percentPerStack: -0.06, flatPerStack: 0 },
    ],
  },
  {
    id: 'espada-sao-jorge',
    name: 'Espada-de-São-Jorge',
    icon: '🌿',
    effectLine: '+25% de alcance e empurra 1 u quem você acerta',
    effects: [
      { stat: 'ability.range', percentPerStack: 0.25, flatPerStack: 0 },
      { stat: 'ability.knockback', percentPerStack: 0, flatPerStack: 1 },
    ],
  },
  {
    id: 'chave-portao',
    name: 'Chave do Portão da Vizinha',
    icon: '🗝️',
    effectLine: 'A esquiva recarrega 45% mais rápido',
    effects: [{ stat: 'dash.cooldown', percentPerStack: -0.45, flatPerStack: 0, min: 0.6 }],
  },
];
