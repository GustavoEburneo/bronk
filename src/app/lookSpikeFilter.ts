/**
 * Filtro de PICO do olhar por mouse (2026-12-03). Com pointer lock, o
 * navegador às vezes entrega UM evento de `movementX/Y` muito maior que o
 * movimento real (bug conhecido do Chromium, pior com mouse de taxa alta e
 * com a aceleração do sistema): a câmera dava um "flick" sozinha.
 *
 * O teto fixo por evento não pega esses picos (ficam em 100–400 px, faixa de
 * um flick de verdade). O que os distingue é serem ISOLADOS: um flick real
 * continua no evento seguinte, na mesma direção; o pico é seguido de parada,
 * de movimento pequeno ou de um solavanco de volta.
 *
 * Regra: evento grande E muito acima do ritmo recente fica RETIDO. O evento
 * seguinte decide — se continua o movimento, os dois são aplicados (o custo
 * é um evento de atraso, ~1 frame, só nesse caso); senão o retido é
 * descartado. Puro: sem DOM e sem relógio próprio (o tempo vem no evento).
 */
export interface LookDelta {
  x: number;
  y: number;
}

export interface LookSpikeFilter {
  /**
   * Processa um evento e devolve o delta a aplicar AGORA (pode ser zero).
   * O objeto devolvido é reusado entre chamadas.
   */
  push(deltaX: number, deltaY: number, timeMs: number): LookDelta;
  /** Esquece retido e ritmo (pointer lock perdido/adquirido). */
  reset(): void;
}

/** Abaixo disto (px) nenhum evento é suspeito, por maior que seja o salto. */
export const SPIKE_MIN_PX = 100;
/** Suspeito = acima de `SPIKE_RATIO` × o ritmo recente. */
export const SPIKE_RATIO = 6;
/** Piso do ritmo recente (px): saindo do repouso, até 48 px passam direto. */
export const SPIKE_PACE_FLOOR_PX = 8;
/** O evento seguinte confirma o retido se tiver ao menos esta fração dele. */
export const SPIKE_CONFIRM_RATIO = 0.25;
/** Janela (ms) para a confirmação; depois disso o mouse "parou" = era pico. */
export const SPIKE_CONFIRM_WINDOW_MS = 80;
/** Sem eventos por este tempo (ms), o ritmo recente volta ao repouso. */
export const SPIKE_PACE_IDLE_MS = 100;

export function createLookSpikeFilter(): LookSpikeFilter {
  const out: LookDelta = { x: 0, y: 0 };
  let heldX = 0;
  let heldY = 0;
  let heldMag = 0;
  let heldAt = 0;
  let holding = false;
  /** Ritmo recente: média móvel da magnitude dos eventos aceitos. */
  let pace = 0;
  let lastAt = Number.NEGATIVE_INFINITY;

  function accept(mag: number, timeMs: number): void {
    pace = pace === 0 ? mag : pace * 0.5 + mag * 0.5;
    lastAt = timeMs;
  }

  return {
    push(deltaX: number, deltaY: number, timeMs: number): LookDelta {
      out.x = 0;
      out.y = 0;
      const mag = Math.hypot(deltaX, deltaY);

      if (holding) {
        holding = false;
        const continues =
          timeMs - heldAt <= SPIKE_CONFIRM_WINDOW_MS &&
          heldX * deltaX + heldY * deltaY > 0 &&
          mag >= heldMag * SPIKE_CONFIRM_RATIO;
        if (continues) {
          // Era flick de verdade: aplica o retido junto com este.
          out.x = heldX + deltaX;
          out.y = heldY + deltaY;
          accept(heldMag, heldAt);
          accept(mag, timeMs);
          return out;
        }
        // Pico isolado: o retido some; este evento segue o caminho normal.
      }

      if (timeMs - lastAt > SPIKE_PACE_IDLE_MS) pace = 0;
      const reference = pace > SPIKE_PACE_FLOOR_PX ? pace : SPIKE_PACE_FLOOR_PX;
      if (mag > SPIKE_MIN_PX && mag > reference * SPIKE_RATIO) {
        holding = true;
        heldX = deltaX;
        heldY = deltaY;
        heldMag = mag;
        heldAt = timeMs;
        return out;
      }

      out.x = deltaX;
      out.y = deltaY;
      accept(mag, timeMs);
      return out;
    },
    reset(): void {
      holding = false;
      pace = 0;
      lastAt = Number.NEGATIVE_INFINITY;
    },
  };
}
