import type { GameData } from '../data/tables';
import { buildDeathReport } from '../meta/deathReport';
import type { MetaStore, RunRecord } from '../meta/metaStore';
import { buildRunCeremony } from '../meta/runCeremony';
import type { World } from '../sim/world';
import type { RunCloseout } from '../ui/deathOverlay';

/** Quantas "próximas metas" o fim de run sugere. */
const NEXT_GOALS_SHOWN = 2;

/** Fecha a conta da run lendo o world (o cofre credita e avalia conquistas). */
export function buildRunRecord(world: World, maxCombo: number): RunRecord {
  return {
    characterId: world.data.characters[world.characterIndex]!.id,
    mapId: world.mapId,
    timeSec: world.time,
    level: world.player.level,
    // Morte de verdade, não desistência: a Rapidinha exige morrer.
    died: world.player.state === 'dead',
    bananasEarned: world.bananasEarned,
    killsByType: world.killsByType,
    cardsEarned: world.cardsEarned,
    won: world.status === 'victory',
    scratchCards: world.scratchCardsClaimed,
    eliteKills: world.elitesKilled,
    maxCombo,
  };
}

/**
 * Fechamento ÚNICO de uma run que acabou (morte, desistência ou vitória):
 * grava no cofre — bananas, figurinhas, estatísticas e conquistas — e devolve
 * o que o overlay de fim de run anuncia. Chamar UMA vez por run.
 */
export function closeOutRun(
  data: GameData,
  meta: MetaStore,
  world: World,
  maxCombo: number,
  instant: boolean,
): RunCloseout {
  // O cofre é fotografado ANTES: a cerimônia mostra o antes → depois.
  const before = { bananas: meta.bananas, albumCopies: meta.albumCopiesArray() };
  const record = buildRunRecord(world, maxCombo);
  const outcome = meta.recordRun(record);
  const character = world.data.characters[world.characterIndex]!;
  return {
    newAchievements: outcome.newAchievements,
    // Causa da morte + dica, recordes do mapa, maestria e a próxima meta.
    death: buildDeathReport(world) ?? undefined,
    newRecords: outcome.newRecords,
    mastery:
      outcome.masteryXp > 0
        ? {
            characterName: character.name,
            xp: outcome.masteryXp,
            levelsGained: outcome.masteryLevelsGained,
            status: meta.masteryStatus(character.id),
          }
        : undefined,
    goals: meta.nextGoals(
      {
        kills: world.kills,
        timeSec: record.timeSec,
        level: record.level,
        died: record.died,
      },
      NEXT_GOALS_SHOWN,
    ),
    ceremony: buildRunCeremony(data, world, before, outcome.rewardBananas),
    instant,
  };
}
