/**
 * Tokens de estilo da UI — fonte ÚNICA de cores/medidas, em `:root` (2026-11-26).
 *
 * Módulo NEUTRO de propósito: não importa nada de `ui/` nem de `render/`, e os
 * dois lados o consomem sem se tocarem —
 * - `ui/` usa `var(--ui-*)` direto (o main injeta os tokens no boot, antes de
 *   qualquer tela);
 * - `render/` (damageNumbers, orelhaoView) usa `var(--ui-*, fallback)` SEM
 *   importar este módulo: a fronteira render×ui segue de pé, e o fallback
 *   hard-coded (comentado lá apontando para cá) cobre até um boot fora de ordem.
 *
 * Isto mata a paleta copiada 4× (screenTheme/hud/upgradeOverlay/pauseOverlay)
 * — dívida registrada no BACKLOG ("unificar variáveis num :root").
 *
 * Linguagem visual (decisão 2026-12-06, substitui o "placar esportivo BR" de
 * 2026-11-26): LAMBE-LAMBE DE MERCADINHO — cartaz de oferta pintado à mão,
 * panfleto xerocado, etiqueta de preço. Papel claro com tinta preta de pincel
 * atômico, cor chapada FORA DE REGISTRO (sombra dura colorida), fita zebrada
 * de obra e letra gorda de cartazista. É a mesma direção dos ícones de item
 * (`ui/itemArt.ts`), e as tintas abaixo são as mesmas de lá.
 *
 * Os NOMES dos tokens são semânticos e não mudaram (os módulos seguem usando
 * `--ui-panel`, `--ui-text`...); o que virou foi o sentido claro/escuro: agora
 * a superfície é CLARA e a letra é ESCURA em toda a UI.
 */

export const TOKENS_CSS = `
:root {
  /* Tinta e papel */
  --ui-text: #15120f;                    /* tinta de pincel atômico */
  --ui-text-dim: rgba(21, 18, 15, 0.68);
  --ui-bg-0: #d9a441;                    /* muro/tapume (fundo das telas) */
  --ui-bg-1: #f0c14b;
  --ui-panel: #f7f0dd;                   /* papel sulfite encardido */
  --ui-panel-2: #efe1b8;                 /* papel kraft claro (linha/zebra) */
  --ui-panel-hover: #fff6b8;             /* papel amarelado: "tô em cima" */
  --ui-edge: #15120f;                    /* contorno = a mesma tinta */

  /* Tintas de cartaz (as mesmas dos ícones) */
  --ui-green: #12a150;
  --ui-green-deep: #0b6b34;
  --ui-yellow: #ffd21f;                  /* amarelo-ovo: FUNDO de etiqueta */
  --ui-yellow-deep: #f0a800;
  --ui-blue: #2447d6;                    /* azul-bic */
  --ui-red: #e4202a;                     /* vermelho-oferta: letra de destaque */
  --ui-ink: #15120f;                     /* tinta escura sobre amarelo/verde */

  /* Estados */
  --ui-danger: #e4202a;
  --ui-danger-ink: #fff4f2;
  --ui-crit: #ff7a1a;                    /* dano crítico (números de dano do render) */
  --ui-locked: #cfc6b0;                  /* papel desbotado: "em falta" */
  --ui-locked-text: #7b7260;
  --ui-focus: var(--ui-blue);

  /* Medidas e texturas */
  --ui-gap: 16px;
  --ui-line: 3px;                        /* grossura do pincel atômico */
  --ui-off: 5px 5px 0 0;                 /* deslocamento da cor fora de registro */
  --ui-wobble: 14px 4px 12px 5px / 5px 13px 4px 12px;  /* canto cortado à mão */
  --ui-veil: rgba(240, 226, 190, 0.9);   /* overlay = papel kraft colado por cima do jogo */
  --ui-halftone: radial-gradient(rgba(21, 18, 15, 0.16) 1.1px, transparent 1.4px);
  --ui-stripe: repeating-linear-gradient(135deg,
      var(--ui-ink) 0 9px, var(--ui-yellow) 9px 18px);   /* fita zebrada de obra */
  --ui-led-bg: #15120f;                  /* plaquinha preta de preço */
  --ui-led: #ffd21f;                     /* giz amarelo da plaquinha */
}
`;

/**
 * Injeta os tokens uma única vez. Cópia mínima consciente do injectStyleOnce
 * do screenTheme: importar de `ui/` quebraria a neutralidade deste módulo.
 */
export function injectUiTokensOnce(): void {
  const id = 'ui-tokens-style';
  if (document.getElementById(id) !== null) return;
  const style = document.createElement('style');
  style.id = id;
  style.textContent = TOKENS_CSS;
  document.head.append(style);
}
