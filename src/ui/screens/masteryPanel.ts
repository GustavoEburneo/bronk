import { percentLabel, plural } from '../format';
import { gameData } from '../../data/tables';
import type { MasteryBlock, MetaStore } from '../../meta/metaStore';
import { el, injectStyleOnce, MEDIA_COMPACT } from './screenTheme';
import { artIcon } from '../itemArt';

/**
 * ÁRVORE DE HABILIDADES do personagem (2026-12-03): painel modal aberto pela
 * ficha da seleção de personagem. Mostra o nível de maestria, os pontos
 * livres e os ramos da árvore (`data/mastery.ts`); clicar num nó liberado
 * gasta 1 ponto. Tudo passa pelo cofre (`MetaStore`) — o painel só desenha.
 */
export interface MasteryPanel {
  readonly visible: boolean;
  /** Abre a árvore do personagem; `onClose` roda ao fechar (a ficha se atualiza). */
  open(characterId: string, onClose: () => void): void;
  close(): void;
}

const BLOCK_TEXT: Record<Exclude<MasteryBlock, null>, string> = {
  maxed: 'no máximo',
  locked: 'feche o nó anterior',
  'no-points': 'sem pontos',
};

export function createMasteryPanel(parent: HTMLElement, meta: MetaStore): MasteryPanel {
  injectStyleOnce('mastery-panel-style', MASTERY_CSS);

  const root = el('div', 'mastery-backdrop', null);
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', 'Árvore de habilidades');
  root.hidden = true;

  const title = el('h2', 'mastery-title', '');
  const levelLine = el('div', 'mastery-level', '');
  const xpFill = el('div', 'mastery-xp-fill', null);
  const xpBar = el('div', 'mastery-xp', null);
  xpBar.append(xpFill);
  const points = el('div', 'mastery-points', '');
  const hint = el(
    'p',
    'mastery-hint',
    'Jogar com este personagem rende XP de maestria. Cada nível dá 1 ponto; os bônus só valem com ele.',
  );
  let branches = el('div', 'mastery-branches', null);

  const resetButton = document.createElement('button');
  resetButton.type = 'button';
  resetButton.className = 'mastery-btn';
  resetButton.textContent = '↺ Redistribuir pontos';
  const closeButton = document.createElement('button');
  closeButton.type = 'button';
  closeButton.className = 'mastery-btn primary';
  closeButton.id = 'mastery-close-btn';
  closeButton.textContent = 'Fechar (Esc)';
  const actions = el('div', 'mastery-actions', null);
  actions.append(resetButton, closeButton);

  const sheet = el('div', 'mastery-sheet', null);
  sheet.append(title, levelLine, xpBar, points, hint, branches, actions);
  root.append(sheet);
  parent.append(root);

  let visible = false;
  let characterId = '';
  let onCloseCallback: (() => void) | null = null;

  function render(): void {
    const character = gameData.characters.find((def) => def.id === characterId);
    const tree = meta.masteryTree(characterId);
    if (character === undefined || tree === null) return;
    const status = meta.masteryStatus(characterId);

    title.textContent = `🌳 Árvore de habilidades — ${character.name}`;
    levelLine.textContent = `Maestria nível ${status.level} · ${status.xpIntoLevel}/${status.xpToNext} XP para o próximo`;
    xpFill.style.width = percentLabel(status.xpIntoLevel / status.xpToNext);
    points.textContent =
      status.pointsFree > 0
        ? `⭐ ${status.pointsFree} ${plural(status.pointsFree, 'ponto')} para gastar`
        : `Sem pontos livres (${status.pointsSpent} ${plural(status.pointsSpent, 'gasto')})`;
    points.classList.toggle('has', status.pointsFree > 0);
    resetButton.disabled = status.pointsSpent === 0;

    const next = el('div', 'mastery-branches', null);
    for (const branch of tree.branches) {
      const column = el('div', 'mastery-branch', null);
      column.append(el('h3', 'mastery-branch-name', branch.name));
      branch.nodes.forEach((node, depth) => {
        if (depth > 0) column.append(el('div', 'mastery-link', '▼'));
        const rank = meta.masteryRank(characterId, node.id);
        const block = meta.masteryBlock(characterId, node.id);
        const button = document.createElement('button');
        button.type = 'button';
        // `.mastery-node` é contrato do harness de verificação — não renomear.
        button.className = 'mastery-node';
        if (rank > 0) button.classList.add('owned');
        if (block !== null) button.classList.add(`is-${block}`);
        // aria-disabled (e não disabled): segue focável e o texto diz o porquê.
        if (block !== null) button.setAttribute('aria-disabled', 'true');
        button.append(
          artIcon('mastery-node-icon', node.id, 'maestria', node.icon),
          el('span', 'mastery-node-name', node.name),
          el('span', 'mastery-node-effect', `${node.effectLine} por nível`),
          el(
            'span',
            'mastery-node-rank',
            `${rank}/${node.maxRank}${block === null ? ' · clique para subir' : ` · ${BLOCK_TEXT[block]}`}`,
          ),
        );
        button.addEventListener('click', () => {
          if (meta.buyMasteryNode(characterId, node.id)) render();
        });
        column.append(button);
      });
      next.append(column);
    }
    branches.replaceWith(next);
    branches = next;
  }

  function close(): void {
    if (!visible) return;
    visible = false;
    root.hidden = true;
    const callback = onCloseCallback;
    onCloseCallback = null;
    callback?.();
  }

  resetButton.addEventListener('click', () => {
    meta.resetMastery(characterId);
    render();
  });
  closeButton.addEventListener('click', close);
  // Clique fora da folha fecha.
  root.addEventListener('click', (event) => {
    if (event.target === root) close();
  });
  // Esc fecha SÓ o painel: captura antes do fluxo de telas (que voltaria uma tela).
  window.addEventListener(
    'keydown',
    (event) => {
      if (!visible || event.code !== 'Escape') return;
      event.preventDefault();
      event.stopImmediatePropagation();
      close();
    },
    true,
  );

  return {
    get visible(): boolean {
      return visible;
    },
    open(id: string, onClose: () => void): void {
      characterId = id;
      onCloseCallback = onClose;
      visible = true;
      render();
      root.hidden = false;
      closeButton.focus({ preventScroll: true });
    },
    close,
  };
}

const MASTERY_CSS = `
.mastery-backdrop {
  position: fixed;
  inset: 0;
  z-index: 30;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: var(--ui-halftone) 0 0 / 7px 7px, var(--ui-veil);
  color: var(--ui-text);
}
.mastery-backdrop[hidden] { display: none; }
.mastery-sheet {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: min(860px, 100%);
  max-height: 100%;
  overflow: auto;
  padding: 18px 20px 16px;
  background: var(--ui-panel);
  border: var(--ui-line) solid var(--ui-edge);
  box-shadow: var(--ui-off) var(--ui-green);
  border-radius: var(--ui-wobble);
}
.mastery-title {
  margin: 0;
  font-size: clamp(20px, 3.4vw, 30px);
  font-weight: 700;
  font-style: italic;
  text-transform: uppercase;
  letter-spacing: 0.03em;
}
.mastery-level { font-size: 16px; font-weight: 600; }
.mastery-xp { height: 8px; background: rgba(0, 0, 0, 0.45); }
.mastery-xp-fill { height: 100%; background: var(--ui-green); }
.mastery-points { font-size: 16px; font-weight: 700; color: var(--ui-text-dim); }
.mastery-points.has { color: var(--ui-red); }
.mastery-hint { margin: 0; font-size: 13.5px; color: var(--ui-text-dim); }
.mastery-branches {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 12px;
  margin-top: 4px;
}
.mastery-branch { display: flex; flex-direction: column; align-items: stretch; gap: 4px; }
.mastery-branch-name {
  margin: 0 0 2px;
  padding: 4px 8px;
  font-size: 15px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--ui-ink);
  background: var(--ui-yellow);
}
.mastery-link { text-align: center; font-size: 11px; line-height: 1; color: var(--ui-text-dim); }
.mastery-node {
  display: grid;
  grid-template-columns: auto 1fr;
  column-gap: 8px;
  align-items: center;
  padding: 8px 10px;
  font: inherit;
  text-align: left;
  color: var(--ui-text);
  background: var(--ui-panel-2);
  border: var(--ui-line) solid var(--ui-edge);
  box-shadow: var(--ui-off) var(--ui-edge);
  cursor: pointer;
}
.mastery-node:hover { background: var(--ui-panel-hover); }
.mastery-node:focus-visible { outline: none; box-shadow: inset 0 0 0 3px var(--ui-focus); }
.mastery-node.owned { box-shadow: var(--ui-off) var(--ui-green); }
.mastery-node.is-maxed { box-shadow: var(--ui-off) var(--ui-yellow); cursor: default; }
.mastery-node.is-locked { opacity: 0.5; cursor: default; }
.mastery-node.is-no-points { cursor: default; }
.mastery-node-icon { grid-row: span 3; font-size: 28px; line-height: 1; }
.mastery-node-name { font-size: 15px; font-weight: 700; }
.mastery-node-effect { font-size: 13.5px; }
.mastery-node-rank { font-size: 12.5px; color: var(--ui-text-dim); }
.mastery-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 10px; margin-top: 6px; }
.mastery-btn {
  padding: 8px 18px;
  font: inherit;
  font-size: 15px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--ui-text);
  background: var(--ui-panel-2);
  border: var(--ui-line) solid var(--ui-edge);
  cursor: pointer;
}
.mastery-btn.primary { box-shadow: var(--ui-off) var(--ui-green); }
.mastery-btn:hover:not(:disabled) { background: var(--ui-panel-hover); }
.mastery-btn:disabled { opacity: 0.45; cursor: default; }
.mastery-btn:focus-visible { outline: none; box-shadow: inset 0 0 0 3px var(--ui-focus); }

@media ${MEDIA_COMPACT} {
  .mastery-sheet { padding: 12px; gap: 5px; }
  .mastery-hint { display: none; }
  .mastery-branches { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
  .mastery-node { padding: 5px 6px; grid-template-columns: 1fr; }
  .mastery-node-icon { display: none; }
  .mastery-node-name { font-size: 13px; }
  .mastery-node-effect, .mastery-node-rank { font-size: 11.5px; }
  /* Tela baixa (celular deitado): a árvore rola, mas "Fechar" fica à vista. */
  .mastery-backdrop { padding: 8px; }
  .mastery-actions {
    position: sticky;
    bottom: -12px;
    margin: 0 -12px -12px;
    padding: 6px 12px 10px;
    background: var(--ui-panel);
    border-top: 1px solid var(--ui-edge);
  }
  .mastery-btn { padding: 6px 12px; font-size: 13.5px; }
}
`;
