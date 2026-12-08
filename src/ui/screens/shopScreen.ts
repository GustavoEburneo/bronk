import { gameData } from '../../data/tables';
import { TALENT_PRICE_STEP, type TalentDef } from '../../data/talents';
import type { MetaStore } from '../../meta/metaStore';
import {
  el,
  injectScreenThemeOnce,
  injectStyleOnce,
  blurWithin,
  hasModifier,
  swallowEnterRepeat,
  INPUT_GUARD_MS,
  MEDIA_COMPACT,
  type Screen,
} from './screenTheme';
import { artIcon, richSpan, setRichText } from '../itemArt';

/**
 * Loja de Talentos (meta-progressão, GDD 2026-11-19): cartazes de talento no
 * mural, comprados com bananas ganhas por abate — referência: PowerUps do
 * Vampire Survivors. A tela consome `data.talents` (exibíveis como dado) e
 * compra VIA MetaStore — nunca toca o storage nem a simulação.
 *
 * Cada cartaz (2026-12-07) tem três blocos fixos: o que é (ícone, nome,
 * efeito), ONDE ESTÁ (nível atual/máximo em número grande + barra de
 * segmentos) e QUANTO CUSTA (plaquinha de preço). O preço sobe com os pontos
 * já distribuídos em qualquer talento, então cada compra re-renderiza todos.
 *
 * Interação: clique compra 1 nível; Esc/Voltar saem (screenFlow). Sem saldo
 * ou no teto, o clique dá o feedback de negado (balanço + aviso aria-live).
 */
export function createShopScreen(
  parent: HTMLElement,
  meta: MetaStore,
  onBack: () => void,
): Screen {
  injectScreenThemeOnce();
  injectStyleOnce('shop-screen-style', SHOP_CSS);

  const talents = gameData.talents;
  const maxPoints = talents.reduce((sum, def) => sum + def.maxRank, 0);

  const root = document.createElement('section');
  root.className = 'screen shop-screen';
  root.setAttribute('aria-label', 'Talentos');
  root.hidden = true;

  const backButton = document.createElement('button');
  backButton.type = 'button';
  backButton.className = 'screen-back';
  backButton.textContent = '← Voltar (Esc)';
  backButton.addEventListener('click', () => onBack());

  const title = el('h1', 'screen-title', 'Talentos');
  const hint = el(
    'p',
    'screen-hint',
    `Bônus permanentes, pagos em banana. Cada ponto distribuído deixa os próximos ${Math.round(
      TALENT_PRICE_STEP * 100,
    )}% mais caros.`,
  );

  // Resumo: carteira e pontos distribuídos, sempre visíveis acima dos cartazes.
  const summary = el('div', 'shop-summary', null);
  const wallet = el('p', 'shop-wallet', '');
  const points = el('p', 'shop-wallet shop-points', '');
  summary.append(wallet, points);

  // Aviso (comprou / sem saldo / no teto): leitores anunciam via aria-live.
  const status = el('p', 'screen-status', '');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');

  const cardsRow = el('div', 'screen-cards shop-cards', null);
  const cards: HTMLButtonElement[] = [];

  let visible = false;
  let acceptInputAt = 0;

  talents.forEach((_def, index) => {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = `screen-card shop-card card-paper-${index % 3}`;
    card.addEventListener('click', () => {
      if (performance.now() < acceptInputAt) return;
      buy(index);
    });
    cards.push(card);
    cardsRow.append(card);
  });

  root.append(backButton, title, hint, summary, status, cardsRow);
  parent.append(root);

  function renderSummary(): void {
    setRichText(wallet, `🍌 ${meta.bananas} no bolso`);
    points.textContent = `pontos ${meta.talentPoints}/${maxPoints}`;
  }

  /** Re-renderiza o cartaz `index` a partir do estado atual do cofre. */
  function renderCard(index: number): void {
    const def = talents[index]!;
    const card = cards[index]!;
    const rank = meta.rankOf(def.id);
    const cost = meta.nextCost(def.id);
    const maxed = cost === null;

    card.textContent = '';
    card.classList.toggle('maxed', maxed);
    // "ESGOTADO" não é "EM BREVE": o cartaz segue legível, só não compra mais.
    card.setAttribute('aria-disabled', maxed ? 'true' : 'false');
    card.setAttribute(
      'aria-label',
      `${def.name}: ${def.effectLine}. Nível ${rank} de ${def.maxRank}. ` +
        (maxed ? 'Esgotado.' : `Próximo nível: ${cost} bananas.`),
    );

    card.append(
      artIcon('shop-icon', def.id, 'talento', def.icon),
      el('span', 'card-name', def.name),
      el('span', 'card-line', def.effectLine),
      levelBlock(def, rank),
      priceBlock(cost),
    );
    if (maxed) card.append(el('span', 'card-stamp', 'ESGOTADO'));
  }

  function renderAll(): void {
    renderSummary();
    for (let i = 0; i < talents.length; i++) renderCard(i);
  }

  /** Feedback de negado — mesmo balanço dos cards "PRÓXIMA RODADA" do mapa. */
  function deny(card: HTMLElement, message: string): void {
    status.textContent = message;
    card.classList.remove('denied');
    void card.offsetWidth;
    card.classList.add('denied');
  }

  function buy(index: number): void {
    const def = talents[index]!;
    const card = cards[index]!;
    const cost = meta.nextCost(def.id);
    if (cost === null) {
      deny(card, `"${def.name}" esgotou — você já levou tudo.`);
      return;
    }
    if (!meta.buy(def.id)) {
      deny(card, `Faltam ${cost - meta.bananas} bananas para "${def.name}". Vai lá abater uns cones.`);
      return;
    }
    // O ponto novo encarece todos os outros: a banca inteira muda de preço.
    renderAll();
    status.textContent = `Comprou "${def.name}" nível ${meta.rankOf(def.id)}/${def.maxRank}! Vale em toda run.`;
  }

  /** Plaquinha de preço do próximo nível (ou o aviso de teto). */
  function priceBlock(cost: number | null): HTMLElement {
    const block = el('span', 'shop-price', null);
    if (cost === null) {
      block.classList.add('is-maxed');
      block.append(el('span', 'shop-price-tag', 'nível máximo'));
      return block;
    }
    const missing = cost - meta.bananas;
    const tag = richSpan('shop-price-tag', `${cost} 🍌`);
    if (missing > 0) {
      // Sem saldo: a plaquinha apaga e diz quanto falta, na mesma linha.
      block.classList.add('is-short');
      tag.append(el('span', 'shop-price-note', `faltam ${missing}`));
    }
    block.append(tag);
    return block;
  }

  // Sem atalhos (interação só por clique — 2026-11-23); o listener fica só
  // para engolir o Enter REPETIDO no cartaz focado (compra em cadeia).
  const onKeyDown = (event: KeyboardEvent): void => {
    if (!visible || hasModifier(event)) return;
    swallowEnterRepeat(event);
  };
  window.addEventListener('keydown', onKeyDown);

  return {
    show(): void {
      visible = true;
      acceptInputAt = performance.now() + INPUT_GUARD_MS;
      status.textContent = '';
      renderAll(); // o cofre pode ter crescido desde a última visita
      root.hidden = false;
      backButton.focus({ preventScroll: true });
    },
    hide(): void {
      visible = false;
      root.hidden = true;
      blurWithin(root);
    },
  };
}

/**
 * Bloco "onde está": o nível atual em número grande, o máximo ao lado e uma
 * barra com um segmento por nível (a forma repete o número, não o substitui).
 */
function levelBlock(def: TalentDef, rank: number): HTMLElement {
  const block = el('span', 'shop-level', null);
  const numbers = el('span', 'shop-level-numbers', null);
  numbers.append(
    el('span', 'shop-level-label', 'nível'),
    el('span', 'shop-level-now', String(rank)),
    el('span', 'shop-level-max', `/${def.maxRank}`),
  );
  const bar = el('span', 'shop-bar', null);
  bar.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < def.maxRank; i++) {
    bar.append(el('span', i < rank ? 'shop-seg is-full' : 'shop-seg', null));
  }
  block.append(numbers, bar);
  return block;
}

const SHOP_CSS = `
/* Resumo = visores LED do caixa: os números são o dado que muda, então
   tabular-nums segura a largura entre visitas. */
.shop-summary { display: flex; flex-wrap: wrap; justify-content: center; gap: 10px; }
.shop-wallet {
  margin: 0;
  padding: 6px 18px;
  background: var(--ui-led-bg);
  color: var(--ui-led);
  border: var(--ui-line) solid var(--ui-edge);
  font-size: 21px;
  font-weight: 700;
  letter-spacing: 0.08em;
  font-variant-numeric: tabular-nums;
}
.shop-points { background: var(--ui-panel); color: var(--ui-text); text-transform: uppercase; }

/* Grade FIXA de 4 colunas (2026-12-07): cartazes maiores e mais legíveis;
   o que não couber rola com a tela. */
.shop-screen .screen-hint { font-size: 20px; }
.shop-screen .screen-status { font-size: 18px; }
.shop-cards {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  width: 100%;
  max-width: 1280px;
}
#screens .shop-card {
  width: auto;
  min-height: 280px;
  padding: 20px 16px 14px;
  gap: 8px;
}
.shop-icon { font-size: 44px; line-height: 1.1; }
.shop-card .card-name { font-size: 25px; }
.shop-card .card-line { font-size: 19px; }

/* Nível: o número atual é o maior texto do cartaz; o máximo vem colado. */
.shop-level {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 8px;
  align-self: stretch;
  margin-top: auto;
}
.shop-level-numbers {
  display: flex;
  align-items: baseline;
  justify-content: center;
  gap: 2px;
  font-variant-numeric: tabular-nums;
  line-height: 1;
}
.shop-level-label {
  margin-right: 8px;
  font-size: 16px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.1em;
  color: var(--ui-text-dim);
}
.shop-level-now { font-size: 48px; font-weight: 800; color: var(--ui-red); }
.shop-level-max { font-size: 30px; font-weight: 700; color: var(--ui-text); }
.shop-bar { display: flex; gap: 5px; }
.shop-seg {
  flex: 1;
  height: 24px;
  background: var(--ui-panel-2);
  border: 3px solid var(--ui-edge);
}
.shop-seg.is-full { background: var(--ui-green); }

/* Preço: plaquinha preta com giz amarelo; sem saldo, a plaquinha apaga. */
.shop-price { display: flex; align-self: stretch; }
.shop-price-tag {
  flex: 1;
  padding: 7px 10px;
  background: var(--ui-led-bg);
  color: var(--ui-led);
  border: 2px solid var(--ui-edge);
  font-size: 24px;
  font-weight: 800;
  letter-spacing: 0.04em;
  font-variant-numeric: tabular-nums;
}
.shop-price-note { margin-left: 8px; font-size: 15px; letter-spacing: 0; }
.shop-price.is-short .shop-price-tag {
  background: var(--ui-panel-2);
  color: var(--ui-text-dim);
  border-style: dashed;
}
.shop-price.is-short .shop-price-note { color: var(--ui-red); }
.shop-price.is-maxed .shop-price-tag {
  background: transparent;
  color: inherit;
  font-size: 17px;
  text-transform: uppercase;
  letter-spacing: 0.1em;
}

/* Esgotado: continua legível (não é "PRÓXIMA RODADA"), mas sem cara de botão. */
#screens .shop-card.maxed {
  cursor: not-allowed;
  background: var(--ui-locked);
  color: var(--ui-locked-text);
  box-shadow: var(--ui-off) var(--ui-edge);
}
#screens .shop-card.maxed .shop-level-now,
#screens .shop-card.maxed .shop-level-max { color: var(--ui-text); }

@media ${MEDIA_COMPACT} {
  /* Tela estreita/baixa: 4 colunas esmagariam o texto — cai para 2. */
  .shop-cards { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  #screens .shop-card { min-height: 230px; padding: 16px 10px 10px; }
  .shop-screen .screen-hint { font-size: 16px; }
  .shop-screen .screen-status { font-size: 15px; }
  .shop-wallet { font-size: 16px; }
  .shop-icon { font-size: 34px; }
  .shop-card .card-name { font-size: 19px; }
  .shop-card .card-line { font-size: 16px; }
  .shop-level-label { font-size: 13px; }
  .shop-level-now { font-size: 36px; }
  .shop-level-max { font-size: 24px; }
  .shop-seg { height: 18px; }
  .shop-price-tag { font-size: 19px; }
}
`;
