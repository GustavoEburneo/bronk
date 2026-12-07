/**
 * Cofre de meta-progressão: bananas, talentos comprados, Álbum de Figurinhas,
 * conquistas e estatísticas de vida, persistidos em localStorage (decisão de
 * 2026-11-19 — POC sem backend; quando o backend-engineer assumir contas/save,
 * este módulo vira a borda a trocar).
 *
 * Fronteiras:
 * - A SIM não conhece este módulo: ela conta (`bananasEarned`, `killsByType`,
 *   `cardsEarned`) e lê o que foi congelado na criação do mundo
 *   (`talentRanks`, `albumCopies`). Quem fecha a conta no fim da run é o
 *   integrador (main.ts), via `recordRun`.
 * - A UI (loja, conquistas, álbum) lê e muda VIA ESTA API — nunca toca o
 *   storage direto.
 * - As CONQUISTAS são avaliadas AQUI (fim de run e compra na loja), com a
 *   função pura de `data/achievements.ts`; o prêmio em bananas é creditado
 *   uma única vez, no desbloqueio.
 *
 * Robustez: storage pode não existir (modo privado, permissões) ou conter
 * lixo. Carga sanitiza tudo (ids desconhecidos caem, ranks/cópias clampam,
 * números viram inteiros >= 0) e falha de leitura/escrita degrada para
 * memória — o jogo nunca quebra por causa do cofre.
 */
import type { GameData } from '../data/tables';
import type {
  AchievementDef,
  AchievementProgress,
  NextGoal,
  RunFacts,
} from '../data/achievements';
import type { DailyResult } from '../data/daily';
import { isBetterDaily, isDateKey } from '../data/daily';
import { evaluateAchievements, nextGoals } from '../data/achievements';
import type { MasteryLevel, MasteryNodeDef, MasteryTreeDef } from '../data/mastery';
import { masteryLevelFor, masteryNodes, masteryXpForRun } from '../data/mastery';
import type { StatSource } from '../data/upgrades';
import type { MapDef } from '../data/maps';
import { characterLock, mapLock } from '../data/unlocks';

/** Chave versionada: mudança de formato incompatível = nova chave. Os campos
 * de 2026-11-19 (album/achievements/lifetime) são ADITIVOS: cofre antigo
 * carrega com eles zerados — sem migração. */
export const META_STORAGE_KEY = 'bronk.meta.v1';

/** Subconjunto de Storage usado (injetável nos testes). */
export type MetaStorage = Pick<Storage, 'getItem' | 'setItem'>;

/** Fechamento de UMA run (quem monta é o integrador, lendo o world). */
export interface RunRecord {
  characterId: string;
  mapId: string;
  timeSec: number;
  level: number;
  /** true só na morte de verdade; desistência/saída não conta pra Rapidinha. */
  died: boolean;
  bananasEarned: number;
  /** Abates por tipo, alinhado por índice com `data.enemyTypes`. */
  killsByType: readonly number[];
  /** Figurinhas dropadas por tipo, alinhado com `data.enemyTypes`. */
  cardsEarned: readonly number[];
  /** Chefe derrotado (2026-12-03). Ausente = não venceu. */
  won?: boolean;
  /** Raspadinhas resgatadas na run. Ausente = 0. */
  scratchCards?: number;
  /** Elites abatidos na run. Ausente = 0. */
  eliteKills?: number;
  /** Maior combo da run (o integrador mede; a sim não conhece combo). Ausente = 0. */
  maxCombo?: number;
  /**
   * Run do desafio do dia: talentos/árvore não valem nela, então ela não
   * rende XP de maestria (o resto fecha igual). Ausente = run normal.
   */
  daily?: boolean;
}

/** Recordes pessoais num mapa (2026-12-03). */
export interface MapBest {
  /** Maior tempo sobrevivido (s). */
  timeSec: number;
  kills: number;
  level: number;
  combo: number;
  /** Vitórias no mapa e a mais rápida delas (s; 0 = nunca venceu). */
  wins: number;
  fastestWinSec: number;
}

/** Situação da maestria de um personagem (árvore de habilidades). */
export interface MasteryStatus extends MasteryLevel {
  /** Pontos ganhos (nível − 1), gastos e livres. */
  pointsTotal: number;
  pointsSpent: number;
  pointsFree: number;
}

/** Por que um nó da árvore não pode ser comprado agora (null = pode). */
export type MasteryBlock = 'maxed' | 'locked' | 'no-points' | null;

/** Resultado de `recordRun`: o que a tela de fim de run anuncia. */
export interface RunOutcome {
  /** Conquistas recém-desbloqueadas, na ordem da tabela. */
  newAchievements: AchievementDef[];
  /** Soma dos prêmios em bananas das conquistas novas (já creditada). */
  rewardBananas: number;
  /** Recordes do mapa batidos nesta run (rótulos prontos; vazio = nenhum). */
  newRecords: string[];
  /** XP de maestria ganho pelo personagem e níveis que ele subiu com isso. */
  masteryXp: number;
  masteryLevelsGained: number;
}

export interface MetaStore {
  /** Saldo atual de bananas. */
  readonly bananas: number;
  /** Nível comprado do talento `id` (0 = nenhum). Id desconhecido lança. */
  rankOf(id: string): number;
  /** Ranks alinhados por índice com `data.talents` (para `MatchSelection`). */
  talentRanksArray(): number[];
  /** Credita bananas (override `?bananas=`). Valores <= 0 são no-op. Persiste. */
  credit(amount: number): void;
  /** Custo do PRÓXIMO nível do talento, ou null se está no teto. */
  nextCost(id: string): number | null;
  /** true se há saldo para o próximo nível (false também quando no teto). */
  canBuy(id: string): boolean;
  /** Compra 1 nível: debita, reavalia conquistas e persiste. false se no teto ou sem saldo. */
  buy(id: string): boolean;
  /** Cópias da figurinha do tipo `id` no álbum. Id desconhecido lança. */
  copiesOf(id: string): number;
  /** Cópias alinhadas por índice com `data.enemyTypes` (para `MatchSelection`). */
  albumCopiesArray(): number[];
  /** true se a conquista `id` já foi desbloqueada. Id desconhecido lança. */
  isUnlocked(id: string): boolean;
  /** Quantidade de conquistas desbloqueadas. */
  readonly unlockedCount: number;
  /** Abates acumulados do tipo `id` (estatística de vida). Id desconhecido lança. */
  lifetimeKillsOf(id: string): number;
  /** true se o mapa `id` já foi vencido (chefe derrotado) alguma vez. */
  hasWonMap(id: string): boolean;
  /**
   * Conquista que ainda tranca o personagem `id`, ou null se ele está
   * liberado (`data/unlocks.ts`). Id desconhecido lança.
   */
  characterLock(id: string): AchievementDef | null;
  /** Mapa que falta vencer para abrir o mapa `id`, ou null se está liberado. */
  mapLock(id: string): MapDef | null;
  /**
   * Libera tudo NESTA sessão, sem persistir (override `?liberar=1`, para
   * verificação): as telas tratam todo personagem e mapa como aberto.
   */
  unlockEverything(): void;
  /**
   * Fecha a conta de UMA run: credita bananas e figurinhas, atualiza as
   * estatísticas de vida, avalia conquistas (com os fatos da run), credita os
   * prêmios e persiste UMA vez. Retorna o que desbloqueou.
   */
  recordRun(run: RunRecord): RunOutcome;
  /** Recordes pessoais no mapa `id`, ou null se nunca jogou nele. */
  mapBest(id: string): MapBest | null;
  /**
   * As conquistas trancadas mais perto de sair (as que liberam personagem
   * primeiro), medidas com a run `lastRun` quando a condição é de run.
   */
  nextGoals(lastRun: RunFacts | null, max: number): NextGoal[];
  /** Árvore de habilidades do personagem, ou null se ele não tem uma. */
  masteryTree(characterId: string): MasteryTreeDef | null;
  /** Nível de maestria e pontos do personagem. */
  masteryStatus(characterId: string): MasteryStatus;
  /** Nível comprado do nó `nodeId` na árvore do personagem. */
  masteryRank(characterId: string, nodeId: string): number;
  /** Por que o nó não pode ser comprado (null = pode). */
  masteryBlock(characterId: string, nodeId: string): MasteryBlock;
  /** Gasta 1 ponto no nó. false se bloqueado. Persiste. */
  buyMasteryNode(characterId: string, nodeId: string): boolean;
  /** Devolve todos os pontos gastos na árvore do personagem. Persiste. */
  resetMastery(characterId: string): void;
  /** Nós comprados como fontes de stat (para `MatchSelection.masterySources`). */
  masterySources(characterId: string): StatSource[];
  /** Credita XP de maestria direto (override `?maestria=`). Persiste. */
  creditMasteryXp(characterId: string, amount: number): void;
  /** Melhor resultado do desafio do dia `dateKey`, ou null. */
  dailyBest(dateKey: string): DailyResult | null;
  /**
   * Registra uma tentativa do desafio do dia; guarda só se for a melhor.
   * Devolve se virou o melhor resultado. Mantém os `DAILY_HISTORY_DAYS` dias
   * mais recentes.
   */
  recordDaily(dateKey: string, result: DailyResult): boolean;
}

/** Quantos dias de desafio o cofre guarda. */
export const DAILY_HISTORY_DAYS = 30;

export function createMetaStore(data: GameData, storage?: MetaStorage): MetaStore {
  const store = storage ?? resolveLocalStorage();

  let bananas = 0;
  /** Ranks por índice, alinhados com `data.talents`. */
  const ranks = new Array<number>(data.talents.length).fill(0);
  /** Cópias por índice, alinhadas com `data.enemyTypes`. */
  const album = new Array<number>(data.enemyTypes.length).fill(0);
  /** Ids de conquista desbloqueados (ordem de desbloqueio, persistida). */
  const unlocked = new Set<string>();
  /** Estatísticas de vida (insumo das conquistas). */
  const lifetime = {
    runs: 0,
    kills: 0,
    /** Por índice, alinhado com `data.enemyTypes`. */
    killsByType: new Array<number>(data.enemyTypes.length).fill(0),
    /** Bananas GANHAS em abates (prêmio de conquista não conta). */
    bananas: 0,
    bestTimeSec: 0,
    characters: new Set<string>(),
    maps: new Set<string>(),
    /** Aditivos de 2026-12-03 (cofre antigo sem eles nasce zerado). */
    victories: 0,
    mapsWon: new Set<string>(),
    scratchCards: 0,
    eliteKills: 0,
  };
  /** `?liberar=1`: bloqueios ignorados nesta sessão (nunca persiste). */
  let everythingUnlocked = false;
  /** Visão do progresso para as regras de bloqueio (`data/unlocks.ts`). */
  const unlockProgress = {
    isAchievementUnlocked: (id: string): boolean => unlocked.has(id),
    hasWonMap: (id: string): boolean => lifetime.mapsWon.has(id),
  };

  /** Recordes por mapa e maestria por personagem (aditivos de 2026-12-03). */
  const mapBests = new Map<string, MapBest>();
  const mastery = new Map<string, { xp: number; ranks: Map<string, number> }>();

  function masteryEntry(characterId: string): { xp: number; ranks: Map<string, number> } {
    if (!data.characters.some((def) => def.id === characterId)) {
      throw new Error(`personagem desconhecido: ${characterId}`);
    }
    let entry = mastery.get(characterId);
    if (entry === undefined) {
      entry = { xp: 0, ranks: new Map() };
      mastery.set(characterId, entry);
    }
    return entry;
  }

  function treeOf(characterId: string): MasteryTreeDef | null {
    return data.mastery.find((tree) => tree.characterId === characterId) ?? null;
  }

  function nodeOf(characterId: string, nodeId: string): MasteryNodeDef {
    const tree = treeOf(characterId);
    const node = tree === null ? undefined : masteryNodes(tree).find((n) => n.id === nodeId);
    if (node === undefined) throw new Error(`nó de maestria desconhecido: ${characterId}/${nodeId}`);
    return node;
  }

  function masteryStatus(characterId: string): MasteryStatus {
    const entry = masteryEntry(characterId);
    const level = masteryLevelFor(entry.xp);
    let pointsSpent = 0;
    for (const rank of entry.ranks.values()) pointsSpent += rank;
    const pointsTotal = level.level - 1;
    return { ...level, pointsTotal, pointsSpent, pointsFree: Math.max(0, pointsTotal - pointsSpent) };
  }

  function masteryBlock(characterId: string, nodeId: string): MasteryBlock {
    const node = nodeOf(characterId, nodeId);
    const entry = masteryEntry(characterId);
    if ((entry.ranks.get(nodeId) ?? 0) >= node.maxRank) return 'maxed';
    if (node.requires !== undefined) {
      const parent = nodeOf(characterId, node.requires);
      if ((entry.ranks.get(parent.id) ?? 0) < parent.maxRank) return 'locked';
    }
    if (masteryStatus(characterId).pointsFree <= 0) return 'no-points';
    return null;
  }

  /** Melhor resultado por dia do desafio (aditivo de 2026-12-03). */
  const daily = new Map<string, DailyResult>();

  load();

  function talentIndex(id: string): number {
    const index = data.talents.findIndex((def) => def.id === id);
    if (index < 0) throw new Error(`talento desconhecido: ${id}`);
    return index;
  }

  function enemyTypeIndex(id: string): number {
    const index = data.enemyTypes.findIndex((def) => def.id === id);
    if (index < 0) throw new Error(`tipo de inimigo desconhecido: ${id}`);
    return index;
  }

  /** Inteiro >= 0 a partir de valor desconhecido do storage; senão null. */
  function sanitizeCount(value: unknown): number | null {
    if (typeof value !== 'number' || !Number.isFinite(value)) return null;
    return Math.max(0, Math.floor(value));
  }

  function load(): void {
    if (store === null) return;
    let raw: string | null = null;
    try {
      raw = store.getItem(META_STORAGE_KEY);
    } catch {
      return; // storage inacessível: começa zerado, em memória
    }
    if (raw === null) return;

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return; // lixo gravado: ignora (a próxima escrita regrava são)
    }
    if (typeof parsed !== 'object' || parsed === null) return;
    const record = parsed as Record<string, unknown>;

    const rawBananas = sanitizeCount(record['bananas']);
    if (rawBananas !== null) bananas = rawBananas;

    const rawRanks = record['talentRanks'];
    if (typeof rawRanks === 'object' && rawRanks !== null) {
      for (const [id, value] of Object.entries(rawRanks as Record<string, unknown>)) {
        const index = data.talents.findIndex((def) => def.id === id);
        if (index < 0) continue; // talento removido da tabela: rank cai
        const count = sanitizeCount(value);
        if (count === null) continue;
        ranks[index] = Math.min(data.talents[index]!.maxRank, count);
      }
    }

    const rawAlbum = record['album'];
    if (typeof rawAlbum === 'object' && rawAlbum !== null) {
      for (const [id, value] of Object.entries(rawAlbum as Record<string, unknown>)) {
        const index = data.enemyTypes.findIndex((def) => def.id === id);
        if (index < 0) continue; // tipo removido da tabela: figurinhas caem
        const count = sanitizeCount(value);
        if (count === null) continue;
        album[index] = count;
      }
    }

    const rawAchievements = record['achievements'];
    if (Array.isArray(rawAchievements)) {
      for (const id of rawAchievements) {
        if (typeof id !== 'string') continue;
        if (!data.achievements.some((def) => def.id === id)) continue; // removida
        unlocked.add(id);
      }
    }

    const rawDaily = record['daily'];
    if (typeof rawDaily === 'object' && rawDaily !== null) {
      for (const [key, value] of Object.entries(rawDaily as Record<string, unknown>)) {
        if (!isDateKey(key) || typeof value !== 'object' || value === null) continue;
        const entry = value as Record<string, unknown>;
        const timeSec = sanitizeCount(entry['timeSec']);
        const kills = sanitizeCount(entry['kills']);
        const level = sanitizeCount(entry['level']);
        if (timeSec === null || kills === null || level === null) continue;
        daily.set(key, { timeSec, kills, level, won: entry['won'] === true });
      }
      trimDaily();
    }

    const rawBests = record['mapBests'];
    if (typeof rawBests === 'object' && rawBests !== null) {
      for (const [id, value] of Object.entries(rawBests as Record<string, unknown>)) {
        if (!data.maps.some((def) => def.id === id)) continue;
        if (typeof value !== 'object' || value === null) continue;
        const entry = value as Record<string, unknown>;
        mapBests.set(id, {
          timeSec: sanitizeCount(entry['timeSec']) ?? 0,
          kills: sanitizeCount(entry['kills']) ?? 0,
          level: sanitizeCount(entry['level']) ?? 0,
          combo: sanitizeCount(entry['combo']) ?? 0,
          wins: sanitizeCount(entry['wins']) ?? 0,
          fastestWinSec: sanitizeCount(entry['fastestWinSec']) ?? 0,
        });
      }
    }

    const rawMastery = record['mastery'];
    if (typeof rawMastery === 'object' && rawMastery !== null) {
      for (const [id, value] of Object.entries(rawMastery as Record<string, unknown>)) {
        if (!data.characters.some((def) => def.id === id)) continue;
        if (typeof value !== 'object' || value === null) continue;
        const raw = value as Record<string, unknown>;
        const entry = masteryEntry(id);
        entry.xp = sanitizeCount(raw['xp']) ?? 0;
        const tree = treeOf(id);
        const rawNodeRanks = raw['ranks'];
        if (tree !== null && typeof rawNodeRanks === 'object' && rawNodeRanks !== null) {
          // Nunca mais pontos gastos do que o nível dá: cofre adulterado ou
          // árvore rebalanceada perdem o excedente, na ordem da árvore.
          let budget = masteryLevelFor(entry.xp).level - 1;
          for (const node of masteryNodes(tree)) {
            const count = sanitizeCount((rawNodeRanks as Record<string, unknown>)[node.id]);
            if (count === null || count === 0) continue;
            const rank = Math.min(node.maxRank, count, budget);
            if (rank > 0) entry.ranks.set(node.id, rank);
            budget -= rank;
          }
        }
      }
    }

    const rawLifetime = record['lifetime'];
    if (typeof rawLifetime === 'object' && rawLifetime !== null) {
      const lt = rawLifetime as Record<string, unknown>;
      lifetime.runs = sanitizeCount(lt['runs']) ?? 0;
      lifetime.kills = sanitizeCount(lt['kills']) ?? 0;
      lifetime.bananas = sanitizeCount(lt['bananas']) ?? 0;
      lifetime.bestTimeSec = sanitizeCount(lt['bestTimeSec']) ?? 0;
      lifetime.victories = sanitizeCount(lt['victories']) ?? 0;
      lifetime.scratchCards = sanitizeCount(lt['scratchCards']) ?? 0;
      lifetime.eliteKills = sanitizeCount(lt['eliteKills']) ?? 0;
      const mapsWon = lt['mapsWon'];
      if (Array.isArray(mapsWon)) {
        for (const id of mapsWon) {
          if (typeof id === 'string' && data.maps.some((def) => def.id === id)) {
            lifetime.mapsWon.add(id);
          }
        }
      }
      const killsByType = lt['killsByType'];
      if (typeof killsByType === 'object' && killsByType !== null) {
        for (const [id, value] of Object.entries(killsByType as Record<string, unknown>)) {
          const index = data.enemyTypes.findIndex((def) => def.id === id);
          if (index < 0) continue;
          const count = sanitizeCount(value);
          if (count === null) continue;
          lifetime.killsByType[index] = count;
        }
      }
      const characters = lt['characters'];
      if (Array.isArray(characters)) {
        for (const id of characters) {
          if (typeof id === 'string' && data.characters.some((def) => def.id === id)) {
            lifetime.characters.add(id);
          }
        }
      }
      const maps = lt['maps'];
      if (Array.isArray(maps)) {
        for (const id of maps) {
          if (typeof id === 'string' && data.maps.some((def) => def.id === id)) {
            lifetime.maps.add(id);
          }
        }
      }
    }
  }

  /** Mantém só os dias mais recentes (a chave ISO ordena como data). */
  function trimDaily(): void {
    if (daily.size <= DAILY_HISTORY_DAYS) return;
    const keys = [...daily.keys()].sort();
    for (const key of keys.slice(0, keys.length - DAILY_HISTORY_DAYS)) daily.delete(key);
  }

  function save(): void {
    if (store === null) return;
    const talentRanks: Record<string, number> = {};
    for (let i = 0; i < data.talents.length; i++) {
      if (ranks[i]! > 0) talentRanks[data.talents[i]!.id] = ranks[i]!;
    }
    const albumRecord: Record<string, number> = {};
    const killsByType: Record<string, number> = {};
    for (let i = 0; i < data.enemyTypes.length; i++) {
      const id = data.enemyTypes[i]!.id;
      if (album[i]! > 0) albumRecord[id] = album[i]!;
      if (lifetime.killsByType[i]! > 0) killsByType[id] = lifetime.killsByType[i]!;
    }
    try {
      store.setItem(
        META_STORAGE_KEY,
        JSON.stringify({
          bananas,
          talentRanks,
          album: albumRecord,
          achievements: [...unlocked],
          daily: Object.fromEntries(daily),
          mapBests: Object.fromEntries(mapBests),
          mastery: Object.fromEntries(
            [...mastery].map(([id, entry]) => [
              id,
              { xp: entry.xp, ranks: Object.fromEntries(entry.ranks) },
            ]),
          ),
          lifetime: {
            runs: lifetime.runs,
            kills: lifetime.kills,
            killsByType,
            bananas: lifetime.bananas,
            bestTimeSec: lifetime.bestTimeSec,
            characters: [...lifetime.characters],
            maps: [...lifetime.maps],
            victories: lifetime.victories,
            mapsWon: [...lifetime.mapsWon],
            scratchCards: lifetime.scratchCards,
            eliteKills: lifetime.eliteKills,
          },
        }),
      );
    } catch {
      // Cota cheia/modo privado: segue em memória; a run não pode quebrar.
    }
  }

  /** Monta a visão de progresso que as condições de conquista leem. */
  function buildProgress(lastRun: RunFacts | null): AchievementProgress {
    let talentRanksBought = 0;
    let talentsMaxed = 0;
    for (let i = 0; i < data.talents.length; i++) {
      talentRanksBought += ranks[i]!;
      if (ranks[i]! >= data.talents[i]!.maxRank) talentsMaxed++;
    }

    const lastTier = data.album.tiers[data.album.tiers.length - 1]!;
    let albumCards = 0;
    let albumTypesCollected = 0;
    let albumSetsMaxed = 0;
    for (const copies of album) {
      albumCards += copies;
      if (copies >= 1) albumTypesCollected++;
      if (copies >= lastTier.copies) albumSetsMaxed++;
    }

    const lifetimeKillsByType: Record<string, number> = {};
    for (let i = 0; i < data.enemyTypes.length; i++) {
      lifetimeKillsByType[data.enemyTypes[i]!.id] = lifetime.killsByType[i]!;
    }

    return {
      runsPlayed: lifetime.runs,
      lifetimeKills: lifetime.kills,
      lifetimeKillsByType,
      lifetimeBananas: lifetime.bananas,
      talentRanksBought,
      talentsMaxed,
      charactersPlayed: lifetime.characters.size,
      mapsPlayed: lifetime.maps.size,
      albumCards,
      albumTypesCollected,
      albumSetsMaxed,
      victories: lifetime.victories,
      mapsWon: [...lifetime.mapsWon],
      scratchCards: lifetime.scratchCards,
      eliteKills: lifetime.eliteKills,
      lastRun,
    };
  }

  /**
   * Avalia as conquistas ainda trancadas, desbloqueia, credita os prêmios e
   * retorna as novas. NÃO persiste (o chamador persiste uma vez no fim).
   */
  function unlockFresh(lastRun: RunFacts | null): RunOutcome {
    const fresh = evaluateAchievements(data, buildProgress(lastRun), unlocked);
    let rewardBananas = 0;
    for (const def of fresh) {
      unlocked.add(def.id);
      rewardBananas += def.reward;
    }
    bananas += rewardBananas;
    return {
      newAchievements: fresh,
      rewardBananas,
      newRecords: [],
      masteryXp: 0,
      masteryLevelsGained: 0,
    };
  }

  /** Atualiza os recordes do mapa e devolve os rótulos dos que caíram. */
  function updateMapBest(run: RunRecord, kills: number): string[] {
    const previous = mapBests.get(run.mapId);
    const best: MapBest = previous ?? {
      timeSec: 0,
      kills: 0,
      level: 0,
      combo: 0,
      wins: 0,
      fastestWinSec: 0,
    };
    const records: string[] = [];
    const timeSec = Math.floor(run.timeSec);
    const combo = Math.max(0, Math.floor(run.maxCombo ?? 0));
    // Primeira run no mapa não "bate recorde": não havia marca a bater.
    const hadMarks = previous !== undefined;
    if (timeSec > best.timeSec) {
      if (hadMarks) records.push('⏱️ maior tempo');
      best.timeSec = timeSec;
    }
    if (kills > best.kills) {
      if (hadMarks) records.push('💀 mais abates');
      best.kills = kills;
    }
    if (run.level > best.level) {
      if (hadMarks) records.push('⭐ maior nível');
      best.level = Math.floor(run.level);
    }
    if (combo > best.combo) {
      if (hadMarks && best.combo > 0) records.push('🔥 maior combo');
      best.combo = combo;
    }
    if (run.won === true) {
      best.wins += 1;
      if (best.fastestWinSec === 0 || timeSec < best.fastestWinSec) {
        if (best.fastestWinSec > 0) records.push('🏆 vitória mais rápida');
        best.fastestWinSec = timeSec;
      }
    }
    mapBests.set(run.mapId, best);
    return records;
  }

  return {
    get bananas(): number {
      return bananas;
    },
    rankOf(id: string): number {
      return ranks[talentIndex(id)]!;
    },
    talentRanksArray(): number[] {
      return ranks.slice();
    },
    credit(amount: number): void {
      if (!Number.isFinite(amount) || amount <= 0) return;
      bananas += Math.floor(amount);
      save();
    },
    nextCost(id: string): number | null {
      const index = talentIndex(id);
      const def = data.talents[index]!;
      const rank = ranks[index]!;
      if (rank >= def.maxRank) return null;
      return def.costPerRank[rank]!;
    },
    canBuy(id: string): boolean {
      const cost = this.nextCost(id);
      return cost !== null && cost <= bananas;
    },
    buy(id: string): boolean {
      const index = talentIndex(id);
      const def = data.talents[index]!;
      const rank = ranks[index]!;
      if (rank >= def.maxRank) return false;
      const cost = def.costPerRank[rank]!;
      if (cost > bananas) return false;
      bananas -= cost;
      ranks[index] = rank + 1;
      // Comprar pode desbloquear conquista de loja (Cliente da Casa etc.);
      // o prêmio entra no saldo antes do save — tudo numa escrita só.
      unlockFresh(null);
      save();
      return true;
    },
    copiesOf(id: string): number {
      return album[enemyTypeIndex(id)]!;
    },
    albumCopiesArray(): number[] {
      return album.slice();
    },
    isUnlocked(id: string): boolean {
      if (!data.achievements.some((def) => def.id === id)) {
        throw new Error(`conquista desconhecida: ${id}`);
      }
      return unlocked.has(id);
    },
    get unlockedCount(): number {
      return unlocked.size;
    },
    lifetimeKillsOf(id: string): number {
      return lifetime.killsByType[enemyTypeIndex(id)]!;
    },
    hasWonMap(id: string): boolean {
      return lifetime.mapsWon.has(id);
    },
    characterLock(id: string): AchievementDef | null {
      const def = data.characters.find((entry) => entry.id === id);
      if (def === undefined) throw new Error(`personagem desconhecido: ${id}`);
      return everythingUnlocked ? null : characterLock(data, def, unlockProgress);
    },
    mapLock(id: string): MapDef | null {
      const def = data.maps.find((entry) => entry.id === id);
      if (def === undefined) throw new Error(`mapa desconhecido: ${id}`);
      return everythingUnlocked ? null : mapLock(data, def, unlockProgress);
    },
    unlockEverything(): void {
      everythingUnlocked = true;
    },
    mapBest(id: string): MapBest | null {
      const best = mapBests.get(id);
      return best === undefined ? null : { ...best };
    },
    nextGoals(lastRun: RunFacts | null, max: number): NextGoal[] {
      // Prioridade: conquistas que liberam personagem ainda trancado.
      const priority = new Set<string>();
      for (const def of data.characters) {
        if (def.unlockAchievementId !== undefined && !unlocked.has(def.unlockAchievementId)) {
          priority.add(def.unlockAchievementId);
        }
      }
      return nextGoals(data, buildProgress(lastRun), unlocked, priority, max);
    },
    masteryTree(characterId: string): MasteryTreeDef | null {
      return treeOf(characterId);
    },
    masteryStatus,
    masteryRank(characterId: string, nodeId: string): number {
      nodeOf(characterId, nodeId);
      return masteryEntry(characterId).ranks.get(nodeId) ?? 0;
    },
    masteryBlock,
    buyMasteryNode(characterId: string, nodeId: string): boolean {
      if (masteryBlock(characterId, nodeId) !== null) return false;
      const entry = masteryEntry(characterId);
      entry.ranks.set(nodeId, (entry.ranks.get(nodeId) ?? 0) + 1);
      save();
      return true;
    },
    resetMastery(characterId: string): void {
      masteryEntry(characterId).ranks.clear();
      save();
    },
    masterySources(characterId: string): StatSource[] {
      const tree = treeOf(characterId);
      if (tree === null) return [];
      const entry = masteryEntry(characterId);
      const sources: StatSource[] = [];
      for (const node of masteryNodes(tree)) {
        const rank = entry.ranks.get(node.id) ?? 0;
        if (rank > 0) sources.push({ effect: node.effect, count: rank });
      }
      return sources;
    },
    creditMasteryXp(characterId: string, amount: number): void {
      if (!Number.isFinite(amount) || amount <= 0) return;
      masteryEntry(characterId).xp += Math.floor(amount);
      save();
    },
    dailyBest(dateKey: string): DailyResult | null {
      return daily.get(dateKey) ?? null;
    },
    recordDaily(dateKey: string, result: DailyResult): boolean {
      if (!isDateKey(dateKey)) throw new Error(`data de desafio inválida: ${dateKey}`);
      const clean: DailyResult = {
        timeSec: Math.max(0, Math.floor(result.timeSec)),
        kills: Math.max(0, Math.floor(result.kills)),
        level: Math.max(0, Math.floor(result.level)),
        won: result.won,
      };
      if (!isBetterDaily(clean, daily.get(dateKey) ?? null)) return false;
      daily.set(dateKey, clean);
      trimDaily();
      save();
      return true;
    },
    recordRun(run: RunRecord): RunOutcome {
      if (run.killsByType.length !== data.enemyTypes.length) {
        throw new Error(
          `killsByType com tamanho ${run.killsByType.length}; esperado ${data.enemyTypes.length}`,
        );
      }
      if (run.cardsEarned.length !== data.enemyTypes.length) {
        throw new Error(
          `cardsEarned com tamanho ${run.cardsEarned.length}; esperado ${data.enemyTypes.length}`,
        );
      }

      const earned = Math.max(0, Math.floor(run.bananasEarned));
      bananas += earned;
      lifetime.bananas += earned;
      lifetime.runs += 1;
      lifetime.bestTimeSec = Math.max(lifetime.bestTimeSec, Math.floor(run.timeSec));
      lifetime.characters.add(run.characterId);
      lifetime.maps.add(run.mapId);
      if (run.won === true) {
        lifetime.victories += 1;
        lifetime.mapsWon.add(run.mapId);
      }
      lifetime.scratchCards += Math.max(0, Math.floor(run.scratchCards ?? 0));
      lifetime.eliteKills += Math.max(0, Math.floor(run.eliteKills ?? 0));

      let runKills = 0;
      for (let i = 0; i < data.enemyTypes.length; i++) {
        const kills = Math.max(0, Math.floor(run.killsByType[i]!));
        runKills += kills;
        lifetime.kills += kills;
        lifetime.killsByType[i] = lifetime.killsByType[i]! + kills;
        album[i] = album[i]! + Math.max(0, Math.floor(run.cardsEarned[i]!));
      }

      const outcome = unlockFresh({
        kills: runKills,
        timeSec: run.timeSec,
        level: run.level,
        died: run.died,
      });
      outcome.newRecords = updateMapBest(run, runKills);
      if (run.daily !== true && data.characters.some((def) => def.id === run.characterId)) {
        const entry = masteryEntry(run.characterId);
        const levelBefore = masteryLevelFor(entry.xp).level;
        outcome.masteryXp = masteryXpForRun(run.timeSec, runKills, run.won === true);
        entry.xp += outcome.masteryXp;
        outcome.masteryLevelsGained = masteryLevelFor(entry.xp).level - levelBefore;
      }
      save();
      return outcome;
    },
  };
}

/**
 * localStorage com o ACESSO guardado: em alguns navegadores só tocar na
 * propriedade lança (política de privacidade). null = sem persistência.
 */
export function resolveLocalStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
