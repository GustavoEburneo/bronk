import type { GameData } from '../data/tables';

/**
 * Estado das ARMAS DE RUN (2026-12-03) — ver `data/weapons.ts` (tabela) e
 * `systems/weapons.ts` (regras). Tudo com capacidade fixa: zero alocação em
 * runtime. Além do que a sim precisa, expõe à APRESENTAÇÃO (que só lê):
 * a órbita atual, o último raio do Gato de Luz e um anel de efeitos.
 */

/** Tipo do projétil/zona viva no pool `shots`. */
export const ShotKind = {
  Rocket: 0,
  Ball: 1,
  Puddle: 2,
  Drop: 3,
} as const;

/** Um dos valores de `ShotKind`. */
export type ShotKindId = (typeof ShotKind)[keyof typeof ShotKind];

/**
 * Efeitos pontuais que a apresentação transforma em partícula e som. A sim
 * só ESCREVE no anel (`WeaponsState.fx`); render e áudio guardam o próprio
 * cursor sobre `fx.total` e leem o que chegou desde o último frame.
 */
export const WeaponFxKind = {
  RocketFire: 0,
  RocketBlast: 1,
  BallKick: 2,
  ChainZap: 3,
  PuddleDrop: 4,
  CocoFall: 5,
  CocoImpact: 6,
  TopHit: 7,
} as const;

/** Um dos valores de `WeaponFxKind`. */
export type WeaponFxKindId = (typeof WeaponFxKind)[keyof typeof WeaponFxKind];

export const SHOT_CAPACITY = 48;
export const WEAPON_FX_CAPACITY = 32;
/** Teto de inimigos num raio do Gato de Luz (nível máximo 7 + 2 do acessório). */
export const CHAIN_MAX_TARGETS = 10;

export interface ShotPool {
  count: number;
  kind: Uint8Array;
  x: Float32Array;
  z: Float32Array;
  prevX: Float32Array;
  prevZ: Float32Array;
  dirX: Float32Array;
  dirZ: Float32Array;
  /** Vida restante (s) e a vida com que nasceu (a apresentação usa a fração). */
  life: Float32Array;
  maxLife: Float32Array;
  /** Dano já com o multiplicador do momento do disparo. */
  damage: Float32Array;
  /** Raio da explosão / da bola / da poça (u). */
  area: Float32Array;
  /** Poça: tempo até o próximo pulso (s). */
  pulse: Float32Array;
}

export interface WeaponsState {
  /** Índices em `data.upgrades` das melhorias que são arma (ordem da tabela). */
  readonly slots: readonly number[];
  /** Recarga de cada arma, alinhada com `slots` (s). */
  cooldown: Float32Array;
  /** Pião: ângulo do giro (rad) e, para a apresentação, quantos e a que raio. */
  orbitAngle: number;
  orbitCount: number;
  orbitRadius: number;
  shots: ShotPool;
  /** Último raio do Gato de Luz: ponto 0 é o jogador, depois os atingidos. */
  chain: { tick: number; count: number; x: Float32Array; z: Float32Array };
  /** Anel de efeitos: `total` só cresce; o slot é `n % WEAPON_FX_CAPACITY`. */
  fx: { total: number; kind: Uint8Array; x: Float32Array; z: Float32Array; size: Float32Array };
}

export function createWeaponsState(data: GameData): WeaponsState {
  const slots: number[] = [];
  for (let i = 0; i < data.upgrades.length; i++) {
    if (data.upgrades[i]!.weapon !== undefined) slots.push(i);
  }
  return {
    slots,
    cooldown: new Float32Array(slots.length),
    orbitAngle: 0,
    orbitCount: 0,
    orbitRadius: 0,
    shots: {
      count: 0,
      kind: new Uint8Array(SHOT_CAPACITY),
      x: new Float32Array(SHOT_CAPACITY),
      z: new Float32Array(SHOT_CAPACITY),
      prevX: new Float32Array(SHOT_CAPACITY),
      prevZ: new Float32Array(SHOT_CAPACITY),
      dirX: new Float32Array(SHOT_CAPACITY),
      dirZ: new Float32Array(SHOT_CAPACITY),
      life: new Float32Array(SHOT_CAPACITY),
      maxLife: new Float32Array(SHOT_CAPACITY),
      damage: new Float32Array(SHOT_CAPACITY),
      area: new Float32Array(SHOT_CAPACITY),
      pulse: new Float32Array(SHOT_CAPACITY),
    },
    chain: {
      tick: -1,
      count: 0,
      x: new Float32Array(CHAIN_MAX_TARGETS + 1),
      z: new Float32Array(CHAIN_MAX_TARGETS + 1),
    },
    fx: {
      total: 0,
      kind: new Uint8Array(WEAPON_FX_CAPACITY),
      x: new Float32Array(WEAPON_FX_CAPACITY),
      z: new Float32Array(WEAPON_FX_CAPACITY),
      size: new Float32Array(WEAPON_FX_CAPACITY),
    },
  };
}
