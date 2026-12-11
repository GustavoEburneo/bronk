import { MEDIA_COMPACT, picoteClipPath, TAPE_PIECE_DECLARATIONS } from './screens/screenTheme';

/** Picote do cupom: quantos dentes na largura e a altura de cada um (px). */
const CUPOM_TEETH = 26;
const CUPOM_PICOTE_PX = 6;

/**
 * Visual do fim de run na direção "Brasil de rua, encardido" (2026-12-09): o
 * index.html guarda só a casca e os ids do contrato do harness. O título vira
 * um CARIMBO torto ("INDEFERIDO"; na vitória, "DEFERIDO"; na run encerrada
 * pela pausa, "ARQUIVADO" em azul de caneta), a causa da morte é
 * o despacho colado com fita e o resumo da run é um CUPOM FISCAL: bobina térmica
 * estreita e comprida, letra de máquina, linhas pontilhadas, valor à direita,
 * linha de TOTAL e rodapé. Papel, tinta e sujeira vêm dos tokens em :root.
 */
export const DEATH_OVERLAY_CSS = `
/* Carimbo: moldura dupla, tinta de almofada, batido torto num papel. */
#death-overlay h1 {
  margin: 0;
  position: relative;
  padding: 8px 28px 9px;
  font-size: clamp(34px, 7vw, 60px);
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  line-height: 1;
  color: var(--ui-danger);
  background: var(--ui-grime), var(--ui-panel);
  border: 4px solid currentColor;
  border-radius: 6px;
  box-shadow: inset 0 0 0 3px var(--ui-panel), inset 0 0 0 6px currentColor;
  rotate: -5deg;
  animation: sb-slide-in 220ms cubic-bezier(0.2, 0.8, 0.2, 1);
}
#death-overlay.victory h1 { color: var(--ui-green-deep); rotate: 4deg; }
#death-overlay.archived h1 { color: var(--ui-blue); rotate: -2deg; }

/* Causa da morte + dica (2026-12-03): o despacho, colado com fita acima do cupom. */
.death-cause {
  position: relative;
  box-sizing: border-box;
  width: min(440px, 94vw);
  padding: 11px 12px 9px;
  text-align: left;
  color: var(--ui-text);
  background: var(--ui-grime), var(--ui-panel-2);
  border: var(--ui-line) solid var(--ui-edge);
  box-shadow: var(--ui-off) var(--ui-danger);
  rotate: -0.7deg;
}
.death-cause::before {
${TAPE_PIECE_DECLARATIONS}}
.death-cause[hidden] { display: none; }
.death-cause-line { font-size: 17px; font-weight: 700; }
.death-cause-tip { margin-top: 4px; font-size: 15px; color: var(--ui-text-dim); }

/* Cupom: bobina térmica com picote em cima e embaixo; rola por dentro quando
   a run rendeu mais linha do que cabe na tela. */
#death-stats {
  box-sizing: border-box;
  width: min(380px, 94vw);
  max-height: min(56vh, 560px);
  overflow-y: auto;
  padding: ${14 + CUPOM_PICOTE_PX}px 16px ${12 + CUPOM_PICOTE_PX}px;
  color: var(--ui-text);
  font-family: var(--ui-mono);
  font-size: 14px;
  line-height: 1.3;
  text-align: left;
  background:
    var(--ui-cup-ring) -16px 72% / 62px 62px no-repeat,
    var(--ui-grime), var(--ui-thermal);
  clip-path: ${picoteClipPath(CUPOM_TEETH, CUPOM_PICOTE_PX)};
  rotate: 0.6deg;
}
.cupom-head,
.cupom-foot {
  text-align: center;
  text-transform: uppercase;
  letter-spacing: 0.06em;
}
.cupom-head { padding-bottom: 8px; border-bottom: 2px dashed var(--ui-edge); }
.cupom-brand { font-size: 12px; color: var(--ui-text-dim); }
.cupom-title { margin: 2px 0; font-size: 22px; font-weight: 700; letter-spacing: 0.08em; }
.cupom-meta { font-size: 12px; overflow-wrap: anywhere; }
.cupom-meta + .cupom-meta { margin-top: 1px; }
.cupom-foot {
  margin-top: 14px;
  padding-top: 10px;
  border-top: 2px dashed var(--ui-edge);
  font-size: 12px;
}
.cupom-foot-fine { color: var(--ui-text-dim); }
/* Código de barras de mentira: só risco, não codifica nada. */
.cupom-barcode {
  height: 30px;
  margin: 0 auto 6px;
  width: 78%;
  background: repeating-linear-gradient(90deg,
    var(--ui-ink) 0 2px, transparent 2px 3px, var(--ui-ink) 3px 4px, transparent 4px 7px,
    var(--ui-ink) 7px 10px, transparent 10px 12px);
}

/* Itens do cupom: descrição à esquerda, valor à direita, pontilhado entre eles. */
.death-table {
  width: 100%;
  margin-top: 6px;
  border-collapse: collapse;
  text-transform: uppercase;
}
.death-table tr { border-bottom: 1px dotted var(--ui-edge); }
.death-table th,
.death-table td {
  padding: 5px 0;
  font-size: 14px;
}
.death-table th { font-weight: 500; text-align: left; }
.death-table td {
  padding-left: 12px;
  font-weight: 700;
  text-align: right;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
/* TOTAL: maior e entre duas linhas tracejadas, como no fim de todo cupom. */
.death-table tr.cupom-total {
  border-top: 2px dashed var(--ui-edge);
  border-bottom: 2px dashed var(--ui-edge);
}
.death-table tr.cupom-total th,
.death-table tr.cupom-total td { padding: 7px 0; font-size: 18px; font-weight: 700; }
.death-table tr.cupom-total td { padding-left: 12px; }

.death-achievements {
  margin: 12px 0 0;
  padding: 8px 0 0;
  list-style: none;
  border-top: 2px dashed var(--ui-edge);
}
.death-achievements li { padding: 3px 0; border-bottom: 1px dotted var(--ui-edge); }

/* --- Cerimônia (2026-12-03): peças nascem "pending" e entram uma a uma. --- */
#death-stats .pending { visibility: hidden; }
#death-stats tr:not(.pending),
#death-stats .death-section:not(.pending),
#death-stats li:not(.pending) {
  animation: sb-slide-in 200ms cubic-bezier(0.2, 0.8, 0.2, 1);
}
.death-section {
  margin: 12px 0 8px;
  padding-top: 8px;
  border-top: 2px dashed var(--ui-edge);
  font-size: 13px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  text-align: center;
}

/* Recordes, maestria e próxima meta: a barra lateral diz de que tipo é a linha. */
.death-next {
  list-style: none;
  margin: 12px 0 0;
  padding: 8px 0 0;
  border-top: 2px dashed var(--ui-edge);
}
.death-next li {
  margin-top: 6px;
  padding: 5px 8px;
  background: var(--ui-panel-2);
  border-left: 5px solid var(--ui-edge);
}
.death-next .death-record { border-left-color: var(--ui-yellow); font-weight: 700; }
.death-next .death-mastery { border-left-color: var(--ui-green); }
.death-next .death-mastery.up { font-weight: 700; }
.death-next .death-goal { border-left-color: var(--ui-blue); font-weight: 700; }
.death-goal-desc { display: block; font-size: 13px; font-weight: 500; color: var(--ui-text-dim); }
.death-goal-bar { display: block; margin-top: 4px; height: 5px; background: var(--ui-shade); }
.death-goal-fill { display: block; height: 100%; background: var(--ui-yellow); }

.death-pack {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
}
.death-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  width: 96px;
  padding: 8px 6px 6px;
  background: var(--ui-panel-2);
  border: var(--ui-line) solid var(--ui-edge);
  border-top: 4px solid var(--ui-yellow);
}
.death-card:not(.pending) { animation: death-card-flip 320ms cubic-bezier(0.2, 0.8, 0.2, 1); }
@keyframes death-card-flip {
  0% { transform: rotateY(90deg) scale(0.7); opacity: 0; }
  60% { transform: rotateY(-8deg) scale(1.08); opacity: 1; }
  100% { transform: rotateY(0) scale(1); opacity: 1; }
}
.death-card-icon { font-size: 30px; line-height: 1.1; }
.death-card-name { font-size: 12px; line-height: 1.15; text-align: center; }
.death-card-count { font-size: 14px; font-weight: 700; font-variant-numeric: tabular-nums; }
.death-card-tag {
  padding: 1px 6px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  white-space: nowrap;
  color: var(--ui-ink);
}
.death-card-tag.new { background: var(--ui-yellow); }
.death-card-tag.tier { background: var(--ui-green); }

/* Botões de fim de run: "Jogar de novo" é a ação principal — maior e com a
   sombra verde; "Menu" é neutra. Rótulos e ids são contrato (DECISIONS
   2026-11-17 + harness). */
.death-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: stretch;
  gap: 12px;
}
#restart-btn,
#menu-btn {
  font: inherit;
  font-size: 18px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  min-height: 48px;
  padding: 10px 28px;
  color: var(--ui-text);
  background: var(--ui-grime), var(--ui-panel);
  border: var(--ui-line) solid var(--ui-edge);
  border-radius: var(--ui-wobble);
  cursor: pointer;
  transition: background-color 0.12s ease-out, transform 0.08s ease-out;
}
#restart-btn {
  box-shadow: var(--ui-off) var(--ui-green);
  font-size: 22px;
  font-weight: 700;
  padding: 10px 36px;
  color: var(--ui-red);
}
#menu-btn { box-shadow: var(--ui-off) var(--ui-edge); }
#restart-btn:hover,
#menu-btn:hover {
  background: var(--ui-panel-hover);
}
/* Foco: anel interno (some menos que outline sobre o véu escuro). */
#restart-btn:focus-visible,
#menu-btn:focus-visible {
  outline: none;
  box-shadow: inset 0 0 0 3px var(--ui-focus);
  background: var(--ui-panel-hover);
}
@media ${MEDIA_COMPACT} {
  #death-overlay { gap: 8px; }
  #death-overlay h1 { font-size: 28px; padding: 6px 18px 7px; }
  .death-cause { padding: 9px 10px 7px; }
  .death-cause-line { font-size: 15px; }
  .death-cause-tip { font-size: 13px; }
  #death-stats {
    width: min(340px, 94vw);
    max-height: 50vh;
    padding: ${8 + CUPOM_PICOTE_PX}px 12px ${8 + CUPOM_PICOTE_PX}px;
    font-size: 13px;
  }
  .cupom-title { font-size: 18px; }
  .death-table th, .death-table td { padding: 3px 0; font-size: 13px; }
  .death-table td { padding-left: 10px; }
  .death-table tr.cupom-total th,
  .death-table tr.cupom-total td { padding: 4px 0; font-size: 15px; }
  .death-table tr.cupom-total td { padding-left: 10px; }
  .cupom-barcode { height: 20px; }
  #restart-btn { font-size: 18px; padding: 8px 26px; }
  #menu-btn { font-size: 15px; padding: 8px 20px; }
  #restart-btn, #menu-btn { min-height: 44px; }
}
`;
