import { clamp01 } from '../core/math';
import type { World } from '../sim/world';
import type { Perf } from '../app/perf';
import type { RunSignals } from '../sim/runSignals';
import type { ComboState } from '../app/combo';
import { COMBO_MILESTONES } from '../app/combo';
import { el, injectScreenThemeOnce, injectStyleOnce } from './screens/screenTheme';
import { ABILITY_DISPLAY } from './abilityDisplay';
import { hasModifier } from './dom';
import { formatRunTime } from './format';
import { createBuildRow } from './hudBuildRow';
import { HUD_CSS } from './hudStyles';
import type { ArtCategory } from './itemArt';
import { artIcon, paintArt, setRichText, upgradeCategory } from './itemArt';

/**
 * HUD da run na direção "Brasil de rua, encardido" (2026-12-09, ver hudStyles):
 * cartela de bingo de ponta a ponta no topo (o XP, medidor principal do
 * gênero) com a placa da rodada (o nível), senha de repartição com a vida,
 * plaquinha de giz com o relógio, mini-placar, tarja de programa policial do
 * chefe, plaquinhas de oferta para bordões e avisos, escudo da habilidade com
 * a recarga e escudinhos das passivas. DOM por cima do canvas: texto nítido
 * independente da resolução do render. O `#hud` do index.html é só a camada
 * (fixed + pointer-events none); todo o resto nasce aqui, como nos overlays.
 *
 * Os painéis da HUD NÃO usam drop-shadow (regra da casa do screenTheme: o
 * filter re-rasteriza a cada repaint, e as barras repintam POR FRAME).
 *
 * Duas cadências de atualização:
 * - POR FRAME, só transforms (barras e véu de recarga), e só quando o valor
 *   mudou: sem layout, cabe no orçamento, e a recarga a 5 Hz ficaria aos trancos.
 * - ~5 Hz (throttle abaixo), textos e reconciliação dos escudinhos: números
 *   legíveis e sem custo de DOM por frame. Texto igual ao anterior não é escrito.
 *
 * "Juice" (passe de polimento de 2026-12-03): pops, tremida e clarões saem pela
 * Web Animations API (`juice`), só em transform/opacity e em elementos pequenos
 * — sem reflow forçado. Tudo desliga com "Reduzir efeitos" ou
 * prefers-reduced-motion; o ESTADO (vida baixa, nível) segue visível por forma.
 *
 * Instrumentação (FPS/simMs/renderMs do TECH): a linha existe sempre no DOM e
 * segue atualizada (o harness lê o textContent de #hud), mas só APARECE com
 * `?debug=1` na URL ou alternando com F3 — para o jogador é ruído.
 */

/** Retrato de apresentação do frame (2026-12-03), montado pelo integrador. */
export interface HudFrame {
  signals: RunSignals;
  combo: ComboState;
  /** "Reduzir efeitos" das configurações: bordões aparecem parados, sem pops. */
  reduceEffects: boolean;
}

export interface Hud {
  update(world: World, perf: Perf, frame: HudFrame): void;
}

/** O contador de combo só aparece a partir deste número (abaixo é ruído). */
const COMBO_MIN_SHOWN = 5;
/** Vida do bordão e do toast na tela (ms). */
const SHOUT_MS = 1100;
const TOAST_MS = 2600;
/** Toasts simultâneos (o mais velho sai quando estoura). */
const MAX_TOASTS = 3;

/** Atualização textual limitada a ~5 Hz: números legíveis e sem custo de layout por frame. */
const UPDATE_INTERVAL_MS = 200;

/** Vida abaixo desta fração: a barra fica vermelha, pulsa e a senha leva o carimbo. */
const LOW_HP_FRACTION = 0.25;

/** Intervalos mínimos entre efeitos repetidos (ms): pop a cada abate viraria borrão. */
const XP_FLASH_GAP_MS = 160;
const HIT_SHAKE_GAP_MS = 220;
const COMBO_POP_GAP_MS = 70;
/** Fantasma do dano na barra de vida: espera, depois escorre (fração da barra por segundo). */
const HP_GHOST_HOLD_MS = 280;
const HP_GHOST_DRAIN_PER_SEC = 0.55;
/** Número da senha: vida atual com zeros à esquerda ("047"), como no painel da fila. */
const SENHA_DIGITS = 3;

const EASE_OUT = 'cubic-bezier(0.2, 0.8, 0.2, 1)';
const EASE_BOUNCE = 'cubic-bezier(0.22, 1.4, 0.36, 1)';

/** Escreve o texto só quando mudou. */
function textCell(node: HTMLElement): (value: string) => void {
  let last: string | null = null;
  return (value) => {
    if (value === last) return;
    last = value;
    node.textContent = value;
  };
}

/** Desenho que abre uma linha de texto: [id, categoria, emoji de fallback]. */
type RichLead = readonly [string, ArtCategory, string?];

/**
 * Definição em `list[index]`. Índice fora da tabela é bug de integração
 * (a sim só guarda índices válidos): falha alto em vez de exibir lixo.
 */
function defAt<T>(list: readonly T[], index: number | undefined): T {
  const def = index === undefined ? undefined : list[index];
  if (def === undefined) throw new Error(`HUD: índice ${String(index)} fora da tabela`);
  return def;
}

/** Como `textCell`, mas com os desenhos da casa no lugar dos emojis (ver itemArt). */
function richCell(
  node: HTMLElement,
): (value: string, lead?: RichLead) => void {
  let last: string | null = null;
  return (value, lead) => {
    const key = lead === undefined ? value : `${lead[0]}|${value}`;
    if (key === last) return;
    last = key;
    setRichText(node, value, lead);
  };
}

/** Sinais de contagem que viram um toast fixo, na ordem em que empilham. */
const COUNT_TOASTS: readonly (readonly [
  'eliteSpawns' | 'eliteKills' | 'contractsWon' | 'contractsLost',
  string,
])[] = [
  ['eliteSpawns', '⚠️ ATENÇÃO FREGUESIA: elite na área, baú pra quem derrubar'],
  ['eliteKills', '🧰 Elite no chão. O baú ficou sem dono'],
  ['contractsWon', '✅ Bico entregue. Recibo, só na outra vida'],
  ['contractsLost', '❌ O bico furou. Reclame no guichê ao lado'],
];

/** Selos da tarja do chefe: plantão policial para o chefe, chamada menor para o mini. */
const BOSS_TAG = 'URGENTE';
const MINI_BOSS_TAG = 'PLANTÃO';

/** Tremida da senha ao levar dano. */
const SENHA_SHAKE: Keyframe[] = [
  { transform: 'translate(0, 0)' },
  { transform: 'translate(-5px, 2px)' },
  { transform: 'translate(4px, -2px)' },
  { transform: 'translate(-2px, 1px)' },
  { transform: 'translate(0, 0)' },
];

/** Festa da placa do nível ao subir. */
const LEVEL_UP_POP: Keyframe[] = [
  { transform: 'scale(1.7) rotate(-5deg)' },
  { transform: 'scale(0.94) rotate(1deg)', offset: 0.6 },
  { transform: 'scale(1) rotate(0)' },
];

/** Aplica `scaleX|scaleY(fração)` só quando a fração mudou de forma visível. */
function scaleCell(node: HTMLElement, axis: 'X' | 'Y'): (fraction: number) => void {
  let last = -1;
  return (fraction) => {
    if (Math.abs(fraction - last) < 0.0005) return;
    last = fraction;
    node.style.transform = `scale${axis}(${fraction})`;
  };
}

export function createHud(element: HTMLElement): Hud {
  // Tokens vêm do :root (main injeta); o tema traz o bloco de reduced-motion.
  injectScreenThemeOnce();
  injectStyleOnce('hud-style', HUD_CSS);

  // Camada: limpa o "carregando…" do index.html e monta a estrutura uma vez.
  element.textContent = '';

  // --- Cartela de bingo do XP (topo, de ponta a ponta) + placa da rodada. ----
  // A placa MOSTRA "RODADA N" (o rótulo vem do CSS); o texto real segue
  // "Nível N" para leitores de tela e para o textContent que o harness registra.
  const levelNumber = el('span', 'hud-level-num', '');
  const levelChip = el('div', 'hud-level', null);
  levelChip.append(el('span', 'hud-sr', 'Nível '), levelNumber);
  const xpFill = el('div', 'hud-xp-fill', null);
  const xpFlash = el('div', 'hud-xp-flash', null);
  const xpText = el('span', 'hud-xp-text', '');
  const xpTrack = el('div', 'hud-xp-track', null);
  xpTrack.append(xpFill, xpFlash, xpText);
  const xp = el('div', 'hud-xp', null);
  // O separador só existe para o textContent (harness/leitores): "Nível 3 · 4/12 XP".
  xp.append(levelChip, el('span', 'hud-sep', ' · '), xpTrack);

  // --- Senha do personagem (topo-esquerda): nome, mapa e vida. --------------
  const charName = el('span', 'hud-char', '');
  const mapName = el('span', 'hud-map', '');
  // Vida baixa por FORMA, não só cor: carimbo no lugar do nome do mapa.
  // (texto só enquanto vale: o harness lê o textContent de #hud como estado.)
  const lowFlag = el('span', 'hud-low-flag', '');
  lowFlag.hidden = true;
  const nameRow = el('div', 'hud-name-row', null);
  nameRow.append(charName, mapName, lowFlag);

  // "Fantasma" do dano: fica para trás e escorre até a vida nova.
  const hpGhost = el('div', 'hud-bar-ghost', null);
  const hpFill = el('div', 'hud-bar-fill', null);
  const hpFlash = el('div', 'hud-bar-flash', null);
  const hpBar = el('div', 'hud-bar hud-hp', null);
  hpBar.append(hpGhost, hpFill, hpFlash);

  // O número da senha É a vida atual; o máximo vai miúdo ao lado ("047/100").
  const hpNumber = el('span', 'hud-senha-num', '');
  const hpMax = el('span', 'hud-senha-max', '');
  const senhaRow = el('div', 'hud-senha-row', null);
  senhaRow.append(hpNumber, hpMax);

  const senha = el('div', 'hud-senha', null);
  senha.append(nameRow, senhaRow, hpBar);

  // --- Contrato do orelhão (sob a senha): nome, progresso, prazo. -----------
  const contractText = el('span', 'hud-contract-text', '');
  const contractFill = el('div', 'hud-contract-fill', null);
  const contractBar = el('div', 'hud-contract-bar', null);
  contractBar.append(contractFill);
  const contract = el('div', 'hud-contract hud-paper', null);
  contract.append(contractText, contractBar);
  contract.hidden = true;

  // --- Maldições (sob o contrato): a espera no santinho e as já aceitas. -----
  const curseText = el('span', 'hud-contract-text', '');
  const curseFill = el('div', 'hud-contract-fill', null);
  const curseBar = el('div', 'hud-contract-bar', null);
  curseBar.append(curseFill);
  const curse = el('div', 'hud-contract hud-curse hud-paper', null);
  curse.append(curseText, curseBar);
  curse.hidden = true;

  // Coluna esquerda: o contrato empilha sob a senha sem depender da altura dela.
  const leftColumn = el('div', 'hud-left', null);
  leftColumn.append(senha, contract, curse);

  // --- Relógio da run (topo-CENTRO, grande — destaque pedido em 2026-11-24).
  const timeText = el('div', 'hud-timer', '0:00');

  // --- Mini-placar (topo-direita): inimigos vivos, bananas e figurinhas. ----
  const aliveNumber = el('span', 'hud-stat-num', '0');
  const aliveCell = el('div', 'hud-stat hud-alive', null);
  aliveCell.append(aliveNumber, el('span', 'hud-stat-label', ' na sua cola'));
  const bananaText = el('div', 'hud-stat hud-bananas', null);
  setRichText(bananaText, '🍌 0');
  // Figurinhas dropadas na run (álbum): só aparece quando a 1ª cai — contador
  // em 0 o tempo todo só poluiria o placar.
  const cardText = el('div', 'hud-stat hud-bananas', null);
  setRichText(cardText, '🃏 0');
  cardText.hidden = true;
  const clock = el('div', 'hud-clock hud-paper', null);
  clock.append(aliveCell, bananaText, cardText);

  // --- Toasts (direita, sob o mini-placar): figurinha que caiu, etc. --------
  const toasts = el('div', 'hud-toasts', null);
  toasts.setAttribute('role', 'status');
  toasts.setAttribute('aria-live', 'polite');

  const rightColumn = el('div', 'hud-right', null);
  rightColumn.append(clock, toasts);

  // --- Kit (base-esquerda): carta da habilidade + adesivos das passivas. ----
  const skillIcon = el('div', 'hud-skill-icon', '');
  const skillVeil = el('div', 'hud-skill-cd', null);
  const skillLabel = el('div', 'hud-skill-label', '');
  const skill = el('div', 'hud-skill', null);
  skill.append(skillIcon, skillVeil, skillLabel);

  // Esquiva (2026-12-03): mesmo escudo da habilidade, com o véu da recarga.
  const dashVeil = el('div', 'hud-skill-cd', null);
  const dash = el('div', 'hud-skill hud-dash', null);
  const dashIcon = el('div', 'hud-skill-icon', '');
  paintArt(dashIcon, 'esquiva', 'solto', '💨');
  dash.append(dashIcon, dashVeil, el('div', 'hud-skill-label', 'Esquiva'));

  // Vagas da build (2026-12-09): armas e passivas SEMPRE à vista — as vazias
  // e, com cadeado, as que a Loja de Talentos ainda libera (até 6 de cada).
  const weaponRow = createBuildRow({
    label: 'Armas',
    slotClass: 'hud-passive hud-passive-weapon',
    vacancyIcon: () => artIcon('hud-passive-icon', 'caixote', 'solto', '📦'),
  });
  const passiveRow = createBuildRow({ label: 'Passivas', slotClass: 'hud-passive', vacancyIcon: null });
  const build = el('div', 'hud-build', null);
  build.append(weaponRow.root, passiveRow.root);
  // Relíquias e fusões: não ocupam vaga, ficam numa fila à parte.
  const extras = el('div', 'hud-extras', null);

  const kit = el('div', 'hud-kit', null);
  kit.append(skill, dash, build, extras);

  // --- Instrumentação (base-direita): FPS e tempos; só com ?debug=1 ou F3. --
  const perfLine = el('div', 'hud-perf', '');

  // --- Combo (centro, sob o cronômetro): contador, barra da janela e bordão. -
  const comboCount = el('span', 'hud-combo-count', '');
  const comboFill = el('div', 'hud-combo-fill', null);
  const comboBar = el('div', 'hud-combo-bar', null);
  comboBar.append(comboFill);
  const combo = el('div', 'hud-combo', null);
  combo.append(el('span', 'hud-combo-label', 'COMBO'), comboCount, comboBar);
  combo.hidden = true;
  const shout = el('div', 'hud-shout', '');
  shout.hidden = true;
  shout.setAttribute('aria-hidden', 'true');

  // --- Chefe (topo-centro, sob o relógio): tarja de plantão policial — selo
  // ("URGENTE"/"PLANTÃO"), nome em caixa alta e a barra de vida embaixo. ------
  const bossTag = el('span', 'hud-boss-tag', '');
  const bossName = el('span', 'hud-boss-name', '');
  const bossStrap = el('div', 'hud-boss-strap', null);
  bossStrap.append(bossTag, bossName);
  const bossFill = el('div', 'hud-boss-fill', null);
  const bossBar = el('div', 'hud-boss-bar', null);
  bossBar.append(bossFill);
  const boss = el('div', 'hud-boss', null);
  boss.append(bossStrap, bossBar);
  boss.hidden = true;

  element.append(xp, leftColumn, timeText, boss, rightColumn, combo, shout, kit, perfLine);

  // Instrumentação por opt-in: ?debug=1 liga no boot; F3 alterna durante a run.
  // (F3 não é tecla de jogo; o preventDefault segura o "localizar próxima".)
  if (new URLSearchParams(window.location.search).get('debug') === '1') {
    element.classList.add('hud-debug');
  }
  window.addEventListener('keydown', (event) => {
    if (event.code !== 'F3' || event.repeat || element.hidden) return;
    if (hasModifier(event)) return;
    event.preventDefault();
    element.classList.toggle('hud-debug');
  });

  // --- Efeitos: Web Animations, desligados por preferência do jogador/sistema.
  const motionQuery =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : null;
  /** true = sem pops/tremidas neste frame (Reduzir efeitos OU reduced-motion). */
  let calm = false;
  function juice(node: HTMLElement, keyframes: Keyframe[], duration: number, easing: string): void {
    if (calm || typeof node.animate !== 'function') return;
    node.animate(keyframes, { duration, easing });
  }
  const POP = [{ transform: 'scale(1.3)' }, { transform: 'scale(1)' }];

  const setLevel = textCell(levelNumber);
  const setXpText = textCell(xpText);
  const setHpNumber = textCell(hpNumber);
  const setHpMax = textCell(hpMax);
  const setTime = textCell(timeText);
  const setAlive = textCell(aliveNumber);
  const setBananas = richCell(bananaText);
  const setCards = richCell(cardText);
  const setContract = richCell(contractText);
  const setCurse = richCell(curseText);
  const setPerf = textCell(perfLine);
  const setComboCount = textCell(comboCount);

  const scaleXp = scaleCell(xpFill, 'X');
  const scaleHp = scaleCell(hpFill, 'X');
  const scaleHpGhost = scaleCell(hpGhost, 'X');
  const scaleSkill = scaleCell(skillVeil, 'Y');
  const scaleCombo = scaleCell(comboFill, 'X');
  const scaleContract = scaleCell(contractFill, 'X');
  const scaleBoss = scaleCell(bossFill, 'X');
  const scaleDash = scaleCell(dashVeil, 'Y');
  const scaleCurse = scaleCell(curseFill, 'X');
  /** Quem ocupa a barra de chefe: '' (ninguém), 'boss' ou 'mini'. */
  let bossBarOwner = '';
  /** Relíquias e evoluções já viradas escudinho neste mundo. */
  let shownRelics = 0;
  let shownEvolutions = 0;

  let shownCombo = -1;
  let comboTier = -1;
  let shoutTimer = 0;
  let lastComboPopAt = 0;
  /** Valores do frame anterior, para detectar ganho de XP e dano (−1 = sem base). */
  let lastHp = -1;
  let lastXp = -1;
  let lastLevel = -1;
  let lastXpFlashAt = 0;
  let lastShakeAt = 0;
  /** Fantasma do dano: fração exibida, até quando segura e relógio do frame anterior. */
  let ghostFraction = 1;
  let ghostHoldUntil = 0;
  let lastFrameAt = 0;
  let lowHp = false;
  let shownBananas = -1;
  let shownCards = -1;

  function pushToast(text: string, lead?: RichLead): void {
    while (toasts.childElementCount >= MAX_TOASTS) toasts.firstElementChild?.remove();
    const toast = el('div', 'hud-toast hud-paper', null);
    setRichText(toast, text, lead);
    toasts.append(toast);
    window.setTimeout(() => toast.remove(), TOAST_MS);
  }

  /** Bordão na plaquinha; com efeitos reduzidos ela aparece parada, sem o pop. */
  function showShout(text: string): void {
    shout.textContent = text;
    shout.hidden = false;
    shout.classList.remove('on');
    if (!calm) {
      // Reinicia a animação se um bordão cair em cima do outro.
      void shout.offsetWidth;
      shout.classList.add('on');
    }
    window.clearTimeout(shoutTimer);
    shoutTimer = window.setTimeout(() => {
      shout.hidden = true;
    }, SHOUT_MS);
  }

  /** Degrau de destaque do combo: um por marco batido (0 = antes do 1º marco). */
  function comboTierFor(count: number): number {
    let tier = 0;
    for (const milestone of COMBO_MILESTONES) {
      if (count >= milestone.at) tier++;
    }
    return Math.min(tier, 4);
  }

  let lastTextUpdateAt = 0;
  /**
   * Mundo da última atualização: o restart/menu troca o objeto, e aí os
   * adesivos e exibíveis fixos (nome, habilidade) são reconstruídos do zero.
   */
  let lastWorld: World | null = null;
  /** Adesivo por índice de melhoria (null = ainda não colado) + stacks exibidos. */
  let passiveNodes: ({ root: HTMLElement; count: HTMLElement; stacks: number } | null)[] = [];

  function resetForWorld(world: World): void {
    lastWorld = world;
    passiveNodes = new Array(world.data.upgrades.length).fill(null);
    extras.textContent = '';
    weaponRow.root.hidden = world.weapons.slots.length === 0;
    weaponRow.reset(world.stats.weaponSlots);
    passiveRow.reset(world.stats.passiveSlots);
    shownRelics = 0;
    shownEvolutions = 0;
    toasts.textContent = '';
    shout.hidden = true;
    combo.hidden = true;
    shownCombo = -1;
    // Sem base de comparação: o primeiro frame do mundo novo não treme nem pisca.
    lastHp = -1;
    ghostFraction = 0;
    lastXp = -1;
    lastLevel = -1;
    shownBananas = -1;
    shownCards = -1;
    lastTextUpdateAt = 0;

    charName.textContent = world.data.characters[world.characterIndex]?.name ?? '?';
    mapName.textContent = world.data.maps.find((m) => m.id === world.mapId)?.name ?? world.mapId;
    const ability = ABILITY_DISPLAY[world.ability.kind];
    paintArt(skillIcon, world.ability.kind, 'solto', ability.icon);
    skillLabel.textContent = ability.label;
  }

  function syncPassives(world: World): void {
    weaponRow.setOpen(world.stats.weaponSlots);
    passiveRow.setOpen(world.stats.passiveSlots);
    for (let i = 0; i < world.data.upgrades.length; i++) {
      const stacks = world.upgradeStacks[i] ?? 0;
      if (stacks <= 0) continue;
      const def = world.data.upgrades[i]!;
      // Só efeito contínuo vira adesivo: cura instantânea (fallback Trocado)
      // não é estado de build — mostrá-la mentiria uma passiva ativa.
      // Arma de run também é estado de build (o número é o nível dela).
      if (def.effect === undefined && def.weapon === undefined) continue;

      let node = passiveNodes[i];
      if (node === null || node === undefined) {
        const icon = artIcon('hud-passive-icon', def.id, upgradeCategory(def), def.icon);
        const count = el('span', 'hud-passive-count', '');
        count.hidden = true;
        const root = el('div', def.weapon === undefined ? 'hud-passive' : 'hud-passive hud-passive-weapon', null);
        // Exibível completo para leitores/depuração (pointer-events none: sem tooltip).
        root.title = `${def.name} — ${def.effectLine}`;
        root.setAttribute('aria-label', root.title);
        root.append(icon, count);
        // Cada um ocupa a primeira vaga livre da própria fileira.
        (def.weapon === undefined ? passiveRow : weaponRow).place(root);
        node = { root, count, stacks: 0 };
        passiveNodes[i] = node;
      }
      if (node.stacks !== stacks) {
        // Stack novo num escudinho que já existia: pop (o 1º já entra animado).
        if (node.stacks > 0) juice(node.root, POP, 220, EASE_BOUNCE);
        node.stacks = stacks;
        node.count.textContent = `×${stacks}`;
        node.count.hidden = stacks < 2;
      }
    }
  }

  /** Escudinho de relíquia/evolução: entra uma vez e fica até o fim da run. */
  function addBadge(icon: HTMLElement, title: string, kind: 'relic' | 'evolution'): void {
    const root = el('div', `hud-passive hud-passive-${kind}`, null);
    root.title = title;
    root.setAttribute('aria-label', title);
    root.append(icon);
    extras.append(root);
    juice(root, POP, 320, EASE_BOUNCE);
  }

  function syncExtras(world: World): void {
    for (; shownEvolutions < world.evolutions.length; shownEvolutions++) {
      const def = defAt(world.data.evolutions, world.evolutions[shownEvolutions]);
      addBadge(artIcon('hud-passive-icon', def.id, 'fusao', def.icon), `${def.name} — ${def.effectLine}`, 'evolution');
    }
    for (; shownRelics < world.relics.length; shownRelics++) {
      const def = defAt(world.data.relics, world.relics[shownRelics]);
      addBadge(artIcon('hud-passive-icon', def.id, 'reliquia', def.icon), `${def.name} — ${def.effectLine}`, 'relic');
    }
  }

  /** Combo: texto só quando o número muda; a barra é transform por frame. */
  function updateCombo(frame: HudFrame, now: number): void {
    const comboNow = frame.combo.count >= COMBO_MIN_SHOWN ? frame.combo.count : 0;
    if (comboNow !== shownCombo) {
      const grew = comboNow > shownCombo;
      shownCombo = comboNow;
      combo.hidden = comboNow === 0;
      if (comboNow > 0) {
        setComboCount(`×${comboNow}`);
        // Destaque crescente: um degrau de tamanho por marco batido.
        const tier = comboTierFor(comboNow);
        if (tier !== comboTier) {
          comboTier = tier;
          combo.dataset['tier'] = String(tier);
        }
        if (grew && now - lastComboPopAt >= COMBO_POP_GAP_MS) {
          lastComboPopAt = now;
          juice(comboCount, POP, 150, EASE_OUT);
        }
      }
    }
    if (comboNow > 0) scaleCombo(clamp01(frame.combo.timeLeft));
    if (frame.combo.milestone >= 0) showShout(COMBO_MILESTONES[frame.combo.milestone]!.shout);
  }

  /** Contrato do orelhão: a barra do prazo é transform por frame. */
  function updateContractBar(world: World): void {
    const active = world.contract;
    if (contract.hidden !== (active === null)) contract.hidden = active === null;
    if (active !== null) scaleContract(clamp01(active.remainingSec / active.durationSec));
  }

  /**
   * Chefe: a tarja aparece com ele vivo; a vida é transform por frame.
   * O mini-chefe usa a MESMA tarja com outro selo (o chefe, quando chega, toma
   * o lugar).
   */
  function updateBossBar(world: World): void {
    const owner =
      world.boss.state === 'alive' ? 'boss' : world.miniBoss.state === 'alive' ? 'mini' : '';
    const bossAlive = owner !== '';
    if (owner !== bossBarOwner) {
      bossBarOwner = owner;
      boss.hidden = !bossAlive;
      // O combo desce um andar enquanto a tarja do chefe ocupa o lugar dele.
      element.classList.toggle('hud-boss-on', bossAlive);
      // O selo muda de texto E de cor (data-rank): chefe e mini-chefe não se confundem.
      boss.dataset['rank'] = owner;
      if (owner === 'boss' && world.bossConfig !== null) {
        const type = world.data.enemyTypes[world.bossConfig.typeIndex]!;
        bossTag.textContent = BOSS_TAG;
        bossName.textContent = `${type.icon} ${type.name}`;
      } else if (owner === 'mini' && world.miniBossConfig !== null) {
        const type = world.data.enemyTypes[world.miniBossConfig.typeIndex]!;
        const name = world.data.maps.find((m) => m.id === world.mapId)?.miniBoss?.name;
        bossTag.textContent = MINI_BOSS_TAG;
        bossName.textContent = `${type.icon} ${name ?? type.name}`;
      }
    }
    if (owner === 'boss') scaleBoss(clamp01(world.boss.hp / world.boss.maxHp));
    else if (owner === 'mini') scaleBoss(clamp01(world.miniBoss.hp / world.miniBoss.maxHp));
  }

  /**
   * Santinho: a barra enche enquanto o jogador espera em cima; fora dele, o
   * chip lista as maldições aceitas. Devolve se o chip está à vista.
   */
  function updateCurseBar(world: World): boolean {
    const channel = world.shrineChannel;
    const curseOn = channel.index >= 0 || world.curses.length > 0;
    if (curse.hidden === curseOn) curse.hidden = !curseOn;
    if (curseOn) {
      scaleCurse(
        channel.index >= 0 ? clamp01(channel.progress / world.data.shrines.channelSec) : 0,
      );
    }
    return curseOn;
  }

  /**
   * Sinais do frame → toasts e bordões. A ORDEM das chamadas é a ordem em que
   * os toasts empilham (e o último bordão do frame é o que fica na tela).
   */
  function announceSignals(world: World, frame: HudFrame): void {
    const signals = frame.signals;

    if (signals.miniBossArrived) {
      pushToast('👹 Mini-chefe na área: derrube e leve o baú');
      showShout('PLANTÃO NA ÁREA!');
    }
    if (signals.miniBossDefeated) pushToast('🧰 Mini-chefe caiu. Baú no chão, sem nota');
    for (const index of signals.evolutions) {
      const def = world.data.evolutions[index];
      if (def === undefined) continue;
      pushToast(`FUSÃO: ${def.name} — ${def.effectLine}`, [def.id, 'fusao', def.icon]);
      showShout('FUSÃO NA GAMBIARRA!');
    }
    for (const index of signals.relics) {
      const def = world.data.relics[index];
      if (def !== undefined) pushToast(`Relíquia: ${def.name}`, [def.id, 'reliquia', def.icon]);
    }
    if (signals.shrineEntered >= 0) {
      const shrine = world.shrines[signals.shrineEntered];
      const def = shrine === undefined ? undefined : world.data.curses[shrine.curseIndex];
      if (def !== undefined) pushToast(`${def.name}: ${def.line}`, [def.id, 'maldicao', '😈']);
    }
    for (const index of signals.curses) {
      const def = world.data.curses[index];
      if (def !== undefined) pushToast(`Promessa feita: ${def.name}`, [def.id, 'maldicao', '😈']);
    }
    if (signals.relics.length > 0 || signals.evolutions.length > 0) syncExtras(world);
    if (signals.bossArrived) {
      pushToast('🚨 O chefe chegou e não trouxe pão: derrube pra bater o ponto');
      showShout('OLHA O CHEFE AÍ!');
    }
    if (signals.hazardWarnings > 0 && world.hazardConfig !== null) {
      const vehicle = world.hazardConfig;
      pushToast(`${vehicle.icon} ${vehicle.name} vindo — sai da faixa!`);
    }
    for (const [signal, text] of COUNT_TOASTS) {
      if (signals[signal] > 0) pushToast(text);
    }
    // Figurinha que caiu: toast com a cara do bicho.
    for (const typeIndex of signals.cardDrops) {
      const type = world.data.enemyTypes[typeIndex];
      if (type !== undefined) pushToast(`🃏 ${type.icon} ${type.name}`);
    }
  }

  /** Vida: barra por frame; dano treme a senha e acende a barra. */
  function updateHp(world: World, now: number): void {
    const hp = world.player.hp;
    const hpFraction = clamp01(hp / world.stats.maxHp);
    scaleHp(hpFraction);
    const tookDamage = lastHp >= 0 && hp < lastHp - 0.01;
    // Fantasma por JS (não por transição CSS): a regeneração muda a vida a
    // cada frame, e uma transição reiniciada todo frame nunca andaria.
    const frameSec = Math.min(0.1, Math.max(0, (now - lastFrameAt) / 1000));
    lastFrameAt = now;
    if (tookDamage) ghostHoldUntil = now + HP_GHOST_HOLD_MS;
    if (calm || ghostFraction <= hpFraction) ghostFraction = hpFraction;
    else if (now >= ghostHoldUntil) {
      ghostFraction = Math.max(hpFraction, ghostFraction - HP_GHOST_DRAIN_PER_SEC * frameSec);
    }
    scaleHpGhost(ghostFraction);
    if (tookDamage && now - lastShakeAt >= HIT_SHAKE_GAP_MS) {
      lastShakeAt = now;
      juice(senha, SENHA_SHAKE, 240, 'linear');
      juice(hpFlash, [{ opacity: 0.85 }, { opacity: 0 }], 260, EASE_OUT);
    }
    lastHp = hp;
    // Vida baixa não espera os 5 Hz: o aviso entra no frame do golpe.
    const lowNow = hpFraction < LOW_HP_FRACTION && hp > 0;
    if (lowNow !== lowHp) {
      lowHp = lowNow;
      senha.classList.toggle('low', lowNow);
      lowFlag.textContent = lowNow ? 'NO SUFOCO!' : '';
      lowFlag.hidden = !lowNow;
      mapName.hidden = lowNow;
    }
  }

  /** XP: a cartela marca por frame; ganho pisca, rodada nova faz a festa. */
  function updateXp(world: World, now: number): void {
    const xpNow = world.player.xp;
    const level = world.player.level;
    scaleXp(clamp01(xpNow / world.player.xpToNext));
    if (lastLevel >= 0 && level > lastLevel) {
      // O nível é o número mais esperado da tela: sai na hora, não a 5 Hz.
      setLevel(String(level));
      juice(levelChip, LEVEL_UP_POP, 520, EASE_OUT);
      juice(xpFlash, [{ opacity: 1 }, { opacity: 0 }], 700, EASE_OUT);
    } else if (lastXp >= 0 && xpNow > lastXp && now - lastXpFlashAt >= XP_FLASH_GAP_MS) {
      lastXpFlashAt = now;
      juice(xpFlash, [{ opacity: 0.45 }, { opacity: 0 }], 240, EASE_OUT);
    }
    lastXp = xpNow;
    lastLevel = level;
  }

  /** Mini-placar a ~5 Hz: relógio, vivos, bananas e figurinhas da run. */
  function updateScoreboard(world: World): void {
    setTime(formatRunTime(world.time));
    setAlive(String(world.enemies.count));
    // Maldição rende banana fracionada: o placar mostra as inteiras.
    const bananas = Math.floor(world.bananasEarned);
    if (bananas !== shownBananas) {
      setBananas(`🍌 ${bananas}`);
      if (shownBananas >= 0 && bananas > shownBananas) juice(bananaText, POP, 180, EASE_OUT);
      shownBananas = bananas;
    }
    let cardsEarned = 0;
    for (const copies of world.cardsEarned) cardsEarned += copies;
    if (cardsEarned !== shownCards) {
      cardText.hidden = cardsEarned === 0;
      setCards(`🃏 ${cardsEarned}`);
      if (shownCards >= 0 && cardsEarned > shownCards) juice(cardText, POP, 260, EASE_BOUNCE);
      shownCards = cardsEarned;
    }
  }

  /** Texto do contrato ativo: nome, progresso da meta (se houver) e prazo. */
  function updateContractText(world: World): void {
    const active = world.contract;
    if (active === null) return;
    const def = world.data.orelhaoOffers[active.offerIndex]!;
    const seconds = Math.max(0, Math.ceil(active.remainingSec));
    const progress =
      def.effect.kind === 'killTarget'
        ? ` · ${Math.min(world.kills - active.killsAtStart, active.killTarget)}/${active.killTarget}`
        : '';
    setContract(`${def.name}${progress} · ${seconds}s`, [def.id, 'proposta', def.icon]);
  }

  /** Texto do chip de maldição: a espera no santinho, ou o resumo das aceitas. */
  function updateCurseText(world: World): void {
    const channel = world.shrineChannel;
    if (channel.index >= 0) {
      const def = defAt(world.data.curses, world.shrines[channel.index]?.curseIndex);
      setCurse(`${def.name} — fique em cima para aceitar`, [def.id, 'maldicao', '😈']);
      return;
    }
    const last = defAt(world.data.curses, world.curses[world.curses.length - 1]);
    setCurse(`Maldições ×${world.curses.length} · 🍌 ×${world.mods.banana.toFixed(2)}`, [
      last.id,
      'maldicao',
      '😈',
    ]);
  }

  return {
    update(world: World, perf: Perf, frame: HudFrame): void {
      if (world !== lastWorld) resetForWorld(world);
      const now = performance.now();
      calm = frame.reduceEffects || motionQuery?.matches === true;

      // --- Por frame: só transforms e os avisos do frame. ---------------------
      updateCombo(frame, now);
      updateContractBar(world);
      updateBossBar(world);
      // Esquiva: o véu desce com a recarga (cheio = acabou de usar).
      scaleDash(clamp01(world.player.dashCooldown / world.stats.dashCooldown));
      const curseOn = updateCurseBar(world);
      announceSignals(world, frame);
      updateHp(world, now);
      updateXp(world, now);
      scaleSkill(clamp01(world.player.abilityCooldown / world.stats.abilityCooldown));

      // --- ~5 Hz: textos e reconciliação dos escudinhos. ----------------------
      if (now - lastTextUpdateAt < UPDATE_INTERVAL_MS) return;
      lastTextUpdateAt = now;

      // maxHp efetivo (base + melhorias), senão "Marmita de Frango com Batata-Doce" dessincroniza.
      // A senha arredonda para cima: nunca mostra 000 com o jogador vivo.
      setHpNumber(String(Math.ceil(world.player.hp)).padStart(SENHA_DIGITS, '0'));
      setHpMax(`/${Math.round(world.stats.maxHp)}`);
      setLevel(String(world.player.level));
      setXpText(`${Math.floor(world.player.xp)}/${Math.ceil(world.player.xpToNext)} XP`);
      updateScoreboard(world);
      updateContractText(world);
      syncPassives(world);
      syncExtras(world);
      if (curseOn) updateCurseText(world);

      setPerf(
        `FPS ${perf.fps.toFixed(0)} · ` +
          `sim ${perf.simMs.toFixed(2)} ms · render ${perf.renderMs.toFixed(2)} ms`,
      );
    },
  };
}
