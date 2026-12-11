/**
 * ARMAS DE RUN (2026-12-03): armas extras da partida. Cada arma é uma
 * melhoria comum (`UpgradeDef` com o campo `weapon`): o stack É o nível da
 * arma. Desde 2026-12-07 a arma NOVA vem do "Panfleto na Esquina" enquanto
 * houver vaga (stat `build.weaponSlots`, ver `WEAPON_SLOTS_BASE` e
 * `BUILD_SLOTS_MAX` em `data/upgrades.ts`); com as vagas cheias ele só
 * oferece NÍVEL de arma em mãos. Elas atiram sozinhas, em paralelo à
 * habilidade do personagem, e nenhuma repete o desenho das três habilidades
 * base (mordida em leque, carta bumerangue, pulso de fumaça).
 *
 * Regras comuns (sistema em `sim/systems/weapons.ts`):
 * - dano FIXO por nível × o mesmo multiplicador de dano da habilidade
 *   (`stats.abilityDamage / base`): Creatina, relíquias e árvore valem aqui;
 * - sem crítico, sem empurrão e sem figurinha do álbum (não consome o RNG da
 *   sim — o que precisa de sorteio usa o `weaponRng` próprio);
 * - sem alvo no alcance a arma NÃO dispara e a recarga não gasta.
 *
 * - ACESSÓRIOS DE ARMA (2026-12-07, em `data/upgrades.ts`): melhorias que
 *   valem para todas as armas em mãos — +1 projétil/ataque, recarga, área.
 *
 * Os números são hipótese de balanceamento: ajustar AQUI.
 */
import type { UpgradeDef } from './upgrades';

/**
 * Desenho da arma (cada um tem um ramo no sistema e na apresentação):
 * - `orbit`:  peças girando em volta do jogador; fere quem encosta.
 * - `rocket`: projétil até o inimigo mais próximo; explode em área.
 * - `ball`:   projétil em linha reta que ATRAVESSA a horda.
 * - `chain`:  raio instantâneo que salta de inimigo em inimigo.
 * - `puddle`: poça largada aos pés; fere por pulsos quem fica em cima.
 * - `drop`:   cai do céu em inimigos sorteados, com atraso; fere em área.
 */
export type WeaponKind = 'orbit' | 'rocket' | 'ball' | 'chain' | 'puddle' | 'drop';

export const WEAPON_KINDS: readonly WeaponKind[] = [
  'orbit',
  'rocket',
  'ball',
  'chain',
  'puddle',
  'drop',
];

/** Um nível da arma. O significado de `count`/`area`/`cooldown` é por desenho. */
export interface WeaponLevel {
  /** Dano por acerto (ou por pulso, na poça). */
  damage: number;
  /**
   * Recarga entre disparos (s). No `orbit` é a janela entre dois acertos da
   * peça no MESMO inimigo.
   */
  cooldown: number;
  /**
   * orbit: peças girando · rocket/ball/drop: projéteis por disparo ·
   * chain: inimigos atingidos por raio · puddle: poças por disparo (1 na
   * tabela; o acessório "+1 projétil" soma aqui em todos os desenhos).
   */
  count: number;
  /**
   * orbit: raio da órbita · rocket/drop: raio da explosão · ball: raio da
   * bola · chain: alcance de cada salto · puddle: raio da poça. (u)
   */
  area: number;
  /** Texto do panfleto para ESTE nível (o que o lance entrega). */
  line: string;
}

export interface WeaponDef {
  kind: WeaponKind;
  /**
   * Alcance para achar alvo (u). `orbit` ignora; na `puddle` é a distância
   * em que precisa haver inimigo para a poça ser largada.
   */
  range: number;
  /** Velocidade do projétil (u/s); no `orbit`, giro em rad/s. */
  speed: number;
  /**
   * rocket/ball: vida máxima do projétil (s) · puddle: duração da poça ·
   * drop: atraso da queda. `orbit`/`chain` ignoram.
   */
  duration: number;
  /** Raio de contato do projétil/peça (u). `ball` usa `area` do nível. */
  hitRadius: number;
  /** Um item por nível; o tamanho é o `maxStacks` da melhoria. */
  levels: WeaponLevel[];
}

/** Intervalo entre pulsos de dano da poça (s). */
export const PUDDLE_TICK_SEC = 0.5;
/** Distância das poças extras (acessório) ao jogador, em raios de poça. */
export const PUDDLE_EXTRA_OFFSET = 1.6;
/** Espera até o PRIMEIRO pulso da poça (s): quem já está em cima sente ela cair. */
export const PUDDLE_FIRST_PULSE_SEC = 0.1;
/** Janela em que um inimigo atravessado pela bola não leva outro acerto dela (s). */
export const BALL_REHIT_SEC = 0.45;
/** Abertura entre projéteis de um mesmo disparo múltiplo (rad). */
export const SALVO_SPREAD = 0.3;

function weapon(
  id: string,
  icon: string,
  name: string,
  effectLine: string,
  def: WeaponDef,
): UpgradeDef {
  return { id, icon, name, effectLine, maxStacks: def.levels.length, weapon: def };
}

/** As armas, na ordem em que entram na tabela de melhorias. */
export const weaponUpgrades: UpgradeDef[] = [
  weapon('peao', '🪀', 'Pião de Madeira', 'Piões giram em volta e ralam a canela de quem encosta', {
    kind: 'orbit',
    range: 0,
    speed: 3.4,
    duration: 0,
    hitRadius: 0.75,
    levels: [
      { damage: 7, cooldown: 0.5, count: 1, area: 2.6, line: 'Um pião gira em volta e rala a canela de quem encosta' },
      { damage: 7, cooldown: 0.5, count: 2, area: 2.6, line: '+1 pião (2 girando)' },
      { damage: 10, cooldown: 0.5, count: 2, area: 3.0, line: '+3 de dano e órbita mais larga' },
      { damage: 10, cooldown: 0.45, count: 3, area: 3.0, line: '+1 pião (3 girando)' },
      { damage: 14, cooldown: 0.4, count: 4, area: 3.2, line: '+1 pião (4 girando) e +4 de dano' },
    ],
  }),
  weapon('rojao', '🧨', 'Rojão de São João', 'Vai no inimigo mais próximo e explode em área. Vizinho odeia', {
    kind: 'rocket',
    range: 17,
    speed: 16,
    duration: 1.5,
    hitRadius: 0.6,
    levels: [
      { damage: 18, cooldown: 2.6, count: 1, area: 2.3, line: 'Rojão no inimigo mais próximo: explode em área' },
      { damage: 25, cooldown: 2.6, count: 1, area: 2.3, line: '+7 de dano' },
      { damage: 25, cooldown: 2.5, count: 2, area: 2.5, line: '+1 rojão por disparo' },
      { damage: 29, cooldown: 2.1, count: 2, area: 3.0, line: 'Explosão maior e recarga mais curta' },
      { damage: 34, cooldown: 2.0, count: 3, area: 3.2, line: '+1 rojão (3 por disparo) e +5 de dano' },
    ],
  }),
  weapon('capotao', '⚽', 'Chute de Capotão', 'Bicuda em linha reta que atravessa a horda', {
    kind: 'ball',
    range: 18,
    speed: 18,
    duration: 1.1,
    hitRadius: 0,
    levels: [
      { damage: 14, cooldown: 2.3, count: 1, area: 0.9, line: 'Bicuda em linha reta: atravessa todo mundo' },
      { damage: 20, cooldown: 2.3, count: 1, area: 0.9, line: '+6 de dano' },
      { damage: 20, cooldown: 1.8, count: 1, area: 1.05, line: 'Recarga mais curta e bola maior' },
      { damage: 23, cooldown: 1.8, count: 2, area: 1.05, line: '+1 bola por chute' },
      { damage: 30, cooldown: 1.6, count: 3, area: 1.25, line: '+1 bola (3 por chute) e +7 de dano' },
    ],
  }),
  weapon('gatoluz', '⚡', 'Gato de Luz', 'Raio do gato no poste: salta de inimigo em inimigo', {
    kind: 'chain',
    range: 11,
    speed: 0,
    duration: 0,
    hitRadius: 0,
    levels: [
      { damage: 12, cooldown: 2.0, count: 3, area: 5, line: 'Raio do gato no poste: salta entre 3 inimigos' },
      { damage: 12, cooldown: 2.0, count: 4, area: 5.5, line: 'Salta em +1 inimigo (4)' },
      { damage: 17, cooldown: 1.9, count: 4, area: 5.5, line: '+5 de dano' },
      { damage: 17, cooldown: 1.6, count: 5, area: 6, line: 'Salta em +1 inimigo (5) e recarga mais curta' },
      { damage: 23, cooldown: 1.5, count: 7, area: 6.5, line: 'Salta em 7 inimigos e +6 de dano' },
    ],
  }),
  weapon('dende', '🫕', 'Dendê Fervendo', 'Larga poças de azeite fervendo que fritam quem pisa', {
    kind: 'puddle',
    range: 14,
    speed: 0,
    duration: 4,
    hitRadius: 0,
    levels: [
      { damage: 5, cooldown: 4.0, count: 1, area: 2.2, line: 'Larga uma poça de azeite fervendo: frita quem pisa' },
      { damage: 5, cooldown: 4.0, count: 1, area: 2.8, line: 'Poça maior' },
      { damage: 8, cooldown: 3.8, count: 1, area: 2.8, line: '+3 de dano por pulso' },
      { damage: 8, cooldown: 2.9, count: 1, area: 3.1, line: 'Larga poças com mais frequência' },
      { damage: 12, cooldown: 2.6, count: 1, area: 3.5, line: 'Poça enorme e +4 de dano por pulso' },
    ],
  }),
  weapon('chuvacoco', '🥥', 'Chuva de Coco', 'Cocos despencam do céu na moleira da horda', {
    kind: 'drop',
    range: 13,
    speed: 0,
    duration: 0.7,
    hitRadius: 0,
    levels: [
      { damage: 22, cooldown: 3.0, count: 1, area: 2.0, line: 'Um coco despenca num inimigo e racha em área' },
      { damage: 22, cooldown: 3.0, count: 2, area: 2.0, line: '+1 coco por chuva' },
      { damage: 30, cooldown: 2.9, count: 2, area: 2.2, line: '+8 de dano' },
      { damage: 30, cooldown: 2.5, count: 3, area: 2.4, line: '+1 coco (3 por chuva)' },
      { damage: 36, cooldown: 2.3, count: 4, area: 2.7, line: '+1 coco (4 por chuva) e +6 de dano' },
    ],
  }),
];
