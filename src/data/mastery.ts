/**
 * ÁRVORE DE HABILIDADES por personagem (2026-12-03). Jogar com um personagem
 * rende XP DELE no fim da run (`masteryXpForRun`); cada nível de maestria dá
 * 1 ponto, gasto na árvore daquele personagem — bônus permanentes que só
 * valem com ele. É o motivo para insistir num personagem (a Loja de Talentos
 * continua valendo para todos).
 *
 * Estrutura: cada árvore tem ramos; em cada ramo os nós são uma escada — um
 * nó só abre com o anterior do ramo no nível máximo (`requires`).
 *
 * Efeito: `UpgradeEffect` por nível, na fórmula linear das melhorias
 * (`upgrades.ts`); o cofre entrega os nós comprados como fontes extras de
 * stat na criação do mundo. Números: hipótese a calibrar por playtest.
 */
import type { UpgradeEffect } from './upgrades';

export interface MasteryNodeDef {
  id: string;
  name: string;
  icon: string;
  /** Linha exibível do bônus de UM nível. */
  effectLine: string;
  maxRank: number;
  effect: UpgradeEffect;
  /** Nó do mesmo personagem que precisa estar no nível máximo antes. */
  requires?: string;
}

export interface MasteryBranchDef {
  name: string;
  nodes: MasteryNodeDef[];
}

export interface MasteryTreeDef {
  characterId: string;
  branches: MasteryBranchDef[];
}

/** XP de maestria: 1 a cada N segundos sobrevividos… */
export const MASTERY_XP_SECONDS_PER_POINT = 3;
/** …1 a cada N abates… */
export const MASTERY_XP_KILLS_PER_POINT = 5;
/** …e um bônus fechado por vitória. */
export const MASTERY_XP_WIN_BONUS = 150;
/** XP para sair do nível N: `MASTERY_XP_BASE × N`. */
export const MASTERY_XP_BASE = 60;

export function masteryXpForRun(timeSec: number, kills: number, won: boolean): number {
  return (
    Math.floor(Math.max(0, timeSec) / MASTERY_XP_SECONDS_PER_POINT) +
    Math.floor(Math.max(0, kills) / MASTERY_XP_KILLS_PER_POINT) +
    (won ? MASTERY_XP_WIN_BONUS : 0)
  );
}

export interface MasteryLevel {
  /** Nível atual (começa em 1). */
  level: number;
  /** XP dentro do nível atual e quanto falta para o próximo. */
  xpIntoLevel: number;
  xpToNext: number;
}

/** Nível de maestria a partir do XP total acumulado. */
export function masteryLevelFor(totalXp: number): MasteryLevel {
  let level = 1;
  let rest = Math.max(0, Math.floor(totalXp));
  while (rest >= MASTERY_XP_BASE * level) {
    rest -= MASTERY_XP_BASE * level;
    level++;
  }
  return { level, xpIntoLevel: rest, xpToNext: MASTERY_XP_BASE * level };
}

/** Todos os nós da árvore, na ordem dos ramos. */
export function masteryNodes(tree: MasteryTreeDef): MasteryNodeDef[] {
  return tree.branches.flatMap((branch) => branch.nodes);
}

const pct = (stat: UpgradeEffect['stat'], value: number, min?: number): UpgradeEffect =>
  min === undefined
    ? { stat, percentPerStack: value, flatPerStack: 0 }
    : { stat, percentPerStack: value, flatPerStack: 0, min };
const flat = (stat: UpgradeEffect['stat'], value: number): UpgradeEffect => ({
  stat,
  percentPerStack: 0,
  flatPerStack: value,
});

export const masteryTable: MasteryTreeDef[] = [
  {
    characterId: 'capivara',
    branches: [
      {
        name: 'Dentada',
        nodes: [
          { id: 'cap-dente', name: 'Dente no Meio-Fio', icon: '🦷', effectLine: '+6% de dano', maxRank: 3, effect: pct('ability.damage', 0.06) },
          { id: 'cap-bocarra', name: 'Boca de Bueiro', icon: '👄', effectLine: '+8% de alcance', maxRank: 2, effect: pct('ability.range', 0.08), requires: 'cap-dente' },
          { id: 'cap-roedor', name: 'Fome de Fim de Mês', icon: '⚡', effectLine: '-5% de recarga', maxRank: 2, effect: pct('ability.cooldown', -0.05, 0.35), requires: 'cap-bocarra' },
        ],
      },
      {
        name: 'Couro',
        nodes: [
          { id: 'cap-couro', name: 'Couro de Sofá Velho', icon: '🛡️', effectLine: '+8 de HP máximo', maxRank: 3, effect: flat('player.maxHp', 8) },
          { id: 'cap-lama', name: 'Banho de Valeta', icon: '💧', effectLine: '+0,2 de HP por segundo', maxRank: 2, effect: flat('player.hpRegen', 0.2), requires: 'cap-couro' },
          { id: 'cap-casca', name: 'Casca de Jacaré', icon: '🐊', effectLine: '-1 de dano por pancada', maxRank: 1, effect: flat('player.contactArmor', 1), requires: 'cap-lama' },
        ],
      },
      {
        name: 'Malandragem',
        nodes: [
          { id: 'cap-trote', name: 'Trote de Caloteiro', icon: '🐾', effectLine: '+3% de velocidade', maxRank: 3, effect: pct('player.moveSpeed', 0.03) },
          { id: 'cap-mergulho', name: 'Mergulho no Córrego', icon: '🌊', effectLine: 'esquiva recarrega 10% mais rápido', maxRank: 2, effect: pct('dash.cooldown', -0.1, 0.6), requires: 'cap-trote' },
        ],
      },
    ],
  },
  {
    characterId: 'carteiro',
    branches: [
      {
        name: 'Correspondência',
        nodes: [
          { id: 'car-selo', name: 'Selo Lambido', icon: '📬', effectLine: '-4% de recarga', maxRank: 3, effect: pct('ability.cooldown', -0.04, 0.35) },
          { id: 'car-registrada', name: 'Multa Registrada', icon: '✉️', effectLine: '+8% de dano', maxRank: 2, effect: pct('ability.damage', 0.08), requires: 'car-selo' },
          { id: 'car-ar', name: 'Aviso de Cobrança', icon: '🎯', effectLine: '+4% de chance de crítico', maxRank: 2, effect: flat('ability.critChance', 0.04), requires: 'car-registrada' },
        ],
      },
      {
        name: 'Rota',
        nodes: [
          { id: 'car-rota', name: 'Rota sem Asfalto', icon: '🗺️', effectLine: '+8% de alcance', maxRank: 3, effect: pct('ability.range', 0.08) },
          { id: 'car-malote', name: 'Malote Extraviado', icon: '🎒', effectLine: '+20% no raio do ímã de XP', maxRank: 2, effect: pct('xp.magnetRadius', 0.2), requires: 'car-rota' },
        ],
      },
      {
        name: 'Fôlego',
        nodes: [
          { id: 'car-bike', name: 'Bicicleta sem Freio', icon: '🚲', effectLine: '+3% de velocidade', maxRank: 3, effect: pct('player.moveSpeed', 0.03) },
          { id: 'car-cachorro', name: 'Cachorro Solto na Rua', icon: '🐕', effectLine: 'esquiva recarrega 10% mais rápido', maxRank: 2, effect: pct('dash.cooldown', -0.1, 0.6), requires: 'car-bike' },
          { id: 'car-colete', name: 'Colete Vencido', icon: '🦺', effectLine: '+10 de HP máximo', maxRank: 2, effect: flat('player.maxHp', 10), requires: 'car-cachorro' },
        ],
      },
    ],
  },
  {
    characterId: 'churrasqueiro',
    branches: [
      {
        name: 'Brasa',
        nodes: [
          { id: 'chu-brasa', name: 'Álcool na Brasa', icon: '🔥', effectLine: '+6% de dano', maxRank: 3, effect: pct('ability.damage', 0.06) },
          { id: 'chu-abanador', name: 'Abanador de Papelão', icon: '🪭', effectLine: '+8% de alcance', maxRank: 2, effect: pct('ability.range', 0.08), requires: 'chu-brasa' },
          { id: 'chu-fogo-alto', name: 'Fogo no Talo', icon: '♨️', effectLine: '-5% de recarga', maxRank: 2, effect: pct('ability.cooldown', -0.05, 0.35), requires: 'chu-abanador' },
        ],
      },
      {
        name: 'Avental',
        nodes: [
          { id: 'chu-avental', name: 'Avental Engordurado', icon: '🥼', effectLine: '+10 de HP máximo', maxRank: 3, effect: flat('player.maxHp', 10) },
          { id: 'chu-sal', name: 'Sal Grosso', icon: '🧂', effectLine: '-1 de dano por pancada', maxRank: 1, effect: flat('player.contactArmor', 1), requires: 'chu-avental' },
          { id: 'chu-picanha', name: 'Carne de Segunda', icon: '🥩', effectLine: '+0,25 de HP por segundo', maxRank: 2, effect: flat('player.hpRegen', 0.25), requires: 'chu-sal' },
        ],
      },
      {
        name: 'Resenha',
        nodes: [
          { id: 'chu-farofa', name: 'Farofa de Ontem', icon: '🍚', effectLine: '+8% de XP por orbe', maxRank: 3, effect: pct('xp.gainMultiplier', 0.08) },
          { id: 'chu-chinelada', name: 'Chinelada de Aviso', icon: '🩴', effectLine: 'empurra 0,3 u quem você acerta', maxRank: 2, effect: flat('ability.knockback', 0.3), requires: 'chu-farofa' },
        ],
      },
    ],
  },
];
