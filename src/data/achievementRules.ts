/**
 * Regras das conquistas: funções PURAS sobre a tabela de `achievements.ts` e
 * o progresso que o cofre (`metaStore`) monta. Nada aqui credita prêmio nem
 * persiste — isso é do cofre.
 */
import type { AchievementCondition, AchievementDef, AchievementProgress } from './achievements';
import type { GameData } from './tables';

/**
 * Avalia TODAS as conquistas ainda trancadas contra o progresso dado e
 * retorna as recém-desbloqueadas, na ordem da tabela. Pura: quem credita
 * prêmio e persiste é o cofre.
 */
export function evaluateAchievements(
  data: GameData,
  progress: AchievementProgress,
  unlocked: ReadonlySet<string>,
): AchievementDef[] {
  const fresh: AchievementDef[] = [];
  for (const def of data.achievements) {
    if (unlocked.has(def.id)) continue;
    if (conditionMet(def.condition, progress)) fresh.push(def);
  }
  return fresh;
}

function conditionMet(
  condition: AchievementCondition,
  progress: AchievementProgress,
): boolean {
  switch (condition.kind) {
    case 'runsPlayed':
      return progress.runsPlayed >= condition.count;
    case 'lifetimeKills': {
      if (condition.enemyTypeId === undefined) return progress.lifetimeKills >= condition.count;
      return (progress.lifetimeKillsByType[condition.enemyTypeId] ?? 0) >= condition.count;
    }
    case 'lifetimeBananas':
      return progress.lifetimeBananas >= condition.count;
    case 'runKills':
      return progress.lastRun !== null && progress.lastRun.kills >= condition.count;
    case 'runTime':
      return progress.lastRun !== null && progress.lastRun.timeSec >= condition.seconds;
    case 'runLevel':
      return progress.lastRun !== null && progress.lastRun.level >= condition.level;
    case 'runDeathUnder':
      return progress.lastRun !== null && progress.lastRun.died && progress.lastRun.timeSec < condition.seconds;
    case 'talentRanksBought':
      return progress.talentRanksBought >= condition.count;
    case 'talentsMaxed':
      return progress.talentsMaxed >= condition.count;
    case 'charactersPlayed':
      return progress.charactersPlayed >= condition.count;
    case 'mapsPlayed':
      return progress.mapsPlayed >= condition.count;
    case 'albumCards':
      return progress.albumCards >= condition.count;
    case 'albumTypesCollected':
      return progress.albumTypesCollected >= condition.count;
    case 'albumSetsMaxed':
      return progress.albumSetsMaxed >= condition.count;
    case 'victories':
      return progress.victories >= condition.count;
    case 'mapWon':
      return progress.mapsWon.includes(condition.mapId);
    case 'mapsWon':
      return progress.mapsWon.length >= condition.count;
    case 'scratchCards':
      return progress.scratchCards >= condition.count;
    case 'eliteKills':
      return progress.eliteKills >= condition.count;
    default: {
      // Exaustividade em tempo de compilação: condição nova sem caso não compila.
      const unhandled: never = condition;
      throw new Error(`condição de conquista sem caso: ${JSON.stringify(unhandled)}`);
    }
  }
}

/** Quanto falta de uma conquista: valor atual e alvo, na unidade da condição. */
export interface AchievementGoal {
  current: number;
  target: number;
  /** A condição mede segundos (a tela formata como relógio). */
  isTime: boolean;
}

/**
 * PRÓXIMA META (2026-12-03): progresso de uma conquista ainda trancada, para a
 * tela de fim de run dizer "faltam 40 s para liberar o Carteiro". As
 * condições `run*` medem a run que acabou (`lastRun`); sem run, contam 0.
 * Devolve null quando a condição não tem "quase" (ex.: morrer em menos de N
 * segundos — ou acontece ou não).
 */
function achievementGoal(
  condition: AchievementCondition,
  progress: AchievementProgress,
): AchievementGoal | null {
  const count = (current: number, target: number): AchievementGoal => ({
    current: Math.min(current, target),
    target,
    isTime: false,
  });
  switch (condition.kind) {
    case 'runsPlayed':
      return count(progress.runsPlayed, condition.count);
    case 'lifetimeKills':
      return count(
        condition.enemyTypeId === undefined
          ? progress.lifetimeKills
          : (progress.lifetimeKillsByType[condition.enemyTypeId] ?? 0),
        condition.count,
      );
    case 'lifetimeBananas':
      return count(progress.lifetimeBananas, condition.count);
    case 'runKills':
      return count(progress.lastRun?.kills ?? 0, condition.count);
    case 'runTime':
      return {
        current: Math.min(Math.floor(progress.lastRun?.timeSec ?? 0), condition.seconds),
        target: condition.seconds,
        isTime: true,
      };
    case 'runLevel':
      return count(progress.lastRun?.level ?? 0, condition.level);
    case 'runDeathUnder':
      return null;
    case 'talentRanksBought':
      return count(progress.talentRanksBought, condition.count);
    case 'talentsMaxed':
      return count(progress.talentsMaxed, condition.count);
    case 'charactersPlayed':
      return count(progress.charactersPlayed, condition.count);
    case 'mapsPlayed':
      return count(progress.mapsPlayed, condition.count);
    case 'albumCards':
      return count(progress.albumCards, condition.count);
    case 'albumTypesCollected':
      return count(progress.albumTypesCollected, condition.count);
    case 'albumSetsMaxed':
      return count(progress.albumSetsMaxed, condition.count);
    case 'victories':
      return count(progress.victories, condition.count);
    case 'mapWon':
      return count(progress.mapsWon.includes(condition.mapId) ? 1 : 0, 1);
    case 'mapsWon':
      return count(progress.mapsWon.length, condition.count);
    case 'scratchCards':
      return count(progress.scratchCards, condition.count);
    case 'eliteKills':
      return count(progress.eliteKills, condition.count);
    default: {
      const unhandled: never = condition;
      throw new Error(`condição de conquista sem progresso: ${JSON.stringify(unhandled)}`);
    }
  }
}

/** Uma meta pronta para a tela: a conquista e o quanto falta. */
export interface NextGoal {
  def: AchievementDef;
  goal: AchievementGoal;
  /** Fração cumprida (0..1). */
  fraction: number;
}

/**
 * As `max` conquistas trancadas mais próximas de sair. As de `priorityIds`
 * (as que liberam personagem ainda trancado) vêm primeiro; depois, por fração
 * cumprida. Vitória em mapa (0 ou 1) só entra se for prioridade ou se nada
 * mais estiver em andamento — "0/1" não é um "quase".
 */
export function nextGoals(
  data: GameData,
  progress: AchievementProgress,
  unlocked: ReadonlySet<string>,
  priorityIds: ReadonlySet<string>,
  max: number,
): NextGoal[] {
  const goals: NextGoal[] = [];
  for (const def of data.achievements) {
    if (unlocked.has(def.id)) continue;
    const goal = achievementGoal(def.condition, progress);
    if (goal === null || goal.target <= 0) continue;
    goals.push({ def, goal, fraction: goal.current / goal.target });
  }
  const rank = (entry: NextGoal): number => (priorityIds.has(entry.def.id) ? 2 : 0) + entry.fraction;
  goals.sort((a, b) => rank(b) - rank(a));
  return goals.slice(0, max);
}
