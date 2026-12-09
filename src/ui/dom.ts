/**
 * Helpers de DOM compartilhados por TODA a interface (telas, overlays, HUD,
 * arte dos itens). Módulo folha: não importa de nenhum outro módulo de UI, por
 * isso qualquer um pode usá-lo sem risco de dependência circular.
 */

/** Cria elemento com classe e texto. Sempre textContent: nada entra como HTML. */
export function el(tag: string, className: string, text: string | null): HTMLElement {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== null) node.textContent = text;
  return node;
}

/** Injeta um bloco de CSS uma única vez, identificado por `id`. */
export function injectStyleOnce(id: string, css: string): void {
  if (document.getElementById(id) !== null) return;
  const style = document.createElement('style');
  style.id = id;
  style.textContent = css;
  document.head.append(style);
}

/**
 * Tira o foco de dentro de `root`: botão focado numa tela escondida seguiria
 * recebendo Enter/Espaço (e o jogo usa essas teclas).
 */
export function blurWithin(root: HTMLElement): void {
  const active = document.activeElement;
  if (active instanceof HTMLElement && root.contains(active)) active.blur();
}

/** Tecla com modificador não é atalho de tela. */
export function hasModifier(event: KeyboardEvent): boolean {
  return event.ctrlKey || event.altKey || event.metaKey;
}
