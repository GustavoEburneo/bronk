/**
 * Efeitos de tempo da APRESENTAÇÃO (2026-12-03): hit-stop (congela a sim por
 * alguns ms no impacto) e câmera lenta curta. Só produz a ESCALA que o
 * gameLoop multiplica no tempo que entra no acumulador — a sim nunca sabe
 * (segue em `SIM_DT` fixo). Relógio real, injetado para teste.
 */

/** Hit-stop ao matar um tanque (ms). */
export const HEAVY_KILL_FREEZE_MS = 50;
/** Hit-stop + câmera lenta ao matar elite/chefe (ms). */
export const BOSS_KILL_FREEZE_MS = 120;
export const BOSS_KILL_SLOW_MS = 450;
export const BOSS_KILL_SLOW_SCALE = 0.3;
/**
 * Intervalo mínimo entre dois hit-stops de abate pesado: no fim da run os
 * tanques morrem em série, e congelar a cada um viraria engasgo.
 */
export const FREEZE_MIN_INTERVAL_MS = 400;

export interface TimeFx {
  /** Congela a sim por `ms` (respeita o intervalo mínimo; devolve se aceitou). */
  freeze(ms: number, nowMs: number): boolean;
  /** Câmera lenta: escala `scale` por `ms`, a partir do fim do congelamento. */
  slow(scale: number, ms: number, nowMs: number): void;
  /** Escala de tempo vigente em `nowMs` (0 = congelado, 1 = normal). */
  scale(nowMs: number): number;
  /** Cancela tudo (partida nova, pausa, fim de run). */
  reset(): void;
}

export function createTimeFx(): TimeFx {
  let freezeUntil = 0;
  let lastFreezeAt = Number.NEGATIVE_INFINITY;
  let slowUntil = 0;
  let slowScale = 1;

  return {
    freeze(ms: number, nowMs: number): boolean {
      if (nowMs - lastFreezeAt < FREEZE_MIN_INTERVAL_MS) return false;
      lastFreezeAt = nowMs;
      freezeUntil = Math.max(freezeUntil, nowMs + ms);
      return true;
    },
    slow(scale: number, ms: number, nowMs: number): void {
      slowScale = scale;
      slowUntil = Math.max(freezeUntil, nowMs) + ms;
    },
    scale(nowMs: number): number {
      if (nowMs < freezeUntil) return 0;
      if (nowMs < slowUntil) return slowScale;
      return 1;
    },
    reset(): void {
      freezeUntil = 0;
      slowUntil = 0;
      slowScale = 1;
      lastFreezeAt = Number.NEGATIVE_INFINITY;
    },
  };
}
