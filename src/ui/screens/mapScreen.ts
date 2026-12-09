import { formatRunTime } from '../format';
import { gameData } from '../../data/tables';
import type { MetaStore } from '../../meta/metaStore';
import {
  blurWithin,
  createScreenShell,
  createStatusLine,
  denyCard,
  el,
  injectScreenThemeOnce,
  injectStyleOnce,
  INPUT_GUARD_MS,
  guardEnterRepeat,
  type Screen,
} from './screenTheme';

export interface MapScreenCallbacks {
  /** Mapa confirmado (clique no card liberado, ou tecla dele/Enter). */
  onConfirm(mapId: string): void;
  /** Botão "Voltar" clicado (o Esc é tratado pelo screenFlow). */
  onBack(): void;
}

/** Peças de um card de mapa JOGÁVEL cujo conteúdo muda com o cofre e a seleção. */
interface PlayableCardParts {
  /** Carimbo "É AQUI!" do mapa selecionado. */
  chosenStamp: HTMLElement;
  /** Placa "🔒 Bloqueado". */
  lockStamp: HTMLElement;
  /** Linha de ação: como jogar, ou o que falta para abrir. */
  keyLine: HTMLElement;
  /** Placar pessoal do mapa. */
  bestLine: HTMLElement;
}

/** Um card da tela; `playable` é null nos slots "EM BREVE". */
interface MapCard {
  card: HTMLButtonElement;
  playable: PlayableCardParts | null;
}

/**
 * Seleção de mapa: cards gerados de `data.maps`, na ordem da tabela
 * (fronteira do TECH: conteúdo como dado). `playable` decide o desenho:
 * card selecionável (nome + tagline) ou slot bloqueado com a placa LED
 * "PRÓXIMA RODADA". Com 2+ mapas jogáveis (Feira desde 2026-11-19), a tela segue
 * o modelo da seleção de personagem: clique confirma direto (sem atalhos de
 * teclado desde 2026-11-23; Enter no card focado também confirma). A última escolha fica
 * destacada na próxima visita. Clicar num bloqueado dá feedback curto de
 * negado (balanço + aviso) e não navega (GDD).
 *
 * BLOQUEIO (2026-12-03): mapa jogável ainda trancado (`data/unlocks.ts` —
 * abre ao VENCER o mapa anterior; consultado no cofre a cada `show`) aparece
 * com a placa "BLOQUEADO" e a linha dizendo qual mapa vencer; o clique dá o
 * mesmo negado dos slots fechados, com o porquê.
 */
export function createMapScreen(
  parent: HTMLElement,
  meta: MetaStore,
  callbacks: MapScreenCallbacks,
): Screen {
  injectScreenThemeOnce();
  // A placa do canto ("BLOQUEADO"/"PRÓXIMA RODADA") não pode cobrir o nome.
  injectStyleOnce(
    'map-screen-style',
    '.map-screen .screen-card.locked .card-name { margin-top: 30px; }' +
      '.map-screen .card-best { display: block; margin-top: 8px; padding: 4px 8px; font-size: 13.5px;' +
      ' font-weight: 700; font-variant-numeric: tabular-nums; background: rgba(0, 0, 0, 0.28);' +
      ' box-shadow: var(--ui-off) var(--ui-yellow); }' +
      '.map-screen .card-best[hidden] { display: none; }',
  );

  const maps = gameData.maps;
  const firstPlayableIndex = maps.findIndex((def) => def.playable);
  if (firstPlayableIndex < 0) {
    // A validação de boot exige ao menos 1 mapa jogável; chegar aqui é bug.
    throw new Error('seleção de mapa sem mapa jogável — gameData.maps inválido');
  }

  const { root, backButton, title } = createScreenShell({
    className: 'map-screen',
    ariaLabel: 'Seleção de mapa',
    title: 'Onde vai ser?',
    onBack: () => callbacks.onBack(),
  });
  const hint = el('p', 'screen-hint', 'Clique num mapa liberado para jogar. Esc volta.');

  // Aviso de "negado": leitores de tela anunciam a mudança (aria-live).
  const status = createStatusLine();

  const cardsRow = el('div', 'screen-cards', null);

  let visible = false;
  /** Última seleção persiste entre visitas (o objeto da tela vive no app). */
  let selectedIndex = firstPlayableIndex;
  let acceptInputAt = 0;

  /** Feedback de negado: motivo na linha de status + balanço do card. */
  function deny(card: HTMLElement, message: string): void {
    denyCard(card, status, message);
  }

  // Um card por mapa, na ordem da tabela; `playable` decide o desenho.
  const mapCards: MapCard[] = [];

  /** "🏅 4:32 · 812 abates · nível 18 · combo ×45 · 🏆 2" — ou '' sem run no mapa. */
  function bestText(mapId: string): string {
    const best = meta.mapBest(mapId);
    if (best === null) return '';
    const parts = [`🏅 ${formatRunTime(best.timeSec)}`, `${best.kills} abates`, `nível ${best.level}`];
    if (best.combo > 0) parts.push(`combo ×${best.combo}`);
    if (best.wins > 0) parts.push(`🏆 ${best.wins}`);
    return parts.join(' · ');
  }

  /** Por que o mapa `index` não abre, ou null se dá para jogar nele. */
  function lockReason(index: number): string | null {
    const required = meta.mapLock(maps[index]!.id);
    return required === null ? null : `vença "${required.name}" para abrir`;
  }

  maps.forEach((def, index) => {
    const card = document.createElement('button');
    card.type = 'button';

    // Sempre textContent (via el): texto nunca entra como HTML.
    if (def.playable) {
      card.className = `screen-card card-paper-${index % 3}`;
      card.setAttribute('aria-pressed', 'false');
      const stamp = el('span', 'card-chosen', 'É AQUI!');
      stamp.hidden = true;
      card.append(el('span', 'card-name', def.name));
      if (def.tagline !== undefined) card.append(el('span', 'card-line', def.tagline));
      // Placar pessoal do mapa (2026-12-03): preenchido a cada `show`.
      const bestLine = el('span', 'card-best', '');
      bestLine.hidden = true;
      card.append(bestLine);
      const keyLine = el('span', 'card-key', 'clique para jogar aqui');
      const lockStamp = el('span', 'card-stamp', '🔒 Bloqueado');
      lockStamp.hidden = true;
      card.append(keyLine, stamp, lockStamp);
      card.addEventListener('click', () => {
        if (performance.now() < acceptInputAt) return;
        const reason = lockReason(index);
        if (reason !== null) {
          deny(card, `"${def.name}" está bloqueado — ${reason}.`);
          return;
        }
        select(index);
        callbacks.onConfirm(def.id);
      });
      mapCards.push({ card, playable: { chosenStamp: stamp, lockStamp, keyLine, bestLine } });
    } else {
      // Slot bloqueado: só o nome + placa LED "PRÓXIMA RODADA"; não navega.
      card.className = 'screen-card locked';
      // aria-disabled (e não disabled): continua focável e o clique explica o porquê.
      card.setAttribute('aria-disabled', 'true');
      card.append(
        el('span', 'card-stamp', 'EM BREVE'),
        el('span', 'card-name', def.name),
        el('span', 'card-key', 'ainda fechado'),
      );
      card.addEventListener('click', () =>
        deny(card, `"${def.name}" ainda não abriu — escolha um dos mapas liberados.`),
      );
      mapCards.push({ card, playable: null });
    }

    cardsRow.append(card);
  });

  root.append(backButton, title, hint, cardsRow, status);
  parent.append(root);

  function select(index: number): void {
    selectedIndex = index;
    mapCards.forEach(({ card, playable }, i) => {
      if (playable === null) return;
      card.classList.toggle('selected', i === index);
      card.setAttribute('aria-pressed', i === index ? 'true' : 'false');
      playable.chosenStamp.hidden = i !== index;
    });
  }

  // Sem atalhos (interação só por clique — 2026-11-23); o listener fica só
  // para engolir o Enter REPETIDO no card focado (cadeia de telas).
  guardEnterRepeat(() => visible);

  return {
    show(): void {
      visible = true;
      acceptInputAt = performance.now() + INPUT_GUARD_MS;
      status.textContent = '';
      // O cofre pode ter mudado desde a última visita (vitória na run).
      mapCards.forEach(({ card, playable }, i) => {
        if (playable === null) return;
        const reason = lockReason(i);
        card.classList.toggle('locked', reason !== null);
        if (reason === null) card.removeAttribute('aria-disabled');
        else card.setAttribute('aria-disabled', 'true');
        playable.lockStamp.hidden = reason === null;
        playable.keyLine.textContent = reason ?? 'clique para jogar aqui';
        const text = bestText(maps[i]!.id);
        playable.bestLine.textContent = text === '' ? 'sem recorde ainda — estreie o mapa' : text;
        playable.bestLine.hidden = reason !== null;
      });
      // A seleção lembrada nunca fica num mapa trancado.
      if (lockReason(selectedIndex) !== null) {
        selectedIndex = maps.findIndex((def, i) => def.playable && lockReason(i) === null);
      }
      select(selectedIndex);
      root.hidden = false;
      mapCards[selectedIndex]?.card.focus({ preventScroll: true });
    },
    hide(): void {
      visible = false;
      root.hidden = true;
      blurWithin(root);
    },
  };
}
