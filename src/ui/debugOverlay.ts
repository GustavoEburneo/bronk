import type { DebugLog } from '../app/debugLog';
import { formatLogEntry } from '../app/debugLog';
import type { FrameStats } from '../app/frameStats';
import { FRAME_HISTORY, SLOW_FRAME_MS } from '../app/frameStats';
import { copyText } from './copyText';

/**
 * Tela de diagnóstico (2026-12-03): a tecla ' abre/fecha um painel com FPS, gráfico
 * de tempo de frame, custo por etapa, memória e o registro de eventos do jogo.
 * Shift+' copia o relatório inteiro (para colar num chamado). `?log=1` na URL
 * abre no boot — é o caminho do celular, que não tem teclado.
 *
 * Regras para o diagnóstico não virar o problema:
 * - fechado, custa ZERO: nada é montado nem lido (o timer nem existe);
 * - aberto, redesenha a 4 Hz, nunca por frame;
 * - `pointer-events: none`: o jogo embaixo segue recebendo clique e mouse.
 *
 * O painel não conhece world nem renderer: quem integra (main.ts) entrega as
 * seções prontas em texto; daqui só saem o que é do NAVEGADOR (memória JS) e
 * o desenho.
 */

/** Uma linha "rótulo → valor" de uma seção do painel. */
export type DebugRow = readonly [label: string, value: string];

export interface DebugSection {
  title: string;
  rows: readonly DebugRow[];
  /** Coluna do painel: esquerda (padrão) ou direita, junto do registro. */
  side?: 'right';
}

export interface DebugOverlayDeps {
  log: DebugLog;
  frames: FrameStats;
  /** Chamado a 4 Hz e só com o painel aberto: pode alocar à vontade. */
  sections(): readonly DebugSection[];
}

export interface DebugOverlay {
  readonly visible: boolean;
  toggle(): void;
}

const REFRESH_MS = 250;
/** Linhas do registro visíveis no painel (o relatório copiado leva todas). */
const LOG_LINES = 14;
const GRAPH_WIDTH = FRAME_HISTORY;
const GRAPH_HEIGHT = 56;
/** Topo do gráfico em ms: frame acima disto encosta no teto. */
const GRAPH_MAX_MS = 50;
/** Janela da tendência de memória (amostras a 4 Hz → 10 s). */
const HEAP_SAMPLES = 40;

/** `performance.memory`: fora do padrão, só em navegadores Chromium. */
interface HeapInfo {
  usedJSHeapSize: number;
  totalJSHeapSize: number;
  jsHeapSizeLimit: number;
}

function readHeap(): HeapInfo | null {
  const memory = (performance as unknown as { memory?: HeapInfo }).memory;
  return memory !== undefined && typeof memory.usedJSHeapSize === 'number' ? memory : null;
}

const megabytes = (bytes: number): string => `${(bytes / 1048576).toFixed(1)} MB`;

export function createDebugOverlay(deps: DebugOverlayDeps): DebugOverlay {
  let root: HTMLElement | null = null;
  let stateText: HTMLElement | null = null;
  let sideText: HTMLElement | null = null;
  let logText: HTMLElement | null = null;
  let graph: CanvasRenderingContext2D | null = null;
  let timer = 0;
  let visible = false;
  let lastLogRevision = -1;

  const heapHistory = new Float64Array(HEAP_SAMPLES);
  let heapCursor = 0;
  let heapCount = 0;

  function mount(): void {
    injectStyleOnce();
    root = document.createElement('div');
    root.id = 'debug-overlay';
    const left = document.createElement('div');
    const right = document.createElement('div');
    left.className = 'dbg-panel';
    right.className = 'dbg-panel';
    const title = document.createElement('div');
    title.className = 'dbg-title';
    title.textContent = "DIAGNÓSTICO · ' fecha · Shift+' copia";
    const canvas = document.createElement('canvas');
    canvas.width = GRAPH_WIDTH;
    canvas.height = GRAPH_HEIGHT;
    graph = canvas.getContext('2d');
    stateText = document.createElement('pre');
    const logTitle = document.createElement('div');
    logTitle.className = 'dbg-title';
    logTitle.textContent = 'REGISTRO';
    logText = document.createElement('pre');
    logText.className = 'dbg-log';
    sideText = document.createElement('pre');
    left.append(title, canvas, stateText);
    right.append(sideText, logTitle, logText);
    root.append(left, right);
    document.body.append(root);
  }

  /** Seção de memória JS (do navegador), com tendência dos últimos 10 s. */
  function memorySection(): DebugSection {
    const heap = readHeap();
    if (heap === null) {
      return {
        title: 'MEMÓRIA JS',
        side: 'right',
        rows: [['heap', 'indisponível neste navegador (só Chrome/Edge)']],
      };
    }
    heapHistory[heapCursor] = heap.usedJSHeapSize;
    heapCursor = (heapCursor + 1) % HEAP_SAMPLES;
    if (heapCount < HEAP_SAMPLES) heapCount++;
    // A amostra mais antiga da janela: com o anel cheio é a do cursor.
    const oldest = heapHistory[heapCount < HEAP_SAMPLES ? 0 : heapCursor]!;
    const seconds = ((heapCount - 1) * REFRESH_MS) / 1000;
    const perSecond = seconds > 0 ? (heap.usedJSHeapSize - oldest) / seconds : 0;
    const sign = perSecond >= 0 ? '+' : '−';
    return {
      title: 'MEMÓRIA JS',
      side: 'right',
      rows: [
        ['em uso', megabytes(heap.usedJSHeapSize)],
        ['alocada', `${megabytes(heap.totalJSHeapSize)} (limite ${megabytes(heap.jsHeapSizeLimit)})`],
        // Sobe e despenca em serra = coleta de lixo normal; só sobe = vazamento.
        ['tendência 10 s', `${sign}${megabytes(Math.abs(perSecond))}/s`],
      ],
    };
  }

  function sectionsText(sections: readonly DebugSection[]): string {
    const lines: string[] = [];
    for (const section of sections) {
      if (lines.length > 0) lines.push('');
      lines.push(section.title);
      for (const [label, value] of section.rows) lines.push(`  ${label.padEnd(22)} ${value}`);
    }
    return lines.join('\n');
  }

  /** Todas as seções do momento: as de quem integra + a memória JS. */
  function collectSections(): DebugSection[] {
    return [...deps.sections(), memorySection()];
  }

  function drawGraph(): void {
    if (graph === null) return;
    const context = graph;
    context.clearRect(0, 0, GRAPH_WIDTH, GRAPH_HEIGHT);
    context.fillStyle = 'rgba(255, 255, 255, 0.06)';
    context.fillRect(0, 0, GRAPH_WIDTH, GRAPH_HEIGHT);
    deps.frames.forEach((frameMs, index) => {
      const height = Math.max(1, Math.min(1, frameMs / GRAPH_MAX_MS) * GRAPH_HEIGHT);
      context.fillStyle = frameMs > 34 ? '#ff5a5a' : frameMs > SLOW_FRAME_MS ? '#ffd400' : '#3ddc84';
      context.fillRect(index, GRAPH_HEIGHT - height, 1, height);
    });
    // Linhas de referência: 60 FPS (16,7 ms) e 30 FPS (33,3 ms).
    context.fillStyle = 'rgba(255, 255, 255, 0.45)';
    for (const ms of [1000 / 60, 1000 / 30]) {
      context.fillRect(0, Math.round(GRAPH_HEIGHT - (ms / GRAPH_MAX_MS) * GRAPH_HEIGHT), GRAPH_WIDTH, 1);
    }
  }

  function refresh(): void {
    if (stateText === null || sideText === null || logText === null) return;
    const sections = collectSections();
    stateText.textContent = sectionsText(sections.filter((section) => section.side !== 'right'));
    sideText.textContent = sectionsText(sections.filter((section) => section.side === 'right'));
    drawGraph();
    if (deps.log.revision !== lastLogRevision) {
      lastLogRevision = deps.log.revision;
      logText.textContent = deps.log.recent(LOG_LINES).map(formatLogEntry).join('\n');
    }
  }

  function toggle(): void {
    visible = !visible;
    if (visible) {
      if (root === null) mount();
      root!.hidden = false;
      lastLogRevision = -1;
      heapCount = 0;
      heapCursor = 0;
      refresh();
      timer = window.setInterval(refresh, REFRESH_MS);
    } else {
      window.clearInterval(timer);
      if (root !== null) root.hidden = true;
    }
  }

  /** Relatório completo em texto: estado atual + o registro inteiro. */
  function report(): string {
    const log = deps.log.recent(Number.MAX_SAFE_INTEGER).map(formatLogEntry).join('\n');
    return `${sectionsText(collectSections())}\n\nREGISTRO\n${log}`;
  }

  window.addEventListener('keydown', (event) => {
    if (event.repeat || event.ctrlKey || event.altKey || event.metaKey) return;
    // Tecla ' (apóstrofo). No teclado ABNT2 ela é a tecla física à esquerda do
    // 1 (`Backquote`); com Shift ela vira " — por isso os três testes.
    if (event.code !== 'Backquote' && event.key !== "'" && event.key !== '"') return;
    // Digitando num campo (cópia manual do desafio): a tecla é texto, não atalho.
    const target = event.target;
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return;
    event.preventDefault();
    if (!event.shiftKey) {
      toggle();
      return;
    }
    const text = report();
    void copyText(text).then((copied) => {
      // Sem permissão de área de transferência o relatório sai no console.
      if (!copied) console.log(text);
      deps.log.push(
        copied ? 'relatório copiado para a área de transferência' : 'cópia negada: relatório no console',
        performance.now(),
      );
    });
  });

  if (new URLSearchParams(window.location.search).get('log') === '1') toggle();

  return {
    get visible(): boolean {
      return visible;
    },
    toggle,
  };
}

function injectStyleOnce(): void {
  const id = 'debug-overlay-style';
  if (document.getElementById(id) !== null) return;
  const style = document.createElement('style');
  style.id = id;
  style.textContent = `
#debug-overlay {
  position: fixed;
  inset: 8px;
  z-index: 1000;
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  align-content: flex-start;
  justify-content: space-between;
  gap: 8px;
  overflow: hidden;
  pointer-events: none;
}
#debug-overlay .dbg-panel {
  box-sizing: border-box;
  width: min(480px, 100%);
  padding: 8px 10px;
  background: rgba(8, 11, 17, 0.86);
  border: 1px solid var(--ui-edge, #2e4668);
  color: var(--ui-text, #f2f5f8);
  font: 12px/1.35 ui-monospace, 'Cascadia Mono', Consolas, 'Liberation Mono', monospace;
}
#debug-overlay[hidden] { display: none; }
#debug-overlay .dbg-panel > pre:first-child { margin-top: 0; }
#debug-overlay .dbg-title {
  margin: 6px 0 4px;
  color: var(--ui-yellow, #ffd400);
  letter-spacing: 0.06em;
}
#debug-overlay .dbg-title:first-child { margin-top: 0; }
#debug-overlay canvas {
  display: block;
  width: 100%;
  height: ${GRAPH_HEIGHT}px;
  image-rendering: pixelated;
}
#debug-overlay pre {
  margin: 6px 0 0;
  font: inherit;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
#debug-overlay .dbg-log { color: var(--ui-text-dim, rgba(242, 245, 248, 0.72)); }
`;
  document.head.append(style);
}
