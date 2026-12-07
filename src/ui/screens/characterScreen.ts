import { gameData } from '../../data/tables';
import { drawCharacterPortrait } from './characterPortraits';
import type { MetaStore } from '../../meta/metaStore';
import { createMasteryPanel } from './masteryPanel';
import {
  el,
  injectScreenThemeOnce,
  injectStyleOnce,
  blurWithin,
  hasModifier,
  swallowEnterRepeat,
  INPUT_GUARD_MS,
  MEDIA_COMPACT,
} from './screenTheme';

/**
 * Separador da `tagline` dos personagens ("habilidade — o que muda"): a ficha
 * divide na primeira ocorrência (habilidade em negrito, descrição embaixo);
 * tagline sem separador vira linha única.
 */
const TAGLINE_SEPARATOR = ' — ';

export interface CharacterScreenCallbacks {
  /** Personagem CONFIRMADO na ficha (botão, ou Enter com seleção ativa). */
  onConfirm(characterId: string): void;
  /** Botão "Voltar" clicado (o Esc é tratado pelo screenFlow). */
  onBack(): void;
}

export interface CharacterScreen {
  /** `preselect` re-destaca o personagem da visita anterior (voltar do mapa). */
  show(preselect?: string): void;
  hide(): void;
}

/**
 * Seleção de personagem em DOIS tempos (pedido de 2026-11-23): o card é só o
 * RETRATO (arte provisória de characterPortraits — o texto saiu do card);
 * o CLIQUE no retrato SELECIONA e abre a ficha na lateral, com nome,
 * habilidade e descrição; e só o CONFIRMAR da ficha segue para o mapa.
 * Interação só por clique (atalhos numéricos saíram em 2026-11-23).
 *
 * Conteúdo segue vindo de `data.characters` (fronteira do TECH: conteúdo como
 * dado); personagem novo na tabela ganha card, retrato placeholder e ficha de
 * graça. A tela abre SEM seleção: a ficha vazia pede a escolha.
 *
 * BLOQUEIO (2026-12-03): personagem trancado por conquista (`data/unlocks.ts`,
 * consultado no cofre a cada `show`) aparece com cadeado; o clique ainda abre
 * a ficha — o jogador lê o que ele faz e QUAL conquista o libera — mas o
 * CONFIRMAR fica desabilitado.
 */
export function createCharacterScreen(
  parent: HTMLElement,
  meta: MetaStore,
  callbacks: CharacterScreenCallbacks,
): CharacterScreen {
  injectScreenThemeOnce();
  injectStyleOnce('character-screen-style', CHARACTER_CSS);

  const characters = gameData.characters;

  const root = document.createElement('section');
  root.className = 'screen character-screen';
  root.setAttribute('aria-label', 'Seleção de personagem');
  root.hidden = true;

  const backButton = document.createElement('button');
  backButton.type = 'button';
  backButton.className = 'screen-back';
  backButton.textContent = '← Voltar (Esc)';
  backButton.addEventListener('click', () => callbacks.onBack());

  const title = el('h1', 'screen-title', 'Quem vai pra rua?');
  const hint = el(
    'p',
    'screen-hint',
    'Clique num retrato para ver a ficha, e confirme nela para seguir.',
  );

  // --- Ficha lateral: aparece preenchida quando um personagem é selecionado.
  const panel = el('aside', 'char-panel', null);
  panel.setAttribute('aria-label', 'Ficha do personagem');
  // Leitores de tela anunciam a ficha ao trocar a seleção (conteúdo muda junto).
  panel.setAttribute('aria-live', 'polite');

  const panelEmpty = el('p', 'char-panel-empty', 'Escolha um personagem para ver a ficha.');

  const panelBody = el('div', 'char-panel-body', null);
  panelBody.hidden = true;
  const panelPortrait = document.createElement('canvas');
  panelPortrait.className = 'char-panel-portrait';
  panelPortrait.setAttribute('aria-hidden', 'true'); // o nome ao lado já diz quem é
  const panelName = el('h2', 'char-panel-name', '');
  const panelAbility = el('p', 'char-panel-ability', '');
  const panelDesc = el('p', 'char-panel-desc', '');

  // Como liberar (só aparece na ficha de personagem trancado).
  const panelLock = el('p', 'char-panel-lock', '');
  panelLock.hidden = true;

  const confirmButton = document.createElement('button');
  confirmButton.type = 'button';
  confirmButton.id = 'character-confirm-btn';
  confirmButton.className = 'screen-primary char-confirm';
  const confirmLabel = el('span', 'primary-label', 'CONFIRMAR');
  const confirmSub = el('span', 'primary-sub', 'clique para escolher o mapa');
  confirmButton.append(confirmLabel, confirmSub);

  // Árvore de habilidades (2026-12-03): nível de maestria e pontos livres na
  // própria ficha; o clique abre o painel da árvore.
  const masteryButton = document.createElement('button');
  masteryButton.type = 'button';
  masteryButton.id = 'character-mastery-btn';
  masteryButton.className = 'char-mastery';
  const masteryLabel = el('span', 'char-mastery-label', '');
  const masterySub = el('span', 'char-mastery-sub', '');
  masteryButton.append(masteryLabel, masterySub);
  const masteryPanel = createMasteryPanel(parent, meta);

  function refreshMastery(): void {
    const def = selectedIndex === null ? undefined : characters[selectedIndex];
    if (def === undefined || meta.masteryTree(def.id) === null) {
      masteryButton.hidden = true;
      return;
    }
    const status = meta.masteryStatus(def.id);
    masteryButton.hidden = false;
    masteryButton.classList.toggle('has-points', status.pointsFree > 0);
    masteryLabel.textContent = `🌳 Árvore de habilidades · nível ${status.level}`;
    masterySub.textContent =
      status.pointsFree > 0
        ? `⭐ ${status.pointsFree} ponto${status.pointsFree === 1 ? '' : 's'} para gastar!`
        : `${status.xpIntoLevel}/${status.xpToNext} XP para o próximo ponto`;
  }
  masteryButton.addEventListener('click', () => {
    const def = selectedIndex === null ? undefined : characters[selectedIndex];
    if (def === undefined) return;
    masteryPanel.open(def.id, () => {
      refreshMastery();
      masteryButton.focus({ preventScroll: true });
    });
  });

  panelBody.append(
    panelPortrait,
    panelName,
    panelAbility,
    panelDesc,
    panelLock,
    masteryButton,
    confirmButton,
  );
  panel.append(panelEmpty, panelBody);

  // --- Cards: só o retrato e o atalho; o texto mora na ficha.
  const cardsRow = el('div', 'screen-cards char-cards', null);
  const cards: HTMLButtonElement[] = [];
  const stamps: HTMLElement[] = [];
  const lockStamps: HTMLElement[] = [];

  let visible = false;
  /** null = nada selecionado ainda (a tela abre pedindo a escolha). */
  let selectedIndex: number | null = null;
  let acceptInputAt = 0;

  characters.forEach((def, index) => {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = `screen-card char-card card-paper-${index % 3}`;
    card.setAttribute('aria-pressed', 'false');
    // O card virou imagem: o nome entra pelo rótulo acessível.
    card.setAttribute('aria-label', `${def.name} — ver ficha`);

    const stamp = el('span', 'card-chosen', 'É ESSE!');
    stamp.hidden = true;

    const portrait = document.createElement('canvas');
    portrait.className = 'char-portrait';
    portrait.setAttribute('aria-hidden', 'true');
    drawCharacterPortrait(portrait, def.id);

    const lockStamp = el('span', 'card-stamp', '🔒 Bloqueado');
    lockStamp.hidden = true;
    lockStamps.push(lockStamp);

    card.append(portrait, el('span', 'card-key', 'clique para ver a ficha'), stamp, lockStamp);

    card.addEventListener('click', () => {
      if (performance.now() < acceptInputAt) return;
      select(index);
      // Foco segue para o CONFIRMAR: o próximo Enter/clique fecha a escolha.
      confirmButton.focus({ preventScroll: true });
    });

    cards.push(card);
    stamps.push(stamp);
    cardsRow.append(card);
  });

  const layout = el('div', 'char-layout', null);
  layout.append(cardsRow, panel);

  root.append(backButton, title, hint, layout);
  parent.append(root);

  /** Marca o card e preenche a ficha. NÃO mexe no foco (os handlers decidem). */
  function select(index: number): void {
    selectedIndex = index;
    const def = characters[index]!;
    const lock = meta.characterLock(def.id);
    cards.forEach((card, i) => {
      card.classList.toggle('selected', i === index);
      card.setAttribute('aria-pressed', i === index ? 'true' : 'false');
      // "TITULAR!" só em quem pode entrar em campo.
      stamps[i]!.hidden = i !== index || lock !== null;
    });
    // Trancado: a ficha diz qual conquista libera e o CONFIRMAR não segue.
    panelLock.hidden = lock === null;
    panelLock.textContent =
      lock === null ? '' : `🔒 Libere com a conquista ${lock.icon} "${lock.name}": ${lock.description}`;
    confirmButton.disabled = lock !== null;
    confirmLabel.textContent = lock === null ? 'CONFIRMAR' : 'BLOQUEADO';
    confirmSub.textContent =
      lock === null ? 'clique para escolher o mapa' : 'cumpra a conquista para liberar';

    drawCharacterPortrait(panelPortrait, def.id);
    panelName.textContent = def.name;
    // Sempre textContent (via el/atribuição): texto nunca entra como HTML.
    const separatorAt = def.tagline.indexOf(TAGLINE_SEPARATOR);
    if (separatorAt >= 0) {
      panelAbility.textContent = def.tagline.slice(0, separatorAt);
      panelDesc.textContent = def.tagline.slice(separatorAt + TAGLINE_SEPARATOR.length);
    } else {
      panelAbility.textContent = def.tagline;
      panelDesc.textContent = '';
    }
    panelEmpty.hidden = true;
    panelBody.hidden = false;
    refreshMastery();
  }

  function confirmSelected(): void {
    if (performance.now() < acceptInputAt) return;
    if (selectedIndex === null) return; // nada escolhido: a ficha vazia já orienta
    const def = characters[selectedIndex];
    if (def === undefined) return;
    if (meta.characterLock(def.id) !== null) return; // trancado: a ficha já explica
    callbacks.onConfirm(def.id);
  }

  confirmButton.addEventListener('click', confirmSelected);

  // Sem atalhos (interação só por clique — 2026-11-23); o listener fica só
  // para engolir o Enter REPETIDO no botão focado (cadeia de telas).
  const onKeyDown = (event: KeyboardEvent): void => {
    if (!visible || hasModifier(event)) return;
    swallowEnterRepeat(event);
  };
  window.addEventListener('keydown', onKeyDown);

  return {
    show(preselect?: string): void {
      visible = true;
      acceptInputAt = performance.now() + INPUT_GUARD_MS;
      if (preselect !== undefined) {
        const index = characters.findIndex((def) => def.id === preselect);
        if (index >= 0) selectedIndex = index;
      }
      // O cofre pode ter mudado desde a última visita (conquista nova na run).
      characters.forEach((def, i) => {
        const locked = meta.characterLock(def.id) !== null;
        cards[i]!.classList.toggle('locked', locked);
        lockStamps[i]!.hidden = !locked;
        cards[i]!.setAttribute('aria-label', `${def.name}${locked ? ' (bloqueado)' : ''} — ver ficha`);
      });
      // Re-seleciona a escolha anterior (volta do mapa) — a ficha reabre
      // preenchida; primeira visita abre sem seleção, com a ficha vazia.
      if (selectedIndex !== null) select(selectedIndex);
      root.hidden = false;
      cards[selectedIndex ?? 0]?.focus({ preventScroll: true });
    },
    hide(): void {
      visible = false;
      masteryPanel.close();
      root.hidden = true;
      blurWithin(root);
    },
  };
}

const CHARACTER_CSS = `
/* Personagem trancado: retrato apagado + como liberar na ficha. */
#screens .char-card.locked .char-portrait { filter: grayscale(1) brightness(0.55); }
#screens .char-card.locked { cursor: pointer; }
.char-mastery {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  width: 100%;
  padding: 7px 10px;
  font: inherit;
  text-align: left;
  color: var(--ui-text);
  background: var(--ui-panel-2);
  border: var(--ui-line) solid var(--ui-edge);
  box-shadow: var(--ui-off) var(--ui-green);
  cursor: pointer;
}
.char-mastery[hidden] { display: none; }
.char-mastery:hover { background: var(--ui-panel-hover); }
.char-mastery:focus-visible { outline: none; box-shadow: inset 0 0 0 3px var(--ui-focus); }
.char-mastery.has-points { box-shadow: var(--ui-off) var(--ui-yellow); }
.char-mastery-label { font-size: 15px; font-weight: 700; }
.char-mastery-sub { font-size: 12.5px; color: var(--ui-text-dim); }
.char-mastery.has-points .char-mastery-sub { color: var(--ui-red); font-weight: 700; }
.char-panel-lock {
  margin: 0;
  padding: 8px 10px;
  background: var(--ui-led-bg);
  color: var(--ui-led);
  border: var(--ui-line) solid var(--ui-edge);
  font-size: 15px;
  line-height: 1.25;
}
.char-confirm:disabled { opacity: 0.55; cursor: not-allowed; }
/* Retratos à esquerda, ficha à direita; em janela estreita a ficha desce. */
.char-layout {
  display: flex;
  align-items: flex-start;
  justify-content: center;
  flex-wrap: wrap;
  gap: calc(var(--ui-gap) * 1.75);
}
.char-cards { max-width: 620px; }

/* Card compacto: só o retrato e o atalho — o texto mora na ficha. */
#screens .char-card {
  width: clamp(120px, 15vw, 168px);
  min-height: 0;
  padding: 16px 12px 10px;
}
.char-portrait {
  display: block;
  width: 100%;
  aspect-ratio: 1;
  image-rendering: pixelated;
  border: 2px solid var(--ui-edge);
  background: var(--ui-led-bg); /* canvas vazio (fallback sem 2d) fica "visor apagado" */
}

/* Ficha técnica do jogador: painel de placar (receita do tema — chanfro +
   barra de acento + fita BR no ::before). Peça ESTÁTICA: pode drop-shadow. */
.char-panel {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  width: clamp(240px, 30vw, 310px);
  min-height: 330px;
  padding: 24px 18px 20px; /* topo maior: a fita BR ocupa 6px */
  background: var(--ui-panel);
  color: var(--ui-text);
  text-align: center;
  border: var(--ui-line) solid var(--ui-edge);
  box-shadow: var(--ui-off) var(--ui-yellow);
  border-radius: var(--ui-wobble);
  filter: drop-shadow(0 4px 0 rgba(0, 0, 0, 0.4));
}
.char-panel::before { /* fita BR no topo (ex-grampo) */
  content: '';
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 6px;
  background: var(--ui-stripe);
  pointer-events: none;
}
.char-panel-empty { margin: auto 0; font-size: 15px; color: var(--ui-text-dim); max-width: 220px; }
.char-panel-empty[hidden] { display: none; }
.char-panel-body {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  flex: 1;
  align-self: stretch;
}
.char-panel-body[hidden] { display: none; }
/* Retrato emoldurado, reto: a fita BR do painel já faz a faixa em cima. */
.char-panel-portrait {
  width: 128px;
  height: 128px;
  image-rendering: pixelated;
  border: 2px solid var(--ui-edge);
  background: var(--ui-led-bg);
}
.char-panel-name {
  margin: 0;
  font-size: 26px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  line-height: 1.1;
}
.char-panel-ability { margin: 0; font-size: 15px; font-weight: 700; }
.char-panel-desc {
  margin: 0;
  padding-top: 8px;
  border-top: 1px solid var(--ui-edge);
  align-self: stretch;
  font-size: 14px;
  line-height: 1.3;
  color: var(--ui-text-dim);
}
.char-confirm { margin-top: auto; }

@media ${MEDIA_COMPACT} {
  .char-layout { gap: var(--ui-gap); }
  #screens .char-card { width: clamp(96px, 26vw, 130px); padding: 10px 8px 6px; }
  .char-panel { width: min(420px, 92vw); min-height: 0; }
  .char-panel-portrait { width: 84px; height: 84px; }
  .char-panel-name { font-size: 20px; }
}
`;
