import type { RunSignals } from '../sim/runSignals';
import { WeaponFxKind } from '../sim/weaponState';
import type { TimeFx } from './timeFx';
import {
  BOSS_KILL_FREEZE_MS,
  BOSS_KILL_SLOW_MS,
  BOSS_KILL_SLOW_SCALE,
  HEAVY_KILL_FREEZE_MS,
} from './timeFx';

/** Tremor de câmera por evento (somado ao "trauma" do renderer; 0..1). */
const TRAUMA_HEAVY_KILL = 0.3;
const TRAUMA_ELITE_KILL = 0.6;
const TRAUMA_LEVEL_UP = 0.22;
const TRAUMA_COMBO_MILESTONE = 0.18;
const TRAUMA_EXPLOSION = 0.45;
const TRAUMA_WEAPON_BLAST = 0.14;

export interface ImpactFxDeps {
  timeFx: TimeFx;
  /** Soma tremor de câmera (renderer). */
  addTrauma(amount: number): void;
  /** Registro de diagnóstico: todo congelamento proposital fica anotado. */
  logEvent(text: string): void;
}

/**
 * "Peso" dos acontecimentos do frame: hit-stop, câmera lenta e tremor de
 * câmera. É o pacote que a configuração "reduzir efeitos" desliga inteiro —
 * quem chama só invoca com ela desligada.
 */
export function applyImpactFx(
  deps: ImpactFxDeps,
  signals: RunSignals,
  comboMilestone: number,
): void {
  const { timeFx, addTrauma, logEvent } = deps;
  const now = performance.now();
  if (signals.heavyKills > 0 && timeFx.freeze(HEAVY_KILL_FREEZE_MS, now)) {
    addTrauma(TRAUMA_HEAVY_KILL);
    logEvent(`hit-stop de ${HEAVY_KILL_FREEZE_MS} ms (abate pesado) — congelamento PROPOSITAL`);
  }
  // Elite/chefe no chão: parada mais longa e um respiro em câmera lenta.
  if (signals.eliteKills > 0 || signals.bossDefeated || signals.miniBossDefeated) {
    timeFx.freeze(BOSS_KILL_FREEZE_MS, now);
    timeFx.slow(BOSS_KILL_SLOW_SCALE, BOSS_KILL_SLOW_MS, now);
    addTrauma(TRAUMA_ELITE_KILL);
    logEvent(
      `hit-stop de ${BOSS_KILL_FREEZE_MS} ms + câmera lenta de ${BOSS_KILL_SLOW_MS} ms ` +
        '(elite/chefe) — PROPOSITAL',
    );
  }
  if (signals.levelUps > 0) addTrauma(TRAUMA_LEVEL_UP);
  if (signals.explosions > 0) addTrauma(TRAUMA_EXPLOSION);
  // Rojão e coco: tremor menor que o do botijão (acontecem toda hora).
  for (const kind of signals.weaponFx) {
    if (kind === WeaponFxKind.RocketBlast || kind === WeaponFxKind.CocoImpact) {
      addTrauma(TRAUMA_WEAPON_BLAST);
      break;
    }
  }
  if (comboMilestone >= 0) addTrauma(TRAUMA_COMBO_MILESTONE);
}
