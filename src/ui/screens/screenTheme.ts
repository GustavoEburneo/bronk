/**
 * Base compartilhada das telas de menu (início → personagem → mapa) E das
 * peças visuais do tema "LAMBE-LAMBE DE MERCADINHO" (decisão 2026-12-06,
 * substitui o "placar esportivo BR" de 2026-11-26 — mesma direção dos ícones
 * de `itemArt.ts`).
 *
 * As CORES vivem em `:root` (src/theme/tokens.ts, injetado no boot pelo main)
 * — aqui ficam as CLASSES. As classes `.sb-*` são o vocabulário compartilhado
 * do tema (o prefixo é herança do placar; hoje leia "sticker/banca") e NÃO são
 * escopadas a `#screens` de propósito: HUD e overlays (que vivem fora de
 * `#screens`) as reutilizam chamando `injectScreenThemeOnce()`.
 *
 * RECEITA DO PAINEL (vale para CSS local de módulo também):
 *  - papel claro (`--ui-panel`) com tinta preta (`--ui-text`);
 *  - contorno de pincel atômico: `border: var(--ui-line) solid var(--ui-edge)`
 *    + `border-radius: var(--ui-wobble)` (o canto torto de quem cortou à mão);
 *  - cor FORA DE REGISTRO: `box-shadow: var(--ui-off) var(--ui-<cor>)` — a
 *    sombra dura colorida é a "tinta que escapou" e substitui a antiga barra
 *    de acento à esquerda;
 *  - foco = anel INTERNO `box-shadow: inset ...` + clareada de fundo.
 * Texto de destaque sobre papel é VERMELHO-OFERTA (`--ui-red`); amarelo é cor
 * de fundo/etiqueta, nunca de letra (não lê em papel).
 *
 * Mesmo mecanismo de construção dos overlays (ver upgradeOverlay): DOM e CSS
 * nascem nos módulos, nada no index.html. As telas são DOM por cima do
 * canvas, então o texto fica nítido independente da resolução do render.
 */

/** Contrato mínimo de uma tela de menu (ver TECH, "Estado de aplicação"). */
export interface Screen {
  show(): void;
  hide(): void;
}

/**
 * Janela em que uma tela recém-aberta ignora confirmação: evita que um clique
 * duplo (ou Enter apertado de novo rápido) da tela anterior confirme sem
 * querer na tela seguinte, que abre com um controle no mesmo lugar/foco.
 * Mesmo racional do guard do upgradeOverlay.
 */
export const INPUT_GUARD_MS = 250;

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

/** Injeta o tema (classes compartilhadas do placar) uma vez. */
export function injectScreenThemeOnce(): void {
  injectStyleOnce('screen-theme-style', THEME_CSS);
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

/**
 * Enter segurado dispara click nativo repetido no botão focado — numa cadeia
 * de telas isso atravessaria início → personagem → mapa num segurar de tecla.
 * Cada tela visível chama isto no keydown para cortar a repetição na raiz.
 * Devolve true se o evento era uma repetição (e já foi neutralizado).
 */
export function swallowEnterRepeat(event: KeyboardEvent): boolean {
  if (!event.repeat) return false;
  if (event.code === 'Enter' || event.code === 'NumpadEnter') event.preventDefault();
  return true;
}

/**
 * Breakpoint compacto compartilhado (janela estreita OU baixa, ex.: 800×500).
 * Os módulos interpolam `@media ${MEDIA_COMPACT} { ... }` — o valor para de
 * derivar entre os arquivos. Exceções documentadas nos próprios módulos:
 * a pausa usa também um corte próprio de altura (o mural do build é alto) e
 * o álbum tem a dobra extra de 900px.
 */
export const MEDIA_COMPACT = '(max-width: 640px), (max-height: 560px)';

const THEME_CSS = `
/* ===== Vocabulário "lambe-lambe de mercadinho" (compartilhado por telas, HUD
   e overlays — nada aqui é escopado a #screens de propósito) ============== */

/* Folha de cartaz: papel, contorno de pincel e cor fora de registro. */
.sb-panel {
  position: relative;
  color: var(--ui-text);
  background: var(--ui-panel);
  border: var(--ui-line) solid var(--ui-edge);
  box-shadow: var(--ui-off) var(--ui-yellow);
  border-radius: var(--ui-wobble);
}
/* Fita zebrada de obra no topo: é ela que "cola" a folha no muro. */
.sb-panel::before {
  content: '';
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 6px;
  background: var(--ui-stripe);
  opacity: 0.9;
  pointer-events: none;
}
.sb-green { box-shadow: var(--ui-off) var(--ui-green); }
.sb-blue { box-shadow: var(--ui-off) var(--ui-blue); }
/* Folha mais "descolada" do muro: o fora-de-registro cresce. */
.sb-raised { box-shadow: 8px 8px 0 0 var(--ui-ink); }

/* Letreiro de oferta (título de tela/overlay): faixa amarela torta, letra de
   cartaz e vermelho fora de registro. Entra "colada com um tapa". */
.sb-title {
  margin: 0;
  position: relative;
  padding: 8px 30px 10px;
  font-size: clamp(30px, 5.6vw, 52px);
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  line-height: 1.05;
  color: var(--ui-ink);
  background: var(--ui-yellow);
  border: var(--ui-line) solid var(--ui-edge);
  border-radius: var(--ui-wobble);
  box-shadow: 7px 7px 0 0 var(--ui-red);
  transform: rotate(-1.6deg);
  animation: sb-slide-in 260ms cubic-bezier(0.2, 1.5, 0.4, 1);
}
@keyframes sb-slide-in {
  from { transform: rotate(-7deg) scale(1.25); opacity: 0; }
}

/* Etiqueta de preço: aviso/nota curta — amarelo com tinta escura. */
.sb-chip {
  padding: 4px 14px 5px;
  background: var(--ui-yellow);
  color: var(--ui-ink);
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  border: 2px solid var(--ui-edge);
  border-radius: 3px 9px 4px 8px;
  transform: rotate(-0.8deg);
}

/* Plaquinha preta de giz: "EM BREVE", "ESGOTADO"… */
.sb-stamp {
  padding: 4px 10px;
  background: var(--ui-led-bg);
  color: var(--ui-led);
  border: var(--ui-line) solid var(--ui-edge);
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}

/* Splash de oferta: selo torto ("ÚLTIMA CHANCE!", "É ESSE!"). */
.sb-flag {
  padding: 4px 12px;
  background: var(--ui-red);
  color: #fff;
  font-size: 12px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  border: 2px solid var(--ui-edge);
  border-radius: 9px 3px 8px 4px;
  transform: rotate(3deg);
}
.sb-flag-green {
  background: var(--ui-green);
  color: #fff;
}

/* Botão de cartaz: caixa alta, papel com cor fora de registro. No hover a
   folha "descola" (sobe e a sombra cresce); no clique, gruda de volta. */
.sb-btn {
  font: inherit;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--ui-text);
  background: var(--ui-panel);
  border: var(--ui-line) solid var(--ui-edge);
  box-shadow: var(--ui-off) var(--ui-yellow);
  border-radius: var(--ui-wobble);
  cursor: pointer;
}
.sb-btn:hover {
  background: var(--ui-panel-hover);
  transform: translate(-2px, -2px) rotate(-0.6deg);
}
/* Press: a folha gruda no muro (anda para cima da própria sombra) — resposta
   imediata a clique/toque em TODO botão do tema. Só transform: nada de layout. */
.sb-btn:active,
.screen-primary:active,
.screen-back:active,
.screen-cards .screen-card:not(.locked):active,
.menu-column .screen-card:not(.locked):active,
#pause-overlay button:active,
#death-overlay button:active,
#orelhao-overlay button:active,
#scratch-overlay button:active {
  transform: translate(3px, 3px);
}
/* Foco: anel INTERNO azul-bic + papel amarelado. */
.sb-btn:focus-visible,
.sb-panel:focus-visible {
  outline: none;
  box-shadow: inset 0 0 0 3px var(--ui-focus);
  background: var(--ui-panel-hover);
}

/* Reduced motion de TODAS as camadas do tema (telas, HUD e overlays): bloco
   único — os módulos não precisam repetir o media query. */
@media (prefers-reduced-motion: reduce) {
  #screens *, #hud *, #upgrade-overlay *, #pause-overlay *, #death-overlay *,
  #orelhao-overlay *, #scratch-overlay *,
  .sb-title {
    animation: none !important;
    transition: none !important;
  }
}

/* ===== Telas de menu ===================================================== */

#screens {
  position: fixed;
  inset: 0;
  z-index: 5;
  color: var(--ui-text);
  font-weight: 500;
  text-align: center;
  /* Muro de lambe-lambe (opaco: em menu nada do canvas aparece): retícula de
     impressão barata + raios de "oferta" saindo do centro + tinta amarelo-ovo. */
  background:
    var(--ui-halftone) 0 0 / 8px 8px,
    repeating-conic-gradient(from 0deg at 50% 42%,
      rgba(228, 32, 42, 0.13) 0deg 9deg, transparent 9deg 18deg),
    linear-gradient(180deg, var(--ui-bg-1) 0%, var(--ui-bg-0) 100%);
}
#screens[hidden] { display: none; }

#screens .screen {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--ui-gap);
  padding: calc(var(--ui-gap) * 1.5);
  overflow-y: auto;
  overflow-x: hidden;
}
#screens .screen[hidden] { display: none; }

/* Título de tela = letreiro de oferta (mesma receita do .sb-title). */
.screen-title {
  margin: 0;
  position: relative;
  padding: 8px 30px 10px;
  font-size: clamp(30px, 5.6vw, 52px);
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  line-height: 1.05;
  color: var(--ui-ink);
  background: var(--ui-yellow);
  border: var(--ui-line) solid var(--ui-edge);
  border-radius: var(--ui-wobble);
  box-shadow: 7px 7px 0 0 var(--ui-red);
  transform: rotate(-1.6deg);
  animation: sb-slide-in 260ms cubic-bezier(0.2, 1.5, 0.4, 1);
}

.screen-hint { margin: 0; font-size: 17px; font-weight: 600; color: var(--ui-text); }

/* Linha de aviso (ex.: mapa bloqueado): etiqueta de preço, sempre reserva altura. */
.screen-status {
  margin: 0;
  min-height: 1.8em;
  font-size: 15px;
}
.screen-status:not(:empty) {
  padding: 4px 14px 5px;
  background: var(--ui-yellow);
  color: var(--ui-ink);
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  border: 2px solid var(--ui-edge);
  border-radius: 3px 9px 4px 8px;
  transform: rotate(-0.8deg);
}

.screen-cards {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--ui-gap);
  max-width: 1100px;
}

/* Card de seleção: folha de oferta colada no muro — cada uma torta de um jeito. */
.screen-card {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  width: clamp(180px, 26vw, 260px);
  min-height: 170px;
  padding: 20px 14px 18px; /* topo maior: a fita zebrada ocupa 6px */
  font: inherit;
  font-weight: 500;
  color: var(--ui-text);
  background: var(--ui-panel);
  border: var(--ui-line) solid var(--ui-edge);
  box-shadow: var(--ui-off) var(--ui-yellow);
  border-radius: var(--ui-wobble);
  cursor: pointer;
  transition: background-color 0.12s ease-out, transform 0.08s ease-out;
}
.screen-card::before { /* fita zebrada no topo */
  content: '';
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 6px;
  background: var(--ui-stripe);
  pointer-events: none;
}
/* Três folhas, três tintas fora de registro e três tortos. */
.screen-cards .screen-card:nth-child(3n + 1) { transform: rotate(-1.2deg); }
.screen-cards .screen-card:nth-child(3n + 2) { transform: rotate(0.9deg); }
.screen-cards .screen-card:nth-child(3n) { transform: rotate(-0.4deg); }
.card-paper-1 { box-shadow: var(--ui-off) var(--ui-green); }
.card-paper-2 { box-shadow: var(--ui-off) var(--ui-blue); }
.screen-cards .screen-card:not(.locked):hover {
  background: var(--ui-panel-hover);
  transform: translate(-3px, -3px) rotate(0deg);
}
/* Foco: anel interno azul-bic. */
.screen-card:focus-visible {
  outline: none;
  box-shadow: inset 0 0 0 3px var(--ui-focus);
  background: var(--ui-panel-hover);
}

.card-name {
  font-size: 20px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  line-height: 1.15;
}
.card-line { font-size: 15px; line-height: 1.25; }
.card-play {
  padding-top: 6px;
  border-top: 1px solid var(--ui-edge);
  font-size: 14px;
  line-height: 1.3;
}
.card-key {
  margin-top: auto;
  align-self: stretch;
  padding-top: 6px;
  border-top: 1px solid var(--ui-edge);
  font-size: 13px;
  color: var(--ui-text-dim);
}

/* Card selecionado: papel amarelo, verde fora de registro e o selo "É ESSE". */
.screen-card.selected {
  background: var(--ui-yellow);
  box-shadow: 8px 8px 0 0 var(--ui-green);
}
.card-chosen {
  position: absolute;
  top: -10px;
  right: -8px;
  padding: 4px 20px 4px 10px;
  background: var(--ui-green);
  color: var(--ui-text);
  font-size: 13px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  padding: 4px 12px;
  color: #fff;
  border: 2px solid var(--ui-edge);
  border-radius: 9px 3px 8px 4px;
  transform: rotate(4deg);
}

/* Card bloqueado: papel desbotado + plaquinha de giz "EM FALTA". */
.screen-card.locked {
  background: var(--ui-locked);
  color: var(--ui-locked-text);
  box-shadow: none;
  border-style: dashed;
  cursor: not-allowed;
}
.screen-card.locked::before { opacity: 0.25; }
.card-stamp {
  position: absolute;
  top: 12px;
  right: 8px;
  padding: 4px 10px;
  background: var(--ui-led-bg);
  color: var(--ui-led);
  border: var(--ui-line) solid var(--ui-edge);
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}
.screen-card.denied { animation: card-denied 0.3s steps(4); }
@keyframes card-denied {
  25% { transform: translateX(-6px); }
  75% { transform: translateX(6px); }
}

/* Botões de painel (CONFIRMAR/Voltar): botão de cartaz. */
.screen-primary,
.screen-back {
  font: inherit;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--ui-text);
  background: var(--ui-panel);
  border: var(--ui-line) solid var(--ui-edge);
  box-shadow: var(--ui-off) var(--ui-yellow);
  border-radius: var(--ui-wobble);
  cursor: pointer;
}
.screen-primary:hover,
.screen-back:hover {
  background: var(--ui-panel-hover);
  transform: translate(-2px, -2px);
}
.screen-primary:focus-visible,
.screen-back:focus-visible {
  outline: none;
  box-shadow: inset 0 0 0 3px var(--ui-focus);
  background: var(--ui-panel-hover);
}

.screen-primary {
  font-size: 20px;
  padding: 14px 40px;
  font-weight: 700;
  background: var(--ui-yellow);
  box-shadow: 7px 7px 0 0 var(--ui-green);
}
.primary-label { display: block; }
.primary-sub {
  display: block;
  font-size: 13px;
  font-weight: 500;
  text-transform: none;
  letter-spacing: 0;
  color: var(--ui-text-dim);
}

.screen-back {
  position: absolute;
  top: 14px;
  left: 14px;
  font-size: 15px;
  padding: 8px 16px;
}

/* Cartaz da tela de início: o lambe-lambe do jogo, torto e com a fita zebrada. */
.start-poster {
  position: relative;
  padding: 26px 56px 30px;
  color: var(--ui-ink);
  background: var(--ui-yellow);
  border: 4px solid var(--ui-edge);
  border-radius: var(--ui-wobble);
  box-shadow: 10px 10px 0 0 var(--ui-red);
  transform: rotate(-2.2deg);
}
.start-poster::before {
  content: '';
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 10px;
  background: var(--ui-stripe);
  pointer-events: none;
}
.start-title {
  margin: 0;
  font-size: clamp(52px, 12vw, 108px);
  font-weight: 700;
  line-height: 1;
  letter-spacing: 0.03em;
  color: var(--ui-red);
  -webkit-text-stroke: 3px var(--ui-ink);
  paint-order: stroke fill;
  text-shadow: 6px 6px 0 var(--ui-ink);
}

/* Coluna de botões do início: panfletos empilhados. */
/* Desde 2026-12-03 (botão do desafio do dia): grade de 2 colunas — JOGAR e
   DESAFIO ocupam a linha inteira, os secundários ficam 2×2. Cabe em 720p. */
.menu-column {
  display: grid;
  grid-template-columns: repeat(2, auto);
  justify-content: center;
  justify-items: stretch;
  gap: 14px;
}
.menu-play, .menu-daily { grid-column: 1 / -1; justify-self: center; }
.menu-btn {
  width: clamp(220px, 32vw, 300px);
  min-height: 0;
  padding: 18px 18px 13px; /* topo maior: a fita zebrada ocupa 6px */
  gap: 4px;
  justify-content: center;
}
.menu-btn .card-key { margin-top: 0; }
/* JOGAR: o cartaz principal — amarelo, maior e com verde fora de registro. */
.menu-play { background: var(--ui-yellow); box-shadow: 8px 8px 0 0 var(--ui-green); padding-top: 22px; padding-bottom: 16px; }
.menu-play .card-name { font-size: 40px; color: var(--ui-red); letter-spacing: 0.08em; }
/* Desafio do dia: segundo botão, com o combo e o melhor resultado. */
.menu-daily { box-shadow: 8px 8px 0 0 var(--ui-blue); }
.menu-daily .daily-best { color: var(--ui-red); }
/* Botão compacto: a placa sobe para o canto e não cobre o rótulo. */
.menu-btn .card-stamp { top: -10px; right: -8px; font-size: 12px; }

/* Caixinha do Pix do dev (o "aceita-se gorjeta" do balcão): painel no
   canto inferior direito. GRANDE e em destaque desde 2026-12-04 (pedido do
   autor: "muito mais visível") — moldura amarela, botão largo e um pulso de
   brilho. Fixa: não rola junto e não cria scroll horizontal. */
.dev-box {
  position: fixed;
  right: 18px;
  bottom: 18px;
  box-sizing: border-box;
  /* Largura = o que SOBRA à direita da coluna de botões (614px, centrada):
     a caixinha encolhe antes de encostar nos botões — o menu nunca é
     empurrado para o lado por causa dela. */
  width: clamp(170px, calc((100vw - 614px) / 2 - 32px), 340px);
  padding: 22px 18px 14px;
  color: var(--ui-text);
  background: var(--ui-panel);
  border: var(--ui-line) solid var(--ui-edge);
  border-radius: var(--ui-wobble);
  font-size: 18px;
  line-height: 1.25;
  text-align: center;
  animation: dev-box-pulse 2.4s ease-in-out infinite;
}
@keyframes dev-box-pulse {
  0%, 100% { box-shadow: 5px 5px 0 0 var(--ui-green); transform: rotate(1.2deg); }
  50% { box-shadow: 9px 9px 0 0 var(--ui-green); transform: rotate(-0.6deg); }
}
@media (prefers-reduced-motion: reduce) {
  .dev-box { animation: none; box-shadow: 6px 6px 0 0 var(--ui-green); }
}
.dev-box::before { /* fita zebrada, como nos demais painéis */
  content: '';
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 7px;
  background: var(--ui-stripe);
  pointer-events: none;
}
.dev-invite { margin: 0 0 12px; font-weight: 700; }
/* Botão de copiar: verde de "negócio fechado". */
.dev-copy {
  font: inherit;
  font-size: 19px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  width: 100%;
  padding: 13px 12px;
  background: var(--ui-green);
  color: #fff;
  border: var(--ui-line) solid var(--ui-edge);
  border-radius: var(--ui-wobble);
  cursor: pointer;
}
.dev-copy:hover { background: var(--ui-green-deep); }
.dev-copy:focus-visible {
  outline: none;
  box-shadow: inset 0 0 0 3px var(--ui-ink);
}
/* Fallback sem clipboard: o código aparece num "visor" para copiar na mão. */
.dev-payload {
  width: 100%;
  margin-top: 6px;
  padding: 3px 4px;
  font-size: 10px;
  font-family: monospace;
  color: var(--ui-led);
  background: var(--ui-led-bg);
  border: var(--ui-line) solid var(--ui-edge);
}
.dev-caption { margin: 10px 0 0; font-size: 15px; min-height: 1.2em; color: var(--ui-text-dim); }

/* Janela estreita ou baixa (ex.: 800×500): conteúdo encolhe e ancora no topo. */
@media ${MEDIA_COMPACT} {
  #screens .screen { justify-content: flex-start; padding-top: 22px; }
  .screen-title { font-size: 24px; padding: 8px 18px 9px; }
  .start-title { font-size: 42px; }
  .screen-card { width: clamp(150px, 42vw, 210px); min-height: 150px; }
  .screen-back { top: 10px; left: 10px; }
  /* Menu de início compacto: escudo, coluna e botões encolhem para os botões
     + aviso caberem sem rolagem; a placa de patrocínio encolhe para não
     cobrir os botões — mesma decisão do GDD (reduzir, não mover). */
  .start-poster { padding: 8px 28px 26px; }
  /* A grade fica CENTRADA (2026-12-06: o padding-right que a empurrava para a
     esquerda saiu); quem cede espaço é a caixinha do Pix, que encolhe. */
  .menu-column { gap: 8px; }
  .menu-btn { width: clamp(170px, 28vw, 208px); min-height: 44px; padding: 11px 12px 6px; }
  .menu-btn .card-name { font-size: 16px; }
  .menu-btn .card-key { font-size: 11px; padding-top: 3px; }
  .menu-play { padding-top: 11px; padding-bottom: 6px; }
  .menu-play .card-name { font-size: 24px; }
  /* Celular deitado: JOGAR e DESAFIO lado a lado (a altura é o recurso raro). */
  .menu-play, .menu-daily { grid-column: auto; justify-self: stretch; }
  .dev-box {
    right: 8px;
    bottom: 8px;
    /* coluna compacta = 2 botões de até 208px + 8px de vão */
    width: clamp(132px, calc((100vw - 424px) / 2 - 16px), 224px);
    padding: 16px 10px 8px;
    font-size: 13.5px;
  }
  .dev-invite { margin-bottom: 8px; }
  .dev-copy { font-size: 13.5px; padding: 9px 8px; }
  .dev-caption { font-size: 11.5px; margin-top: 6px; }
}
/* Caixinha estreita (janela média): a letra acompanha para não estourar. */
@media (max-width: 1240px) {
  .dev-box { font-size: 14.5px; padding: 18px 10px 10px; }
  .dev-copy { font-size: 14.5px; padding: 10px 8px; }
  .dev-caption { font-size: 12.5px; }
}
/* Janela estreita mas ALTA (tablet em pé): não há lateral livre — a caixinha
   sai do canto e vai para o fim da coluna, como no celular em pé. */
@media (max-width: 1000px) and (min-height: 561px) {
  .dev-box { position: static; width: 100%; max-width: 380px; margin-top: 14px; flex-shrink: 0; }
}
/* Celular EM PÉ (2026-12-03): a grade de dois botões de largura fixa vazava
   pela esquerda. Aqui ela ocupa a largura da tela (colunas iguais), JOGAR e
   DESAFIO voltam a ser linhas inteiras e o título desce para o "Voltar" do
   canto não cobri-lo. */
@media (max-width: 520px) {
  #screens .screen { padding-left: 12px; padding-right: 12px; }
  .menu-column {
    width: 100%;
    max-width: 380px;
    padding-right: 0;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .menu-btn { width: auto; }
  .menu-play, .menu-daily { grid-column: 1 / -1; justify-self: stretch; }
  .screen-back + .screen-title { margin-top: 34px; }
  /* Em pé a placa do Pix sai do canto e vira uma faixa no fim da coluna. */
  .dev-box { position: static; width: 100%; max-width: 380px; margin-top: 14px; flex-shrink: 0; }
}
`;
