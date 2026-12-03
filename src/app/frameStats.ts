/**
 * Histórico dos últimos frames para a tela de diagnóstico (tecla '): a média móvel
 * do `perf` esconde justamente o que o jogador sente — o frame ruim isolado.
 * Aqui fica o tempo CRU de cada frame num anel de tamanho fixo (zero alocação
 * por frame), de onde saem média, pior frame e contagem de frames lentos.
 */

/** Frames guardados (~4 s a 60 Hz). */
export const FRAME_HISTORY = 240;
/** Acima disto o frame conta como lento (abaixo de 40 FPS). */
export const SLOW_FRAME_MS = 25;

export interface FrameSummary {
  /** Frames no histórico (0 = nada medido ainda). */
  count: number;
  avgMs: number;
  worstMs: number;
  /** FPS médio da janela (1000 / avgMs); 0 sem amostras. */
  fps: number;
  /** FPS equivalente ao PIOR frame da janela. */
  worstFps: number;
  slowFrames: number;
}

export interface FrameStats {
  record(frameMs: number): void;
  /** Visita o histórico do frame mais antigo ao mais novo. */
  forEach(visit: (frameMs: number, index: number) => void): void;
  /** O objeto devolvido é REUSADO a cada chamada. */
  summary(): FrameSummary;
  reset(): void;
}

export function createFrameStats(capacity: number = FRAME_HISTORY): FrameStats {
  const samples = new Float32Array(capacity);
  let cursor = 0;
  let count = 0;
  const result: FrameSummary = {
    count: 0,
    avgMs: 0,
    worstMs: 0,
    fps: 0,
    worstFps: 0,
    slowFrames: 0,
  };

  return {
    record(frameMs: number): void {
      // Delta inválido (primeiro frame, relógio parado) não é amostra.
      if (!(frameMs > 0)) return;
      samples[cursor] = frameMs;
      cursor = (cursor + 1) % capacity;
      if (count < capacity) count++;
    },
    forEach(visit: (frameMs: number, index: number) => void): void {
      const start = count < capacity ? 0 : cursor;
      for (let n = 0; n < count; n++) visit(samples[(start + n) % capacity]!, n);
    },
    summary(): FrameSummary {
      let total = 0;
      let worst = 0;
      let slow = 0;
      for (let n = 0; n < count; n++) {
        const ms = samples[n]!;
        total += ms;
        if (ms > worst) worst = ms;
        if (ms > SLOW_FRAME_MS) slow++;
      }
      result.count = count;
      result.avgMs = count > 0 ? total / count : 0;
      result.worstMs = worst;
      result.fps = result.avgMs > 0 ? 1000 / result.avgMs : 0;
      result.worstFps = worst > 0 ? 1000 / worst : 0;
      result.slowFrames = slow;
      return result;
    },
    reset(): void {
      cursor = 0;
      count = 0;
    },
  };
}
