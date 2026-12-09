import { MEDIA_COMPACT } from './screens/screenTheme';

/**
 * Estilo da HUD (cores vêm dos tokens em :root — src/theme/tokens.ts). A
 * receita do painel é a do .sb-panel do tema, recriada aqui SEM drop-shadow:
 * as barras repintam por frame e o filter re-rasterizaria o painel todo.
 *
 * Geometria: `--hud-xp-h` é a altura da barra de XP; todo painel do topo
 * nasce em `--hud-top` (abaixo dela). `--hud-l/-r/-b` somam a área segura do
 * aparelho (notch em celular deitado) à margem. Os botões de toque
 * (touchControls) vivem dentro de #hud e leem as mesmas variáveis.
 */
export const HUD_CSS = `
#hud {
  --hud-margin: 12px;
  --hud-xp-h: 22px;
  --hud-top: calc(var(--hud-xp-h) + var(--hud-margin));
  --hud-l: max(var(--hud-margin), env(safe-area-inset-left, 0px));
  --hud-r: max(var(--hud-margin), env(safe-area-inset-right, 0px));
  --hud-b: max(var(--hud-margin), env(safe-area-inset-bottom, 0px));
  --hud-under-timer: 64px;   /* distância do topo até a linha sob o cronômetro */
  --hud-combo-size: 30px;
  font-weight: 500;
}

/* Painel de placar da HUD (mesma linguagem dos .sb-panel, sem sombra). */
#hud .hud-paper {
  position: relative;
  padding: 12px 12px 8px; /* topo maior: a fita BR ocupa 4px */
  color: var(--ui-text);
  background: var(--ui-panel);
  border: var(--ui-line) solid var(--ui-edge);
  box-shadow: var(--ui-off) var(--ui-yellow);
  border-radius: var(--ui-wobble);
}
#hud .hud-paper::before { /* fita BR no topo (ex-grampo) */
  content: '';
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 4px;
  background: var(--ui-stripe);
  pointer-events: none;
}

/* --- Barra de XP: de ponta a ponta no topo, com a placa do nível. --- */
.hud-xp {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  display: flex;
  align-items: flex-start;
}
.hud-sep { display: none; } /* só para o textContent */
/* Placa LED do nível: mais alta que a barra — pendura como placa de 4º árbitro. */
.hud-level {
  flex: none;
  box-sizing: border-box;
  height: calc(var(--hud-xp-h) + 8px);
  padding: 0 16px 0 max(12px, env(safe-area-inset-left, 0px));
  display: grid;
  place-items: center;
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
.hud-xp-track {
  position: relative;
  flex: 1;
  height: var(--hud-xp-h);
  margin-left: -8px; /* entra sob o chanfro da placa */
  background: var(--ui-bg-1);
  border-bottom: 2px solid var(--ui-edge);
  box-sizing: border-box;
  overflow: hidden;
}
.hud-xp-fill {
  position: absolute;
  inset: 0;
  background: linear-gradient(180deg, var(--ui-yellow) 0%, var(--ui-yellow) 55%, var(--ui-yellow-deep) 100%);
  transform-origin: left center;
  transform: scaleX(0);
  transition: transform 200ms ease-out;
}
/* Marcas de décimos por cima do enchimento: régua de placar. */
.hud-xp-track::after {
  content: '';
  position: absolute;
  inset: 0;
  background: repeating-linear-gradient(90deg,
    transparent 0 calc(10% - 2px), rgba(120, 150, 190, 0.35) calc(10% - 2px) 10%);
  pointer-events: none;
}
.hud-xp-flash,
.hud-bar-flash {
  position: absolute;
  inset: 0;
  background: #fff;
  opacity: 0;
  pointer-events: none;
}
.hud-xp-text {
  position: absolute;
  inset: 0;
  z-index: 1;
  display: grid;
  place-items: center;
  font-size: 14px;
  font-weight: 700;
  line-height: 1;
  letter-spacing: 0.05em;
  font-variant-numeric: tabular-nums;
  color: #fff;
  -webkit-text-stroke: 3px rgba(10, 15, 20, 0.92);
  paint-order: stroke fill;
  white-space: nowrap;
}

/* --- Coluna esquerda: crachá do jogador (vida) + contrato do orelhão. --- */
.hud-left {
  position: absolute;
  top: var(--hud-top);
  left: var(--hud-l);
  width: 244px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
#hud .hud-badge { box-shadow: var(--ui-off) var(--ui-green); }
.hud-name-row {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 6px;
  text-align: left;
  white-space: nowrap;
  overflow: hidden;
}
.hud-char {
  font-size: 18px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  line-height: 1.1;
}
.hud-map {
  font-size: 12px;
  color: var(--ui-text-dim);
  text-transform: uppercase;
  overflow: hidden;
  text-overflow: ellipsis;
}
.hud-map[hidden], .hud-low-flag[hidden] { display: none; }
/* Vida baixa: flâmula vermelha no crachá (forma + texto, não só cor). */
.hud-low-flag {
  margin-left: auto;
  align-self: center;
  padding: 2px 16px 2px 8px;
  background: var(--ui-danger);
  color: var(--ui-danger-ink);
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.05em;
  clip-path: polygon(0 0, calc(100% - 10px) 0, 100% 50%, calc(100% - 10px) 100%, 0 100%);
  animation: hud-low-blink 0.8s steps(2) infinite;
}
@keyframes hud-low-blink {
  50% { opacity: 0.55; }
}
#hud .hud-badge.low { box-shadow: var(--ui-off) var(--ui-danger); }

.hud-bar {
  position: relative;
  height: 24px;
  margin-top: 4px;
  background: var(--ui-led-bg);
  border: var(--ui-line) solid var(--ui-edge);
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
.hud-bar-text {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  font-size: 15px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: #fff;
  -webkit-text-stroke: 3px rgba(10, 15, 20, 0.85);
  paint-order: stroke fill;
  white-space: nowrap;
}
/* Vida baixa: cartão vermelho pulsando (steps: estética de placar, não fade). */
.hud-badge.low .hud-bar-fill {
  background: var(--ui-danger);
  animation: hud-hp-pulse 0.8s steps(2) infinite;
}
@keyframes hud-hp-pulse {
  50% { opacity: 0.55; }
}

/* --- Cronômetro da partida: topo-centro, visor LED (destaque de 2026-11-24).
   min-width segura o layout se a fonte não tiver tabular-nums completo. --- */
#hud .hud-timer {
  position: absolute;
  top: var(--hud-top);
  left: 50%;
  transform: translateX(-50%);
  padding: 10px 22px 6px;
  min-width: 96px;
  background: var(--ui-led-bg);
  color: var(--ui-led);
  font-size: 38px;
  font-weight: 700;
  line-height: 1.05;
  font-variant-numeric: tabular-nums;
  text-align: center;
}

/* --- Coluna direita: mini-placar (vivos, bananas, figurinhas) + toasts. --- */
.hud-right {
  position: absolute;
  top: var(--hud-top);
  right: var(--hud-r);
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
}
/* Células lado a lado, separadas por aresta — como colunas de uma tabela. */
#hud .hud-clock {
  display: flex;
  align-items: stretch;
  padding: 10px 4px 7px;
  box-shadow: var(--ui-off) var(--ui-blue);
  text-align: center;
}
.hud-stat {
  display: flex;
  flex-direction: column;
  justify-content: center;
  padding: 0 12px;
  font-size: 24px;
  font-weight: 700;
  line-height: 1.05;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.hud-stat[hidden] { display: none; }
.hud-stat + .hud-stat { box-shadow: var(--ui-off) var(--ui-edge); }
.hud-stat-num { font-size: 24px; }
.hud-stat-label {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--ui-text-dim);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
/* Bananas: a recompensa — número em amarelo de placar. */
.hud-bananas { color: var(--ui-led); }

/* --- Chefe: nome e barra de vida sob o cronômetro. --- */
#hud .hud-boss {
  position: absolute;
  top: calc(var(--hud-top) + var(--hud-under-timer));
  left: 50%;
  transform: translateX(-50%);
  width: min(460px, 56vw);
  text-align: center;
}
#hud .hud-boss[hidden] { display: none; }
.hud-boss-name {
  font-size: 17px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: #fff;
  -webkit-text-stroke: 3px rgba(12, 17, 24, 0.9);
  paint-order: stroke fill;
}
.hud-boss-bar {
  margin-top: 2px;
  height: 12px;
  background: rgba(0, 0, 0, 0.6);
  border: var(--ui-line) solid var(--ui-edge);
}
.hud-boss-fill {
  width: 100%;
  height: 100%;
  background: var(--ui-danger);
  transform-origin: left center;
}

/* --- Contrato do orelhão: faixa sob o crachá, com a barra do prazo. --- */
#hud .hud-contract {
  padding: 9px 10px 8px;
  box-shadow: var(--ui-off) var(--ui-blue);
  font-size: 14px;
  font-weight: 700;
  white-space: nowrap;
}
#hud .hud-contract[hidden] { display: none; }
#hud .hud-curse { box-shadow: var(--ui-off) #8e44ad; white-space: normal; max-width: 300px; }
#hud .hud-curse .hud-contract-fill { background: #b56fe0; }
#hud .hud-dash .hud-skill-icon { font-size: 26px; }
/* Arma de run: topo vermelho (as passivas têm topo amarelo). */
#hud .hud-passive-weapon { border-top-color: #d62828; }
.hud-passive-relic { box-shadow: inset 0 -3px 0 var(--ui-yellow); }
.hud-passive-evolution { box-shadow: inset 0 -3px 0 var(--ui-crit); }
.hud-contract-bar { margin-top: 4px; height: 4px; background: rgba(0, 0, 0, 0.45); }
.hud-contract-fill {
  width: 100%;
  height: 100%;
  background: var(--ui-yellow);
  transform-origin: left center;
}

/* --- Combo: contador sob o cronômetro + bordão dos marcos (2026-12-03).
   Só transform/opacity nas animações (regra da HUD: nada de filter).
   O destaque CRESCE com o combo: data-tier sobe um degrau por marco. --- */
.hud-combo {
  position: absolute;
  top: calc(var(--hud-top) + var(--hud-under-timer));
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: baseline;
  gap: 6px;
  padding: 2px 12px 6px;
  color: var(--ui-red);
  text-shadow: 2px 2px 0 rgba(0, 0, 0, 0.7);
  white-space: nowrap;
}
.hud-combo[hidden] { display: none; }
/* Com o chefe vivo a barra dele ocupa esta linha: o combo desce um andar. */
#hud.hud-boss-on .hud-combo { top: calc(var(--hud-top) + var(--hud-under-timer) + 42px); }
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
  background: rgba(0, 0, 0, 0.45);
}
.hud-combo-fill {
  width: 100%;
  height: 100%;
  background: var(--ui-yellow);
  transform-origin: left center;
}
.hud-shout {
  position: absolute;
  top: max(26%, 190px);
  left: 50%;
  transform: translateX(-50%);
  font-size: clamp(34px, 7vw, 72px);
  font-weight: 700;
  font-style: italic;
  letter-spacing: 0.03em;
  color: var(--ui-red);
  text-shadow: 3px 3px 0 rgba(0, 0, 0, 0.75);
  white-space: nowrap;
}
.hud-shout[hidden] { display: none; }
.hud-shout.on { animation: hud-shout-pop 1100ms cubic-bezier(0.2, 0.8, 0.2, 1) both; }
@keyframes hud-shout-pop {
  0% { transform: translateX(-50%) scale(0.4) rotate(-6deg); opacity: 0; }
  14% { transform: translateX(-50%) scale(1.18) rotate(-3deg); opacity: 1; }
  28% { transform: translateX(-50%) scale(1) rotate(-3deg); opacity: 1; }
  80% { transform: translateX(-50%) scale(1) rotate(-3deg); opacity: 1; }
  100% { transform: translateX(-50%) scale(1.06) rotate(-3deg); opacity: 0; }
}

/* --- Toasts (figurinha que caiu): pilha curta sob o mini-placar. --- */
.hud-toasts {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 6px;
}
#hud .hud-toast {
  padding: 9px 12px 5px;
  font-size: 15px;
  font-weight: 600;
  white-space: nowrap;
  box-shadow: var(--ui-off) var(--ui-green);
  animation: sb-slide-in 220ms cubic-bezier(0.2, 0.8, 0.2, 1);
}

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
  background: var(--ui-panel);
  border: var(--ui-line) solid var(--ui-edge);
  clip-path: polygon(0 0, 100% 0, 100% calc(100% - 10px), 50% 100%, 0 calc(100% - 10px));
  text-align: center;
}
#hud .hud-skill::before { /* fita BR no topo */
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
  background: rgba(6, 10, 16, 0.6);
  transform-origin: center bottom;
  transform: scaleY(0);
}

/* Pochete: as vagas de arma, sempre visíveis. */
.hud-pouch {
  display: flex;
  align-items: flex-end;
  gap: 5px;
}
.hud-pouch[hidden] { display: none; }
#hud .hud-weapon-empty {
  border-style: dashed;
  border-top-style: solid;
  opacity: 0.45;
  animation: none;
}
.hud-weapon-empty .hud-passive-icon { filter: grayscale(1); }
.hud-passives {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 7px;
  max-width: min(46vw, 420px);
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
  font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
  font-size: 11px;
  text-align: right;
  color: var(--ui-text-dim);
  background: rgba(10, 15, 20, 0.55);
}
#hud.hud-debug .hud-perf { display: block; }

/* Tela de toque: o canto superior direito é do botão de pausa e o inferior
   direito é do PULO (touchControls) — o placar e a instrumentação abrem espaço. */
@media (pointer: coarse) {
  .hud-right { right: calc(var(--hud-r) + 58px); }
  .hud-perf { right: auto; left: 50%; transform: translateX(-50%); }
}

/* Janela estreita ou baixa: tudo encolhe e cola mais na borda.
   (reduced-motion vem do bloco global do screenTheme.) */
@media ${MEDIA_COMPACT} {
  #hud {
    --hud-margin: 8px;
    --hud-xp-h: 16px;
    --hud-under-timer: 44px;
    --hud-combo-size: 22px;
  }
  .hud-level { font-size: 15px; height: calc(var(--hud-xp-h) + 6px); padding-right: 14px; }
  .hud-xp-text { font-size: 12px; }
  .hud-left { width: 178px; }
  #hud .hud-badge { padding: 8px 10px 6px; }
  #hud .hud-char { font-size: 14px; }
  .hud-map { font-size: 11px; }
  .hud-low-flag { font-size: 11px; }
  .hud-bar { height: 20px; }
  .hud-bar-text { font-size: 13px; }
  #hud .hud-timer { font-size: 26px; padding: 7px 14px 4px; min-width: 68px; }
  #hud .hud-clock { padding: 8px 2px 5px; }
  .hud-stat { padding: 0 8px; font-size: 18px; }
  .hud-stat-num { font-size: 18px; }
  .hud-stat-label { font-size: 10.5px; }
  #hud .hud-skill { width: 52px; }
  #hud .hud-skill-icon { font-size: 24px; }
  #hud .hud-passive { width: 30px; height: 33px; }
  #hud .hud-passive-icon { font-size: 15px; }
  #hud .hud-boss { width: min(300px, 44vw); }
  #hud.hud-boss-on .hud-combo { top: calc(var(--hud-top) + var(--hud-under-timer) + 30px); }
  .hud-boss-name { font-size: 13px; }
  .hud-boss-bar { height: 8px; }
  #hud .hud-contract { font-size: 12px; }
  .hud-shout { top: max(30%, 124px); }
  #hud .hud-toast { font-size: 12.5px; }
}
/* Retrato estreito (celular em pé): o cronômetro cede o centro — crachá e
   placar não cabem ao lado dele; os três empilham sem se sobrepor. */
@media (max-width: 520px) {
  .hud-left { width: min(178px, 46vw); }
  #hud .hud-timer { top: calc(var(--hud-top) + 74px); }
  #hud .hud-boss, .hud-combo { top: calc(var(--hud-top) + 74px + var(--hud-under-timer)); }
  #hud.hud-boss-on .hud-combo { top: calc(var(--hud-top) + 104px + var(--hud-under-timer)); }
  .hud-shout { top: max(36%, 250px); }
}
/* Celular em pé COM botões de dedo (2026-12-03): a fileira de passivas
   crescia para a direita e entrava embaixo de ESQUIVA/PULO. Ela sobe para a
   linha de cima (wrap invertido) e usa a largura inteira; o vão vertical
   livra o topo do botão de pulo (24 + 76 px). */
@media (pointer: coarse) and (max-width: 520px) {
  .hud-kit { right: var(--hud-r); flex-wrap: wrap-reverse; row-gap: 26px; }
  .hud-passives { flex-basis: 100%; max-width: none; }
}
`;
