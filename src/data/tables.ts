/** Tabelas de conteúdo do jogo. Toda constante de jogo vive aqui, com nome. */
import type { UpgradeDef } from './upgrades';
import { upgradeTable } from './upgrades';
import type { TalentDef } from './talents';
import { talentTable } from './talents';
import type { CharacterDef } from './characters';
import { characterTable } from './characters';
import type { MapDef } from './maps';
import { mapTable } from './maps';
import type { EliteConfig, EnemyTypeDef } from './enemies';
import { eliteConfig, enemyTypeTable } from './enemies';
import type { AlbumConfig } from './album';
import { albumConfig } from './album';
import type { AchievementDef } from './achievements';
import { achievementTable } from './achievements';
import type { OrelhaoOfferDef } from './orelhaoOffers';
import { orelhaoOfferTable } from './orelhaoOffers';
import type { RelicDef } from './relics';
import { relicTable } from './relics';
import type { EvolutionDef } from './evolutions';
import { evolutionTable } from './evolutions';
import type { CurseDef, ShrineConfig } from './curses';
import { curseTable, shrineConfig } from './curses';
import type { MasteryTreeDef } from './mastery';
import { masteryTable } from './mastery';

/**
 * Timestep fixo da simulação (s). Mora em `data` porque a validação de boot
 * (anti-tunneling) precisa dele e `data` não pode importar de `sim`;
 * `sim/tick.ts` re-exporta para os consumidores de sempre.
 */
export const SIM_DT = 1 / 60;

export interface GameData {
  /**
   * Config GLOBAL de inimigos: só o que não é atributo de um tipo. Tudo que
   * era comportamento/atributo do inimigo vive em `enemyTypes`.
   */
  enemies: {
    /** Capacidade do pool (orçamento de desempenho do TECH; `?inimigos=`). */
    maxAlive: number;
    /**
     * Colisão inimigo×inimigo (`systems/enemySeparation`): `radiusScale`
     * escala o raio do corpo só para esta colisão (< 1 deixa a horda se
     * sobrepor um pouco); `pushPerTick` é a fração da sobreposição resolvida
     * por tick, em [0, 1] (1 = rígido; menor = horda mais compressível;
     * 0 = colisão desligada).
     */
    separation: {
      radiusScale: number;
      pushPerTick: number;
    };
  };
  /** Tipos de inimigo (o Cone da POC é a 1ª linha). Ver `data/enemies.ts`. */
  enemyTypes: EnemyTypeDef[];
  /**
   * Config GLOBAL de spawn (taxa e anel). O CRONOGRAMA de mix por tempo é
   * dado DO MAPA (`maps[].spawnSchedule`) desde 2026-11-19.
   */
  spawn: {
    baseRatePerSec: number;
    rateGrowthPerMinute: number;
    ringMinRadius: number;
    ringMaxRadius: number;
  };
  xp: {
    maxOrbs: number;
    collectRadius: number;
    magnetRadius: number;
    magnetSpeed: number;
    baseToNext: number;
    /** xpToNext = baseToNext * growthPerLevel^(nível - 1). Deve ser > 1. */
    growthPerLevel: number;
  };
  /** Personagens jogáveis (stats base do player + habilidade equipada). */
  characters: CharacterDef[];
  /** Mapas (o jogável + slots "em breve"); a arena vem do mapa escolhido. */
  maps: MapDef[];
  /** Melhorias "Panfleto na Esquina"; regra de aplicação em `upgrades.ts`. */
  upgrades: UpgradeDef[];
  /** Talentos permanentes da Loja de Talentos; regra em `talents.ts`. */
  talents: TalentDef[];
  /** Moeda de meta-progressão (bananas). */
  bananas: {
    /**
     * Chance BASE (0..1) de um abate soltar banana — base do stat
     * `banana.dropChance` (melhorias de run somam em cima). Rolada no RNG
     * próprio `world.bananaRng`.
     */
    dropChance: number;
    /**
     * Bananas BASE por drop — base do stat `banana.dropAmount` (talentos
     * somam em cima). Creditadas ao cofre no fim da run.
     */
    dropAmount: number;
    /**
     * "Cotação" do prêmio do orelhão: bananas por abate exigido
     * (prêmio = requisito × orelhaoRate, mín. 1). Independe do drop.
     */
    orelhaoRate: number;
  };
  /** Álbum de Figurinhas (drop por abate + degraus de bônus); `album.ts`. */
  album: AlbumConfig;
  /** Conquistas (condições declarativas + prêmio); `achievements.ts`. */
  achievements: AchievementDef[];
  /**
   * Orelhões que tocam na run (2026-11-24): aparecem pelo relógio em posições
   * do RNG próprio (`world.orelhaoRng`), e ATENDER exige chegar perto com os
   * abates mínimos do aparelho — prêmio em bananas = requisito × `bananas.orelhaoRate`. A
   * sequência de requisitos é a rampa (um orelhão por entrada, na ordem).
   */
  orelhoes: {
    /** O primeiro orelhão toca aos X s de run. */
    firstAtSec: number;
    /** Um novo toca a cada Y s, até a rampa acabar. */
    intervalSec: number;
    /** Abates mínimos por orelhão, na ordem de spawn (valores: hipótese). */
    killRequirements: number[];
    /** Raio (u) ao redor do aparelho em que o atendimento acontece. */
    answerRadius: number;
  };
  /** Multiplicadores do rank de elite (2026-12-03); `enemies.ts`. */
  elite: EliteConfig;
  /**
   * Raspadinha (2026-12-03): drop de elite. Coletar a `collectRadius` abre o
   * cartão; `prizeCounts` sorteia (por peso) quantas melhorias ele dá.
   */
  raspadinha: {
    collectRadius: number;
    prizeCounts: { count: number; weight: number }[];
  };
  /** Propostas que o orelhão faz ao ser atendido (2026-12-03); `orelhaoOffers.ts`. */
  orelhaoOffers: OrelhaoOfferDef[];
  /**
   * ESQUIVA (2026-12-03): arrancada curta na direção do movimento, com
   * invulnerabilidade durante ela e recarga (stat `dash.cooldown`).
   */
  dash: {
    /** Velocidade da arrancada (u/s). */
    speed: number;
    /** Duração da arrancada (s). */
    durationSec: number;
    /** Recarga base (s), contada a partir do início da arrancada. */
    cooldownSec: number;
    /** Invulnerabilidade a partir do início (s); cobre a arrancada e um respiro. */
    iFramesSec: number;
  };
  /** Relíquias do baú de elite; `relics.ts`. */
  relics: RelicDef[];
  /** Evoluções (duas melhorias no teto se fundem); `evolutions.ts`. */
  evolutions: EvolutionDef[];
  /** Maldições opcionais e os santinhos que as oferecem; `curses.ts`. */
  curses: CurseDef[];
  shrines: ShrineConfig;
  /**
   * CENÁRIO COMO ARMA (2026-12-03): botijões espalhados pelo mapa
   * (`maps[].explosives`). Encostar acende o pavio; a explosão fere só os
   * inimigos, e o botijão volta depois de um tempo.
   */
  explosives: {
    /** Distância (u, além do raio do jogador) que acende o pavio. */
    triggerRadius: number;
    fuseSec: number;
    blastRadius: number;
    /** Dano fixo em cada inimigo no raio (abate vale normal). */
    damage: number;
    respawnSec: number;
  };
  /** Árvores de habilidades por personagem; `mastery.ts`. */
  mastery: MasteryTreeDef[];
}

export const gameData: GameData = {
  enemies: {
    maxAlive: 600,
    // Hipótese (2026-12-08): corpo a 60% (horda compacta), metade da sobreposição por tick.
    separation: { radiusScale: 0.6, pushPerTick: 0.5 },
  },
  enemyTypes: enemyTypeTable,
  spawn: {
    // Curva de dificuldade nova (GDD 2026-11-18, "Curva de dificuldade"):
    // 1,5 → 2,0 e 3,0 → 4,5. Aos 5 min a taxa chega a 24,5/s — praticamente o
    // cenário de estresse (25/s). O cenário de balanceamento do trio NÃO
    // acompanha (congelado na curva antiga; ver balance.sim.test.ts).
    baseRatePerSec: 2.0,
    rateGrowthPerMinute: 4.5,
    ringMinRadius: 48,
    ringMaxRadius: 56,
  },
  xp: {
    maxOrbs: 1024,
    collectRadius: 0.8,
    magnetRadius: 3.5,
    magnetSpeed: 12,
    // 2026-12-07: início mais lento (12/14,6/17,9… em vez de 5/6,5/8,5…) para
    // as armas, de volta ao Panfleto, não chegarem todas no 1º minuto. A
    // curva cruza a antiga perto do nível 19 (fim de run igual). Hipótese.
    baseToNext: 12,
    growthPerLevel: 1.22,
  },
  characters: characterTable,
  maps: mapTable,
  upgrades: upgradeTable,
  talents: talentTable,
  bananas: {
    // 2026-12-07: banana deixa de cair em todo abate. Cada abate tem 5% de
    // chance de soltar 1 (média 0,05/abate; era 1 fixa). A chance sobe na run
    // (melhoria "Olho de Feirante"); a quantidade sobe na loja (talento
    // "Penca Farta"). Chefes, orelhão e conquistas foram cortados no mesmo dia.
    dropChance: 0.05,
    dropAmount: 1,
    orelhaoRate: 0.1,
  },
  album: albumConfig,
  achievements: achievementTable,
  orelhoes: {
    firstAtSec: 25,
    intervalSec: 45,
    killRequirements: [5, 15, 30, 60, 100, 150],
    answerRadius: 1.8,
  },
  orelhaoOffers: orelhaoOfferTable,
  elite: eliteConfig,
  dash: { speed: 24, durationSec: 0.2, cooldownSec: 3, iFramesSec: 0.35 },
  relics: relicTable,
  evolutions: evolutionTable,
  curses: curseTable,
  shrines: shrineConfig,
  explosives: { triggerRadius: 0.9, fuseSec: 1.1, blastRadius: 6.5, damage: 70, respawnSec: 40 },
  mastery: masteryTable,
  raspadinha: {
    collectRadius: 1.4,
    // 60% uma, 30% três, 10% cinco melhorias.
    prizeCounts: [
      { count: 1, weight: 60 },
      { count: 3, weight: 30 },
      { count: 5, weight: 10 },
    ],
  },
};
