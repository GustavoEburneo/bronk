/**
 * CSS comum dos overlays de DECISÃO que pausam a run (baú de relíquias,
 * orelhão, raspadinha): o véu de fundo e o letreiro do título são os mesmos
 * nos três. Cada módulo interpola estes blocos no próprio CSS — o texto final
 * de cada folha de estilo continua completo e na mesma ordem.
 */

/** Raiz em tela cheia com véu reticulado; `id` é o do elemento (sem `#`). */
export function decisionOverlayRootCss(id: string): string {
  return `#${id} {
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
#${id}[hidden] { display: none; }
`;
}

/** Declarações do letreiro do título (vão dentro da regra de cada overlay). */
export const DECISION_TITLE_DECLARATIONS = `  padding: 10px 28px 12px;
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
`;
