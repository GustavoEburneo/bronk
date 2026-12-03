/**
 * BLOQUEIOS de personagem e mapa (2026-12-03): no começo só a Capivara joga,
 * e só no primeiro mapa. O resto abre jogando —
 * - PERSONAGEM: abre ao desbloquear a conquista `unlockAchievementId` dele;
 * - MAPA: abre ao VENCER (derrotar o chefe) o mapa `unlockAfterWinning`.
 *
 * Regras puras aqui (data); quem sabe o que o jogador já fez é o cofre
 * (`meta/metaStore.ts`), e quem mostra o cadeado são as telas de seleção.
 */
import type { AchievementDef } from './achievements';
import type { CharacterDef } from './characters';
import type { MapDef } from './maps';
import type { GameData } from './tables';

/** O que o jogador já conquistou, do ponto de vista dos bloqueios. */
export interface UnlockProgress {
  isAchievementUnlocked(id: string): boolean;
  hasWonMap(id: string): boolean;
}

/** Conquista que ainda tranca o personagem, ou null se ele está liberado. */
export function characterLock(
  data: GameData,
  def: CharacterDef,
  progress: UnlockProgress,
): AchievementDef | null {
  if (def.unlockAchievementId === undefined) return null;
  if (progress.isAchievementUnlocked(def.unlockAchievementId)) return null;
  const achievement = data.achievements.find((entry) => entry.id === def.unlockAchievementId);
  if (achievement === undefined) {
    throw new Error(`conquista de desbloqueio desconhecida: ${def.unlockAchievementId}`);
  }
  return achievement;
}

/** Mapa que ainda falta vencer para abrir este, ou null se ele está liberado. */
export function mapLock(data: GameData, def: MapDef, progress: UnlockProgress): MapDef | null {
  if (def.unlockAfterWinning === undefined) return null;
  if (progress.hasWonMap(def.unlockAfterWinning)) return null;
  const required = data.maps.find((entry) => entry.id === def.unlockAfterWinning);
  if (required === undefined) {
    throw new Error(`mapa de desbloqueio desconhecido: ${def.unlockAfterWinning}`);
  }
  return required;
}
