/**
 * Medição do orçamento de desempenho (TECH): FPS, custo da simulação e custo do
 * render por frame, em médias móveis exponenciais (sem alocação por frame).
 */
export interface Perf {
  recordFrame(nowMs: number): void;
  recordSim(ms: number): void;
  recordRender(ms: number): void;
  readonly fps: number;
  readonly simMs: number;
  readonly renderMs: number;
  /**
   * Valores CRUS do último frame (sem média): a tela de diagnóstico (tecla ') usa
   * para o histórico e para apontar o culpado de um frame longo. 0 antes do
   * primeiro frame completo.
   */
  readonly lastFrameMs: number;
  readonly lastSimMs: number;
  readonly lastRenderMs: number;
}

const SMOOTHING = 0.05;

export function createPerf(): Perf {
  let lastFrameAt = -1;
  let frameDeltaMs = 1000 / 60;
  let simMs = 0;
  let renderMs = 0;
  let lastFrameMs = 0;
  let lastSimMs = 0;
  let lastRenderMs = 0;

  return {
    recordFrame(nowMs: number): void {
      if (lastFrameAt >= 0) {
        const delta = nowMs - lastFrameAt;
        lastFrameMs = delta;
        frameDeltaMs += (delta - frameDeltaMs) * SMOOTHING;
      }
      lastFrameAt = nowMs;
    },
    recordSim(ms: number): void {
      lastSimMs = ms;
      simMs += (ms - simMs) * SMOOTHING;
    },
    recordRender(ms: number): void {
      lastRenderMs = ms;
      renderMs += (ms - renderMs) * SMOOTHING;
    },
    get fps(): number {
      return 1000 / frameDeltaMs;
    },
    get simMs(): number {
      return simMs;
    },
    get renderMs(): number {
      return renderMs;
    },
    get lastFrameMs(): number {
      return lastFrameMs;
    },
    get lastSimMs(): number {
      return lastSimMs;
    },
    get lastRenderMs(): number {
      return lastRenderMs;
    },
  };
}
