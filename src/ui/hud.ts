import type { World } from '../sim/world';
import type { Perf } from '../app/perf';
import type { AbilityDef } from '../data/characters';
import type { RunSignals } from '../sim/runSignals';
import type { ComboState } from '../app/combo';
import { COMBO_MILESTONES } from '../app/combo';
import { MAX_WEAPONS } from '../data/weapons';
import {
  el,
  injectScreenThemeOnce,
  injectStyleOnce,
  MEDIA_COMPACT,
} from './screens/screenTheme';
import type { ArtCategory } from './itemArt';
import { artIcon, paintArt, setRichText, upgradeCategory } from './itemArt';

/**
 * HUD da run no tema "placar esportivo BR" (2026-11-26, ver screenTheme):
 * barra de XP de ponta a ponta no topo (o medidor principal do gênero), crachá
 * do jogador com a vida, cronômetro de partida em visor LED, mini-placar,
 * escudo da habilidade com a recarga e escudinhos das passivas. DOM por cima
 * do canvas: texto nítido independente da resolução do render. O `#hud` do
 * index.html é só a camada (fixed + pointer-events none); todo o resto nasce
 * aqui, como nos overlays.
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
  /** "Reduzir efeitos" das configurações: sem bordões animados. */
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

/** Vida abaixo desta fração: a barra vira vermelho-promoção, pulsa e o crachá ganha a flâmula. */
const LOW_HP_FRACTION = 0.25;

/** Intervalos mínimos entre efeitos repetidos (ms): pop a cada abate viraria borrão. */
const XP_FLASH_GAP_MS = 160;
const HIT_SHAKE_GAP_MS = 220;
const COMBO_POP_GAP_MS = 70;
/** Fantasma do dano na barra de vida: espera, depois escorre (fração da barra por segundo). */
const HP_GHOST_HOLD_MS = 280;
const HP_GHOST_DRAIN_PER_SEC = 0.55;

const EASE_OUT = 'cubic-bezier(0.2, 0.8, 0.2, 1)';
const EASE_BOUNCE = 'cubic-bezier(0.22, 1.4, 0.36, 1)';

/**
 * Exibíveis da habilidade equipada, por ramo da união (exaustivo por tipo).
 * Exportado: o menu de pausa mostra a mesma carta da habilidade.
 */
export const ABILITY_DISPLAY: Record<AbilityDef['kind'], { icon: string; label: string }> = {
  mordida: { icon: '🦷', label: 'Mordida' },
  cartas: { icon: '🃏', label: 'Cartas' },
  fumaca: { icon: '💨', label: 'Fumaça' },
};

/** Escreve o texto só quando mudou; devolve se escreveu. */
function textCell(node: HTMLElement): (value: string) => boolean {
  let last: string | null = null;
  return (value) => {
    if (value === last) return false;
    last = value;
    node.textContent = value;
    return true;
  };
}

/** Como `textCell`, mas com os desenhos da casa no lugar dos emojis (ver itemArt). */
function richCell(
  node: HTMLElement,
): (value: string, lead?: readonly [string, ArtCategory, string?]) => boolean {
  let last: string | null = null;
  return (value, lead) => {
    const key = lead === undefined ? value : `${lead[0]}|${value}`;
    if (key === last) return false;
    last = key;
    setRichText(node, value, lead);
    return true;
  };
}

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

  // --- Barra de XP (topo, de ponta a ponta) + placa do nível. ---------------
  const levelChip = el('div', 'hud-level', '');
  const xpFill = el('div', 'hud-xp-fill', null);
  const xpFlash = el('div', 'hud-xp-flash', null);
  const xpText = el('span', 'hud-xp-text', '');
  const xpTrack = el('div', 'hud-xp-track', null);
  xpTrack.append(xpFill, xpFlash, xpText);
  const xp = el('div', 'hud-xp', null);
  // O separador só existe para o textContent (harness/leitores): "Nível 3 · 4/12 XP".
  xp.append(levelChip, el('span', 'hud-sep', ' · '), xpTrack);

  // --- Crachá do personagem (topo-esquerda): nome, mapa e vida. -------------
  const charName = el('span', 'hud-char', '');
  const mapName = el('span', 'hud-map', '');
  // Vida baixa por FORMA, não só cor: flâmula no lugar do nome do mapa.
  // (texto só enquanto vale: o harness lê o textContent de #hud como estado.)
  const lowFlag = el('span', 'hud-low-flag', '');
  lowFlag.hidden = true;
  const nameRow = el('div', 'hud-name-row', null);
  nameRow.append(charName, mapName, lowFlag);

  // "Fantasma" do dano: fica para trás e escorre até a vida nova.
  const hpGhost = el('div', 'hud-bar-ghost', null);
  const hpFill = el('div', 'hud-bar-fill', null);
  const hpFlash = el('div', 'hud-bar-flash', null);
  const hpText = el('span', 'hud-bar-text', '');
  const hpBar = el('div', 'hud-bar hud-hp', null);
  hpBar.append(hpGhost, hpFill, hpFlash, hpText);

  const badge = el('div', 'hud-badge hud-paper', null);
  badge.append(nameRow, hpBar);

  // --- Contrato do orelhão (sob o crachá): nome, progresso, prazo. ----------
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

  // Coluna esquerda: o contrato empilha sob o crachá sem depender da altura dele.
  const leftColumn = el('div', 'hud-left', null);
  leftColumn.append(badge, contract, curse);

  // --- Relógio da run (topo-CENTRO, grande — destaque pedido em 2026-11-24).
  const timeText = el('div', 'hud-timer hud-paper', '0:00');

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
  const skill = el('div', 'hud-skill hud-paper', null);
  skill.append(skillIcon, skillVeil, skillLabel);

  // Esquiva (2026-12-03): mesmo escudo da habilidade, com o véu da recarga.
  const dashVeil = el('div', 'hud-skill-cd', null);
  const dash = el('div', 'hud-skill hud-dash hud-paper', null);
  const dashIcon = el('div', 'hud-skill-icon', '');
  paintArt(dashIcon, 'esquiva', 'solto', '💨');
  dash.append(dashIcon, dashVeil, el('div', 'hud-skill-label', 'Esquiva'));

  const passives = el('div', 'hud-passives', null);
  // Pochete (2026-12-04): as vagas de arma ficam SEMPRE à vista, vazias
  // incluídas — o jogador vê quantas armas ainda cabem na run.
  const pouch = el('div', 'hud-pouch', null);
  pouch.setAttribute('aria-label', 'Armas da run');

  const kit = el('div', 'hud-kit', null);
  kit.append(skill, dash, pouch, passives);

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

  // --- Chefe (topo-centro, sob o cronômetro): nome e barra de vida. ---------
  const bossName = el('span', 'hud-boss-name', '');
  const bossFill = el('div', 'hud-boss-fill', null);
  const bossBar = el('div', 'hud-boss-bar', null);
  bossBar.append(bossFill);
  const boss = el('div', 'hud-boss', null);
  boss.append(bossName, bossBar);
  boss.hidden = true;

  element.append(xp, leftColumn, timeText, boss, rightColumn, combo, shout, kit, perfLine);

  // Instrumentação por opt-in: ?debug=1 liga no boot; F3 alterna durante a run.
  // (F3 não é tecla de jogo; o preventDefault segura o "localizar próxima".)
  if (new URLSearchParams(window.location.search).get('debug') === '1') {
    element.classList.add('hud-debug');
  }
  window.addEventListener('keydown', (event) => {
    if (event.code !== 'F3' || event.repeat || element.hidden) return;
    if (event.ctrlKey || event.altKey || event.metaKey) return;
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

  const setLevel = textCell(levelChip);
  const setXpText = textCell(xpText);
  const setHpText = textCell(hpText);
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

  function pushToast(text: string, lead?: readonly [string, ArtCategory, string?]): void {
    while (toasts.childElementCount >= MAX_TOASTS) toasts.firstElementChild?.remove();
    const toast = el('div', 'hud-toast hud-paper', null);
    setRichText(toast, text, lead);
    toasts.append(toast);
    window.setTimeout(() => toast.remove(), TOAST_MS);
  }

  function showShout(text: string): void {
    shout.textContent = text;
    shout.hidden = false;
    // Reinicia a animação se um bordão cair em cima do outro.
    shout.classList.remove('on');
    void shout.offsetWidth;
    shout.classList.add('on');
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
    passives.textContent = '';
    pouch.textContent = '';
    pouch.hidden = world.weapons.slots.length === 0;
    if (!pouch.hidden) {
      for (let n = 0; n < MAX_WEAPONS; n++) {
        const empty = el('div', 'hud-passive hud-passive-weapon hud-weapon-empty', null);
        empty.title = 'Vaga de arma — pegue uma no panfleto';
        empty.append(artIcon('hud-passive-icon', 'caixote', 'solto', '📦'));
        pouch.append(empty);
      }
    }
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
        // Arma ocupa a primeira vaga vazia da pochete; passiva vai para a fila.
        const vacancy = def.weapon === undefined ? null : pouch.querySelector('.hud-weapon-empty');
        if (vacancy !== null) vacancy.replaceWith(root);
        else passives.append(root);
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
    passives.append(root);
    juice(root, POP, 320, EASE_BOUNCE);
  }

  function syncExtras(world: World): void {
    for (; shownEvolutions < world.evolutions.length; shownEvolutions++) {
      const def = world.data.evolutions[world.evolutions[shownEvolutions]!]!;
      addBadge(artIcon('hud-passive-icon', def.id, 'fusao', def.icon), `${def.name} — ${def.effectLine}`, 'evolution');
    }
    for (; shownRelics < world.relics.length; shownRelics++) {
      const def = world.data.relics[world.relics[shownRelics]!]!;
      addBadge(artIcon('hud-passive-icon', def.id, 'reliquia', def.icon), `${def.name} — ${def.effectLine}`, 'relic');
    }
  }

  return {
    update(world: World, perf: Perf, frame: HudFrame): void {
      if (world !== lastWorld) resetForWorld(world);
      const now = performance.now();
      calm = frame.reduceEffects || motionQuery?.matches === true;

      // Combo: texto só quando o número muda; a barra é transform por frame.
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
      if (frame.combo.milestone >= 0 && !frame.reduceEffects) {
        showShout(COMBO_MILESTONES[frame.combo.milestone]!.shout);
      }
      // Contrato do orelhão: a barra do prazo é transform por frame.
      const active = world.contract;
      if (contract.hidden !== (active === null)) contract.hidden = active === null;
      if (active !== null) scaleContract(clamp01(active.remainingSec / active.durationSec));
      // Chefe: a barra aparece com ele vivo; a vida é transform por frame.
      // O mini-chefe usa a MESMA barra (o chefe, quando chega, toma o lugar).
      const owner =
        world.boss.state === 'alive' ? 'boss' : world.miniBoss.state === 'alive' ? 'mini' : '';
      const bossAlive = owner !== '';
      if (owner !== bossBarOwner) {
        bossBarOwner = owner;
        boss.hidden = !bossAlive;
        // O combo desce um andar enquanto a barra do chefe ocupa o lugar dele.
        element.classList.toggle('hud-boss-on', bossAlive);
        if (owner === 'boss' && world.bossConfig !== null) {
          const type = world.data.enemyTypes[world.bossConfig.typeIndex]!;
          bossName.textContent = `${type.icon} ${type.name}`;
        } else if (owner === 'mini' && world.miniBossConfig !== null) {
          const type = world.data.enemyTypes[world.miniBossConfig.typeIndex]!;
          const name = world.data.maps.find((m) => m.id === world.mapId)?.miniBoss?.name;
          bossName.textContent = `${type.icon} Mini-chefe: ${name ?? type.name}`;
        }
      }
      if (owner === 'boss') scaleBoss(clamp01(world.boss.hp / world.boss.maxHp));
      else if (owner === 'mini') scaleBoss(clamp01(world.miniBoss.hp / world.miniBoss.maxHp));

      // Esquiva: o véu desce com a recarga (cheio = acabou de usar).
      scaleDash(clamp01(world.player.dashCooldown / world.stats.dashCooldown));

      // Santinho: a barra enche enquanto o jogador espera em cima; fora dele,
      // o chip lista as maldições aceitas.
      const channel = world.shrineChannel;
      const curseOn = channel.index >= 0 || world.curses.length > 0;
      if (curse.hidden === curseOn) curse.hidden = !curseOn;
      if (curseOn) {
        scaleCurse(
          channel.index >= 0 ? clamp01(channel.progress / world.data.shrines.channelSec) : 0,
        );
      }

      if (frame.signals.miniBossArrived) {
        pushToast('👹 Mini-chefe na área — derrube para ganhar um baú!');
        if (!frame.reduceEffects) showShout('MINI-CHEFE!');
      }
      if (frame.signals.miniBossDefeated) pushToast('🧰 Mini-chefe caiu: baú no chão!');
      for (const index of frame.signals.evolutions) {
        const def = world.data.evolutions[index];
        if (def === undefined) continue;
        pushToast(`FUSÃO: ${def.name} — ${def.effectLine}`, [def.id, 'fusao', def.icon]);
        if (!frame.reduceEffects) showShout('FUSÃO!');
      }
      for (const index of frame.signals.relics) {
        const def = world.data.relics[index];
        if (def !== undefined) pushToast(`Relíquia: ${def.name}`, [def.id, 'reliquia', def.icon]);
      }
      if (frame.signals.shrineEntered >= 0) {
        const shrine = world.shrines[frame.signals.shrineEntered];
        const def = shrine === undefined ? undefined : world.data.curses[shrine.curseIndex];
        if (def !== undefined) pushToast(`${def.name}: ${def.line}`, [def.id, 'maldicao', '😈']);
      }
      for (const index of frame.signals.curses) {
        const def = world.data.curses[index];
        if (def !== undefined) pushToast(`Promessa feita: ${def.name}`, [def.id, 'maldicao', '😈']);
      }
      if (frame.signals.relics.length > 0 || frame.signals.evolutions.length > 0) {
        syncExtras(world);
      }
      if (frame.signals.bossArrived) {
        pushToast('🚨 O chefe chegou — derrube para bater o ponto!');
        if (!frame.reduceEffects) showShout('OLHA O CHEFE!');
      }
      if (frame.signals.hazardWarnings > 0 && world.hazardConfig !== null) {
        const vehicle = world.hazardConfig;
        pushToast(`${vehicle.icon} ${vehicle.name} vindo — sai da faixa!`);
      }
      if (frame.signals.deliveryWarnings > 0) {
        pushToast('🚚 Caiu do caminhão! Corre e pega UM caixote');
        if (!frame.reduceEffects) showShout('CAIU DO CAMINHÃO!');
      }
      if (frame.signals.cratesTaken > 0) {
        const index = frame.signals.crateContent;
        const def = index >= 0 ? world.data.upgrades[index] : undefined;
        const level = def === undefined ? 0 : (world.upgradeStacks[index] ?? 0);
        if (def === undefined) pushToast('No caixote só tinha uma raspadinha', ['raspadinha', 'solto', '🎟️']);
        else if (level <= 1) pushToast(`ARMA NOVA: ${def.name}`, [def.id, 'arma', def.icon]);
        else pushToast(`${def.name} subiu para o nível ${level}`, [def.id, 'arma', def.icon]);
        if (def !== undefined && level <= 1 && !frame.reduceEffects) showShout('ARMA NOVA!');
      }
      if (frame.signals.deliveriesExpired > 0) pushToast('🏃 O povo levou os caixotes!');
      if (frame.signals.eliteSpawns > 0) pushToast('⚠️ Elite na área: derrube e leve o baú');
      if (frame.signals.eliteKills > 0) pushToast('🧰 O elite largou um baú!');
      if (frame.signals.contractsWon > 0) pushToast('✅ Contrato cumprido!');
      if (frame.signals.contractsLost > 0) pushToast('❌ O bico furou');
      // Figurinha que caiu: toast com a cara do bicho.
      for (const typeIndex of frame.signals.cardDrops) {
        const type = world.data.enemyTypes[typeIndex];
        if (type !== undefined) pushToast(`🃏 ${type.icon} ${type.name}`);
      }

      // --- Vida: barra por frame; dano treme o crachá e acende a barra. ------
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
        juice(
          badge,
          [
            { transform: 'translate(0, 0)' },
            { transform: 'translate(-5px, 2px)' },
            { transform: 'translate(4px, -2px)' },
            { transform: 'translate(-2px, 1px)' },
            { transform: 'translate(0, 0)' },
          ],
          240,
          'linear',
        );
        juice(hpFlash, [{ opacity: 0.85 }, { opacity: 0 }], 260, EASE_OUT);
      }
      lastHp = hp;
      // Vida baixa não espera os 5 Hz: o aviso entra no frame do golpe.
      const lowNow = hpFraction < LOW_HP_FRACTION && hp > 0;
      if (lowNow !== lowHp) {
        lowHp = lowNow;
        badge.classList.toggle('low', lowNow);
        lowFlag.textContent = lowNow ? 'NO SUFOCO!' : '';
        lowFlag.hidden = !lowNow;
        mapName.hidden = lowNow;
      }

      // --- XP: a barra enche por frame; ganho pisca, nível novo faz a festa. -
      const xpNow = world.player.xp;
      const level = world.player.level;
      scaleXp(clamp01(xpNow / world.player.xpToNext));
      if (lastLevel >= 0 && level > lastLevel) {
        // O nível é o número mais esperado da tela: sai na hora, não a 5 Hz.
        setLevel(`Nível ${level}`);
        juice(
          levelChip,
          [
            { transform: 'scale(1.7) rotate(-5deg)' },
            { transform: 'scale(0.94) rotate(1deg)', offset: 0.6 },
            { transform: 'scale(1) rotate(0)' },
          ],
          520,
          EASE_OUT,
        );
        juice(xpFlash, [{ opacity: 1 }, { opacity: 0 }], 700, EASE_OUT);
      } else if (lastXp >= 0 && xpNow > lastXp && now - lastXpFlashAt >= XP_FLASH_GAP_MS) {
        lastXpFlashAt = now;
        juice(xpFlash, [{ opacity: 0.45 }, { opacity: 0 }], 240, EASE_OUT);
      }
      lastXp = xpNow;
      lastLevel = level;

      scaleSkill(clamp01(world.player.abilityCooldown / world.stats.abilityCooldown));

      if (now - lastTextUpdateAt < UPDATE_INTERVAL_MS) return;
      lastTextUpdateAt = now;

      // maxHp efetivo (base + melhorias), senão "Marmita de Frango com Batata-Doce" dessincroniza.
      setHpText(`${Math.ceil(hp)}/${Math.round(world.stats.maxHp)}`);
      setLevel(`Nível ${level}`);
      setXpText(`${Math.floor(xpNow)}/${Math.ceil(world.player.xpToNext)} XP`);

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
      for (const n of world.cardsEarned) cardsEarned += n;
      if (cardsEarned !== shownCards) {
        cardText.hidden = cardsEarned === 0;
        setCards(`🃏 ${cardsEarned}`);
        if (shownCards >= 0 && cardsEarned > shownCards) juice(cardText, POP, 260, EASE_BOUNCE);
        shownCards = cardsEarned;
      }

      if (active !== null) {
        const def = world.data.orelhaoOffers[active.offerIndex]!;
        const seconds = Math.max(0, Math.ceil(active.remainingSec));
        const progress =
          def.effect.kind === 'killTarget'
            ? ` · ${Math.min(world.kills - active.killsAtStart, active.killTarget)}/${active.killTarget}`
            : '';
        setContract(`${def.name}${progress} · ${seconds}s`, [def.id, 'proposta', def.icon]);
      }

      syncPassives(world);
      syncExtras(world);

      if (curseOn) {
        if (channel.index >= 0) {
          const def = world.data.curses[world.shrines[channel.index]!.curseIndex]!;
          setCurse(`${def.name} — fique em cima para aceitar`, [def.id, 'maldicao', '😈']);
        } else {
          const last = world.data.curses[world.curses[world.curses.length - 1]!]!;
          setCurse(`Maldições ×${world.curses.length} · 🍌 ×${world.mods.banana.toFixed(2)}`, [
            last.id,
            'maldicao',
            '😈',
          ]);
        }
      }

      setPerf(
        `FPS ${perf.fps.toFixed(0)} · ` +
          `sim ${perf.simMs.toFixed(2)} ms · render ${perf.renderMs.toFixed(2)} ms`,
      );
    },
  };
}

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

/** "m:ss" do tempo de run. Exportado: o menu de pausa mostra o mesmo relógio. */
export function formatRunTime(seconds: number): string {
  const total = Math.floor(seconds);
  const mm = Math.floor(total / 60);
  const ss = total % 60;
  return `${mm}:${String(ss).padStart(2, '0')}`;
}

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
const HUD_CSS = `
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
