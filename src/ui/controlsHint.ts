import type { World } from '../sim/world';
import { el, injectStyleOnce } from './screens/screenTheme';

/**
 * Dica de controles do PRIMEIRO MINUTO (2026-12-04): quem chega pelo link não
 * sabe que o ataque é automático, que dá para pular por cima da horda nem qual
 * é o objetivo. Um painel curto no rodapé mostra os controles e a meta nos
 * primeiros segundos das primeiras runs, e depois some para sempre.
 *
 * - Aparece nas `HINT_RUNS` primeiras partidas do NAVEGADOR (contador próprio
 *   em localStorage — não é progresso de jogo, então fica fora do cofre).
 * - Dura `HINT_SECONDS` do relógio da SIM: pausa e escolha de melhoria
 *   congelam a contagem junto com o jogo.
 * - Teclado e toque têm textos próprios; quem escolhe é o CSS
 *   (`pointer: coarse`), o mesmo critério dos botões de toque.
 *
 * Mora no <body>, não em #hud: o harness lê o textContent de #hud como estado.
 */

export interface ControlsHint {
  /** Chamar a cada frame da partida, com o mundo atual. */
  update(world: World): void;
  /** Esconde já (volta ao menu). */
  hide(): void;
}

/** Em quantas partidas a dica aparece antes de sumir de vez. */
const HINT_RUNS = 3;
/** Segundos de relógio da sim em que a dica fica na tela. */
const HINT_SECONDS = 14;
/** Chave do contador de exibições (independente do cofre `bronk.meta.v1`). */
const STORAGE_KEY = 'bronk.hint.v1';

const GOAL_TEXT = 'O ataque é automático. Sobreviva até os 10:00 e derrote o chefe.';

function readShownCount(): number {
  try {
    const raw = Number(window.localStorage.getItem(STORAGE_KEY));
    return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0;
  } catch {
    // Sem storage (modo privado restrito): a dica aparece nesta sessão.
    return 0;
  }
}

function writeShownCount(count: number): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, String(count));
  } catch {
    /* sem storage: vale só a contagem em memória */
  }
}

/** Uma linha "tecla(s) → ação". */
function row(keys: readonly string[], action: string): HTMLElement {
  const line = el('div', 'ch-row', null);
  const keyGroup = el('span', 'ch-keys', null);
  for (const key of keys) keyGroup.append(el('kbd', 'ch-key', key));
  line.append(keyGroup, el('span', 'ch-action', action));
  return line;
}

export function createControlsHint(parent: HTMLElement): ControlsHint {
  injectStyleOnce('controls-hint-style', HINT_CSS);

  const keyboard = el('div', 'ch-grid ch-keyboard', null);
  keyboard.append(
    row(['W', 'A', 'S', 'D'], 'mover'),
    row(['MOUSE'], 'girar a câmera'),
    row(['ESPAÇO'], 'pular por cima'),
    row(['SHIFT'], 'esquiva'),
    row(['P'], 'pausa'),
  );

  const touch = el('div', 'ch-grid ch-touch', null);
  touch.append(
    row(['LADO ESQUERDO'], 'mover'),
    row(['LADO DIREITO'], 'girar a câmera'),
    row(['PULO'], 'passa por cima'),
    row(['ESQUIVA'], 'escapa do cerco'),
  );

  const panel = el('div', 'controls-hint', null);
  panel.setAttribute('role', 'note');
  panel.append(
    el('div', 'ch-title', 'COMO JOGAR'),
    keyboard,
    touch,
    el('div', 'ch-goal', GOAL_TEXT),
  );
  panel.hidden = true;
  parent.append(panel);

  let shownCount = readShownCount();
  let lastWorld: World | null = null;
  let lastTime = 0;
  /** A run atual é uma das que mostram a dica. */
  let activeRun = false;

  function setVisible(visible: boolean): void {
    if (panel.hidden === !visible) return;
    panel.hidden = !visible;
  }

  return {
    update(world: World): void {
      // Run nova: outro objeto de mundo, ou o relógio voltou (reinício).
      if (world !== lastWorld || world.time < lastTime) {
        lastWorld = world;
        activeRun = shownCount < HINT_RUNS;
        if (activeRun) {
          shownCount++;
          writeShownCount(shownCount);
        }
      }
      lastTime = world.time;
      setVisible(activeRun && world.status === 'running' && world.time < HINT_SECONDS);
    },
    hide(): void {
      lastWorld = null;
      activeRun = false;
      setVisible(false);
    },
  };
}

const HINT_CSS = `
.controls-hint {
  position: fixed;
  left: 50%;
  bottom: max(18px, env(safe-area-inset-bottom, 0px));
  transform: translateX(-50%);
  z-index: 6; /* acima da HUD, abaixo dos overlays (10) */
  max-width: min(92vw, 560px);
  padding: 10px 18px 12px;
  box-sizing: border-box;
  pointer-events: none;
  -webkit-user-select: none;
  user-select: none;
  color: var(--ui-text);
  background: rgba(22, 35, 58, 0.9); /* --ui-panel translúcido */
  border-left: 5px solid var(--ui-yellow);
  clip-path: polygon(0 0, calc(100% - var(--ui-chamfer)) 0, 100% var(--ui-chamfer), 100% 100%, 0 100%);
  animation: ch-in 260ms cubic-bezier(0.2, 0.8, 0.2, 1);
}
.controls-hint[hidden] { display: none; }
@keyframes ch-in {
  from { opacity: 0; transform: translate(-50%, 12px); }
  to { opacity: 1; transform: translate(-50%, 0); }
}
.ch-title {
  font-size: 15px;
  font-weight: 700;
  font-style: italic;
  letter-spacing: 0.08em;
  color: var(--ui-yellow);
  margin-bottom: 6px;
}
.ch-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 18px;
}
.ch-touch { display: none; }
.ch-row { display: flex; align-items: center; gap: 7px; white-space: nowrap; }
.ch-keys { display: flex; gap: 3px; }
.ch-key {
  min-width: 14px;
  padding: 1px 7px;
  font: inherit;
  font-size: 15px;
  font-weight: 700;
  text-align: center;
  color: var(--ui-ink);
  background: var(--ui-yellow);
  border-bottom: 2px solid var(--ui-yellow-deep);
}
.ch-action { font-size: 17px; text-transform: uppercase; }
.ch-goal {
  margin-top: 8px;
  padding-top: 6px;
  border-top: 1px solid var(--ui-edge);
  font-size: 17px;
  color: var(--ui-text-dim);
}
@media (pointer: coarse) {
  .ch-keyboard { display: none; }
  .ch-touch { display: flex; }
  /* Rodapé é dos polegares (joystick à esquerda, botões à direita) e o centro
     é do personagem: a dica vai compacta para logo abaixo do relógio. */
  .controls-hint {
    bottom: auto;
    top: 84px;
    max-width: min(94vw, 640px);
    padding: 6px 12px 8px;
  }
  .ch-title { display: none; }
  .ch-grid { gap: 4px 14px; }
  .ch-key { font-size: 12px; padding: 1px 5px; }
  .ch-action, .ch-goal { font-size: 13px; }
  .ch-goal { margin-top: 5px; padding-top: 4px; }
}
/* Em pé o relógio desce (hud.ts): a dica desce junto. */
@media (pointer: coarse) and (orientation: portrait) {
  .controls-hint { top: 176px; }
}
@media (prefers-reduced-motion: reduce) {
  .controls-hint { animation: none; }
}
`;
