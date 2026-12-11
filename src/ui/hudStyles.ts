import { MEDIA_COMPACT, picoteClipPath, TAPE_PIECE_DECLARATIONS } from './screens/screenTheme';

/** Picote da senha: quantos dentes na largura e a altura de cada um (px). */
const SENHA_TEETH = 22;
const SENHA_PICOTE_PX = 4;

/**
 * Estilo da HUD na direção "Brasil de rua, encardido" (2026-12-09; cores e
 * texturas vêm dos tokens em :root — src/theme/tokens.ts). Cada medidor é um
 * objeto de rua: a vida é uma SENHA de repartição, o XP é uma CARTELA DE BINGO,
 * o relógio é uma plaquinha de giz, o chefe é uma TARJA de programa policial e
 * os avisos são plaquinhas de oferta. Papel com gordura, fita crepe e painéis
 * tortos: tudo gradiente e rotação ESTÁTICOS — nada aqui repinta por frame, e
 * nenhum painel usa filter/drop-shadow (as barras repintam por frame e o
 * filter re-rasterizaria o painel todo).
 *
 * A inclinação dos painéis usa a propriedade `rotate`, não `transform`: assim
 * ela soma com o translate de centralização e com as tremidas do hud.ts.
 *
 * Rótulos que são só cenário ("SENHA Nº", "RODADA", "AGUARDE SER CHAMADO")
 * entram por `content` com texto alternativo vazio: o textContent de #hud
 * segue sendo só ESTADO ("Nível 3 · 4/12 XP"), que é o que o harness registra.
 *
 * Geometria: `--hud-xp-h` é a altura da cartela de XP; todo painel do topo
 * nasce em `--hud-top` (abaixo dela). `--hud-center-top` é onde começa a
 * coluna do centro (relógio; sob ele, chefe e combo). `--hud-l/-r/-b` somam a
 * área segura do aparelho (notch em celular deitado) à margem. Os botões de
 * toque (touchControls) vivem dentro de #hud e leem as mesmas variáveis.
 */
export const HUD_CSS = `
#hud {
  --hud-margin: 12px;
  --hud-xp-h: 22px;
  --hud-top: calc(var(--hud-xp-h) + var(--hud-margin));
  --hud-center-top: var(--hud-top);
  --hud-l: max(var(--hud-margin), env(safe-area-inset-left, 0px));
  --hud-r: max(var(--hud-margin), env(safe-area-inset-right, 0px));
  --hud-b: max(var(--hud-margin), env(safe-area-inset-bottom, 0px));
  --hud-under-timer: 78px;   /* altura do relógio + folga: linha do chefe/combo */
  --hud-boss-h: 54px;        /* altura da tarja do chefe + folga: o combo desce isso */
  --hud-clock-h: 70px;       /* altura do mini-placar + folga: onde nascem os avisos */
  --hud-combo-size: 30px;
  font-weight: 500;
}
/* Texto que existe só para leitores de tela e para o textContent. */
.hud-sr {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

/* Papelzinho colado com fita crepe (contrato, maldição, placar, avisos):
   papel engordurado, contorno de pincel e cor fora de registro. */
#hud .hud-paper {
  position: relative;
  padding: 12px 12px 8px;
  color: var(--ui-text);
  background: var(--ui-grime), var(--ui-panel);
  border: var(--ui-line) solid var(--ui-edge);
  box-shadow: var(--ui-off) var(--ui-yellow);
  border-radius: var(--ui-wobble);
}
#hud .hud-paper::before { /* o pedaço de fita que segura o papel */
${TAPE_PIECE_DECLARATIONS}}

/* --- XP: cartela de bingo de ponta a ponta no topo + placa da rodada. ---
   UMA barra em scaleX por baixo e uma máscara de casas por cima: a tinta só
   aparece pelos furos, então as bolinhas vão sendo "marcadas" sem nenhum nó
   por casa. */
.hud-xp {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  display: flex;
  align-items: flex-start;
}
.hud-sep { display: none; } /* só para o textContent */
/* Placa da rodada: mais alta que a cartela, pendurada na ponta. */
.hud-level {
  flex: none;
  box-sizing: border-box;
  height: calc(var(--hud-xp-h) + 8px);
  padding: 0 16px 0 max(12px, env(safe-area-inset-left, 0px));
  display: flex;
  align-items: center;
  gap: 0.3em;
  background: var(--ui-yellow);
  color: var(--ui-ink);
  font-size: 21px;
  font-weight: 700;
  line-height: 1;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  clip-path: polygon(0 0, 100% 0, 100% calc(100% - 8px), calc(100% - 8px) 100%, 0 100%);
  transform-origin: left top;
}
.hud-level::before {
  content: 'RODADA';
  content: 'RODADA' / '';
}
.hud-xp-track {
  position: relative;
  flex: 1;
  height: var(--hud-xp-h);
  margin-left: -8px; /* entra sob o chanfro da placa */
  background: var(--ui-panel-2); /* casa ainda não marcada */
  border-bottom: 2px solid var(--ui-edge);
  box-sizing: border-box;
  overflow: hidden;
}
.hud-xp-fill {
  position: absolute;
  inset: 0;
  background: var(--ui-blue); /* caneta marcando a cartela */
  transform-origin: left center;
  transform: scaleX(0);
  transition: transform 200ms ease-out;
}
/* A cartela: uma casa quadrada a cada --hud-xp-h, com o risco da divisória e
   uma bolinha furada no meio (o furo deixa ver a barra de baixo). */
.hud-xp-track::after {
  --hud-cell-hole: calc(var(--hud-xp-h) * 0.3);
  content: '';
  position: absolute;
  inset: 0;
  background:
    linear-gradient(90deg, var(--ui-edge) 0 1.5px, transparent 1.5px)
      0 0 / var(--hud-xp-h) 100%,
    radial-gradient(circle at 50% 50%,
      transparent 0 var(--hud-cell-hole),
      var(--ui-edge) var(--hud-cell-hole) calc(var(--hud-cell-hole) + 1.5px),
      var(--ui-panel) calc(var(--hud-cell-hole) + 1.5px))
      0 0 / var(--hud-xp-h) 100%;
  pointer-events: none;
}
.hud-xp-flash,
.hud-bar-flash {
  position: absolute;
  inset: 0;
  background: var(--ui-panel-hover);
  opacity: 0;
  pointer-events: none;
}
/* "4/12 XP": etiqueta preta no meio da cartela (por cima das casas). */
.hud-xp-text {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 50%;
  transform: translateX(-50%);
  z-index: 1;
  display: grid;
  place-items: center;
  padding: 0 10px;
  background: var(--ui-led-bg);
  color: var(--ui-chalk);
  font-size: 14px;
  font-weight: 700;
  line-height: 1;
  letter-spacing: 0.05em;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

/* --- Coluna esquerda: senha do jogador (vida) + contrato + maldições. --- */
.hud-left {
  position: absolute;
  top: var(--hud-top);
  left: var(--hud-l);
  width: 244px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
/* Vida = SENHA de fila de repartição: papel térmico destacado da bobina
   (picote em cima e embaixo), número grande = vida atual. */
#hud .hud-senha {
  position: relative;
  padding: ${7 + SENHA_PICOTE_PX}px 12px ${5 + SENHA_PICOTE_PX}px;
  color: var(--ui-text);
  background: var(--ui-cup-ring) 88% 82% / 38px 38px no-repeat, var(--ui-grime), var(--ui-thermal);
  border: 0 solid var(--ui-edge);
  border-width: 0 var(--ui-line);
  clip-path: ${picoteClipPath(SENHA_TEETH, SENHA_PICOTE_PX)};
  rotate: -1.2deg;
}
#hud .hud-senha::after { /* rodapé da senha */
  content: 'AGUARDE SER CHAMADO';
  content: 'AGUARDE SER CHAMADO' / '';
  display: block;
  margin-top: 5px;
  padding-top: 3px;
  border-top: 1px dashed var(--ui-edge);
  font-family: var(--ui-mono);
  font-size: 10px;
  font-weight: 600;
  line-height: 1.3;
  letter-spacing: 0.12em;
  text-align: center;
  color: var(--ui-text-dim);
  white-space: nowrap;
}
.hud-name-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-bottom: 3px;
  border-bottom: 1px dashed var(--ui-edge);
  text-align: left;
  white-space: nowrap;
}
.hud-char {
  flex: 0 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: 18px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  line-height: 1.1;
}
.hud-map {
  flex: 1 1 0;
  min-width: 0;
  font-size: 12px;
  color: var(--ui-text-dim);
  text-transform: uppercase;
  text-align: right;
  overflow: hidden;
  text-overflow: ellipsis;
}
.hud-map[hidden], .hud-low-flag[hidden] { display: none; }
.hud-senha-row {
  display: flex;
  align-items: baseline;
  gap: 6px;
  margin-top: 4px;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.hud-senha-row::before {
  content: 'SENHA Nº';
  content: 'SENHA Nº' / '';
  font-family: var(--ui-mono);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.06em;
  color: var(--ui-text-dim);
}
.hud-senha-num {
  font-size: 38px;
  font-weight: 700;
  line-height: 0.95;
  letter-spacing: 0.05em;
}
.hud-senha-max {
  font-size: 14px;
  font-weight: 600;
  color: var(--ui-text-dim);
}
/* Vida baixa por FORMA, não só cor: carimbo torto no lugar do nome do mapa,
   rodapé que muda de aviso e as laterais da senha em vermelho. */
.hud-low-flag {
  flex: none;
  margin-left: auto;
  padding: 0 7px 1px;
  border: 2px solid var(--ui-danger);
  border-radius: 3px;
  box-shadow: inset 0 0 0 1px var(--ui-thermal), inset 0 0 0 2px var(--ui-danger);
  color: var(--ui-danger);
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 0.06em;
  line-height: 1.2;
  rotate: -4deg;
  animation: hud-low-blink 0.8s steps(2) infinite;
}
@keyframes hud-low-blink {
  50% { opacity: 0.55; }
}
#hud .hud-senha.low { border-color: var(--ui-danger); }
#hud .hud-senha.low::after {
  content: 'GUICHÊ FECHANDO';
  content: 'GUICHÊ FECHANDO' / '';
  color: var(--ui-danger);
}

.hud-bar {
  position: relative;
  box-sizing: border-box;
  height: 14px;
  margin-top: 4px;
  background: var(--ui-led-bg);
  border: 2px solid var(--ui-edge);
  overflow: hidden;
}
.hud-bar-fill,
.hud-bar-ghost {
  position: absolute;
  inset: 0;
  background: var(--ui-green);
  transform-origin: left center;
  transform: scaleX(1);
}
/* Fantasma do dano: fica para trás e escorre (o JS segura e drena). Laranja:
   distinto do verde da vida E do vermelho da vida baixa. */
.hud-bar-ghost { background: var(--ui-crit); }
/* Vida baixa: barra vermelha pulsando (steps: pisca seco, não fade). */
.hud-senha.low .hud-bar-fill {
  background: var(--ui-danger);
  animation: hud-hp-pulse 0.8s steps(2) infinite;
}
@keyframes hud-hp-pulse {
  50% { opacity: 0.55; }
}

/* --- Relógio da run: topo-centro, plaquinha preta de giz pintada à mão
   (destaque de 2026-11-24). min-width segura o layout se a fonte não tiver
   tabular-nums completo. --- */
#hud .hud-timer {
  position: absolute;
  top: var(--hud-center-top);
  left: 50%;
  transform: translateX(-50%);
  rotate: 1.2deg;
  padding: 6px 20px 4px;
  min-width: 96px;
  background: var(--ui-chalk-dust), var(--ui-led-bg);
  color: var(--ui-led);
  border: var(--ui-line) solid var(--ui-edge);
  border-radius: var(--ui-wobble);
  /* moldura riscada a giz por dentro + sombra fora de registro */
  box-shadow: inset 0 0 0 2px var(--ui-chalk), var(--ui-off) var(--ui-yellow-deep);
  font-size: 38px;
  font-weight: 700;
  line-height: 1.05;
  font-variant-numeric: tabular-nums;
  text-align: center;
}
#hud .hud-timer::before {
  content: 'EXPEDIENTE';
  content: 'EXPEDIENTE' / '';
  display: block;
  font-size: 11px;
  font-weight: 600;
  line-height: 1.1;
  letter-spacing: 0.16em;
  color: var(--ui-chalk);
}

/* --- Coluna direita: mini-placar (vivos, bananas, figurinhas) + avisos. --- */
.hud-right {
  position: absolute;
  top: var(--hud-top);
  right: var(--hud-r);
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 10px;
}
/* Papel de boteco com o halo do copo; as bananas vão em etiqueta preta de preço. */
#hud .hud-clock {
  display: flex;
  align-items: stretch;
  gap: 6px;
  padding: 10px 8px 7px;
  background: var(--ui-cup-ring) 14% 60% / 40px 40px no-repeat, var(--ui-grime), var(--ui-panel);
  box-shadow: var(--ui-off) var(--ui-blue);
  rotate: 0.9deg;
  text-align: center;
}
.hud-stat {
  display: flex;
  flex-direction: column;
  justify-content: center;
  padding: 0 8px;
  font-size: 24px;
  font-weight: 700;
  line-height: 1.05;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.hud-stat[hidden] { display: none; }
.hud-stat-num { font-size: 24px; }
.hud-stat-label {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--ui-text-dim);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
/* Bananas e figurinhas: a recompensa — giz amarelo em etiqueta preta. */
.hud-bananas {
  padding: 2px 10px;
  background: var(--ui-led-bg);
  color: var(--ui-led);
  border-radius: 3px;
}

/* --- Chefe: TARJA de programa policial sob o relógio — selo vermelho
   "URGENTE" (mini-chefe: selo amarelo "PLANTÃO"), nome em caixa alta e a
   barra de vida colada embaixo. --- */
#hud .hud-boss {
  position: absolute;
  top: calc(var(--hud-center-top) + var(--hud-under-timer));
  left: 50%;
  transform: translateX(-50%);
  rotate: -0.6deg;
  width: min(460px, 56vw);
}
#hud .hud-boss[hidden] { display: none; }
.hud-boss-strap {
  display: flex;
  align-items: stretch;
  background: var(--ui-led-bg);
  border: var(--ui-line) solid var(--ui-edge);
  border-bottom: 0;
}
.hud-boss-tag {
  flex: none;
  display: grid;
  place-items: center;
  padding: 2px 12px;
  background: var(--ui-danger);
  color: var(--ui-danger-ink);
  font-size: 17px;
  font-weight: 700;
  letter-spacing: 0.08em;
  line-height: 1.2;
}
.hud-boss[data-rank='mini'] .hud-boss-tag {
  background: var(--ui-yellow);
  color: var(--ui-ink);
}
.hud-boss-name {
  flex: 1;
  min-width: 0;
  padding: 3px 10px 2px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-align: left;
  font-size: 17px;
  font-weight: 700;
  line-height: 1.2;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--ui-chalk);
}
.hud-boss-bar {
  height: 12px;
  background: var(--ui-led-bg);
  border: var(--ui-line) solid var(--ui-edge);
}
.hud-boss-fill {
  width: 100%;
  height: 100%;
  background: var(--ui-danger);
  transform-origin: left center;
}

/* --- Contrato do orelhão: papel colado sob a senha, com a barra do prazo. --- */
#hud .hud-contract {
  padding: 9px 10px 8px;
  box-shadow: var(--ui-off) var(--ui-blue);
  rotate: 0.7deg;
  font-size: 14px;
  font-weight: 700;
  white-space: nowrap;
}
#hud .hud-contract[hidden] { display: none; }
#hud .hud-curse {
  box-shadow: var(--ui-off) var(--ui-purple);
  rotate: -0.5deg;
  white-space: normal;
  max-width: 300px;
}
#hud .hud-curse .hud-contract-fill { background: var(--ui-chalk); }
#hud .hud-dash .hud-skill-icon { font-size: 26px; }
/* Arma de run: topo vermelho (as passivas têm topo amarelo). */
#hud .hud-passive-weapon { border-top-color: var(--ui-red); }
.hud-passive-relic { box-shadow: inset 0 -3px 0 var(--ui-yellow); }
.hud-passive-evolution { box-shadow: inset 0 -3px 0 var(--ui-crit); }
.hud-contract-bar { margin-top: 4px; height: 4px; background: var(--ui-shade); }
.hud-contract-fill {
  width: 100%;
  height: 100%;
  background: var(--ui-yellow);
  transform-origin: left center;
}

/* --- Combo: contador sob o relógio + bordão dos marcos (2026-12-03).
   Só transform/opacity nas animações (regra da HUD: nada de filter).
   O destaque CRESCE com o combo: data-tier sobe um degrau por marco. --- */
.hud-combo {
  position: absolute;
  top: calc(var(--hud-center-top) + var(--hud-under-timer));
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: baseline;
  gap: 6px;
  padding: 2px 12px 6px;
  color: var(--ui-red);
  text-shadow: 2px 2px 0 var(--ui-ink);
  white-space: nowrap;
}
.hud-combo[hidden] { display: none; }
/* Com o chefe vivo a tarja dele ocupa esta linha: o combo desce um andar. */
#hud.hud-boss-on .hud-combo {
  top: calc(var(--hud-center-top) + var(--hud-under-timer) + var(--hud-boss-h));
}
.hud-combo-label { font-size: 12px; font-weight: 600; letter-spacing: 0.08em; }
.hud-combo-count {
  display: inline-block; /* transform do pop não vale em inline */
  font-size: var(--hud-combo-size);
  font-weight: 700;
  font-style: italic;
  font-variant-numeric: tabular-nums;
  line-height: 1;
  transform-origin: center bottom;
}
.hud-combo[data-tier='1'] .hud-combo-count { font-size: calc(var(--hud-combo-size) * 1.2); }
.hud-combo[data-tier='2'] .hud-combo-count { font-size: calc(var(--hud-combo-size) * 1.4); }
.hud-combo[data-tier='3'] .hud-combo-count { font-size: calc(var(--hud-combo-size) * 1.6); }
.hud-combo[data-tier='4'] .hud-combo-count { font-size: calc(var(--hud-combo-size) * 1.8); }
/* Do 2º marco em diante o contador "esquenta" (cor + inclinação = forma). */
.hud-combo[data-tier='2'] .hud-combo-count,
.hud-combo[data-tier='3'] .hud-combo-count { color: var(--ui-crit); }
.hud-combo[data-tier='4'] .hud-combo-count { color: var(--ui-danger-ink); }
.hud-combo[data-tier='3'] .hud-combo-fill,
.hud-combo[data-tier='4'] .hud-combo-fill { background: var(--ui-crit); }
.hud-combo-bar {
  position: absolute;
  left: 10px;
  right: 10px;
  bottom: 0;
  height: 4px;
  background: var(--ui-shade);
}
.hud-combo-fill {
  width: 100%;
  height: 100%;
  background: var(--ui-yellow);
  transform-origin: left center;
}
/* Bordão = PLAQUINHA DE OFERTA do carro de som: cartolina amarela torta, letra
   de cartazista. Sem a classe .on ("Reduzir efeitos") ela aparece parada. */
.hud-shout {
  position: absolute;
  top: max(26%, 190px);
  left: 50%;
  transform: translateX(-50%) rotate(-3deg);
  padding: 2px 22px 4px;
  font-size: clamp(28px, 5.6vw, 64px);
  font-weight: 700;
  line-height: 1.1;
  letter-spacing: 0.03em;
  color: var(--ui-ink);
  background: var(--ui-grime), var(--ui-yellow);
  border: var(--ui-line) solid var(--ui-edge);
  border-radius: var(--ui-wobble);
  box-shadow: var(--ui-off) var(--ui-red);
  white-space: nowrap;
}
.hud-shout[hidden] { display: none; }
/* Com o chefe vivo o combo está um andar abaixo: a plaquinha desce junto. */
#hud.hud-boss-on .hud-shout { top: max(26%, 236px); }
.hud-shout.on { animation: hud-shout-pop 1100ms cubic-bezier(0.2, 0.8, 0.2, 1) both; }
@keyframes hud-shout-pop {
  0% { transform: translateX(-50%) scale(0.4) rotate(-6deg); opacity: 0; }
  14% { transform: translateX(-50%) scale(1.18) rotate(-3deg); opacity: 1; }
  28% { transform: translateX(-50%) scale(1) rotate(-3deg); opacity: 1; }
  80% { transform: translateX(-50%) scale(1) rotate(-3deg); opacity: 1; }
  100% { transform: translateX(-50%) scale(1.06) rotate(-3deg); opacity: 0; }
}

/* --- Avisos (toasts): plaquinhas de oferta empilhadas sob o mini-placar,
   cada uma colada meio torta para um lado. Texto longo quebra de linha em vez
   de invadir o centro da tela: a largura máxima para antes da coluna do
   relógio/combo, e com o chefe vivo a pilha desce para baixo da tarja. --- */
.hud-toasts {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 9px;
}
#hud.hud-boss-on .hud-toasts {
  margin-top: calc(var(--hud-center-top) - var(--hud-top) + var(--hud-under-timer)
    + var(--hud-boss-h) - var(--hud-clock-h));
}
#hud .hud-toast {
  box-sizing: border-box;
  max-width: min(330px, calc(50vw - 100px));
  padding: 9px 12px 6px;
  font-size: 15px;
  font-weight: 600;
  line-height: 1.25;
  text-align: right;
  background: var(--ui-grime), var(--ui-yellow);
  box-shadow: var(--ui-off) var(--ui-red);
  rotate: -0.8deg;
  animation: sb-slide-in 220ms cubic-bezier(0.2, 0.8, 0.2, 1);
}
#hud .hud-toast:nth-child(even) { rotate: 0.7deg; }
#hud .hud-toast::before { left: auto; right: 18px; rotate: 4deg; }

/* --- Kit: escudo da habilidade + escudinhos das passivas --- */
.hud-kit {
  position: absolute;
  left: var(--hud-l);
  bottom: var(--hud-b);
  display: flex;
  align-items: flex-end;
  gap: 12px;
}
/* Escudo do clube: painel com ponta de escudo embaixo (sem chanfro padrão). */
#hud .hud-skill {
  position: relative;
  width: 64px;
  padding: 10px 6px 12px;
  color: var(--ui-text);
  background: var(--ui-grime), var(--ui-panel);
  border: var(--ui-line) solid var(--ui-edge);
  clip-path: polygon(0 0, 100% 0, 100% calc(100% - 10px), 50% 100%, 0 calc(100% - 10px));
  text-align: center;
}
#hud .hud-skill::before { /* fita zebrada de obra no topo */
  content: '';
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 4px;
  background: var(--ui-stripe);
  pointer-events: none;
}
.hud-skill-icon { font-size: 32px; line-height: 1.15; }
.hud-skill-label {
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  border-top: 1px solid var(--ui-edge);
  margin-top: 3px;
  padding-top: 2px;
}
/* Véu da recarga: drena de cima para baixo até liberar o golpe. */
.hud-skill-cd {
  position: absolute;
  inset: 0;
  background: var(--ui-shade);
  transform-origin: center bottom;
  transform: scaleY(0);
}

/* Vagas da build: armas em cima, passivas embaixo; sempre 6 casas por
   fileira — liberadas (vazias ou ocupadas) e trancadas (cadeado). */
.hud-build {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.hud-build-row {
  display: flex;
  align-items: flex-end;
  gap: 6px;
}
.hud-build-row[hidden] { display: none; }
.hud-build-track {
  display: flex;
  align-items: flex-end;
  gap: 5px;
}
#hud .hud-slot-empty {
  border-style: dashed;
  border-top-style: solid;
  opacity: 0.45;
  animation: none;
}
.hud-slot-empty .hud-passive-icon { filter: grayscale(1); }
/* Vaga trancada: menor e apagada — existe, mas é da Loja de Talentos. */
#hud .hud-slot-locked {
  width: 24px;
  height: 28px;
  padding-bottom: 3px;
  border: var(--ui-line) dotted var(--ui-edge);
  background: var(--ui-shade);
  font-size: 10px;
  opacity: 0.6;
  filter: grayscale(1);
  animation: none;
}
/* Relíquias e fusões: fila à parte, não ocupam vaga. */
.hud-extras {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 7px;
  max-width: min(30vw, 300px);
}
/* Escudinho de passiva (ex-adesivo redondo): mesma ponta de escudo. */
.hud-passive {
  position: relative;
  width: 36px;
  height: 40px;
  display: grid;
  place-items: center;
  padding-bottom: 4px;
  background: var(--ui-panel);
  border: var(--ui-line) solid var(--ui-edge);
  border-top: 3px solid var(--ui-yellow);
  clip-path: polygon(0 0, 100% 0, 100% calc(100% - 9px), 50% 100%, 0 calc(100% - 9px));
  animation: hud-passive-in 0.25s cubic-bezier(0.22, 1.4, 0.36, 1) both;
}
.hud-passive-icon { font-size: 18px; line-height: 1; }
/* Contador de stacks: badge LED (fica FORA do clip? não — dentro do escudo). */
.hud-passive-count {
  position: absolute;
  top: 2px;
  right: 0;
  padding: 0 4px 1px;
  background: var(--ui-led-bg);
  color: var(--ui-led);
  font-size: 11px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
.hud-passive-count[hidden] { display: none; }
@keyframes hud-passive-in {
  from { scale: 0; }
  to { scale: 1; }
}

/* --- Instrumentação (FPS, ms): OCULTA por padrão — aparece com ?debug=1 ou
   F3 (classe .hud-debug na camada). Discreta, mono, fora do caminho do olho. */
.hud-perf {
  display: none;
  position: absolute;
  right: var(--hud-r);
  bottom: var(--hud-b);
  padding: 2px 6px;
  font-family: var(--ui-mono);
  font-size: 11px;
  text-align: right;
  color: var(--ui-chalk);
  background: var(--ui-shade);
}
#hud.hud-debug .hud-perf { display: block; }

/* Tela de toque: o canto superior direito é do botão de pausa e o inferior
   direito é do PULO (touchControls) — o placar e a instrumentação abrem espaço. */
@media (pointer: coarse) {
  .hud-right { right: calc(var(--hud-r) + 58px); }
  #hud .hud-toast { max-width: min(330px, calc(50vw - 158px)); }
  .hud-perf { right: auto; left: 50%; transform: translateX(-50%); }
}

/* Janela estreita ou baixa: tudo encolhe e cola mais na borda; os rótulos de
   cenário (rodapé da senha, "EXPEDIENTE") saem para sobrar espaço ao estado.
   (reduced-motion vem do bloco global do screenTheme.) */
@media ${MEDIA_COMPACT} {
  #hud {
    --hud-margin: 8px;
    --hud-xp-h: 16px;
    --hud-under-timer: 50px;
    --hud-boss-h: 44px;
    --hud-clock-h: 59px;
    --hud-combo-size: 22px;
  }
  .hud-level { font-size: 15px; height: calc(var(--hud-xp-h) + 6px); padding-right: 14px; }
  .hud-xp-text { font-size: 12px; padding: 0 8px; }
  .hud-left { width: 178px; gap: 9px; }
  #hud .hud-senha { padding: ${4 + SENHA_PICOTE_PX}px 9px ${4 + SENHA_PICOTE_PX}px; }
  #hud .hud-senha::after { display: none; }
  #hud .hud-char { font-size: 14px; }
  .hud-map { font-size: 11px; }
  .hud-low-flag { font-size: 11px; padding: 0 5px 1px; }
  .hud-senha-row { margin-top: 3px; gap: 4px; }
  .hud-senha-row::before { font-size: 9.5px; }
  .hud-senha-num { font-size: 28px; }
  .hud-senha-max { font-size: 12px; }
  .hud-bar { height: 12px; }
  #hud .hud-timer { font-size: 26px; padding: 6px 14px 4px; min-width: 68px; }
  #hud .hud-timer::before { display: none; }
  #hud .hud-clock { padding: 8px 5px 5px; gap: 4px; }
  .hud-stat { padding: 0 5px; font-size: 18px; }
  .hud-stat-num { font-size: 18px; }
  .hud-stat-label { font-size: 10.5px; }
  .hud-bananas { padding: 1px 7px; }
  #hud .hud-skill { width: 52px; }
  #hud .hud-skill-icon { font-size: 24px; }
  #hud .hud-passive { width: 30px; height: 33px; }
  #hud .hud-passive-icon { font-size: 15px; }
  #hud .hud-slot-locked { width: 20px; height: 24px; font-size: 9px; }
  #hud .hud-boss { width: min(300px, 44vw); }
  .hud-boss-tag { font-size: 13px; padding: 1px 8px; }
  .hud-boss-name { font-size: 13px; padding: 2px 8px 1px; }
  .hud-boss-bar { height: 8px; }
  #hud .hud-contract { font-size: 12px; }
  .hud-shout { top: max(30%, 124px); padding: 1px 14px 3px; font-size: clamp(24px, 4.6vw, 40px); }
  #hud.hud-boss-on .hud-shout { top: max(30%, 160px); }
  #hud .hud-toast { font-size: 12.5px; }
}
/* Retrato estreito (celular em pé): o relógio cede o centro — senha e placar
   não cabem ao lado dele; a coluna do centro desce a altura da senha compacta
   (~84px) mais a folga, e a tarja do chefe ganha largura para o nome caber. */
@media (max-width: 520px) {
  #hud { --hud-center-top: calc(var(--hud-top) + 94px); }
  .hud-left { width: min(178px, 46vw); }
  #hud .hud-boss { width: min(300px, 70vw); }
  /* Os avisos viram uma coluna estreita à direita do relógio. */
  #hud .hud-toast { max-width: calc(50vw - 55px); }
  .hud-shout, #hud.hud-boss-on .hud-shout { top: max(36%, 270px); }
}
/* Celular em pé COM botões de dedo (2026-12-03): as vagas da build e a fila
   de relíquias cresciam para a direita e entravam embaixo de ESQUIVA/PULO.
   Sobem para as linhas de cima (wrap invertido) e usam a largura inteira; o vão vertical
   livra o topo do botão de pulo (24 + 76 px). */
@media (pointer: coarse) and (max-width: 520px) {
  .hud-kit { right: var(--hud-r); flex-wrap: wrap-reverse; row-gap: 26px; }
  /* Abaixo do botão de pausa a coluna dos avisos pode ir até a borda. */
  .hud-toasts { margin-right: -58px; }
  .hud-build, .hud-extras { flex-basis: 100%; max-width: none; }
}
`;
