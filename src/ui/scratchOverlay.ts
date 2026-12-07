import type { World } from '../sim/world';
import {
  el,
  injectScreenThemeOnce,
  injectStyleOnce,
  INPUT_GUARD_MS,
  MEDIA_COMPACT,
} from './screens/screenTheme';
import { artIcon, setRichText, upgradeCategory } from './itemArt';

/**
 * Raspadinha (2026-12-03, GDD "Leva Dopamina e Identidade"): overlay no mesmo
 * contrato do Panfleto e da proposta — a sim expõe `world.scratchCard` (os
 * prêmios JÁ sorteados), o gameLoop segura o tick, e este módulo só revela e
 * devolve o resgate por callback. Raspar é apresentação pura: nada do que o
 * dedo faz muda o prêmio.
 *
 * Cada prêmio é um quadro com a melhoria por baixo e uma tinta prateada em
 * canvas por cima; arrastar (dedo ou mouse) apaga a tinta. Passou da metade
 * raspada, o quadro se revela sozinho. "Revelar tudo" pula a raspagem —
 * acessível por teclado e para quem não quer raspar.
 */
export interface ScratchOverlay {
  readonly visible: boolean;
  /** Reconcilia com `world.scratchCard`; chamado 1×/frame. */
  sync(world: World): void;
}

/** Lado do quadro em px de canvas (o CSS escala). */
const TILE_PX = 132;
/** Raio do "dedo" em px de canvas. */
const BRUSH_PX = 20;
/** Grade de amostragem do quanto já foi raspado (sem ler pixels). */
const GRID = 6;
/** Fração da grade raspada que revela o quadro inteiro. */
const REVEAL_FRACTION = 0.5;

interface Tile {
  root: HTMLElement;
  canvas: HTMLCanvasElement;
  cells: Uint8Array;
  scratched: number;
  revealed: boolean;
}

export function createScratchOverlay(onClaim: () => void): ScratchOverlay {
  injectScreenThemeOnce();
  injectStyleOnce('scratch-overlay-style', OVERLAY_CSS);

  const root = document.createElement('div');
  root.id = 'scratch-overlay';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', 'Raspadinha');
  root.hidden = true;

  const title = el('h1', 'scratch-title', null);
  setRichText(title, '🎟️ RASPADINHA DA SORTE');
  const hint = el('p', 'scratch-hint', 'Raspe com o dedo ou o mouse');
  const grid = el('div', 'scratch-grid', null);

  const button = document.createElement('button');
  button.type = 'button';
  button.id = 'scratch-claim';

  root.append(title, hint, grid, button);
  document.body.append(root);

  let visible = false;
  /** Cartão renderizado, por referência (a sim cria um objeto por cartão). */
  let rendered: World['scratchCard'] = null;
  let tiles: Tile[] = [];
  let acceptInputAt = 0;

  function allRevealed(): boolean {
    return tiles.every((tile) => tile.revealed);
  }

  function refreshButton(): void {
    const done = allRevealed();
    button.textContent = done ? 'Pegar os prêmios' : 'Revelar tudo';
    button.classList.toggle('ready', done);
    hint.textContent = done
      ? tiles.length === 1
        ? 'Saiu 1 prêmio!'
        : `Saíram ${tiles.length} prêmios!`
      : 'Raspe com o dedo ou o mouse';
  }

  function reveal(tile: Tile): void {
    if (tile.revealed) return;
    tile.revealed = true;
    tile.root.classList.add('revealed');
    refreshButton();
  }

  function scratchAt(tile: Tile, clientX: number, clientY: number): void {
    if (tile.revealed) return;
    const rect = tile.canvas.getBoundingClientRect();
    if (rect.width === 0) return;
    const x = ((clientX - rect.left) / rect.width) * TILE_PX;
    const y = ((clientY - rect.top) / rect.height) * TILE_PX;
    const ctx = tile.canvas.getContext('2d');
    if (ctx !== null) {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.beginPath();
      ctx.arc(x, y, BRUSH_PX, 0, Math.PI * 2);
      ctx.fill();
    }
    const cell = TILE_PX / GRID;
    const gx = Math.floor(x / cell);
    const gy = Math.floor(y / cell);
    if (gx < 0 || gy < 0 || gx >= GRID || gy >= GRID) return;
    const index = gy * GRID + gx;
    if (tile.cells[index] === 0) {
      tile.cells[index] = 1;
      tile.scratched++;
      if (tile.scratched >= GRID * GRID * REVEAL_FRACTION) reveal(tile);
    }
  }

  function paintCoating(canvas: HTMLCanvasElement): void {
    const ctx = canvas.getContext('2d');
    if (ctx === null) return;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#9aa3ad';
    ctx.fillRect(0, 0, TILE_PX, TILE_PX);
    // Hachura diagonal: a "tinta" de raspadinha de lotérica.
    ctx.strokeStyle = '#b9c1ca';
    ctx.lineWidth = 3;
    for (let d = -TILE_PX; d < TILE_PX; d += 12) {
      ctx.beginPath();
      ctx.moveTo(d, 0);
      ctx.lineTo(d + TILE_PX, TILE_PX);
      ctx.stroke();
    }
    ctx.fillStyle = '#5b636d';
    ctx.font = '700 22px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('RASPE', TILE_PX / 2, TILE_PX / 2);
  }

  function render(world: World): void {
    const card = world.scratchCard;
    if (card === null) return;
    rendered = card;
    acceptInputAt = performance.now() + INPUT_GUARD_MS;

    grid.replaceChildren();
    tiles = card.prizes.map((upgradeIndex) => {
      const def = world.data.upgrades[upgradeIndex];
      if (def === undefined) {
        throw new Error(`scratchCard aponta para melhoria inexistente: ${upgradeIndex}`);
      }
      const tileRoot = el('div', 'scratch-tile', null);
      // Sempre textContent: texto vindo de dados nunca entra como HTML.
      const prize = el('div', 'scratch-prize', null);
      prize.append(
        artIcon('scratch-prize-icon', def.id, upgradeCategory(def), def.icon),
        el('div', 'scratch-prize-name', def.name),
        el('div', 'scratch-prize-effect', def.effectLine),
      );
      const canvas = document.createElement('canvas');
      canvas.width = TILE_PX;
      canvas.height = TILE_PX;
      canvas.className = 'scratch-coat';
      paintCoating(canvas);
      tileRoot.append(prize, canvas);
      grid.append(tileRoot);

      const tile: Tile = {
        root: tileRoot,
        canvas,
        cells: new Uint8Array(GRID * GRID),
        scratched: 0,
        revealed: false,
      };
      let down = false;
      canvas.addEventListener('pointerdown', (event) => {
        if (performance.now() < acceptInputAt) return;
        down = true;
        canvas.setPointerCapture(event.pointerId);
        scratchAt(tile, event.clientX, event.clientY);
      });
      canvas.addEventListener('pointermove', (event) => {
        // Mouse raspa só com o botão apertado; dedo/caneta já chegam "down".
        if (!down && event.pointerType === 'mouse') return;
        if (performance.now() < acceptInputAt) return;
        scratchAt(tile, event.clientX, event.clientY);
      });
      const release = (): void => {
        down = false;
      };
      canvas.addEventListener('pointerup', release);
      canvas.addEventListener('pointercancel', release);
      return tile;
    });
    grid.dataset.count = String(tiles.length);
    refreshButton();
  }

  button.addEventListener('click', () => {
    if (performance.now() < acceptInputAt) return;
    if (!allRevealed()) {
      for (const tile of tiles) reveal(tile);
      // Guarda curta: o mesmo toque duplo não resgata sem o jogador ver.
      acceptInputAt = performance.now() + INPUT_GUARD_MS;
      return;
    }
    onClaim();
  });

  function hide(): void {
    visible = false;
    rendered = null;
    tiles = [];
    grid.replaceChildren();
    root.hidden = true;
    // Botão focado não pode sobrar recebendo Espaço/Enter do jogo retomado.
    if (document.activeElement instanceof HTMLElement && root.contains(document.activeElement)) {
      document.activeElement.blur();
    }
  }

  return {
    get visible(): boolean {
      return visible;
    },
    sync(world: World): void {
      const card = world.scratchCard;
      // Cartão só aparece com a run viva (fim de run manda na tela).
      if (card === null || world.status !== 'running') {
        if (visible) hide();
        return;
      }
      if (!visible) {
        visible = true;
        root.hidden = false;
      }
      if (rendered !== card) render(world);
    },
  };
}

const OVERLAY_CSS = `
#scratch-overlay {
  position: fixed;
  inset: 0;
  z-index: 10;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--ui-gap);
  padding: calc(var(--ui-gap) * 1.5);
  overflow: auto;
  background: var(--ui-halftone) 0 0 / 7px 7px, var(--ui-veil);
  color: var(--ui-text);
  font-weight: 500;
  text-align: center;
}
#scratch-overlay[hidden] { display: none; }

.scratch-title {
  margin: 0;
  padding: 10px 28px 12px;
  font-size: clamp(24px, 5vw, 42px);
  font-weight: 700;
  font-style: italic;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  line-height: 1.05;
  background: var(--ui-panel);
  border: var(--ui-line) solid var(--ui-edge);
  box-shadow: var(--ui-off) var(--ui-yellow);
  border-radius: var(--ui-wobble);
  animation: sb-slide-in 220ms cubic-bezier(0.2, 0.8, 0.2, 1);
}
.scratch-hint { margin: 0; font-size: 16px; color: var(--ui-text-dim); }

.scratch-grid {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 10px;
  max-width: min(760px, 96vw);
  padding: 14px;
  background: var(--ui-yellow);
  border: 3px dashed rgba(0, 0, 0, 0.45);
}
.scratch-tile {
  position: relative;
  width: 132px;
  height: 132px;
  background: #fffbe9;
  color: #1c1a14;
  overflow: hidden;
}
.scratch-prize {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  padding: 6px;
}
.scratch-prize-icon { font-size: 38px; line-height: 1.1; }
.scratch-prize-name { font-size: 15px; font-weight: 700; line-height: 1.1; }
.scratch-prize-effect { font-size: 13px; font-weight: 600; color: #6a5a1c; }
.scratch-coat {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  cursor: crosshair;
  touch-action: none; /* o arrasto raspa; não rola a página */
  transition: opacity 220ms ease-out;
}
.scratch-tile.revealed .scratch-coat { opacity: 0; pointer-events: none; }
.scratch-tile.revealed { animation: scratch-pop 260ms cubic-bezier(0.22, 1.4, 0.36, 1); }
@keyframes scratch-pop {
  40% { transform: scale(1.1); }
}

#scratch-claim {
  min-width: 220px;
  padding: 12px 26px;
  font: inherit;
  font-size: 19px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--ui-text);
  background: var(--ui-panel);
  border: var(--ui-line) solid var(--ui-edge);
  box-shadow: var(--ui-off) var(--ui-edge);
  border-radius: var(--ui-wobble);
  cursor: pointer;
}
#scratch-claim.ready { box-shadow: var(--ui-off) var(--ui-green); }
#scratch-claim:hover { background: var(--ui-panel-hover); }
/* Foco: anel interno (outline morre no clip-path — regra da casa). */
#scratch-claim:focus-visible {
  outline: none;
  box-shadow: inset 0 0 0 3px var(--ui-focus);
  background: var(--ui-panel-hover);
}

@media ${MEDIA_COMPACT} {
  #scratch-overlay { gap: 6px; padding: 8px; }
  .scratch-title { font-size: 22px; padding: 6px 18px 8px; }
  .scratch-hint { font-size: 13px; }
  .scratch-grid { gap: 6px; padding: 8px; }
  .scratch-tile { width: 100px; height: 100px; }
  .scratch-prize-icon { font-size: 20px; }
  .scratch-prize-name { font-size: 12px; }
  .scratch-prize-effect { font-size: 10.5px; line-height: 1.1; }
  #scratch-claim { min-width: 170px; padding: 8px 16px; font-size: 16px; }
}
`;
