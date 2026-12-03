/**
 * Combo de abates (2026-12-03, GDD "Leva Dopamina e Identidade"): contador de
 * APRESENTAÇÃO — não afeta o jogo, não vive no world. Conta abates em
 * sequência; sem abate por `COMBO_WINDOW_SECONDS` de tempo DE SIM, zera (o
 * relógio da sim não anda na pausa nem na escolha de melhoria, então o combo
 * não morre enquanto o jogador lê um panfleto).
 */

export const COMBO_WINDOW_SECONDS = 3;

/** Marcos do combo e os bordões gritados na HUD (GDD). */
export const COMBO_MILESTONES: readonly { at: number; shout: string }[] = [
  { at: 10, shout: 'EITA!' },
  { at: 25, shout: 'SEGURA!' },
  { at: 50, shout: 'É TETRA!' },
  { at: 100, shout: 'OLHA O GOL!' },
  { at: 200, shout: 'BRABO DEMAIS!' },
];

export interface ComboState {
  /** Abates na sequência atual (0 = sem combo). */
  count: number;
  /** Índice em `COMBO_MILESTONES` do marco alcançado NESTE frame, ou -1. */
  milestone: number;
  /** Fração 0..1 do tempo restante da janela (para a barra do combo). */
  timeLeft: number;
}

export interface ComboTracker {
  /** Zera (partida nova/restart). */
  reset(): void;
  /**
   * Atualiza com os abates do frame e o relógio da sim. O objeto devolvido é
   * reusado a cada chamada.
   */
  update(kills: number, simTime: number): ComboState;
}

export function createComboTracker(): ComboTracker {
  const state: ComboState = { count: 0, milestone: -1, timeLeft: 0 };
  let lastKillAt = 0;

  return {
    reset(): void {
      state.count = 0;
      state.milestone = -1;
      state.timeLeft = 0;
      lastKillAt = 0;
    },
    update(kills: number, simTime: number): ComboState {
      state.milestone = -1;
      if (state.count > 0 && simTime - lastKillAt > COMBO_WINDOW_SECONDS) state.count = 0;

      if (kills > 0) {
        const before = state.count;
        state.count += kills;
        lastKillAt = simTime;
        // O MAIOR marco cruzado no frame (um lote grande pode pular marcos).
        for (let i = COMBO_MILESTONES.length - 1; i >= 0; i--) {
          const at = COMBO_MILESTONES[i]!.at;
          if (before < at && state.count >= at) {
            state.milestone = i;
            break;
          }
        }
      }

      state.timeLeft =
        state.count > 0
          ? Math.max(0, 1 - (simTime - lastKillAt) / COMBO_WINDOW_SECONDS)
          : 0;
      return state;
    },
  };
}
