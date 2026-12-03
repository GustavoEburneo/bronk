/**
 * Mapas como dado (decisão de 2026-11-17). `gameData.arena` saiu da tabela:
 * `arena.halfSize` vive no MapDef e o world lê a arena do mapa escolhido.
 * Desde 2026-11-19 a CURVA DE DIFICULDADE também é do mapa: `spawnSchedule`
 * define quais inimigos aparecem e quando — cada mapa tem a sua fauna.
 * `playable: false` = slot "EM BREVE": card bloqueado, não selecionável;
 * a arena desses é placeholder e eles não têm cronograma.
 */
import type { SpawnPhase } from './enemies';
import { cidadeSpawnSchedule, feiraSpawnSchedule, rioSpawnSchedule } from './enemies';
import type { MapProp } from './mapProps';
import { cidadeProps, feiraProps, rioProps } from './mapProps';
import { CIDADE_HALF, FEIRA_HALF, RIO_HALF } from './relief';

export interface MapDef {
  id: string;
  /** Nome exibível no card de seleção. */
  name: string;
  /** Descrição em 1 linha do card de seleção (texto de jogador do GDD). */
  tagline?: string;
  playable: boolean;
  arena: { halfSize: number };
  /**
   * Recheio do mapa (2026-12-03): prédios, casas, árvores… A sim trata os de
   * `radius > 0` como obstáculo e o render desenha todos (`data/mapProps.ts`).
   * Ausente = arena limpa.
   */
  props?: MapProp[];
  /**
   * Cronograma de spawn do mapa (a curva de dificuldade MORA aqui — dado,
   * não código). Obrigatório em mapa jogável (validação de boot); slots
   * "EM BREVE" não têm.
   */
  spawnSchedule?: SpawnPhase[];
  /**
   * Elites do mapa (2026-12-03): o tipo `typeId` nasce com rank de elite nos
   * horários `atSec` (relógio da run), fora do sorteio de spawn.
   */
  elite?: { typeId: string; atSec: number[] };
  /** Chefe do mapa (2026-12-03): derrotá-lo é a VITÓRIA da run. */
  boss?: BossDef;
  /** Veículo que atravessa a arena (2026-12-03, "a cidade participa"). */
  hazard?: HazardDef;
}

export interface HazardDef {
  /** Visual do veículo (ramo em `render/hazardView.ts`). */
  vehicle: 'onibus' | 'frutas' | 'mudanca';
  /** Nome e ícone exibíveis no aviso. */
  name: string;
  icon: string;
  /** Primeira passagem (s) e intervalo sorteado entre as seguintes (s). */
  firstAtSec: number;
  minGapSec: number;
  maxGapSec: number;
  /** Aviso antes de o veículo entrar (s): faixa no chão e buzina. */
  warnSec: number;
  /** Meia-largura da faixa (u) e comprimento do veículo (u). */
  laneHalfWidth: number;
  length: number;
  /** Velocidade (u/s). */
  speed: number;
  /** Dano em inimigos (abate vale normal) e no jogador (respeita i-frames). */
  enemyDamage: number;
  playerDamage: number;
}

/** Números comuns aos veículos (GDD 2026-12-03); calibrar por playtest. */
const HAZARD_BASE = {
  firstAtSec: 120,
  minGapSec: 40,
  maxGapSec: 60,
  warnSec: 2,
  laneHalfWidth: 1.5,
  length: 7,
  speed: 30,
  enemyDamage: 80,
  playerDamage: 25,
} as const;

export interface BossDef {
  /** Tipo de chefe em `data.enemyTypes` (fora de todo `spawnSchedule`). */
  typeId: string;
  /** Horário de chegada (s). Dado de tabela: calibrar por playtest. */
  atSec: number;
  /** Convocação: `summonCount` do tipo `summonTypeId` a cada `summonEverySec`. */
  summonTypeId: string;
  summonCount: number;
  summonEverySec: number;
  /** Raio (u) do anel de convocados ao redor do chefe. */
  summonRadius: number;
  /** Multiplicador da taxa de spawn normal enquanto o chefe vive (< 1). */
  spawnRateMult: number;
  /** Bananas de prêmio pela vitória. */
  victoryBananas: number;
}

/** Horários dos elites (2:00, 4:00, 6:00, 8:00) — iguais nos três mapas. */
const ELITE_TIMES = [120, 240, 360, 480];
/** Chefe aos 10:00 (hipótese: raspadinhas e contratos levam a run até lá). */
const BOSS_AT_SEC = 600;

export const mapTable: MapDef[] = [
  {
    id: 'cidade',
    name: 'Avenida em Obras',
    tagline:
      'Pista urbana, cones de trânsito por todo lado, prédios ao fundo — a obra nunca termina',
    playable: true,
    // 160 desde a ampliação de 2026-12-03 (era 60): a avenida virou BAIRRO —
    // malha de avenidas, quarteirões e ladeiras (data/mapProps.ts e relief.ts).
    arena: { halfSize: CIDADE_HALF },
    props: cidadeProps,
    spawnSchedule: cidadeSpawnSchedule,
    elite: { typeId: 'britadeira', atSec: ELITE_TIMES },
    hazard: { vehicle: 'onibus', name: 'Ônibus Lotado', icon: '🚌', ...HAZARD_BASE },
    boss: {
      typeId: 'betoneira',
      atSec: BOSS_AT_SEC,
      summonTypeId: 'rato',
      summonCount: 8,
      summonEverySec: 10,
      summonRadius: 5,
      spawnRateMult: 0.5,
      victoryBananas: 150,
    },
  },
  {
    id: 'feira',
    name: 'Feira de Domingo',
    tagline:
      'Barracas de lona, chão de terra batida e carrinho desgovernado — leve o troco e corra',
    playable: true,
    // 150 desde a ampliação de 2026-12-03 (era 60): o largo da feira no
    // centro e, em volta, ruas de barracas, vilas, roça, lagos e colinas.
    arena: { halfSize: FEIRA_HALF },
    props: feiraProps,
    spawnSchedule: feiraSpawnSchedule,
    elite: { typeId: 'abacaxi', atSec: ELITE_TIMES },
    hazard: { vehicle: 'frutas', name: 'Caminhão de Frutas', icon: '🚚', ...HAZARD_BASE },
    boss: {
      typeId: 'carroovo',
      atSec: BOSS_AT_SEC,
      summonTypeId: 'galinha',
      summonCount: 8,
      summonEverySec: 10,
      summonRadius: 5,
      spawnRateMult: 0.5,
      victoryBananas: 150,
    },
  },
  {
    // Terceiro mapa (2026-11-23): substituiu o slot "Orla no Feriadão". É o
    // primeiro mapa com RELEVO — morros jogáveis; o relevo é apresentação
    // (render/terrain.ts): a sim segue 2D no plano, como nos outros mapas.
    id: 'rio',
    name: 'Rio de Janeiro',
    tagline:
      'Cartão-postal com morro de verdade: escale o Corcovado até o Cristo, Pão de Açúcar no horizonte, calçadão de Copacabana — e a fauna da orla no seu pé',
    playable: true,
    // halfSize 200 (2026-12-03; era 110 em 2026-11-23 e 60 antes): o maior
    // mapa do jogo — os números do relevo (data/relief.ts) e do cenário
    // (arena.ts) casam com este valor.
    arena: { halfSize: RIO_HALF },
    props: rioProps,
    spawnSchedule: rioSpawnSchedule,
    elite: { typeId: 'coco', atSec: ELITE_TIMES },
    hazard: { vehicle: 'mudanca', name: 'Caminhão de Mudança', icon: '🚛', ...HAZARD_BASE },
    boss: {
      typeId: 'trio',
      atSec: BOSS_AT_SEC,
      summonTypeId: 'sagui',
      summonCount: 8,
      summonEverySec: 10,
      summonRadius: 6,
      spawnRateMult: 0.5,
      victoryBananas: 150,
    },
  },
  { id: 'laje', name: 'Festa na Laje', playable: false, arena: { halfSize: 60 } },
];
