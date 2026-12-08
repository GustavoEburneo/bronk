import type { ObstacleField } from './obstacles';
import { buildObstacleField, pushOutOfObstacles, pushed } from './obstacles';
import type { GameData } from '../data/tables';
import type { StatSource } from '../data/upgrades';
import type { AbilityDef } from '../data/characters';
import { CARD_POOL_CAPACITY } from '../data/characters';
import type { Rng } from './rng';
import { mulberry32 } from './rng';
import { albumDamageBonus } from '../data/album';
import type { SpawnPhase } from '../data/enemies';
import type { DeliveryDef, HazardDef } from '../data/maps';
import type { CardPool, EnemyPool, OrbPool } from './pool';
import { createCardPool, createEnemyPool, createOrbPool } from './pool';
import type { EffectiveStats } from './stats';
import { createEffectiveStats } from './stats';

import type { WeaponsState } from './weaponState';
import { createWeaponsState } from './weaponState';

/** Eventos efêmeros de um tick: o array é esvaziado no início do tick seguinte. */
export type SimEvent =
  | { type: 'biteFired' }
  | { type: 'cardFired' }
  | { type: 'smokeFired' }
  /**
   * UM evento AGREGADO por aplicação de dano de habilidade por tick (mordida:
   * count 1; fumaça: 1 por pulso com count = atingidos; cartas: 1 por carta
   * por tick), nunca 1 por inimigo — o teto de vozes do áudio começa no
   * formato do dado. `critCount` = acertos críticos do lote; `x`/`z` =
   * posição do 1º inimigo atingido. Ordem no lote de um golpe:
   * `*Fired` → `enemyHit` → `enemyDied`s. Golpe que não fere não emite nada.
   */
  | { type: 'enemyHit'; count: number; critCount: number; x: number; z: number }
  | { type: 'enemyDied'; x: number; z: number }
  | { type: 'levelUp'; level: number }
  | { type: 'playerDied' }
  /** Orelhão atendido (2026-11-24): prêmio em bananas já creditado na run. */
  | { type: 'orelhaoAnswered'; x: number; z: number; reward: number }
  /** Chefe derrotado (2026-12-03): a run fechou em `victory` neste tick. */
  | { type: 'bossDefeated' };

/**
 * Fase do cronograma de spawn compilada por `createWorld` para forma indexada
 * (a sim não faz lookup de string no tick): tipos com peso > 0, na ordem da
 * tabela, com pesos acumulados — 1 `rng.next()` sorteia pelo acumulado.
 */
export interface CompiledSpawnPhase {
  fromTime: number;
  /** Índices em `data.enemyTypes` dos tipos com peso > 0. */
  typeIndices: number[];
  /** Pesos acumulados, alinhados com `typeIndices`; o último é o total. */
  cumulativeWeights: number[];
}

/**
 * Orelhão que tocou na run (2026-11-24): atender exige chegar a `answerRadius`
 * do aparelho com `requirement` abates acumulados — prêmio em bananas igual ao
 * requisito. Sistema `updateOrelhoes`; config em `data.orelhoes`.
 */
export interface OrelhaoState {
  x: number;
  z: number;
  /** Abates mínimos para atender este aparelho. */
  requirement: number;
  answered: boolean;
}

/**
 * Item no chão (2026-12-03): o BAÚ de elite/mini-chefe (escolha de relíquia,
 * ver `sim/relics.ts`) ou uma raspadinha avulsa.
 */
export type PickupState =
  | { x: number; z: number; kind: 'bau' | 'raspadinha' }
  | CratePickup;

/**
 * Caixote do "Caiu do Caminhão" (2026-12-04): encostar leva o conteúdo na
 * hora (sem modal) e os irmãos da mesma entrega somem.
 */
export interface CratePickup {
  x: number;
  z: number;
  kind: 'caixote';
  /** Índice em `data.upgrades` da arma (nova ou +1 nível); −1 = raspadinha. */
  upgradeIndex: number;
  /** Entrega de origem (0, 1, 2…): os caixotes de uma entrega são irmãos. */
  deliveryId: number;
  /** Relógio da run em que "o povo leva" (s). */
  expiresAt: number;
}

/** "Caiu do Caminhão" na run; ver `sim/systems/delivery.ts`. */
export interface DeliveryState {
  state: 'idle' | 'warning' | 'passing';
  /** Entregas já iniciadas (índice da próxima em `deliveryConfig.atSec`). */
  started: number;
  /** Contagem regressiva do aviso (vale em `warning`). */
  timer: number;
  /** Eixo do movimento (0 = X, 1 = Z), sentido e coordenada fixa da faixa. */
  axis: 0 | 1;
  dir: 1 | -1;
  lane: number;
  /** Ponto central da entrega no eixo do movimento. */
  center: number;
  /** FRENTE do caminhão no eixo do movimento (e a do tick anterior, p/ render). */
  pos: number;
  prevPos: number;
  /** Conteúdo sorteado no aviso (um por caixote) e quantos já caíram. */
  contents: number[];
  dropped: number;
  /** Caixotes pegos e entregas perdidas (a apresentação lê por diferença). */
  taken: number;
  expired: number;
  /** Último conteúdo pego (índice em `data.upgrades`, −1 = raspadinha). */
  lastTaken: number;
}

/** Baú aberto: relíquias oferecidas (índices em `data.relics`). */
export interface RelicChoiceState {
  options: number[];
}

/** Mini-chefe do mapa compilado para índices. */
export interface CompiledMiniBoss {
  typeIndex: number;
  atSec: number;
  hp: number;
  damageMult: number;
  xpMult: number;
  scale: number;
  bananas: number;
}

/** Situação do mini-chefe na run (a HUD lê `hp`/`maxHp` daqui). */
export interface MiniBossState {
  state: 'pending' | 'alive' | 'defeated';
  hp: number;
  maxHp: number;
}

/** Botijão do mapa; ver `sim/systems/explosives.ts`. */
export interface ExplosiveState {
  x: number;
  z: number;
  state: 'ready' | 'fuse' | 'cooldown';
  /** Pavio restante (`fuse`) ou tempo até voltar (`cooldown`). */
  timer: number;
  /** Tick da última explosão (-1 = nunca); só a apresentação lê. */
  blastTick: number;
}

/** Santinho de maldição; ver `sim/systems/shrines.ts`. */
export interface ShrineState {
  x: number;
  z: number;
  /** Índice em `data.curses`. */
  curseIndex: number;
  taken: boolean;
}

/** Quem deu o último golpe no jogador (`PlayerState.lastHitSource`). */
export const HitSource = {
  None: -1,
  /** Veículo do mapa. */
  Hazard: -2,
} as const;

/** Raspadinha aberta; ver `sim/scratchCard.ts`. */
export interface ScratchCardState {
  /** Índices em `data.upgrades` dos prêmios (1, 3 ou 5), na ordem de revelação. */
  prizes: number[];
}

/** Chefe do mapa compilado para índices (a sim não faz lookup de string no tick). */
export interface CompiledBoss {
  typeIndex: number;
  atSec: number;
  summonTypeIndex: number;
  summonCount: number;
  summonEverySec: number;
  summonRadius: number;
  spawnRateMult: number;
  victoryBananas: number;
}

/** Veículo da cidade na run; ver `sim/systems/hazards.ts`. */
export interface HazardState {
  state: 'idle' | 'warning' | 'passing';
  /** Relógio da próxima passagem (vale em `idle`). */
  nextAt: number;
  /** Contagem regressiva do aviso (vale em `warning`). */
  timer: number;
  /** Eixo do movimento: 0 = ao longo de X, 1 = ao longo de Z. */
  axis: 0 | 1;
  /** Sentido (+1/−1) e coordenada fixa da faixa no eixo perpendicular. */
  dir: 1 | -1;
  lane: number;
  /** FRENTE do veículo no eixo do movimento (e a do tick anterior, p/ render). */
  pos: number;
  prevPos: number;
  /** Avisos dados e passagens completas (a apresentação lê por diferença). */
  warnings: number;
  passes: number;
}

/** Situação do chefe na run; `hp`/`x`/`z` valem enquanto `state === 'alive'`. */
export interface BossState {
  state: 'pending' | 'alive' | 'defeated';
  hp: number;
  maxHp: number;
  x: number;
  z: number;
  summonTimer: number;
}

/** Proposta do orelhão aberta (2026-12-03); ver `sim/orelhaoOffer.ts`. */
export interface OrelhaoOfferState {
  /** Índice em `data.orelhaoOffers`. */
  offerIndex: number;
  /** Bananas pagas na RECUSA (o requisito do orelhão atendido). */
  declineReward: number;
  /** Meta de abates se a proposta for `killTarget`; 0 nas demais. */
  killTarget: number;
}

/** Contrato do orelhão em andamento; ver `systems/contract.ts`. */
export interface ContractState {
  offerIndex: number;
  remainingSec: number;
  durationSec: number;
  /** `world.kills` no momento do aceite (o progresso é a diferença). */
  killsAtStart: number;
  killTarget: number;
}

/**
 * Multiplicadores TEMPORÁRIOS de contrato, todos 1 sem contrato ativo. Lidos
 * no ponto de uso por spawn, XP, bananas e movimento dos inimigos — `x * 1`
 * é exato em ponto flutuante, então runs sem contrato são bit a bit as de
 * antes (determinismo e cenários congelados intactos).
 */
export interface ContractMods {
  spawnRate: number;
  xp: number;
  banana: number;
  enemySpeed: number;
  /** Só as maldições mexem aqui (dano de contato dos inimigos). */
  enemyDamage: number;
}

export interface PlayerState {
  x: number;
  z: number;
  prevX: number;
  prevZ: number;
  facingX: number;
  facingZ: number;
  hp: number;
  level: number;
  xp: number;
  xpToNext: number;
  /** Cooldown da habilidade equipada (mordida, cartas ou fumaça), em segundos. */
  abilityCooldown: number;
  invulnTimer: number;
  state: 'alive' | 'dead';
  /**
   * Pulo (2026-11-24, movido da apresentação para a SIM): altura atual acima
   * do chão (u) e velocidade vertical. Acima de `JUMP_CLEAR_HEIGHT` o dano de
   * contato não acerta — por isso o pulo é estado determinístico, integrado em
   * `updatePlayerMovement`. O movimento XZ, alcances e habilidades seguem 2D.
   */
  jumpOffset: number;
  jumpVelocity: number;
  prevJumpOffset: number;
  /**
   * Último golpe SOFRIDO, para a apresentação (vinheta de dano e número —
   * 2026-11-24): tick (-1 = nunca) e dano. `contactDamage` escreve; nenhum
   * sistema da sim lê.
   */
  lastHitTick: number;
  lastHitDamage: number;
  /**
   * Autor do último golpe (2026-12-03, causa da morte na tela de fim): índice
   * em `data.enemyTypes`, ou um `HitSource` negativo; e o rank do inimigo.
   */
  lastHitSource: number;
  lastHitRank: number;
  /**
   * ESQUIVA (2026-12-03): tempo restante da arrancada, recarga restante,
   * direção travada no início e total de esquivas (a apresentação lê por
   * diferença). Integrada em `updatePlayerMovement`.
   */
  dashTimer: number;
  dashCooldown: number;
  dashDirX: number;
  dashDirZ: number;
  dashCount: number;
}

/**
 * Escolha de melhoria aberta ("Panfleto na Esquina"). A sim NÃO se pausa:
 * ela só expõe este estado; quem deixa de chamar `tick` enquanto a escolha
 * está aberta é o gameLoop. A UI resolve com `chooseUpgrade`/`rerollChoice`.
 */
export interface UpgradeChoice {
  /** Índices em `data.upgrades` das opções sorteadas (3, ou 1 no fallback). */
  options: number[];
  /** Reroll grátis ainda disponível para esta escolha (1 por level-up). */
  rerollAvailable: boolean;
}

/** Seleção de partida vinda das telas (ou dos overrides `?personagem=`/`?mapa=`). */
export interface MatchSelection {
  /** Id em `data.characters` (ex.: 'capivara', 'carteiro'). */
  characterId: string;
  /** Id de mapa JOGÁVEL em `data.maps`; padrão/undefined: o primeiro jogável. */
  mapId?: string | undefined;
  /**
   * Níveis comprados na Loja de Talentos, alinhados por índice com
   * `data.talents` (o integrador lê do cofre persistido). Padrão/undefined:
   * nenhum talento — a sim não conhece persistência.
   */
  talentRanks?: readonly number[] | undefined;
  /**
   * Cópias de figurinha do álbum por tipo, alinhadas por índice com
   * `data.enemyTypes` (o integrador lê do cofre). Viram o bônus de dano por
   * tipo (`albumDamageMult`). Padrão/undefined: álbum vazio.
   */
  albumCopies?: readonly number[] | undefined;
  /**
   * Nós comprados na árvore de habilidades do personagem (o integrador lê do
   * cofre): fontes extras de stat fixas pela partida. Padrão: nenhuma.
   */
  masterySources?: readonly StatSource[] | undefined;
  /**
   * Semente do RNG PRÓPRIO dos drops de figurinha (`dropRng`): separado do
   * RNG da sim para a coleção não alterar as sequências de spawn/crit.
   * Padrão: `DEFAULT_DROP_SEED` (determinístico nos testes).
   */
  dropSeed?: number | undefined;
}

/** Semente padrão do `dropRng` (data da decisão do álbum). */
export const DEFAULT_DROP_SEED = 20261119;

export interface World {
  readonly data: GameData;
  readonly rng: Rng;
  /** Índice do personagem equipado em `data.characters`. */
  readonly characterIndex: number;
  /** Habilidade equipada (referência à ability do personagem). */
  readonly ability: AbilityDef;
  /** Id do mapa da partida (em `data.maps`). */
  readonly mapId: string;
  /** Cache de `maps[].arena.halfSize` do mapa escolhido. */
  readonly arenaHalfSize: number;
  /** Obstáculos do mapa (props sólidos em grade); vazio em mapa sem recheio. */
  readonly obstacles: ObstacleField;
  /** Cronograma de spawn compilado (índices + pesos acumulados por fase). */
  readonly spawnSchedule: CompiledSpawnPhase[];
  tickCount: number;
  /** Tempo simulado em segundos. */
  time: number;
  /** `victory` (2026-12-03): chefe derrotado; congela o mundo como `gameOver`. */
  status: 'running' | 'gameOver' | 'victory';
  player: PlayerState;
  enemies: EnemyPool;
  orbs: OrbPool;
  /** Cartas em voo (só a habilidade 'cartas' usa; vazio para as demais). */
  cards: CardPool;
  events: SimEvent[];
  spawnAccumulator: number;
  /** Stacks aplicados por melhoria, alinhado por índice com `data.upgrades`. */
  upgradeStacks: number[];
  /** Níveis de talento da partida (fixos; a loja só existe no menu). */
  readonly talentRanks: readonly number[];
  /**
   * Bananas ganhas NESTA run (drop por chance no abate + prêmios fixos). O
   * integrador credita no cofre persistido no fim da run; a sim só conta.
   */
  bananasEarned: number;
  /** Abates NESTA run (total e por tipo, alinhado com `data.enemyTypes`). */
  kills: number;
  killsByType: number[];
  /**
   * Orbes de XP coletados NESTA run (2026-12-03). Só a apresentação lê (som
   * de coleta, por diferença entre frames — padrão "estado + janela", que não
   * perde nada em frames com vários ticks); nenhum sistema da sim depende dele.
   */
  orbsCollected: number;
  /**
   * Figurinhas dropadas NESTA run por tipo (alinhado com `data.enemyTypes`).
   * Creditadas ao álbum persistido no fim da run, como as bananas.
   */
  cardsEarned: number[];
  /**
   * Multiplicador de dano CONTRA cada tipo (alinhado com `data.enemyTypes`):
   * 1 + bônus do maior degrau do álbum atingido com as cópias da seleção.
   * Fixo pela partida (o álbum só cresce no fim da run).
   */
  readonly albumDamageMult: readonly number[];
  /** RNG próprio dos drops de figurinha (1 roll por abate; ver `dropSeed`). */
  readonly dropRng: Rng;
  /**
   * RNG próprio do drop de BANANA (1 roll por abate; semente derivada do
   * `dropSeed`): não toca o RNG da sim nem a sequência das figurinhas.
   */
  readonly bananaRng: Rng;
  /** Orelhões que já tocaram (spawn pelo relógio; ver `updateOrelhoes`). */
  orelhoes: OrelhaoState[];
  /**
   * RNG PRÓPRIO das posições de orelhão (semente derivada do `dropSeed`):
   * como o do álbum, nunca toca as sequências do RNG da sim — spawn e crit
   * continuam reproduzindo as runs congeladas dos testes.
   */
  readonly orelhaoRng: Rng;
  /**
   * RNG PRÓPRIO dos eventos da leva de 2026-12-03 (elites, chefe, raspadinha,
   * veículos): como `dropRng`/`orelhaoRng`, nunca toca o RNG da sim.
   */
  readonly eventRng: Rng;
  /** Elites do mapa: tipo (índice; -1 = mapa sem elite) e horários. */
  readonly eliteTypeIndex: number;
  readonly eliteTimes: readonly number[];
  elitesSpawned: number;
  elitesKilled: number;
  /** Chefe do mapa compilado, ou null em mapa sem chefe. */
  readonly bossConfig: CompiledBoss | null;
  boss: BossState;
  /**
   * Escala da taxa de spawn normal: 1, ou `boss.spawnRateMult` enquanto o
   * chefe vive (a horda "abre alas"). Lida em `enemySpawn`.
   */
  spawnRateScale: number;
  /** Veículo do mapa (dado), ou null em mapa sem ele; e o estado na run. */
  readonly hazardConfig: HazardDef | null;
  hazard: HazardState;
  /** "Caiu do Caminhão" do mapa (dado), ou null; e o estado na run. */
  readonly deliveryConfig: DeliveryDef | null;
  delivery: DeliveryState;
  /** RNG PRÓPRIO das entregas (lado da faixa e conteúdo dos caixotes). */
  readonly deliveryRng: Rng;
  /** Mini-chefe do mapa compilado, ou null; e a situação dele na run. */
  readonly miniBossConfig: CompiledMiniBoss | null;
  miniBoss: MiniBossState;
  /** Baús e raspadinhas no chão. */
  pickups: PickupState[];
  pickupsCollected: number;
  /** Raspadinha aberta, ou null. Bloqueia a sim como o Panfleto. */
  scratchCard: ScratchCardState | null;
  scratchCardsClaimed: number;
  /** Baú aberto (escolha de relíquia), ou null. Bloqueia a sim como o Panfleto. */
  relicChoice: RelicChoiceState | null;
  /** Relíquias da run (índices em `data.relics`, na ordem em que vieram). */
  relics: number[];
  /** Evoluções formadas na run (índices em `data.evolutions`). */
  evolutions: number[];
  /**
   * Fontes extras de stat: árvore de habilidades (fixas) + relíquias e
   * evoluções (entram ao longo da run). Lidas por `recomputeEffectiveStats`.
   */
  extraSources: StatSource[];
  /** Botijões do mapa e total de explosões (a apresentação lê por diferença). */
  explosives: ExplosiveState[];
  explosions: number;
  /** Santinhos da run, maldições aceitas (índices em `data.curses`) e a espera em cima de um. */
  shrines: ShrineState[];
  curses: number[];
  shrineChannel: { index: number; progress: number };
  /**
   * RNG PRÓPRIO da leva de 2026-12-03 (posição dos santinhos e sorteio de
   * relíquias): não toca nem o RNG da sim nem o `eventRng`.
   */
  readonly lootRng: Rng;
  /** Armas de run (2026-12-03): estado de `systems/weapons` (ver `WeaponsState`). */
  weapons: WeaponsState;
  /** RNG PRÓPRIO das armas (alvo da chuva de coco): não toca os demais. */
  readonly weaponRng: Rng;
  /** Proposta do orelhão aberta, ou null. Bloqueia a sim como o Panfleto. */
  orelhaoOffer: OrelhaoOfferState | null;
  /** Contrato em andamento (um por vez), ou null. */
  contract: ContractState | null;
  /** Multiplicadores do contrato ativo × maldições aceitas (todos 1 sem nenhum; `sim/mods.ts`). */
  mods: ContractMods;
  /** Contratos cumpridos/perdidos NESTA run (a apresentação lê por diferença). */
  contractsWon: number;
  contractsLost: number;
  /** Level-ups aguardando escolha, incluindo o da escolha aberta. */
  pendingLevelUps: number;
  /** Escolha aberta, ou null. Abre no fim do tick (a morte no tick vence). */
  upgradeChoice: UpgradeChoice | null;
  /** Stats efetivos (base + melhorias); cache mantido por `applyUpgrade`. */
  stats: EffectiveStats;
}

/**
 * Encerra a run por desistência ("Finalizar run" do menu de pausa): o mundo
 * entra em `gameOver` pelo MESMO caminho de estado da morte — o integrador
 * (afterFrame) mostra o fim de run e credita as bananas sem código especial.
 * Sem evento `playerDied`: a desistência não toca o som de morte.
 */
/**
 * A sim está esperando uma DECISÃO do jogador (Panfleto, proposta do orelhão
 * ou raspadinha)? Enquanto for true o gameLoop não chama `tick`, o menu de pausa
 * não abre e o ponteiro fica solto. Ponto único: overlay novo que pausa a sim
 * entra AQUI, não espalhado pelos consumidores.
 */
export function isSimBlocked(world: World): boolean {
  return (
    world.upgradeChoice !== null ||
    world.orelhaoOffer !== null ||
    world.scratchCard !== null ||
    world.relicChoice !== null
  );
}

export function abandonRun(world: World): void {
  if (world.status !== 'running') return;
  world.status = 'gameOver';
}

export function xpRequiredForLevel(data: GameData, level: number): number {
  return data.xp.baseToNext * Math.pow(data.xp.growthPerLevel, level - 1);
}

/**
 * Compila o `spawnSchedule` DO MAPA (Record por id, formato da tabela) para a
 * forma indexada que o `enemySpawn` consome. Iteração na ordem de `enemyTypes`:
 * resultado estável, independente da ordem das chaves do Record. Pesos 0 são
 * descartados (nunca sorteiam). A validação de boot garante fases sãs.
 */
function compileSpawnSchedule(
  data: GameData,
  schedule: readonly SpawnPhase[],
): CompiledSpawnPhase[] {
  return schedule.map((phase) => {
    const typeIndices: number[] = [];
    const cumulativeWeights: number[] = [];
    let total = 0;
    for (let t = 0; t < data.enemyTypes.length; t++) {
      const weight = phase.weights[data.enemyTypes[t]!.id];
      if (weight === undefined || weight <= 0) continue;
      total += weight;
      typeIndices.push(t);
      cumulativeWeights.push(total);
    }
    return { fromTime: phase.fromTime, typeIndices, cumulativeWeights };
  });
}

export function createWorld(data: GameData, rng: Rng, selection: MatchSelection): World {
  const characterIndex = data.characters.findIndex((def) => def.id === selection.characterId);
  if (characterIndex < 0) {
    throw new Error(`personagem desconhecido: ${selection.characterId}`);
  }
  const character = data.characters[characterIndex]!;

  const map =
    selection.mapId === undefined
      ? data.maps.find((def) => def.playable)
      : data.maps.find((def) => def.id === selection.mapId);
  if (map === undefined) {
    throw new Error(`mapa desconhecido: ${selection.mapId ?? '(nenhum jogável)'}`);
  }
  if (!map.playable) {
    throw new Error(`mapa não jogável: ${map.id}`);
  }
  if (map.spawnSchedule === undefined) {
    // A validação de boot garante cronograma em mapa jogável; aqui é blindagem.
    throw new Error(`mapa jogável sem spawnSchedule: ${map.id}`);
  }

  // Talentos: fixos pela partida inteira (a loja só existe no menu). Tamanho
  // errado é bug do integrador — fail fast, como os ids desconhecidos acima.
  const talentRanks = selection.talentRanks ?? new Array<number>(data.talents.length).fill(0);
  if (talentRanks.length !== data.talents.length) {
    throw new Error(
      `talentRanks com tamanho ${talentRanks.length}; esperado ${data.talents.length}`,
    );
  }

  // Álbum: cópias por tipo viram multiplicador de dano fixo da partida.
  const albumCopies =
    selection.albumCopies ?? new Array<number>(data.enemyTypes.length).fill(0);
  if (albumCopies.length !== data.enemyTypes.length) {
    throw new Error(
      `albumCopies com tamanho ${albumCopies.length}; esperado ${data.enemyTypes.length}`,
    );
  }
  const albumDamageMult = albumCopies.map(
    (copies) => 1 + albumDamageBonus(data.album, copies),
  );

  // Elite e chefe do mapa, compilados para índices (ids validados no boot).
  const typeIndexOf = (id: string): number => {
    const index = data.enemyTypes.findIndex((type) => type.id === id);
    if (index < 0) throw new Error(`tipo de inimigo desconhecido no mapa ${map.id}: ${id}`);
    return index;
  };
  const eliteTypeIndex = map.elite === undefined ? -1 : typeIndexOf(map.elite.typeId);
  const eliteTimes = map.elite === undefined ? [] : [...map.elite.atSec];
  const bossConfig: CompiledBoss | null =
    map.boss === undefined
      ? null
      : {
          typeIndex: typeIndexOf(map.boss.typeId),
          atSec: map.boss.atSec,
          summonTypeIndex: typeIndexOf(map.boss.summonTypeId),
          summonCount: map.boss.summonCount,
          summonEverySec: map.boss.summonEverySec,
          summonRadius: map.boss.summonRadius,
          spawnRateMult: map.boss.spawnRateMult,
          victoryBananas: map.boss.victoryBananas,
        };
  const miniBossConfig: CompiledMiniBoss | null =
    map.miniBoss === undefined
      ? null
      : {
          typeIndex: typeIndexOf(map.miniBoss.typeId),
          atSec: map.miniBoss.atSec,
          hp: map.miniBoss.hp,
          damageMult: map.miniBoss.damageMult,
          xpMult: map.miniBoss.xpMult,
          scale: map.miniBoss.scale,
          bananas: map.miniBoss.bananas,
        };
  const baseDropSeed = (selection.dropSeed ?? DEFAULT_DROP_SEED) >>> 0;
  const obstacles = buildObstacleField(map.props ?? [], map.arena.halfSize);
  const lootRng = mulberry32((baseDropSeed ^ 0x10075eed) >>> 0);
  const extraSources: StatSource[] = (selection.masterySources ?? []).map((source) => ({
    effect: source.effect,
    count: source.count,
  }));

  const upgradeStacks = new Array<number>(data.upgrades.length).fill(0);
  const stats = createEffectiveStats(data, character, upgradeStacks, talentRanks, extraSources);
  return {
    data,
    rng,
    characterIndex,
    ability: character.ability,
    mapId: map.id,
    arenaHalfSize: map.arena.halfSize,
    obstacles,
    spawnSchedule: compileSpawnSchedule(data, map.spawnSchedule),
    tickCount: 0,
    time: 0,
    status: 'running',
    player: {
      x: 0,
      z: 0,
      prevX: 0,
      prevZ: 0,
      facingX: 0,
      facingZ: 1,
      hp: stats.maxHp,
      level: 1,
      xp: 0,
      xpToNext: xpRequiredForLevel(data, 1),
      abilityCooldown: 0,
      invulnTimer: 0,
      state: 'alive',
      jumpOffset: 0,
      jumpVelocity: 0,
      prevJumpOffset: 0,
      lastHitTick: -1,
      lastHitDamage: 0,
      lastHitSource: HitSource.None,
      lastHitRank: 0,
      dashTimer: 0,
      dashCooldown: 0,
      dashDirX: 0,
      dashDirZ: 1,
      dashCount: 0,
    },
    enemies: createEnemyPool(data.enemies.maxAlive),
    orbs: createOrbPool(data.xp.maxOrbs),
    cards: createCardPool(CARD_POOL_CAPACITY),
    events: [],
    spawnAccumulator: 0,
    upgradeStacks,
    talentRanks,
    bananasEarned: 0,
    kills: 0,
    orbsCollected: 0,
    killsByType: new Array<number>(data.enemyTypes.length).fill(0),
    cardsEarned: new Array<number>(data.enemyTypes.length).fill(0),
    albumDamageMult,
    dropRng: mulberry32((selection.dropSeed ?? DEFAULT_DROP_SEED) >>> 0),
    bananaRng: mulberry32((baseDropSeed ^ 0x0ba7a7a) >>> 0),
    orelhoes: [],
    orelhaoRng: mulberry32((((selection.dropSeed ?? DEFAULT_DROP_SEED) >>> 0) ^ 0x03e1f0e) >>> 0),
    eventRng: mulberry32((baseDropSeed ^ 0x0e7e17) >>> 0),
    eliteTypeIndex,
    eliteTimes,
    elitesSpawned: 0,
    elitesKilled: 0,
    bossConfig,
    boss: { state: 'pending', hp: 0, maxHp: 0, x: 0, z: 0, summonTimer: 0 },
    spawnRateScale: 1,
    hazardConfig: map.hazard ?? null,
    hazard: {
      state: 'idle',
      nextAt: map.hazard?.firstAtSec ?? 0,
      timer: 0,
      axis: 0,
      dir: 1,
      lane: 0,
      pos: 0,
      prevPos: 0,
      warnings: 0,
      passes: 0,
    },
    deliveryConfig: map.delivery ?? null,
    delivery: {
      state: 'idle',
      started: 0,
      timer: 0,
      axis: 0,
      dir: 1,
      lane: 0,
      center: 0,
      pos: 0,
      prevPos: 0,
      contents: [],
      dropped: 0,
      taken: 0,
      expired: 0,
      lastTaken: -1,
    },
    deliveryRng: mulberry32((baseDropSeed ^ 0x0ca1c07e) >>> 0),
    miniBossConfig,
    miniBoss: { state: 'pending', hp: 0, maxHp: 0 },
    relicChoice: null,
    relics: [],
    evolutions: [],
    extraSources,
    explosives: (map.explosives ?? []).map((spot) => ({
      x: spot.x,
      z: spot.z,
      state: 'ready' as const,
      timer: 0,
      blastTick: -1,
    })),
    explosions: 0,
    shrines: placeShrines(data, map.arena.halfSize, obstacles, lootRng),
    curses: [],
    shrineChannel: { index: -1, progress: 0 },
    lootRng,
    weapons: createWeaponsState(data),
    weaponRng: mulberry32((baseDropSeed ^ 0x77ea9015) >>> 0),
    pickups: [],
    pickupsCollected: 0,
    scratchCard: null,
    scratchCardsClaimed: 0,
    orelhaoOffer: null,
    contract: null,
    mods: { spawnRate: 1, xp: 1, banana: 1, enemySpeed: 1, enemyDamage: 1 },
    contractsWon: 0,
    contractsLost: 0,
    pendingLevelUps: 0,
    upgradeChoice: null,
    stats,
  };
}

/** Folga (u) entre o santinho e o cenário sólido. */
const SHRINE_CLEARANCE = 2;

/**
 * Sorteia os santinhos da run: um por maldição (ordem embaralhada), num anel
 * ao redor do centro, fora do cenário sólido. `count` 0 ou tabela vazia = sem
 * santinhos (e sem nenhum consumo do `lootRng`).
 */
function placeShrines(
  data: GameData,
  halfSize: number,
  obstacles: ObstacleField,
  rng: Rng,
): ShrineState[] {
  const config = data.shrines;
  const count = Math.min(config.count, data.curses.length);
  if (count <= 0) return [];

  const order = data.curses.map((_, index) => index);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    const swap = order[i]!;
    order[i] = order[j]!;
    order[j] = swap;
  }

  const limit = halfSize - 6;
  const maxDistance = Math.min(config.maxDistance, limit);
  const minDistance = Math.min(config.minDistance, maxDistance);
  const shrines: ShrineState[] = [];
  // Um setor do círculo para cada: nunca nascem dois no mesmo canto.
  const offset = rng.next() * Math.PI * 2;
  for (let n = 0; n < count; n++) {
    const angle = offset + ((n + rng.next() * 0.6) / count) * Math.PI * 2;
    const distance = minDistance + rng.next() * (maxDistance - minDistance);
    let x = Math.cos(angle) * distance;
    let z = Math.sin(angle) * distance;
    if (pushOutOfObstacles(obstacles, x, z, SHRINE_CLEARANCE)) {
      x = pushed.x;
      z = pushed.z;
    }
    x = x < -limit ? -limit : x > limit ? limit : x;
    z = z < -limit ? -limit : z > limit ? limit : z;
    shrines.push({ x, z, curseIndex: order[n]!, taken: false });
  }
  return shrines;
}
