import type { World } from '../sim/world';
import type { AchievementDef, NextGoal } from '../data/achievements';
import type { DeathReport } from '../meta/deathReport';
import type { MasteryStatus } from '../meta/metaStore';
import { el, injectScreenThemeOnce, injectStyleOnce } from './screens/screenTheme';
import { DEATH_OVERLAY_CSS } from './deathOverlayStyles';
import { formatRunTime, percentLabel, plural } from './format';
import type { RunCeremony } from '../meta/runCeremony';
import { setRichText } from './itemArt';

/** O que o fim de run anuncia além dos números do world (vem do recordRun). */
export interface RunCloseout {
  /** Conquistas desbloqueadas por esta run, na ordem da tabela. */
  newAchievements: readonly AchievementDef[];
  /**
   * Resumo para a cerimônia (2026-12-03): saldo antes/depois e figurinhas da
   * run. Ausente = fim de run "seco" (só os itens do cupom), como antes.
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
 * Linha do cupom (descrição | valor). Cada valor numérico conta de 0 até
 * `target`; `format` escreve o texto de um valor parcial.
 */
interface SummaryRow {
  label: string;
  target: number;
  format(value: number): string;
  /** Linha de TOTAL do cupom: sai maior, entre tracejados. */
  isTotal?: boolean;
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

/** Como a run fechou: vitória, morte ou desistência ("Finalizar run" na pausa). */
type RunOutcome = 'victory' | 'death' | 'archived';

/**
 * Lê o desfecho do world congelado, pelo mesmo critério do fechamento da run
 * (`buildRunRecord`, `buildDeathReport`): sem vitória e sem jogador morto, a
 * run foi encerrada pela pausa.
 */
function runOutcome(world: World): RunOutcome {
  if (world.status === 'victory') return 'victory';
  return world.player.state === 'dead' ? 'death' : 'archived';
}

/** Carimbo do título e cabeçalho do cupom, por desfecho da run. */
const OUTCOME_TEXT: Record<RunOutcome, { stamp: string; receiptTitle: string }> = {
  victory: { stamp: 'DEFERIDO', receiptTitle: 'Bateu o ponto!' },
  death: { stamp: 'INDEFERIDO', receiptTitle: 'Fim de jogo' },
  archived: { stamp: 'ARQUIVADO', receiptTitle: 'Fim de jogo' },
};

/** Itens do cupom, na ordem em que aparecem: os da run, o TOTAL e o saldo. */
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
  // TOTAL do cupom: as bananas da run. O crédito em si é do integrador
  // (main.ts), no momento do fim de run.
  rows.push({
    label: '🍌 Total pro cofre',
    target: world.bananasEarned,
    format: (v) => `+${Math.round(v)}`,
    isTotal: true,
  });
  // Saldo: o de antes CONTA até o de agora (run + prêmios de conquista).
  if (ceremony !== undefined) {
    const before = ceremony.bananasBefore;
    const gain = ceremony.bananasEarned + ceremony.rewardBananas;
    rows.push({
      label: 'Saldo do cofre',
      target: gain,
      format: (v) => `${before} → ${before + Math.round(v)}`,
    });
  }
  return rows;
}

/** Cabeçalho do cupom: desfecho da run, quem jogou e onde. */
function buildReceiptHeader(world: World): HTMLElement {
  const character = world.data.characters[world.characterIndex]?.name ?? '?';
  const map = world.data.maps.find((def) => def.id === world.mapId)?.name ?? world.mapId;
  const head = el('div', 'cupom-head', null);
  head.append(
    el('div', 'cupom-brand', '*** Cupom não fiscal ***'),
    el('div', 'cupom-title', OUTCOME_TEXT[runOutcome(world)].receiptTitle),
    el('div', 'cupom-meta', `Operador: ${character}`),
    el('div', 'cupom-meta', `Praça: ${map}`),
  );
  return head;
}

/** Rodapé do cupom: código de barras de mentira e as letras miúdas. */
function buildReceiptFooter(): HTMLElement {
  const foot = el('div', 'cupom-foot', null);
  const barcode = el('div', 'cupom-barcode', null);
  barcode.setAttribute('aria-hidden', 'true');
  foot.append(
    barcode,
    el('div', 'cupom-foot-line', 'Volte sempre (se conseguir)'),
    el('div', 'cupom-foot-fine', 'Não é documento fiscal. Reclamações: guichê fechado.'),
  );
  return foot;
}

/** Itens do cupom em TABELA: uma linha por `SummaryRow`, entrando em cascata. */
function buildSummaryTable(rows: readonly SummaryRow[], plan: CeremonyPlan): HTMLElement {
  const table = document.createElement('table');
  table.className = 'death-table';
  const body = document.createElement('tbody');
  for (const row of rows) {
    const tr = document.createElement('tr');
    tr.className = row.isTotal === true ? 'pending cupom-total' : 'pending';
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
 * VISUAL (2026-12-09, ver deathOverlayStyles): o título é um carimbo e
 * `#death-stats` é um cupom fiscal — cabeçalho, itens, TOTAL, extras e rodapé.
 *
 * CERIMÔNIA (2026-12-03): os números do cupom CONTAM, o pacotinho revela as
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

      // Mesma tela para os três desfechos: muda o carimbo e a cor da tinta.
      const outcome = runOutcome(world);
      heading.textContent = OUTCOME_TEXT[outcome].stamp;
      root.classList.toggle('victory', outcome === 'victory');
      root.classList.toggle('archived', outcome === 'archived');

      deathBox.hidden = closeout?.death === undefined;
      if (closeout?.death !== undefined) {
        deathCause.textContent = `💀 ${closeout.death.cause}`;
        deathTip.textContent = `💡 ${closeout.death.tip}`;
      }

      // Todo o DOM nasce de uma vez, na ordem de leitura; `plan` anota quando
      // cada peça aparece.
      const plan: CeremonyPlan = { reveals: [], counters: [], cursor: 0 };
      stats.textContent = '';
      stats.append(buildReceiptHeader(world));
      stats.append(buildSummaryTable(summaryRows(world, closeout?.ceremony), plan));
      stats.append(...buildCardPack(closeout?.ceremony, plan, hooks.onCardReveal));
      stats.append(
        ...buildAchievementList(closeout?.newAchievements ?? [], plan, hooks.onAchievementReveal),
      );
      stats.append(...buildNextSteps(closeout, plan));
      stats.append(buildReceiptFooter());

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
