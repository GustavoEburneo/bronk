import type { RenderDebugInfo } from '../render/renderer';
import { RENDER_STAGES } from '../render/renderer';
import type { RunSignals } from '../sim/runSignals';
import type { World } from '../sim/world';
import type { DebugSection } from '../ui/debugOverlay';
import { COMBO_MILESTONES } from './combo';
import type { FrameStats } from './frameStats';
import { SLOW_FRAME_MS } from './frameStats';
import type { Perf } from './perf';

/** Frame acima disto entra no registro com o culpado (ms). */
const LONG_FRAME_MS = 50;
/** No máximo um aviso de frame longo a cada tanto (ms): rajada não varre o log. */
const LONG_FRAME_LOG_INTERVAL_MS = 500;
/** FPS a partir do qual não há gargalo: o limite é o monitor. */
const FULL_SPEED_FPS = 55;

export interface MatchDiagnosticsDeps {
  perf: Perf;
  frameStats: FrameStats;
  logEvent(text: string): void;
  /** Números do renderer (placa, draw calls, custo por estágio). */
  renderInfo(): RenderDebugInfo;
  /** World da partida em curso, ou null no menu. */
  getMatchWorld(): World | null;
  isPaused(): boolean;
  /** Escala de tempo de agora (hit-stop = 0, câmera lenta < 1). */
  timeScale(): number;
  /** Combo do último frame. */
  comboCount(): number;
}

export interface MatchDiagnostics {
  /** Zera o histórico ao começar uma partida. */
  beginMatch(): void;
  /** Uma vez por frame de partida: histórico de frames + eventos no registro. */
  recordFrame(world: World, signals: RunSignals, comboMilestone: number): void;
  /** Seções do painel de diagnóstico (chamado a 4 Hz, só com ele aberto). */
  buildSections(): DebugSection[];
}

/**
 * Tela de diagnóstico (tecla '): decide o que entra no registro de eventos e
 * o que o painel mostra. Só LÊ o estado do jogo — não muda nada na partida.
 */
export function createMatchDiagnostics(deps: MatchDiagnosticsDeps): MatchDiagnostics {
  const { perf, frameStats, logEvent } = deps;
  let lastLongFrameLogAt = Number.NEGATIVE_INFINITY;
  /** Situação da partida no frame anterior: a troca vai para o registro. */
  let lastPhase = '';

  /** Situação da partida numa palavra (a troca dela vai para o registro). */
  function matchPhase(world: World): string {
    if (world.status !== 'running') return world.status === 'victory' ? 'vitória' : 'fim da run';
    if (deps.isPaused()) return 'pausado';
    if (world.orelhaoOffer !== null) return 'proposta do orelhão aberta';
    if (world.relicChoice !== null) return 'baú de relíquias aberto';
    if (world.scratchCard !== null) return 'raspadinha aberta';
    if (world.upgradeChoice !== null) return 'escolha de melhoria aberta';
    return 'rodando';
  }

  function logLongFrame(frameMs: number): void {
    const now = performance.now();
    if (frameMs <= LONG_FRAME_MS || now - lastLongFrameLogAt < LONG_FRAME_LOG_INTERVAL_MS) return;
    lastLongFrameLogAt = now;
    // "resto" = o que sobra depois da sim e do render: GPU, navegador, coleta
    // de lixo, outra aba — tudo que NÃO é código do jogo rodando.
    const rest = Math.max(0, frameMs - perf.lastSimMs - perf.lastRenderMs);
    logEvent(
      `FRAME LONGO ${frameMs.toFixed(0)} ms (sim ${perf.lastSimMs.toFixed(1)}, ` +
        `render ${perf.lastRenderMs.toFixed(1)}, resto ${rest.toFixed(0)})`,
    );
  }

  function logSignals(world: World, signals: RunSignals, comboMilestone: number): void {
    if (signals.levelUps > 0) logEvent(`subiu para o nível ${world.player.level}`);
    if (comboMilestone >= 0) {
      const milestone = COMBO_MILESTONES[comboMilestone]!;
      logEvent(`combo ×${milestone.at}: "${milestone.shout}"`);
    }
    for (const typeIndex of signals.cardDrops) {
      logEvent(`figurinha caiu: ${world.data.enemyTypes[typeIndex]?.name ?? typeIndex}`);
    }
    if (signals.eliteSpawns > 0) logEvent('elite chegou');
    if (signals.eliteKills > 0) logEvent('elite abatido');
    if (signals.bossArrived) logEvent('chefe chegou');
    if (signals.bossDefeated) logEvent('chefe derrotado');
    if (signals.orelhoesRinging > 0) logEvent('orelhão tocando');
    if (signals.orelhoesAnswered > 0) logEvent('orelhão atendido');
    if (signals.contractsWon > 0) logEvent('contrato do orelhão cumprido');
    if (signals.contractsLost > 0) logEvent('contrato do orelhão perdido');
    if (signals.hazardWarnings > 0) logEvent('veículo vindo (buzina)');
    if (signals.scratchCards > 0) logEvent('baú/raspadinha recolhido');
    if (signals.miniBossArrived) logEvent('mini-chefe chegou');
    if (signals.miniBossDefeated) logEvent('mini-chefe derrotado');
    if (signals.explosions > 0) logEvent('botijão explodiu');
    for (const index of signals.evolutions) {
      logEvent(`evolução formada: ${world.data.evolutions[index]?.name ?? index}`);
    }
    for (const index of signals.relics) {
      logEvent(`relíquia: ${world.data.relics[index]?.name ?? index}`);
    }
    for (const index of signals.curses) {
      logEvent(`maldição aceita: ${world.data.curses[index]?.name ?? index}`);
    }
    if (signals.runEnded) {
      logEvent(
        `run encerrada (${world.status}) aos ${world.time.toFixed(0)} s · ` +
          `${world.kills} abates · nível ${world.player.level}`,
      );
    }
  }

  function videoSection(info: RenderDebugInfo): DebugSection {
    return {
      title: 'VÍDEO',
      side: 'right',
      rows: [
        ['placa de vídeo', info.gpu],
        ['resolução interna', `${info.width}×${info.height} (janela ${window.innerWidth}×${window.innerHeight})`],
        ['draw calls', String(info.drawCalls)],
        ['triângulos', String(info.triangles)],
        ['objetos na GPU', `${info.geometries} geometrias · ${info.textures} texturas`],
      ],
    };
  }

  return {
    beginMatch(): void {
      frameStats.reset();
      lastPhase = '';
    },

    recordFrame(world: World, signals: RunSignals, comboMilestone: number): void {
      const frameMs = perf.lastFrameMs;
      frameStats.record(frameMs);
      logLongFrame(frameMs);

      const phase = matchPhase(world);
      if (phase !== lastPhase) {
        if (lastPhase !== '' || phase !== 'rodando') logEvent(`estado: ${phase}`);
        lastPhase = phase;
      }

      if (signals.newWorld) return;
      logSignals(world, signals, comboMilestone);
    },

    buildSections(): DebugSection[] {
      const info = deps.renderInfo();
      const video = videoSection(info);
      const world = deps.getMatchWorld();
      if (world === null) {
        return [
          { title: 'DESEMPENHO', rows: [['estado', 'no menu — o FPS é medido só na partida']] },
          video,
        ];
      }

      const summary = frameStats.summary();
      const rest = Math.max(0, summary.avgMs - perf.simMs - perf.renderMs);
      const stageRows = RENDER_STAGES.map(
        (name, index) => [`  ${name}`, formatMs(info.stageMs[index]!)] as const,
      );
      return [
        {
          title: 'DESEMPENHO',
          rows: [
            ['FPS', `${summary.fps.toFixed(0)} (frame médio ${summary.avgMs.toFixed(1)} ms)`],
            ['pior frame', `${summary.worstMs.toFixed(0)} ms (${summary.worstFps.toFixed(0)} FPS)`],
            ['frames lentos', `${summary.slowFrames} de ${summary.count} (> ${SLOW_FRAME_MS} ms)`],
            ['gargalo', bottleneck(summary.fps, perf.simMs, perf.renderMs, rest)],
          ],
        },
        {
          title: 'CUSTO POR FRAME (média)',
          rows: [
            ['simulação', formatMs(perf.simMs)],
            ['render (código)', formatMs(perf.renderMs)],
            ...stageRows,
            ['resto (GPU/navegador)', formatMs(rest)],
          ],
        },
        {
          title: 'PARTIDA',
          rows: [
            ['estado', matchPhase(world)],
            ['tempo', `${world.time.toFixed(1)} s · tick ${world.tickCount}`],
            ['escala de tempo', timeScaleLabel(deps.timeScale())],
            ['inimigos', `${world.enemies.count} de ${world.data.enemies.maxAlive}`],
            ['orbes · cartas', `${world.orbs.count} · ${world.cards.count}`],
            ['jogador', `nível ${world.player.level} · vida ${Math.ceil(world.player.hp)}/${Math.ceil(world.stats.maxHp)}`],
            ['abates · combo', `${world.kills} · ×${deps.comboCount()}`],
          ],
        },
        video,
      ];
    },
  };
}

function formatMs(value: number): string {
  return `${value.toFixed(2)} ms`;
}

function timeScaleLabel(scale: number): string {
  if (scale === 0) return '0 — hit-stop (congelado de propósito)';
  if (scale < 1) return `${scale} — câmera lenta (de propósito)`;
  return '1 (normal)';
}

/**
 * Quem está segurando o FPS, em português claro. Com o FPS cheio o "resto" é
 * só o navegador esperando o próximo quadro do monitor — não é gargalo.
 */
function bottleneck(fps: number, simMs: number, renderMs: number, restMs: number): string {
  if (fps <= 0) return 'medindo…';
  if (fps >= FULL_SPEED_FPS) return 'nenhum (limitado pelo monitor)';
  if (restMs >= simMs && restMs >= renderMs) return 'GPU/navegador (fora do código do jogo)';
  return simMs >= renderMs ? 'simulação (lógica do jogo)' : 'render (código de desenho)';
}
