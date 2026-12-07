import type { World } from '../sim/world';
import {
  el,
  injectScreenThemeOnce,
  injectStyleOnce,
  INPUT_GUARD_MS,
  MEDIA_COMPACT,
} from './screens/screenTheme';
import { artIcon, richSpan } from './itemArt';

/**
 * BAÚ DE RELÍQUIAS (2026-12-03): overlay no padrão do Panfleto e do orelhão —
 * a sim expõe `world.relicChoice`, o gameLoop segura o tick, e este módulo só
 * mostra as opções e devolve a decisão por callback. O jogador leva UMA
 * relíquia ou troca o baú pela raspadinha (a aposta no lugar da certeza).
 */
export interface RelicOverlayActions {
  /** Leva a relíquia do slot `optionIndex`. */
  choose(optionIndex: number): void;
  /** Troca o baú pela raspadinha. */
  trade(): void;
}

export interface RelicOverlay {
  readonly visible: boolean;
  /** Reconcilia com `world.relicChoice`; chamado 1×/frame. */
  sync(world: World): void;
}

export function createRelicOverlay(actions: RelicOverlayActions): RelicOverlay {
  injectScreenThemeOnce();
  injectStyleOnce('relic-overlay-style', OVERLAY_CSS);

  const root = document.createElement('div');
  root.id = 'relic-overlay';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', 'Baú de relíquias');
  root.hidden = true;

  const title = el('h1', 'relic-title', 'BAÚ ABERTO!');
  const hint = el('p', 'relic-hint', 'Leve UMA relíquia — vale até o fim da run.');
  let cards = el('div', 'relic-cards', null);

  const tradeButton = document.createElement('button');
  tradeButton.type = 'button';
  tradeButton.id = 'relic-trade';
  tradeButton.append(
    richSpan('relic-trade-label', '🎟️ Prefiro a raspadinha'),
    el('span', 'relic-trade-sub', 'troca o baú por 1, 3 ou 5 melhorias no sorteio'),
  );

  root.append(title, hint, cards, tradeButton);
  document.body.append(root);

  let visible = false;
  let rendered: World['relicChoice'] = null;
  let acceptInputAt = 0;

  tradeButton.addEventListener('click', () => {
    if (performance.now() < acceptInputAt) return;
    actions.trade();
  });

  function render(world: World): void {
    const choice = world.relicChoice;
    if (choice === null) return;
    rendered = choice;
    acceptInputAt = performance.now() + INPUT_GUARD_MS;

    const next = el('div', 'relic-cards', null);
    choice.options.forEach((relicIndex, slot) => {
      const def = world.data.relics[relicIndex];
      if (def === undefined) throw new Error(`relicChoice aponta para relíquia inexistente: ${relicIndex}`);
      const button = document.createElement('button');
      button.type = 'button';
      // `.relic-card` é contrato do harness de verificação — não renomear.
      button.className = 'relic-card';
      button.style.setProperty('--relic-slot', String(slot));
      button.append(
        el('span', 'relic-card-tag', 'RELÍQUIA'),
        artIcon('relic-card-icon', def.id, 'reliquia', def.icon),
        el('span', 'relic-card-name', def.name),
        el('span', 'relic-card-effect', def.effectLine),
      );
      button.addEventListener('click', () => {
        if (performance.now() < acceptInputAt) return;
        actions.choose(slot);
      });
      next.append(button);
    });
    cards.replaceWith(next);
    cards = next;
  }

  function hide(): void {
    visible = false;
    rendered = null;
    root.hidden = true;
    if (document.activeElement instanceof HTMLElement && root.contains(document.activeElement)) {
      document.activeElement.blur();
    }
  }

  return {
    get visible(): boolean {
      return visible;
    },
    sync(world: World): void {
      const choice = world.relicChoice;
      if (choice === null || world.status !== 'running') {
        if (visible) hide();
        return;
      }
      if (!visible) {
        visible = true;
        root.hidden = false;
      }
      if (rendered !== choice) render(world);
    },
  };
}

const OVERLAY_CSS = `
#relic-overlay {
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
#relic-overlay[hidden] { display: none; }

.relic-title {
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
.relic-hint { margin: 0; font-size: 17px; color: var(--ui-text-dim); }

.relic-cards {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--ui-gap);
}
.relic-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  width: min(230px, 86vw);
  padding: 0 14px 16px;
  font: inherit;
  color: var(--ui-text);
  background: var(--ui-panel);
  border: var(--ui-line) solid var(--ui-edge);
  border-top: 5px solid var(--ui-yellow);
  border-radius: var(--ui-wobble);
  cursor: pointer;
  animation: relic-card-in 0.32s cubic-bezier(0.22, 1.2, 0.36, 1) both;
  animation-delay: calc(var(--relic-slot, 0) * 70ms);
}
@keyframes relic-card-in {
  from { transform: translateY(46px) scale(0.92); opacity: 0; }
  to { transform: none; opacity: 1; }
}
.relic-card:hover { background: var(--ui-panel-hover); transform: translateY(-4px); }
.relic-card:focus-visible {
  outline: none;
  box-shadow: inset 0 0 0 3px var(--ui-focus);
  background: var(--ui-panel-hover);
}
.relic-card-tag {
  align-self: stretch;
  margin: 0 -14px;
  padding: 4px 0;
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.12em;
  color: var(--ui-ink);
  background: var(--ui-yellow);
}
.relic-card-icon { font-size: 46px; line-height: 1.15; }
.relic-card-name {
  font-size: 21px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  line-height: 1.1;
}
.relic-card-effect { font-size: 16px; font-weight: 600; color: var(--ui-text-dim); }

#relic-trade {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 9px 24px;
  font: inherit;
  color: var(--ui-text);
  background: var(--ui-panel);
  border: var(--ui-line) solid var(--ui-edge);
  box-shadow: var(--ui-off) var(--ui-edge);
  border-radius: var(--ui-wobble);
  cursor: pointer;
}
#relic-trade:hover { background: var(--ui-panel-hover); }
#relic-trade:focus-visible {
  outline: none;
  box-shadow: inset 0 0 0 3px var(--ui-focus);
  background: var(--ui-panel-hover);
}
.relic-trade-label { font-size: 18px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; }
.relic-trade-sub { font-size: 12.5px; color: var(--ui-text-dim); }

@media ${MEDIA_COMPACT} {
  #relic-overlay { gap: 8px; padding: 10px; }
  .relic-hint { font-size: 14px; }
  .relic-card { width: min(190px, 30vw); gap: 4px; padding: 0 8px 10px; }
  .relic-card-tag { margin: 0 -8px; }
  .relic-card-icon { font-size: 28px; }
  .relic-card-name { font-size: 15px; }
  .relic-card-effect { font-size: 13px; }
  #relic-trade { padding: 6px 14px; }
  .relic-trade-label { font-size: 15px; }
}
`;
