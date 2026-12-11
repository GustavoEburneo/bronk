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
 * Linguagem visual (decisão 2026-12-09, substitui o "lambe-lambe de mercadinho
 * limpo" de 2026-12-06): BRASIL DE RUA, ENCARDIDO — letreiro pintado à mão,
 * plaquinha de oferta, senha de repartição, bingo de paróquia, carro de som,
 * tarja de programa policial, cupom fiscal e carimbo, tudo com sujeira de
 * boteco: papel amarelado de gordura, tinta desbotada, fita crepe e halo de
 * copo. As oito tintas-base (preto, papel, verde, verde fundo, amarelo, azul,
 * vermelho, laranja) são as do GDD ("Paleta encardida") e as MESMAS do render
 * e das texturas do mundo; o resto deriva delas.
 *
 * Os NOMES dos tokens são semânticos e não mudaram (os módulos seguem usando
 * `--ui-panel`, `--ui-text`...): a superfície é CLARA e a letra é ESCURA em
 * toda a UI. Contraste conferido: tinta sobre papel 12,5:1; texto apagado
 * sobre papel 7,5:1 e sobre o muro (`--ui-bg-0`) acima de 4,5:1.
 */

export const TOKENS_CSS = `
:root {
  /* Tinta e papel */
  --ui-text: #1a1612;                    /* preto de pincel atômico gasto */
  --ui-text-dim: rgba(26, 22, 18, 0.8);
  --ui-bg-0: #a3977a;                    /* muro chapiscado (fundo das telas) */
  --ui-bg-1: #bfb28c;                    /* tapume sujo */
  --ui-panel: #e4d6b0;                   /* papel amarelado de gordura */
  --ui-panel-2: #cdbb8c;                 /* papel kraft (linha/zebra) */
  --ui-panel-hover: #f1e7c6;             /* papel mais limpo: "tô em cima" */
  --ui-thermal: #ebe4cf;                 /* bobina térmica: senha e cupom */
  --ui-edge: #1a1612;                    /* contorno = a mesma tinta */

  /* Tintas de letreiro (as mesmas do render) */
  --ui-green: #3f8a4a;
  --ui-green-deep: #2c5a36;
  --ui-yellow: #e0b021;                  /* amarelo de plaquinha: FUNDO de etiqueta */
  --ui-yellow-deep: #b0851a;
  --ui-blue: #2f4a9c;                    /* azul de caneta */
  --ui-red: #c2291f;                     /* vermelho de oferta e de carimbo */
  --ui-purple: #6d3f80;                  /* roxo de santinho (maldições) */
  --ui-ink: #1a1612;                     /* tinta escura sobre amarelo/verde */

  /* Estados */
  --ui-danger: #c2291f;
  --ui-danger-ink: #f3e9cc;
  --ui-crit: #d9691e;                    /* dano crítico (números de dano do render) */
  --ui-locked: #b9ad90;                  /* papel desbotado: "em falta" */
  --ui-locked-text: #4f4839;
  --ui-focus: var(--ui-blue);

  /* Medidas e texturas */
  --ui-gap: 16px;
  --ui-line: 3px;                        /* grossura do pincel atômico */
  --ui-off: 5px 5px 0 0;                 /* deslocamento da cor fora de registro */
  --ui-wobble: 14px 4px 12px 5px / 5px 13px 4px 12px;  /* canto cortado à mão */
  --ui-veil: rgba(196, 180, 140, 0.9);   /* overlay = papel kraft colado por cima do jogo */
  --ui-shade: rgba(26, 22, 18, 0.55);    /* véu de recarga e trilho vazio de barra */
  --ui-halftone: radial-gradient(rgba(26, 22, 18, 0.16) 1.1px, transparent 1.4px);
  --ui-stripe: repeating-linear-gradient(135deg,
      var(--ui-ink) 0 9px, var(--ui-yellow) 9px 18px);   /* fita zebrada de obra */
  /* Sujeira de boteco (camadas de background, sempre POR CIMA da cor do papel):
     amarelado irregular de gordura nos cantos... */
  --ui-grime:
    radial-gradient(ellipse 62% 48% at 88% 108%, rgba(122, 84, 28, 0.26), transparent 70%),
    radial-gradient(ellipse 42% 64% at -6% 8%, rgba(122, 84, 28, 0.18), transparent 70%),
    linear-gradient(172deg, rgba(255, 250, 225, 0.2), transparent 42%, rgba(96, 70, 30, 0.14));
  /* ...e o halo que o copo deixou no papel. É um ladrilho: quem usa diz onde e
     de que tamanho: var(--ui-cup-ring) 20% 40% / 34px 34px no-repeat. */
  --ui-cup-ring: radial-gradient(circle closest-side,
      transparent 0 76%, rgba(92, 58, 20, 0.3) 80% 92%, transparent 97%);
  /* Pedaço de fita crepe (as pontas escurecem onde a cola pegou poeira). */
  --ui-tape: linear-gradient(90deg, rgba(26, 22, 18, 0.14), transparent 14% 86%,
      rgba(26, 22, 18, 0.14)), #d9c890;
  --ui-led-bg: #1a1612;                  /* plaquinha preta de preço */
  --ui-led: #e0b021;                     /* giz amarelo da plaquinha */
  --ui-chalk: #efe6cd;                   /* giz branco encardido */
  /* Poeira de giz mal apagado na plaquinha preta. */
  --ui-chalk-dust: radial-gradient(ellipse 70% 60% at 28% 38%,
      rgba(239, 230, 205, 0.15), transparent 70%);
  /* Letra de máquina: senha, cupom e instrumentação. */
  --ui-mono: ui-monospace, 'Cascadia Mono', Consolas, 'Courier New', monospace;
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
