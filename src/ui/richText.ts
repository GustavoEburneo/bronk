/**
 * Lado DOM da arte dos itens: pinta um elemento com o desenho (`paintArt`,
 * `artIcon`) e monta texto com desenho embutido (`setRichText`, `richSpan`).
 * Tudo entra como nó de texto ou `background-image` — dado nunca vira markup.
 */
import { injectStyleOnce } from './dom';
import type { ArtCategory } from './itemArtSvg';
import { artUrl } from './itemArtSvg';

const STYLE_ID = 'bronk-item-art';
const CSS = `
.bk-art {
  display: inline-block;
  width: 1.25em;
  height: 1.25em;
  flex: none;
  vertical-align: -0.28em;
  background: center / contain no-repeat;
}
/* Desenho pede mais área que emoji para ler: cada contexto ganha o seu corpo. */
.hud-passive-icon.bk-art { width: 1.75em; height: 1.75em; vertical-align: middle; }
.hud-skill-icon.bk-art { width: 1.4em; height: 1.4em; }
.shop-icon.bk-art, .mastery-node-icon.bk-art, .death-card-icon.bk-art { width: 1.8em; height: 1.8em; }
.flyer-icon.bk-art, .relic-card-icon.bk-art, .orelhao-offer-icon.bk-art,
.scratch-prize-icon.bk-art { width: 1.55em; height: 1.55em; }
.pause-passive-head .bk-art, .hud-toast .bk-art { width: 1.6em; height: 1.6em; vertical-align: -0.45em; }
.hud-bananas { flex-direction: row !important; align-items: center; gap: 4px; white-space: nowrap; }
`;

/**
 * Pinta `node` com o desenho do item. Sem desenho, cai no `fallback` textual
 * (o emoji da tabela) — nunca fica vazio.
 */
export function paintArt(
  node: HTMLElement,
  id: string,
  category: ArtCategory,
  fallback: string,
): void {
  const url = artUrl(id, category);
  if (url === null) {
    node.classList.remove('bk-art');
    node.style.backgroundImage = '';
    node.textContent = fallback;
    return;
  }
  injectStyleOnce(STYLE_ID, CSS);
  node.classList.add('bk-art');
  node.textContent = '';
  node.style.backgroundImage = url;
  node.setAttribute('aria-hidden', 'true');
}

/** `<span class="{className} bk-art">` com o desenho do item. */
export function artIcon(
  className: string,
  id: string,
  category: ArtCategory,
  fallback = '',
): HTMLElement {
  const node = document.createElement('span');
  node.className = className;
  paintArt(node, id, category, fallback);
  return node;
}

/** Emojis genéricos que viram desenho quando aparecem no meio de um texto. */
const INLINE_TOKENS: Record<string, string> = {
  '\u{1F34C}': 'banana',
  '\u{1F0CF}': 'figurinha',
  '\u{1F39F}': 'raspadinha',
};
const INLINE_PATTERN = /(\u{1F34C}|\u{1F0CF}|\u{1F39F})\uFE0F?/gu;

/**
 * Texto com desenho embutido: troca 🍌/🃏/🎟️ pelos desenhos da casa e, se
 * `lead` vier, abre a linha com o desenho daquele item. O resto entra como
 * nó de TEXTO (nunca HTML) — a regra de "dado nunca vira markup" continua.
 */
export function setRichText(
  node: HTMLElement,
  text: string,
  lead?: readonly [id: string, category: ArtCategory, fallback?: string],
): void {
  const parts: (Node | string)[] = [];
  if (lead !== undefined) parts.push(artIcon('', lead[0], lead[1], lead[2] ?? ''), ' ');
  let cursor = 0;
  for (const match of text.matchAll(INLINE_PATTERN)) {
    if (match.index > cursor) parts.push(text.slice(cursor, match.index));
    parts.push(artIcon('', INLINE_TOKENS[match[1]!]!, 'solto'));
    cursor = match.index + match[0].length;
  }
  if (cursor < text.length) parts.push(text.slice(cursor));
  node.replaceChildren(...parts);
}

/** `<span>` novo já preenchido por `setRichText`. */
export function richSpan(
  className: string,
  text: string,
  lead?: readonly [id: string, category: ArtCategory, fallback?: string],
): HTMLElement {
  const node = document.createElement('span');
  node.className = className;
  setRichText(node, text, lead);
  return node;
}

/** Categoria de uma melhoria da tabela `upgrades` (arma de run × passiva). */
export function upgradeCategory(def: { weapon?: unknown }): ArtCategory {
  return def.weapon === undefined ? 'passiva' : 'arma';
}
