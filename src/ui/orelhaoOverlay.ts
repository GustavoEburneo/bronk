import type { World } from '../sim/world';
import {
  el,
  injectScreenThemeOnce,
  injectStyleOnce,
  INPUT_GUARD_MS,
  MEDIA_COMPACT,
} from './screens/screenTheme';
import { paintArt, setRichText } from './itemArt';

/**
 * Proposta do orelhão (2026-12-03, GDD "Leva Dopamina e Identidade"): overlay
 * no MESMO padrão do Panfleto — a sim expõe `world.orelhaoOffer`, o gameLoop
 * segura o tick enquanto ele existe, e este módulo só mostra e devolve a
 * decisão por callback. Interação só por clique/toque (regra de 2026-11-23),
 * com a guarda de entrada: a proposta abre no meio do movimento, com o dedo
 * já na tela.
 */
export interface OrelhaoOverlayActions {
  accept(): void;
  decline(): void;
}

export interface OrelhaoOverlay {
  readonly visible: boolean;
  /** Reconcilia com `world.orelhaoOffer`; chamado 1×/frame. */
  sync(world: World): void;
}

export function createOrelhaoOverlay(actions: OrelhaoOverlayActions): OrelhaoOverlay {
  injectScreenThemeOnce();
  injectStyleOnce('orelhao-overlay-style', OVERLAY_CSS);

  const root = document.createElement('div');
  root.id = 'orelhao-overlay';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', 'Proposta do orelhão');
  root.hidden = true;

  const title = el('h1', 'orelhao-title', 'O ORELHÃO TOCOU!');
  const icon = el('div', 'orelhao-offer-icon', '');
  const name = el('div', 'orelhao-offer-name', '');
  const pitch = el('p', 'orelhao-offer-pitch', '');
  const risk = el('div', 'orelhao-offer-line risk', '');
  const reward = el('div', 'orelhao-offer-line reward', '');
  const card = el('div', 'orelhao-card', null);
  card.append(icon, name, pitch, risk, reward);

  const acceptButton = document.createElement('button');
  acceptButton.type = 'button';
  acceptButton.id = 'orelhao-accept';
  const acceptSub = el('span', 'orelhao-btn-sub', '');
  acceptButton.append(el('span', 'orelhao-btn-label', 'Topar'), acceptSub);

  const declineButton = document.createElement('button');
  declineButton.type = 'button';
  declineButton.id = 'orelhao-decline';
  const declineSub = el('span', 'orelhao-btn-sub', '');
  declineButton.append(el('span', 'orelhao-btn-label', 'Desligar na cara'), declineSub);

  const buttons = el('div', 'orelhao-actions', null);
  buttons.append(acceptButton, declineButton);

  root.append(title, card, buttons);
  document.body.append(root);

  let visible = false;
  /** Proposta renderizada, por referência (a sim cria um objeto por proposta). */
  let rendered: World['orelhaoOffer'] = null;
  let acceptInputAt = 0;

  acceptButton.addEventListener('click', () => {
    if (performance.now() < acceptInputAt) return;
    actions.accept();
  });
  declineButton.addEventListener('click', () => {
    if (performance.now() < acceptInputAt) return;
    actions.decline();
  });

  function render(world: World): void {
    const offer = world.orelhaoOffer;
    if (offer === null) return;
    const def = world.data.orelhaoOffers[offer.offerIndex];
    if (def === undefined) {
      throw new Error(`orelhaoOffer aponta para proposta inexistente: ${offer.offerIndex}`);
    }
    rendered = offer;
    acceptInputAt = performance.now() + INPUT_GUARD_MS;

    // Sempre textContent: texto vindo de dados nunca entra como HTML.
    paintArt(icon, def.id, 'proposta', def.icon);
    name.textContent = def.name;
    pitch.textContent = def.pitch;
    const duration = `${Math.round(def.durationSec)} s`;
    risk.textContent =
      def.effect.kind === 'killTarget'
        ? `⚠️ Mate ${offer.killTarget} inimigos em ${duration}`
        : `⚠️ ${def.riskLine} por ${duration}`;
    reward.textContent = `🎁 ${def.rewardLine}`;
    acceptSub.textContent = 'fecha o bico';
    setRichText(
      declineSub,
      offer.declineReward > 0 ? `leva ${offer.declineReward} 🍌 e segue o jogo` : 'segue o jogo',
    );
  }

  function hide(): void {
    visible = false;
    rendered = null;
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
      const offer = world.orelhaoOffer;
      // Proposta só aparece com a run viva (fim de run manda na tela).
      if (offer === null || world.status !== 'running') {
        if (visible) hide();
        return;
      }
      if (!visible) {
        visible = true;
        root.hidden = false;
      }
      if (rendered !== offer) render(world);
    },
  };
}

const OVERLAY_CSS = `
#orelhao-overlay {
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
#orelhao-overlay[hidden] { display: none; }

.orelhao-title {
  margin: 0;
  position: relative;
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
.orelhao-title::before {
  content: '';
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 6px;
  background: var(--ui-stripe);
  pointer-events: none;
}

.orelhao-card {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  width: min(440px, 92vw);
  padding: 20px 18px 16px;
  background: var(--ui-panel);
  border: var(--ui-line) solid var(--ui-edge);
  box-shadow: var(--ui-off) var(--ui-blue);
  border-radius: var(--ui-wobble);
  animation: orelhao-card-in 0.3s cubic-bezier(0.22, 1.2, 0.36, 1) both;
}
@keyframes orelhao-card-in {
  from { transform: translateY(50px); opacity: 0; }
  to { transform: none; opacity: 1; }
}
.orelhao-offer-icon { font-size: 44px; line-height: 1.1; }
.orelhao-offer-name {
  font-size: 26px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.orelhao-offer-pitch {
  margin: 0;
  font-size: 16px;
  font-style: italic;
  color: var(--ui-text-dim);
}
.orelhao-offer-line {
  width: 100%;
  padding: 7px 10px;
  font-size: 16px;
  font-weight: 600;
  background: var(--ui-panel-2);
}
.orelhao-offer-line.risk { box-shadow: var(--ui-off) var(--ui-danger); }
.orelhao-offer-line.reward { box-shadow: var(--ui-off) var(--ui-green); }

.orelhao-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--ui-gap);
}
#orelhao-accept,
#orelhao-decline {
  display: flex;
  flex-direction: column;
  align-items: center;
  min-width: 200px;
  padding: 10px 24px;
  font: inherit;
  color: var(--ui-text);
  background: var(--ui-panel);
  border: var(--ui-line) solid var(--ui-edge);
  border-radius: var(--ui-wobble);
  cursor: pointer;
}
#orelhao-accept { box-shadow: var(--ui-off) var(--ui-green); }
#orelhao-decline { box-shadow: var(--ui-off) var(--ui-edge); }
#orelhao-accept:hover,
#orelhao-decline:hover { background: var(--ui-panel-hover); }
/* Foco: anel interno (outline morre no clip-path — regra da casa). */
#orelhao-accept:focus-visible,
#orelhao-decline:focus-visible {
  outline: none;
  box-shadow: inset 0 0 0 3px var(--ui-focus);
  background: var(--ui-panel-hover);
}
.orelhao-btn-label {
  font-size: 19px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.05em;
}
.orelhao-btn-sub { font-size: 12.5px; color: var(--ui-text-dim); }

@media ${MEDIA_COMPACT} {
  #orelhao-overlay { gap: 8px; padding: 10px; }
  .orelhao-card { padding: 14px 12px 10px; gap: 5px; }
  .orelhao-offer-icon { font-size: 30px; }
  .orelhao-offer-name { font-size: 20px; }
  .orelhao-offer-pitch, .orelhao-offer-line { font-size: 14px; }
  #orelhao-accept, #orelhao-decline { min-width: 150px; padding: 7px 14px; }
  .orelhao-btn-label { font-size: 16px; }
}
`;
