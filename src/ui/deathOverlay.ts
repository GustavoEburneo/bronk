import type { World } from '../sim/world';
import type { AchievementDef, NextGoal } from '../data/achievements';
import type { DeathReport } from '../meta/deathReport';
import type { MasteryStatus } from '../meta/metaStore';
import {
  el,
  injectScreenThemeOnce,
  injectStyleOnce,
  MEDIA_COMPACT,
} from './screens/screenTheme';
import { formatRunTime, percentLabel, plural } from './format';
import type { RunCeremony } from '../meta/runCeremony';
import { setRichText } from './itemArt';

/** O que o fim de run anuncia além dos números do world (vem do recordRun). */
export interface RunCloseout {
  /** Conquistas desbloqueadas por esta run, na ordem da tabela. */
  newAchievements: readonly AchievementDef[];
  /**
   * Resumo para a cerimônia (2026-12-03): saldo antes/depois e figurinhas da
   * run. Ausente = fim de run "seco" (só a súmula), como antes.
   */
  ceremony?: RunCeremony | undefined;
  /** Sem animação (configuração "reduzir efeitos"). */
  instant?: boolean | undefined;
  /** Causa da morte + dica (só quando a run acabou em morte). */
  death?: DeathReport | undefined;
  /** Recordes do mapa batidos nesta run (rótulos prontos). */
  newRecords?: readonly string[] | undefined;
  /** XP de maestria que o personagem ganhou nesta run. */
  mastery?: MasteryCloseout | undefined;
  /** Conquistas mais perto de sair ("próxima meta"). */
  goals?: readonly NextGoal[] | undefined;
}

export interface MasteryCloseout {
  characterName: string;
  xp: number;
  levelsGained: number;
  /** Situação DEPOIS do crédito. */
  status: MasteryStatus;
}

/** "faltam 40 s" / "faltam 2:10" / "faltam 12". */
function remainingText(goal: NextGoal['goal']): string {
  const left = Math.max(0, goal.target - goal.current);
  if (!goal.isTime) return `faltam ${left} (${goal.current}/${goal.target})`;
  return left < 60 ? `faltaram ${left} s nesta run` : `faltaram ${formatRunTime(left)} nesta run`;
}

export interface DeathOverlay {
  readonly visible: boolean;
  show(world: World, closeout?: RunCloseout): void;
  hide(): void;
}

/** Sons da cerimônia: a UI só avisa; quem toca é o integrador. */
export interface DeathOverlayHooks {
  /** Uma figurinha do pacotinho foi revelada. */
  onCardReveal?(): void;
  /** Uma conquista pipocou. */
  onAchievementReveal?(): void;
}

/** Ritmo da cerimônia (ms). Um clique fora dos botões pula tudo. */
const COUNT_MS = 650;
const ROW_STAGGER_MS = 110;
const CARD_STAGGER_MS = 200;
const ACHIEVEMENT_STAGGER_MS = 260;
const SECTION_GAP_MS = 220;

/**
 * Linha da súmula (rótulo | valor). Cada valor numérico conta de 0 até
 * `target`; `format` escreve o texto de um valor parcial.
 */
interface SummaryRow {
  label: string;
  target: number;
  format(value: number): string;
}

/** Peça revelada pela cerimônia: aparece em `at` ms, com som opcional. */
interface Reveal {
  node: HTMLElement;
  at: number;
  sound?: (() => void) | undefined;
}

/** Célula que conta até o valor final da linha, a partir de `at` ms. */
interface Counter {
  cell: HTMLElement;
  row: SummaryRow;
  at: number;
}

/**
 * Roteiro da cerimônia, preenchido enquanto o DOM é montado. `cursor` é o
 * relógio (ms): cada bloco avança o cursor e agenda as próprias peças nele.
 */
interface CeremonyPlan {
  reveals: Reveal[];
  counters: Counter[];
  cursor: number;
}

/** Linhas da súmula, na ordem em que aparecem. */
function summaryRows(world: World, ceremony: RunCeremony | undefined): SummaryRow[] {
  const won = world.status === 'victory';
  let cardsEarned = 0;
  for (const copies of world.cardsEarned) cardsEarned += copies;
  let orelhoesAnswered = 0;
  for (const orelhao of world.orelhoes) if (orelhao.answered) orelhoesAnswered++;

  const rows: SummaryRow[] = [
    { label: won ? 'Tempo de expediente' : 'Tempo sobrevivido', target: world.time, format: (v) => formatRunTime(v) },
    { label: 'Nível alcançado', target: world.player.level, format: (v) => String(Math.round(v)) },
    { label: 'Abates', target: world.kills, format: (v) => String(Math.round(v)) },
    // O crédito em si é do integrador (main.ts), no momento do fim de run.
    { label: '🍌 Bananas pro cofre', target: world.bananasEarned, format: (v) => `+${Math.round(v)}` },
  ];
  if (cardsEarned > 0) {
    rows.push({ label: '🃏 Figurinhas pro álbum', target: cardsEarned, format: (v) => `+${Math.round(v)}` });
  }
  if (world.orelhoes.length > 0) {
    const total = world.orelhoes.length;
    rows.push({
      label: 'Orelhões atendidos',
      target: orelhoesAnswered,
      format: (v) => `${Math.round(v)}/${total}`,
    });
  }
  // Cofre: o saldo de antes CONTA até o de agora (run + prêmios de
  // conquista). Linha da própria súmula: sempre visível, sem rolagem.
  if (ceremony !== undefined) {
    const before = ceremony.bananasBefore;
    const gain = ceremony.bananasEarned + ceremony.rewardBananas;
    rows.push({
      label: 'Cofre',
      target: gain,
      format: (v) => `${before} → ${before + Math.round(v)}`,
    });
  }
  return rows;
}

/** Súmula em TABELA (2026-11-24): uma linha por `SummaryRow`, entrando em cascata. */
function buildSummaryTable(rows: readonly SummaryRow[], plan: CeremonyPlan): HTMLElement {
  const table = document.createElement('table');
  table.className = 'death-table';
  const body = document.createElement('tbody');
  for (const row of rows) {
    const tr = document.createElement('tr');
    tr.className = 'pending';
    const th = document.createElement('th');
    th.scope = 'row';
    setRichText(th, row.label);
    const td = document.createElement('td');
    td.textContent = row.format(0);
    tr.append(th, td);
    body.append(tr);
    plan.reveals.push({ node: tr, at: plan.cursor });
    plan.counters.push({ cell: td, row, at: plan.cursor });
    plan.cursor += ROW_STAGGER_MS;
  }
  table.append(body);
  plan.cursor += COUNT_MS;
  return table;
}

/** Pacotinho: as figurinhas da run, uma a uma. Vazio sem figurinha. */
function buildCardPack(
  ceremony: RunCeremony | undefined,
  plan: CeremonyPlan,
  onCardReveal: (() => void) | undefined,
): HTMLElement[] {
  if (ceremony === undefined || ceremony.cards.length === 0) return [];
  plan.cursor += SECTION_GAP_MS;
  const title = el('div', 'death-section pending', 'Pacotinho da run');
  const pack = el('div', 'death-pack', null);
  plan.reveals.push({ node: title, at: plan.cursor });
  for (const card of ceremony.cards) {
    plan.cursor += CARD_STAGGER_MS;
    const node = el('div', 'death-card pending', null);
    node.append(
      el('span', 'death-card-icon', card.icon),
      el('span', 'death-card-name', card.name),
      el('span', 'death-card-count', `×${card.count}`),
    );
    if (card.isNew) node.append(el('span', 'death-card-tag new', 'NOVA!'));
    if (card.tierReached !== null) {
      node.append(el('span', 'death-card-tag tier', `+${percentLabel(card.tierReached)} de dano`));
    }
    pack.append(node);
    plan.reveals.push({ node, at: plan.cursor, sound: onCardReveal });
  }
  return [title, pack];
}

/**
 * Conquistas da run: uma linha por desbloqueio, com o prêmio (o crédito já
 * aconteceu no recordRun; aqui é só o anúncio). Vazio sem conquista.
 */
function buildAchievementList(
  achievements: readonly AchievementDef[],
  plan: CeremonyPlan,
  onAchievementReveal: (() => void) | undefined,
): HTMLElement[] {
  if (achievements.length === 0) return [];
  plan.cursor += SECTION_GAP_MS;
  const list = el('ul', 'death-achievements', null);
  for (const def of achievements) {
    plan.cursor += ACHIEVEMENT_STAGGER_MS;
    const item = document.createElement('li');
    item.className = 'pending';
    setRichText(item, `🏆 ${def.icon} ${def.name} (+${def.reward} 🍌)`);
    list.append(item);
    plan.reveals.push({ node: item, at: plan.cursor, sound: onAchievementReveal });
  }
  return [list];
}

/** "🌳 Capivara: +40 XP de maestria · nível 3 (10/50) — SUBIU! …". */
function masteryLine(mastery: MasteryCloseout): string {
  const status = mastery.status;
  const levelUp =
    mastery.levelsGained > 0
      ? ` — SUBIU! ${status.pointsFree} ${plural(status.pointsFree, 'ponto')} pra gastar na árvore`
      : '';
  return (
    `🌳 ${mastery.characterName}: +${mastery.xp} XP de maestria · nível ${status.level} ` +
    `(${status.xpIntoLevel}/${status.xpToNext})${levelUp}`
  );
}

/** Recordes do mapa, maestria e próxima meta: o "e agora?" da run. */
function buildNextSteps(closeout: RunCloseout | undefined, plan: CeremonyPlan): HTMLElement[] {
  const records = closeout?.newRecords ?? [];
  const mastery = closeout?.mastery;
  const goals = closeout?.goals ?? [];
  if (records.length === 0 && mastery === undefined && goals.length === 0) return [];

  plan.cursor += SECTION_GAP_MS;
  const list = el('ul', 'death-next', null);
  const addLine = (className: string, text: string): HTMLElement => {
    plan.cursor += ACHIEVEMENT_STAGGER_MS;
    const item = document.createElement('li');
    item.className = `pending ${className}`;
    item.textContent = text;
    list.append(item);
    plan.reveals.push({ node: item, at: plan.cursor });
    return item;
  };
  if (records.length > 0) {
    addLine('death-record', `🏅 Novo recorde neste mapa: ${records.join(' · ')}`);
  }
  if (mastery !== undefined) {
    addLine(mastery.levelsGained > 0 ? 'death-mastery up' : 'death-mastery', masteryLine(mastery));
  }
  for (const entry of goals) {
    const item = addLine(
      'death-goal',
      `🎯 ${entry.def.icon} ${entry.def.name} — ${remainingText(entry.goal)}`,
    );
    item.append(el('span', 'death-goal-desc', entry.def.description));
    const bar = el('span', 'death-goal-bar', null);
    const fill = el('span', 'death-goal-fill', null);
    fill.style.width = percentLabel(Math.min(1, entry.fraction));
    bar.append(fill);
    item.append(bar);
  }
  return [list];
}

/**
 * Overlay de fim de run. A UI lê o estado e dispara as ações (reinício e
 * volta ao menu) via callbacks — nunca mexe na simulação por dentro.
 *
 * CERIMÔNIA (2026-12-03): os números da súmula CONTAM, o pacotinho revela as
 * figurinhas da run uma a uma e as conquistas pipocam. Todo o DOM nasce de
 * uma vez (layout estável, sem pulo) com a classe `pending`; a linha do tempo
 * só tira a classe. Pular = tirar todas e escrever os valores finais. "Jogar
 * de novo" e "Menu" funcionam desde o primeiro instante.
 *
 * `onBackToMenu` é opcional: sem o callback, o botão "Menu" (`#menu-btn`)
 * fica escondido — botão que não faz nada não aparece.
 */
export function createDeathOverlay(
  onRestart: () => void,
  onBackToMenu?: () => void,
  hooks: DeathOverlayHooks = {},
): DeathOverlay {
  const root = document.querySelector<HTMLElement>('#death-overlay');
  const stats = document.querySelector<HTMLElement>('#death-stats');
  const restartButton = document.querySelector<HTMLButtonElement>('#restart-btn');
  const menuButton = document.querySelector<HTMLButtonElement>('#menu-btn');
  const heading = root?.querySelector('h1') ?? null;
  if (!root || !stats || !restartButton || !menuButton || !heading) {
    throw new Error('elementos do overlay de morte não encontrados no index.html');
  }

  // Causa da morte + dica: logo abaixo do título, antes dos números — é a
  // primeira coisa que o jogador lê depois de morrer.
  const deathBox = el('div', 'death-cause', null);
  const deathCause = el('div', 'death-cause-line', '');
  const deathTip = el('div', 'death-cause-tip', '');
  deathBox.append(deathCause, deathTip);
  deathBox.hidden = true;
  stats.before(deathBox);

  let visible = false;
  /** Linha do tempo viva: timers a cancelar e o passo que conclui tudo. */
  let timers: number[] = [];
  let rafId = 0;
  let finish: (() => void) | null = null;

  function cancelTimeline(): void {
    for (const id of timers) window.clearTimeout(id);
    timers = [];
    if (rafId !== 0) cancelAnimationFrame(rafId);
    rafId = 0;
    finish = null;
  }

  /** Roda a linha do tempo de `plan`; `reduced` entrega tudo pronto de uma vez. */
  function playCeremony(plan: CeremonyPlan, reduced: boolean): void {
    const { reveals, counters } = plan;
    const complete = (): void => {
      cancelTimeline();
      for (const reveal of reveals) reveal.node.classList.remove('pending');
      for (const counter of counters) counter.cell.textContent = counter.row.format(counter.row.target);
    };

    if (reduced) {
      complete();
      return;
    }
    finish = complete;
    for (const reveal of reveals) {
      timers.push(
        window.setTimeout(() => {
          reveal.node.classList.remove('pending');
          reveal.sound?.();
        }, reveal.at),
      );
    }
    // Contagem: um único rAF anima todas as células até a última terminar.
    const startedAt = performance.now();
    const lastCounterEnd = counters.reduce((max, c) => Math.max(max, c.at + COUNT_MS), 0);
    const step = (now: number): void => {
      const elapsed = now - startedAt;
      for (const counter of counters) {
        const t = Math.min(1, Math.max(0, (elapsed - counter.at) / COUNT_MS));
        // ease-out cúbico: dispara e assenta no valor final.
        const eased = 1 - Math.pow(1 - t, 3);
        counter.cell.textContent = counter.row.format(counter.row.target * eased);
      }
      rafId = elapsed < lastCounterEnd ? requestAnimationFrame(step) : 0;
    };
    rafId = requestAnimationFrame(step);
    // Fim natural: solta o "pular" quando a última peça entrou.
    timers.push(
      window.setTimeout(() => {
        complete();
      }, plan.cursor + 50),
    );
  }

  restartButton.addEventListener('click', () => {
    onRestart();
  });

  if (onBackToMenu === undefined) {
    menuButton.hidden = true;
  } else {
    menuButton.addEventListener('click', () => {
      onBackToMenu();
    });
  }

  // Clique em qualquer lugar do overlay que NÃO seja botão pula a cerimônia.
  root.addEventListener('click', (event) => {
    if (finish === null) return;
    if ((event.target as HTMLElement | null)?.closest('button') !== null) return;
    finish();
  });

  return {
    get visible(): boolean {
      return visible;
    },
    show(world: World, closeout?: RunCloseout): void {
      visible = true;
      cancelTimeline();
      // O tema traz o keyframes sb-slide-in e o bloco de reduced-motion.
      injectScreenThemeOnce();
      injectStyleOnce('death-overlay-style', DEATH_OVERLAY_CSS);

      // Vitória (2026-12-03): mesma tela, outro título — a run fechou por cima.
      const won = world.status === 'victory';
      heading.textContent = won ? '🏆 Bateu o ponto!' : 'Fim de jogo';
      root.classList.toggle('victory', won);

      deathBox.hidden = closeout?.death === undefined;
      if (closeout?.death !== undefined) {
        deathCause.textContent = `💀 ${closeout.death.cause}`;
        deathTip.textContent = `💡 ${closeout.death.tip}`;
      }

      // Todo o DOM nasce de uma vez, na ordem de leitura; `plan` anota quando
      // cada peça aparece.
      const plan: CeremonyPlan = { reveals: [], counters: [], cursor: 0 };
      stats.textContent = '';
      stats.append(buildSummaryTable(summaryRows(world, closeout?.ceremony), plan));
      stats.append(...buildCardPack(closeout?.ceremony, plan, hooks.onCardReveal));
      stats.append(
        ...buildAchievementList(closeout?.newAchievements ?? [], plan, hooks.onAchievementReveal),
      );
      stats.append(...buildNextSteps(closeout, plan));

      const reduced =
        closeout?.instant === true ||
        (typeof window.matchMedia === 'function' &&
          window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      playCeremony(plan, reduced);

      root.hidden = false;
      // Foco no reinício: Enter repete a ação mais comum, sem caçar o botão.
      restartButton.focus({ preventScroll: true });
    },
    hide(): void {
      visible = false;
      cancelTimeline();
      root.hidden = true;
    },
  };
}

/**
 * Visual do fim de run (tema "placar esportivo BR", 2026-11-26): o CSS do
 * overlay saiu do index.html para cá — o index guarda só a casca e os ids do
 * contrato do harness. O título vira letreiro "FIM DE JOGO" e a tabela vira a
 * SÚMULA DA PARTIDA (linhas zebradas, números tabulares à direita).
 */
const DEATH_OVERLAY_CSS = `
#death-overlay h1 {
  margin: 0;
  position: relative;
  padding: 10px 30px 12px;
  font-size: clamp(32px, 6vw, 52px);
  font-weight: 700;
  font-style: italic;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--ui-text);
  background: var(--ui-panel);
  border: var(--ui-line) solid var(--ui-edge);
  box-shadow: var(--ui-off) var(--ui-danger);
  border-radius: var(--ui-wobble);
  animation: sb-slide-in 220ms cubic-bezier(0.2, 0.8, 0.2, 1);
}
#death-overlay.victory h1 { box-shadow: var(--ui-off) var(--ui-green); color: var(--ui-red); }
#death-overlay h1::before {
  content: '';
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 6px;
  background: var(--ui-stripe);
  pointer-events: none;
}

/* Súmula: painel de placar com a tabela zebrada dentro. */
#death-stats {
  position: relative;
  padding: 16px 8px 14px;
  background: var(--ui-panel);
  border: var(--ui-line) solid var(--ui-edge);
  box-shadow: var(--ui-off) var(--ui-yellow);
  border-radius: var(--ui-wobble);
}
#death-stats::before {
  content: '';
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 6px;
  background: var(--ui-stripe);
  pointer-events: none;
}
.death-table {
  margin: 0 auto;
  border-collapse: collapse;
  text-align: left;
}
.death-table th,
.death-table td {
  padding: 6px 12px;
  font-size: 16px;
}
/* Zebra de tabela de classificação (sem bordas tracejadas do tema velho). */
.death-table tr:nth-child(even) { background: var(--ui-panel-2); }
.death-table th { font-weight: 500; color: var(--ui-text-dim); }
.death-table td {
  font-weight: 700;
  text-align: right;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.death-achievements {
  margin: 14px auto 0;
  padding: 10px 14px 0;
  list-style: none;
  border-top: 1px solid var(--ui-edge);
  font-size: 15px;
  text-align: center;
}
.death-achievements li { margin-top: 4px; }

/* --- Cerimônia (2026-12-03): peças nascem "pending" e entram uma a uma. --- */
#death-stats { max-height: min(62vh, 560px); overflow-y: auto; }
#death-stats .pending { visibility: hidden; }
#death-stats tr:not(.pending),
#death-stats .death-section:not(.pending),
#death-stats li:not(.pending) {
  animation: sb-slide-in 200ms cubic-bezier(0.2, 0.8, 0.2, 1);
}
.death-section {
  margin: 14px 0 8px;
  padding-top: 10px;
  border-top: 1px solid var(--ui-edge);
  font-size: 14px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--ui-text-dim);
  text-align: center;
}
/* Causa da morte + dica (2026-12-03): cartão vermelho acima da súmula. */
.death-cause {
  margin: 0 auto 10px;
  max-width: 520px;
  padding: 9px 12px;
  text-align: left;
  background: var(--ui-panel-2);
  box-shadow: var(--ui-off) var(--ui-danger);
}
.death-cause[hidden] { display: none; }
.death-cause-line { font-size: 17px; font-weight: 700; }
.death-cause-tip { margin-top: 4px; font-size: 15px; color: var(--ui-text-dim); }

/* Recordes, maestria e próxima meta. */
.death-next {
  list-style: none;
  margin: 10px 0 0;
  padding: 10px 6px 0;
  border-top: 1px solid var(--ui-edge);
  text-align: left;
  font-size: 15px;
}
.death-next li { margin-top: 6px; padding: 6px 10px; background: var(--ui-panel-2); }
.death-next .death-record { box-shadow: var(--ui-off) var(--ui-yellow); font-weight: 700; }
.death-next .death-mastery { box-shadow: var(--ui-off) var(--ui-green); }
.death-next .death-mastery.up { font-weight: 700; }
.death-next .death-goal { box-shadow: var(--ui-off) var(--ui-blue); font-weight: 700; }
.death-goal-desc { display: block; font-size: 13px; font-weight: 500; color: var(--ui-text-dim); }
.death-goal-bar { display: block; margin-top: 4px; height: 5px; background: rgba(0, 0, 0, 0.45); }
.death-goal-fill { display: block; height: 100%; background: var(--ui-yellow); }

.death-pack {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  padding: 0 6px;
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
}
.death-card-tag.new { background: var(--ui-yellow); color: #14121a; }
.death-card-tag.tier { background: var(--ui-green); color: #14121a; }

/* Botões de fim de run: botão de placar (o estilo tinha se perdido na leva da
   cerimônia e os dois apareciam como botões crus do navegador). "Jogar de
   novo" é a ação principal — maior e com a barra verde; "Menu" é neutra.
   Rótulos e ids são contrato (DECISIONS 2026-11-17 + harness). */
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
  background: var(--ui-panel);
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
/* Foco: anel interno (outline morre no clip-path — regra da casa). */
#restart-btn:focus-visible,
#menu-btn:focus-visible {
  outline: none;
  box-shadow: inset 0 0 0 3px var(--ui-focus);
  background: var(--ui-panel-hover);
}
@media ${MEDIA_COMPACT} {
  #death-overlay { gap: 8px; }
  #death-overlay h1 { font-size: 28px; padding: 7px 20px 8px; }
  #death-stats { max-height: 50vh; padding: 12px 6px 10px; }
  .death-table th, .death-table td { padding: 3px 10px; font-size: 14px; }
  #restart-btn { font-size: 18px; padding: 8px 26px; }
  #menu-btn { font-size: 15px; padding: 8px 20px; }
  #restart-btn, #menu-btn { min-height: 44px; }
}
`;
