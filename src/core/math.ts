/**
 * Matemática compartilhada por todas as camadas (data, sim, render, ui, audio).
 * `src/core` é a base do fluxo de dependências: não importa de nenhuma outra
 * pasta, não toca DOM nem Three.js e não tem estado.
 */

/** Volta completa em radianos. */
export const TWO_PI = Math.PI * 2;

/** Abaixo disto um comprimento é tratado como zero (evita dividir por ~0). */
export const EPSILON = 1e-6;

/** Prende `value` em [min, max]. */
export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

/** Prende `value` em [-limit, +limit]. */
export function clampSym(value: number, limit: number): number {
  return value < -limit ? -limit : value > limit ? limit : value;
}

/** Prende `value` em [0, 1]. */
export function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

/** Mistura linear: `from` em peso 0, `to` em peso 1. */
export function mix(from: number, to: number, weight: number): number {
  return from + (to - from) * weight;
}

/** Rampa suave 0→1 para `t` em [0, 1] (smoothstep clássico, sem quina). */
export function smooth01(t: number): number {
  const clamped = clamp01(t);
  return clamped * clamped * (3 - 2 * clamped);
}

/** Rampa suave 0→1 entre `edge0` e `edge1`. */
export function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Módulo sempre positivo (o `%` do JS devolve negativo para dividendo negativo). */
export function mod(value: number, span: number): number {
  return ((value % span) + span) % span;
}
